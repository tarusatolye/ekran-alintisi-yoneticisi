//! macOS ve Windows dışı platformlar için boş uygulama (derleme bütünlüğü; yakalama desteklenmez).
use super::{Dikdortgen, Ekran, Goruntu};

pub fn ekranlar() -> Vec<Ekran> {
    vec![]
}
pub fn yakala(_e: &Ekran) -> Result<Goruntu, String> {
    Err("bu platformda ekran yakalama desteklenmiyor".into())
}
pub fn pencereler() -> Vec<Dikdortgen> {
    vec![]
}
pub fn imlec() -> Option<(f64, f64)> {
    None
}
pub fn izin_var() -> bool {
    true
}
pub fn izin_iste() -> bool {
    true
}
pub fn izin_ayarlari_ac() {}
