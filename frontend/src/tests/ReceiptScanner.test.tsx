import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { MotionTooltipProvider } from "../components/MotionPatterns";
import {
  buildReceiptCsv,
  getConfidenceTier,
  parseReceiptAmount,
  parseReceiptDateToIso,
  ReceiptScannerStudio,
} from "../features/ReceiptScannerStudio";
import type { Account, Category, ReceiptExtractResponse } from "../types";

const ACCOUNTS: Account[] = [
  {
    id: "acc-1",
    user_id: "u1",
    name: "Everyday Checking",
    account_type: "checking",
    currency: "PLN",
    opening_balance: 5000,
    current_balance: 5000,
    money_in: 0,
    money_out: 0,
    is_active: true,
    recent_transactions: [],
  },
];

const CATEGORIES: Category[] = [
  {
    id: "cat-dining",
    user_id: "u1",
    parent_id: null,
    name: "Dining",
    type: "expense",
    color: "#1e293b",
    icon: "utensils",
    is_system: true,
  },
  {
    id: "cat-groc",
    user_id: "u1",
    parent_id: null,
    name: "Groceries",
    type: "expense",
    color: "#0352ff",
    icon: "shopping",
    is_system: true,
  },
];

const SAMPLE_EXTRACT: ReceiptExtractResponse = {
  company: "Biedronka Market",
  date: "15/03/2024",
  address: "ul. Marszalkowska 18, 00-590 Warszawa",
  total: "42,50",
  confidences: {
    company: 0.992,
    date: 0.72,
    address: 0.35,
    total: 0.9948,
  },
  locale: "pl",
  model_type: "tiny_context_bigru",
  image_size: [700, 900],
  boxes: [
    {
      text: "Biedronka Market",
      bbox: [120, 40, 480, 92],
      ocr_conf: 0.99,
      pred_label: "COMPANY",
      pred_prob: 0.992,
      probs: { COMPANY: 0.992 },
    },
    {
      text: "15/03/2024",
      bbox: [140, 110, 320, 145],
      ocr_conf: 0.94,
      pred_label: "DATE",
      pred_prob: 0.72,
      probs: { DATE: 0.72 },
    },
    {
      text: "ul. Marszalkowska 18",
      bbox: [110, 160, 520, 200],
      ocr_conf: 0.9,
      pred_label: "ADDRESS",
      pred_prob: 0.35,
      probs: { ADDRESS: 0.35 },
    },
    {
      text: "42,50",
      bbox: [520, 590, 640, 622],
      ocr_conf: 0.98,
      pred_label: "TOTAL",
      pred_prob: 0.9948,
      probs: { TOTAL: 0.9948 },
    },
    {
      text: "PARAGON FISKALNY",
      bbox: [200, 220, 440, 250],
      ocr_conf: 0.95,
      pred_label: "OTHER",
      pred_prob: 0.91,
      probs: { OTHER: 0.91 },
    },
  ],
  suggested_category_id: "cat-groc",
  suggested_category_name: "Groceries",
};

describe("Receipt parsing & CSV formatting helpers", () => {
  it("normalizes EU/US totals, dates, confidence tiers, and CSV rows", () => {
    expect(parseReceiptAmount("42,50 PLN")).toBe("42.50");
    expect(parseReceiptAmount("1 240,99")).toBe("1240.99");
    expect(parseReceiptAmount("$1,234.56")).toBe("1234.56");
    expect(parseReceiptAmount("invalid")).toBe("");

    expect(parseReceiptDateToIso("15/03/2024")).toBe("2024-03-15");
    expect(parseReceiptDateToIso("07.12.2026")).toBe("2026-12-07");
    expect(parseReceiptDateToIso("2026-05-28")).toBe("2026-05-28");

    expect(getConfidenceTier(0.95, true)).toEqual({ tier: "high", label: "95%" });
    expect(getConfidenceTier(0.62, true)).toEqual({ tier: "med", label: "62%" });
    expect(getConfidenceTier(0.25, true)).toEqual({ tier: "low", label: "25%" });
    expect(getConfidenceTier(0.99, false)).toEqual({ tier: "low", label: "Missing" });

    const csv = buildReceiptCsv({
      company: "Cafe, Inc.",
      date: "15/03/2024",
      address: "Main St",
      total: "42,50",
      locale: "pl",
      confidences: { company: 0.99, date: 0.85, address: 0.7, total: 0.98 },
    });
    expect(csv).toContain('"Cafe, Inc.",15/03/2024,Main St,"42,50",pl');
  });
});

describe("ReceiptScannerStudio scanning animation, overlays, exports & history", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    if (typeof URL.createObjectURL !== "function") {
      Object.defineProperty(URL, "createObjectURL", {
        writable: true,
        value: vi.fn(() => "blob:mock-receipt-preview"),
      });
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-receipt-preview");
    }
    if (typeof URL.revokeObjectURL !== "function") {
      Object.defineProperty(URL, "revokeObjectURL", {
        writable: true,
        value: vi.fn(),
      });
    } else {
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    }
  });

  it("transitions smoothly from upload -> laser scanning -> editable collected fields & SVG overlays -> Save & History", async () => {
    const healthSpy = vi.spyOn(api, "getReceiptHealth").mockResolvedValue({
      status: "ok",
      device: "cuda",
      models: { pl: { model_type: "tiny_context_bigru" } },
      latency_ms: 142,
    });

    let resolveExtract!: (val: ReceiptExtractResponse) => void;
    const extractSpy = vi.spyOn(api, "extractReceipt").mockImplementation(
      () =>
        new Promise<ReceiptExtractResponse>((resolve) => {
          resolveExtract = resolve;
        })
    );

    const createTxSpy = vi.spyOn(api, "createTransaction").mockResolvedValue({
      id: "tx-receipt-1",
      account_id: "acc-1",
      account_name: "Everyday Checking",
      category_id: "cat-groc",
      category_name: "Groceries",
      category_color: "#0352ff",
      user_id: "u1",
      amount: "42.50",
      signed_amount: "-42.50",
      transaction_date: "2024-03-15",
      type: "debit",
      description: "Biedronka Market",
      reference_no: null,
      is_reconciled: false,
      created_at: "2026-12-07T00:00:00Z",
    });

    const writeClipboard = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeClipboard },
    });

    const onSaved = vi.fn();
    render(
      <MotionTooltipProvider>
        <ReceiptScannerStudio
          accounts={ACCOUNTS}
          categories={CATEGORIES}
          currency="PLN"
          onSaved={onSaved}
        />
      </MotionTooltipProvider>
    );

    // 1. Live GPU health status pill loads
    await waitFor(() => {
      expect(screen.getByTestId("receipt-health-pill")).toHaveTextContent(/GPU Ready · CUDA/i);
    });
    expect(healthSpy).toHaveBeenCalledTimes(1);

    // 2. Toggle advanced options disclosure
    const advBtn = screen.getByRole("button", { name: /Advanced Extraction Options/i });
    expect(advBtn).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(advBtn);
    expect(advBtn).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Enhance Photo/i)).toBeInTheDocument();

    // 3. Select receipt file -> preview shown
    const fileInput = screen.getByTestId("receipt-file-input") as HTMLInputElement;
    const mockFile = new File(["jpeg-data"], "biedronka.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    const previewImg = screen.getByAltText("biedronka.jpg") as HTMLImageElement;
    expect(previewImg.src).toContain("blob:mock-receipt-preview");

    // 4. Start extraction -> active laser scanning overlay & cold-start progress status shown
    const extractBtn = screen.getByRole("button", { name: /Extract Receipt/i });
    fireEvent.click(extractBtn);

    expect(extractSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("receipt-scan-overlay")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Modal T4 GPU/i);
    // Clear button disabled while scan is running (prevents duplicate submits)
    expect(screen.getByRole("button", { name: /Clear/i })).toBeDisabled();

    // 5. Resolve Modal response -> lock-on animation -> Collected Information & SVG overlays
    await act(async () => {
      resolveExtract(SAMPLE_EXTRACT);
    });

    await waitFor(() => {
      expect(screen.getByTestId("receipt-collected-panel")).toBeInTheDocument();
    });

    // Confidence badges reflect green (>=80%), amber (40-79%), red (<40%)
    expect(screen.getByTestId("conf-badge-company")).toHaveClass("receipt-conf-badge--high");
    expect(screen.getByTestId("conf-badge-date")).toHaveClass("receipt-conf-badge--med");
    expect(screen.getByTestId("conf-badge-address")).toHaveClass("receipt-conf-badge--low");
    expect(screen.getByTestId("conf-badge-total")).toHaveClass("receipt-conf-badge--high");

    // Proportional SVG overlay boxes render (4 entity boxes, OTHER hidden by default)
    const svg = screen.getByTestId("receipt-svg-overlay");
    expect(svg).toHaveAttribute("viewBox", "0 0 700 900");
    expect(svg.querySelectorAll("rect").length).toBe(4);

    // Bidirectional hover: hovering TOTAL box highlights Total field card & shows token pill
    const totalRect = svg.querySelector('rect[data-label="TOTAL"]')!;
    fireEvent.mouseEnter(totalRect);
    expect(screen.getByTestId("receipt-box-pill")).toHaveTextContent("42,50");
    const totalCard = screen.getByLabelText("Total Amount").closest(".receipt-field-card");
    expect(totalCard).toHaveClass("receipt-field-card--highlighted");

    // Copy JSON action works
    fireEvent.click(screen.getByRole("button", { name: /Copy JSON/i }));
    await waitFor(() => {
      expect(writeClipboard).toHaveBeenCalledTimes(1);
    });
    expect(writeClipboard.mock.calls[0][0]).toContain("Biedronka Market");

    // Edit company & save as transaction into FinanceTrace ledger
    const companyInput = screen.getByLabelText("Company / Merchant");
    fireEvent.change(companyInput, { target: { value: "Biedronka #120" } });

    fireEvent.click(screen.getByRole("button", { name: /Save as Transaction/i }));
    await waitFor(() => {
      expect(createTxSpy).toHaveBeenCalledWith({
        account_id: "acc-1",
        category_id: "cat-groc",
        amount: 42.5,
        transaction_date: "2024-03-15",
        type: "debit",
        description: "Biedronka #120",
      });
    });
    expect(onSaved).toHaveBeenCalledTimes(1);

    // Recent Scans history persisted in localStorage
    const savedRaw = localStorage.getItem("ft_receipt_scans_v1");
    expect(savedRaw).toContain("Biedronka Market");
  });
});
