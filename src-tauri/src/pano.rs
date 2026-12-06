//! Panoya görüntü / metin yazma (arboard).
use arboard::{Clipboard, ImageData};
use std::borrow::Cow;

pub fn png_kopyala(png: &[u8]) -> Result<(), String> {
    let img = image::load_from_memory_with_format(png, image::ImageFormat::Png).map_err(|e| e.to_string())?.to_rgba8();
    let (w, h) = (img.width() as usize, img.height() as usize);
    let mut pano = Clipboard::new().map_err(|e| e.to_string())?;
    pano.set_image(ImageData { width: w, height: h, bytes: Cow::Owned(img.into_raw()) }).map_err(|e| e.to_string())
}

pub fn metin_kopyala(metin: &str) -> Result<(), String> {
    Clipboard::new().map_err(|e| e.to_string())?.set_text(metin.to_string()).map_err(|e| e.to_string())
}
