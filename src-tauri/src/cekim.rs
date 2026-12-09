//! Çekim oturumu: yakalama → kaplama pencereleri → çıktı (kopyala/kaydet/paylaş) → geçmiş.
use crate::state::{self, GecmisOgesi};
use crate::{pano, paylas, yakala, Uygulama};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub struct EkranCekimi {
    pub ekran: yakala::Ekran,
    pub png: Arc<Vec<u8>>,
    pub genislik: u32,
    pub yukseklik: u32,
}

pub struct AktifCekim {
    pub id: u64,
    pub kip: String,
    pub ekranlar: Vec<EkranCekimi>,
    /// Çekim anında imlecin bulunduğu ekranın sırası.
    pub imlec_ekrani: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CekimBilgisi {
    pub kip: String,
    pub genislik: f64,
    pub yukseklik: f64,
    pub olcek: f64,
    pub imlec_burada: bool,
    pub pencereler: Vec<yakala::Dikdortgen>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BitisSonucu {
    pub mesaj: String,
    pub yol: Option<String>,
}

fn png_kodla(g: &yakala::Goruntu) -> Result<Vec<u8>, String> {
    use image::codecs::png::{CompressionType, FilterType, PngEncoder};
    use image::ImageEncoder;
    let mut cikti = Vec::with_capacity(g.rgba.len() / 3);
    PngEncoder::new_with_quality(&mut cikti, CompressionType::Fast, FilterType::NoFilter)
        .write_image(&g.rgba, g.genislik, g.yukseklik, image::ExtendedColorType::Rgba8)
        .map_err(|e| e.to_string())?;
    Ok(cikti)
}

/// Kaplama önizlemesi için hızlı JPEG (küçük boyut + anında WebKit decode).
fn onizleme_kodla(g: &yakala::Goruntu) -> Result<Vec<u8>, String> {
    use image::codecs::jpeg::JpegEncoder;
    use image::ImageEncoder;
    let mut rgb = Vec::with_capacity((g.genislik as usize) * (g.yukseklik as usize) * 3);
    for px in g.rgba.chunks_exact(4) {
        rgb.push(px[0]);
        rgb.push(px[1]);
        rgb.push(px[2]);
    }
    let mut cikti = Vec::with_capacity(rgb.len() / 8);
    JpegEncoder::new_with_quality(&mut cikti, 92)
        .write_image(&rgb, g.genislik, g.yukseklik, image::ExtendedColorType::Rgb8)
        .map_err(|e| e.to_string())?;
    Ok(cikti)
}

fn imlec_ekrani_bul(ekranlar: &[yakala::Ekran]) -> usize {
    yakala::imlec()
        .and_then(|(cx, cy)| ekranlar.iter().position(|e| cx >= e.x && cx < e.x + e.w && cy >= e.y && cy < e.y + e.h))
        .or_else(|| ekranlar.iter().position(|e| e.birincil))
        .unwrap_or(0)
}

/// Kaplama açmadan imlecin bulunduğu ekranı doğrudan yakalar ve panoya kopyalar veya kaydeder.
pub fn hizli_ekran(app: &AppHandle, eylem: &str) {
    let app = app.clone();
    let eylem = eylem.to_string();
    std::thread::spawn(move || {
        if !yakala::izin_var() {
            yakala::izin_iste();
            let _ = app.emit("izin-gerekli", ());
            crate::pencere_goster(&app, Some("gecmis"));
            return;
        }
        let mut ekranlar = yakala::ekranlar();
        if ekranlar.is_empty() {
            return;
        }
        let idx = imlec_ekrani_bul(&ekranlar);
        let e = ekranlar.swap_remove(idx);
        let imlecli = app.state::<Uygulama>().cfg.lock().unwrap().settings.show_cursor;
        let g = match yakala::yakala(&e, imlecli) {
            Ok(g) => g,
            Err(err) => { crate::state::hata_yaz("hizli-yakala", &err); let _ = app.emit("cekim-hata", err); return; }
        };
        let png = match png_kodla(&g) {
            Ok(p) => p,
            Err(err) => { crate::state::hata_yaz("hizli-png", &err); let _ = app.emit("cekim-hata", err); return; }
        };
        if let Err(err) = bitir(&app, png, &eylem, idx) {
            crate::state::hata_yaz("hizli-bitir", &err);
            let _ = app.emit("cekim-hata", err);
        }
    });
}

/// Çekimi başlatır. `kip`: bolge | pencere | ekran. Arka plan iş parçacığında çalışır.
pub fn baslat(app: &AppHandle, kip: &str) {
    let app = app.clone();
    let kip = kip.to_string();
    std::thread::spawn(move || {
        if let Err(e) = baslat_ic(&app, &kip) {
            crate::state::hata_yaz("cekim-baslat", &e);
            let _ = app.emit("cekim-hata", e);
        }
    });
}

fn baslat_ic(app: &AppHandle, kip: &str) -> Result<(), String> {
    let uyg = app.state::<Uygulama>();
    if uyg.cekim.lock().unwrap().is_some() {
        return Ok(()); // zaten çekim sürüyor
    }
    if !yakala::izin_var() {
        yakala::izin_iste();
        let _ = app.emit("izin-gerekli", ());
        crate::pencere_goster(app, Some("gecmis"));
        return Err("izin".into());
    }
    // Açık popup görüntüye girmesin
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            std::thread::sleep(std::time::Duration::from_millis(220));
        }
    }
    let ekranlar = yakala::ekranlar();
    if ekranlar.is_empty() {
        return Err("ekran bulunamadı".into());
    }
    let imlec_ekrani = imlec_ekrani_bul(&ekranlar);

    // Her ekranı paralel yakala + kodla
    let imlecli = uyg.cfg.lock().unwrap().settings.show_cursor;
    let isler: Vec<_> = ekranlar
        .iter()
        .cloned()
        .map(|e| {
            std::thread::spawn(move || -> Result<EkranCekimi, String> {
                let g = yakala::yakala(&e, imlecli)?;
                let jpg = onizleme_kodla(&g)?;
                Ok(EkranCekimi { ekran: e, genislik: g.genislik, yukseklik: g.yukseklik, png: Arc::new(jpg) })
            })
        })
        .collect();
    let mut cekilen = vec![];
    for is in isler {
        cekilen.push(is.join().map_err(|_| "yakalama iş parçacığı çöktü".to_string())??);
    }

    let id = uyg.sayac.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
    let ekran_listesi: Vec<yakala::Ekran> = cekilen.iter().map(|c| c.ekran.clone()).collect();
    *uyg.cekim.lock().unwrap() = Some(AktifCekim { id, kip: kip.to_string(), ekranlar: cekilen, imlec_ekrani });

    let mut siralar: Vec<usize> = (0..ekran_listesi.len()).collect();
    if let Some(pos) = siralar.iter().position(|&idx| idx == imlec_ekrani) {
        siralar.swap(0, pos);
    }
    for i in siralar {
        let e = &ekran_listesi[i];
        let etiket = format!("kaplama-{i}");
        if let Some(win) = app.get_webview_window(&etiket) {
            #[cfg(target_os = "macos")]
            {
                let _ = win.set_position(tauri::LogicalPosition::new(e.x, e.y));
                let _ = win.set_size(tauri::LogicalSize::new(e.w, e.h));
            }
            #[cfg(target_os = "windows")]
            {
                let _ = win.set_position(tauri::PhysicalPosition::new(e.x as i32, e.y as i32));
                let _ = win.set_size(tauri::PhysicalSize::new(e.w as u32, e.h as u32));
            }
            kaplama_duzeyi(app, &win);
            let _ = app.emit_to(&etiket, "kaplama-guncelle", serde_json::json!({ "cekim": id, "ekran": i }));
            continue;
        }
        let mut url = format!("index.html?view=kaplama&c={id}&m={i}");
        if i == imlec_ekrani {
            if let Ok(t) = std::env::var("EKRAN_TEST") {
                url.push_str(&format!("&test={t}"));
                if let Ok(e) = std::env::var("EKRAN_TEST_EYLEM") {
                    url.push_str(&format!("&eylem={e}"));
                }
            }
        }
        let ust = WebviewWindowBuilder::new(app, &etiket, WebviewUrl::App(url.into()))
            .title("")
            .decorations(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .visible(false)
            .focused(false)
            .accept_first_mouse(true)
            .transparent(true);
        #[cfg(target_os = "macos")]
        let ust = ust.position(e.x, e.y).inner_size(e.w, e.h);
        match ust.build() {
            Ok(win) => {
                #[cfg(target_os = "windows")]
                {
                    let _ = win.set_position(tauri::PhysicalPosition::new(e.x as i32, e.y as i32));
                    let _ = win.set_size(tauri::PhysicalSize::new(e.w as u32, e.h as u32));
                }
                kaplama_duzeyi(app, &win);
            }
            Err(err) => {
                kapat_hepsi(app);
                return Err(format!("kaplama penceresi açılamadı: {err}"));
            }
        }
    }
    Ok(())
}

/// Uygulama açılışında her monitör için gizli kaplama WebView'unu önceden ısıtır.
pub fn hazirla(app: &AppHandle) {
    let ekranlar = yakala::ekranlar();
    for (i, e) in ekranlar.iter().enumerate() {
        let etiket = format!("kaplama-{i}");
        if app.get_webview_window(&etiket).is_some() {
            continue;
        }
        let url = format!("index.html?view=kaplama&c=0&m={i}");
        let ust = WebviewWindowBuilder::new(app, &etiket, WebviewUrl::App(url.into()))
            .title("")
            .decorations(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .visible(false)
            .focused(false)
            .accept_first_mouse(true)
            .transparent(true);
        #[cfg(target_os = "macos")]
        let ust = ust.position(e.x, e.y).inner_size(e.w, e.h);
        if let Ok(win) = ust.build() {
            #[cfg(target_os = "windows")]
            {
                let _ = win.set_position(tauri::PhysicalPosition::new(e.x as i32, e.y as i32));
                let _ = win.set_size(tauri::PhysicalSize::new(e.w as u32, e.h as u32));
            }
            kaplama_duzeyi(app, &win);
        }
    }
}

/// macOS: kaplama menü çubuğunun ve Dock'un üstünde, tüm Space'lerde (tam ekran uygulamalar dahil) görünür.
fn kaplama_duzeyi(app: &AppHandle, win: &tauri::WebviewWindow) {
    #[cfg(target_os = "macos")]
    {
        let w = win.clone();
        let _ = app.run_on_main_thread(move || {
            if let Ok(ptr) = w.ns_window() {
                unsafe {
                    use objc2::msg_send;
                    use objc2::runtime::AnyObject;
                    let nsw: &AnyObject = &*(ptr as *mut AnyObject);
                    // NSPopUpMenuWindowLevel (101) > menü çubuğu (24) ve Dock (20)
                    let _: () = msg_send![nsw, setLevel: 101isize];
                    // canJoinAllSpaces | stationary | fullScreenAuxiliary
                    let _: () = msg_send![nsw, setCollectionBehavior: 273usize];
                }
            }
        });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, win);
}

pub fn kapat_hepsi(app: &AppHandle) {
    *app.state::<Uygulama>().cekim.lock().unwrap() = None;
    for (etiket, w) in app.webview_windows() {
        if etiket.starts_with("kaplama-") {
            let _ = w.hide();
            let _ = w.emit("kaplama-temizle", ());
        }
    }
}

pub fn bilgi(app: &AppHandle, cekim: u64, idx: usize) -> Result<CekimBilgisi, String> {
    let uyg = app.state::<Uygulama>();
    let kilit = uyg.cekim.lock().unwrap();
    let c = kilit.as_ref().filter(|c| c.id == cekim).ok_or("çekim oturumu yok")?;
    let e = c.ekranlar.get(idx).ok_or("ekran yok")?;
    Ok(CekimBilgisi {
        kip: c.kip.clone(),
        genislik: e.ekran.w * e.ekran.css_katsayi,
        yukseklik: e.ekran.h * e.ekran.css_katsayi,
        olcek: e.ekran.olcek,
        imlec_burada: c.imlec_ekrani == idx,
        pencereler: if c.kip == "pencere" { yakala::pencereler(&e.ekran) } else { vec![] },
    })
}

pub fn kaplama_png(app: &AppHandle, cekim: u64, idx: usize) -> Option<Arc<Vec<u8>>> {
    let uyg = app.state::<Uygulama>();
    let kilit = uyg.cekim.lock().unwrap();
    kilit.as_ref().filter(|c| c.id == cekim).and_then(|c| c.ekranlar.get(idx)).map(|e| e.png.clone())
}

// ------------------------------------------------------------------ çıktı

fn simdi_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn dosya_adi_temizle(ad: &str) -> String {
    let t: String = ad.chars().map(|c| if "/\\:*?\"<>|".contains(c) || c.is_control() { '-' } else { c }).collect();
    let t = t.trim().trim_matches('.').to_string();
    if t.is_empty() { "Ekran Alıntısı".into() } else { t }
}

/// Kalıbı açar: {tarih} → 2026-12-06, {saat} → 14.05.09, {sira} → 001, {ekran} → ekran numarası.
pub fn dosya_adi(kalip: &str, sira: u32, ekran: usize) -> String {
    let simdi = chrono::Local::now();
    let ad = kalip
        .replace("{tarih}", &simdi.format("%Y-%m-%d").to_string())
        .replace("{saat}", &simdi.format("%H.%M.%S").to_string())
        .replace("{sira}", &format!("{sira:03}"))
        .replace("{ekran}", &(ekran + 1).to_string());
    dosya_adi_temizle(&ad)
}

fn benzersiz_yol(dizin: &PathBuf, ad: &str) -> PathBuf {
    let mut yol = dizin.join(format!("{ad}.png"));
    let mut n = 2;
    while yol.exists() {
        yol = dizin.join(format!("{ad} ({n}).png"));
        n += 1;
    }
    yol
}

fn kayit_yaz(app: &AppHandle, png: &[u8], ekran: usize) -> Result<PathBuf, String> {
    let uyg = app.state::<Uygulama>();
    let (dizin, kalip, sira) = {
        let mut c = uyg.cfg.lock().unwrap();
        c.sayac += 1;
        let r = (state::kayit_dizini(&c.settings), c.settings.file_pattern.clone(), c.sayac);
        state::save_config(&c);
        r
    };
    fs::create_dir_all(&dizin).map_err(|e| format!("klasör oluşturulamadı: {e}"))?;
    let yol = benzersiz_yol(&dizin, &dosya_adi(&kalip, sira, ekran));
    fs::write(&yol, png).map_err(|e| format!("dosya yazılamadı: {e}"))?;
    Ok(yol)
}

fn gecmise_ekle(app: &AppHandle, png: &[u8], kayit: Option<String>) {
    let uyg = app.state::<Uygulama>();
    if uyg.cfg.lock().unwrap().settings.history_limit == 0 {
        return;
    }
    let Ok(img) = image::load_from_memory_with_format(png, image::ImageFormat::Png) else { return };
    let (w, h) = (img.width(), img.height());
    let id = format!("g{}", simdi_ms());
    let dizin = state::gecmis_dizini();
    if fs::create_dir_all(&dizin).is_err() {
        return;
    }
    let _ = fs::write(dizin.join(format!("{id}.png")), png);
    let kucuk = image::imageops::thumbnail(&img.to_rgb8(), 360, (360.0 * h as f64 / w.max(1) as f64).max(1.0) as u32);
    let _ = kucuk.save_with_format(dizin.join(format!("{id}.jpg")), image::ImageFormat::Jpeg);
    let mut c = uyg.cfg.lock().unwrap();
    c.history.insert(0, GecmisOgesi { id, zaman: simdi_ms(), genislik: w, yukseklik: h, kayit });
    let sinir = c.settings.history_limit as usize;
    while c.history.len() > sinir {
        if let Some(eski) = c.history.pop() {
            let _ = fs::remove_file(dizin.join(format!("{}.png", eski.id)));
            let _ = fs::remove_file(dizin.join(format!("{}.jpg", eski.id)));
        }
    }
    state::save_config(&c);
    drop(c);
    let _ = app.emit("gecmis-changed", ());
}

/// Anotasyonlu PNG'yi işler. `eylem`: kopyala | kaydet | paylas.
pub fn bitir(app: &AppHandle, png: Vec<u8>, eylem: &str, ekran: usize) -> Result<BitisSonucu, String> {
    let uyg = app.state::<Uygulama>();
    let (otomatik, kopya_da, paylasim, adres) = {
        let c = uyg.cfg.lock().unwrap();
        let s = &c.settings;
        (s.auto_save, s.copy_on_save, s.share_enabled, s.share_url.clone())
    };
    let mut yol: Option<String> = None;
    let mesaj;
    match eylem {
        "kopyala" => {
            pano::png_kopyala_app(app, &png)?;
            if otomatik {
                yol = Some(kayit_yaz(app, &png, ekran)?.to_string_lossy().to_string());
            }
            mesaj = "kopyalandi".to_string();
        }
        "kaydet" => {
            let p = kayit_yaz(app, &png, ekran)?;
            yol = Some(p.to_string_lossy().to_string());
            if kopya_da {
                let _ = pano::png_kopyala_app(app, &png);
            }
            mesaj = "kaydedildi".to_string();
        }
        "paylas" => {
            if !paylasim {
                return Err("paylaşım kapalı".into());
            }
            let ad = format!("ekran-{}", simdi_ms());
            let url = paylas::yukle(&adres, &png, &ad)?;
            let _ = pano::metin_kopyala(&url);
            mesaj = format!("paylasildi:{url}");
        }
        _ => return Err("bilinmeyen eylem".into()),
    }
    let app2 = app.clone();
    let yol2 = yol.clone();
    std::thread::spawn(move || gecmise_ekle(&app2, &png, yol2));
    Ok(BitisSonucu { mesaj, yol })
}

// ------------------------------------------------------------------ geçmiş

pub fn gecmis_yolu(id: &str, uzanti: &str) -> Option<PathBuf> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return None;
    }
    Some(state::gecmis_dizini().join(format!("{id}.{uzanti}")))
}

pub fn gecmis_sil(app: &AppHandle, id: &str) {
    let uyg = app.state::<Uygulama>();
    {
        let mut c = uyg.cfg.lock().unwrap();
        c.history.retain(|g| g.id != id);
        state::save_config(&c);
    }
    for u in ["png", "jpg"] {
        if let Some(y) = gecmis_yolu(id, u) {
            let _ = fs::remove_file(y);
        }
    }
    let _ = app.emit("gecmis-changed", ());
}

pub fn gecmis_temizle(app: &AppHandle) {
    let uyg = app.state::<Uygulama>();
    let idler: Vec<String> = uyg.cfg.lock().unwrap().history.iter().map(|g| g.id.clone()).collect();
    for id in idler {
        gecmis_sil(app, &id);
    }
}
