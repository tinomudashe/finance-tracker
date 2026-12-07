import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api/client";
import { MotionTooltipProvider } from "../components/MotionPatterns";
import {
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

describe("Receipt parsing & confidence tier helpers", () => {
  it("normalizes EU/US totals, dates, and native confidence tiers", () => {
    expect(parseReceiptAmount("42,50 PLN")).toBe("42.50");
    expect(parseReceiptAmount("1 240,99")).toBe("1240.99");
    expect(parseReceiptAmount("$1,234.56")).toBe("1234.56");
    expect(parseReceiptAmount("invalid")).toBe("");

    expect(parseReceiptDateToIso("15/03/2024")).toBe("2024-03-15");
    expect(parseReceiptDateToIso("07.12.2026")).toBe("2026-12-07");
    expect(parseReceiptDateToIso("2026-05-28")).toBe("2026-05-28");

    expect(getConfidenceTier(0.95, true)).toEqual({
      tier: "high",
      label: "Verified",
      badgeClass: "badge badge--blue",
    });
    expect(getConfidenceTier(0.62, true)).toEqual({
      tier: "med",
      label: "Check",
      badgeClass: "badge badge--outline-blue",
    });
    expect(getConfidenceTier(0.25, true)).toEqual({
      tier: "low",
      label: "Review",
      badgeClass: "badge badge--black",
    });
    expect(getConfidenceTier(0.99, false)).toEqual({
      tier: "low",
      label: "Missing",
      badgeClass: "badge badge--black",
    });
  });
});

describe("ReceiptScannerStudio simplified auto-scan, hollow overlays & ledger save", () => {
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

  it("auto-scans on upload -> renders hollow SVG overlays & zero-tint badges -> saves transaction & history", async () => {
    const healthSpy = vi.spyOn(api, "getReceiptHealth");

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

    // 1. No technical chrome, GPU health pill, or advanced customization options rendered
    expect(healthSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("receipt-health-pill")).not.toBeInTheDocument();
    expect(screen.queryByText(/Advanced Extraction Options/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/EasyOCR|TinyContextBiGRU|Modal/i)).not.toBeInTheDocument();

    // 2. Select receipt file -> auto-scans immediately with optimal defaults
    const fileInput = screen.getByTestId("receipt-file-input") as HTMLInputElement;
    const mockFile = new File(["jpeg-data"], "biedronka.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    const previewImg = screen.getByAltText("biedronka.jpg") as HTMLImageElement;
    expect(previewImg.src).toContain("blob:mock-receipt-preview");

    expect(extractSpy).toHaveBeenCalledTimes(1);
    expect(extractSpy).toHaveBeenCalledWith(mockFile, {
      locale: "pl",
      preprocess: true,
      tight_bounds: true,
      include_boxes: true,
    });
    expect(screen.getByTestId("receipt-scan-overlay")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Reading your receipt/i);
    expect(screen.getByRole("button", { name: /Clear/i })).toBeDisabled();

    // 3. Resolve response -> Collected Details & hollow SVG overlays
    await act(async () => {
      resolveExtract(SAMPLE_EXTRACT);
    });

    await waitFor(() => {
      expect(screen.getByTestId("receipt-collected-panel")).toBeInTheDocument();
    });

    // No export buttons rendered
    expect(screen.queryByRole("button", { name: /Copy JSON/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download JSON/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download CSV/i })).not.toBeInTheDocument();

    // Native FinanceTrace zero-tint badges
    expect(screen.getByTestId("conf-badge-company")).toHaveClass("badge", "badge--blue");
    expect(screen.getByTestId("conf-badge-company")).toHaveTextContent("Verified");
    expect(screen.getByTestId("conf-badge-date")).toHaveClass("badge", "badge--outline-blue");
    expect(screen.getByTestId("conf-badge-date")).toHaveTextContent("Check");
    expect(screen.getByTestId("conf-badge-address")).toHaveClass("badge", "badge--black");
    expect(screen.getByTestId("conf-badge-address")).toHaveTextContent("Review");
    expect(screen.getByTestId("conf-badge-total")).toHaveClass("badge", "badge--blue");
    expect(screen.getByTestId("conf-badge-total")).toHaveTextContent("Verified");

    // Hollow SVG overlay boxes render (4 entity boxes, OTHER hidden)
    const svg = screen.getByTestId("receipt-svg-overlay");
    expect(svg).toHaveAttribute("viewBox", "0 0 700 900");
    const rects = svg.querySelectorAll("rect");
    expect(rects.length).toBe(4);
    rects.forEach((r) => expect(r).toHaveAttribute("fill", "none"));

    // Bidirectional hover: hovering TOTAL box highlights Total field card & shows token pill
    const totalRect = svg.querySelector('rect[data-label="TOTAL"]')!;
    fireEvent.mouseEnter(totalRect);
    expect(screen.getByTestId("receipt-box-pill")).toHaveTextContent("42,50");
    const totalCard = screen.getByLabelText("Total").closest(".receipt-field-card");
    expect(totalCard).toHaveClass("receipt-field-card--highlighted");

    // 4. Edit Merchant & save transaction into FinanceTrace ledger
    const merchantInput = screen.getByLabelText("Merchant");
    fireEvent.change(merchantInput, { target: { value: "Biedronka #120" } });

    fireEvent.click(screen.getByRole("button", { name: /Save Transaction/i }));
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

  it("switches locale cleanly to re-extract and shows Retry Scan on extraction failure", async () => {
    const extractSpy = vi
      .spyOn(api, "extractReceipt")
      .mockRejectedValueOnce(new Error("Temporary receipt scan error"))
      .mockResolvedValueOnce({ ...SAMPLE_EXTRACT, locale: "en" });

    render(
      <MotionTooltipProvider>
        <ReceiptScannerStudio
          accounts={ACCOUNTS}
          categories={CATEGORIES}
          currency="USD"
          onSaved={vi.fn()}
        />
      </MotionTooltipProvider>
    );

    const fileInput = screen.getByTestId("receipt-file-input") as HTMLInputElement;
    const mockFile = new File(["jpeg-data"], "receipt.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });

    await waitFor(() => {
      expect(screen.getByText("Temporary receipt scan error")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Retry Scan/i })).toBeInTheDocument();

    // Switching format to English automatically re-scans the uploaded file
    fireEvent.click(screen.getByRole("tab", { name: "English" }));

    await waitFor(() => {
      expect(extractSpy).toHaveBeenCalledTimes(2);
    });
    expect(extractSpy).toHaveBeenLastCalledWith(mockFile, {
      locale: "en",
      preprocess: true,
      tight_bounds: true,
      include_boxes: true,
    });
    await waitFor(() => {
      expect(screen.getByTestId("receipt-collected-panel")).toBeInTheDocument();
    });
  });
});
