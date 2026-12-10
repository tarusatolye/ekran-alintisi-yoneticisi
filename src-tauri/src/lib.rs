mod cekim;
mod pano;
mod paylas;
mod state;
mod yakala;

use crate::state::{apply_windows_startup, config_path, load_config, save_config, EkranAyarlari, EkranYapilandirma, GecmisOgesi};
use serde::Serialize;
use std::sync::atomic::AtomicU64;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const POPUP_WIDTH: f64 = 340.0;

pub struct Uygulama {
    pub cfg: Mutex<EkranYapilandirma>,
    pub cekim: Mutex<Option<cekim::AktifCekim>>,
    pub sayac: AtomicU64,
}

/// Açılır pencere (etiket "main") konumlandırma durumu.
struct PopupState {
    /// Tepsi simgesi dikdörtgeni (fiziksel px): x, y, w, h
    tray_rect: Mutex<Option<(f64, f64, f64, f64)>>,
    last_hidden: Mutex<Option<Instant>>,
}

// ------------------------------------------------------------------ komutlar

#[tauri::command]
fn get_config_path() -> String {
    config_path().to_string_lossy().to_string()
}

#[tauri::command]
fn get_settings(state: State<Uygulama>) -> EkranAyarlari {
    state.cfg.lock().unwrap().settings.clone()
}

#[tauri::command]
fn update_settings(app: AppHandle, state: State<Uygulama>, settings: EkranAyarlari) -> EkranAyarlari {
    let mut cfg = state.cfg.lock().unwrap();
    let onceki = cfg.settings.start_at_login;
    cfg.settings = settings;
    if cfg.settings.start_at_login != onceki {
        apply_windows_startup(cfg.settings.start_at_login);
    }
    save_config(&cfg);
    let out = cfg.settings.clone();
    drop(cfg);
    let _ = app.emit("config-changed", ());
    out
}

/// Genel kısayolu değiştirir; boş değer kısayolu kapatır. Kayıt başarısızsa eskisi korunur.
#[tauri::command]
fn set_shortcut(app: AppHandle, state: State<Uygulama>, action: Option<String>, shortcut: String) -> Result<String, String> {
    let eylem = action.as_deref().unwrap_or("bolge");
    let mut cfg = state.cfg.lock().unwrap();
    let eski = cfg.settings.clone();
    let mut yeni = eski.clone();
    match eylem {
        "bolge" => yeni.shortcut = shortcut.clone(),
        "ekran" => yeni.shortcut_fullscreen = shortcut.clone(),
        "kopyala" => yeni.shortcut_copy_screen = shortcut.clone(),
        "kaydet" => yeni.shortcut_save_screen = shortcut.clone(),
        _ => return Err("bilinmeyen kısayol eylemi".into()),
    }
    kisayollari_guncelle(&app, &yeni, &eski)?;
    cfg.settings = yeni;
    save_config(&cfg);
    drop(cfg);
    let _ = app.emit("config-changed", ());
    Ok(shortcut)
}

fn kisayol_listesi(s: &EkranAyarlari) -> [&str; 4] {
    [&s.shortcut, &s.shortcut_fullscreen, &s.shortcut_copy_screen, &s.shortcut_save_screen]
}

fn kisayollari_guncelle(app: &AppHandle, yeni: &EkranAyarlari, eski: &EkranAyarlari) -> Result<(), String> {
    let gs = app.global_shortcut();
    let mut parsed: Vec<Shortcut> = Vec::new();
    for s in kisayol_listesi(yeni) {
        if s.trim().is_empty() {
            continue;
        }
        let sc: Shortcut = s.parse().map_err(|e| format!("geçersiz kısayol: {e}"))?;
        if parsed.contains(&sc) {
            return Err("bu kısayol başka bir eyleme atanmış".into());
        }
        parsed.push(sc);
    }
    for s in kisayol_listesi(eski) {
        if let Ok(sc) = s.parse::<Shortcut>() {
            let _ = gs.unregister(sc);
        }
    }
    let mut kayitli: Vec<Shortcut> = Vec::new();
    for sc in parsed {
        if let Err(e) = gs.register(sc) {
            for r in kayitli {
                let _ = gs.unregister(r);
            }
            for s in kisayol_listesi(eski) {
                if let Ok(old_sc) = s.parse::<Shortcut>() {
                    let _ = gs.register(old_sc);
                }
            }
            return Err(format!("kısayol kaydedilemedi (başka bir uygulama kullanıyor olabilir): {e}"));
        }
        kayitli.push(sc);
    }
    Ok(())
}

/// Yalnız https:// adreslerini sistemin varsayılan tarayıcısında açar (kabuk çağrısı yok).
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    if !url.starts_with("https://") || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("yalnız https adresleri açılır".into());
    }
    #[cfg(target_os = "macos")]
    let mut cmd = std::process::Command::new("open");
    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = std::process::Command::new("rundll32");
        c.arg("url.dll,FileProtocolHandler");
        c
    };
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let mut cmd = std::process::Command::new("xdg-open");
    cmd.arg(&url).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Durum {
    izin: bool,
    platform: &'static str,
    varsayilan_klasor: String,
}

#[tauri::command]
fn durum(state: State<Uygulama>) -> Durum {
    let cfg = state.cfg.lock().unwrap();
    Durum {
        izin: yakala::izin_var(),
        platform: if cfg!(target_os = "macos") { "mac" } else if cfg!(target_os = "windows") { "win" } else { "diger" },
        varsayilan_klasor: state::kayit_dizini(&cfg.settings).to_string_lossy().to_string(),
    }
}

#[tauri::command]
fn izin_ayarlari_ac() {
    yakala::izin_ayarlari_ac();
}

#[tauri::command]
fn cekim_baslat(app: AppHandle, kip: String) {
    let kip = if ["bolge", "pencere", "ekran"].contains(&kip.as_str()) { kip } else { "bolge".into() };
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
    cekim::baslat(&app, &kip);
}

#[tauri::command]
fn cekim_bilgi(app: AppHandle, cekim: u64, idx: usize) -> Result<cekim::CekimBilgisi, String> {
    cekim::bilgi(&app, cekim, idx)
}

#[tauri::command]
fn kaplama_goster(window: tauri::WebviewWindow, odak: bool) {
    let _ = window.show();
    if odak {
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn cekim_iptal(app: AppHandle) {
    cekim::kapat_hepsi(&app);
}

/// Arayüzde yakalanan hatalar.
#[tauri::command]
fn hata_kaydet(ileti: String) {
    state::hata_yaz("arayuz", &ileti);
}

/// Gövde: anotasyonlu PNG (ham bayt). Başlıklar: `eylem` (kopyala|kaydet|paylas), `ekran` (sıra).
#[tauri::command]
async fn cekim_bitir(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<cekim::BitisSonucu, String> {
    let tauri::ipc::InvokeBody::Raw(png) = request.body() else { return Err("PNG gövdesi bekleniyordu".into()) };
    let baslik = |ad: &str| request.headers().get(ad).and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    let eylem = baslik("eylem");
    let ekran = baslik("ekran").parse::<usize>().unwrap_or(0);
    let png = png.clone();
    // Kodlama ve pano yazımı ana iş parçacığını (arayüzü) bekletmesin.
    tauri::async_runtime::spawn_blocking(move || cekim::bitir(&app, png, &eylem, ekran))
        .await
        .map_err(|e| e.to_string())?
        .inspect_err(|e| state::hata_yaz("cekim-bitir", e))
}

#[tauri::command]
fn gecmis_getir(state: State<Uygulama>) -> Vec<GecmisOgesi> {
    state.cfg.lock().unwrap().history.clone()
}

#[tauri::command]
fn gecmis_sil(app: AppHandle, id: String) {
    cekim::gecmis_sil(&app, &id);
}

#[tauri::command]
fn gecmis_temizle(app: AppHandle) {
    cekim::gecmis_temizle(&app);
}

#[tauri::command]
fn gecmis_kopyala(app: AppHandle, id: String) -> Result<(), String> {
    let yol = cekim::gecmis_yolu(&id, "png").ok_or("geçersiz kimlik")?;
    pano::png_kopyala_app(&app, &std::fs::read(yol).map_err(|e| e.to_string())?)
}

/// Kayıtlı dosyayı (yoksa geçmiş kopyasını) dosya yöneticisinde gösterir.
#[tauri::command]
fn gecmis_goster(state: State<Uygulama>, id: String) -> Result<(), String> {
    let kayit = state.cfg.lock().unwrap().history.iter().find(|g| g.id == id).and_then(|g| g.kayit.clone());
    let yol = match kayit.filter(|k| std::path::Path::new(k).exists()) {
        Some(k) => std::path::PathBuf::from(k),
        None => cekim::gecmis_yolu(&id, "png").ok_or("geçersiz kimlik")?,
    };
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg("-R").arg(&yol).spawn();
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("explorer").arg(format!("/select,{}", yol.display())).spawn();
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let r = std::process::Command::new("xdg-open").arg(yol.parent().unwrap_or(&yol)).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}

/// Geçmiş çekimi kayıt klasörüne yazar.
#[tauri::command]
fn gecmis_kaydet(app: AppHandle, state: State<Uygulama>, id: String) -> Result<String, String> {
    let yol = cekim::gecmis_yolu(&id, "png").ok_or("geçersiz kimlik")?;
    let png = std::fs::read(yol).map_err(|e| e.to_string())?;
    let (dizin, kalip, sira) = {
        let mut c = state.cfg.lock().unwrap();
        c.sayac += 1;
        let r = (state::kayit_dizini(&c.settings), c.settings.file_pattern.clone(), c.sayac);
        save_config(&c);
        r
    };
    std::fs::create_dir_all(&dizin).map_err(|e| e.to_string())?;
    let mut hedef = dizin.join(format!("{}.png", cekim::dosya_adi(&kalip, sira, 0)));
    let mut n = 2;
    while hedef.exists() {
        hedef = dizin.join(format!("{} ({n}).png", cekim::dosya_adi(&kalip, sira, 0)));
        n += 1;
    }
    std::fs::write(&hedef, png).map_err(|e| e.to_string())?;
    let s = hedef.to_string_lossy().to_string();
    {
        let mut c = state.cfg.lock().unwrap();
        if let Some(g) = c.history.iter_mut().find(|g| g.id == id) {
            g.kayit = Some(s.clone());
        }
        save_config(&c);
    }
    let _ = app.emit("gecmis-changed", ());
    Ok(s)
}

#[tauri::command]
fn resize_popup(app: AppHandle, height: f64) {
    if let Some(w) = app.get_webview_window("main") {
        let h = height.clamp(120.0, 900.0);
        let _ = w.set_size(LogicalSize::new(POPUP_WIDTH, h));
        if w.is_visible().unwrap_or(false) {
            position_popup(&app);
        }
    }
}

#[tauri::command]
fn open_settings(app: AppHandle) {
    pencere_goster(&app, Some("ayarlar"));
}

// ------------------------------------------------------------------ pencere yönetimi

fn position_popup(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    let rect = *app.state::<PopupState>().tray_rect.lock().unwrap();
    let Ok(size) = win.outer_size() else { return };
    let (w, h) = (size.width as f64, size.height as f64);
    let scale = win.scale_factor().unwrap_or(1.0);
    let gap = 6.0 * scale;

    let (cx, cy, ty, th) = match rect {
        Some((x, y, rw, rh)) => (x + rw / 2.0, y + rh / 2.0, y, rh),
        None => {
            let Ok(Some(mon)) = app.primary_monitor() else { return };
            let p = mon.position();
            let s = mon.size();
            (
                p.x as f64 + s.width as f64 - w / 2.0 - 12.0 * scale,
                p.y as f64 + s.height as f64 - 1.0,
                p.y as f64 + s.height as f64 - 48.0 * scale,
                48.0 * scale,
            )
        }
    };
    let mon = app.monitor_from_point(cx, cy).ok().flatten().or_else(|| app.primary_monitor().ok().flatten());
    let (mx, my, mw, mh) = match &mon {
        Some(m) => (m.position().x as f64, m.position().y as f64, m.size().width as f64, m.size().height as f64),
        None => (0.0, 0.0, 1920.0, 1080.0),
    };
    let x = (cx - w / 2.0).clamp(mx + 8.0 * scale, (mx + mw - w - 8.0 * scale).max(mx));
    // Tepsi ekranın alt yarısındaysa (Windows) pencere yukarı, değilse (macOS menü çubuğu) aşağı açılır.
    let y = if cy > my + mh / 2.0 { ty - h - gap } else { ty + th + gap };
    let _ = win.set_position(tauri::PhysicalPosition::new(x.round() as i32, y.round() as i32));
}

fn show_popup(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    position_popup(app);
    let _ = win.show();
    let _ = win.set_focus();
    let _ = app.emit("popup-shown", ());
}

fn toggle_popup(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else { return };
    if win.is_visible().unwrap_or(false) {
        let _ = win.hide();
        return;
    }
    // Odak kaybıyla az önce kapandıysa aynı tıklamada yeniden açma
    let recent = app
        .state::<PopupState>()
        .last_hidden
        .lock()
        .unwrap()
        .map(|t| t.elapsed() < Duration::from_millis(300))
        .unwrap_or(false);
    if !recent {
        show_popup(app);
    }
}

/// Ana pencereyi (Son Çekimler, Ayarlar, Hakkında) açar/öne getirir; açılır pencere kapanır.
/// macOS'ta pencere açıkken Dock simgesi görünür (Regular); kapanınca tepsi uygulamasına döner (Accessory).
pub fn pencere_goster(app: &AppHandle, sayfa: Option<&str>) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    }
    if let Some(w) = app.get_webview_window("pencere") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        if let Some(p) = sayfa {
            let _ = w.emit("navigate", p.to_string());
        }
    }
}

// ------------------------------------------------------------------ özel protokol (ekran://)

fn yanit(kod: u16, tur: &str, govde: Vec<u8>) -> tauri::http::Response<Vec<u8>> {
    tauri::http::Response::builder()
        .status(kod)
        .header("Content-Type", tur)
        .header("Access-Control-Allow-Origin", "*")
        .header("Cache-Control", "no-store")
        .body(govde)
        .unwrap()
}

/// `ekran://localhost/c/<çekim>/<ekran>` (dondurulmuş ekran PNG'si) ve `ekran://localhost/g/<kimlik>` (geçmiş küçük resmi).
fn protokol(app: &AppHandle, istek: &tauri::http::Request<Vec<u8>>) -> tauri::http::Response<Vec<u8>> {
    let parcalar: Vec<&str> = istek.uri().path().trim_matches('/').split('/').collect();
    match parcalar.as_slice() {
        ["c", c, m] => {
            let (Ok(c), Ok(m)) = (c.parse::<u64>(), m.parse::<usize>()) else { return yanit(400, "text/plain", vec![]) };
            match cekim::kaplama_png(app, c, m) {
                Some(jpg) => yanit(200, "image/jpeg", (*jpg).clone()),
                None => yanit(404, "text/plain", vec![]),
            }
        }
        ["g", id] => match cekim::gecmis_yolu(id, "jpg").and_then(|y| std::fs::read(y).ok()) {
            Some(b) => yanit(200, "image/jpeg", b),
            None => yanit(404, "text/plain", vec![]),
        },
        _ => yanit(404, "text/plain", vec![]),
    }
}

// ------------------------------------------------------------------ komut satırı

pub fn probe_cli() {
    let cfg = load_config();
    let e = yakala::ekranlar();
    println!(
        "tShot {} | Platform={} | EkranKaydıİzni={} | Kısayol={} | Ekran={} | Geçmiş={}",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
        yakala::izin_var(),
        cfg.settings.shortcut,
        e.len(),
        cfg.history.len()
    );
    for x in &e {
        println!(" - Ekran {}: {}x{} @({},{}) ölçek={} birincil={}", x.id, x.w, x.h, x.x, x.y, x.olcek, x.birincil);
    }
    println!(" Kayıt klasörü: {}", state::kayit_dizini(&cfg.settings).display());
}

/// Ekranı yakalar ve bellekte PNG'ye kodlar (diske yazmaz); yakalama hattını sınar.
pub fn self_test_cli() -> i32 {
    if !yakala::izin_var() {
        println!("BAŞARISIZ: ekran kaydı izni yok");
        return 1;
    }
    let e = yakala::ekranlar();
    let Some(ilk) = e.first() else {
        println!("BAŞARISIZ: ekran yok");
        return 1;
    };
    match yakala::yakala(ilk, false) {
        Ok(g) => {
            let boyut = g.rgba.len();
            let renkli = g.rgba.chunks_exact(4).step_by(997).any(|p| p[0] != g.rgba[0] || p[1] != g.rgba[1] || p[2] != g.rgba[2]);
            println!("TAMAM: {}x{} piksel ({} bayt), görüntü düz renk değil={}", g.genislik, g.yukseklik, boyut, renkli);
            if renkli { 0 } else { 2 }
        }
        Err(err) => {
            println!("BAŞARISIZ: {err}");
            1
        }
    }
}

pub fn help_cli() {
    println!(
        "tShot {}\n\nKullanım: ekran-alintisi-yoneticisi [SEÇENEK]\n  --probe      Ekranları, izni ve ayarları yazar (yalnız okur)\n  --self-test  Ekranı yakalayıp bellekte kodlar (diske yazmaz)\n  --baslat=KİP Açılışta çekimi başlatır (bolge | pencere | ekran)\n  --goster=SAYFA Açılışta popup | gecmis | ayarlar | hakkinda açar\n  --help       Bu yardımı yazar",
        env!("CARGO_PKG_VERSION")
    );
}

// ------------------------------------------------------------------ tepsi

#[cfg(target_os = "windows")]
fn gorev_cubugu_acik() -> bool {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let sub: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize\0".encode_utf16().collect();
    let val: Vec<u16> = "SystemUsesLightTheme\0".encode_utf16().collect();
    let mut data: u32 = 0;
    let mut cb: u32 = 4;
    let ok = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            windows::core::PCWSTR(sub.as_ptr()),
            windows::core::PCWSTR(val.as_ptr()),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut data as *mut _ as *mut _),
            Some(&mut cb),
        )
    };
    ok.is_ok() && data == 1
}

fn tepsi_ikonu() -> &'static [u8] {
    #[cfg(target_os = "macos")]
    {
        include_bytes!("../icons/tray-template.png")
    }
    #[cfg(target_os = "windows")]
    {
        if gorev_cubugu_acik() { include_bytes!("../icons/tray-dark.png") } else { include_bytes!("../icons/tray-white.png") }
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        include_bytes!("../icons/tray-white.png")
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let baslangic = load_config();
    let baslangic_ayar = baslangic.settings.clone();
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, sc, olay| {
                    if olay.state() != ShortcutState::Pressed {
                        return;
                    }
                    let s = app.state::<Uygulama>().cfg.lock().unwrap().settings.clone();
                    let matches = |k: &str| k.parse::<Shortcut>().map(|p| p == *sc).unwrap_or(false);
                    if matches(&s.shortcut) {
                        cekim::baslat(app, "bolge");
                    } else if matches(&s.shortcut_fullscreen) {
                        cekim::baslat(app, "ekran");
                    } else if matches(&s.shortcut_copy_screen) {
                        cekim::hizli_ekran(app, "kopyala");
                    } else if matches(&s.shortcut_save_screen) {
                        cekim::hizli_ekran(app, "kaydet");
                    }
                })
                .build(),
        )
        .register_uri_scheme_protocol("ekran", |ctx, istek| protokol(ctx.app_handle(), &istek))
        .manage(Uygulama { cfg: Mutex::new(baslangic), cekim: Mutex::new(None), sayac: AtomicU64::new(0) })
        .manage(PopupState { tray_rect: Mutex::new(None), last_hidden: Mutex::new(None) })
        .setup(move |app| {
            std::panic::set_hook(Box::new(|p| state::hata_yaz("panic", &p.to_string())));
            // Tepsi uygulaması: macOS'ta Dock simgesi yalnız ana pencere açıkken görünür.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            // Güncelleme/yeniden kurulum Windows başlangıç kaydını silebiliyor: açılışta yeniden yaz.
            #[cfg(target_os = "windows")]
            if app.state::<Uygulama>().cfg.lock().map(|c| c.settings.start_at_login).unwrap_or(false) {
                apply_windows_startup(true);
            }

            // Windows: kenarlıksız popup'ta gölge, içeriğin çevresine beyaz çerçeve çiziyor.
            #[cfg(target_os = "windows")]
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_shadow(false);
            }

            let en =app.state::<Uygulama>().cfg.lock().map(|c| c.settings.language == "en").unwrap_or(false);
            let (bolge_l, open_l, quit_l) = if en { ("Capture Region", "Open", "Quit") } else { ("Bölge Seç", "Aç", "Çık") };
            let bolge_item = MenuItem::with_id(app, "bolge", bolge_l, true, None::<&str>)?;
            let open_item = MenuItem::with_id(app, "open_app", open_l, true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", quit_l, true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&bolge_item, &open_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("main")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("tShot");
            if let Ok(img) = tauri::image::Image::from_bytes(tepsi_ikonu()) {
                #[cfg(target_os = "macos")]
                {
                    tray_builder = tray_builder.icon_templated(img);
                }
                #[cfg(not(target_os = "macos"))]
                {
                    tray_builder = tray_builder.icon(img);
                }
            } else if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "bolge" => cekim::baslat(app, "bolge"),
                    "open_app" => pencere_goster(app, None),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, rect, .. } = event {
                        let app = tray.app_handle();
                        let scale = app.get_webview_window("main").and_then(|w| w.scale_factor().ok()).unwrap_or(1.0);
                        let p = rect.position.to_physical::<f64>(scale);
                        let sz = rect.size.to_physical::<f64>(scale);
                        *app.state::<PopupState>().tray_rect.lock().unwrap() = Some((p.x, p.y, sz.width, sz.height));
                        toggle_popup(app);
                    }
                })
                .build(app)?;

            // Genel kısayollar; kayıt hatası kullanıcıyı durdurmaz (Ayarlar'da düzeltilir).
            let bos = EkranAyarlari {
                shortcut: String::new(), shortcut_fullscreen: String::new(),
                shortcut_copy_screen: String::new(), shortcut_save_screen: String::new(),
                ..baslangic_ayar.clone()
            };
            if let Err(e) = kisayollari_guncelle(app.handle(), &baslangic_ayar, &bos) {
                eprintln!("{e}");
            }
            // `--baslat=<bolge|pencere|ekran>`: açılışta çekimi hemen başlatır (komut satırı / sınama).
            if let Some(kip) = std::env::args().find_map(|a| a.strip_prefix("--baslat=").map(String::from)) {
                let h = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(1500));
                    cekim::baslat(&h, &kip);
                });
            }
            // `--goster=<popup|gecmis|ayarlar|hakkinda>`: açılışta ilgili pencereyi açar (sınama / ekran görüntüsü).
            if let Some(g) = std::env::args().find_map(|a| a.strip_prefix("--goster=").map(String::from)) {
                let h = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(2000));
                    let h2 = h.clone();
                    let _ = h.run_on_main_thread(move || {
                        if g == "popup" { show_popup(&h2) } else { pencere_goster(&h2, Some(&g)) }
                    });
                });
            }
            let h = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(600));
                cekim::hazirla(&h);
            });
            Ok(())
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::Focused(false) if window.label() == "main" => {
                let _ = window.hide();
                *window.app_handle().state::<PopupState>().last_hidden.lock().unwrap() = Some(Instant::now());
            }
            tauri::WindowEvent::CloseRequested { api, .. } if window.label() == "pencere" => {
                // Kapatınca uygulama tepside kalır; Dock simgesi kalkar.
                api.prevent_close();
                let _ = window.hide();
                #[cfg(target_os = "macos")]
                {
                    let _ = window.app_handle().set_activation_policy(tauri::ActivationPolicy::Accessory);
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            get_config_path,
            open_external,
            update_settings,
            set_shortcut,
            durum,
            izin_ayarlari_ac,
            cekim_baslat,
            cekim_bilgi,
            kaplama_goster,
            cekim_iptal,
            cekim_bitir,
            hata_kaydet,
            gecmis_getir,
            gecmis_sil,
            gecmis_temizle,
            gecmis_kopyala,
            gecmis_goster,
            gecmis_kaydet,
            resize_popup,
            open_settings
        ])
        .build(tauri::generate_context!())
        .expect("error while building ekran-alintisi-yoneticisi")
        .run(|handle, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                // Dock simgesine tıklama: ana pencere
                pencere_goster(handle, None);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (handle, event);
        });
}
