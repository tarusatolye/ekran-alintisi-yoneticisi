export type ThemeId = "system" | "karanlik" | "modern" | "sage" | "ocean" | "forest" | "sunset" | "violet" | "sand";
export type LanguageId = "tr" | "en";
export type CekimKipi = "bolge" | "pencere" | "ekran";

export interface EkranAyarlari {
  language: LanguageId;
  theme: ThemeId;
  startAtLogin: boolean;
  autoUpdateCheck: boolean;
  lastUpdateCheck: number;
  shortcut: string;
  shortcutFullscreen: string;
  shortcutCopyScreen: string;
  shortcutSaveScreen: string;
  saveDir: string;
  filePattern: string;
  autoSave: boolean;
  copyOnSave: boolean;
  showCursor: boolean;
  historyLimit: number;
  shareEnabled: boolean;
  shareUrl: string;
}

export interface GecmisOgesi {
  id: string;
  zaman: number;
  genislik: number;
  yukseklik: number;
  kayit?: string | null;
}

export interface Durum {
  izin: boolean;
  platform: "mac" | "win" | "diger";
  varsayilanKlasor: string;
}

export interface Dikdortgen { x: number; y: number; w: number; h: number; ad: string }

export interface CekimBilgisi {
  kip: CekimKipi;
  genislik: number;
  yukseklik: number;
  olcek: number;
  imlecBurada: boolean;
  pencereler: Dikdortgen[];
}

export interface BitisSonucu { mesaj: string; yol?: string | null }
