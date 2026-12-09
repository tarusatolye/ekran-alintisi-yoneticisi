//! Ekran yakalama katmanı. Platform ayrımı: `macos.rs`, `windows.rs`, `other.rs`.
//! Koordinatlar: `Ekran` ve pencere dikdörtgenleri işletim sisteminin genel (global) birimindedir
//! (macOS: nokta, Windows: fiziksel piksel); `css_katsayi` bu birimi web görünümünün CSS pikseline çevirir.

use serde::Serialize;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "macos")]
use macos as sys;
#[cfg(target_os = "windows")]
mod windows;
#[cfg(target_os = "windows")]
use windows as sys;
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod other;
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
use other as sys;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ekran {
    pub id: u32,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// Arka plan ölçeği (Retina = 2).
    pub olcek: f64,
    pub birincil: bool,
    /// İşletim sistemi birimi → CSS pikseli katsayısı (macOS 1, Windows 1/ölçek).
    pub css_katsayi: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dikdortgen {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub ad: String,
}

pub struct Goruntu {
    pub genislik: u32,
    pub yukseklik: u32,
    pub rgba: Vec<u8>,
}

pub fn ekranlar() -> Vec<Ekran> {
    sys::ekranlar()
}

/// `imlecli`: fare imleci de çizilir (yalnız Windows; diğer platformlarda yok sayılır).
pub fn yakala(e: &Ekran, imlecli: bool) -> Result<Goruntu, String> {
    #[cfg(target_os = "windows")]
    return sys::yakala(e, imlecli);
    #[cfg(not(target_os = "windows"))]
    {
        let _ = imlecli;
        sys::yakala(e)
    }
}

/// Ekranın üstündeki pencereler (öndekinden arkadakine), ekran-yerel CSS pikselinde.
pub fn pencereler(e: &Ekran) -> Vec<Dikdortgen> {
    let k = e.css_katsayi;
    sys::pencereler()
        .into_iter()
        .filter_map(|p| {
            // Ekranla kesişimi
            let (x0, y0) = (p.x.max(e.x), p.y.max(e.y));
            let (x1, y1) = ((p.x + p.w).min(e.x + e.w), (p.y + p.h).min(e.y + e.h));
            if x1 - x0 < 8.0 || y1 - y0 < 8.0 {
                return None;
            }
            Some(Dikdortgen { x: (x0 - e.x) * k, y: (y0 - e.y) * k, w: (x1 - x0) * k, h: (y1 - y0) * k, ad: p.ad })
        })
        .collect()
}

/// İmlecin genel konumu (işletim sistemi birimi).
pub fn imlec() -> Option<(f64, f64)> {
    sys::imlec()
}

/// Ekran kaydı izni var mı? (macOS dışında her zaman evet.)
pub fn izin_var() -> bool {
    sys::izin_var()
}

/// Sistem iznini ister (macOS'ta ilk seferde sistem iletişim kutusu).
pub fn izin_iste() -> bool {
    sys::izin_iste()
}

/// Sistem ayarlarında ilgili sayfayı açar.
pub fn izin_ayarlari_ac() {
    sys::izin_ayarlari_ac()
}

/// Bu uygulamanın kendi penceresi sayılmayacak süreç kimliği.
pub fn kendi_pid() -> u32 {
    std::process::id()
}
