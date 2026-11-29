import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Tooltip } from "@base-ui/react/tooltip";
import { AnimatePresence, type DragControls, motion, Reorder, useDragControls } from "motion/react";
import type { NotificationItem } from "../types";
import { BaseScrollArea } from "./BaseControls";
import { Icon } from "./Icons";

/* ============================================================
   1. Floating Tooltip (vue-radix-tooltip via @base-ui/react/tooltip)
   ============================================================ */

export function MotionTooltipProvider({ children }: { children: React.ReactNode }) {
  return (
    <Tooltip.Provider delay={160} closeDelay={60}>
      {children}
    </Tooltip.Provider>
  );
}

export function MotionTooltip({
  content,
  side = "top",
  children,
}: {
  content: React.ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  children: React.ReactElement;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={7} className="mp-tooltip-positioner">
          <Tooltip.Popup className="mp-tooltip-popup">{content}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/* ============================================================
   2. Skeleton Shimmer (react-skeleton-shimmer)
   ============================================================ */

export function SkeletonShimmer({
  width = "100%",
  height = 18,
  radius = 10,
  style,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number | string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className="mp-skeleton"
      style={{ width, height, borderRadius: radius, ...style }}
      aria-hidden="true"
    >
      <motion.span
        className="mp-skeleton__wave"
        initial={{ x: "-100%" }}
        animate={{ x: "100%" }}
        transition={{ repeat: Infinity, duration: 1.3, ease: "linear" }}
      />
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div className="app" aria-busy="true" aria-label="Loading workspace">
      <div className="sf-global">
        <SkeletonShimmer width={44} height={44} radius={10} />
        <div style={{ flex: 1, maxWidth: 460, margin: "0 auto" }}>
          <SkeletonShimmer width="100%" height={42} radius={999} />
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <SkeletonShimmer width={36} height={36} radius={999} />
          <SkeletonShimmer width={42} height={42} radius={999} />
        </div>
      </div>
      <div className="scroll">
        <div className="page">
          <div className="hero-card">
            <SkeletonShimmer width={240} height={28} style={{ margin: "0 auto 14px" }} />
            <SkeletonShimmer width="100%" height={116} radius={16} />
          </div>
          <div className="stat-grid">
            {Array.from({ length: 4 }).map((_, i) => (
              <div className="card card--pad" key={i}>
                <SkeletonShimmer width="52%" height={14} style={{ marginBottom: 14 }} />
                <SkeletonShimmer width="74%" height={32} style={{ marginBottom: 10 }} />
                <SkeletonShimmer width="45%" height={13} />
              </div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 18, marginTop: 18 }}>
            <div className="card card--pad">
              <SkeletonShimmer width={180} height={18} style={{ marginBottom: 16 }} />
              <SkeletonShimmer width="100%" height={210} radius={14} />
            </div>
            <div className="card card--pad">
              <SkeletonShimmer width={160} height={18} style={{ marginBottom: 16 }} />
              <SkeletonShimmer width="100%" height={210} radius={14} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReportsSkeleton() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
    >
      <div className="stat-grid" style={{ marginBottom: 18 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div className="card card--pad" key={i}>
            <SkeletonShimmer width="48%" height={13} style={{ marginBottom: 12 }} />
            <SkeletonShimmer width="70%" height={30} />
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 18 }}>
        <div className="card card--pad">
          <SkeletonShimmer width={150} height={18} style={{ marginBottom: 16 }} />
          <SkeletonShimmer width="100%" height={240} radius={14} />
        </div>
        <div className="card card--pad">
          <SkeletonShimmer width={170} height={18} style={{ marginBottom: 16 }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {Array.from({ length: 5 }).map((_, i) => (
              <SkeletonShimmer key={i} width="100%" height={28} radius={10} />
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

/**
 * Fixed-track CSS Grid skeleton rows matching `.tx-ledger__row` 1:1 so column widths
 * and row heights never jump or resize during initial or incremental loading.
 */
export function TransactionRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <div className="tx-ledger__row" key={`sk-${i}`} aria-hidden="true">
          <span />
          <SkeletonShimmer width={84} height={15} radius={6} />
          <SkeletonShimmer width="76%" height={15} radius={6} />
          <SkeletonShimmer width={98} height={24} radius={999} />
          <SkeletonShimmer width="82%" height={15} radius={6} />
          <div className="right">
            <SkeletonShimmer width={82} height={16} radius={6} style={{ marginLeft: "auto" }} />
          </div>
          <span />
        </div>
      ))}
    </>
  );
}

/* ============================================================
   3. Quick Edit Button -> Smooth Spring Dialog (react-create-button)
      Uses crisp spring scale/opacity without cross-portal `layoutId`
      projection across `.scroll` or `Reorder.Item`, preventing any
      flying-box offset or border/input resizing distortion.
   ============================================================ */

export function MorphEditButton({
  morphId: _morphId,
  title,
  tooltip = "Quick edit",
  buttonLabel,
  width = 480,
  children,
}: {
  morphId: string;
  title: string;
  tooltip?: string;
  buttonLabel?: string;
  width?: number;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const triggerBtn = (
    <motion.button
      type="button"
      whileTap={{ scale: 0.93 }}
      className={["mp-morph-trigger", buttonLabel ? "btn btn--ghost btn--sm" : "mini-btn"].join(" ")}
      style={{ borderRadius: buttonLabel ? 10 : 8 }}
      onClick={(e) => {
        e.stopPropagation();
        setOpen(true);
      }}
      aria-label={tooltip}
    >
      <span className="mp-morph-trigger__inner">
        <Icon name="edit" />
        {buttonLabel && <span>{buttonLabel}</span>}
      </span>
    </motion.button>
  );

  return (
    <>
      <MotionTooltip content={tooltip}>{triggerBtn}</MotionTooltip>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                className="mp-morph-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  close();
                }}
              >
                <motion.div
                  className="mp-morph-panel"
                  style={{ maxWidth: width }}
                  initial={{ opacity: 0, scale: 0.95, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 6 }}
                  transition={{ type: "spring", stiffness: 500, damping: 35 }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  role="dialog"
                  aria-label={title}
                >
                  <div className="mp-morph-panel__content">
                    <div className="mp-morph-panel__head">
                      <h3 style={{ fontSize: 16.5 }}>{title}</h3>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={close}
                        aria-label="Close editor"
                      >
                        <Icon name="close" />
                      </button>
                    </div>
                    <div>{children(close)}</div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}

/* ============================================================
   4. App Store Shared-Layout Card Expand Sheet (js-app-store)
   ============================================================ */

export function ExpandableCardSheet({
  open,
  cardLayoutId,
  title,
  subtitle,
  headlineValue,
  onClose,
  children,
}: {
  open: boolean;
  cardLayoutId: string;
  title: string;
  subtitle?: string;
  headlineValue?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="mp-appstore-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={onClose}
        >
          <motion.div
            layoutId={cardLayoutId}
            className="mp-appstore-sheet"
            transition={{ type: "spring", stiffness: 390, damping: 34 }}
            onMouseDown={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={title}
          >
            <div className="mp-appstore-sheet__head">
              <div>
                {subtitle && (
                  <div
                    className="muted"
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      marginBottom: 3,
                    }}
                  >
                    {subtitle}
                  </div>
                )}
                <motion.h3
                  layout="position"
                  layoutId={`${cardLayoutId}-title`}
                  style={{ fontSize: 20, fontWeight: 700 }}
                >
                  {title}
                </motion.h3>
                {headlineValue && (
                  <motion.div
                    layout="position"
                    layoutId={`${cardLayoutId}-val`}
                    className="num"
                    style={{ fontSize: 32, fontWeight: 700, marginTop: 6, color: "var(--ink)" }}
                  >
                    {headlineValue}
                  </motion.div>
                )}
              </div>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <motion.div
              className="bui-scroll-flex"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, delay: 0.04 }}
              style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}
            >
              <BaseScrollArea className="bui-scroll-flex" contentClassName="mp-appstore-sheet__body">
                {children}
              </BaseScrollArea>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

/* ============================================================
   5. Dynamic & Stacked Notifications List (vue-notifications-list)
   ============================================================ */

export function AnimatedNotificationsList({
  notifications,
}: {
  notifications: NotificationItem[];
}) {
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [stacked, setStacked] = useState(false);

  const visible = notifications.filter((n) => !dismissedIds.includes(n.id));

  const tone: Record<NotificationItem["kind"], [string, string]> = {
    warn: ["", "alert"],
    pos: ["bare-icon--blue", "checkCircle"],
    info: ["bare-icon--blue", "bell"],
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="between" style={{ gap: 8, flexWrap: "wrap" }}>
        <span className="muted" style={{ fontSize: 12.5, fontWeight: 600 }}>
          {visible.length} active {visible.length === 1 ? "notification" : "notifications"}
        </span>
        <div style={{ display: "flex", gap: 8 }}>
          {visible.length > 1 && (
            <button
              type="button"
              className="btn btn--subtle btn--sm"
              onClick={() => setStacked((s) => !s)}
            >
              <Icon name="layers" /> {stacked ? "Expand list" : "Stack cards"}
            </button>
          )}
          {dismissedIds.length > 0 ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setDismissedIds([])}
            >
              <Icon name="refresh" /> Restore ({dismissedIds.length})
            </button>
          ) : (
            visible.length > 0 && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setDismissedIds(notifications.map((n) => n.id))}
              >
                Clear all
              </button>
            )
          )}
        </div>
      </div>

      {stacked && visible.length > 1 ? (
        <div
          className="mp-notif-stack-wrap"
          style={{ height: 96 + Math.min(3, visible.length - 1) * 14 }}
          onClick={() => setStacked(false)}
          title="Click to expand notifications"
        >
          {visible.slice(0, 4).map((n, idx) => {
            const [colorCls, ic] = tone[n.kind];
            return (
              <motion.div
                key={n.id}
                layoutId={`notif-item-${n.id}`}
                className="mp-notif-card"
                initial={false}
                animate={{
                  y: idx * 12,
                  scale: 1 - idx * 0.035,
                  opacity: 1 - idx * 0.16,
                }}
                transition={{ type: "spring", stiffness: 410, damping: 32 }}
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  zIndex: 20 - idx,
                  transformOrigin: "top center",
                }}
              >
                <span className={`bare-icon ${colorCls}`} style={{ fontSize: 20 }}>
                  <Icon name={ic} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="between">
                    <span className="cell-strong" style={{ fontSize: 14 }}>
                      {n.title}
                    </span>
                    <span className="muted num" style={{ fontSize: 12 }}>
                      {n.time}
                    </span>
                  </div>
                  <div
                    className="muted"
                    style={{
                      fontSize: 13,
                      marginTop: 2,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {n.body}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <AnimatePresence mode="popLayout" initial={false}>
            {visible.map((n) => {
              const [colorCls, ic] = tone[n.kind];
              return (
                <motion.div
                  key={n.id}
                  layout
                  layoutId={`notif-item-${n.id}`}
                  className="mp-notif-card"
                  initial={{ opacity: 0, y: -12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.92, x: 24 }}
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                >
                  <span className={`bare-icon ${colorCls}`} style={{ fontSize: 20, marginTop: 2 }}>
                    <Icon name={ic} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="between">
                      <span className="cell-strong" style={{ fontSize: 14 }}>
                        {n.title}
                      </span>
                      <span className="muted num" style={{ fontSize: 12 }}>
                        {n.time}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                      {n.body}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => setDismissedIds((prev) => [...prev, n.id])}
                    aria-label={`Dismiss ${n.title}`}
                  >
                    <Icon name="close" />
                  </button>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {visible.length === 0 && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="muted"
              style={{ fontSize: 13, padding: "12px 0" }}
            >
              All caught up — no active alerts.
            </motion.div>
          )}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   6. Whole-Card & Whole-Row Pointer Reordering (js-reorder-items)
      - 6-dot solid grip for Cards & Transaction rows
      - 2-dot solid grip for Category cards
      - Appears on hover; moves the entire card / row via Motion Reorder
   ============================================================ */

export function DragDotsGlyph({ dots = 6 }: { dots?: 6 | 2 }) {
  if (dots === 2) {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="currentColor"
        data-dots="2"
        aria-hidden="true"
      >
        <circle cx="8" cy="5.2" r="1.75" />
        <circle cx="8" cy="10.8" r="1.75" />
      </svg>
    );
  }

  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="currentColor"
      data-dots="6"
      aria-hidden="true"
    >
      <circle cx="5.4" cy="3.6" r="1.55" />
      <circle cx="10.6" cy="3.6" r="1.55" />
      <circle cx="5.4" cy="8" r="1.55" />
      <circle cx="10.6" cy="8" r="1.55" />
      <circle cx="5.4" cy="12.4" r="1.55" />
      <circle cx="10.6" cy="12.4" r="1.55" />
    </svg>
  );
}

const ReorderHandleContext = createContext<DragControls | null>(null);

export function usePersistedCardOrder<T extends { id: string }>(
  storageKey: string,
  items: T[]
) {
  const [orderIds, setOrderIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const orderedItems = useMemo(() => {
    if (!orderIds.length) return items;
    const pos = new Map(orderIds.map((id, idx) => [id, idx]));
    return [...items].sort((a, b) => {
      const ia = pos.has(a.id) ? pos.get(a.id)! : Number.MAX_SAFE_INTEGER;
      const ib = pos.has(b.id) ? pos.get(b.id)! : Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
  }, [items, orderIds]);

  const orderedIds = useMemo(() => orderedItems.map((i) => i.id), [orderedItems]);

  const setReorderedIds = useCallback(
    (nextVisibleIds: string[]) => {
      setOrderIds((prev) => {
        const base = prev.length ? [...prev] : items.map((i) => i.id);
        const known = new Set(base);
        for (const item of items) {
          if (!known.has(item.id)) {
            base.push(item.id);
            known.add(item.id);
          }
        }
        const visibleSet = new Set(nextVisibleIds);
        let cursor = 0;
        const merged = base.map((id) =>
          visibleSet.has(id) ? nextVisibleIds[cursor++] : id
        );
        try {
          localStorage.setItem(storageKey, JSON.stringify(merged));
        } catch {
          // ignore storage quota errors
        }
        return merged;
      });
    },
    [items, storageKey]
  );

  const shuffleOrder = useCallback(() => {
    const current = orderedItems.map((item) => item.id);
    if (current.length < 2) return;
    const next = [...current];
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    if (next.every((id, i) => id === current[i])) {
      next.push(next.shift()!);
    }
    setReorderedIds(next);
  }, [orderedItems, setReorderedIds]);

  const resetOrder = useCallback(() => {
    setOrderIds([]);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }, [storageKey]);

  return {
    orderedItems,
    orderedIds,
    setReorderedIds,
    shuffleOrder,
    resetOrder,
    hasCustomOrder: orderIds.length > 0,
  };
}

export function ReorderGridGroup({
  values,
  onReorder,
  className,
  style,
  children,
}: {
  values: string[];
  onReorder: (nextIds: string[]) => void;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <Reorder.Group
      as="div"
      axis={"xy" as unknown as "y"}
      values={values}
      onReorder={onReorder}
      className={["mp-reorder-group", className].filter(Boolean).join(" ")}
      style={style}
    >
      {children}
    </Reorder.Group>
  );
}

export function ReorderListGroup({
  values,
  onReorder,
  className,
  style,
  children,
}: {
  values: string[];
  onReorder: (nextIds: string[]) => void;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  return (
    <Reorder.Group
      as="div"
      axis="y"
      values={values}
      onReorder={onReorder}
      className={["mp-reorder-group", className].filter(Boolean).join(" ")}
      style={style}
    >
      {children}
    </Reorder.Group>
  );
}

export function ReorderableSurface({
  id,
  variant = "card",
  className,
  style,
  children,
}: {
  id: string;
  variant?: "card" | "row";
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}) {
  const dragControls = useDragControls();
  const [dragging, setDragging] = useState(false);

  return (
    <ReorderHandleContext.Provider value={dragControls}>
      <Reorder.Item
        as="div"
        value={id}
        dragListener={false}
        dragControls={dragControls}
        layout="position"
        transition={{ type: "spring", stiffness: 430, damping: 35 }}
        whileDrag={{
          scale: variant === "card" ? 1.014 : 1.004,
          zIndex: 45,
        }}
        onDragStart={() => setDragging(true)}
        onDragEnd={() => setDragging(false)}
        data-dragging={dragging ? "true" : undefined}
        className={[
          "mp-reorder-item",
          variant === "card" ? "mp-reorder-item--card" : "mp-reorder-item--row",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        style={style}
      >
        {children}
      </Reorder.Item>
    </ReorderHandleContext.Provider>
  );
}

export function CardDragHandle({
  dots = 6,
  tooltip = "Drag to reorder",
}: {
  dots?: 6 | 2;
  tooltip?: string;
}) {
  const dragControls = useContext(ReorderHandleContext);

  const btn = (
    <button
      type="button"
      className="mp-drag-handle"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        dragControls?.start(e);
      }}
      aria-label={tooltip}
    >
      <DragDotsGlyph dots={dots} />
    </button>
  );

  return <MotionTooltip content={tooltip}>{btn}</MotionTooltip>;
}
