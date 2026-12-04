import { useEffect, useMemo, useState } from "react";
import { createAvatar, type Style } from "@dicebear/core";
import {
  adventurer,
  avataaars,
  bottts,
  identicon,
  initials,
  lorelei,
  micah,
  notionists,
  openPeeps,
  personas,
  rings,
  shapes,
} from "@dicebear/collection/async";
import type { User } from "../types";
import { BaseInput } from "./BaseControls";
import { Icon } from "./Icons";

export interface DiceBearStyleDescriptor {
  id: string;
  label: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load: () => Promise<Style<any>>;
}

export const DICEBEAR_STYLES: DiceBearStyleDescriptor[] = [
  { id: "notionists", label: "Notionists", load: notionists },
  { id: "lorelei", label: "Lorelei", load: lorelei },
  { id: "micah", label: "Micah", load: micah },
  { id: "personas", label: "Personas", load: personas },
  { id: "open-peeps", label: "Open Peeps", load: openPeeps },
  { id: "adventurer", label: "Adventurer", load: adventurer },
  { id: "avataaars", label: "Avataaars", load: avataaars },
  { id: "bottts", label: "Bottts", load: bottts },
  { id: "identicon", label: "Identicon", load: identicon },
  { id: "shapes", label: "Shapes", load: shapes },
  { id: "rings", label: "Vault Rings", load: rings },
  { id: "initials", label: "Initials", load: initials },
];

export const AVATAR_BG_SWATCHES: { id: string; hex: string; label: string }[] = [
  { id: "0352ff", hex: "#0352ff", label: "Royal Blue" },
  { id: "00297a", hex: "#00297a", label: "Vault Navy" },
  { id: "3b82f6", hex: "#3b82f6", label: "Steel Blue" },
  { id: "05070a", hex: "#05070a", label: "Obsidian" },
  { id: "1e293b", hex: "#1e293b", label: "Charcoal" },
];

// In-memory cache of resolved style modules so once loaded, rendering is synchronous
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LOADED_STYLE_CACHE = new Map<string, Style<any>>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveDiceBearStyle(styleId: string): Promise<Style<any>> {
  const descriptor = DICEBEAR_STYLES.find((s) => s.id === styleId) || DICEBEAR_STYLES[0];
  const cached = LOADED_STYLE_CACHE.get(descriptor.id);
  if (cached) return cached;
  const mod = await descriptor.load();
  // Handle both ESM default/module namespace shapes
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolved: Style<any> = (mod as any)?.create ? mod : (mod as any)?.default || mod;
  LOADED_STYLE_CACHE.set(descriptor.id, resolved);
  return resolved;
}

export function buildMonogramDataUri(seed = "FT", bg = "0352ff"): string {
  const cleanBg = bg.replace(/^#/, "") || "0352ff";
  const initialsText =
    seed
      .trim()
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "FT";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" fill="#${cleanBg}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui,sans-serif" font-weight="700" font-size="36">${initialsText}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function buildDiceBearDataUri({
  styleId = "notionists",
  seed = "FinanceTrace",
  bg = "0352ff",
  size = 96,
}: {
  styleId?: string;
  seed?: string;
  bg?: string;
  size?: number;
}): string {
  const descriptor = DICEBEAR_STYLES.find((s) => s.id === styleId) || DICEBEAR_STYLES[0];
  const cleanBg = bg.replace(/^#/, "") || "0352ff";
  const cached = LOADED_STYLE_CACHE.get(descriptor.id);
  if (!cached) {
    return buildMonogramDataUri(seed, cleanBg);
  }
  return createAvatar(cached, {
    seed: seed.trim() || "FinanceTrace",
    size,
    backgroundColor: [cleanBg],
  }).toDataUri();
}

export async function buildDiceBearDataUriAsync({
  styleId = "notionists",
  seed = "FinanceTrace",
  bg = "0352ff",
  size = 96,
}: {
  styleId?: string;
  seed?: string;
  bg?: string;
  size?: number;
}): Promise<string> {
  const style = await resolveDiceBearStyle(styleId);
  const cleanBg = bg.replace(/^#/, "") || "0352ff";
  return createAvatar(style, {
    seed: seed.trim() || "FinanceTrace",
    size,
    backgroundColor: [cleanBg],
  }).toDataUri();
}

export function useDiceBearUri({
  styleId = "notionists",
  seed = "FinanceTrace",
  bg = "0352ff",
  size = 96,
  skip = false,
}: {
  styleId?: string;
  seed?: string;
  bg?: string;
  size?: number;
  skip?: boolean;
}): string {
  const descriptor = DICEBEAR_STYLES.find((s) => s.id === styleId) || DICEBEAR_STYLES[0];
  const [readyTick, setReadyTick] = useState(() => (LOADED_STYLE_CACHE.has(descriptor.id) ? 1 : 0));

  useEffect(() => {
    if (skip || LOADED_STYLE_CACHE.has(descriptor.id)) return;
    let cancelled = false;
    resolveDiceBearStyle(descriptor.id)
      .then(() => {
        if (!cancelled) setReadyTick((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [descriptor.id, skip]);

  return useMemo(() => {
    if (skip) return "";
    void readyTick;
    return buildDiceBearDataUri({ styleId: descriptor.id, seed, bg, size });
  }, [descriptor.id, seed, bg, size, skip, readyTick]);
}

/**
 * Rasterizes a DiceBear avatar SVG into a high-DPI PNG File suitable for
 * Clerk's `user.setProfileImage({ file })` upload endpoint.
 */
export async function rasterizeDiceBearPngFile({
  styleId = "notionists",
  seed = "FinanceTrace",
  bg = "0352ff",
  size = 256,
}: {
  styleId?: string;
  seed?: string;
  bg?: string;
  size?: number;
}): Promise<File> {
  const svgDataUri = await buildDiceBearDataUriAsync({ styleId, seed, bg, size });

  return new Promise<File>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas context unavailable for avatar export"));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Failed to encode avatar PNG"));
              return;
            }
            resolve(new File([blob], `financetrace-${styleId}.png`, { type: "image/png" }));
          },
          "image/png",
          1
        );
      } catch (err) {
        reject(err instanceof Error ? err : new Error("Avatar rasterization failed"));
      }
    };
    img.onerror = () => reject(new Error("Unable to load generated DiceBear SVG"));
    img.src = svgDataUri;
  });
}

export function UserAvatar({
  user,
  size = 36,
  imageUrlOverride,
  onClick,
  title,
}: {
  user: Pick<User, "full_name" | "email" | "preferences">;
  size?: number;
  imageUrlOverride?: string | null;
  onClick?: () => void;
  title?: string;
}) {
  const styleId = user.preferences?.avatar_style || "notionists";
  const seed = user.preferences?.avatar_seed || user.full_name || user.email || "User";
  const bg = user.preferences?.avatar_bg || "0352ff";
  const customPhotoUrl =
    styleId === "clerk-photo"
      ? imageUrlOverride || user.preferences?.custom_avatar_url || null
      : null;

  const diceBearUri = useDiceBearUri({
    styleId,
    seed,
    bg,
    size: size * 2,
    skip: Boolean(customPhotoUrl),
  });

  const resolvedSrc = customPhotoUrl || diceBearUri;

  if (onClick) {
    return (
      <button
        type="button"
        className="avatar avatar--btn"
        style={{ width: size, height: size }}
        onClick={onClick}
        title={title || "Customize avatar"}
      >
        <img
          src={resolvedSrc}
          alt={user.full_name || user.email}
          loading="lazy"
          decoding="async"
          style={{ objectFit: "cover" }}
        />
      </button>
    );
  }

  return (
    <div
      className="avatar"
      style={{ width: size, height: size }}
      title={title || user.full_name || user.email}
    >
      <img
        src={resolvedSrc}
        alt={user.full_name || user.email}
        loading="lazy"
        decoding="async"
        style={{ objectFit: "cover" }}
      />
    </div>
  );
}

function AvatarStylePreviewTile({
  item,
  seed,
  bg,
  active,
  onSelect,
}: {
  item: DiceBearStyleDescriptor;
  seed: string;
  bg: string;
  active: boolean;
  onSelect: () => void;
}) {
  const previewUri = useDiceBearUri({
    styleId: item.id,
    seed: seed || "FinanceTrace",
    bg,
    size: 96,
  });

  return (
    <button
      type="button"
      className={"avatar-tile" + (active ? " active" : "")}
      onClick={onSelect}
    >
      <img src={previewUri} alt={item.label} loading="lazy" decoding="async" />
      <span>{item.label}</span>
    </button>
  );
}

export function AvatarPicker({
  styleId,
  seed,
  bg,
  onChange,
}: {
  styleId: string;
  seed: string;
  bg: string;
  onChange: (next: { styleId: string; seed: string; bg: string }) => void;
}) {
  const randomizeSeed = () => {
    const token = `FT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    onChange({ styleId, seed: token, bg });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Avatar Studio</div>
          <div className="muted" style={{ fontSize: 12.5 }}>
            Choose an illustrated avatar style, customize its look, or pick a background color.
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
          {AVATAR_BG_SWATCHES.map((s) => (
            <button
              key={s.id}
              type="button"
              className="avatar-swatch-hit"
              title={`Background: ${s.label}`}
              aria-label={`Background: ${s.label}`}
              onClick={() => onChange({ styleId, seed, bg: s.id })}
            >
              <span
                className="avatar-swatch-dot"
                style={{
                  background: s.hex,
                  border: bg === s.id ? "2px solid var(--ink)" : "1px solid var(--border-2)",
                  outline: bg === s.id ? "2px solid var(--blue)" : "none",
                }}
              />
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div className="field" style={{ flex: 1, minWidth: 200 }}>
          <label>Customize Look</label>
          <BaseInput
            value={seed}
            placeholder="Type any name or word…"
            onChange={(e) => onChange({ styleId, seed: e.target.value, bg })}
          />
        </div>
        <button
          type="button"
          className="btn btn--ghost"
          style={{ height: 46 }}
          onClick={randomizeSeed}
        >
          <Icon name="shuffle" /> New Variation
        </button>
      </div>

      <div className="avatar-grid">
        {DICEBEAR_STYLES.map((item) => (
          <AvatarStylePreviewTile
            key={item.id}
            item={item}
            seed={seed}
            bg={bg}
            active={styleId === item.id}
            onSelect={() => onChange({ styleId: item.id, seed, bg })}
          />
        ))}
      </div>
    </div>
  );
}
