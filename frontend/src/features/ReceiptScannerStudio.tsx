import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../api/client";
import {
  BaseInput,
  BaseSelect,
  CurrencyInput,
  SegmentedTabs,
} from "../components/BaseControls";
import { MerchantLogo } from "../components/BrandLogos";
import { Icon } from "../components/Icons";
import { Modal } from "../components/Shell";
import type {
  Account,
  Category,
  ReceiptBox,
  ReceiptExtractResponse,
  ReceiptHealthResponse,
  ReceiptLocale,
  SavedReceiptScan,
} from "../types";
import { fmtMoney } from "../utils/format";

export type ScanStage = "idle" | "scanning" | "revealing" | "collected";
export type ReceiptFieldKey = "company" | "date" | "address" | "total";

const RECENT_SCANS_KEY = "ft_receipt_scans_v1";
const MAX_RECENT_SCANS = 15;

export const ENTITY_OVERLAY_META: Record<
  "COMPANY" | "DATE" | "ADDRESS" | "TOTAL" | "OTHER",
  { label: string; color: string; field?: ReceiptFieldKey }
> = {
  COMPANY: { label: "Company", color: "#0352ff", field: "company" },
  DATE: { label: "Date", color: "#ea580c", field: "date" },
  ADDRESS: { label: "Address", color: "#16a34a", field: "address" },
  TOTAL: { label: "Total", color: "#dc2626", field: "total" },
  OTHER: { label: "Other", color: "#64748b" },
};

const FIELD_TO_ENTITY: Record<ReceiptFieldKey, "COMPANY" | "DATE" | "ADDRESS" | "TOTAL"> = {
  company: "COMPANY",
  date: "DATE",
  address: "ADDRESS",
  total: "TOTAL",
};

export function getConfidenceTier(conf: number | null | undefined, hasValue: boolean): {
  tier: "high" | "med" | "low";
  label: string;
} {
  if (!hasValue || conf == null || Number.isNaN(conf)) {
    return { tier: "low", label: hasValue ? "Low conf" : "Missing" };
  }
  const pct = Math.round(conf * 100);
  if (conf >= 0.8) return { tier: "high", label: `${pct}%` };
  if (conf >= 0.4) return { tier: "med", label: `${pct}%` };
  return { tier: "low", label: `${pct}%` };
}

/**
 * Normalizes EU/Polish and US receipt totals into a decimal string (e.g. "42,50 PLN" -> "42.50",
 * "1 240,99" -> "1240.99", "$1,240.50" -> "1240.50").
 */
export function parseReceiptAmount(raw: string | null | undefined): string {
  if (!raw) return "";
  const cleaned = raw
    .replace(/[^\d,.\s-]/g, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned) return "";

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let normalized = cleaned;
  if (lastComma !== -1 && lastDot !== -1) {
    normalized =
      lastComma > lastDot
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "");
  } else if (lastComma !== -1) {
    const decimals = cleaned.length - lastComma - 1;
    normalized =
      decimals <= 2 ? cleaned.replace(",", ".") : cleaned.replace(/,/g, "");
  }
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num <= 0) return "";
  return num.toFixed(2);
}

/**
 * Normalizes common EU & SROIE receipt date formats (`15/03/2024`, `15.03.2024`, `2024-03-15`,
 * `15-03-24`) into ISO `YYYY-MM-DD`, falling back to today's date.
 */
export function parseReceiptDateToIso(raw: string | null | undefined): string {
  const todayIso = new Date().toISOString().slice(0, 10);
  if (!raw) return todayIso;
  const s = raw.trim();

  const isoMatch = s.match(/(\d{4})[./-](\d{1,2})[./-](\d{1,2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  const dmyMatch = s.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
  if (dmyMatch) {
    let [, d, m, y] = dmyMatch;
    if (y.length === 2) y = Number(y) > 50 ? `19${y}` : `20${y}`;
    const mNum = Number(m);
    const dNum = Number(d);
    if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
      return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }
    if (dNum >= 1 && dNum <= 12 && mNum >= 1 && mNum <= 31) {
      return `${y}-${d.padStart(2, "0")}-${m.padStart(2, "0")}`;
    }
  }

  return todayIso;
}

function csvEscape(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function buildReceiptCsv(data: {
  company: string;
  date: string;
  address: string;
  total: string;
  locale: string;
  confidences: { company?: number | null; date?: number | null; address?: number | null; total?: number | null };
}): string {
  const header = "company,date,address,total,locale,conf_company,conf_date,conf_address,conf_total";
  const row = [
    csvEscape(data.company),
    csvEscape(data.date),
    csvEscape(data.address),
    csvEscape(data.total),
    csvEscape(data.locale),
    data.confidences.company != null ? data.confidences.company.toFixed(4) : "",
    data.confidences.date != null ? data.confidences.date.toFixed(4) : "",
    data.confidences.address != null ? data.confidences.address.toFixed(4) : "",
    data.confidences.total != null ? data.confidences.total.toFixed(4) : "",
  ].join(",");
  return `${header}\n${row}\n`;
}

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function loadRecentScans(): SavedReceiptScan[] {
  try {
    const raw = localStorage.getItem(RECENT_SCANS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_SCANS) : [];
  } catch {
    return [];
  }
}

export function saveRecentScans(scans: SavedReceiptScan[]): void {
  try {
    localStorage.setItem(RECENT_SCANS_KEY, JSON.stringify(scans.slice(0, MAX_RECENT_SCANS)));
  } catch {
    /* ignore storage quota failures gracefully */
  }
}

async function compressThumbnail(objectUrl: string): Promise<string | null> {
  if (typeof document === "undefined") return null;
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 250);
    const finish = (val: string | null) => {
      window.clearTimeout(timer);
      resolve(val);
    };
    img.onload = () => {
      try {
        const maxSide = 240;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round((img.width || maxSide) * scale));
        const h = Math.max(1, Math.round((img.height || maxSide) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        finish(canvas.toDataURL("image/jpeg", 0.72));
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = objectUrl;
  });
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ReceiptScannerModal({
  accounts,
  categories,
  currency = "USD",
  onClose,
  onSaved,
}: {
  accounts: Account[];
  categories: Category[];
  currency?: string;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  return (
    <Modal title="AI Receipt Scanner" onClose={onClose} width={1040}>
      <ReceiptScannerStudio
        accounts={accounts}
        categories={categories}
        currency={currency}
        onSaved={(msg) => {
          onSaved(msg);
          onClose();
        }}
      />
    </Modal>
  );
}

export function ReceiptScannerStudio({
  accounts,
  categories,
  currency = "USD",
  onSaved,
}: {
  accounts: Account[];
  categories: Category[];
  currency?: string;
  onSaved: (msg: string) => void;
}) {
  const [stage, setStage] = useState<ScanStage>("idle");
  const [health, setHealth] = useState<ReceiptHealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [activeFileName, setActiveFileName] = useState<string>("");
  const [dragActive, setDragActive] = useState(false);

  const [locale, setLocale] = useState<ReceiptLocale>("pl");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [preprocess, setPreprocess] = useState(true);
  const [tightBounds, setTightBounds] = useState(true);
  const [includeBoxes, setIncludeBoxes] = useState(true);
  const [showOtherBoxes, setShowOtherBoxes] = useState(false);

  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReceiptExtractResponse | null>(null);

  // Editable collected fields
  const [company, setCompany] = useState("");
  const [dateStr, setDateStr] = useState("");
  const [address, setAddress] = useState("");
  const [totalStr, setTotalStr] = useState("");

  // Hover/focus bidirectional linking
  const [hoveredEntity, setHoveredEntity] = useState<
    "COMPANY" | "DATE" | "ADDRESS" | "TOTAL" | null
  >(null);
  const [hoveredBoxIdx, setHoveredBoxIdx] = useState<number | null>(null);

  // Ledger save state
  const [accountId, setAccountId] = useState(accounts[0]?.id || "");
  const [categoryId, setCategoryId] = useState(
    categories.find((c) => c.type === "expense")?.id || categories[0]?.id || ""
  );
  const [savingTx, setSavingTx] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const [recentScans, setRecentScans] = useState<SavedReceiptScan[]>(() => loadRecentScans());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const extractLockRef = useRef(false);
  const revealTimerRef = useRef<number | null>(null);

  const refreshHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const h = await api.getReceiptHealth();
      setHealth(h);
    } catch {
      setHealth({
        status: "offline",
        device: null,
        models: {},
        latency_ms: null,
        detail: "Unable to check GPU health",
      });
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    return () => {
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
    };
  }, [refreshHealth]);

  // Revoke object URLs created for uploaded files
  const objectUrlRef = useRef<string | null>(null);
  const replacePreviewObjectUrl = useCallback((nextUrl: string | null, isObjectUrl: boolean) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (isObjectUrl && nextUrl) {
      objectUrlRef.current = nextUrl;
    }
    setPreviewUrl(nextUrl);
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  // Elapsed timer during GPU scan
  useEffect(() => {
    if (stage !== "scanning") {
      setElapsedSec(0);
      return;
    }
    setElapsedSec(0);
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [stage]);

  useEffect(() => {
    if (!accountId && accounts[0]?.id) setAccountId(accounts[0].id);
  }, [accounts, accountId]);

  const selectFile = useCallback(
    (chosen: File | null) => {
      if (!chosen) return;
      setError(null);
      setResult(null);
      setStage("idle");
      setFile(chosen);
      setActiveFileName(chosen.name);
      const url = typeof URL.createObjectURL === "function" ? URL.createObjectURL(chosen) : null;
      replacePreviewObjectUrl(url, true);
    },
    [replacePreviewObjectUrl]
  );

  const handleExtract = async () => {
    if (!file || extractLockRef.current || stage === "scanning") return;
    extractLockRef.current = true;
    setError(null);
    setStage("scanning");

    try {
      const res = await api.extractReceipt(file, {
        locale,
        preprocess,
        tight_bounds: tightBounds,
        include_boxes: includeBoxes,
      });

      const nextEdited = {
        company: res.company || "",
        date: res.date || "",
        address: res.address || "",
        total: res.total || "",
      };

      setResult(res);
      setCompany(nextEdited.company);
      setDateStr(nextEdited.date);
      setAddress(nextEdited.address);
      setTotalStr(nextEdited.total);
      if (res.suggested_category_id) {
        setCategoryId(res.suggested_category_id);
      }

      // Refresh health pill to show warm CUDA status
      setHealth((prev) => ({
        status: "ok",
        device: prev?.device || "cuda",
        models: prev?.models || {},
        latency_ms: prev?.latency_ms ?? null,
      }));

      // Lock-on sweep animation before expanding collected fields
      setStage("revealing");
      revealTimerRef.current = window.setTimeout(() => {
        setStage("collected");
      }, 240);

      // Persist in Recent Scans history (non-blocking thumbnail compression)
      const scanId = `scan-${Date.now()}`;
      const baseEntry: SavedReceiptScan = {
        id: scanId,
        scannedAt: new Date().toISOString(),
        fileName: activeFileName || file.name,
        thumbnailDataUrl: null,
        edited: nextEdited,
        result: res,
      };
      setRecentScans((prev) => {
        const next = [baseEntry, ...prev].slice(0, MAX_RECENT_SCANS);
        saveRecentScans(next);
        return next;
      });
      if (previewUrl) {
        void compressThumbnail(previewUrl).then((thumb) => {
          if (!thumb) return;
          setRecentScans((prev) => {
            const next = prev.map((item) =>
              item.id === scanId ? { ...item, thumbnailDataUrl: thumb } : item
            );
            saveRecentScans(next);
            return next;
          });
        });
      }
    } catch (ex) {
      setStage("idle");
      setError(ex instanceof Error ? ex.message : "Failed to extract receipt information.");
    } finally {
      extractLockRef.current = false;
    }
  };

  const resetForNewScan = () => {
    setFile(null);
    setActiveFileName("");
    setResult(null);
    setError(null);
    setHoveredEntity(null);
    setHoveredBoxIdx(null);
    setStage("idle");
    replacePreviewObjectUrl(null, false);
  };

  const restoreSavedScan = (scan: SavedReceiptScan) => {
    setError(null);
    setFile(null);
    setActiveFileName(scan.fileName);
    replacePreviewObjectUrl(scan.thumbnailDataUrl, false);
    setResult(scan.result);
    setCompany(scan.edited.company);
    setDateStr(scan.edited.date);
    setAddress(scan.edited.address);
    setTotalStr(scan.edited.total);
    if (scan.result.locale === "en" || scan.result.locale === "pl") {
      setLocale(scan.result.locale);
    }
    if (scan.result.suggested_category_id) {
      setCategoryId(scan.result.suggested_category_id);
    }
    setStage("collected");
  };

  const deleteSavedScan = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setRecentScans((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveRecentScans(next);
      return next;
    });
  };

  const clearHistory = () => {
    setRecentScans([]);
    saveRecentScans([]);
  };

  const exportPayload = useMemo(
    () => ({
      company: company || null,
      date: dateStr || null,
      address: address || null,
      total: totalStr || null,
      locale: result?.locale || locale,
      model_type: result?.model_type || "tiny_context_bigru",
      confidences: result?.confidences || {
        company: null,
        date: null,
        address: null,
        total: null,
      },
      image_size: result?.image_size || [],
      boxes: result?.boxes || [],
    }),
    [company, dateStr, address, totalStr, result, locale]
  );

  const handleCopyJson = async () => {
    const jsonText = JSON.stringify(exportPayload, null, 2);
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      triggerDownload(jsonText, "receipt_extract.json", "application/json");
    }
  };

  const handleDownloadJson = () => {
    const base = (company || activeFileName || "receipt").replace(/[^a-zA-Z0-9_-]+/g, "_");
    triggerDownload(
      JSON.stringify(exportPayload, null, 2),
      `${base}_extract.json`,
      "application/json"
    );
  };

  const handleDownloadCsv = () => {
    const base = (company || activeFileName || "receipt").replace(/[^a-zA-Z0-9_-]+/g, "_");
    const csv = buildReceiptCsv({
      company,
      date: dateStr,
      address,
      total: totalStr,
      locale: String(result?.locale || locale),
      confidences: result?.confidences || {},
    });
    triggerDownload(csv, `${base}_extract.csv`, "text/csv;charset=utf-8");
  };

  const handleSaveTransaction = async () => {
    const parsedAmtStr = parseReceiptAmount(totalStr);
    const numAmt = Number.parseFloat(parsedAmtStr);
    if (!parsedAmtStr || !Number.isFinite(numAmt) || numAmt <= 0) {
      setError("Enter a valid receipt total before saving as a transaction.");
      return;
    }
    if (!accountId) {
      setError("Create or select an account before saving.");
      return;
    }

    setSavingTx(true);
    setError(null);
    try {
      const isoDate = parseReceiptDateToIso(dateStr);
      const description =
        company.trim() || address.trim() || activeFileName || "Scanned Receipt";
      await api.createTransaction({
        account_id: accountId,
        category_id: categoryId || null,
        amount: numAmt,
        transaction_date: isoDate,
        type: "debit",
        description,
      });
      onSaved(
        `Saved ${fmtMoney(numAmt, { currency })} receipt at ${description}`
      );
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Failed to save transaction.");
    } finally {
      setSavingTx(false);
    }
  };

  const scanProgressMessage =
    elapsedSec < 3
      ? "Uploading image to Modal T4 GPU…"
      : elapsedSec < 11
      ? "Waking up T4 GPU & running EasyOCR…"
      : "Classifying receipt tokens with TinyContextBiGRU…";

  const scanProgressPct = Math.min(94, 14 + elapsedSec * 4.5);

  const imgW = result?.image_size?.[0] || 0;
  const imgH = result?.image_size?.[1] || 0;
  const hasBoxes = Boolean(includeBoxes && result?.boxes?.length && imgW > 0 && imgH > 0);
  const visibleBoxes = useMemo(() => {
    if (!hasBoxes || !result?.boxes) return [];
    return result.boxes
      .map((box, idx) => ({ box, idx }))
      .filter(({ box }) => showOtherBoxes || box.pred_label !== "OTHER");
  }, [hasBoxes, result?.boxes, showOtherBoxes]);

  const activeHoveredBox: ReceiptBox | null =
    hoveredBoxIdx !== null && result?.boxes?.[hoveredBoxIdx]
      ? result.boxes[hoveredBoxIdx]
      : null;

  const activeHighlightEntity =
    hoveredEntity ||
    (activeHoveredBox && activeHoveredBox.pred_label !== "OTHER"
      ? (activeHoveredBox.pred_label as "COMPANY" | "DATE" | "ADDRESS" | "TOTAL")
      : null);

  const showResults = stage === "revealing" || stage === "collected";
  const expenseCategories = categories.filter((c) => c.type === "expense" || c.type === "transfer");
  const selectableCategories = expenseCategories.length > 0 ? expenseCategories : categories;

  const fieldsConfig: {
    key: ReceiptFieldKey;
    entity: "COMPANY" | "DATE" | "ADDRESS" | "TOTAL";
    label: string;
    value: string;
    onChange: (v: string) => void;
    confidence: number | null | undefined;
    placeholder: string;
    icon: string;
  }[] = [
    {
      key: "company",
      entity: "COMPANY",
      label: "Company / Merchant",
      value: company,
      onChange: setCompany,
      confidence: result?.confidences?.company,
      placeholder: "e.g. Biedronka, Starbucks, FreshMart",
      icon: "building",
    },
    {
      key: "date",
      entity: "DATE",
      label: "Receipt Date",
      value: dateStr,
      onChange: setDateStr,
      confidence: result?.confidences?.date,
      placeholder: "e.g. 15/03/2024 or 2026-05-28",
      icon: "calendar",
    },
    {
      key: "address",
      entity: "ADDRESS",
      label: "Store Address",
      value: address,
      onChange: setAddress,
      confidence: result?.confidences?.address,
      placeholder: "Street, postal code, city",
      icon: "home",
    },
    {
      key: "total",
      entity: "TOTAL",
      label: "Total Amount",
      value: totalStr,
      onChange: setTotalStr,
      confidence: result?.confidences?.total,
      placeholder: "0.00",
      icon: "cash",
    },
  ];

  return (
    <div className="receipt-studio">
      {/* Top Status & Locale Toolbar */}
      <div className="receipt-topbar">
        <div className="receipt-health-row">
          <span
            className={
              "receipt-health-pill " +
              (healthLoading
                ? "receipt-health-pill--warming"
                : health?.status === "ok"
                ? "receipt-health-pill--ok"
                : health?.status === "warming"
                ? "receipt-health-pill--warming"
                : "receipt-health-pill--offline")
            }
            data-testid="receipt-health-pill"
          >
            <span className="receipt-health-dot" />
            <Icon name="cpu" />
            <span>
              {healthLoading
                ? "Checking Modal T4 GPU…"
                : health?.status === "ok"
                ? `GPU Ready · ${(health.device || "cuda").toUpperCase()}${
                    health.latency_ms ? ` (${health.latency_ms}ms)` : ""
                  }`
                : health?.status === "warming"
                ? "Cold · Wakes in ~15–25s"
                : "API Offline"}
            </span>
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => void refreshHealth()}
            aria-label="Refresh GPU health status"
            title="Refresh GPU status"
          >
            <Icon name="refresh" />
          </button>
        </div>

        <div className="receipt-locale-wrap">
          <SegmentedTabs
            value={locale}
            onValueChange={(next) => setLocale(next)}
            items={[
              { value: "pl", label: "Polish / EU (pl)" },
              { value: "en", label: "English / SROIE (en)" },
            ]}
            layoutId="receipt-locale-seg"
          />
        </div>
      </div>

      {/* Collapsible Advanced Options */}
      <div className="receipt-advanced-box">
        <button
          type="button"
          className="receipt-advanced-toggle"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((o) => !o)}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Icon name="sliders" /> Advanced Extraction Options
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              {preprocess ? "CLAHE" : "Raw"} · {tightBounds ? "Tight crop" : "Full frame"} ·{" "}
              {includeBoxes ? "Boxes on" : "Boxes off"}
            </span>
            <Icon name="chevronDown" />
          </span>
        </button>

        {advancedOpen && (
          <div className="receipt-advanced-body">
            <label className="receipt-toggle-row">
              <span>
                <b>Enhance Photo (`preprocess`)</b>
                <span className="muted" style={{ display: "block", fontSize: 12 }}>
                  Dominant-channel + CLAHE contrast for dim or tinted phone photos
                </span>
              </span>
              <input
                type="checkbox"
                checked={preprocess}
                onChange={(e) => setPreprocess(e.target.checked)}
              />
            </label>

            <label className="receipt-toggle-row">
              <span>
                <b>Tight Bounds (`tight_bounds`)</b>
                <span className="muted" style={{ display: "block", fontSize: 12 }}>
                  Normalize box coordinates to the receipt frame when edges show table/hands
                </span>
              </span>
              <input
                type="checkbox"
                checked={tightBounds}
                onChange={(e) => setTightBounds(e.target.checked)}
              />
            </label>

            <label className="receipt-toggle-row">
              <span>
                <b>Show OCR Bounding Boxes (`include_boxes`)</b>
                <span className="muted" style={{ display: "block", fontSize: 12 }}>
                  Return coordinates & class probabilities for interactive image overlays
                </span>
              </span>
              <input
                type="checkbox"
                checked={includeBoxes}
                onChange={(e) => setIncludeBoxes(e.target.checked)}
              />
            </label>
          </div>
        )}
      </div>

      {error && <div className="error-banner">{error}</div>}

      {/* Hidden File & Camera Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: "none" }}
        data-testid="receipt-file-input"
        onChange={(e) => {
          selectFile(e.target.files?.[0] || null);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: "none" }}
        data-testid="receipt-camera-input"
        onChange={(e) => {
          selectFile(e.target.files?.[0] || null);
          e.target.value = "";
        }}
      />

      {/* Main Stage: Dropzone OR Scanning / Side-by-Side Collected Results */}
      {!previewUrl && !showResults ? (
        <div
          className={"receipt-dropzone" + (dragActive ? " dragover" : "")}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0] || null;
            selectFile(dropped);
          }}
        >
          <span className="receipt-dropzone__icon">
            <Icon name="scan" />
          </span>
          <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ink)" }}>
            Drop a receipt image here or snap a photo
          </div>
          <div className="muted" style={{ fontSize: 13, maxWidth: 440 }}>
            Supports `.jpg`, `.jpeg`, `.png`, and `.webp` · Powered by EasyOCR + `TinyContextBiGRU`
            on Modal T4 GPU
          </div>
          <div className="receipt-dropzone__actions">
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => fileInputRef.current?.click()}
            >
              <Icon name="upload" /> Choose Image
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => cameraInputRef.current?.click()}
            >
              <Icon name="camera" /> Take Photo
            </button>
          </div>
        </div>
      ) : (
        <div className={showResults ? "receipt-split" : "receipt-single-stage"}>
          {/* Left / Main Receipt Image Stage with Laser Scan & Proportional SVG Overlays */}
          <motion.div layout className="receipt-stage-card">
            <div className="between" style={{ marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div className="cell-strong" style={{ fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {activeFileName || "Receipt Preview"}
                </div>
                {imgW > 0 && imgH > 0 && (
                  <div className="muted num" style={{ fontSize: 11.5 }}>
                    {imgW}×{imgH}px · {visibleBoxes.length} boxes
                  </div>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {hasBoxes && (
                  <button
                    type="button"
                    className="btn btn--subtle btn--sm"
                    onClick={() => setShowOtherBoxes((v) => !v)}
                  >
                    {showOtherBoxes ? "Hide OTHER" : "Show OTHER"}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={stage === "scanning"}
                  onClick={resetForNewScan}
                >
                  <Icon name="close" /> Clear
                </button>
              </div>
            </div>

            <div className="receipt-viewport">
              <div
                className="receipt-image-frame"
                style={imgW > 0 && imgH > 0 ? { aspectRatio: `${imgW} / ${imgH}` } : undefined}
              >
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={activeFileName || "Receipt preview"}
                    className="receipt-preview-img"
                  />
                ) : (
                  <div className="receipt-no-thumb">
                    <Icon name="transactions" />
                    <span>Stored scan (thumbnail omitted)</span>
                  </div>
                )}

                {/* Active Laser Scanning Animation Overlay */}
                <AnimatePresence>
                  {(stage === "scanning" || stage === "revealing") && (
                    <motion.div
                      key="laser-overlay"
                      className={
                        "receipt-scan-overlay" +
                        (stage === "revealing" ? " receipt-scan-overlay--lockon" : "")
                      }
                      data-testid="receipt-scan-overlay"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.22 }}
                    >
                      <span className="receipt-corner receipt-corner--tl" />
                      <span className="receipt-corner receipt-corner--tr" />
                      <span className="receipt-corner receipt-corner--bl" />
                      <span className="receipt-corner receipt-corner--br" />

                      <motion.div
                        className="receipt-scan-grid"
                        initial={{ opacity: 0.15 }}
                        animate={{ opacity: [0.15, 0.35, 0.15] }}
                        transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}
                      />

                      <motion.div
                        className="receipt-scan-beam"
                        initial={{ top: "4%" }}
                        animate={
                          stage === "revealing"
                            ? { top: "94%", opacity: 0 }
                            : { top: ["4%", "92%", "4%"] }
                        }
                        transition={
                          stage === "revealing"
                            ? { duration: 0.22, ease: "easeOut" }
                            : { duration: 2.0, repeat: Infinity, ease: "easeInOut" }
                        }
                      />

                      <div className="receipt-scan-hud num">
                        <span>{stage === "revealing" ? "LOCKED ON" : "EASYOCR + BIGRU"}</span>
                        <span>{formatElapsed(elapsedSec)}</span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Proportional SVG Bounding-Box Overlay */}
                {showResults && hasBoxes && (
                  <svg
                    className="receipt-svg-overlay"
                    viewBox={`0 0 ${imgW} ${imgH}`}
                    preserveAspectRatio="none"
                    aria-label="OCR bounding boxes overlay"
                    data-testid="receipt-svg-overlay"
                  >
                    {visibleBoxes.map(({ box, idx }) => {
                      const [x1, y1, x2, y2] = box.bbox;
                      const w = Math.max(1, x2 - x1);
                      const h = Math.max(1, y2 - y1);
                      const entityMeta =
                        ENTITY_OVERLAY_META[
                          box.pred_label as keyof typeof ENTITY_OVERLAY_META
                        ] || ENTITY_OVERLAY_META.OTHER;
                      const isDirectHover = hoveredBoxIdx === idx;
                      const isEntityMatch =
                        activeHighlightEntity !== null &&
                        box.pred_label === activeHighlightEntity;
                      const dimmed =
                        activeHighlightEntity !== null &&
                        !isEntityMatch &&
                        !isDirectHover;

                      return (
                        <motion.rect
                          key={`${idx}-${box.text}`}
                          x={x1}
                          y={y1}
                          width={w}
                          height={h}
                          rx={Math.max(2, Math.round(imgW * 0.004))}
                          fill={entityMeta.color}
                          fillOpacity={isDirectHover || isEntityMatch ? 0.22 : 0.08}
                          stroke={entityMeta.color}
                          strokeWidth={
                            isDirectHover || isEntityMatch
                              ? Math.max(2.5, imgW * 0.0045)
                              : Math.max(1.5, imgW * 0.0024)
                          }
                          opacity={dimmed ? 0.22 : 1}
                          data-label={box.pred_label}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: dimmed ? 0.22 : 1 }}
                          transition={{ duration: 0.2, delay: Math.min(idx * 0.015, 0.24) }}
                          style={{ cursor: "pointer" }}
                          onMouseEnter={() => {
                            setHoveredBoxIdx(idx);
                            if (entityMeta.field) {
                              setHoveredEntity(
                                box.pred_label as "COMPANY" | "DATE" | "ADDRESS" | "TOTAL"
                              );
                            }
                          }}
                          onMouseLeave={() => {
                            setHoveredBoxIdx(null);
                            setHoveredEntity(null);
                          }}
                          onClick={() => {
                            setHoveredBoxIdx(idx);
                            if (entityMeta.field) {
                              setHoveredEntity(
                                box.pred_label as "COMPANY" | "DATE" | "ADDRESS" | "TOTAL"
                              );
                            }
                          }}
                        >
                          <title>{`${box.pred_label} (${Math.round(box.pred_prob * 100)}%): ${box.text}`}</title>
                        </motion.rect>
                      );
                    })}
                  </svg>
                )}
              </div>

              {/* Hover Box Token Pill */}
              {activeHoveredBox && (
                <div className="receipt-box-pill" data-testid="receipt-box-pill">
                  <span
                    className="swatch"
                    style={{
                      background:
                        ENTITY_OVERLAY_META[
                          activeHoveredBox.pred_label as keyof typeof ENTITY_OVERLAY_META
                        ]?.color || "#64748b",
                    }}
                  />
                  <b>{activeHoveredBox.pred_label}</b>
                  <span>{activeHoveredBox.text}</span>
                  <span className="num muted">
                    {Math.round(activeHoveredBox.pred_prob * 100)}%
                  </span>
                </div>
              )}

              {/* Entity Color Legend */}
              {showResults && hasBoxes && (
                <div className="receipt-legend">
                  {(["COMPANY", "DATE", "ADDRESS", "TOTAL"] as const).map((k) => (
                    <span key={k} className="receipt-legend__item">
                      <span
                        className="swatch"
                        style={{ background: ENTITY_OVERLAY_META[k].color }}
                      />
                      {ENTITY_OVERLAY_META[k].label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Cold-Start Progress Banner OR Pre-Scan Action Bar */}
            {stage === "scanning" ? (
              <div className="receipt-progress-card" role="status" aria-live="polite">
                <div className="between" style={{ marginBottom: 6 }}>
                  <b style={{ fontSize: 13.5, color: "var(--ink)" }}>{scanProgressMessage}</b>
                  <span className="num" style={{ fontSize: 12.5, fontWeight: 700, color: "var(--blue-600)" }}>
                    {formatElapsed(elapsedSec)}
                  </span>
                </div>
                <div className="bar">
                  <motion.i
                    initial={{ width: "8%" }}
                    animate={{ width: `${scanProgressPct}%` }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                    style={{ background: "var(--blue-600)" }}
                  />
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  First scan after 2m idle wakes the Modal T4 GPU (~15–25s); warm scans complete in
                  ~1s.
                </div>
              </div>
            ) : (
              !showResults && (
                <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn--primary"
                    style={{ flex: 1 }}
                    disabled={!file}
                    onClick={handleExtract}
                  >
                    <Icon name="scan" /> Extract Receipt
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Replace Image
                  </button>
                </div>
              )
            )}
          </motion.div>

          {/* Right Panel: Staggered Collected Information + Ledger Save + Exports */}
          {showResults && result && (
            <motion.div
              className="receipt-results-col"
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              data-testid="receipt-collected-panel"
            >
              <div className="between" style={{ marginBottom: 12, gap: 8, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <MerchantLogo description={company} merchantName={company} size={32} />
                  <div>
                    <div className="card-title">Collected Information</div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      Edit fields below or hover to locate on receipt · {String(result.locale).toUpperCase()}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--subtle btn--sm"
                  onClick={resetForNewScan}
                >
                  <Icon name="plus" /> Scan Another
                </button>
              </div>

              <div className="receipt-fields-list">
                {fieldsConfig.map((f, idx) => {
                  const confInfo = getConfidenceTier(f.confidence, Boolean(f.value.trim()));
                  const isHighlighted = activeHighlightEntity === f.entity;
                  const entityColor = ENTITY_OVERLAY_META[f.entity].color;

                  return (
                    <motion.div
                      key={f.key}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: 0.05 + idx * 0.055 }}
                      className={
                        "receipt-field-card" +
                        (isHighlighted ? " receipt-field-card--highlighted" : "")
                      }
                      style={isHighlighted ? { borderColor: entityColor } : undefined}
                      onMouseEnter={() => setHoveredEntity(f.entity)}
                      onMouseLeave={() => setHoveredEntity(null)}
                      onFocus={() => setHoveredEntity(f.entity)}
                      onBlur={() => setHoveredEntity(null)}
                    >
                      <div className="between" style={{ marginBottom: 6, gap: 8 }}>
                        <label
                          htmlFor={`receipt-field-${f.key}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 7,
                            fontSize: 12.5,
                            fontWeight: 700,
                            color: "var(--ink)",
                          }}
                        >
                          <span
                            className="swatch"
                            style={{ background: entityColor, width: 9, height: 9, borderRadius: "50%" }}
                          />
                          {f.label}
                        </label>
                        <span
                          className={`receipt-conf-badge receipt-conf-badge--${confInfo.tier} num`}
                          data-testid={`conf-badge-${f.key}`}
                        >
                          {confInfo.label}
                        </span>
                      </div>

                      {f.key === "total" ? (
                        <CurrencyInput
                          id={`receipt-field-${f.key}`}
                          value={f.value}
                          onValueChange={f.onChange}
                          currency={currency}
                          placeholder={f.placeholder}
                        />
                      ) : (
                        <BaseInput
                          id={`receipt-field-${f.key}`}
                          value={f.value}
                          onChange={(e) => f.onChange(e.target.value)}
                          placeholder={f.placeholder}
                        />
                      )}
                    </motion.div>
                  );
                })}
              </div>

              {/* 1-Click Save as Transaction */}
              <div className="receipt-ledger-save">
                <div className="cell-strong" style={{ fontSize: 13.5, marginBottom: 10 }}>
                  Save to FinanceTrace Ledger
                </div>
                <div className="grid2" style={{ marginBottom: 12 }}>
                  <div className="field">
                    <label>Account</label>
                    <BaseSelect
                      ariaLabel="Receipt target account"
                      value={accountId}
                      onValueChange={setAccountId}
                      options={accounts.map((a) => ({
                        value: a.id,
                        label: a.name,
                        sublabel: a.account_type,
                      }))}
                    />
                  </div>
                  <div className="field">
                    <label>
                      Category{result.suggested_category_name ? ` (AI: ${result.suggested_category_name})` : ""}
                    </label>
                    <BaseSelect
                      ariaLabel="Receipt category"
                      value={categoryId}
                      onValueChange={setCategoryId}
                      options={selectableCategories.map((c) => ({
                        value: c.id,
                        label: c.name,
                        sublabel: c.type,
                      }))}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn--primary"
                  style={{ width: "100%" }}
                  disabled={savingTx || accounts.length === 0}
                  onClick={handleSaveTransaction}
                >
                  <Icon name="check" />{" "}
                  {savingTx ? "Saving Transaction…" : "Save as Transaction"}
                </button>
              </div>

              {/* Export Actions */}
              <div className="receipt-export-bar">
                <button type="button" className="btn btn--ghost btn--sm" onClick={handleCopyJson}>
                  <Icon name={copiedJson ? "check" : "copy"} />{" "}
                  {copiedJson ? "Copied JSON" : "Copy JSON"}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={handleDownloadJson}
                >
                  <Icon name="download" /> Download JSON
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={handleDownloadCsv}
                >
                  <Icon name="csv" /> Download CSV
                </button>
              </div>
            </motion.div>
          )}
        </div>
      )}

      {/* Recent Scans LocalStorage History */}
      {recentScans.length > 0 && (
        <div className="receipt-history-wrap" data-testid="receipt-history">
          <div className="between" style={{ marginBottom: 10 }}>
            <span className="cell-strong" style={{ fontSize: 13 }}>
              Recent Scans ({recentScans.length})
            </span>
            <button type="button" className="btn btn--subtle btn--sm" onClick={clearHistory}>
              Clear History
            </button>
          </div>
          <div className="receipt-history-strip">
            {recentScans.map((scan) => (
              <div key={scan.id} className="receipt-history-chip">
                <button
                  type="button"
                  className="receipt-history-chip__btn"
                  onClick={() => restoreSavedScan(scan)}
                >
                  {scan.thumbnailDataUrl ? (
                    <img
                      src={scan.thumbnailDataUrl}
                      alt={scan.edited.company || scan.fileName}
                      loading="lazy"
                    />
                  ) : (
                    <span className="receipt-history-chip__placeholder">
                      <Icon name="transactions" />
                    </span>
                  )}
                  <span style={{ minWidth: 0, textAlign: "left" }}>
                    <span
                      style={{
                        display: "block",
                        fontSize: 12.5,
                        fontWeight: 700,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {scan.edited.company || scan.fileName}
                    </span>
                    <span className="muted num" style={{ fontSize: 11.5 }}>
                      {scan.edited.total || "—"} · {String(scan.result.locale).toUpperCase()}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="receipt-history-chip__del"
                  aria-label={`Remove ${scan.edited.company || scan.fileName} from history`}
                  onClick={(e) => deleteSavedScan(scan.id, e)}
                >
                  <Icon name="close" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
