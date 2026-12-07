import React, { createContext, useContext, useState } from "react";
import type { IconStyle } from "../types";

/**
 * Semantic mapping from FinanceTrace icon identifiers to official Flaticon UIcons
 * (@flaticon/flaticon-uicons Regular Rounded & Solid Rounded).
 */
export const FLATICON_CLASSES: Record<string, string> = {
  apps: "fi-rr-apps",
  dashboard: "fi-rr-apps",
  transactions: "fi-rr-receipt",
  accounts: "fi-rr-bank",
  budgets: "fi-rr-chart-pie-alt",
  reports: "fi-rr-stats",
  settings: "fi-rr-settings",
  wallet: "fi-rr-wallet",
  trendUp: "fi-rr-arrow-trend-up",
  trendDown: "fi-rr-arrow-trend-down",
  percent: "fi-rr-percentage",
  plus: "fi-rr-plus-small",
  search: "fi-rr-search",
  bell: "fi-rr-bell",
  globe: "fi-rr-globe",
  language: "fi-rr-language",
  close: "fi-rr-cross-small",
  edit: "fi-rr-pencil",
  copy: "fi-rr-duplicate",
  trash: "fi-rr-trash",
  arrowR: "fi-rr-arrow-small-right",
  check: "fi-rr-check",
  checkCircle: "fi-sr-check-circle",
  alert: "fi-rr-triangle-warning",
  download: "fi-rr-download",
  upload: "fi-rr-upload",
  user: "fi-rr-user",
  tag: "fi-rr-label",
  sliders: "fi-rr-settings-sliders",
  piggy: "fi-rr-piggy-bank",
  cash: "fi-rr-money-bill-wave",
  card: "fi-rr-credit-card",
  building: "fi-rr-bank",
  logout: "fi-rr-sign-out-alt",
  shopping: "fi-rr-shopping-bag",
  utensils: "fi-rr-utensils",
  car: "fi-rr-car-side",
  home: "fi-rr-home",
  bolt: "fi-rr-bolt",
  health: "fi-rr-stethoscope",
  film: "fi-rr-film",
  briefcase: "fi-rr-briefcase",
  shuffle: "fi-rr-shuffle",
  calendar: "fi-rr-calendar",
  chevronDown: "fi-rr-angle-small-down",
  chevronLeft: "fi-rr-angle-small-left",
  chevronRight: "fi-rr-angle-small-right",
  eye: "fi-rr-eye",
  eyeOff: "fi-rr-eye-crossed",
  csv: "fi-rr-file-spreadsheet",
  sparkles: "fi-rr-sparkles",
  grip: "fi-sr-grip-dots-vertical",
  layers: "fi-rr-apps",
  refresh: "fi-rr-arrows-repeat",
  camera: "fi-rr-camera",
  scan: "fi-rr-expand",
  cpu: "fi-rr-microchip",
};

/**
 * Semantic icons eligible to upgrade into 3D icons (`3d-vault` or `3d-fluent`),
 * while micro UI controls (`plus`, `close`, `edit`, `trash`, chevrons, etc.)
 * remain razor-sharp Flaticon UIcons.
 */
const SHOWCASE_3D_CAPABLE = new Set<string>([
  "apps",
  "dashboard",
  "transactions",
  "accounts",
  "budgets",
  "reports",
  "settings",
  "wallet",
  "trendUp",
  "trendDown",
  "percent",
  "bell",
  "checkCircle",
  "alert",
  "user",
  "tag",
  "sliders",
  "piggy",
  "cash",
  "card",
  "building",
  "shopping",
  "utensils",
  "car",
  "home",
  "bolt",
  "health",
  "film",
  "briefcase",
  "sparkles",
]);

/**
 * Open-source Microsoft Fluent 3D Emoji high-resolution PNG renders mapped by Unicode hex.
 * Automatically falls back to `<Volumetric3DIcon />` if offline.
 */
export const FLUENT_3D_UNICODE_HEX: Record<string, string> = {
  apps: "1f4ca",
  dashboard: "1f4ca",
  transactions: "1f9fe",
  accounts: "1f3e6",
  building: "1f3e6",
  budgets: "1f3af",
  reports: "1f4c8",
  settings: "2699",
  sliders: "1f39b",
  wallet: "1f4b0",
  cash: "1f4b5",
  card: "1f4b3",
  piggy: "1fa99",
  trendUp: "1f4c8",
  trendDown: "1f4c9",
  percent: "1f4b9",
  bell: "1f514",
  checkCircle: "2705",
  alert: "26a0",
  user: "1f464",
  tag: "1f3f7",
  shopping: "1f6cd",
  utensils: "1f37d",
  car: "1f697",
  home: "1f3e0",
  bolt: "26a1",
  health: "1fa7a",
  film: "1f3ac",
  briefcase: "1f4bc",
  sparkles: "2728",
};

export function getFluent3DUrl(iconId: string): string {
  const hex = FLUENT_3D_UNICODE_HEX[iconId] || FLUENT_3D_UNICODE_HEX.tag;
  return `https://cdn.jsdelivr.net/gh/shuding/fluentui-emoji-unicode/assets/${hex}_3d.png`;
}

export const CATEGORY_ICON_OPTIONS: { id: string; label: string }[] = [
  { id: "tag", label: "Label" },
  { id: "wallet", label: "Wallet" },
  { id: "briefcase", label: "Work" },
  { id: "home", label: "Housing" },
  { id: "shopping", label: "Shopping" },
  { id: "utensils", label: "Dining" },
  { id: "car", label: "Transport" },
  { id: "bolt", label: "Utilities" },
  { id: "health", label: "Health" },
  { id: "film", label: "Media" },
  { id: "piggy", label: "Savings" },
  { id: "trendUp", label: "Growth" },
];

export const BLUE_BLACK_SWATCHES: { hex: string; label: string }[] = [
  { hex: "#0052ff", label: "Royal Blue" },
  { hex: "#2563eb", label: "Vibrant Blue" },
  { hex: "#3b82f6", label: "Steel Blue" },
  { hex: "#60a5fa", label: "Sky Blue" },
  { hex: "#003db3", label: "Cobalt" },
  { hex: "#00297a", label: "Vault Navy" },
  { hex: "#05070a", label: "Obsidian" },
  { hex: "#0b0f17", label: "Jet Black" },
  { hex: "#1e293b", label: "Charcoal" },
  { hex: "#334155", label: "Graphite" },
  { hex: "#475569", label: "Slate" },
  { hex: "#64748b", label: "Cool Steel" },
];

const IconStyleContext = createContext<IconStyle>("line");

export function IconStyleProvider({
  iconStyle,
  children,
}: {
  iconStyle: IconStyle;
  children: React.ReactNode;
}) {
  return <IconStyleContext.Provider value={iconStyle}>{children}</IconStyleContext.Provider>;
}

export function useIconStyle(): IconStyle {
  return useContext(IconStyleContext);
}

/**
 * Parse optional per-icon style prefix (`"3d-vault:wallet"`, `"3d-fluent:utensils"`, `"line:home"`).
 */
export function parseIconToken(raw?: string | null): {
  explicitStyle?: IconStyle;
  baseName: string;
} {
  if (!raw) return { baseName: "tag" };
  if (raw.startsWith("3d-vault:")) return { explicitStyle: "3d-vault", baseName: raw.slice(9) };
  if (raw.startsWith("3d-fluent:")) return { explicitStyle: "3d-fluent", baseName: raw.slice(10) };
  if (raw.startsWith("line:")) return { explicitStyle: "line", baseName: raw.slice(5) };
  return { baseName: raw };
}

/**
 * Volumetric 3D Extruded Blue & Black Icon (`3d-vault`):
 * Multi-plane extruded vector geometry strictly using FinanceTrace's Blue & Obsidian Black shades
 * (extruded 3D depth bevel `#05070a`, primary face `#0352ff` / `#1e293b`, top specular highlight `#60a5fa` & `#ffffff`).
 */
function Volumetric3DIcon({
  name,
  style,
  className,
}: {
  name: string;
  style?: React.CSSProperties;
  className?: string;
}) {
  const renderArt = () => {
    switch (name) {
      case "wallet":
      case "cash":
        return (
          <>
            <rect x="4.5" y="7.5" width="16.5" height="12" rx="3.2" fill="#05070a" />
            <rect x="2.5" y="5.5" width="16.5" height="12" rx="3.2" fill="#0352ff" />
            <path d="M5 5.5h11.5a2.5 2.5 0 0 1 2.5 2.5v1H2.5V8A2.5 2.5 0 0 1 5 5.5Z" fill="#60a5fa" />
            <rect x="13.2" y="9.5" width="6.8" height="4.4" rx="2" fill="#0b0f17" />
            <circle cx="15.5" cy="11.7" r="1.15" fill="#ffffff" />
          </>
        );
      case "card":
        return (
          <>
            <rect x="4.5" y="7.5" width="17" height="11.5" rx="2.8" fill="#05070a" />
            <rect x="2.5" y="5.2" width="17" height="11.5" rx="2.8" fill="#0352ff" />
            <rect x="2.5" y="7.8" width="17" height="2.8" fill="#0b0f17" />
            <rect x="5" y="12.5" width="5" height="2" rx="1" fill="#60a5fa" />
            <circle cx="15.8" cy="13.5" r="1.4" fill="#ffffff" />
          </>
        );
      case "accounts":
      case "building":
        return (
          <>
            <path d="M13.5 4.5 22 9.2v2.1H5V9.2l8.5-4.7Z" fill="#05070a" />
            <rect x="5" y="19" width="16.5" height="2.6" rx="1.1" fill="#05070a" />
            <path d="M11.8 2.8 20.5 7.6v2.1H3.2V7.6l8.6-4.8Z" fill="#0352ff" />
            <path d="M11.8 2.8 20.5 7.6H3.2l8.6-4.8Z" fill="#60a5fa" />
            <rect x="5.2" y="10.4" width="2.5" height="6.8" rx="0.8" fill="#1e293b" />
            <rect x="10.5" y="10.4" width="2.5" height="6.8" rx="0.8" fill="#0352ff" />
            <rect x="15.8" y="10.4" width="2.5" height="6.8" rx="0.8" fill="#1e293b" />
            <rect x="3.2" y="17.4" width="17.3" height="2.5" rx="1" fill="#0b0f17" />
          </>
        );
      case "budgets":
        return (
          <>
            <circle cx="13.2" cy="13.4" r="8.2" fill="#05070a" />
            <circle cx="11.2" cy="11.4" r="8.2" fill="#0352ff" />
            <path d="M11.2 3.2A8.2 8.2 0 0 1 19.4 11.4h-8.2V3.2Z" fill="#60a5fa" />
            <circle cx="11.2" cy="11.4" r="3.6" fill="#0b0f17" />
            <circle cx="11.2" cy="11.4" r="1.4" fill="#ffffff" />
          </>
        );
      case "dashboard":
      case "apps":
        return (
          <>
            <rect x="4.5" y="4.5" width="7" height="7" rx="2" fill="#05070a" />
            <rect x="13.8" y="4.5" width="7" height="7" rx="2" fill="#05070a" />
            <rect x="4.5" y="13.8" width="7" height="7" rx="2" fill="#05070a" />
            <rect x="13.8" y="13.8" width="7" height="7" rx="2" fill="#05070a" />
            <rect x="3" y="3" width="7" height="7" rx="2" fill="#0352ff" />
            <rect x="12.3" y="3" width="7" height="7" rx="2" fill="#60a5fa" />
            <rect x="3" y="12.3" width="7" height="7" rx="2" fill="#1e293b" />
            <rect x="12.3" y="12.3" width="7" height="7" rx="2" fill="#0352ff" />
          </>
        );
      case "transactions":
        return (
          <>
            <rect x="6.2" y="4.4" width="13.5" height="17" rx="2.4" fill="#05070a" />
            <rect x="4.4" y="2.6" width="13.5" height="17" rx="2.4" fill="#0352ff" />
            <rect x="4.4" y="2.6" width="13.5" height="4.2" rx="2" fill="#60a5fa" />
            <rect x="7" y="9" width="8.2" height="1.9" rx="0.9" fill="#ffffff" />
            <rect x="7" y="12.4" width="6" height="1.9" rx="0.9" fill="#dbeafe" />
            <rect x="7" y="15.8" width="7.2" height="1.8" rx="0.9" fill="#0b0f17" />
          </>
        );
      case "reports":
      case "trendUp":
        return (
          <>
            <rect x="4.8" y="13.5" width="3.6" height="7" rx="1.2" fill="#05070a" />
            <rect x="10.4" y="9.8" width="3.6" height="10.7" rx="1.2" fill="#05070a" />
            <rect x="16" y="5.8" width="3.6" height="14.7" rx="1.2" fill="#05070a" />
            <rect x="3.4" y="12" width="3.6" height="7" rx="1.2" fill="#60a5fa" />
            <rect x="9" y="8.3" width="3.6" height="10.7" rx="1.2" fill="#0352ff" />
            <rect x="14.6" y="4.3" width="3.6" height="14.7" rx="1.2" fill="#003db3" />
          </>
        );
      case "trendDown":
        return (
          <>
            <rect x="4.8" y="5.8" width="3.6" height="14.7" rx="1.2" fill="#05070a" />
            <rect x="10.4" y="9.8" width="3.6" height="10.7" rx="1.2" fill="#05070a" />
            <rect x="16" y="13.5" width="3.6" height="7" rx="1.2" fill="#05070a" />
            <rect x="3.4" y="4.3" width="3.6" height="14.7" rx="1.2" fill="#1e293b" />
            <rect x="9" y="8.3" width="3.6" height="10.7" rx="1.2" fill="#0352ff" />
            <rect x="14.6" y="12" width="3.6" height="7" rx="1.2" fill="#60a5fa" />
          </>
        );
      case "utensils":
        return (
          <>
            <circle cx="13" cy="13" r="8.2" fill="#05070a" />
            <circle cx="11.2" cy="11.2" r="8.2" fill="#0352ff" />
            <circle cx="11.2" cy="11.2" r="5.2" fill="#60a5fa" />
            <rect x="8.8" y="7.2" width="1.5" height="8" rx="0.7" fill="#ffffff" />
            <rect x="12.1" y="7.2" width="1.6" height="8" rx="0.7" fill="#0b0f17" />
          </>
        );
      case "home":
        return (
          <>
            <path d="M13.2 5 21 11.6V20.5H5.4V11.6L13.2 5Z" fill="#05070a" />
            <path d="M11.4 3.4 19.4 10v9H3.4v-9l8-6.6Z" fill="#0352ff" />
            <path d="M11.4 3.4 19.4 10H3.4l8-6.6Z" fill="#60a5fa" />
            <rect x="9.4" y="12.6" width="4" height="6.4" rx="1" fill="#0b0f17" />
          </>
        );
      case "shopping":
        return (
          <>
            <rect x="5.8" y="8.2" width="14" height="12.5" rx="2.8" fill="#05070a" />
            <rect x="4" y="6.6" width="14" height="12.5" rx="2.8" fill="#0352ff" />
            <path d="M8 6.6V5.2a3 3 0 0 1 6 0v1.4" fill="none" stroke="#0b0f17" strokeWidth="2.2" strokeLinecap="round" />
            <rect x="4" y="6.6" width="14" height="3.2" rx="1.6" fill="#60a5fa" />
          </>
        );
      case "car":
        return (
          <>
            <rect x="4.5" y="10.5" width="16.5" height="7.5" rx="2.6" fill="#05070a" />
            <path d="M5.5 6.8h10.2l2.6 3.8H3.2l2.3-3.8Z" fill="#60a5fa" />
            <rect x="2.8" y="9.8" width="16.8" height="6.6" rx="2.4" fill="#0352ff" />
            <circle cx="6.8" cy="16.8" r="2.2" fill="#0b0f17" />
            <circle cx="15.4" cy="16.8" r="2.2" fill="#0b0f17" />
          </>
        );
      case "bolt":
        return (
          <>
            <path d="M14.6 3.8 7.4 13.4h5.2l-1.4 7.4 7.6-9.8h-5.2l1-7.2Z" fill="#05070a" />
            <path d="M13 2.4 5.8 12h5.2l-1.4 7.4 7.6-9.8H12l1-7.2Z" fill="#0352ff" />
            <path d="M13 2.4 5.8 12h5.2l2-9.6Z" fill="#60a5fa" />
          </>
        );
      case "briefcase":
        return (
          <>
            <rect x="4.6" y="8.2" width="16.4" height="11.6" rx="2.6" fill="#05070a" />
            <path d="M8.5 6.8V5.2a1.8 1.8 0 0 1 1.8-1.8h2.4a1.8 1.8 0 0 1 1.8 1.8v1.6" fill="none" stroke="#0b0f17" strokeWidth="2.1" />
            <rect x="3" y="6.6" width="16.4" height="11.6" rx="2.6" fill="#0352ff" />
            <rect x="3" y="6.6" width="16.4" height="4.2" rx="2.2" fill="#60a5fa" />
            <rect x="9.6" y="10" width="3.2" height="2.4" rx="0.8" fill="#ffffff" />
          </>
        );
      case "film":
        return (
          <>
            <rect x="4.8" y="6" width="16" height="14" rx="2.6" fill="#05070a" />
            <rect x="3.2" y="4.4" width="16" height="14" rx="2.6" fill="#0352ff" />
            <rect x="3.2" y="4.4" width="16" height="3.8" rx="2" fill="#0b0f17" />
            <path d="M9.6 10.2 14.4 13l-4.8 2.8v-5.6Z" fill="#ffffff" />
          </>
        );
      case "health":
        return (
          <>
            <rect x="5" y="5" width="15.6" height="15.6" rx="4" fill="#05070a" />
            <rect x="3.4" y="3.4" width="15.6" height="15.6" rx="4" fill="#0352ff" />
            <rect x="9.8" y="6.8" width="2.8" height="8.8" rx="1" fill="#ffffff" />
            <rect x="6.8" y="9.8" width="8.8" height="2.8" rx="1" fill="#ffffff" />
          </>
        );
      case "piggy":
      case "percent":
        return (
          <>
            <circle cx="13.2" cy="13.2" r="8" fill="#05070a" />
            <circle cx="11.2" cy="11.2" r="8" fill="#0352ff" />
            <circle cx="11.2" cy="11.2" r="5.6" fill="#60a5fa" />
            <path d="M9 13.4 13.4 9" stroke="#0b0f17" strokeWidth="2.1" strokeLinecap="round" />
            <circle cx="9.2" cy="9.2" r="1.2" fill="#ffffff" />
            <circle cx="13.2" cy="13.2" r="1.2" fill="#ffffff" />
          </>
        );
      case "alert":
        return (
          <>
            <path d="M13.2 4.8 21.4 19.6H5L13.2 4.8Z" fill="#05070a" />
            <path d="M11.6 3.4 19.8 18.2H3.4L11.6 3.4Z" fill="#0352ff" />
            <rect x="10.6" y="8.6" width="2" height="4.8" rx="1" fill="#ffffff" />
            <circle cx="11.6" cy="15.6" r="1.1" fill="#ffffff" />
          </>
        );
      case "settings":
      case "sliders":
        return (
          <>
            <circle cx="13" cy="13" r="7.8" fill="#05070a" />
            <circle cx="11.4" cy="11.4" r="7.8" fill="#1e293b" />
            <circle cx="11.4" cy="11.4" r="4.2" fill="#60a5fa" />
            <circle cx="11.4" cy="11.4" r="1.8" fill="#05070a" />
          </>
        );
      default:
        return (
          <>
            <path d="M6.2 5.8h7.4l6.6 6.6-7.4 7.4-6.6-6.6V5.8Z" fill="#05070a" />
            <path d="M4.6 4.2H12l6.6 6.6-7.4 7.4-6.6-6.6V4.2Z" fill="#0352ff" />
            <path d="M4.6 4.2H12l3.2 3.2H4.6V4.2Z" fill="#60a5fa" />
            <circle cx="8.4" cy="8" r="1.4" fill="#ffffff" />
          </>
        );
    }
  };

  return (
    <svg
      width="1.15em"
      height="1.15em"
      viewBox="0 0 24 24"
      fill="none"
      className={["ft-icon-3d", "ft-icon-3d--vault", className].filter(Boolean).join(" ")}
      style={{ display: "inline-block", verticalAlign: "-0.16em", flexShrink: 0, ...style }}
      data-icon-3d="vault"
      aria-hidden="true"
    >
      {renderArt()}
    </svg>
  );
}

/**
 * Rendered 3D Fluent Icon (`3d-fluent`) with automatic offline fallback to `<Volumetric3DIcon />`.
 */
function Fluent3DIcon({
  name,
  style,
  className,
}: {
  name: string;
  style?: React.CSSProperties;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <Volumetric3DIcon name={name} style={style} className={className} />;
  }

  return (
    <img
      src={getFluent3DUrl(name)}
      alt=""
      aria-hidden="true"
      loading="lazy"
      onError={() => setFailed(true)}
      data-icon-3d="fluent"
      className={["ft-icon-3d", "ft-icon-3d--fluent", className].filter(Boolean).join(" ")}
      style={{
        width: "1.18em",
        height: "1.18em",
        objectFit: "contain",
        display: "inline-block",
        verticalAlign: "-0.18em",
        flexShrink: 0,
        ...style,
      }}
    />
  );
}

export function Icon({
  name,
  forceStyle,
  style,
  className,
}: {
  name: string;
  forceStyle?: IconStyle;
  style?: React.CSSProperties;
  className?: string;
}) {
  const contextStyle = useIconStyle();
  const { explicitStyle, baseName } = parseIconToken(name);
  const effectiveStyle = forceStyle || explicitStyle || contextStyle;

  if (
    effectiveStyle !== "line" &&
    (explicitStyle !== undefined || forceStyle !== undefined || SHOWCASE_3D_CAPABLE.has(baseName))
  ) {
    if (effectiveStyle === "3d-fluent") {
      return <Fluent3DIcon name={baseName} style={style} className={className} />;
    }
    return <Volumetric3DIcon name={baseName} style={style} className={className} />;
  }

  const fiClass = FLATICON_CLASSES[baseName] || FLATICON_CLASSES.tag;
  const mergedClass = ["fi", fiClass, className].filter(Boolean).join(" ");
  return <i className={mergedClass} style={style} aria-hidden="true" />;
}
