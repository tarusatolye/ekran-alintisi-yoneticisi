use super::{Dikdortgen, Ekran, Goruntu};
use core_foundation::base::{CFType, TCFType};
use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
use core_foundation::number::CFNumber;
use core_foundation::string::CFString;
use core_graphics::access::ScreenCaptureAccess;
use core_graphics::display::CGDisplay;
use core_graphics::event::CGEvent;
use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};
use core_graphics::window::{copy_window_info, kCGNullWindowID, kCGWindowListExcludeDesktopElements, kCGWindowListOptionOnScreenOnly};

pub fn ekranlar() -> Vec<Ekran> {
    let ids = CGDisplay::active_displays().unwrap_or_default();
    ids.into_iter()
        .map(|id| {
            let d = CGDisplay::new(id);
            let b = d.bounds();
            // Arka plan ölçeği: piksel genişliği / nokta genişliği
            let olcek = if b.size.width > 0.0 { d.pixels_wide() as f64 / b.size.width } else { 1.0 };
            Ekran {
                id,
                x: b.origin.x,
                y: b.origin.y,
                w: b.size.width,
                h: b.size.height,
                olcek: if olcek >= 1.0 { olcek } else { 1.0 },
                birincil: d.is_main(),
                css_katsayi: 1.0,
            }
        })
        .collect()
}

pub fn yakala(e: &Ekran) -> Result<Goruntu, String> {
    let img = CGDisplay::new(e.id).image().ok_or_else(|| "ekran görüntüsü alınamadı".to_string())?;
    let (w, h, bpr) = (img.width(), img.height(), img.bytes_per_row());
    let data = img.data();
    let bytes = data.bytes();
    if bytes.len() < bpr * h || bpr < w * 4 {
        return Err("beklenmeyen piksel biçimi".into());
    }
    // BGRA (premultiplied, alfa kullanılmaz) → RGBA
    let mut rgba = Vec::with_capacity(w * h * 4);
    for y in 0..h {
        let satir = &bytes[y * bpr..y * bpr + w * 4];
        for px in satir.chunks_exact(4) {
            rgba.extend_from_slice(&[px[2], px[1], px[0], 255]);
        }
    }
    Ok(Goruntu { genislik: w as u32, yukseklik: h as u32, rgba })
}

fn sayi(d: &CFDictionary<CFString, CFType>, anahtar: &str) -> Option<f64> {
    d.find(CFString::new(anahtar)).and_then(|v| v.downcast::<CFNumber>()).and_then(|n| n.to_f64())
}

pub fn pencereler() -> Vec<Dikdortgen> {
    let kendi = super::kendi_pid() as f64;
    let secenek = kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements;
    let Some(liste) = copy_window_info(secenek, kCGNullWindowID) else { return vec![] };
    let mut cikti = vec![];
    for oge in liste.iter() {
        let d: CFDictionary<CFString, CFType> = unsafe { CFDictionary::wrap_under_get_rule(*oge as CFDictionaryRef) };
        if sayi(&d, "kCGWindowLayer").unwrap_or(1.0) != 0.0 || sayi(&d, "kCGWindowOwnerPID") == Some(kendi) {
            continue;
        }
        if sayi(&d, "kCGWindowAlpha").unwrap_or(1.0) < 0.05 {
            continue;
        }
        let Some(b) = d.find(CFString::new("kCGWindowBounds")).and_then(|v| v.downcast::<CFDictionary>()) else { continue };
        let al = |k: &str| -> Option<f64> {
            let anahtar = CFString::new(k);
            let p = b.find(anahtar.as_concrete_TypeRef() as *const _)?;
            let t = unsafe { CFType::wrap_under_get_rule(*p as _) };
            t.downcast::<CFNumber>().and_then(|n| n.to_f64())
        };
        let (Some(x), Some(y), Some(w), Some(h)) = (al("X"), al("Y"), al("Width"), al("Height")) else { continue };
        if w < 40.0 || h < 40.0 {
            continue;
        }
        let ad = d
            .find(CFString::new("kCGWindowOwnerName"))
            .and_then(|v| v.downcast::<CFString>())
            .map(|s| s.to_string())
            .unwrap_or_default();
        cikti.push(Dikdortgen { x, y, w, h, ad });
    }
    cikti
}

pub fn imlec() -> Option<(f64, f64)> {
    let kaynak = CGEventSource::new(CGEventSourceStateID::HIDSystemState).ok()?;
    let olay = CGEvent::new(kaynak).ok()?;
    let p = olay.location();
    Some((p.x, p.y))
}

pub fn izin_var() -> bool {
    ScreenCaptureAccess.preflight()
}

pub fn izin_iste() -> bool {
    ScreenCaptureAccess.request()
}

pub fn izin_ayarlari_ac() {
    let _ = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")
        .spawn();
}
