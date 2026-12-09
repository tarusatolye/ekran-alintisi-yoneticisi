use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

pub const URUN: &str = "Ekran Alıntısı Yöneticisi";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EkranAyarlari {
    pub language: String,
    pub theme: String,
    pub start_at_login: bool,
    /// Açılışta ve günde bir otomatik güncelleme denetimi (kullanıcı kapatabilir).
    #[serde(default = "dogru")]
    pub auto_update_check: bool,
    /// Son otomatik denetimin zamanı (ms, Unix); 0 = hiç.
    #[serde(default)]
    pub last_update_check: u64,
    /// Genel kısayol (global-shortcut biçimi, ör. "Control+Shift+4", "PrintScreen").
    #[serde(default = "varsayilan_kisayol")]
    pub shortcut: String,
    /// Tam ekranı yakala ve düzenle kısayolu.
    #[serde(default)]
    pub shortcut_fullscreen: String,
    /// Anında tam ekranı panoya kopyala kısayolu.
    #[serde(default)]
    pub shortcut_copy_screen: String,
    /// Anında tam ekranı klasöre kaydet kısayolu.
    #[serde(default)]
    pub shortcut_save_screen: String,
    /// Kayıt klasörü; boşsa Resimler/Ekran Alıntıları.
    #[serde(default)]
    pub save_dir: String,
    /// Dosya adı kalıbı: {tarih} {saat} {sira} {ekran}.
    #[serde(default = "varsayilan_kalip")]
    pub file_pattern: String,
    /// Her çekimi bitirirken kayıt klasörüne de yaz (kopyalamada da).
    #[serde(default)]
    pub auto_save: bool,
    /// «Kaydet» sonrası görüntüyü panoya da koy.
    #[serde(default)]
    pub copy_on_save: bool,
    /// Fare imleci de görüntüye çizilsin (Windows).
    #[serde(default)]
    pub show_cursor: bool,
    /// Geçmişte tutulacak çekim sayısı (0 = geçmiş kapalı).
    #[serde(default = "varsayilan_gecmis")]
    pub history_limit: u32,
    /// Paylaşım (yükleme) — varsayılan KAPALI; yalnız kullanıcı isterse.
    #[serde(default)]
    pub share_enabled: bool,
    #[serde(default)]
    pub share_url: String,
}

fn dogru() -> bool {
    true
}
pub fn varsayilan_kisayol() -> String {
    if cfg!(target_os = "windows") { "PrintScreen".into() } else { "Control+Shift+4".into() }
}
fn varsayilan_kalip() -> String {
    "Ekran Alıntısı {tarih} {saat}".into()
}
fn varsayilan_gecmis() -> u32 {
    30
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GecmisOgesi {
    pub id: String,
    /// Oluşma zamanı (ms, Unix).
    pub zaman: u64,
    pub genislik: u32,
    pub yukseklik: u32,
    /// Kayıt klasörüne yazıldıysa dosya yolu.
    #[serde(default)]
    pub kayit: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EkranYapilandirma {
    #[serde(default)]
    pub sayac: u32,
    pub settings: EkranAyarlari,
    #[serde(default)]
    pub history: Vec<GecmisOgesi>,
}

pub fn default_config() -> EkranYapilandirma {
    EkranYapilandirma {
        sayac: 0,
        settings: EkranAyarlari {
            language: "tr".to_string(),
            theme: "system".to_string(),
            start_at_login: false,
            auto_update_check: true,
            last_update_check: 0,
            shortcut: varsayilan_kisayol(),
            shortcut_fullscreen: String::new(),
            shortcut_copy_screen: String::new(),
            shortcut_save_screen: String::new(),
            save_dir: String::new(),
            file_pattern: varsayilan_kalip(),
            auto_save: false,
            copy_on_save: false,
            show_cursor: false,
            history_limit: varsayilan_gecmis(),
            share_enabled: false,
            share_url: String::new(),
        },
        history: vec![],
    }
}

fn veri_dizini() -> PathBuf {
    #[cfg(target_os = "windows")]
    if let Ok(appdata) = std::env::var("APPDATA") {
        return PathBuf::from(appdata).join(URUN);
    }
    #[cfg(target_os = "macos")]
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join("Library").join("Application Support").join(URUN);
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".config").join("ekran-alintisi-yoneticisi");
    }
    PathBuf::from("ekran-alintisi-yoneticisi-veri")
}

pub fn config_path() -> PathBuf {
    veri_dizini().join("config.json")
}

/// Hataları `hata.log` dosyasına ekler (tanı için; yalnız bu bilgisayarda).
pub fn hata_yaz(yer: &str, ileti: &str) {
    use std::io::Write;
    let dizin = veri_dizini();
    let _ = std::fs::create_dir_all(&dizin);
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(dizin.join("hata.log")) {
        let _ = writeln!(f, "{} [{yer}] {ileti}", chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f"));
    }
}

pub fn gecmis_dizini() -> PathBuf {
    veri_dizini().join("gecmis")
}

/// Kayıt klasörü: ayar boşsa Resimler/Ekran Alıntıları.
pub fn kayit_dizini(ayar: &EkranAyarlari) -> PathBuf {
    if !ayar.save_dir.trim().is_empty() {
        return PathBuf::from(ayar.save_dir.trim());
    }
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
    PathBuf::from(home).join("Pictures").join("Ekran Alıntıları")
}

pub fn load_config() -> EkranYapilandirma {
    if let Ok(raw) = fs::read_to_string(config_path()) {
        if let Ok(parsed) = serde_json::from_str::<EkranYapilandirma>(&raw) {
            return parsed;
        }
    }
    default_config()
}

pub fn save_config(cfg: &EkranYapilandirma) {
    let path = config_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = fs::write(path, json);
    }
}

pub fn apply_windows_startup(enabled: bool) {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::System::Registry::{
            RegCloseKey, RegDeleteValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER,
            KEY_SET_VALUE, REG_SZ,
        };
        let sub: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Run\0"
            .encode_utf16()
            .collect();
        let val_name: Vec<u16> = "tShot\0".encode_utf16().collect();
        // Eski sürümlerin yazdığı başlangıç kaydı (eski ürün adı) çift kayıt bırakmasın diye silinir.
        let eski_ad: Vec<u16> = "Ekran Alıntısı Yöneticisi\0".encode_utf16().collect();
        let mut hkey = HKEY::default();
        unsafe {
            if RegOpenKeyExW(
                HKEY_CURRENT_USER,
                windows::core::PCWSTR(sub.as_ptr()),
                0,
                KEY_SET_VALUE,
                &mut hkey,
            )
            .is_ok()
            {
                let _ = RegDeleteValueW(hkey, windows::core::PCWSTR(eski_ad.as_ptr()));
                if enabled {
                    if let Ok(exe) = std::env::current_exe() {
                        let cmd = format!("\"{}\"", exe.to_string_lossy());
                        let mut wide: Vec<u16> = cmd.encode_utf16().collect();
                        wide.push(0);
                        let bytes = std::slice::from_raw_parts(
                            wide.as_ptr() as *const u8,
                            wide.len() * std::mem::size_of::<u16>(),
                        );
                        let _ = RegSetValueExW(
                            hkey,
                            windows::core::PCWSTR(val_name.as_ptr()),
                            0,
                            REG_SZ,
                            Some(bytes),
                        );
                    }
                } else {
                    let _ = RegDeleteValueW(hkey, windows::core::PCWSTR(val_name.as_ptr()));
                }
                let _ = RegCloseKey(hkey);
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        // Login item via a per-user LaunchAgent.
        if let Some(home) = std::env::var_os("HOME") {
            let dir = std::path::Path::new(&home).join("Library/LaunchAgents");
            let plist = dir.join("tr.tarus.ekran-alintisi-yoneticisi.plist");
            if enabled {
                if let Ok(exe) = std::env::current_exe() {
                    let _ = std::fs::create_dir_all(&dir);
                    let body = format!(
                        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\"><dict>\n<key>Label</key><string>tr.tarus.ekran-alintisi-yoneticisi</string>\n<key>ProgramArguments</key><array><string>{}</string></array>\n<key>RunAtLoad</key><true/>\n</dict></plist>\n",
                        exe.to_string_lossy()
                    );
                    let _ = std::fs::write(&plist, body);
                }
            } else {
                let _ = std::fs::remove_file(&plist);
            }
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let _ = enabled;
}
