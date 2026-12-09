import React, { useEffect, useState } from "react";
import logoUrl from "../assets/ekran-alintisi-yoneticisi.svg";
import { Images, ShieldAlert, Trash2 } from "lucide-react";
import { open as klasorDialog } from "@tauri-apps/plugin-dialog";
import { gecmisTemizle, izinAyarlariAc, onEventPayload, openExternal, setShortcut } from "../api/tauri";
import {
  Anahtar, AyarBolumu, AyarlarSayfasi, AyarSatiri, BosDurum, Dugme, GenelBolumu, GuncellemeKarti, HakkindaSayfasi, TemaBolumu,
  type UcuncuTaraf, UygulamaKabugu, YanMenu, type YanOge, YAN_AYARLAR, YAN_HAKKINDA
} from "./ayarlar";
import { Galeri } from "./Galeri";
import { KisayolKutusu } from "./KisayolKutusu";
import { t } from "../i18n";
import { normalizeThemeId } from "../theme";
import { checkForUpdate, downloadAndInstall, restart, type UpdateState } from "../updater";
import type { Durum, EkranAyarlari, GecmisOgesi } from "../types/ekran";

const REPO_URL = "https://github.com/tarusatolye/tShot";
const TERMS_URL = `${REPO_URL}/blob/main/KULLANIM-SOZLESMESI.md`;
const UCUNCU_TARAF: UcuncuTaraf[] = [
  { ad: "Tauri", lisans: "MIT / Apache-2.0", url: "https://github.com/tauri-apps/tauri" },
  { ad: "React", lisans: "MIT", url: "https://github.com/facebook/react" },
  { ad: "lucide-react", lisans: "ISC", url: "https://github.com/lucide-icons/lucide" },
  { ad: "Tailwind CSS", lisans: "MIT", url: "https://github.com/tailwindlabs/tailwindcss" },
  { ad: "image (Rust)", lisans: "MIT / Apache-2.0", url: "https://github.com/image-rs/image" },
  { ad: "arboard", lisans: "MIT / Apache-2.0", url: "https://github.com/1Password/arboard" },
  { ad: "serde / serde_json", lisans: "MIT / Apache-2.0", url: "https://github.com/serde-rs/serde" },
  { ad: "core-graphics (Rust)", lisans: "MIT / Apache-2.0", url: "https://github.com/servo/core-foundation-rs" },
  { ad: "windows (Rust)", lisans: "MIT / Apache-2.0", url: "https://github.com/microsoft/windows-rs" }
];

const SAYFA_GECMIS = "gecmis";

interface Props {
  settings: EkranAyarlari;
  gecmis: GecmisOgesi[];
  durum: Durum | null;
  onKaydet: (s: EkranAyarlari) => void;
  ayarDosyasi: string;
  onYenile: () => void;
}

/** Tam kip ana pencere: yalnız Son Çekimler (büyük galeri), Ayarlar ve Hakkında. Ana arayüz tepsi popup'ıdır. */
export const AnaPencere: React.FC<Props> = ({ settings, gecmis, durum, onKaydet, ayarDosyasi, onYenile }) => {
  const lang = settings.language;
  const [sayfa, setSayfa] = useState<string>(SAYFA_GECMIS);
  const [updDurum, setUpdDurum] = useState<UpdateState>({ kind: "idle" });
  const [ileti, setIleti] = useState("");
  const [sekme, setSekme] = useState("tema");

  // Rust (popup dişlisi, tepsi menüsü, Dock, izin eksikliği) belirli sayfayı açtırabilir.
  useEffect(() => {
    let un: (() => void) | undefined;
    void onEventPayload<string>("navigate", (id) => { if (typeof id !== "string") return; const [s, k] = id.split("/"); setSayfa(s); if (k) setSekme(k); }).then((u) => (un = u));
    return () => un?.();
  }, []);

  useEffect(() => {
    if (!ileti) return;
    const z = window.setTimeout(() => setIleti(""), 2000);
    return () => window.clearTimeout(z);
  }, [ileti]);

  const denetle = async () => {
    setUpdDurum({ kind: "checking" });
    try {
      const u = await checkForUpdate();
      onKaydet({ ...settings, lastUpdateCheck: Date.now() });
      if (!u) return setUpdDurum({ kind: "none" });
      setUpdDurum({ kind: "downloading", version: u.version, percent: null });
      await downloadAndInstall((percent) => setUpdDurum({ kind: "downloading", version: u.version, percent }));
      setUpdDurum({ kind: "ready", version: u.version });
    } catch (e) {
      console.error(e);
      setUpdDurum({ kind: "error", message: String(e) });
    }
  };

  const klasorSec = async () => {
    const secilen = await klasorDialog({ directory: true, multiple: false, defaultPath: settings.saveDir || durum?.varsayilanKlasor });
    if (typeof secilen === "string") onKaydet({ ...settings, saveDir: secilen });
  };

  const logo = <img src={logoUrl} alt="" draggable={false} />;
  const ogeler: YanOge[] = [{ id: SAYFA_GECMIS, ad: t(lang, "navGecmis"), simge: Images, sayac: gecmis.length || undefined }];
  const izinYok = durum !== null && !durum.izin;

  return (
    <UygulamaKabugu
      kip="tam"
      uygulama={t(lang, "appTitle")}
      simge={logo}
      surum={__APP_VERSION__}
      yan={<YanMenu dil={lang} ogeler={ogeler} aktif={sayfa} onSec={setSayfa} />}
      onBaglanti={(u) => void openExternal(u)}
      durum={ileti ? <span>{ileti}</span> : undefined}
    >
      {sayfa === SAYFA_GECMIS && (
        <div className="ekr-sayfa">
          {izinYok && (
            <BosDurum
              simge={ShieldAlert} baslik={t(lang, "izinBaslik")} aciklama={t(lang, "izinAciklama")}
              eylem={
                <div className="ekr-yan-yana">
                  <Dugme gorunum="birincil" onClick={() => void izinAyarlariAc()}>{t(lang, "izinAc")}</Dugme>
                  <Dugme onClick={onYenile}>{t(lang, "izinYenile")}</Dugme>
                </div>
              }
            />
          )}
          {!izinYok && gecmis.length === 0 && <BosDurum simge={Images} baslik={t(lang, "bosBaslik")} aciklama={t(lang, "bosAciklama")} />}
          {gecmis.length > 0 && (
            <>
              <div className="ekr-sayfa-arac">
                <Dugme simge={Trash2} gorunum="tehlike" onClick={() => void gecmisTemizle()}>{t(lang, "temizle")}</Dugme>
              </div>
              <Galeri lang={lang} ogeler={gecmis} onIleti={setIleti} />
            </>
          )}
        </div>
      )}
      {sayfa === YAN_AYARLAR && (
        <AyarlarSayfasi
          key={sekme}
          baslangic={sekme}
          dil={lang}
          tema={<TemaBolumu dil={lang} tema={normalizeThemeId(settings.theme)} onDegis={(th) => onKaydet({ ...settings, theme: th as EkranAyarlari["theme"] })} />}
          genel={
            <GenelBolumu
              dil={lang}
              onDil={(l) => onKaydet({ ...settings, language: l })}
              giristeBaslat={settings.startAtLogin}
              onGiristeBaslat={(v) => onKaydet({ ...settings, startAtLogin: v })}
              ayarDosyasi={ayarDosyasi}
            />
          }
          ozel={[
            {
              id: "cekim", tur: "ekranlar", ad: t(lang, "tabKisayol"),
              icerik: (
                <>
                  <AyarBolumu baslik={t(lang, "bolumKisayollar")}>
                    <AyarSatiri etiket={t(lang, "kisayol")} aciklama={durum?.platform === "mac" ? `${t(lang, "kisayolAciklama")} ${t(lang, "kisayolMac")}` : t(lang, "kisayolAciklama")}>
                      <KisayolKutusu lang={lang} deger={settings.shortcut} onDegis={async (k) => { await setShortcut(k, "bolge"); onYenile(); }} />
                    </AyarSatiri>
                    <AyarSatiri etiket={t(lang, "kisayolEkran")} aciklama={t(lang, "kisayolEkranAciklama")}>
                      <KisayolKutusu lang={lang} deger={settings.shortcutFullscreen} onDegis={async (k) => { await setShortcut(k, "ekran"); onYenile(); }} />
                    </AyarSatiri>
                    <AyarSatiri etiket={t(lang, "kisayolKopyala")} aciklama={t(lang, "kisayolKopyalaAciklama")}>
                      <KisayolKutusu lang={lang} deger={settings.shortcutCopyScreen} onDegis={async (k) => { await setShortcut(k, "kopyala"); onYenile(); }} />
                    </AyarSatiri>
                    <AyarSatiri etiket={t(lang, "kisayolKaydet")} aciklama={t(lang, "kisayolKaydetAciklama")}>
                      <KisayolKutusu lang={lang} deger={settings.shortcutSaveScreen} onDegis={async (k) => { await setShortcut(k, "kaydet"); onYenile(); }} />
                    </AyarSatiri>
                  </AyarBolumu>
                  <AyarBolumu baslik={t(lang, "bolumKayit")}>
                    <AyarSatiri etiket={t(lang, "kayitKlasoru")} aciklama={t(lang, "kayitKlasoruAciklama")}>
                      <div className="ekr-klasor">
                        <span className="tarus-ayar-mono ekr-klasor-yol" title={settings.saveDir || durum?.varsayilanKlasor}>
                          {settings.saveDir || durum?.varsayilanKlasor}
                        </span>
                        <Dugme onClick={() => void klasorSec()}>{t(lang, "klasorSec")}</Dugme>
                      </div>
                    </AyarSatiri>
                    <AyarSatiri etiket={t(lang, "dosyaAdi")} aciklama={t(lang, "dosyaAdiAciklama")}>
                      <input
                        className="ekr-girdi" value={settings.filePattern} aria-label={t(lang, "dosyaAdi")} spellCheck={false}
                        onChange={(e) => onKaydet({ ...settings, filePattern: e.target.value })}
                      />
                    </AyarSatiri>
                    {durum?.platform === "win" && (
                      <AyarSatiri etiket={t(lang, "imlecGoster")} aciklama={t(lang, "imlecGosterAciklama")}>
                        <Anahtar acik={settings.showCursor} onDegis={(v) => onKaydet({ ...settings, showCursor: v })} etiket={t(lang, "imlecGoster")} />
                      </AyarSatiri>
                    )}
                    <AyarSatiri etiket={t(lang, "otomatikKaydet")} aciklama={t(lang, "otomatikKaydetAciklama")}>
                      <Anahtar acik={settings.autoSave} onDegis={(v) => onKaydet({ ...settings, autoSave: v })} etiket={t(lang, "otomatikKaydet")} />
                    </AyarSatiri>
                    <AyarSatiri etiket={t(lang, "kaydetKopyala")} aciklama={t(lang, "kaydetKopyalaAciklama")}>
                      <Anahtar acik={settings.copyOnSave} onDegis={(v) => onKaydet({ ...settings, copyOnSave: v })} etiket={t(lang, "kaydetKopyala")} />
                    </AyarSatiri>
                    <AyarSatiri etiket={t(lang, "gecmisSiniri")} aciklama={t(lang, "gecmisSiniriAciklama")}>
                      <input
                        className="ekr-girdi is-sayi" type="number" min={0} max={200} value={settings.historyLimit}
                        aria-label={t(lang, "gecmisSiniri")}
                        onChange={(e) => onKaydet({ ...settings, historyLimit: Math.min(200, Math.max(0, Math.floor(Number(e.target.value) || 0))) })}
                      />
                    </AyarSatiri>
                  </AyarBolumu>
                </>
              )
            },
            {
              id: "paylasim", tur: "gizlilik", ad: t(lang, "tabPaylasim"),
              icerik: (
                <AyarBolumu>
                    <AyarSatiri etiket={t(lang, "paylasimAc")} aciklama={t(lang, "paylasimAciklama")}>
                      <Anahtar acik={settings.shareEnabled} onDegis={(v) => onKaydet({ ...settings, shareEnabled: v })} etiket={t(lang, "paylasimAc")} />
                    </AyarSatiri>
                    <AyarSatiri etiket={t(lang, "paylasimAdres")} aciklama={t(lang, "paylasimAdresAciklama")}>
                      <input
                        className="ekr-girdi" value={settings.shareUrl} placeholder="https://" disabled={!settings.shareEnabled}
                        aria-label={t(lang, "paylasimAdres")} spellCheck={false}
                        onChange={(e) => onKaydet({ ...settings, shareUrl: e.target.value })}
                      />
                    </AyarSatiri>
                </AyarBolumu>
              )
            }
          ]}
        />
      )}
      {sayfa === YAN_HAKKINDA && (
        <HakkindaSayfasi
          dil={lang}
          uygulama={t(lang, "appTitle")}
          simge={logo}
          surum={__APP_VERSION__}
          aciklama={t(lang, "aboutDesc")}
          depoUrl={REPO_URL}
          sozlesmeUrl={TERMS_URL}
          onBaglanti={(u) => void openExternal(u)}
          ucuncuTaraf={UCUNCU_TARAF}
          guncelleme={
            <GuncellemeKarti
              dil={lang}
              durum={updDurum}
              otomatik={settings.autoUpdateCheck}
              onOtomatik={(v) => onKaydet({ ...settings, autoUpdateCheck: v })}
              onDenetle={() => void denetle()}
              onYenidenBaslat={() => void restart()}
            />
          }
        />
      )}
    </UygulamaKabugu>
  );
};
