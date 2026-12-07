import { lazy, Suspense, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useInView } from "motion/react";
import { api } from "../api/client";
import { BP_MD, useMediaQuery } from "../hooks/useMediaQuery";
import {
  BaseDatePicker,
  BaseFileDropzone,
  BaseInput,
  BaseScrollArea,
  BaseSelect,
  CurrencyInput,
  RowActionsMenu,
  SegmentedTabs,
} from "../components/BaseControls";
import { BankLogo, MerchantLogo } from "../components/BrandLogos";
import { Icon } from "../components/Icons";
import {
  CardDragHandle,
  ReorderableSurface,
  ReorderListGroup,
  TransactionRowsSkeleton,
  usePersistedCardOrder,
} from "../components/MotionPatterns";
import { Badge, Drawer, Modal } from "../components/Shell";
import { PageHeroCard } from "../components/Wallpapers";
import type {
  Account,
  Category,
  CSVImportPreviewResponse,
  Transaction,
  TxType,
} from "../types";
import { fmtDate, fmtMoney, toNum } from "../utils/format";

const ReceiptScannerModal = lazy(() =>
  import("./ReceiptScannerStudio").then((m) => ({ default: m.ReceiptScannerModal }))
);

const PAGE_SIZE = 12;

export function TransactionsView({
  transactions,
  accounts,
  categories,
  currency,
  wallpaperCss,
  refreshKey = 0,
  scrollContainerRef,
  externalSearch,
  onExternalSearchChange,
  onOpenAdd,
  onChanged,
  onDuplicate,
  onDelete,
  onImported,
}: {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  currency: string;
  wallpaperCss?: string;
  refreshKey?: number;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  externalSearch: string;
  onExternalSearchChange: (q: string) => void;
  onOpenAdd: () => void;
  onChanged: (msg: string) => void;
  onDuplicate: (t: Transaction) => void;
  onDelete: (t: Transaction) => void;
  onImported: (msg: string) => void;
}) {
  const isDesktop = useMediaQuery(BP_MD, true);
  const [type, setType] = useState("all");
  const [acct, setAcct] = useState("all");
  const [cat, setCat] = useState("all");
  const [detail, setDetail] = useState<Transaction | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [confirmDel, setConfirmDel] = useState<Transaction | null>(null);
  const [csvOpen, setCsvOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  // Infinite scroll state (react-infinite-loading)
  const [rows, setRows] = useState<Transaction[]>(() => transactions.slice(0, PAGE_SIZE));
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(transactions.length);
  const [totalIn, setTotalIn] = useState(() =>
    transactions.filter((t) => t.type === "credit").reduce((s, t) => s + toNum(t.amount), 0)
  );
  const [totalOut, setTotalOut] = useState(() =>
    transactions.filter((t) => t.type !== "credit").reduce((s, t) => s - toNum(t.amount), 0)
  );
  const [loadingInitial, setLoadingInitial] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const sentinelInView = useInView(sentinelRef, { margin: "160px" });

  const localFallback = useMemo(
    () =>
      transactions.filter((t) => {
        if (externalSearch.trim()) {
          const q = externalSearch.toLowerCase();
          const hit =
            (t.description || "").toLowerCase().includes(q) ||
            t.category_name.toLowerCase().includes(q) ||
            t.account_name.toLowerCase().includes(q);
          if (!hit) return false;
        }
        if (type === "income" && t.type !== "credit") return false;
        if (type === "expense" && t.type !== "debit") return false;
        if (type === "transfer" && t.type !== "transfer") return false;
        if (acct !== "all" && t.account_id !== acct) return false;
        if (cat !== "all" && t.category_id !== cat) return false;
        return true;
      }),
    [transactions, externalSearch, type, acct, cat]
  );

  const fetchBatch = useCallback(
    async (targetPage: number, reset: boolean) => {
      if (reset) setLoadingInitial(true);
      else setLoadingMore(true);

      try {
        const res = await api.listTransactions({
          q: externalSearch.trim() || undefined,
          type,
          account_id: acct,
          category_id: cat,
          page: targetPage,
          limit: PAGE_SIZE,
        });
        setRows((prev) => {
          if (reset) return res.transactions;
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...res.transactions.filter((t) => !seen.has(t.id))];
        });
        setPage(targetPage);
        setTotalCount(res.total);
        setTotalIn(toNum(res.total_in));
        setTotalOut(toNum(res.total_out));
      } catch {
        const sliceEnd = targetPage * PAGE_SIZE;
        setRows(localFallback.slice(0, sliceEnd));
        setPage(targetPage);
        setTotalCount(localFallback.length);
      } finally {
        setLoadingInitial(false);
        setLoadingMore(false);
      }
    },
    [externalSearch, type, acct, cat, localFallback]
  );

  // Reset to page 1 on filter or workspace changes
  useEffect(() => {
    fetchBatch(1, true);
  }, [externalSearch, type, acct, cat, refreshKey, fetchBatch]);

  const hasMore = rows.length < totalCount;

  // Trigger next page when sentinel scrolls into view
  useEffect(() => {
    if (sentinelInView && hasMore && !loadingInitial && !loadingMore) {
      fetchBatch(page + 1, false);
    }
  }, [sentinelInView, hasMore, loadingInitial, loadingMore, page, fetchBatch]);

  const {
    orderedItems: orderedRows,
    orderedIds,
    setReorderedIds,
  } = usePersistedCardOrder("ft_order_transactions", rows);

  const showColdSkeleton = loadingInitial && rows.length === 0;

  return (
    <div className="page">
      <PageHeroCard
        icon="transactions"
        title="Transactions"
        subtitle={
          <>
            Showing {rows.length} of {totalCount} transactions ·{" "}
            <span className="num" style={{ fontWeight: 700, color: "var(--pos)" }}>
              {fmtMoney(totalIn, { cents: false, currency })}
            </span>{" "}
            in,{" "}
            <span className="num" style={{ fontWeight: 700, color: "var(--ink)" }}>
              {fmtMoney(totalOut, { cents: false, currency })}
            </span>{" "}
            out
          </>
        }
        wallpaperCss={wallpaperCss}
        rightSlot={
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setScanOpen(true)}>
              <Icon name="scan" /> Scan Receipt
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCsvOpen(true)}>
              <Icon name="upload" /> Import CSV
            </button>
          </div>
        }
      >
        <button className="btn btn--primary" onClick={onOpenAdd}>
          <Icon name="plus" /> Add Transaction
        </button>
      </PageHeroCard>

      <div className="tx-filter-bar">
        <div className="search tx-filter-search">
          <Icon name="search" />
          <input
            placeholder="Search description, category, or account…"
            value={externalSearch}
            onChange={(e) => onExternalSearchChange(e.target.value)}
          />
          {externalSearch && (
            <button
              type="button"
              className="sf-search__clear"
              onClick={() => onExternalSearchChange("")}
              aria-label="Clear filter"
            >
              <Icon name="close" />
            </button>
          )}
        </div>

        <BaseSelect
          className="tx-filter-select"
          ariaLabel="Filter by transaction type"
          value={type}
          onValueChange={setType}
          options={[
            { value: "all", label: "All types" },
            { value: "income", label: "Income" },
            { value: "expense", label: "Expense" },
            { value: "transfer", label: "Transfer" },
          ]}
        />

        <BaseSelect
          className="tx-filter-select"
          ariaLabel="Filter by account"
          value={acct}
          onValueChange={setAcct}
          options={[
            { value: "all", label: "All accounts" },
            ...accounts.map((a) => ({ value: a.id, label: a.name, sublabel: a.account_type })),
          ]}
        />

        <BaseSelect
          className="tx-filter-select"
          ariaLabel="Filter by category"
          value={cat}
          onValueChange={setCat}
          options={[
            { value: "all", label: "All categories" },
            ...categories.map((c) => ({ value: c.id, label: c.name, sublabel: c.type })),
          ]}
        />
      </div>

      {!isDesktop ? (
        <div className="tx-mobile-section">
          <MobileTransactionCardList
            items={orderedRows}
            currency={currency}
            loadingInitial={showColdSkeleton}
            loadingMore={loadingMore}
            scrollContainerRef={scrollContainerRef}
            onSelect={(t) => setDetail(t)}
            onEdit={(t) => setEditingTx(t)}
            onDuplicate={onDuplicate}
            onDelete={(t) => setConfirmDel(t)}
          />
          <div ref={sentinelRef} className="mp-infinite-sentinel mp-infinite-sentinel--mobile">
            {loadingMore
              ? "Loading more transactions…"
              : hasMore
              ? `Scroll to load more (${rows.length} of ${totalCount})`
              : rows.length > 0
              ? `All ${totalCount} transactions loaded`
              : ""}
          </div>
        </div>
      ) : (
        <div className="card" style={{ overflow: "hidden" }}>
          <BaseScrollArea orientation="horizontal" fadeEdges={false}>
            <div className="tx-ledger" role="table" aria-label="Transactions ledger">
              <div className="tx-ledger__head" role="row">
                <span aria-hidden="true" />
                <span role="columnheader">Date</span>
                <span role="columnheader">Account</span>
                <span role="columnheader">Category</span>
                <span role="columnheader">Description</span>
                <span className="right" role="columnheader">
                  Amount
                </span>
                <span className="right" role="columnheader" aria-label="Actions" />
              </div>

              {showColdSkeleton ? (
                <div className="tx-ledger__body">
                  <TransactionRowsSkeleton rows={8} />
                </div>
              ) : orderedRows.length > 30 ? (
                <VirtualizedDesktopLedgerBody
                  items={orderedRows}
                  currency={currency}
                  scrollContainerRef={scrollContainerRef}
                  onSelect={(t) => setDetail(t)}
                  onEdit={(t) => setEditingTx(t)}
                  onDuplicate={onDuplicate}
                  onDelete={(t) => setConfirmDel(t)}
                />
              ) : (
                <ReorderListGroup
                  values={orderedIds}
                  onReorder={setReorderedIds}
                  className="tx-ledger__body"
                >
                  {orderedRows.map((t) => {
                    const pos = toNum(t.signed_amount) >= 0;
                    return (
                      <ReorderableSurface key={t.id} id={t.id} variant="row">
                        <div
                          className="tx-ledger__row"
                          role="row"
                          onClick={() => setDetail(t)}
                        >
                          <span>
                            <CardDragHandle dots={6} tooltip="Drag to reorder transaction" />
                          </span>
                          <span className="cell-muted num" style={{ whiteSpace: "nowrap" }}>
                            {fmtDate(t.transaction_date)}
                          </span>
                          <span
                            className="cell-muted tx-ledger__ellipsis"
                            style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
                          >
                            <BankLogo
                              institutionName={t.account_institution_name}
                              accountName={t.account_name}
                              logoUrl={t.account_logo_url}
                              size={24}
                            />
                            <span className="tx-ledger__ellipsis">{t.account_name}</span>
                          </span>
                          <span className="tx-ledger__ellipsis">
                            <Badge label={t.category_name} color={t.category_color} />
                          </span>
                          <span
                            className="cell-strong tx-ledger__ellipsis"
                            style={{ display: "inline-flex", alignItems: "center", gap: 10 }}
                          >
                            <MerchantLogo
                              description={t.description}
                              merchantName={t.merchant_name}
                              logoUrl={t.merchant_logo_url}
                              categoryIcon={t.category_icon}
                              txType={t.type}
                              size={28}
                            />
                            <span className="tx-ledger__ellipsis">{t.description}</span>
                          </span>
                          <span className={"right num " + (pos ? "amt-pos" : "amt-neg")}>
                            {fmtMoney(t.signed_amount, { sign: true, currency })}
                          </span>
                          <span className="right">
                            <RowActionsMenu
                              ariaLabel={`Actions for ${t.description}`}
                              items={[
                                {
                                  id: "edit",
                                  label: "Edit transaction",
                                  icon: "edit",
                                  onSelect: () => setEditingTx(t),
                                },
                                {
                                  id: "duplicate",
                                  label: "Duplicate",
                                  icon: "copy",
                                  onSelect: () => onDuplicate(t),
                                },
                                {
                                  id: "delete",
                                  label: "Delete",
                                  icon: "trash",
                                  danger: true,
                                  onSelect: () => setConfirmDel(t),
                                },
                              ]}
                            />
                          </span>
                        </div>
                      </ReorderableSurface>
                    );
                  })}
                </ReorderListGroup>
              )}

              {loadingMore && (
                <div className="tx-ledger__body">
                  <TransactionRowsSkeleton rows={3} />
                </div>
              )}

              {!loadingInitial && orderedRows.length === 0 && (
                <div style={{ textAlign: "center", padding: 42, color: "var(--ink-3)" }}>
                  No transactions match your filters.
                </div>
              )}
            </div>
          </BaseScrollArea>

          <div ref={sentinelRef} className="mp-infinite-sentinel">
            {loadingMore
              ? "Loading more transactions…"
              : hasMore
              ? `Scroll to load more (${rows.length} of ${totalCount})`
              : rows.length > 0
              ? `All ${totalCount} transactions loaded`
              : ""}
          </div>
        </div>
      )}

      {detail && (
        <Drawer
          title="Transaction details"
          onClose={() => setDetail(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  const target = detail;
                  setDetail(null);
                  setEditingTx(target);
                }}
              >
                <Icon name="edit" /> Edit
              </button>
              <button
                className="btn btn--subtle"
                style={{ flex: 1 }}
                onClick={() => {
                  const target = detail;
                  setDetail(null);
                  onDuplicate(target);
                }}
              >
                <Icon name="copy" /> Duplicate
              </button>
              <button
                className="btn btn--danger"
                onClick={() => {
                  const target = detail;
                  setDetail(null);
                  setConfirmDel(target);
                }}
              >
                <Icon name="trash" />
              </button>
            </>
          }
        >
          <div style={{ textAlign: "center", padding: "8px 0 24px" }}>
            <div style={{ marginBottom: 12 }}>
              <MerchantLogo
                description={detail.description}
                merchantName={detail.merchant_name}
                logoUrl={detail.merchant_logo_url}
                categoryIcon={detail.category_icon}
                txType={detail.type}
                size={52}
              />
            </div>
            <span
              className={"badge " + (toNum(detail.signed_amount) >= 0 ? "badge--blue" : "badge--black")}
              style={{ marginBottom: 12 }}
            >
              {detail.type === "credit" ? "Income" : detail.type === "transfer" ? "Transfer" : "Expense"}
            </span>
            <div
              className="num"
              style={{
                fontSize: 38,
                fontWeight: 700,
                color: toNum(detail.signed_amount) >= 0 ? "var(--pos)" : "var(--ink)",
              }}
            >
              {fmtMoney(detail.signed_amount, { sign: true, currency })}
            </div>
          </div>
          <div style={{ borderTop: "1px solid var(--line)" }}>
            <div className="kv">
              <span className="k">Description</span>
              <span className="v">{detail.description}</span>
            </div>
            <div className="kv">
              <span className="k">Date</span>
              <span className="v num">{fmtDate(detail.transaction_date)}</span>
            </div>
            <div className="kv">
              <span className="k">Account</span>
              <span className="v" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <BankLogo
                  institutionName={detail.account_institution_name}
                  accountName={detail.account_name}
                  logoUrl={detail.account_logo_url}
                  size={22}
                />
                {detail.account_name}
              </span>
            </div>
            <div className="kv">
              <span className="k">Category</span>
              <span className="v">
                <Badge label={detail.category_name} color={detail.category_color} />
              </span>
            </div>
          </div>
        </Drawer>
      )}

      {editingTx && (
        <TransactionFormModal
          accounts={accounts}
          categories={categories}
          currency={currency}
          initial={editingTx}
          onClose={() => setEditingTx(null)}
          onSaved={(msg) => {
            setEditingTx(null);
            onChanged(msg);
          }}
        />
      )}

      {confirmDel && (
        <Modal
          title="Delete transaction?"
          onClose={() => setConfirmDel(null)}
          width={440}
          footer={
            <>
              <button className="btn btn--ghost" onClick={() => setConfirmDel(null)}>
                Cancel
              </button>
              <button
                className="btn btn--danger"
                onClick={() => {
                  const target = confirmDel;
                  setConfirmDel(null);
                  onDelete(target);
                }}
              >
                <Icon name="trash" /> Delete
              </button>
            </>
          }
        >
          <p style={{ fontSize: 14.5, color: "var(--ink-2)" }}>
            You are about to delete <b>{confirmDel.description}</b> (
            {fmtMoney(confirmDel.signed_amount, { sign: true, currency })}). This action cannot be
            undone.
          </p>
        </Modal>
      )}

      {csvOpen && (
        <CSVImportModal
          accounts={accounts}
          currency={currency}
          onClose={() => setCsvOpen(false)}
          onDone={(msg) => {
            setCsvOpen(false);
            onImported(msg);
          }}
        />
      )}

      {scanOpen && (
        <Suspense fallback={null}>
          <ReceiptScannerModal
            accounts={accounts}
            categories={categories}
            currency={currency}
            onClose={() => setScanOpen(false)}
            onSaved={(msg) => {
              setScanOpen(false);
              onChanged(msg);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

function TransactionEditorBody({
  accounts,
  categories,
  currency = "USD",
  initial,
  bare = false,
  onCancel,
  onSaved,
}: {
  accounts: Account[];
  categories: Category[];
  currency?: string;
  initial?: Transaction | null;
  bare?: boolean;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [txType, setTxType] = useState<TxType>(initial?.type || "debit");
  const [amount, setAmount] = useState(initial ? String(toNum(initial.amount)) : "");
  const [accountId, setAccountId] = useState(initial?.account_id || accounts[0]?.id || "");
  const [categoryId, setCategoryId] = useState(initial?.category_id || categories[0]?.id || "");
  const [txDate, setTxDate] = useState(initial?.transaction_date || "2026-05-28");
  const [desc, setDesc] = useState(initial?.description || "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAutoSuggest = async () => {
    if (!desc.trim()) return;
    try {
      const res = await api.suggestCategory(desc.trim(), txType);
      if (res.category_id) setCategoryId(res.category_id);
    } catch {
      // ignore suggestion failure
    }
  };

  const handleSubmit = async () => {
    const numAmt = parseFloat(amount);
    if (!numAmt || numAmt <= 0 || !desc.trim() || !accountId) {
      setErr("Please enter a positive amount, description, and account.");
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      if (initial) {
        await api.updateTransaction(initial.id, {
          account_id: accountId,
          category_id: categoryId,
          amount: numAmt,
          transaction_date: txDate,
          type: txType,
          description: desc.trim(),
        });
        onSaved("Transaction updated");
      } else {
        await api.createTransaction({
          account_id: accountId,
          category_id: categoryId || null,
          amount: numAmt,
          transaction_date: txDate,
          type: txType,
          description: desc.trim(),
        });
        onSaved("Transaction added");
      }
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Failed to save transaction");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className={bare ? undefined : "mp-morph-panel__body"}>
        {err && <div className="error-banner">{err}</div>}
        <SegmentedTabs
          value={txType}
          onValueChange={setTxType}
          items={[
            { value: "debit", label: "Expense" },
            { value: "credit", label: "Income" },
            { value: "transfer", label: "Transfer" },
          ]}
          layoutId={`tx-editor-seg-${initial?.id || "new"}`}
          style={{ marginBottom: 16 }}
        />

        <div className="field" style={{ marginBottom: 14 }}>
          <label>Amount</label>
          <CurrencyInput value={amount} onValueChange={setAmount} currency={currency} />
        </div>

        <div className="field" style={{ marginBottom: 14 }}>
          <label>Description</label>
          <BaseInput
            placeholder="e.g. Weekly groceries — FreshMart"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            onBlur={() => {
              if (!initial) handleAutoSuggest();
            }}
          />
        </div>

        <div className="grid2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Account</label>
            <BaseSelect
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
            <label>Category</label>
            <BaseSelect
              value={categoryId}
              onValueChange={setCategoryId}
              options={categories.map((c) => ({
                value: c.id,
                label: c.name,
                sublabel: c.type,
              }))}
            />
          </div>
        </div>

        <div className="field">
          <label>Date</label>
          <BaseDatePicker value={txDate} onChange={setTxDate} ariaLabel="Transaction date" />
        </div>
      </div>

      <div
        className={bare ? undefined : "mp-morph-panel__foot"}
        style={
          bare
            ? {
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                marginTop: 22,
                paddingTop: 16,
                borderTop: "1px solid var(--line)",
              }
            : undefined
        }
      >
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn--primary" onClick={handleSubmit} disabled={busy}>
          <Icon name="check" /> {initial ? "Update" : "Save transaction"}
        </button>
      </div>
    </>
  );
}

export function TransactionFormModal({
  accounts,
  categories,
  currency = "USD",
  initial,
  onClose,
  onSaved,
}: {
  accounts: Account[];
  categories: Category[];
  currency?: string;
  initial?: Transaction | null;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  return (
    <Modal
      title={initial ? "Edit transaction" : "Add transaction"}
      onClose={onClose}
      width={520}
    >
      <TransactionEditorBody
        accounts={accounts}
        categories={categories}
        currency={currency}
        initial={initial}
        bare
        onCancel={onClose}
        onSaved={onSaved}
      />
    </Modal>
  );
}

function CSVImportModal({
  accounts,
  currency,
  onClose,
  onDone,
}: {
  accounts: Account[];
  currency: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [accountId, setAccountId] = useState(accounts[0]?.id || "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CSVImportPreviewResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (f: File | null) => {
    setFile(f);
    setPreview(null);
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      const p = await api.previewCsv(f, accountId);
      setPreview(p);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Failed to preview CSV");
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!file || !accountId) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.commitCsv(file, accountId);
      onDone(
        `Imported ${res.imported_count} transactions (${res.skipped_duplicates} duplicates skipped)`
      );
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "CSV import failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Import Bank Statement (CSV)"
      onClose={onClose}
      width={660}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn--primary"
            onClick={handleCommit}
            disabled={!file || !accountId || busy}
          >
            <Icon name="upload" /> Import Rows
          </button>
        </>
      }
    >
      {err && <div className="error-banner">{err}</div>}
      <div className="grid2" style={{ marginBottom: 16 }}>
        <div className="field">
          <label>Target Account</label>
          <BaseSelect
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
          <label>CSV Statement File</label>
          <BaseFileDropzone file={file} onFileChange={handleFile} />
        </div>
      </div>

      {preview && (
        <div>
          <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>
            Ready to import {preview.total_rows}{" "}
            {preview.total_rows === 1 ? "transaction" : "transactions"} from your statement
          </div>
          <BaseScrollArea
            maxHeight={240}
            orientation="both"
            style={{
              border: "1px solid var(--border)",
              borderRadius: "var(--r-md)",
            }}
          >
            <table className="tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Suggested Category</th>
                  <th className="right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {preview.sample_rows.map((r) => (
                  <tr key={r.row_number}>
                    <td className="num">{r.transaction_date}</td>
                    <td>
                      {r.description}{" "}
                      {r.is_duplicate && <span className="badge badge--black">Duplicate</span>}
                    </td>
                    <td>{r.suggested_category_name || "—"}</td>
                    <td className="right num">
                      {fmtMoney(r.type === "credit" ? toNum(r.amount) : -toNum(r.amount), {
                        sign: true,
                        currency,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </BaseScrollArea>
        </div>
      )}
    </Modal>
  );
}


function MobileTransactionCardList({
  items,
  currency,
  loadingInitial,
  loadingMore,
  scrollContainerRef,
  onSelect,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  items: Transaction[];
  currency: string;
  loadingInitial: boolean;
  loadingMore: boolean;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  onSelect: (t: Transaction) => void;
  onEdit: (t: Transaction) => void;
  onDuplicate: (t: Transaction) => void;
  onDelete: (t: Transaction) => void;
}) {
  const listWrapRef = useRef<HTMLDivElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    if (listWrapRef.current) {
      setScrollMargin(listWrapRef.current.offsetTop);
    }
  }, [items.length]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollContainerRef?.current ?? listWrapRef.current,
    estimateSize: () => 86,
    overscan: 6,
    scrollMargin,
    initialRect: { width: 390, height: 760 },
    measureElement: (el) => el.getBoundingClientRect().height || 86,
    observeElementRect: (instance, cb) => {
      const el = instance.scrollElement;
      if (!el) return;
      const report = () => {
        const rect = el.getBoundingClientRect();
        cb({
          width: rect.width || 390,
          height: rect.height || 760,
        });
      };
      report();
      if (typeof ResizeObserver === "undefined") return;
      const ro = new ResizeObserver(report);
      ro.observe(el);
      return () => ro.disconnect();
    },
  });

  if (loadingInitial) {
    return (
      <div className="tx-mobile-section" aria-busy="true">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={`mob-sk-${i}`}
            className="card"
            style={{ height: 74, padding: 14, display: "flex", alignItems: "center", gap: 12 }}
          >
            <div className="mp-skeleton" style={{ width: 36, height: 36, borderRadius: 8 }} />
            <div style={{ flex: 1 }}>
              <div className="mp-skeleton" style={{ width: "62%", height: 14, marginBottom: 8 }} />
              <div className="mp-skeleton" style={{ width: "44%", height: 12 }} />
            </div>
            <div className="mp-skeleton" style={{ width: 68, height: 16 }} />
          </div>
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div
        className="card"
        style={{ textAlign: "center", padding: 36, color: "var(--ink-3)" }}
      >
        No transactions match your filters.
      </div>
    );
  }

  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div ref={listWrapRef} data-testid="mobile-tx-card-list" data-virtualized="true">
      <div
        className="tx-mobile-virtual-root"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualItems.map((virtualRow) => {
          const t = items[virtualRow.index];
          if (!t) return null;
          const pos = toNum(t.signed_amount) >= 0;
          const offsetY = virtualRow.start - virtualizer.options.scrollMargin;
          return (
            <div
              key={t.id}
              data-index={virtualRow.index}
              ref={virtualizer.measureElement}
              className="tx-mobile-virtual-item"
              style={{ transform: `translateY(${offsetY}px)` }}
            >
              <article className="tx-mobile-card" aria-label={t.description || "Transaction"}>
                <button
                  type="button"
                  className="tx-mobile-card__main"
                  onClick={() => onSelect(t)}
                >
                  <span className="tx-mobile-card__left">
                    <MerchantLogo
                      description={t.description}
                      merchantName={t.merchant_name}
                      logoUrl={t.merchant_logo_url}
                      categoryIcon={t.category_icon}
                      txType={t.type}
                      size={36}
                    />
                    <span className="tx-mobile-card__meta">
                      <span className="tx-mobile-card__title">{t.description}</span>
                      <span className="tx-mobile-card__sub">
                        {fmtDate(t.transaction_date)} · {t.account_name}
                      </span>
                    </span>
                  </span>
                  <span className="tx-mobile-card__right">
                    <span className={"num " + (pos ? "amt-pos" : "amt-neg")}>
                      {fmtMoney(t.signed_amount, { sign: true, currency })}
                    </span>
                    <Badge label={t.category_name} color={t.category_color} />
                  </span>
                </button>
                <div className="tx-mobile-card__actions">
                  <RowActionsMenu
                    ariaLabel={`Actions for ${t.description}`}
                    items={[
                      {
                        id: "edit",
                        label: "Edit transaction",
                        icon: "edit",
                        onSelect: () => onEdit(t),
                      },
                      {
                        id: "duplicate",
                        label: "Duplicate",
                        icon: "copy",
                        onSelect: () => onDuplicate(t),
                      },
                      {
                        id: "delete",
                        label: "Delete",
                        icon: "trash",
                        danger: true,
                        onSelect: () => onDelete(t),
                      },
                    ]}
                  />
                </div>
              </article>
            </div>
          );
        })}
      </div>

      {loadingMore && (
        <div
          className="card"
          style={{ height: 68, padding: 14, marginTop: 8, display: "flex", alignItems: "center" }}
        >
          <div className="mp-skeleton" style={{ width: "100%", height: 18 }} />
        </div>
      )}
    </div>
  );
}

function VirtualizedDesktopLedgerBody({
  items,
  currency,
  scrollContainerRef,
  onSelect,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  items: Transaction[];
  currency: string;
  scrollContainerRef?: RefObject<HTMLDivElement | null>;
  onSelect: (t: Transaction) => void;
  onEdit: (t: Transaction) => void;
  onDuplicate: (t: Transaction) => void;
  onDelete: (t: Transaction) => void;
}) {
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  useLayoutEffect(() => {
    if (bodyRef.current) {
      setScrollMargin(bodyRef.current.offsetTop);
    }
  }, [items.length]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollContainerRef?.current ?? bodyRef.current,
    estimateSize: () => 55,
    overscan: 8,
    scrollMargin,
    initialRect: { width: 1024, height: 800 },
    measureElement: (el) => el.getBoundingClientRect().height || 55,
    observeElementRect: (instance, cb) => {
      const el = instance.scrollElement;
      if (!el) return;
      const report = () => {
        const rect = el.getBoundingClientRect();
        cb({
          width: rect.width || 1024,
          height: rect.height || 800,
        });
      };
      report();
      if (typeof ResizeObserver === "undefined") return;
      const ro = new ResizeObserver(report);
      ro.observe(el);
      return () => ro.disconnect();
    },
  });

  const virtualItems = virtualizer.getVirtualItems();

  return (
    <div
      ref={bodyRef}
      className="tx-ledger__body"
      data-virtualized="true"
      style={{ position: "relative", height: `${virtualizer.getTotalSize()}px` }}
    >
      {virtualItems.map((virtualRow) => {
        const t = items[virtualRow.index];
        if (!t) return null;
        const pos = toNum(t.signed_amount) >= 0;
        const offsetY = virtualRow.start - virtualizer.options.scrollMargin;
        return (
          <div
            key={t.id}
            data-index={virtualRow.index}
            ref={virtualizer.measureElement}
            className="tx-ledger__row"
            role="row"
            onClick={() => onSelect(t)}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              transform: `translateY(${offsetY}px)`,
            }}
          >
            <span />
            <span className="cell-muted num" style={{ whiteSpace: "nowrap" }}>
              {fmtDate(t.transaction_date)}
            </span>
            <span
              className="cell-muted tx-ledger__ellipsis"
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <BankLogo
                institutionName={t.account_institution_name}
                accountName={t.account_name}
                logoUrl={t.account_logo_url}
                size={24}
              />
              <span className="tx-ledger__ellipsis">{t.account_name}</span>
            </span>
            <span className="tx-ledger__ellipsis">
              <Badge label={t.category_name} color={t.category_color} />
            </span>
            <span
              className="cell-strong tx-ledger__ellipsis"
              style={{ display: "inline-flex", alignItems: "center", gap: 10 }}
            >
              <MerchantLogo
                description={t.description}
                merchantName={t.merchant_name}
                logoUrl={t.merchant_logo_url}
                categoryIcon={t.category_icon}
                txType={t.type}
                size={28}
              />
              <span className="tx-ledger__ellipsis">{t.description}</span>
            </span>
            <span className={"right num " + (pos ? "amt-pos" : "amt-neg")}>
              {fmtMoney(t.signed_amount, { sign: true, currency })}
            </span>
            <span className="right">
              <RowActionsMenu
                ariaLabel={`Actions for ${t.description}`}
                items={[
                  {
                    id: "edit",
                    label: "Edit transaction",
                    icon: "edit",
                    onSelect: () => onEdit(t),
                  },
                  {
                    id: "duplicate",
                    label: "Duplicate",
                    icon: "copy",
                    onSelect: () => onDuplicate(t),
                  },
                  {
                    id: "delete",
                    label: "Delete",
                    icon: "trash",
                    danger: true,
                    onSelect: () => onDelete(t),
                  },
                ]}
              />
            </span>
          </div>
        );
      })}
    </div>
  );
}
