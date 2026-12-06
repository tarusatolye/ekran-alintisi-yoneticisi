import React, { useCallback, useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { gecmisGetir, getConfigPath, getDurum, getSettings, isTauriRuntime, onEvent, updateSettings } from "./api/tauri";
import { AnaPencere } from "./components/AnaPencere";
import { Kaplama } from "./components/kaplama/Kaplama";
import { Popup } from "./components/Popup";
import { applyTheme } from "./theme";
import { checkForUpdate, gunGectiMi } from "./updater";
import type { Durum, EkranAyarlari, GecmisOgesi } from "./types/ekran";

type Gorunum = "popup" | "pencere" | "kaplama";

/** "main" = tepsi popup'ı; "pencere" = tam kip ana pencere; "kaplama-<çekim>-<ekran>" = bölge seçimi kaplaması. */
function gorunum(): Gorunum {
  if (isTauriRuntime()) {
    const l = getCurrentWindow().label;
    return l === "main" ? "popup" : l.startsWith("kaplama-") ? "kaplama" : "pencere";
  }
  const v = new URLSearchParams(window.location.search).get("view");
  return v === "kaplama" ? "kaplama" : v === "pencere" || v === "settings" ? "pencere" : "popup";
}

export const App: React.FC = () => {
  const [settings, setSettings] = useState<EkranAyarlari | null>(null);
  const [gecmis, setGecmis] = useState<GecmisOgesi[]>([]);
  const [durum, setDurum] = useState<Durum | null>(null);
  const [yeniSurum, setYeniSurum] = useState<string | null>(null);
  const [ayarDosyasi, setAyarDosyasi] = useState("");
  const settingsRef = useRef<EkranAyarlari | null>(null);
  settingsRef.current = settings;
  const g = gorunum();
  const popup = g === "popup";
  const kaplama = g === "kaplama";

  const yukle = useCallback(() => {
    void getSettings().then(setSettings);
    if (!kaplama) {
      void gecmisGetir().then(setGecmis);
      void getDurum().then(setDurum);
    }
  }, [kaplama]);

  useEffect(() => {
    yukle();
    void getConfigPath().then(setAyarDosyasi);
    const un: Array<() => void> = [];
    for (const ad of ["config-changed", "popup-shown", "gecmis-changed", "izin-gerekli"]) void onEvent(ad, yukle).then((u) => un.push(u));
    window.addEventListener("focus", yukle);
    return () => { un.forEach((u) => u()); window.removeEventListener("focus", yukle); };
  }, [yukle]);

  // Tema: html.theme-<id>; "system" seçiliyse işletim sistemi değişimini izler.
  const theme = settings?.theme;
  useEffect(() => {
    if (!theme) return;
    applyTheme(theme);
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => applyTheme(theme);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  useEffect(() => {
    if (settings) document.documentElement.lang = settings.language;
    document.body.classList.toggle("is-popup", popup);
    document.body.classList.toggle("is-kaplama", kaplama);
  }, [settings?.language, popup, kaplama]);

  // Otomatik güncelleme denetimi: yalnız açılır pencerede (her zaman yüklü); açılışta ve günde bir.
  const auto = settings?.autoUpdateCheck;
  useEffect(() => {
    if (!popup || !auto || !isTauriRuntime()) return;
    const run = () => {
      const cur = settingsRef.current;
      if (!cur || !cur.autoUpdateCheck || !gunGectiMi(cur.lastUpdateCheck)) return;
      void checkForUpdate()
        .then((u) => {
          setYeniSurum(u ? u.version : null);
          return updateSettings({ ...cur, lastUpdateCheck: Date.now() });
        })
        .catch(() => undefined);
    };
    const first = window.setTimeout(run, 5000);
    const every = window.setInterval(run, 60 * 60 * 1000);
    return () => { window.clearTimeout(first); window.clearInterval(every); };
  }, [popup, auto]);

  if (!settings) return null;

  const kaydet = (next: EkranAyarlari) => {
    setSettings(next);
    void updateSettings(next).then(setSettings);
  };

  if (kaplama) {
    const q = new URLSearchParams(window.location.search);
    return <Kaplama settings={settings} cekim={Number(q.get("c"))} ekran={Number(q.get("m"))} />;
  }
  return popup ? (
    <Popup settings={settings} gecmis={gecmis} durum={durum} yeniSurum={yeniSurum} onYenile={yukle} />
  ) : (
    <AnaPencere settings={settings} gecmis={gecmis} durum={durum} onKaydet={kaydet} ayarDosyasi={ayarDosyasi} onYenile={yukle} />
  );
};
