import React from "react";
import { Copy, FolderOpen, Save, Trash2 } from "lucide-react";
import { ekranAdresi, gecmisGoster, gecmisKaydet, gecmisKopyala, gecmisSil } from "../api/tauri";
import { t } from "../i18n";
import type { GecmisOgesi, LanguageId } from "../types/ekran";
import { SimgeDugmesi } from "./ayarlar";

interface Props {
  lang: LanguageId;
  ogeler: GecmisOgesi[];
  kompakt?: boolean;
  onIleti: (ileti: string) => void;
}

/** Son çekimler küçük galerisi. Kompakt: tek tıkla panoya kopyalar; tam: her kartta eylem düğmeleri. */
export const Galeri: React.FC<Props> = ({ lang, ogeler, kompakt = false, onIleti }) => {
  const kopyala = (id: string) => void gecmisKopyala(id).then(() => onIleti(t(lang, "kopyalandi"))).catch((e) => onIleti(String(e)));
  const kaydet = (id: string) => void gecmisKaydet(id).then(() => onIleti(t(lang, "kaydedildi"))).catch((e) => onIleti(String(e)));
  return (
    <div className={`ekr-galeri${kompakt ? " is-kompakt" : ""}`}>
      {ogeler.map((g) => (
        <div key={g.id} className="ekr-kart">
          <button type="button" className="ekr-kucuk" title={t(lang, "kopyala")} onClick={() => kopyala(g.id)}>
            <img src={ekranAdresi(`g/${g.id}`)} alt="" draggable={false} loading="lazy" />
          </button>
          <div className="ekr-kart-alt">
            <span className="ekr-kart-meta tarus-tabular">
              {g.genislik}×{g.yukseklik}
            </span>
            <span className="ekr-kart-eylem">
              <SimgeDugmesi simge={Copy} etiket={t(lang, "kopyala")} onClick={() => kopyala(g.id)} />
              {!kompakt && <SimgeDugmesi simge={Save} etiket={t(lang, "kaydet")} onClick={() => kaydet(g.id)} />}
              <SimgeDugmesi simge={FolderOpen} etiket={t(lang, "goster")} onClick={() => void gecmisGoster(g.id)} />
              {!kompakt && <SimgeDugmesi simge={Trash2} gorunum="tehlike" etiket={t(lang, "sil")} onClick={() => void gecmisSil(g.id)} />}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};
