// Server component que injeta as variaveis de cor do tema (do DB) no HTML
// servido, eliminando o flash entre as cores hardcoded do globals.css e
// as cores do DB aplicadas so no cliente pelo PublicSettingsProvider.
import { getPublicSettingsServer } from "@/lib/api.server";

const SITE_DEFAULTS = {
  ui_primary_color: "#3b82f6",
  ui_secondary_color: "#1e293b",
  ui_accent_color: "#f59e0b",
  ui_border_radius: "0.75rem",
};

function getSetting(settings: Array<{ key: string; value: unknown }>, key: string, fallback: string): string {
  const s = settings.find((x) => x.key === key);
  if (!s) return fallback;
  const raw = typeof s.value === "string" ? s.value : JSON.stringify(s.value);
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "string" ? parsed : String(parsed);
  } catch {
    return raw;
  }
}

function hexToHSL(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export default async function ThemeVars() {
  const settings = await getPublicSettingsServer();

  const primary = getSetting(settings, "ui_primary_color", SITE_DEFAULTS.ui_primary_color);
  const secondary = getSetting(settings, "ui_secondary_color", SITE_DEFAULTS.ui_secondary_color);
  const accent = getSetting(settings, "ui_accent_color", SITE_DEFAULTS.ui_accent_color);
  const radius = getSetting(settings, "ui_border_radius", SITE_DEFAULTS.ui_border_radius);

  const primaryHSL = hexToHSL(primary);
  const secondaryHSL = hexToHSL(secondary);
  const accentHSL = hexToHSL(accent);

  return (
    <style
      id="ms-theme-vars"
      dangerouslySetInnerHTML={{
        __html: `:root {
          --theme-primary-hsl: ${primaryHSL};
          --theme-secondary-hsl: ${secondaryHSL};
          --theme-accent-hsl: ${accentHSL};
          --theme-radius: ${radius};
          --theme-primary: ${primary};
          --theme-secondary: ${secondary};
          --theme-accent: ${accent};
        }`,
      }}
    />
  );
}
