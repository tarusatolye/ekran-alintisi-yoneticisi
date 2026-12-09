//! Panoya görüntü / metin yazma (macOS: ana iş parçacığında doğrudan NSPasteboard PNG; diğerleri: arboard).
use arboard::{Clipboard, ImageData};
use std::borrow::Cow;
use tauri::AppHandle;

pub fn png_kopyala(png: &[u8]) -> Result<(), String> {
    let img = image::load_from_memory_with_format(png, image::ImageFormat::Png).map_err(|e| e.to_string())?.to_rgba8();
    let (w, h) = (img.width() as usize, img.height() as usize);
    let bytes = img.into_raw();
    // Başka bir uygulama (pano geçmişi, uzak masaüstü…) panoyu tuttuğunda yazım "pano açık değil (1418)" gibi
    // geçici hatalarla düşebilir; kısa aralıklarla birkaç kez yeniden dene.
    yeniden_dene(|| {
        let mut pano = Clipboard::new().map_err(|e| e.to_string())?;
        pano.set_image(ImageData { width: w, height: h, bytes: Cow::Borrowed(&bytes) }).map_err(|e| e.to_string())
    })
}

fn yeniden_dene(mut yap: impl FnMut() -> Result<(), String>) -> Result<(), String> {
    let mut son = String::new();
    for deneme in 0..6 {
        if deneme > 0 {
            std::thread::sleep(std::time::Duration::from_millis(60 * deneme));
        }
        match yap() {
            Ok(()) => return Ok(()),
            Err(e) => son = e,
        }
    }
    Err(son)
}

/// Ana uygulama tutamacı üzerinden panoya kopyalar: macOS'ta doğrudan AppKit ana iş parçacığında
/// ham PNG baytlarını `NSPasteboard`'a yazar (çift PNG çözme/kodlama ve iş parçacığı yarışı olmaz).
pub fn png_kopyala_app(app: &AppHandle, png: &[u8]) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let veri = png.to_vec();
        let (tx, rx) = std::sync::mpsc::sync_channel(1);
        app.run_on_main_thread(move || {
            let res = macos_png_yaz(&veri).or_else(|_| png_kopyala(&veri));
            let _ = tx.send(res);
        })
        .map_err(|e| e.to_string())?;
        return rx.recv().map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        png_kopyala(png)
    }
}

#[cfg(target_os = "macos")]
fn macos_png_yaz(png: &[u8]) -> Result<(), String> {
    use objc2::runtime::{AnyObject, Bool};
    use objc2::{class, msg_send};
    unsafe {
        let pb: *mut AnyObject = msg_send![class!(NSPasteboard), generalPasteboard];
        if pb.is_null() {
            return Err("NSPasteboard alınamadı".into());
        }
        let _: isize = msg_send![pb, clearContents];
        let data: *mut AnyObject = msg_send![class!(NSData), dataWithBytes: png.as_ptr(), length: png.len()];
        let uti: *mut AnyObject = msg_send![class!(NSString), stringWithUTF8String: c"public.png".as_ptr()];
        if data.is_null() || uti.is_null() {
            return Err("NSData/NSString oluşturulamadı".into());
        }
        let ok: Bool = msg_send![pb, setData: data, forType: uti];
        if ok.as_bool() {
            Ok(())
        } else {
            Err("NSPasteboard setData başarısız".into())
        }
    }
}

pub fn metin_kopyala(metin: &str) -> Result<(), String> {
    yeniden_dene(|| Clipboard::new().map_err(|e| e.to_string())?.set_text(metin.to_string()).map_err(|e| e.to_string()))
}
