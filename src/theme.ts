import type { ThemeId } from "./types/ekran";

export const THEME_CLASSES = ["karanlik", "modern", "sage", "ocean", "forest", "sunset", "violet", "sand"];

// Eski tema kimlikleri (kabuk geçişinden önce kaydedilmiş ayarlar) → kabuk temaları
export const LEGACY_THEMES: Record<string, string> = {
  dark: "karanlik", light: "modern", emerald: "forest", amethyst: "violet",
  amber: "sunset", rose: "sunset", cyber: "ocean", coffee: "sand"
};

/** Kayıtlı tema kimliğini (eski olabilir) kabuk tema sınıfına çözer. */
export function resolveTheme(theme: ThemeId | string): string {
  if (theme === "system") {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "modern" : "karanlik";
  }
  const t = LEGACY_THEMES[theme] ?? theme;
  return THEME_CLASSES.includes(t) ? t : "karanlik";
}

/** Ayar seçicide etkin görünecek kimlik (eski kayıt → karşılığı). */
export function normalizeThemeId(theme: string): string {
  return theme === "system" ? theme : LEGACY_THEMES[theme] ?? theme;
}

export function applyTheme(theme: ThemeId | string): void {
  const root = document.documentElement;
  THEME_CLASSES.forEach((c) => root.classList.remove(`theme-${c}`));
  root.classList.add(`theme-${resolveTheme(theme)}`);
}
