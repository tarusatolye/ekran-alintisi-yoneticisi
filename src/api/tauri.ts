import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { BitisSonucu, CekimBilgisi, CekimKipi, Durum, EkranAyarlari, GecmisOgesi } from "../types/ekran";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const FALLBACK_SETTINGS: EkranAyarlari = {
  language: "tr", theme: "system", startAtLogin: false, autoUpdateCheck: true, lastUpdateCheck: 0,
  shortcut: "Control+Shift+4", shortcutFullscreen: "", shortcutCopyScreen: "", shortcutSaveScreen: "", saveDir: "", filePattern: "Ekran Alıntısı {tarih} {saat}", autoSave: false,
  copyOnSave: false, showCursor: false, historyLimit: 30, shareEnabled: false, shareUrl: ""
};

export const getConfigPath = () => (isTauriRuntime() ? invoke<string>("get_config_path") : Promise.resolve("(önizleme)"));
export const getSettings = () => (isTauriRuntime() ? invoke<EkranAyarlari>("get_settings") : Promise.resolve(FALLBACK_SETTINGS));
export const updateSettings = (settings: EkranAyarlari) =>
  isTauriRuntime() ? invoke<EkranAyarlari>("update_settings", { settings }) : Promise.resolve(settings);
export type KisayolEylemi = "bolge" | "ekran" | "kopyala" | "kaydet";
export const setShortcut = (shortcut: string, action: KisayolEylemi = "bolge") => invoke<string>("set_shortcut", { action, shortcut });
export const getDurum = () =>
  isTauriRuntime() ? invoke<Durum>("durum") : Promise.resolve<Durum>({ izin: true, platform: "mac", varsayilanKlasor: "~/Pictures/Ekran Alıntıları" });
export const izinAyarlariAc = () => invoke<void>("izin_ayarlari_ac");

export async function openExternal(url: string): Promise<void> {
  if (!isTauriRuntime()) { window.open(url, "_blank", "noopener"); return; }
  await invoke("open_external", { url });
}

export const cekimBaslat = (kip: CekimKipi) => (isTauriRuntime() ? invoke<void>("cekim_baslat", { kip }) : Promise.resolve());
export const cekimBilgi = (cekim: number, idx: number) =>
  isTauriRuntime()
    ? invoke<CekimBilgisi>("cekim_bilgi", { cekim, idx })
    : Promise.resolve<CekimBilgisi>({
        kip: "bolge",
        genislik: window.innerWidth,
        yukseklik: window.innerHeight,
        olcek: window.devicePixelRatio || 1,
        imlecBurada: true,
        pencereler: [],
      });
export const kaplamaGoster = (odak: boolean) => (isTauriRuntime() ? invoke<void>("kaplama_goster", { odak }) : Promise.resolve());
export const cekimIptal = () => (isTauriRuntime() ? invoke<void>("cekim_iptal") : Promise.resolve());
export const cekimBitir = (png: Uint8Array, eylem: "kopyala" | "kaydet" | "paylas", ekran: number) =>
  isTauriRuntime()
    ? invoke<BitisSonucu>("cekim_bitir", png, { headers: { eylem, ekran: String(ekran) } })
    : Promise.resolve<BitisSonucu>({ mesaj: "Önizlemede tamamlandı" });

export const gecmisGetir = () => (isTauriRuntime() ? invoke<GecmisOgesi[]>("gecmis_getir") : Promise.resolve<GecmisOgesi[]>([]));
export const gecmisSil = (id: string) => invoke<void>("gecmis_sil", { id });
export const gecmisTemizle = () => invoke<void>("gecmis_temizle");
export const gecmisKopyala = (id: string) => invoke<void>("gecmis_kopyala", { id });
export const gecmisGoster = (id: string) => invoke<void>("gecmis_goster", { id });
export const gecmisKaydet = (id: string) => invoke<string>("gecmis_kaydet", { id });

export const hataKaydet = (ileti: string) => (isTauriRuntime() ? invoke<void>("hata_kaydet", { ileti }) : Promise.resolve());
export const resizePopup = (height: number) => (isTauriRuntime() ? invoke<void>("resize_popup", { height }) : Promise.resolve());
export const openSettings = () => (isTauriRuntime() ? invoke<void>("open_settings") : Promise.resolve());

/** Özel `ekran://` protokolü adresi (Windows'ta http://ekran.localhost/...). */
export const ekranAdresi = (yol: string) =>
  !isTauriRuntime() ? "./onizleme.svg" : /windows/i.test(navigator.userAgent) ? `http://ekran.localhost/${yol}` : `ekran://localhost/${yol}`;

export async function onEventPayload<T>(name: string, cb: (payload: T) => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<T>(name, (e) => cb(e.payload));
}
export async function onEvent(name: string, cb: () => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen(name, cb);
}
