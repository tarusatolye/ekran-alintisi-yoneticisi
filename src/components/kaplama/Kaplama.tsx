import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight, Check, Circle, Copy, Download, Eraser, EyeOff, Hash, Highlighter, Minus, MousePointer2, Palette, Pencil, Redo2, Share2, Square, Trash2, Type, Undo2, X,
  type LucideIcon
} from "lucide-react";
import { cekimBilgi, cekimBitir, cekimIptal, hataKaydet, ekranAdresi, isTauriRuntime, kaplamaGoster } from "../../api/tauri";
import { t } from "../../i18n";
import type { CekimBilgisi, EkranAyarlari } from "../../types/ekran";
import { type Arac, KALINLIKLAR, type Nesne, type Nokta, RENKLER, dikdortgenOlustur, nesneCiz, nesneVuruldu } from "./anotasyon";
import { Dugme as KitDugme, SimgeDugmesi } from "../ayarlar";

interface Props {
  settings: EkranAyarlari;
  cekim: number;
  ekran: number;
}

interface Secim { x: number; y: number; w: number; h: number }
type Tutamac = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
type Surukleme =
  | { tur: "yeni"; baslangic: Nokta }
  | { tur: "tasi"; baslangic: Nokta; ilk: Secim }
  | { tur: "boyut"; tutamac: Tutamac; ilk: Secim }
  | { tur: "ciz"; nesne: Nesne };

const TUTAMAC = 8;
const KIPIRDAMA = 4;
const MIN_SECIM = 6;

const ARACLAR: Array<{ id: Arac; simge: LucideIcon; ad: string }> = [
  { id: "ok", simge: ArrowUpRight, ad: "ok" },
  { id: "cizgi", simge: Minus, ad: "cizgi" },
  { id: "dikdortgen", simge: Square, ad: "dikdortgen" },
  { id: "elips", simge: Circle, ad: "elips" },
  { id: "vurgu", simge: Highlighter, ad: "vurgu" },
  { id: "kalem", simge: Pencil, ad: "kalem" },
  { id: "metin", simge: Type, ad: "metin" },
  { id: "numara", simge: Hash, ad: "numara" },
  { id: "bulaniklastir", simge: EyeOff, ad: "bulaniklastir" },
  { id: "silgi", simge: Eraser, ad: "silgi" },
  { id: "silgiNesne", simge: Trash2, ad: "silgiNesne" }
];

// Araca özel imleçler: kalem ve vurgu kalemi simgeleri (ucu sol altta), açık dolgulu koyu çerçeve ile her zeminde okunur.
const imlecSvg = (yollar: string[], sicak: [number, number]): string => {
  const g = yollar.map((d) => `<path d="${d}"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="#000" stroke-width="4">${g}</g><g stroke="#fff" stroke-width="2">${g}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${sicak[0]} ${sicak[1]}, crosshair`;
};
const SILGI_IMLEC = imlecSvg(["m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21", "M22 21H7", "m5 11 9 9"], [4, 20]);
const KALEM_IMLEC = imlecSvg(["M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"], [2, 22]);
const VURGU_IMLEC = imlecSvg(["m9 11-6 6v3h9l3-3", "m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"], [3, 21]);

const sinirla = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

function tutamaclar(s: Secim): Array<{ id: Tutamac; x: number; y: number }> {
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2, r = s.x + s.w, b = s.y + s.h;
  return [
    { id: "nw", x: s.x, y: s.y }, { id: "n", x: cx, y: s.y }, { id: "ne", x: r, y: s.y },
    { id: "e", x: r, y: cy }, { id: "se", x: r, y: b }, { id: "s", x: cx, y: b },
    { id: "sw", x: s.x, y: b }, { id: "w", x: s.x, y: cy }
  ];
}

const IMLEC: Record<Tutamac, string> = {
  n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", ne: "nesw-resize", sw: "nesw-resize", nw: "nwse-resize", se: "nwse-resize"
};

/** Tam ekran dondurulmuş görüntü üzerinde bölge seçimi, anotasyon ve çıktı. Bir monitör = bir kaplama. */
export const Kaplama: React.FC<Props> = ({ settings, cekim: ilkCekim, ekran: ilkEkran }) => {
  const lang = settings.language;
  const kok = useRef<HTMLDivElement>(null);
  const tuval = useRef<HTMLCanvasElement>(null);
  const resim = useRef<HTMLImageElement>(null);
  const [cekim, setCekim] = useState(ilkCekim);
  const [ekran, setEkran] = useState(ilkEkran);
  const [bilgi, setBilgi] = useState<CekimBilgisi | null>(null);
  const [hazir, setHazir] = useState(false);
  const [fare, setFare] = useState<Nokta>({ x: 0, y: 0 });
  const [secim, setSecim] = useState<Secim | null>(null);
  const [surukleme, setSurukleme] = useState<Surukleme | null>(null);
  const [arac, setArac] = useState<Arac | null>(null);
  const [renk, setRenk] = useState(RENKLER[0]);
  const [kalin, setKalin] = useState(KALINLIKLAR[1]);
  const [nesneler, setNesneler] = useState<Nesne[]>([]);
  const [yinele, setYinele] = useState<Nesne[]>([]);
  const [metin, setMetin] = useState<{ x: number; y: number; deger: string } | null>(null);
  const [bildirim, setBildirim] = useState<{ ileti: string; hata: boolean } | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const [vurguPencere, setVurguPencere] = useState<Secim | null>(null);
  const baslangicDokunusu = useRef<Nokta | null>(null);
  const metinAcilis = useRef(0);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let un1: (() => void) | undefined;
    let un2: (() => void) | undefined;
    void import("@tauri-apps/api/event").then(({ listen }) => {
      void listen<{ cekim: number; ekran: number }>("kaplama-guncelle", (ev) => {
        if (ev.payload.ekran !== ilkEkran) return;
        setHazir(false);
        setBilgi(null);
        setSecim(null);
        setNesneler([]);
        setYinele([]);
        setMetin(null);
        setArac(null);
        setBildirim(null);
        setMesgul(false); // pencere yeniden kullanılır: önceki çıktının kilidi kalmasın
        setCekim(ev.payload.cekim);
        setEkran(ev.payload.ekran);
      }).then((u) => (un1 = u));
      void listen("kaplama-temizle", () => {
        setHazir(false);
        setBilgi(null);
        setSecim(null);
        setNesneler([]);
        setYinele([]);
        setMetin(null);
        setArac(null);
        setBildirim(null);
        setMesgul(false);
        setCekim(0);
      }).then((u) => (un2 = u));
    });
    return () => { un1?.(); un2?.(); };
  }, []);

  const adres = useMemo(() => (cekim > 0 ? ekranAdresi(`c/${cekim}/${ekran}`) : ""), [cekim, ekran]);

  // Çekim bilgisi + görüntü yüklenince pencereyi göster (flaş yok)
  useEffect(() => {
    if (cekim <= 0) return;
    let iptal = false;
    void cekimBilgi(cekim, ekran).then((b) => {
      if (iptal) return;
      setBilgi(b);
      if (b.kip === "ekran" && b.imlecBurada) setSecim({ x: 0, y: 0, w: b.genislik, h: b.yukseklik });
      // Sınama kancası (bkz. cekim.rs): seçim + örnek anotasyonlar
      const tq = new URLSearchParams(window.location.search).get("test");
      if (tq) {
        const [x, y, w, h] = tq.split(",").map(Number);
        setSecim({ x, y, w, h });
        const n = (arac: Arac, renk: string, a: Nokta, c: Nokta, metin?: string): Nesne => ({ arac, renk, kalinlik: 4, noktalar: [a, c], metin });
        setNesneler([
          n("dikdortgen", RENKLER[0], { x: x + 30, y: y + 30 }, { x: x + 250, y: y + 130 }),
          n("ok", RENKLER[5], { x: x + 300, y: y + 220 }, { x: x + 120, y: y + 140 }),
          n("vurgu", RENKLER[2], { x: x + 40, y: y + 180 }, { x: x + 280, y: y + 186 }),
          n("metin", RENKLER[3], { x: x + 320, y: y + 40 }, { x: x + 320, y: y + 40 }, "Burası önemli"),
          n("bulaniklastir", RENKLER[0], { x: x + 190, y: y + 255 }, { x: x + 420, y: y + 285 }),
          n("kalem", RENKLER[4], { x: x + 330, y: y + 120 }, { x: x + 420, y: y + 150 })
        ]);
        setArac("ok");
      } else if (!isTauriRuntime()) {
        setSecim({ x: 96, y: 64, w: Math.min(540, Math.max(240, b.genislik - 260)), h: Math.min(360, Math.max(180, b.yukseklik - 160)) });
        setArac("ok");
      }
    }).catch((e) => { void hataKaydet(`cekim-bilgi: ${String(e)}`); void cekimIptal(); });
    return () => { iptal = true; };
  }, [cekim, ekran]);

  useEffect(() => {
    if (hazir && bilgi) void kaplamaGoster(bilgi.imlecBurada);
  }, [hazir, bilgi]);

  // Sınama kancası: seçim hazırsa belirtilen eylemi otomatik çalıştır
  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get("eylem");
    if (!e || !secim || !hazir || !bilgi) return;
    const z = window.setTimeout(() => void bitir(e as "kopyala" | "kaydet"), 3000);
    return () => window.clearTimeout(z);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hazir, bilgi, !!secim]);

  // Güvenlik: görüntü yüklenmese de 1.5 sn sonra göster
  useEffect(() => {
    if (cekim <= 0) return;
    const z = window.setTimeout(() => setHazir(true), 1500);
    return () => window.clearTimeout(z);
  }, [cekim]);

  const olcek = useCallback(() => {
    const im = resim.current;
    return im && im.naturalWidth ? im.naturalWidth / window.innerWidth : window.devicePixelRatio || 1;
  }, []);

  // Anotasyon canvas'ı: tüm pencere, seçim dışı kırpılır
  const ciz = useCallback(() => {
    const c = tuval.current, im = resim.current;
    if (!c || !im) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(window.innerWidth * dpr)) {
      c.width = Math.round(window.innerWidth * dpr);
      c.height = Math.round(window.innerHeight * dpr);
    }
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    if (!secim) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(secim.x * dpr, secim.y * dpr, secim.w * dpr, secim.h * dpr);
    ctx.clip();
    const hedef = { ctx, kaynak: { x: 0, y: 0 }, olcek: dpr, goruntu: im, goruntuOlcek: olcek() };
    for (const n of nesneler) nesneCiz(hedef, n);
    if (surukleme?.tur === "ciz") nesneCiz(hedef, surukleme.nesne);
    ctx.restore();
  }, [secim, nesneler, surukleme, olcek, hazir]);
  useEffect(() => { ciz(); }, [ciz]);
  // Görüntü kod çözümü bitince (bulanıklaştırma kaynağı) bir kez daha çiz
  useEffect(() => {
    const im = resim.current;
    if (!im) return;
    void im.decode().then(() => ciz()).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hazir, nesneler.length]);
  useEffect(() => {
    const f = () => ciz();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, [ciz]);

  // ---------------------------------------------------------------- çıktı
  const olustur = useCallback(async (): Promise<Uint8Array> => {
    const im = resim.current;
    if (!im || !secim) throw new Error("seçim yok");
    const k = olcek();
    const sx = Math.max(0, Math.min(im.naturalWidth - 1, Math.round(secim.x * k)));
    const sy = Math.max(0, Math.min(im.naturalHeight - 1, Math.round(secim.y * k)));
    const w = Math.max(1, Math.min(im.naturalWidth - sx, Math.round(secim.w * k)));
    const h = Math.max(1, Math.min(im.naturalHeight - sy, Math.round(secim.h * k)));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(im, sx, sy, w, h, 0, 0, w, h);
    // Çizimler ayrı katmanda: piksel silgisi yalnız çizimleri siler, ekran görüntüsünü değil.
    const kat = document.createElement("canvas");
    kat.width = w; kat.height = h;
    const hedef = { ctx: kat.getContext("2d")!, kaynak: { x: secim.x, y: secim.y }, olcek: k, goruntu: im, goruntuOlcek: k };
    for (const n of nesneler) nesneCiz(hedef, n);
    ctx.drawImage(kat, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) throw new Error("PNG oluşturulamadı");
    return new Uint8Array(await blob.arrayBuffer());
  }, [secim, nesneler, olcek]);

  const bitir = useCallback(async (eylem: "kopyala" | "kaydet" | "paylas") => {
    if (!secim || mesgul || metin) return;
    setMesgul(true);
    try {
      const png = await olustur();
      const sonuc = await cekimBitir(png, eylem, ekran);
      const ileti = sonuc.mesaj.startsWith("paylasildi") ? t(lang, "paylasildi") : sonuc.mesaj === "kaydedildi" ? t(lang, "kaydedildi") : t(lang, "kopyalandi");
      setBildirim({ ileti, hata: false });
      window.setTimeout(() => void cekimIptal(), 250);
    } catch (e) {
      void hataKaydet(`${eylem}: ${String(e)}`);
      setBildirim({ ileti: `${t(lang, "hata")}: ${String(e)}`, hata: true });
      window.setTimeout(() => setBildirim(null), 3500);
      setMesgul(false);
    }
  }, [secim, mesgul, metin, olustur, ekran, lang]);

  // ---------------------------------------------------------------- geri al
  const geriAl = useCallback(() => {
    setNesneler((n) => {
      if (n.length === 0) return n;
      setYinele((y) => [...y, n[n.length - 1]]);
      return n.slice(0, -1);
    });
  }, []);
  const yineleFn = useCallback(() => {
    setYinele((y) => {
      if (y.length === 0) return y;
      setNesneler((n) => [...n, y[y.length - 1]]);
      return y.slice(0, -1);
    });
  }, []);

  const metniKaydet = useCallback((m: { x: number; y: number; deger: string }) => {
    setMetin(null);
    if (!m.deger.trim()) return;
    setNesneler((n) => [...n, { arac: "metin", renk, kalinlik: kalin, noktalar: [{ x: m.x, y: m.y }], metin: m.deger }]);
    setYinele([]);
  }, [renk, kalin]);

  // ---------------------------------------------------------------- klavye
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (metin) return; // metin kutusu kendi tuşlarını yönetir
      if (e.key === "Escape") { e.preventDefault(); void cekimIptal(); }
      else if (e.key === "Enter" && secim) { e.preventDefault(); void bitir("kopyala"); }
      else if (mod && e.key.toLowerCase() === "c" && secim) { e.preventDefault(); void bitir("kopyala"); }
      else if (mod && e.key.toLowerCase() === "s" && secim) { e.preventDefault(); void bitir("kaydet"); }
      else if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) yineleFn(); else geriAl(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); yineleFn(); }
      else if (mod && e.key.toLowerCase() === "a" && bilgi) { e.preventDefault(); setNesneler([]); setSecim({ x: 0, y: 0, w: bilgi.genislik, h: bilgi.yukseklik }); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [metin, secim, bitir, geriAl, yineleFn, bilgi]);

  // ---------------------------------------------------------------- fare
  const konum = (e: React.PointerEvent | PointerEvent): Nokta => ({ x: e.clientX, y: e.clientY });

  const tutamacBul = (p: Nokta): Tutamac | null => {
    if (!secim) return null;
    for (const t of tutamaclar(secim)) {
      if (Math.abs(p.x - t.x) <= TUTAMAC && Math.abs(p.y - t.y) <= TUTAMAC) return t.id;
    }
    return null;
  };
  const icinde = (p: Nokta, s: Secim) => p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h;

  const pencereAltinda = (p: Nokta): Secim | null => {
    if (!bilgi || bilgi.kip !== "pencere") return null;
    const r = bilgi.pencereler.find((d) => p.x >= d.x && p.x <= d.x + d.w && p.y >= d.y && p.y <= d.y + d.h);
    return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null;
  };

  // Nesne silgisi: imlecin altındaki en üstteki çizimi tamamen siler.
  const silNesne = (p: Nokta) => {
    const esik = Math.max(8, kalin);
    setNesneler((l) => {
      for (let i = l.length - 1; i >= 0; i--) {
        if (nesneVuruldu(l[i], p, esik)) return l.filter((_, j) => j !== i);
      }
      return l;
    });
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest(".kp-arac, .kp-metin")) return;
    if (e.button !== 0) return;
    const p = konum(e);
    kok.current?.setPointerCapture(e.pointerId);
    baslangicDokunusu.current = p;
    const th = tutamacBul(p);
    if (secim && th) { setSurukleme({ tur: "boyut", tutamac: th, ilk: secim }); return; }
    if (secim && icinde(p, secim)) {
      if (arac === "metin") { metinAcilis.current = performance.now(); setMetin({ x: p.x, y: p.y, deger: "" }); return; }
      if (arac === "numara") {
        const sira = nesneler.filter((x) => x.arac === "numara").length + 1;
        setNesneler((l) => [...l, { arac: "numara", renk, kalinlik: kalin, noktalar: [p], metin: String(sira) }]);
        setYinele([]);
        return;
      }
      if (arac === "silgiNesne") {
        silNesne(p);
        setSurukleme({ tur: "ciz", nesne: { arac, renk, kalinlik: kalin, noktalar: [p, p] } });
        return;
      }
      if (arac) {
        const q = { x: sinirla(p.x, secim.x, secim.x + secim.w), y: sinirla(p.y, secim.y, secim.y + secim.h) };
        setSurukleme({ tur: "ciz", nesne: { arac, renk, kalinlik: kalin, noktalar: [q, q] } });
        return;
      }
      setSurukleme({ tur: "tasi", baslangic: p, ilk: secim });
      return;
    }
    setSurukleme({ tur: "yeni", baslangic: p });
  };

  const onMove = (e: React.PointerEvent) => {
    const p = konum(e);
    setFare(p);
    if (!surukleme) { setVurguPencere(secim ? null : pencereAltinda(p)); return; }
    if (!bilgi) return;
    const W = bilgi.genislik, H = bilgi.yukseklik;
    if (surukleme.tur === "yeni") {
      const r = dikdortgenOlustur(surukleme.baslangic, { x: sinirla(p.x, 0, W), y: sinirla(p.y, 0, H) });
      setSecim(r);
      setVurguPencere(null);
    } else if (surukleme.tur === "tasi") {
      const dx = p.x - surukleme.baslangic.x, dy = p.y - surukleme.baslangic.y, i = surukleme.ilk;
      setSecim({ ...i, x: sinirla(i.x + dx, 0, W - i.w), y: sinirla(i.y + dy, 0, H - i.h) });
    } else if (surukleme.tur === "boyut") {
      const i = surukleme.ilk, th = surukleme.tutamac;
      let x0 = i.x, y0 = i.y, x1 = i.x + i.w, y1 = i.y + i.h;
      const px = sinirla(p.x, 0, W), py = sinirla(p.y, 0, H);
      if (th.includes("w")) x0 = px;
      if (th.includes("e")) x1 = px;
      if (th.includes("n")) y0 = py;
      if (th.includes("s")) y1 = py;
      setSecim({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) });
    } else if (surukleme.tur === "ciz" && secim) {
      const n = surukleme.nesne;
      if (n.arac === "silgiNesne") { silNesne(p); return; }
      const a = n.noktalar[0];
      let q = { x: sinirla(p.x, secim.x, secim.x + secim.w), y: sinirla(p.y, secim.y, secim.y + secim.h) };
      if (e.shiftKey && (n.arac === "elips" || n.arac === "dikdortgen")) {
        const dx = q.x - a.x;
        const dy = q.y - a.y;
        const sx = dx < 0 ? -1 : 1;
        const sy = dy < 0 ? -1 : 1;
        const maxX = sx > 0 ? secim.x + secim.w - a.x : a.x - secim.x;
        const maxY = sy > 0 ? secim.y + secim.h - a.y : a.y - secim.y;
        const kenar = Math.min(Math.max(Math.abs(dx), Math.abs(dy)), maxX, maxY);
        q = { x: a.x + sx * kenar, y: a.y + sy * kenar };
      } else if (e.shiftKey && (n.arac === "ok" || n.arac === "cizgi")) {
        const dx = q.x - a.x;
        const dy = q.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 0) {
          const aci = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          q = {
            x: sinirla(a.x + Math.cos(aci) * d, secim.x, secim.x + secim.w),
            y: sinirla(a.y + Math.sin(aci) * d, secim.y, secim.y + secim.h),
          };
        }
      }
      const noktalar = n.arac === "kalem" || n.arac === "vurgu" || n.arac === "silgi" ? [...n.noktalar, q] : [a, q];
      setSurukleme({ tur: "ciz", nesne: { ...n, noktalar } });
    }
  };

  const onUp = (e: React.PointerEvent) => {
    const p = konum(e);
    kok.current?.releasePointerCapture(e.pointerId);
    const s = surukleme;
    setSurukleme(null);
    if (!s || !bilgi) return;
    const basla = baslangicDokunusu.current ?? p;
    const kipirdadi = Math.hypot(p.x - basla.x, p.y - basla.y) > KIPIRDAMA;
    if (s.tur === "yeni") {
      if (kipirdadi && secim && secim.w >= MIN_SECIM && secim.h >= MIN_SECIM) { setNesneler([]); setYinele([]); return; }
      // Tıklama: pencere kipinde pencere, ekran kipinde tüm ekran
      const pen = pencereAltinda(p);
      if (pen) { setSecim(pen); setNesneler([]); setYinele([]); setVurguPencere(null); }
      else if (bilgi.kip === "ekran") { setSecim({ x: 0, y: 0, w: bilgi.genislik, h: bilgi.yukseklik }); setNesneler([]); }
      else setSecim(null);
    } else if (s.tur === "ciz") {
      const n = s.nesne;
      const [a, b] = [n.noktalar[0], n.noktalar[n.noktalar.length - 1]];
      const yeterli = n.arac === "silgiNesne" ? false : n.arac === "kalem" || n.arac === "vurgu" || n.arac === "silgi" ? n.noktalar.length > 1 : Math.hypot(b.x - a.x, b.y - a.y) > 3;
      if (yeterli) { setNesneler((l) => [...l, n]); setYinele([]); }
    }
  };

  const imlecStili = (): string => {
    const aracImleci = (a: Arac | null): string => {
      if (a === "metin") return "text";
      if (a === "kalem") return KALEM_IMLEC;
      if (a === "vurgu") return VURGU_IMLEC;
      if (a === "silgi") return SILGI_IMLEC;
      if (a === "silgiNesne") return "pointer";
      return "crosshair";
    };
    if (surukleme?.tur === "tasi") return "grabbing";
    if (surukleme?.tur === "boyut") return IMLEC[surukleme.tutamac];
    if (surukleme?.tur === "yeni") return "crosshair";
    if (!secim) return vurguPencere ? "pointer" : "crosshair";
    const th = tutamacBul(fare);
    if (th) return IMLEC[th];
    if (icinde(fare, secim)) return arac ? aracImleci(arac) : "move";
    return "crosshair";
  };

  // ---------------------------------------------------------------- araç çubuğu konumu
  // Araç düzeni: çizim araçları seçimin yanında dikey çubuk, eylemler seçimin altında yatay çubuk.
  const arac_konumu = useMemo(() => {
    if (!secim || !bilgi || surukleme?.tur === "yeni" || surukleme?.tur === "tasi" || surukleme?.tur === "boyut") return null;
    const bosluk = 8;
    const DIKEY_G = 112, DIKEY_Y = 560, YATAY_G = 180, YATAY_Y = 44;
    // yatay: seçimin altı, sağa hizalı; sığmazsa üstü
    let yy = secim.y + secim.h + bosluk;
    if (yy + YATAY_Y > bilgi.yukseklik) yy = secim.y - YATAY_Y - bosluk;
    if (yy < 0) yy = Math.max(bosluk, bilgi.yukseklik - YATAY_Y - bosluk);
    const yx = sinirla(secim.x + secim.w - YATAY_G, bosluk, Math.max(bosluk, bilgi.genislik - YATAY_G - bosluk));
    // dikey: seçimin sağı; sığmazsa solu; o da olmazsa seçimin içinde sağ kenar
    let dx = secim.x + secim.w + bosluk;
    if (dx + DIKEY_G > bilgi.genislik) dx = secim.x - DIKEY_G - bosluk;
    if (dx < 0) dx = Math.max(bosluk, secim.x + secim.w - DIKEY_G - bosluk);
    const dy = sinirla(secim.y, bosluk, Math.max(bosluk, bilgi.yukseklik - DIKEY_Y - bosluk));
    return { yatay: { x: yx, y: yy }, dikey: { x: dx, y: dy } };
  }, [secim, bilgi, surukleme]);

  const ozelRenk = !RENKLER.includes(renk);
  const metinRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (metinRef.current) {
      metinRef.current.style.color = ozelRenk ? renk : "";
    }
  }, [metin, renk, ozelRenk]);
  // Metin kutusu açılırken tıklamanın varsayılan odak hareketi kutuyu hemen kapatıyordu: odağı tıklama bittikten sonra ver.
  const metinAcik = metin !== null;
  useEffect(() => {
    if (!metinAcik) return;
    const z = window.setTimeout(() => metinRef.current?.focus(), 60);
    return () => window.clearTimeout(z);
  }, [metinAcik]);
  const boyutEtiketi = secim ? `${Math.round(secim.w * olcek())} × ${Math.round(secim.h * olcek())}` : "";
  const gosterilecek = secim ?? vurguPencere;

  const onWheel = (e: React.WheelEvent) => {
    if (!secim || e.deltaY === 0) return;
    const yon = e.deltaY < 0 ? 1 : -1;
    setKalin((k) => sinirla(k + yon, 1, 24));
  };

  return (
    <div
      ref={kok}
      className="kp-kok"
      style={{ cursor: imlecStili() }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onWheel={onWheel}
      onContextMenu={(e) => { e.preventDefault(); void cekimIptal(); }}
    >
      {adres && <img key={adres} ref={resim} className="kp-resim" src={adres} crossOrigin="anonymous" alt="" draggable={false} onLoad={() => setHazir(true)} />}
      {gosterilecek ? (
        <>
          <div className="kp-karart" style={{ left: 0, top: 0, right: 0, height: gosterilecek.y }} />
          <div className="kp-karart" style={{ left: 0, top: gosterilecek.y + gosterilecek.h, right: 0, bottom: 0 }} />
          <div className="kp-karart" style={{ left: 0, top: gosterilecek.y, width: gosterilecek.x, height: gosterilecek.h }} />
          <div className="kp-karart" style={{ left: gosterilecek.x + gosterilecek.w, top: gosterilecek.y, right: 0, height: gosterilecek.h }} />
          <div
            className={`kp-secim${secim ? "" : " is-pencere"}`}
            style={{ left: gosterilecek.x, top: gosterilecek.y, width: gosterilecek.w, height: gosterilecek.h }}
          />
        </>
      ) : (
        <div className="kp-karart" style={{ inset: 0 }} />
      )}
      <canvas ref={tuval} className="kp-tuval" />
      {secim && tutamaclar(secim).map((h) => <i key={h.id} className="kp-tutamac" style={{ left: h.x, top: h.y }} />)}
      {secim && <span className="kp-boyut tarus-tabular" style={{ left: secim.x, top: Math.max(secim.y - 28, 4) }}>{boyutEtiketi}{arac ? ` · ${kalin} px` : ""}</span>}
      {!secim && !surukleme && <div className="kp-ipucu">{t(lang, "ipucuSec")}</div>}

      {metin && (
        <textarea
          ref={metinRef}
          className={`kp-metin${!ozelRenk ? ` is-renk-${RENKLER.indexOf(renk)}` : ""} ${kalin <= 3 ? "is-k2" : kalin <= 6 ? "is-k4" : "is-k8"}`}
          autoFocus
          rows={1}
          placeholder={t(lang, "metinYaz")}
          value={metin.deger}
          style={{ left: metin.x, top: metin.y }}
          onChange={(e) => setMetin({ ...metin, deger: e.target.value })}
          onBlur={() => { if (performance.now() - metinAcilis.current > 250) metniKaydet(metin); }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") setMetin(null);
            else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); metniKaydet(metin); }
          }}
        />
      )}

      {arac_konumu && (
        <>
          <div className="kp-arac is-dikey" style={{ left: arac_konumu.dikey.x, top: arac_konumu.dikey.y }}>
            <div className="kp-izgara">
              <Dugme simge={MousePointer2} ad={t(lang, "araBolge")} aktif={arac === null} onClick={() => setArac(null)} />
              {ARACLAR.map((a) => (
                <Dugme key={a.id} simge={a.simge} ad={t(lang, a.ad)} aktif={arac === a.id} onClick={() => setArac(a.id)} />
              ))}
              <Dugme simge={Undo2} ad={t(lang, "geriAl")} devreDisi={nesneler.length === 0} onClick={geriAl} />
              <Dugme simge={Redo2} ad={t(lang, "yinele")} devreDisi={yinele.length === 0} onClick={yineleFn} />
            </div>
            <div className="kp-izgara is-renk" role="group" aria-label={t(lang, "renk")}>
              {RENKLER.map((r, i) => (
                <KitDugme key={r} title={r} aria-label={r} aria-pressed={r === renk}
                  className={`kp-renk is-renk-${i}${r === renk ? " is-aktif" : ""}`} onClick={() => setRenk(r)}>{null}</KitDugme>
              ))}
              <label className={`kp-renk-ozel${ozelRenk ? " is-aktif" : ""}`} title={t(lang, "ozelRenk")}>
                <Palette size={14} strokeWidth={2} aria-hidden="true" />
                <span>{t(lang, "ozelRenk")}</span>
                <input
                  type="color"
                  aria-label={t(lang, "ozelRenk")}
                  value={ozelRenk ? renk : undefined}
                  onChange={(e) => setRenk(e.target.value)}
                />
              </label>
            </div>
            <div className="kp-grup is-kalinlar" role="group" aria-label={t(lang, "kalinlik")}>
              {KALINLIKLAR.map((k) => (
                <KitDugme key={k} title={`${k}`} aria-label={`${k}`} aria-pressed={k === kalin}
                  className={`kp-kalin${k === kalin ? " is-aktif" : ""}`} onClick={() => setKalin(k)}>
                  <i style={{ width: Math.min(k, 16), height: Math.min(k, 16) }} />
                </KitDugme>
              ))}
            </div>
          </div>
          <div className="kp-arac is-yatay" style={{ left: arac_konumu.yatay.x, top: arac_konumu.yatay.y }}>
            {settings.shareEnabled && <Dugme simge={Share2} ad={t(lang, "paylas")} onClick={() => void bitir("paylas")} />}
            <Dugme simge={Copy} ad={t(lang, "kopyala")} onClick={() => void bitir("kopyala")} />
            <Dugme simge={Download} ad={t(lang, "kaydet")} onClick={() => void bitir("kaydet")} />
            <Dugme simge={X} ad={t(lang, "kapat")} onClick={() => void cekimIptal()} />
          </div>
        </>
      )}

      {bildirim && (
        <div className={`kp-bildirim${bildirim.hata ? " is-hata" : ""}`} role="status">
          {!bildirim.hata && <Check size={16} strokeWidth={2} aria-hidden="true" />}
          <span>{bildirim.ileti}</span>
        </div>
      )}
    </div>
  );
};

const Dugme: React.FC<{ simge: LucideIcon; ad: string; aktif?: boolean; devreDisi?: boolean; onClick: () => void }> = ({ simge: S, ad, aktif, devreDisi, onClick }) => (
  <SimgeDugmesi simge={S} etiket={ad} aria-pressed={aktif} disabled={devreDisi} className={`kp-dugme${aktif ? " is-aktif" : ""}`} onClick={onClick} />
);
