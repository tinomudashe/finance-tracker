import React, { createContext, useContext } from "react";
import type { IconStyle, Preferences } from "../types";
import { BaseInput, BaseSelect, SegmentedTabs } from "./BaseControls";
import { Icon } from "./Icons";

export interface WallpaperOption {
  id: string;
  label: string;
  source: string;
  cssImage: string;
}

export const PEXELS_WALLPAPERS: WallpaperOption[] = [
  {
    id: "contour-blue",
    label: "Blue Contour Waves",
    source: "Signature contour",
    cssImage: 'url("/wallpapers/contour-blue.svg")',
  },
  {
    id: "pexels-blue-marble",
    label: "Blue Marble Flow",
    source: "Liquid marble texture",
    cssImage:
      'url("https://images.pexels.com/photos/3255761/pexels-photo-3255761.jpeg?auto=compress&cs=tinysrgb&w=1260&h=750&dpr=2"), url("/wallpapers/contour-blue.svg")',
  },
  {
    id: "pexels-black-dunes",
    label: "Obsidian Sand Ripples",
    source: "Sculpted obsidian dunes",
    cssImage:
      'url("https://images.pexels.com/photos/2387793/pexels-photo-2387793.jpeg?auto=compress&cs=tinysrgb&w=1260&h=750&dpr=2"), url("/wallpapers/contour-blue.svg")',
  },
  {
    id: "pexels-smooth-curves",
    label: "Minimal Architectural Curves",
    source: "Architectural lines",
    cssImage:
      'url("https://images.pexels.com/photos/1103970/pexels-photo-1103970.jpeg?auto=compress&cs=tinysrgb&w=1260&h=750&dpr=2"), url("/wallpapers/contour-blue.svg")',
  },
  {
    id: "pexels-alpine-blue",
    label: "Cobalt Horizon",
    source: "Deep cobalt horizon",
    cssImage:
      'url("https://images.pexels.com/photos/1054218/pexels-photo-1054218.jpeg?auto=compress&cs=tinysrgb&w=1260&h=750&dpr=2"), url("/wallpapers/contour-blue.svg")',
  },
  {
    id: "pexels-night-stars",
    label: "Midnight Vault Sky",
    source: "Midnight horizon",
    cssImage:
      'url("https://images.pexels.com/photos/924824/pexels-photo-924824.jpeg?auto=compress&cs=tinysrgb&w=1260&h=750&dpr=2"), url("/wallpapers/contour-blue.svg")',
  },
  {
    id: "contour-mono",
    label: "Alabaster Topography",
    source: "Minimal line pattern",
    cssImage: 'url("/wallpapers/contour-mono.svg")',
  },
];

/* ============================================================
   Card Header Patterns (Strictly for Cards — Never App Top Bar)
   ============================================================ */

export interface HeaderPatternOption {
  id: string;
  label: string;
  subtitle: string;
  buildCss: (dark: boolean) => string;
}

function svgDataUrl(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

export const HEADER_PATTERNS: HeaderPatternOption[] = [
  {
    id: "none",
    label: "Clean Solid",
    subtitle: "Unpatterned minimal card header",
    buildCss: () => "none",
  },
  {
    id: "topography",
    label: "Topographic Contour",
    subtitle: "Architectural elevation curves",
    buildCss: (dark) =>
      svgDataUrl(
        `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="90" viewBox="0 0 180 90"><g fill="none" stroke="${
          dark ? "#1e293b" : "#d8d5cc"
        }" stroke-width="1.35"><path d="M-10 22 C 35 4, 80 38, 130 14 S 175 24, 195 8"/><path d="M-10 54 C 42 32, 92 68, 142 42 S 178 52, 195 38"/><path d="M-10 82 C 38 64, 95 92, 148 70 S 178 78, 195 66"/></g><path d="M-10 38 C 40 18, 86 52, 136 28 S 176 36, 195 22" fill="none" stroke="${
          dark ? "#1d4ed8" : "#9db7f9"
        }" stroke-width="1.2"/></svg>`
      ),
  },
  {
    id: "guilloche",
    label: "Banknote Guilloché",
    subtitle: "Interlocking currency wave lattice",
    buildCss: (dark) =>
      svgDataUrl(
        `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" viewBox="0 0 120 60"><g fill="none" stroke-width="1.15"><path d="M0 30 Q 30 4, 60 30 T 120 30" stroke="${
          dark ? "#1d4ed8" : "#9bb5f8"
        }"/><path d="M0 30 Q 30 56, 60 30 T 120 30" stroke="${
          dark ? "#1e293b" : "#d5d2c8"
        }"/><path d="M0 15 Q 30 41, 60 15 T 120 15" stroke="${
          dark ? "#172133" : "#e2dfd7"
        }"/></g></svg>`
      ),
  },
  {
    id: "dot-matrix",
    label: "Precision Dot Matrix",
    subtitle: "6-dot inspired geometric grid",
    buildCss: (dark) =>
      svgDataUrl(
        `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22"><circle cx="4" cy="4" r="1.25" fill="${
          dark ? "#24324b" : "#cbc8be"
        }"/><circle cx="15" cy="15" r="1.25" fill="${
          dark ? "#1d4ed8" : "#93b0f8"
        }"/></svg>`
      ),
  },
  {
    id: "blueprint",
    label: "Architectural Ledger Grid",
    subtitle: "Crisp orthogonal banking rules",
    buildCss: (dark) =>
      svgDataUrl(
        `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><path d="M36 0H0V36" fill="none" stroke="${
          dark ? "#1b263b" : "#dcd9d0"
        }" stroke-width="1"/><circle cx="0" cy="0" r="1.5" fill="${
          dark ? "#2563eb" : "#0352ff"
        }"/></svg>`
      ),
  },
  {
    id: "vault-diagonal",
    label: "Vault Pinstripe",
    subtitle: "45° precision engraved lines",
    buildCss: (dark) =>
      svgDataUrl(
        `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><path d="M-5 5 L5 -5 M0 20 L20 0 M15 25 L25 15" stroke="${
          dark ? "#1e293b" : "#dad7ce"
        }" stroke-width="1.2"/><path d="M-2 12 L12 -2" stroke="${
          dark ? "#1e3a8a" : "#b2c7fa"
        }" stroke-width="1"/></svg>`
      ),
  },
  {
    id: "isometric",
    label: "3D Isometric Cubes",
    subtitle: "Volumetric geometric facets",
    buildCss: (dark) =>
      svgDataUrl(
        `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="28" viewBox="0 0 48 28"><path d="M24 0 L48 14 L24 28 L0 14 Z" fill="none" stroke="${
          dark ? "#1e293b" : "#dad7ce"
        }" stroke-width="1.1"/><path d="M24 0 V28" stroke="${
          dark ? "#1d4ed8" : "#a7bff9"
        }" stroke-width="1"/></svg>`
      ),
  },
];

export function resolveWallpaperCss(prefs?: Preferences): string {
  const custom = prefs?.custom_wallpaper_url?.trim();
  if (custom && /^https?:\/\//i.test(custom)) {
    const safeUrl = custom.replace(/"/g, "%22");
    return `url("${safeUrl}"), url("/wallpapers/contour-blue.svg")`;
  }
  const id = prefs?.card_wallpaper || "contour-blue";
  const found = PEXELS_WALLPAPERS.find((w) => w.id === id) || PEXELS_WALLPAPERS[0];
  return found.cssImage;
}

export function resolveHeaderPatternById(patternId: string, isDark = false): string {
  const found = HEADER_PATTERNS.find((p) => p.id === patternId) || HEADER_PATTERNS[0];
  return found.buildCss(isDark);
}

export function resolveHeaderPatternCss(prefs?: Preferences, isDark = false): string {
  const custom = prefs?.custom_header_pattern_url?.trim();
  if (custom && /^https?:\/\//i.test(custom)) {
    const safeUrl = custom.replace(/"/g, "%22");
    return `url("${safeUrl}")`;
  }
  const id = prefs?.header_pattern ?? "topography";
  return resolveHeaderPatternById(id, isDark);
}

interface CardPatternContextValue {
  patternCss: string;
  isDark: boolean;
}

const HeaderPatternContext = createContext<CardPatternContextValue>({
  patternCss: "none",
  isDark: false,
});

export function HeaderPatternProvider({
  patternCss,
  isDark = false,
  children,
}: {
  patternCss: string;
  isDark?: boolean;
  children: React.ReactNode;
}) {
  return (
    <HeaderPatternContext.Provider value={{ patternCss, isDark }}>
      {children}
    </HeaderPatternContext.Provider>
  );
}

export function useHeaderPatternCss(): string {
  return useContext(HeaderPatternContext).patternCss;
}

export function useIsDarkPatternTheme(): boolean {
  return useContext(HeaderPatternContext).isDark;
}

/* ============================================================
   Per-Card Appearance Storage & Editor Controls (3D Icon + Header Pattern)
   ============================================================ */

export interface CardAppearanceConfig {
  iconStyle: IconStyle;
  headerPattern: string; // "default" | "wallpaper" | HeaderPatternOption["id"]
}

export function readCardAppearances(scope: "accounts" | "budgets"): Record<string, CardAppearanceConfig> {
  try {
    const raw = localStorage.getItem(`ft_card_appearance_${scope}`);
    return raw ? (JSON.parse(raw) as Record<string, CardAppearanceConfig>) : {};
  } catch {
    return {};
  }
}

export function writeCardAppearance(
  scope: "accounts" | "budgets",
  cardId: string,
  config: CardAppearanceConfig
) {
  try {
    const current = readCardAppearances(scope);
    current[cardId] = config;
    localStorage.setItem(`ft_card_appearance_${scope}`, JSON.stringify(current));
  } catch {
    // ignore storage quota errors
  }
}

export function CardAppearanceControls({
  previewIconName,
  iconStyle,
  headerPattern,
  includeWallpaperOption = false,
  layoutIdPrefix,
  onChange,
}: {
  previewIconName: string;
  iconStyle: IconStyle;
  headerPattern: string;
  includeWallpaperOption?: boolean;
  layoutIdPrefix: string;
  onChange: (next: CardAppearanceConfig) => void;
}) {
  const patternOptions = [
    ...(includeWallpaperOption
      ? [{ value: "wallpaper", label: "Card Wallpaper" }]
      : [{ value: "default", label: "Default Card Header Pattern" }]),
    ...HEADER_PATTERNS.map((p) => ({
      value: p.id,
      label: p.label,
    })),
  ];

  return (
    <div
      style={{
        marginTop: 14,
        paddingTop: 14,
        borderTop: "1px solid var(--line)",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      <div className="field">
        <div className="between" style={{ gap: 8, flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span>Card Icon Style</span>
            <span className="card-appearance-chip">
              <Icon name={previewIconName} forceStyle={iconStyle} />
            </span>
          </label>
          <SegmentedTabs
            value={iconStyle}
            onValueChange={(next) => onChange({ iconStyle: next, headerPattern })}
            items={[
              { value: "line", label: "Line" },
              { value: "3d-vault", label: "3D Vault" },
              { value: "3d-fluent", label: "3D Fluent" },
            ]}
            layoutId={`${layoutIdPrefix}-icon-seg`}
            style={{ minWidth: 240 }}
          />
        </div>
      </div>

      <div className="field">
        <label>Card Header Pattern</label>
        <BaseSelect
          value={headerPattern}
          onValueChange={(val) => onChange({ iconStyle, headerPattern: val })}
          options={patternOptions}
          ariaLabel="Card header pattern"
        />
      </div>
    </div>
  );
}

export function PageHeroCard({
  icon,
  title,
  subtitle,
  wallpaperCss,
  rightSlot,
  children,
}: {
  icon: string;
  title: string;
  subtitle?: React.ReactNode;
  wallpaperCss?: string;
  rightSlot?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const bgImage = wallpaperCss || PEXELS_WALLPAPERS[0].cssImage;

  return (
    <section className="hero-card">
      <div className="hero-card__top">
        <span className="hero-card__icon" aria-hidden="true">
          <Icon name={icon} />
        </span>
        <div className="hero-card__title-wrap">
          <h1>{title}</h1>
          {subtitle && <div className="sub">{subtitle}</div>}
        </div>
        <div className="hero-card__right">{rightSlot}</div>
      </div>
      {children && (
        <div className="hero-card__banner" style={{ backgroundImage: bgImage }}>
          {children}
        </div>
      )}
    </section>
  );
}

export function HeaderPatternPicker({
  selectedId,
  customUrl,
  isDark = false,
  onChange,
}: {
  selectedId: string;
  customUrl: string;
  isDark?: boolean;
  onChange: (next: { headerPattern: string; customPatternUrl: string }) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <div style={{ fontWeight: 700 }}>Card Header Pattern</div>
        <div className="muted" style={{ fontSize: 13 }}>
          Applied exclusively to card headers (such as Budget cards and Account cards when pattern mode is selected).
        </div>
      </div>

      <div className="wallpaper-grid">
        {HEADER_PATTERNS.map((p) => {
          const active = !customUrl.trim() && selectedId === p.id;
          const previewBg = p.buildCss(isDark);
          return (
            <button
              key={p.id}
              type="button"
              className={"wallpaper-tile" + (active ? " active" : "")}
              onClick={() => onChange({ headerPattern: p.id, customPatternUrl: "" })}
            >
              <div
                className="wallpaper-tile__preview wallpaper-tile__preview--pattern"
                style={{
                  backgroundImage: previewBg,
                  backgroundSize: p.id === "none" ? "cover" : "auto",
                }}
              />
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>{p.label}</div>
                <div className="muted" style={{ fontSize: 11.5 }}>
                  {p.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="field">
        <label>Custom Card Header Pattern URL (optional)</label>
        <BaseInput
          placeholder="https://... image or pattern URL"
          value={customUrl}
          onChange={(e) => onChange({ headerPattern: selectedId, customPatternUrl: e.target.value })}
        />
      </div>
    </div>
  );
}

export function WallpaperPicker({
  selectedId,
  customUrl,
  onChange,
}: {
  selectedId: string;
  customUrl: string;
  onChange: (next: { cardWallpaper: string; customUrl: string }) => void;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ fontWeight: 700 }}>Card Theme & Wallpaper</div>
          <div className="muted" style={{ fontSize: 13 }}>
            Applied to section banners and account card headers.
          </div>
        </div>
      </div>

      <div className="wallpaper-grid">
        {PEXELS_WALLPAPERS.map((w) => {
          const active = !customUrl.trim() && selectedId === w.id;
          return (
            <button
              key={w.id}
              type="button"
              className={"wallpaper-tile" + (active ? " active" : "")}
              onClick={() => onChange({ cardWallpaper: w.id, customUrl: "" })}
            >
              <div
                className="wallpaper-tile__preview"
                style={{ backgroundImage: w.cssImage }}
              />
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink)" }}>{w.label}</div>
                <div className="muted" style={{ fontSize: 11.5 }}>
                  {w.source}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <div className="field">
        <label>Custom Image URL (optional)</label>
        <BaseInput
          placeholder="https://..."
          value={customUrl}
          onChange={(e) => onChange({ cardWallpaper: selectedId, customUrl: e.target.value })}
        />
      </div>
    </div>
  );
}
