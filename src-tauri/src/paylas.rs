//! İsteğe bağlı paylaşım: PNG'yi kullanıcının girdiği adrese multipart olarak gönderir.
//! Varsayılan kapalı; yalnız Ayarlar'da açıksa ve kullanıcı «Paylaş»a bastığında çağrılır.
use std::time::Duration;

fn adres_gecerli(u: &str) -> bool {
    let yerel = u.starts_with("http://localhost") || u.starts_with("http://127.0.0.1");
    (u.starts_with("https://") || yerel) && !u.chars().any(|c| c.is_whitespace() || c.is_control())
}

/// Yanıt: gövde `http(s)://` ile başlıyorsa o metin; JSON ise `url` alanı.
pub fn yukle(adres: &str, png: &[u8], ad: &str) -> Result<String, String> {
    if !adres_gecerli(adres) {
        return Err("paylaşım adresi geçersiz (https:// olmalı)".into());
    }
    let sinir = "----tarusEkranSinir7d2f";
    let mut govde: Vec<u8> = Vec::with_capacity(png.len() + 512);
    govde.extend_from_slice(
        format!("--{sinir}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{ad}.png\"\r\nContent-Type: image/png\r\n\r\n").as_bytes(),
    );
    govde.extend_from_slice(png);
    govde.extend_from_slice(format!("\r\n--{sinir}--\r\n").as_bytes());
    let yanit = ureq::post(adres)
        .timeout(Duration::from_secs(30))
        .set("Content-Type", &format!("multipart/form-data; boundary={sinir}"))
        .send_bytes(&govde)
        .map_err(|e| format!("yükleme başarısız: {e}"))?
        .into_string()
        .map_err(|e| e.to_string())?;
    let metin = yanit.trim();
    if metin.starts_with("http://") || metin.starts_with("https://") {
        return Ok(metin.lines().next().unwrap_or("").to_string());
    }
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(metin) {
        if let Some(u) = v.get("url").and_then(|u| u.as_str()) {
            return Ok(u.to_string());
        }
    }
    Err("sunucu bir bağlantı döndürmedi".into())
}
