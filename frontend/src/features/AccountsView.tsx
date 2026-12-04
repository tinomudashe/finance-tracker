import { lazy, Suspense, useState } from "react";
import { motion } from "motion/react";
import { api } from "../api/client";
import {
  BaseInput,
  BaseScrollArea,
  BaseSelect,
  CurrencyInput,
} from "../components/BaseControls";
import { BankLogo, MerchantLogo } from "../components/BrandLogos";
import { Icon } from "../components/Icons";
import {
  CardDragHandle,
  ExpandableCardSheet,
  MorphEditButton,
  MotionTooltip,
  ReorderableSurface,
  ReorderGridGroup,
  usePersistedCardOrder,
} from "../components/MotionPatterns";

const PlaidConnectModal = lazy(() =>
  import("../components/PlaidConnectModal").then((m) => ({ default: m.PlaidConnectModal }))
);
import { Modal } from "../components/Shell";
import {
  CardAppearanceControls,
  type CardAppearanceConfig,
  PageHeroCard,
  PEXELS_WALLPAPERS,
  readCardAppearances,
  resolveHeaderPatternById,
  useIsDarkPatternTheme,
  writeCardAppearance,
} from "../components/Wallpapers";
import type { Account, AccountType, IconStyle, Transaction, TxType } from "../types";
import { fmtDate, fmtMoney, toNum } from "../utils/format";

const KIND_ICON: Record<AccountType, string> = {
  checking: "building",
  savings: "piggy",
  investment: "trendUp",
  credit: "card",
  cash: "cash",
};

export function AccountsView({
  accounts,
  transactions,
  currency,
  language = "en",
  wallpaperCss,
  onChanged,
  onError,
}: {
  accounts: Account[];
  transactions: Transaction[];
  currency: string;
  language?: string;
  wallpaperCss?: string;
  onChanged: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [detailId, setDetailId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [plaidOpen, setPlaidOpen] = useState(false);
  const [syncingBanks, setSyncingBanks] = useState(false);
  const [cardAppearances, setCardAppearances] = useState<Record<string, CardAppearanceConfig>>(() =>
    readCardAppearances("accounts")
  );
  const isDark = useIsDarkPatternTheme();

  const {
    orderedItems,
    orderedIds,
    setReorderedIds,
  } = usePersistedCardOrder("ft_order_accounts", accounts);

  const total = accounts.reduce((s, a) => s + toNum(a.current_balance), 0);
  const cardBg = wallpaperCss || PEXELS_WALLPAPERS[0].cssImage;
  const detail = orderedItems.find((a) => a.id === detailId) || null;

  const hasLinkedPlaidAccounts = accounts.some((a) => Boolean(a.is_plaid_linked));

  const handleSyncAllPlaid = async () => {
    setSyncingBanks(true);
    try {
      const res = await api.syncAllPlaidItems();
      onChanged(
        `Synced ${res.items_synced} connected ${res.items_synced === 1 ? "bank" : "banks"} · +${res.transactions_added} new transactions`
      );
    } catch (ex) {
      onError(ex instanceof Error ? ex.message : "Failed to sync Plaid banks");
    } finally {
      setSyncingBanks(false);
    }
  };

  const handleDelete = async (a: Account) => {
    try {
      await api.deleteAccount(a.id);
      onChanged("Account deleted");
    } catch (ex) {
      onError(ex instanceof Error ? ex.message : "Cannot delete account");
    }
  };

  return (
    <div className="page">
      <PageHeroCard
        icon="accounts"
        title="Accounts"
        subtitle={
          <>
            {accounts.length} accounts · total balance{" "}
            <b className="num" style={{ color: "var(--ink)" }}>
              {fmtMoney(total, { cents: false, currency })}
            </b>
          </>
        }
        wallpaperCss={wallpaperCss}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {hasLinkedPlaidAccounts && (
            <button
              type="button"
              className="btn btn--ghost"
              disabled={syncingBanks}
              onClick={handleSyncAllPlaid}
            >
              <Icon name="refresh" /> {syncingBanks ? "Syncing…" : "Sync Banks"}
            </button>
          )}
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setPlaidOpen(true)}
          >
            <Icon name="building" /> Connect Bank
          </button>
          <button className="btn btn--primary" onClick={() => setCreating(true)}>
            <Icon name="plus" /> Add Account
          </button>
        </div>
      </PageHeroCard>

      <ReorderGridGroup
        values={orderedIds}
        onReorder={setReorderedIds}
        className="card-auto-grid"
      >
        {orderedItems.map((a) => {
          const neg = toNum(a.current_balance) < 0;
          const cardLayoutId = `appstore-acct-${a.id}`;
          const customStyle = cardAppearances[a.id];
          const chosenIconStyle = customStyle?.iconStyle || "line";
          const patternMode = customStyle?.headerPattern || "wallpaper";
          const acctHeaderBg =
            patternMode === "wallpaper"
              ? cardBg
              : resolveHeaderPatternById(patternMode, isDark);

          return (
            <ReorderableSurface key={a.id} id={a.id} variant="card">
              <motion.article
                layoutId={cardLayoutId}
                transition={{ type: "spring", stiffness: 410, damping: 33 }}
                className="card card--pad"
                style={{ cursor: "pointer", display: "flex", flexDirection: "column", height: "100%" }}
                role="button"
                tabIndex={0}
                aria-label={`${a.name} account`}
                onClick={() => setDetailId(a.id)}
                onKeyDown={(e) => {
                  if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    setDetailId(a.id);
                  }
                }}
              >
                <div
                  className="acct-wallpaper"
                  style={{
                    backgroundImage: acctHeaderBg,
                    backgroundColor: patternMode === "wallpaper" ? "var(--blue-200)" : "var(--surface-2)",
                    backgroundSize: patternMode === "wallpaper" ? "cover" : "auto",
                    backgroundRepeat: patternMode === "wallpaper" ? "no-repeat" : "repeat",
                  }}
                >
                  <span
                    className={
                      chosenIconStyle !== "line"
                        ? "badge"
                        : "badge " + (neg ? "badge--black" : "badge--blue")
                    }
                    style={{ textTransform: "capitalize" }}
                  >
                    <Icon name={KIND_ICON[a.account_type] || "wallet"} forceStyle={chosenIconStyle} />{" "}
                    {a.account_type}
                  </span>
                  <span className="row-act" onClick={(e) => e.stopPropagation()}>
                    <MorphEditButton
                      morphId={`acct-${a.id}`}
                      title="Edit Account"
                      tooltip="Edit account"
                    >
                      {(close) => (
                        <AccountEditorBody
                          initial={a}
                          defaultCurrency={currency}
                          appearance={customStyle}
                          onAppearanceSaved={() => setCardAppearances(readCardAppearances("accounts"))}
                          onCancel={close}
                          onSaved={(msg) => {
                            close();
                            onChanged(msg);
                          }}
                        />
                      )}
                    </MorphEditButton>

                    <MotionTooltip content="Delete account">
                      <button
                        type="button"
                        className="mini-btn danger"
                        onClick={() => handleDelete(a)}
                        aria-label="Delete account"
                      >
                        <Icon name="trash" />
                      </button>
                    </MotionTooltip>

                    <CardDragHandle dots={6} tooltip="Drag to reorder account" />
                  </span>
                </div>

                <div className="between" style={{ gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                    <BankLogo
                      institutionName={a.institution_name}
                      accountName={a.name}
                      logoUrl={a.institution_logo_url}
                      accountType={a.account_type}
                      size={36}
                    />
                    <div style={{ minWidth: 0 }}>
                      <motion.div
                        layout="position"
                        layoutId={`${cardLayoutId}-title`}
                        className="cell-strong"
                        style={{
                          fontSize: 16,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {a.name}
                      </motion.div>
                      {(a.institution_name || a.mask || a.is_plaid_linked) && (
                        <div className="muted" style={{ fontSize: 11.5, marginTop: 1 }}>
                          {a.institution_name || "Connected Bank"}
                          {a.mask ? ` · ••${a.mask}` : ""}
                          {a.is_plaid_linked ? " · Synced" : ""}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="muted num" style={{ fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
                    {a.currency}
                  </span>
                </div>

                <div style={{ marginTop: 12 }}>
                  <div className="muted" style={{ fontSize: 11.5, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                    Balance
                  </div>
                  <motion.div
                    layout="position"
                    layoutId={`${cardLayoutId}-val`}
                    className="num"
                    style={{ fontSize: 29, fontWeight: 700, color: "var(--ink)" }}
                  >
                    {fmtMoney(a.current_balance, { currency })}
                  </motion.div>
                </div>

                <div style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                  <div
                    className="muted"
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      marginBottom: 8,
                    }}
                  >
                    Recent activity
                  </div>
                  {a.recent_transactions.map((t) => (
                    <div key={t.id} className="between" style={{ padding: "5px 0", fontSize: 13, gap: 8 }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          minWidth: 0,
                        }}
                      >
                        <MerchantLogo
                          description={t.description}
                          txType={t.type as TxType}
                          size={22}
                        />
                        <span
                          className="cell-muted"
                          style={{
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            maxWidth: 165,
                          }}
                        >
                          {t.description}
                        </span>
                      </span>
                      <span className={(toNum(t.signed_amount) >= 0 ? "amt-pos" : "amt-neg") + " num"}>
                        {fmtMoney(t.signed_amount, { sign: true, currency })}
                      </span>
                    </div>
                  ))}
                  {a.recent_transactions.length === 0 && (
                    <div className="muted" style={{ fontSize: 13 }}>
                      No recent activity
                    </div>
                  )}
                </div>
              </motion.article>
            </ReorderableSurface>
          );
        })}
      </ReorderGridGroup>

      <ExpandableCardSheet
        open={Boolean(detail)}
        cardLayoutId={detail ? `appstore-acct-${detail.id}` : "appstore-acct-none"}
        subtitle={detail ? `${detail.account_type.toUpperCase()} · ${detail.currency}` : undefined}
        title={detail?.name || ""}
        headlineValue={detail ? fmtMoney(detail.current_balance, { currency }) : undefined}
        onClose={() => setDetailId(null)}
      >
        {detail && (
          <>
            <div className="grid2" style={{ marginBottom: 16 }}>
              <div className="callout-tile callout-tile--blue">
                <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Money in
                </div>
                <div className="num" style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
                  {fmtMoney(detail.money_in, { cents: false, currency })}
                </div>
              </div>
              <div className="callout-tile callout-tile--black">
                <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  Money out
                </div>
                <div className="num" style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
                  {fmtMoney(detail.money_out, { cents: false, currency })}
                </div>
              </div>
            </div>
            <BaseScrollArea
              maxHeight={260}
              contentStyle={{ paddingRight: 12 }}
            >
              {transactions
                .filter((t) => t.account_id === detail.id)
                .map((t) => (
                  <div
                    key={t.id}
                    className="between"
                    style={{ padding: "10px 0", borderBottom: "1px solid var(--line)", gap: 12 }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                      <MerchantLogo
                        description={t.description}
                        merchantName={t.merchant_name}
                        logoUrl={t.merchant_logo_url}
                        categoryIcon={t.category_icon}
                        txType={t.type}
                        size={30}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div className="cell-strong" style={{ fontSize: 13.5 }}>
                          {t.description}
                        </div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {fmtDate(t.transaction_date)} · {t.category_name}
                        </div>
                      </div>
                    </div>
                    <span className={(toNum(t.signed_amount) >= 0 ? "amt-pos" : "amt-neg") + " num"}>
                      {fmtMoney(t.signed_amount, { sign: true, currency })}
                    </span>
                  </div>
                ))}
            </BaseScrollArea>
          </>
        )}
      </ExpandableCardSheet>

      {creating && (
        <Modal title="Add Account" onClose={() => setCreating(false)}>
          <div style={{ margin: "-24px" }}>
            <AccountEditorBody
              initial={null}
              defaultCurrency={currency}
              onAppearanceSaved={() => setCardAppearances(readCardAppearances("accounts"))}
              onCancel={() => setCreating(false)}
              onSaved={(msg) => {
                setCreating(false);
                onChanged(msg);
              }}
            />
          </div>
        </Modal>
      )}

      {plaidOpen && (
        <Suspense fallback={null}>
          <PlaidConnectModal
            language={language}
            onClose={() => setPlaidOpen(false)}
            onSynced={(msg) => onChanged(msg)}
            onError={onError}
          />
        </Suspense>
      )}
    </div>
  );
}

function AccountEditorBody({
  initial,
  defaultCurrency,
  appearance,
  onAppearanceSaved,
  onCancel,
  onSaved,
}: {
  initial: Account | null;
  defaultCurrency: string;
  appearance?: CardAppearanceConfig;
  onAppearanceSaved?: () => void;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [name, setName] = useState(initial?.name || "");
  const [accountType, setAccountType] = useState<AccountType>(initial?.account_type || "checking");
  const [cur, setCur] = useState(initial?.currency || defaultCurrency || "USD");
  const [opening, setOpening] = useState(initial ? String(toNum(initial.opening_balance)) : "0.00");
  const [cardIconStyle, setCardIconStyle] = useState<IconStyle>(appearance?.iconStyle || "line");
  const [cardPattern, setCardPattern] = useState<string>(appearance?.headerPattern || "wallpaper");
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    if (!name.trim()) {
      setErr("Account name is required");
      return;
    }
    try {
      if (initial) {
        await api.updateAccount(initial.id, {
          name: name.trim(),
          account_type: accountType,
          currency: cur,
          opening_balance: parseFloat(opening) || 0,
        });
        writeCardAppearance("accounts", initial.id, {
          iconStyle: cardIconStyle,
          headerPattern: cardPattern,
        });
        onAppearanceSaved?.();
        onSaved("Account updated");
      } else {
        const created = await api.createAccount({
          name: name.trim(),
          account_type: accountType,
          currency: cur,
          opening_balance: parseFloat(opening) || 0,
        });
        if (created?.id) {
          writeCardAppearance("accounts", created.id, {
            iconStyle: cardIconStyle,
            headerPattern: cardPattern,
          });
          onAppearanceSaved?.();
        }
        onSaved("Account created");
      }
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Failed to save account");
    }
  };

  return (
    <>
      <div className="mp-morph-panel__body">
        {err && <div className="error-banner">{err}</div>}
        <div className="field" style={{ marginBottom: 14 }}>
          <label>Account name</label>
          <BaseInput
            placeholder="Everyday Checking"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid2" style={{ marginBottom: 14 }}>
          <div className="field">
            <label>Account type</label>
            <BaseSelect
              value={accountType}
              onValueChange={(v) => setAccountType(v as AccountType)}
              options={[
                { value: "checking", label: "Checking" },
                { value: "savings", label: "Savings" },
                { value: "investment", label: "Investment" },
                { value: "credit", label: "Credit" },
                { value: "cash", label: "Cash" },
              ]}
            />
          </div>
          <div className="field">
            <label>Currency</label>
            <BaseSelect
              value={cur}
              onValueChange={setCur}
              options={[
                { value: "USD", label: "USD — US Dollar" },
                { value: "EUR", label: "EUR — Euro" },
                { value: "GBP", label: "GBP — Pound" },
              ]}
            />
          </div>
        </div>
        <div className="field">
          <label>Opening balance</label>
          <CurrencyInput
            value={opening}
            onValueChange={setOpening}
            currency={cur}
            allowNegative
          />
        </div>

        <CardAppearanceControls
          previewIconName={KIND_ICON[accountType] || "wallet"}
          iconStyle={cardIconStyle}
          headerPattern={cardPattern}
          includeWallpaperOption
          layoutIdPrefix={`acct-appear-${initial?.id || "new"}`}
          onChange={(next) => {
            setCardIconStyle(next.iconStyle);
            setCardPattern(next.headerPattern);
          }}
        />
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
