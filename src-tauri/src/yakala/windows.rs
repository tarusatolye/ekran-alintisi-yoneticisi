//! Windows ekran yakalama (GDI BitBlt) ve pencere listesi. DİKKAT: bu dosya macOS'ta derlenemez;
//! yazıldı fakat bu geliştirme makinesinden denenmedi (bkz. docs/TASARIM.md §4).
use super::{Dikdortgen, Ekran, Goruntu};
use std::ffi::c_void;
use windows::Win32::Foundation::{BOOL, HWND, LPARAM, POINT, RECT, TRUE};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS};
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, EnumDisplayMonitors, GetDC, GetDIBits,
    GetMonitorInfoW, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, CAPTUREBLT, DIB_RGB_COLORS, HDC, HMONITOR,
    MONITORINFO, SRCCOPY,
};
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::WindowsAndMessaging::{
    DrawIconEx, GetCursorInfo, GetIconInfo, CURSORINFO, CURSOR_SHOWING, DI_NORMAL, HICON, ICONINFO,
    EnumWindows, GetCursorPos, GetWindowLongW, GetWindowRect, GetWindowTextW, GetWindowThreadProcessId, IsIconic,
    IsWindowVisible, GWL_EXSTYLE, WS_EX_TOOLWINDOW,
};

unsafe extern "system" fn izleyici(m: HMONITOR, _dc: HDC, _r: *mut RECT, lp: LPARAM) -> BOOL {
    let liste = &mut *(lp.0 as *mut Vec<Ekran>);
    let mut bilgi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
    if GetMonitorInfoW(m, &mut bilgi).as_bool() {
        let (mut dx, mut dy) = (96u32, 96u32);
        let _ = GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
        let olcek = dx as f64 / 96.0;
        let r = bilgi.rcMonitor;
        liste.push(Ekran {
            id: liste.len() as u32,
            x: r.left as f64,
            y: r.top as f64,
            w: (r.right - r.left) as f64,
            h: (r.bottom - r.top) as f64,
            olcek,
            birincil: bilgi.dwFlags & 1 == 1,
            css_katsayi: 1.0 / olcek,
        });
    }
    TRUE
}

pub fn ekranlar() -> Vec<Ekran> {
    let mut liste: Vec<Ekran> = vec![];
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(izleyici), LPARAM(&mut liste as *mut _ as isize));
    }
    liste
}

/// İmleci bellek görüntüsüne, ekrandaki yerine çizer (BitBlt imleci kopyalamaz).
unsafe fn imlec_ciz(dc: HDC, e: &Ekran) {
    let mut ci = CURSORINFO { cbSize: std::mem::size_of::<CURSORINFO>() as u32, ..Default::default() };
    if GetCursorInfo(&mut ci).is_err() || ci.flags.0 & CURSOR_SHOWING.0 == 0 {
        return;
    }
    let simge = HICON(ci.hCursor.0);
    let mut ii = ICONINFO::default();
    if GetIconInfo(simge, &mut ii).is_err() {
        return;
    }
    let x = ci.ptScreenPos.x - e.x as i32 - ii.xHotspot as i32;
    let y = ci.ptScreenPos.y - e.y as i32 - ii.yHotspot as i32;
    let _ = DrawIconEx(dc, x, y, simge, 0, 0, 0, None, DI_NORMAL);
    let _ = DeleteObject(ii.hbmMask);
    let _ = DeleteObject(ii.hbmColor);
}

pub fn yakala(e: &Ekran, imlecli: bool) -> Result<Goruntu, String> {
    let (w, h) = (e.w as i32, e.h as i32);
    unsafe {
        let ekran_dc = GetDC(None);
        let bellek_dc = CreateCompatibleDC(ekran_dc);
        let bmp = CreateCompatibleBitmap(ekran_dc, w, h);
        let eski = SelectObject(bellek_dc, bmp);
        let tamam = BitBlt(bellek_dc, 0, 0, w, h, ekran_dc, e.x as i32, e.y as i32, SRCCOPY | CAPTUREBLT).is_ok();
        if imlecli {
            imlec_ciz(bellek_dc, e);
        }
        let mut bilgi = BITMAPINFO::default();
        bilgi.bmiHeader = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h, // yukarıdan aşağıya
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        };
        let mut piksel = vec![0u8; (w * h * 4) as usize];
        let satir = GetDIBits(bellek_dc, bmp, 0, h as u32, Some(piksel.as_mut_ptr() as *mut c_void), &mut bilgi, DIB_RGB_COLORS);
        SelectObject(bellek_dc, eski);
        let _ = DeleteObject(bmp);
        let _ = DeleteDC(bellek_dc);
        ReleaseDC(None, ekran_dc);
        if !tamam || satir == 0 {
            return Err("ekran görüntüsü alınamadı".into());
        }
        for px in piksel.chunks_exact_mut(4) {
            px.swap(0, 2); // BGRA → RGBA
            px[3] = 255;
        }
        Ok(Goruntu { genislik: w as u32, yukseklik: h as u32, rgba: piksel })
    }
}

unsafe extern "system" fn pencere_izleyici(h: HWND, lp: LPARAM) -> BOOL {
    let liste = &mut *(lp.0 as *mut Vec<Dikdortgen>);
    if !IsWindowVisible(h).as_bool() || IsIconic(h).as_bool() {
        return TRUE;
    }
    if GetWindowLongW(h, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0 {
        return TRUE;
    }
    let mut gizli = 0u32;
    let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut gizli as *mut _ as *mut c_void, 4);
    if gizli != 0 {
        return TRUE;
    }
    let mut pid = 0u32;
    GetWindowThreadProcessId(h, Some(&mut pid));
    if pid == super::kendi_pid() {
        return TRUE;
    }
    let mut r = RECT::default();
    if DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS, &mut r as *mut _ as *mut c_void, std::mem::size_of::<RECT>() as u32).is_err() {
        let _ = GetWindowRect(h, &mut r);
    }
    let (w, hh) = ((r.right - r.left) as f64, (r.bottom - r.top) as f64);
    if w < 40.0 || hh < 40.0 {
        return TRUE;
    }
    let mut ad = [0u16; 128];
    let n = GetWindowTextW(h, &mut ad) as usize;
    liste.push(Dikdortgen { x: r.left as f64, y: r.top as f64, w, h: hh, ad: String::from_utf16_lossy(&ad[..n]) });
    TRUE
}

pub fn pencereler() -> Vec<Dikdortgen> {
    let mut liste: Vec<Dikdortgen> = vec![];
    unsafe {
        let _ = EnumWindows(Some(pencere_izleyici), LPARAM(&mut liste as *mut _ as isize));
    }
    liste // EnumWindows Z sırasına göre (öndekinden) dolaşır
}

pub fn imlec() -> Option<(f64, f64)> {
    let mut p = POINT::default();
    unsafe { GetCursorPos(&mut p).ok()? };
    Some((p.x as f64, p.y as f64))
}

pub fn izin_var() -> bool {
    true
}
pub fn izin_iste() -> bool {
    true
}
pub fn izin_ayarlari_ac() {}
