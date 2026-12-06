import React, { useEffect, useState } from "react";
import { Keyboard, X } from "lucide-react";
import { Dugme, SimgeDugmesi } from "./ayarlar";
import { t } from "../i18n";
import type { LanguageId } from "../types/ekran";

const DEGISTIRICILER = ["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"];

const GOSTERIM: Record<string, string> = {
  Control: "Ctrl", Shift: "Shift", Alt: "Alt", Super: "⌘", Command: "⌘", CommandOrControl: "Ctrl",
  PrintScreen: "PrtSc", Space: "Space"
};

/** "Control+Shift+Digit4" → ["Ctrl","Shift","4"] */
export function kisayolGoster(k: string): string[] {
  if (!k) return [];
  return k.split("+").map((p) => GOSTERIM[p] ?? p.replace(/^Digit/, "").replace(/^Key/, ""));
}

function olaydanKisayol(e: KeyboardEvent): string | null {
  if (DEGISTIRICILER.includes(e.code)) return null;
  const parcalar: string[] = [];
  if (e.ctrlKey) parcalar.push("Control");
  if (e.altKey) parcalar.push("Alt");
  if (e.shiftKey) parcalar.push("Shift");
  if (e.metaKey) parcalar.push("Super");
  const yalnizTus = /^(F\d{1,2}|PrintScreen|Pause|ScrollLock)$/.test(e.code);
  if (parcalar.length === 0 && !yalnizTus) return null; // değiştirici gerekir
  parcalar.push(e.code);
  return parcalar.join("+");
}

interface Props {
  lang: LanguageId;
  deger: string;
  onDegis: (k: string) => Promise<void>;
}

/** Tuş yakalama kutusu: «Değiştir» → kombinasyona bas → kaydedilir; reddedilirse hata gösterilir. */
export const KisayolKutusu: React.FC<Props> = ({ lang, deger, onDegis }) => {
  const [dinle, setDinle] = useState(false);
  const [hata, setHata] = useState("");

  useEffect(() => {
    if (!dinle) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") { setDinle(false); return; }
      const k = olaydanKisayol(e);
      if (!k) return;
      setDinle(false);
      setHata("");
      void onDegis(k).catch((err) => setHata(`${t(lang, "kisayolHata")}${String(err)}`));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [dinle, onDegis, lang]);

  return (
    <div className="ekr-kisayol">
      <div className="ekr-kisayol-satir">
        <span className="ekr-tuslar">
          {dinle ? <em>{t(lang, "kisayolYakala")}</em>
            : deger ? kisayolGoster(deger).map((p, i) => <kbd key={i}>{p}</kbd>)
            : <em>{t(lang, "kisayolKapali")}</em>}
        </span>
        <Dugme simge={Keyboard} onClick={() => { setHata(""); setDinle((d) => !d); }}>{t(lang, "kisayolDegistir")}</Dugme>
        {deger && (
          <SimgeDugmesi
            simge={X} etiket={t(lang, "kisayolTemizle")}
            onClick={() => { setHata(""); setDinle(false); void onDegis("").catch((err) => setHata(`${t(lang, "kisayolHata")}${String(err)}`)); }}
          />
        )}
      </div>
      {hata && <p className="ekr-hata">{hata}</p>}
    </div>
  );
};
