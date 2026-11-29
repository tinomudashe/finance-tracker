import React, { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { AvatarPicker, rasterizeDiceBearPngFile, UserAvatar } from "../components/Avatar";
import { BaseInput, BaseSelect, SegmentedTabs } from "../components/BaseControls";
import { useClerkBridge } from "../components/ClerkPortal";
import {
  BLUE_BLACK_SWATCHES,
  CATEGORY_ICON_OPTIONS,
  Icon,
  parseIconToken,
} from "../components/Icons";
import {
  AnimatedNotificationsList,
  CardDragHandle,
  MorphEditButton,
  MotionTooltip,
  ReorderableSurface,
  ReorderGridGroup,
  usePersistedCardOrder,
} from "../components/MotionPatterns";
import { Drawer, Modal } from "../components/Shell";
import {
  HeaderPatternPicker,
  PageHeroCard,
  resolveWallpaperCss,
  WallpaperPicker,
} from "../components/Wallpapers";
import type {
  Category,
  CategoryType,
  FontPreset,
  IconStyle,
  NotificationItem,
  Preferences,
  User,
} from "../types";

export function SettingsView({
  user,
  categories,
  notifications,
  onUserUpdated,
  onCategoriesChanged,
  onError,
}: {
  user: User;
  categories: Category[];
  notifications: NotificationItem[];
  onUserUpdated: (u: User, msg?: string) => void;
  onCategoriesChanged: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const {
    isSignedIn: clerkSignedIn,
    clerkImageUrl,
    clerkHasCustomImage,
    setClerkProfileImage,
  } = useClerkBridge();

  const [tab, setTab] = useState<"profile" | "categories" | "preferences" | "notifications">(
    "profile"
  );
  const [fullName, setFullName] = useState(user.full_name || "");
  const [username, setUsername] = useState(user.username || "");
  const [email, setEmail] = useState(user.email);

  const [avatarStyle, setAvatarStyle] = useState(user.preferences?.avatar_style || "notionists");
  const [avatarSeed, setAvatarSeed] = useState(
    user.preferences?.avatar_seed || user.full_name || user.email
  );
  const [avatarBg, setAvatarBg] = useState(user.preferences?.avatar_bg || "0352ff");
  const [customAvatarUrl, setCustomAvatarUrl] = useState(
    user.preferences?.custom_avatar_url || ""
  );
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const [theme, setTheme] = useState<Preferences["theme"]>(user.preferences?.theme || "light");
  const [lang, setLang] = useState<Preferences["language"]>(user.preferences?.language || "en");
  const [cur, setCur] = useState<Preferences["currency"]>(user.preferences?.currency || "USD");
  const [fontPreset, setFontPreset] = useState<FontPreset>(
    user.preferences?.font_preset || "fintech"
  );
  const [cardWallpaper, setCardWallpaper] = useState(
    user.preferences?.card_wallpaper || "contour-blue"
  );
  const [customWallpaperUrl, setCustomWallpaperUrl] = useState(
    user.preferences?.custom_wallpaper_url || ""
  );
  const [headerPattern, setHeaderPattern] = useState(
    user.preferences?.header_pattern || "topography"
  );
  const [customHeaderPatternUrl, setCustomHeaderPatternUrl] = useState(
    user.preferences?.custom_header_pattern_url || ""
  );

  const [creatingCat, setCreatingCat] = useState(false);
  const urlSaveTimerRef = useRef<number | null>(null);

  // Keep Preferences controls synced if updated externally (e.g. top bar language menu)
  useEffect(() => {
    setTheme(user.preferences?.theme || "light");
    setLang(user.preferences?.language || "en");
    setCur(user.preferences?.currency || "USD");
    setFontPreset(user.preferences?.font_preset || "fintech");
    setCardWallpaper(user.preferences?.card_wallpaper || "contour-blue");
    setCustomWallpaperUrl(user.preferences?.custom_wallpaper_url || "");
    setHeaderPattern(user.preferences?.header_pattern || "topography");
    setCustomHeaderPatternUrl(user.preferences?.custom_header_pattern_url || "");
  }, [
    user.preferences?.theme,
    user.preferences?.language,
    user.preferences?.currency,
    user.preferences?.font_preset,
    user.preferences?.card_wallpaper,
    user.preferences?.custom_wallpaper_url,
    user.preferences?.header_pattern,
    user.preferences?.custom_header_pattern_url,
  ]);

  useEffect(() => {
    return () => {
      if (urlSaveTimerRef.current !== null) {
        window.clearTimeout(urlSaveTimerRef.current);
      }
    };
  }, []);

  const {
    orderedItems: orderedCategories,
    orderedIds: orderedCategoryIds,
    setReorderedIds: setCategoryOrder,
  } = usePersistedCardOrder("ft_order_categories", categories);

  const buildPreferences = (overrides?: Partial<Preferences>): Preferences => ({
    theme,
    language: lang,
    currency: cur,
    avatar_style: avatarStyle,
    avatar_seed: avatarSeed,
    avatar_bg: avatarBg,
    custom_avatar_url: customAvatarUrl.trim() || null,
    font_preset: fontPreset,
    card_wallpaper: cardWallpaper,
    custom_wallpaper_url: customWallpaperUrl.trim() || null,
    header_pattern: headerPattern,
    custom_header_pattern_url: customHeaderPatternUrl.trim() || null,
    ...overrides,
  });

  const handleClerkPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!clerkSignedIn) {
      onError("Please sign in to upload a custom profile photo.");
      return;
    }

    setAvatarBusy(true);
    try {
      const uploadedUrl = await setClerkProfileImage(file);
      const nextUrl = uploadedUrl || clerkImageUrl || "";
      setAvatarStyle("clerk-photo");
      setCustomAvatarUrl(nextUrl);
      const updated = await api.updateProfile({
        preferences: buildPreferences({
          avatar_style: "clerk-photo",
          custom_avatar_url: nextUrl || null,
        }),
      });
      onUserUpdated(updated, "Profile photo updated");
    } catch (ex) {
      onError(ex instanceof Error ? ex.message : "Unable to upload profile photo");
    } finally {
      setAvatarBusy(false);
    }
  };

  const syncDiceBearToClerk = async () => {
    if (!clerkSignedIn) return;
    const styleForDiceBear = avatarStyle === "clerk-photo" ? "notionists" : avatarStyle;
    setAvatarBusy(true);
    try {
      const pngFile = await rasterizeDiceBearPngFile({
        styleId: styleForDiceBear,
        seed: avatarSeed,
        bg: avatarBg,
        size: 256,
      });
      const uploadedUrl = await setClerkProfileImage(pngFile);
      setAvatarStyle(styleForDiceBear);
      if (uploadedUrl) setCustomAvatarUrl(uploadedUrl);
      const updated = await api.updateProfile({
        preferences: buildPreferences({
          avatar_style: styleForDiceBear,
          custom_avatar_url: uploadedUrl || null,
        }),
      });
      onUserUpdated(updated, "Avatar updated");
    } catch (ex) {
      onError(ex instanceof Error ? ex.message : "Unable to update avatar");
    } finally {
      setAvatarBusy(false);
    }
  };

  const removeClerkPhoto = async () => {
    if (!clerkSignedIn) return;
    setAvatarBusy(true);
    try {
      await setClerkProfileImage(null);
      const fallbackStyle = avatarStyle === "clerk-photo" ? "notionists" : avatarStyle;
      setAvatarStyle(fallbackStyle);
      setCustomAvatarUrl("");
      const updated = await api.updateProfile({
        preferences: buildPreferences({
          avatar_style: fallbackStyle,
          custom_avatar_url: null,
        }),
      });
      onUserUpdated(updated, "Profile photo removed");
    } catch (ex) {
      onError(ex instanceof Error ? ex.message : "Unable to remove profile photo");
    } finally {
      setAvatarBusy(false);
    }
  };

  const saveProfile = async () => {
    setAvatarBusy(true);
    try {
      let nextCustomUrl = customAvatarUrl.trim() || null;
      if (clerkSignedIn && avatarStyle !== "clerk-photo") {
        const pngFile = await rasterizeDiceBearPngFile({
          styleId: avatarStyle,
          seed: avatarSeed,
          bg: avatarBg,
          size: 256,
        });
        const uploadedUrl = await setClerkProfileImage(pngFile);
        if (uploadedUrl) {
          nextCustomUrl = uploadedUrl;
          setCustomAvatarUrl(uploadedUrl);
        }
      }

      const updated = await api.updateProfile({
        full_name: fullName,
        username: username || undefined,
        email,
        preferences: buildPreferences({ custom_avatar_url: nextCustomUrl }),
      });
      onUserUpdated(updated, "Profile saved");
    } catch (ex) {
      onError(ex instanceof Error ? ex.message : "Unable to save profile");
    } finally {
      setAvatarBusy(false);
    }
  };

  const applyPreferencesImmediately = (
    overrides: Partial<Preferences>,
    debounceNetworkMs = 0
  ) => {
    const nextPrefs = buildPreferences(overrides);
    // Apply optimistically right away so UI updates with zero button click
    onUserUpdated({ ...user, preferences: nextPrefs });

    const persist = async () => {
      try {
        const updated = await api.updateProfile({ preferences: nextPrefs });
        onUserUpdated(updated);
      } catch (ex) {
        onError(ex instanceof Error ? ex.message : "Failed to save preferences");
      }
    };

    if (urlSaveTimerRef.current !== null) {
      window.clearTimeout(urlSaveTimerRef.current);
      urlSaveTimerRef.current = null;
    }

    if (debounceNetworkMs > 0) {
      urlSaveTimerRef.current = window.setTimeout(() => {
        urlSaveTimerRef.current = null;
        void persist();
      }, debounceNetworkMs);
    } else {
      void persist();
    }
  };

  const deleteCat = async (c: Category) => {
    try {
      await api.deleteCategory(c.id);
      onCategoriesChanged("Category deleted");
    } catch (ex) {
      onError(ex instanceof Error ? ex.message : "Cannot delete category");
    }
  };

  const previewUser = {
    full_name: fullName || user.full_name,
    email: email || user.email,
    preferences: buildPreferences(),
  };

  const currentPrefs = buildPreferences();
  const currentWallpaperCss = resolveWallpaperCss(currentPrefs);
  const previewDark = theme === "dark";

  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <PageHeroCard
        icon="settings"
        title="Settings"
        subtitle="Manage your profile, avatar, and display preferences"
        wallpaperCss={currentWallpaperCss}
      />

      <SegmentedTabs
        value={tab}
        onValueChange={setTab}
        items={[
          { value: "profile", label: "Profile & Avatar", icon: "user" },
          { value: "categories", label: "Categories", icon: "tag" },
          { value: "preferences", label: "Preferences", icon: "sliders" },
          { value: "notifications", label: "Notifications", icon: "bell" },
        ]}
        layoutId="settings-section-tabs"
        style={{ marginBottom: 20 }}
      />

      {tab === "profile" && (
        <div className="card card--pad">
          <div className="card-title" style={{ marginBottom: 18 }}>
            Identity & Avatar
          </div>
          <div
            className="between"
            style={{ alignItems: "center", gap: 18, marginBottom: 22, flexWrap: "wrap" }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <UserAvatar
                user={previewUser}
                size={68}
                imageUrlOverride={clerkImageUrl}
                onClick={
                  clerkSignedIn ? () => avatarFileInputRef.current?.click() : undefined
                }
                title={
                  clerkSignedIn
                    ? "Click to upload a custom profile photo"
                    : "Preview avatar"
                }
              />
              <div>
                <div className="cell-strong" style={{ fontSize: 18 }}>
                  {fullName || user.email}
                </div>
                <div className="muted" style={{ fontSize: 13.5, textTransform: "capitalize" }}>
                  {email} · Avatar:{" "}
                  <b style={{ color: "var(--ink)" }}>
                    {avatarStyle === "clerk-photo" ? "Custom Photo" : avatarStyle}
                  </b>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <input
                ref={avatarFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleClerkPhotoUpload}
                style={{ display: "none" }}
              />
              {clerkSignedIn && (
                <>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    disabled={avatarBusy}
                    onClick={() => avatarFileInputRef.current?.click()}
                  >
                    <Icon name="upload" /> Upload Photo
                  </button>
                  {avatarStyle !== "clerk-photo" && (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={avatarBusy}
                      onClick={syncDiceBearToClerk}
                    >
                      <Icon name="check" /> Apply Avatar
                    </button>
                  )}
                  {clerkHasCustomImage && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={avatarBusy}
                      onClick={removeClerkPhoto}
                    >
                      <Icon name="trash" /> Remove Photo
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="grid2" style={{ borderTop: "1px solid var(--line)", paddingTop: 20, marginBottom: 22 }}>
            <div className="field">
              <label>Full name</label>
              <BaseInput value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="field">
              <label>Username</label>
              <BaseInput value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="field">
              <label>Email address</label>
              <BaseInput value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
          </div>

          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 20 }}>
            <AvatarPicker
              styleId={avatarStyle}
              seed={avatarSeed}
              bg={avatarBg}
              onChange={(next) => {
                setAvatarStyle(next.styleId);
                setAvatarSeed(next.seed);
                setAvatarBg(next.bg);
              }}
            />
          </div>

          <div style={{ marginTop: 22 }}>
            <button className="btn btn--primary" disabled={avatarBusy} onClick={saveProfile}>
              <Icon name="check" /> {avatarBusy ? "Saving…" : "Save Profile"}
            </button>
          </div>
        </div>
      )}

      {tab === "categories" && (
        <div className="card card--pad">
          <div className="card-head">
            <div className="card-title">Categories ({categories.length})</div>
            <button className="btn btn--primary btn--sm" onClick={() => setCreatingCat(true)}>
              <Icon name="plus" /> New category
            </button>
          </div>
          <ReorderGridGroup
            values={orderedCategoryIds}
            onReorder={setCategoryOrder}
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(315px, 1fr))",
              gap: 12,
            }}
          >
            {orderedCategories.map((c) => (
              <ReorderableSurface key={c.id} id={c.id} variant="card">
                <div className="between cat-card">
                  <span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 600, minWidth: 0 }}>
                    <span className="bare-icon" style={{ color: c.color || "var(--blue-600)", fontSize: 19 }}>
                      <Icon name={c.icon || "tag"} />
                    </span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.name}
                    </span>
                    <span
                      className={"badge " + (c.type === "income" ? "badge--blue" : "")}
                      style={{ textTransform: "capitalize" }}
                    >
                      {c.type}
                    </span>
                  </span>
                  <span className="row-act">
                    <MorphEditButton
                      morphId={`cat-${c.id}`}
                      title="Edit Category"
                      tooltip="Edit category"
                    >
                      {(close) => (
                        <CategoryEditorBody
                          initial={c}
                          categories={categories}
                          onCancel={close}
                          onSaved={(msg) => {
                            close();
                            onCategoriesChanged(msg);
                          }}
                        />
                      )}
                    </MorphEditButton>

                    <MotionTooltip content="Delete category">
                      <button
                        type="button"
                        className="mini-btn danger"
                        onClick={() => deleteCat(c)}
                        aria-label="Delete category"
                      >
                        <Icon name="trash" />
                      </button>
                    </MotionTooltip>

                    <CardDragHandle dots={6} tooltip="Drag to reorder category" />
                  </span>
                </div>
              </ReorderableSurface>
            ))}
          </ReorderGridGroup>
        </div>
      )}

      {tab === "preferences" && (
        <div className="card card--pad">
          <div className="card-title" style={{ marginBottom: 18 }}>
            Preferences
          </div>
          <div
            className="between"
            style={{ padding: "15px 0", borderBottom: "1px solid var(--line)", gap: 16, flexWrap: "wrap" }}
          >
            <div>
              <div style={{ fontWeight: 700 }}>Appearance</div>
              <div className="muted" style={{ fontSize: 13 }}>
                Switch between Light and Obsidian Dark Blue/Black themes.
              </div>
            </div>
            <SegmentedTabs
              value={theme}
              onValueChange={(nextTheme) => {
                setTheme(nextTheme);
                applyPreferencesImmediately({ theme: nextTheme });
              }}
              items={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
                { value: "system", label: "System" },
              ]}
              layoutId="settings-theme-seg"
              style={{ minWidth: 270 }}
            />
          </div>

          <div
            className="between"
            style={{ padding: "15px 0", borderBottom: "1px solid var(--line)", gap: 16, flexWrap: "wrap" }}
          >
            <div>
              <div style={{ fontWeight: 700 }}>Typography</div>
              <div className="muted" style={{ fontSize: 13 }}>
                Choose your preferred display and financial number style.
              </div>
            </div>
            <BaseSelect
              width={260}
              value={fontPreset}
              onValueChange={(v) => {
                const nextFont = v as FontPreset;
                setFontPreset(nextFont);
                applyPreferencesImmediately({ font_preset: nextFont });
              }}
              options={[
                { value: "fintech", label: "Digital Finance" },
                { value: "modern", label: "Modern Corporate" },
                { value: "heritage", label: "Private Wealth" },
              ]}
            />
          </div>

          <div
            className="between"
            style={{ padding: "15px 0", borderBottom: "1px solid var(--line)", gap: 16, flexWrap: "wrap" }}
          >
            <div>
              <div style={{ fontWeight: 700 }}>Language</div>
              <div className="muted" style={{ fontSize: 13 }}>
                Display language for navigation.
              </div>
            </div>
            <BaseSelect
              width={220}
              value={lang}
              onValueChange={(v) => {
                const nextLang = v as Preferences["language"];
                setLang(nextLang);
                applyPreferencesImmediately({ language: nextLang });
              }}
              options={[
                { value: "en", label: "English" },
                { value: "pl", label: "Polski" },
                { value: "fr", label: "Français" },
              ]}
            />
          </div>

          <div
            className="between"
            style={{ padding: "15px 0", borderBottom: "1px solid var(--line)", gap: 16, flexWrap: "wrap" }}
          >
            <div>
              <div style={{ fontWeight: 700 }}>Currency</div>
              <div className="muted" style={{ fontSize: 13 }}>
                Default currency symbol for balances and reports.
              </div>
            </div>
            <BaseSelect
              width={220}
              value={cur}
              onValueChange={(v) => {
                const nextCur = v as Preferences["currency"];
                setCur(nextCur);
                applyPreferencesImmediately({ currency: nextCur });
              }}
              options={[
                { value: "USD", label: "USD — US Dollar" },
                { value: "EUR", label: "EUR — Euro" },
                { value: "GBP", label: "GBP — Pound" },
              ]}
            />
          </div>

          <div style={{ padding: "18px 0", borderBottom: "1px solid var(--line)" }}>
            <HeaderPatternPicker
              selectedId={headerPattern}
              customUrl={customHeaderPatternUrl}
              isDark={previewDark}
              onChange={(next) => {
                const urlChanged = next.customPatternUrl !== customHeaderPatternUrl;
                setHeaderPattern(next.headerPattern);
                setCustomHeaderPatternUrl(next.customPatternUrl);
                applyPreferencesImmediately(
                  {
                    header_pattern: next.headerPattern,
                    custom_header_pattern_url: next.customPatternUrl.trim() || null,
                  },
                  urlChanged && next.customPatternUrl.trim() !== "" ? 400 : 0
                );
              }}
            />
          </div>

          <div style={{ paddingTop: 18 }}>
            <WallpaperPicker
              selectedId={cardWallpaper}
              customUrl={customWallpaperUrl}
              onChange={(next) => {
                const urlChanged = next.customUrl !== customWallpaperUrl;
                setCardWallpaper(next.cardWallpaper);
                setCustomWallpaperUrl(next.customUrl);
                applyPreferencesImmediately(
                  {
                    card_wallpaper: next.cardWallpaper,
                    custom_wallpaper_url: next.customUrl.trim() || null,
                  },
                  urlChanged && next.customUrl.trim() !== "" ? 400 : 0
                );
              }}
            />
          </div>
        </div>
      )}

      {tab === "notifications" && (
        <div className="card card--pad">
          <div className="card-title" style={{ marginBottom: 14 }}>
            Recent notifications
          </div>
          <AnimatedNotificationsList notifications={notifications} />
        </div>
      )}

      {creatingCat && (
        <Modal title="New Category" onClose={() => setCreatingCat(false)}>
          <div style={{ margin: "-24px" }}>
            <CategoryEditorBody
              initial={null}
              categories={categories}
              onCancel={() => setCreatingCat(false)}
              onSaved={(msg) => {
                setCreatingCat(false);
                onCategoriesChanged(msg);
              }}
            />
          </div>
        </Modal>
      )}
    </div>
  );
}

export function NotificationsDrawer({
  notifications,
  onClose,
}: {
  notifications: NotificationItem[];
  onClose: () => void;
}) {
  return (
    <Drawer title="Notifications" onClose={onClose}>
      <AnimatedNotificationsList notifications={notifications} />
    </Drawer>
  );
}

function CategoryEditorBody({
  initial,
  categories,
  defaultIconStyle = "line",
  onCancel,
  onSaved,
}: {
  initial: Category | null;
  categories: Category[];
  defaultIconStyle?: IconStyle;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const parsedInitial = parseIconToken(initial?.icon || "tag");
  const [name, setName] = useState(initial?.name || "");
  const [type, setType] = useState<CategoryType>(initial?.type || "expense");
  const [color, setColor] = useState(initial?.color || "#0352ff");
  const [pickerMode, setPickerMode] = useState<IconStyle>(
    parsedInitial.explicitStyle || defaultIconStyle
  );
  const [baseIconName, setBaseIconName] = useState(parsedInitial.baseName);
  const [parentId, setParentId] = useState(initial?.parent_id || "");
  const [err, setErr] = useState<string | null>(null);

  const encodedIconValue =
    pickerMode === "line" ? baseIconName : `${pickerMode}:${baseIconName}`;

  const save = async () => {
    if (!name.trim()) {
      setErr("Category name is required");
      return;
    }
    try {
      if (initial) {
        await api.updateCategory(initial.id, {
          name: name.trim(),
          type,
          color,
          icon: encodedIconValue,
        });
        onSaved("Category updated");
      } else {
        await api.createCategory({
          name: name.trim(),
          type,
          color,
          icon: encodedIconValue,
          parent_id: parentId || null,
        });
        onSaved("Category created");
      }
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Failed to save category");
    }
  };

  return (
    <>
      <div className="mp-morph-panel__body">
        {err && <div className="error-banner">{err}</div>}
        <div className="grid2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Name</label>
            <BaseInput value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="field">
            <label>Type</label>
            <BaseSelect
              value={type}
              onValueChange={(v) => setType(v as CategoryType)}
              options={[
                { value: "expense", label: "Expense" },
                { value: "income", label: "Income" },
                { value: "transfer", label: "Transfer" },
              ]}
            />
          </div>
        </div>

        <div className="field" style={{ marginBottom: 14 }}>
          <label>Blue & Black Shade</label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8 }}>
            {BLUE_BLACK_SWATCHES.map((s) => (
              <button
                key={s.hex}
                type="button"
                title={s.label}
                onClick={() => setColor(s.hex)}
                style={{
                  height: 32,
                  borderRadius: "var(--r-xs)",
                  background: s.hex,
                  border: color.toLowerCase() === s.hex ? "2px solid var(--ink)" : "1px solid var(--border-2)",
                  outline: color.toLowerCase() === s.hex ? "2px solid var(--blue-600)" : "none",
                }}
              />
            ))}
          </div>
        </div>

        <div className="field" style={{ marginBottom: 14 }}>
          <div className="between" style={{ gap: 8, flexWrap: "wrap" }}>
            <label>Category Icon (Line or 3D)</label>
            <SegmentedTabs
              value={pickerMode}
              onValueChange={setPickerMode}
              items={[
                { value: "line", label: "Line" },
                { value: "3d-vault", label: "3D Vault" },
                { value: "3d-fluent", label: "3D Fluent" },
              ]}
              layoutId={`cat-icon-mode-${initial?.id || "new"}`}
              style={{ minWidth: 235 }}
            />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8 }}>
            {CATEGORY_ICON_OPTIONS.map((opt) => {
              const selected = baseIconName === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.label}
                  onClick={() => setBaseIconName(opt.id)}
                  style={{
                    height: 40,
                    borderRadius: "var(--r-xs)",
                    border: selected ? "2px solid var(--blue-600)" : "1px solid var(--border)",
                    background:
                      selected && pickerMode === "line" ? "var(--blue-600)" : "var(--surface-2)",
                    color: selected && pickerMode === "line" ? "#ffffff" : "var(--ink)",
                    display: "grid",
                    placeItems: "center",
                    fontSize: pickerMode === "line" ? 16 : 20,
                  }}
                >
                  <Icon name={opt.id} forceStyle={pickerMode} />
                </button>
              );
            })}
          </div>
        </div>

        {!initial && (
          <div className="field">
            <label>Parent Category (optional)</label>
            <BaseSelect
              value={parentId || "__none__"}
              onValueChange={(v) => setParentId(v === "__none__" ? "" : v)}
              options={[
                { value: "__none__", label: "None (top-level)" },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </div>
        )}
      </div>
      <div className="mp-morph-panel__foot">
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" onClick={save}>
          <Icon name="check" /> Save
        </button>
      </div>
    </>
  );
}
