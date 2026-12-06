import React, { useEffect, useRef, useState } from "react";
import logoUrl from "../assets/ekran-goruntusu-yoneticisi.svg";
import { AppWindow, Crop, Maximize, ShieldAlert, Settings } from "lucide-react";
import { cekimBaslat, izinAyarlariAc, openSettings, resizePopup } from "../api/tauri";
import { t } from "../i18n";
import type { CekimKipi, Durum, EkranAyarlari, GecmisOgesi } from "../types/ekran";
import { BosDurum, Dugme, SimgeDugmesi, UygulamaKabugu } from "./ayarlar";
import { Galeri } from "./Galeri";
import { kisayolGoster } from "./KisayolKutusu";
import { Images } from "lucide-react";

interface Props {
  settings: EkranAyarlari;
  gecmis: GecmisOgesi[];
  durum: Durum | null;
  yeniSurum: string | null;
  onYenile: () => void;
}

/** Tepsi açılır penceresi: çekim kipleri + kısayol ipucu + son çekimler (küçük galeri). */
export const Popup: React.FC<Props> = ({ settings, gecmis, durum, yeniSurum, onYenile }) => {
  const lang = settings.language;
  const kabuk = useRef<HTMLDivElement>(null);
  const [ileti, setIleti] = useState("");

  // İçeriğe göre pencere boyutu
  useEffect(() => {
    const el = kabuk.current;
    if (!el) return;
    const gonder = () => void resizePopup(Math.ceil(el.getBoundingClientRect().height));
    const ro = new ResizeObserver(gonder);
    ro.observe(el);
    gonder();
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!ileti) return;
    const z = window.setTimeout(() => setIleti(""), 1800);
    return () => window.clearTimeout(z);
  }, [ileti]);

  const baslat = (kip: CekimKipi) => void cekimBaslat(kip);
  const izinYok = durum !== null && !durum.izin;

  return (
    <div ref={kabuk} className="ekr-kok">
      <UygulamaKabugu
        kip="kompakt" uygulama={t(lang, "appTitle")} simge={<img src={logoUrl} alt="" draggable={false} />} surum=""
        baslikSag={<SimgeDugmesi simge={Settings} etiket={t(lang, "openSettings")} onClick={() => void openSettings()} />}
      >
        {izinYok ? (
          <div className="pop-card">
            <BosDurum
              kompakt simge={ShieldAlert} baslik={t(lang, "izinBaslik")} aciklama={t(lang, "izinAciklama")}
              eylem={<Dugme gorunum="birincil" onClick={() => { void izinAyarlariAc(); onYenile(); }}>{t(lang, "izinAc")}</Dugme>}
            />
          </div>
        ) : (
          <div className="pop-card">
            <div className="ekr-modlar">
              <Dugme simge={Crop} gorunum="birincil" onClick={() => baslat("bolge")}>{t(lang, "modBolge")}</Dugme>
              <Dugme simge={AppWindow} onClick={() => baslat("pencere")}>{t(lang, "modPencere")}</Dugme>
              <Dugme simge={Maximize} onClick={() => baslat("ekran")}>{t(lang, "modEkran")}</Dugme>
            </div>
            <p className="ekr-ipucu">
              {t(lang, "kisayolIpucu").split("{k}")[0]}
              <span className="ekr-tuslar">{kisayolGoster(settings.shortcut).map((p, i) => <kbd key={i}>{p}</kbd>)}</span>
            </p>
          </div>
        )}

        <div className="pop-card">
          <div className="ekr-baslik-satir">
            <strong className="pop-baslik">{t(lang, "sonCekimler")}</strong>
            {ileti && <span className="ekr-ileti">{ileti}</span>}
          </div>
          {gecmis.length === 0 ? (
            <BosDurum kompakt simge={Images} baslik={t(lang, "bosBaslik")} aciklama={t(lang, "bosAciklama")} />
          ) : (
            <Galeri lang={lang} ogeler={gecmis.slice(0, 6)} kompakt onIleti={setIleti} />
          )}
        </div>

        {yeniSurum && <Dugme onClick={() => void openSettings()}>{t(lang, "updateBanner").replace("{v}", yeniSurum)}</Dugme>}
      </UygulamaKabugu>
    </div>
  );
};
