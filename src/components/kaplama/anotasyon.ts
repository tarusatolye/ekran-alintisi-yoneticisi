// Anotasyon modeli ve çizimi. Koordinatlar kaplama penceresinin CSS pikselindedir;
// çizim hedefi (ekran canvas'ı ya da tam çözünürlüklü çıktı) `donustur` ile eşlenir.

export type Arac = "ok" | "cizgi" | "dikdortgen" | "elips" | "vurgu" | "kalem" | "metin" | "numara" | "bulaniklastir" | "silgi" | "silgiNesne";

export interface Nokta { x: number; y: number }

export interface Nesne {
  arac: Arac;
  renk: string;
  /** CSS pikseli. */
  kalinlik: number;
  /** ok/çizgi/dikdörtgen/bulanık: [başlangıç, bitiş]; kalem/vurgu: tüm noktalar; metin: [konum]. */
  noktalar: Nokta[];
  metin?: string;
}

/** Renk paleti (kullanıcı içeriği; değerler kitteki `--veri-palet-*` token'larından gelir). */
export const RENKLER = [
  "var(--veri-palet-0)", "var(--veri-palet-1)", "var(--veri-palet-2)", "var(--veri-palet-3)",
  "var(--veri-palet-4)", "var(--veri-palet-5)", "var(--veri-palet-6)", "var(--veri-palet-7)",
  "var(--veri-palet-8)", "var(--veri-palet-9)", "var(--veri-palet-10)", "var(--veri-palet-11)",
  "var(--veri-palet-12)", "var(--veri-palet-13)", "var(--veri-palet-14)", "var(--veri-palet-15)"
];
export const KALINLIKLAR = [2, 4, 6, 8, 12, 16];
export const METIN_BOYUTU = (kalinlik: number) => 14 + kalinlik * 3;

function renkCoz(renk: string): string {
  if (!renk.startsWith("var(")) return renk;
  const ad = renk.slice(4, -1).trim();
  return getComputedStyle(document.documentElement).getPropertyValue(ad).trim() || renk;
}

function acikRenkMi(hex: string): boolean {
  const h = hex.trim().replace(/^#/, "");
  if (h.length !== 6) return false;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

export interface CizimHedefi {
  ctx: CanvasRenderingContext2D;
  /** Kaplama CSS pikselinden hedef piksele: hedef = (p - kaynak) * olcek. */
  kaynak: Nokta;
  olcek: number;
  /** Bulanıklaştırma için dondurulmuş ekran görüntüsü ve görüntü pikseli / CSS pikseli oranı. */
  goruntu: CanvasImageSource;
  goruntuOlcek: number;
}

const don = (h: CizimHedefi, p: Nokta): Nokta => ({ x: (p.x - h.kaynak.x) * h.olcek, y: (p.y - h.kaynak.y) * h.olcek });

export function dikdortgenOlustur(a: Nokta, b: Nokta) {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

function okBasi(ctx: CanvasRenderingContext2D, a: Nokta, b: Nokta, boy: number) {
  const aci = Math.atan2(b.y - a.y, b.x - a.x);
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x - boy * Math.cos(aci - Math.PI / 7), b.y - boy * Math.sin(aci - Math.PI / 7));
  ctx.lineTo(b.x - boy * Math.cos(aci + Math.PI / 7), b.y - boy * Math.sin(aci + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
}

function parcaMesafesi(p: Nokta, a: Nokta, b: Nokta): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Nesne silgisi: `p` noktası nesnenin çizgisine/gövdesine `esik` CSS pikselinden yakın mı? */
export function nesneVuruldu(n: Nesne, p: Nokta, esik: number): boolean {
  const pts = n.noktalar;
  if (pts.length === 0) return false;
  const son = pts[pts.length - 1];
  switch (n.arac) {
    case "silgi":
    case "silgiNesne":
      return false;
    case "kalem":
    case "vurgu": {
      const th = esik + (n.arac === "vurgu" ? n.kalinlik * 2 : n.kalinlik / 2);
      if (pts.length === 1) return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= th;
      for (let i = 1; i < pts.length; i++) if (parcaMesafesi(p, pts[i - 1], pts[i]) <= th) return true;
      return false;
    }
    case "ok":
    case "cizgi":
      return parcaMesafesi(p, pts[0], son) <= esik + n.kalinlik / 2;
    case "dikdortgen": {
      const r = dikdortgenOlustur(pts[0], son), th = esik + n.kalinlik / 2;
      const dis = p.x >= r.x - th && p.x <= r.x + r.w + th && p.y >= r.y - th && p.y <= r.y + r.h + th;
      const ic = p.x > r.x + th && p.x < r.x + r.w - th && p.y > r.y + th && p.y < r.y + r.h - th;
      return dis && !ic;
    }
    case "elips": {
      const r = dikdortgenOlustur(pts[0], son), th = esik + n.kalinlik / 2;
      const rx = Math.max(r.w / 2, 1), ry = Math.max(r.h / 2, 1);
      const norm = Math.hypot((p.x - (r.x + rx)) / rx, (p.y - (r.y + ry)) / ry);
      return Math.abs(norm - 1) <= th / Math.min(rx, ry);
    }
    case "bulaniklastir": {
      const r = dikdortgenOlustur(pts[0], son);
      return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    }
    case "numara":
      return Math.hypot(p.x - pts[0].x, p.y - pts[0].y) <= Math.max(12, 10 + n.kalinlik * 1.5) + esik;
    case "metin": {
      const boyut = METIN_BOYUTU(n.kalinlik);
      const satirlar = (n.metin ?? "").split("\n");
      const w = Math.max(...satirlar.map((s) => s.length), 1) * boyut * 0.62;
      const h = satirlar.length * boyut * 1.25;
      return p.x >= pts[0].x - esik && p.x <= pts[0].x + w + esik && p.y >= pts[0].y - esik && p.y <= pts[0].y + h + esik;
    }
  }
}

export function nesneCiz(h: CizimHedefi, n: Nesne): void {
  const { ctx } = h;
  const pts = n.noktalar.map((p) => don(h, p));
  if (pts.length === 0) return;
  const kal = n.kalinlik * h.olcek;
  const cozulmusRenk = renkCoz(n.renk);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = cozulmusRenk;
  ctx.fillStyle = cozulmusRenk;
  ctx.lineWidth = kal;
  switch (n.arac) {
    case "cizgi":
    case "ok": {
      const [a, b] = [pts[0], pts[pts.length - 1]];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      const boy = Math.max(kal * 5, 14 * h.olcek);
      // Ok gövdesi başa kadar uzanmasın: uç kısa kalsın
      if (n.arac === "ok") {
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const t = Math.max(0, d - boy * 0.7) / d;
        ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        ctx.stroke();
        okBasi(ctx, a, b, boy);
      } else {
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      break;
    }
    case "dikdortgen": {
      const r = dikdortgenOlustur(pts[0], pts[pts.length - 1]);
      ctx.lineJoin = "miter";
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      break;
    }
    case "elips": {
      const r = dikdortgenOlustur(pts[0], pts[pts.length - 1]);
      ctx.beginPath();
      ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "numara": {
      const p = pts[0];
      const yaricap = Math.max(12, 10 + n.kalinlik * 1.5) * h.olcek;
      ctx.beginPath();
      ctx.arc(p.x, p.y, yaricap, 0, Math.PI * 2);
      ctx.fill();
      const kontrast = renkCoz(acikRenkMi(cozulmusRenk) ? "var(--veri-kaplama-koyu)" : "var(--veri-kaplama-acik)");
      ctx.strokeStyle = kontrast;
      ctx.lineWidth = Math.max(1.5, 1.5 * h.olcek);
      ctx.stroke();
      ctx.fillStyle = kontrast;
      ctx.font = `600 ${yaricap * 1.15}px -apple-system, "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(n.metin ?? "1", p.x, p.y + h.olcek * 0.5);
      break;
    }
    case "kalem":
    case "vurgu": {
      if (n.arac === "vurgu") {
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = kal * 4;
        ctx.lineCap = "square";
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      if (pts.length === 1) ctx.lineTo(pts[0].x + 0.01, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      break;
    }
    case "metin": {
      const boyut = METIN_BOYUTU(n.kalinlik) * h.olcek;
      ctx.font = `600 ${boyut}px -apple-system, "Segoe UI", system-ui, sans-serif`;
      ctx.textBaseline = "top";
      (n.metin ?? "").split("\n").forEach((satir, i) => ctx.fillText(satir, pts[0].x, pts[0].y + i * boyut * 1.25));
      break;
    }
    case "silgi": {
      // Piksel silgisi: önceki çizimlerin piksellerini siler (ekran görüntüsüne dokunmaz, çizimler ayrı katmanda).
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(kal * 3, 10 * h.olcek);
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      if (pts.length === 1) ctx.lineTo(pts[0].x + 0.01, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      break;
    }
    case "silgiNesne":
      break;
    case "bulaniklastir": {
      const r = dikdortgenOlustur(pts[0], pts[pts.length - 1]);
      if (r.w < 2 || r.h < 2) break;
      // Piksellendirme: bölgeyi küçült, sonra yumuşatmadan büyüt (geri döndürülemez).
      const blok = Math.max(6, 6 * h.olcek);
      const k = h.goruntuOlcek;
      const sx = (n.noktalar[0].x < n.noktalar[n.noktalar.length - 1].x ? n.noktalar[0].x : n.noktalar[n.noktalar.length - 1].x) * k;
      const sy = (n.noktalar[0].y < n.noktalar[n.noktalar.length - 1].y ? n.noktalar[0].y : n.noktalar[n.noktalar.length - 1].y) * k;
      const sw = (r.w / h.olcek) * k;
      const sh = (r.h / h.olcek) * k;
      const tw = Math.max(1, Math.round(r.w / blok));
      const th = Math.max(1, Math.round(r.h / blok));
      const tmp = document.createElement("canvas");
      tmp.width = tw;
      tmp.height = th;
      const tc = tmp.getContext("2d")!;
      tc.imageSmoothingEnabled = true;
      tc.drawImage(h.goruntu, sx, sy, sw, sh, 0, 0, tw, th);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, tw, th, r.x, r.y, r.w, r.h);
      break;
    }
  }
  ctx.restore();
}
