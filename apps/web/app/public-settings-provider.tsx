"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { usePublicSettings } from "@/lib/api";
import { MaintenanceScreen } from "@/components/MaintenanceScreen";

const SITE_DEFAULTS = {
  app_name: "MangaShelf",
  site_title: "MangaShelf",
  site_description: "A melhor plataforma de manhwa e manga em português.",
  site_keywords: "manga, manhwa, manhua, leitura online, português",
  social_image_url: "",
  ui_primary_color: "#3b82f6",
  ui_secondary_color: "#1e293b",
  ui_accent_color: "#f59e0b",
  ui_theme: "light",
  ui_font_heading: "Space Grotesk",
  ui_font_body: "Inter",
  ui_border_radius: "0.75rem",
  cover_aspect_ratio: "3/4",
};

function parseValue(key: string, value: string | undefined): string {
  if (!value) return "";
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "string" ? parsed : String(parsed);
  } catch {
    return value;
  }
}

function getSetting(settings: Array<{ key: string; value: string }>, key: string, fallback: string): string {
  const s = settings.find((x) => x.key === key);
  return s ? parseValue(key, s.value) : fallback;
}

export function PublicSettingsProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data } = usePublicSettings();
  const settings = data?.settings ?? [];
  const isAdmin = pathname.startsWith("/admin");

  // Aplica CSS variables no :root
  useEffect(() => {
    if (!settings.length) return;
    const root = document.documentElement;

    const primary = getSetting(settings, "ui_primary_color", SITE_DEFAULTS.ui_primary_color);
    const secondary = getSetting(settings, "ui_secondary_color", SITE_DEFAULTS.ui_secondary_color);
    const accent = getSetting(settings, "ui_accent_color", SITE_DEFAULTS.ui_accent_color);
    const radius = getSetting(settings, "ui_border_radius", SITE_DEFAULTS.ui_border_radius);

    // Converte hex para HSL para compatibilidade com shadcn tokens
    const hexToHSL = (hex: string) => {
      const r = parseInt(hex.slice(1, 3), 16) / 255;
      const g = parseInt(hex.slice(3, 5), 16) / 255;
      const b = parseInt(hex.slice(5, 7), 16) / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      let h = 0, s = 0, l = (max + min) / 2;
      if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
          case r: h = (g - b) / d + (g < b ? 6 : 0); break;
          case g: h = (b - r) / d + 2; break;
          case b: h = (r - g) / d + 4; break;
        }
        h /= 6;
      }
      return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
    };

    const primaryHSL = hexToHSL(primary);
    const secondaryHSL = hexToHSL(secondary);
    const accentHSL = hexToHSL(accent);

    root.style.setProperty("--theme-primary-hsl", primaryHSL);
    root.style.setProperty("--theme-secondary-hsl", secondaryHSL);
    root.style.setProperty("--theme-accent-hsl", accentHSL);
    root.style.setProperty("--theme-radius", radius);

    // Cores diretas para uso direto (ex: backgrounds customizados)
    root.style.setProperty("--theme-primary", primary);
    root.style.setProperty("--theme-secondary", secondary);
    root.style.setProperty("--theme-accent", accent);

    // Fontes e proporcao de capa.
    // As fontes disponiveis sao as carregadas por next/font (Inter e Space Grotesk).
    // Mapeamos o nome amigavel para a variavel real carregada.
    const FONT_MAP: Record<string, string> = {
      inter: "var(--font-body)",
      "space grotesk": "var(--font-heading)",
    };
    const fontHeading = getSetting(settings, "ui_font_heading", SITE_DEFAULTS.ui_font_heading);
    const fontBody = getSetting(settings, "ui_font_body", SITE_DEFAULTS.ui_font_body);
    const coverAspect = getSetting(settings, "cover_aspect_ratio", SITE_DEFAULTS.cover_aspect_ratio);
    root.style.setProperty("--font-heading-active", FONT_MAP[fontHeading.toLowerCase()] ?? "var(--font-heading)");
    root.style.setProperty("--font-body-active", FONT_MAP[fontBody.toLowerCase()] ?? "var(--font-body)");
    root.style.setProperty("--cover-aspect", coverAspect || "3/4");

    // Tema (light/dark/system)
    const theme = getSetting(settings, "ui_theme", SITE_DEFAULTS.ui_theme);
    const html = document.documentElement;
    if (theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)) {
      html.classList.add("dark");
    } else {
      html.classList.remove("dark");
    }
  }, [settings]);

  // Atualiza título e meta tags
  useEffect(() => {
    if (!settings.length) return;

    const appName = getSetting(settings, "app_name", SITE_DEFAULTS.app_name);
    const siteTitle = getSetting(settings, "site_title", SITE_DEFAULTS.site_title);
    const siteDescription = getSetting(settings, "site_description", SITE_DEFAULTS.site_description);
    const siteKeywords = getSetting(settings, "site_keywords", SITE_DEFAULTS.site_keywords);
    const socialImage = getSetting(settings, "social_image_url", SITE_DEFAULTS.social_image_url);

    // document.title é sobrescrito pelo Next.js metadata API, mas mantemos para fallback
    document.title = siteTitle;

    // Atualiza meta tags via DOM
    const updateMeta = (name: string, content: string) => {
      let meta = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement;
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = name;
        document.head.appendChild(meta);
      }
      meta.content = content;
    };
    const updateProperty = (property: string, content: string) => {
      let meta = document.querySelector(`meta[property="${property}"]`) as HTMLMetaElement;
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("property", property);
        document.head.appendChild(meta);
      }
      meta.content = content;
    };

    updateMeta("description", siteDescription);
    updateMeta("keywords", siteKeywords);
    updateProperty("og:title", siteTitle);
    updateProperty("og:description", siteDescription);
    updateProperty("og:site_name", appName);
    if (socialImage) updateProperty("og:image", socialImage);
    updateProperty("twitter:card", "summary_large_image");
    updateProperty("twitter:title", siteTitle);
    updateProperty("twitter:description", siteDescription);
    if (socialImage) updateProperty("twitter:image", socialImage);
  }, [settings]);

  // Injeta scripts de analytics (Google Analytics 4 e Plausible)
  useEffect(() => {
    if (!settings.length) return;

    const gaId = getSetting(settings, "ga_measurement_id", "");
    const plausibleDomain = getSetting(settings, "plausible_domain", "");

    // Google Analytics 4
    if (gaId && !document.getElementById("ms-ga-script")) {
      const gtag = document.createElement("script");
      gtag.id = "ms-ga-script";
      gtag.async = true;
      gtag.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
      document.head.appendChild(gtag);

      const inline = document.createElement("script");
      inline.id = "ms-ga-inline";
      inline.text = `
        window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        gtag('js', new Date());
        gtag('config', ${JSON.stringify(gaId)});
      `;
      document.head.appendChild(inline);
    }

    // Plausible
    if (plausibleDomain && !document.getElementById("ms-plausible-script")) {
      const plausible = document.createElement("script");
      plausible.id = "ms-plausible-script";
      plausible.defer = true;
      plausible.setAttribute("data-domain", plausibleDomain);
      plausible.src = "https://plausible.io/js/script.js";
      document.head.appendChild(plausible);
    }
  }, [settings]);

  const maintenance = !isAdmin && settings.length > 0 && getSetting(settings, "maintenance_mode", "false") === "true";

  if (maintenance) {
    return <MaintenanceScreen />;
  }

  return <>{children}</>;
}