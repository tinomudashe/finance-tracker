import { useCallback, useEffect, useState } from "react";
import { api } from "../api/client";
import type { PlaidStatusResponse } from "../types";
import { BankLogo } from "./BrandLogos";
import { Icon } from "./Icons";
import { Modal } from "./Shell";

interface PlaidInstitutionMeta {
  name?: string | null;
  institution_id?: string | null;
}

interface PlaidLinkOnSuccessMetadata {
  institution?: PlaidInstitutionMeta | null;
  link_session_id?: string;
}

interface PlaidLinkExitError {
  error_code?: string;
  error_message?: string;
  display_message?: string | null;
}

interface PlaidLinkConfig {
  token: string;
  receivedRedirectUri?: string;
  onSuccess: (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => void;
  onExit?: (err: PlaidLinkExitError | null) => void;
}

interface PlaidHandler {
  open: () => void;
  exit: (opts?: { force?: boolean }) => void;
  destroy?: () => void;
}

declare global {
  interface Window {
    Plaid?: {
      create: (config: PlaidLinkConfig) => PlaidHandler;
    };
  }
}

const PLAID_SCRIPT_SRC = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
const OAUTH_LINK_TOKEN_KEY = "ft_plaid_oauth_link_token";
const OAUTH_COUNTRIES_KEY = "ft_plaid_oauth_countries";

export const EU_PLAID_COUNTRIES: { code: string; label: string }[] = [
  { code: "PL", label: "Poland" },
  { code: "FR", label: "France" },
  { code: "DE", label: "Germany" },
  { code: "ES", label: "Spain" },
  { code: "NL", label: "Netherlands" },
  { code: "IE", label: "Ireland" },
  { code: "IT", label: "Italy" },
  { code: "BE", label: "Belgium" },
  { code: "AT", label: "Austria" },
  { code: "PT", label: "Portugal" },
  { code: "GB", label: "United Kingdom" },
];

let plaidScriptPromise: Promise<void> | null = null;

export function loadPlaidLinkScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }
  if (window.Plaid) {
    return Promise.resolve();
  }
  if (plaidScriptPromise) {
    return plaidScriptPromise;
  }

  plaidScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${PLAID_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => {
          plaidScriptPromise = null;
          reject(new Error("Unable to load bank connection window. Please check your connection."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = PLAID_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      plaidScriptPromise = null;
      reject(new Error("Unable to load bank connection window. Please check your connection."));
    };
    document.head.appendChild(script);
  });

  return plaidScriptPromise;
}

/**
 * Automatically completes bank sign-in redirects when the user returns from their banking app.
 */
export function PlaidOAuthRedirectHandler({
  onSynced,
  onError,
}: {
  onSynced: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (!params.get("oauth_state_id")) return;

    const storedToken = sessionStorage.getItem(OAUTH_LINK_TOKEN_KEY);
    if (!storedToken) return;

    const storedCountriesRaw = sessionStorage.getItem(OAUTH_COUNTRIES_KEY);
    const storedCountries = storedCountriesRaw ? storedCountriesRaw.split(",") : undefined;
    const redirectHref = window.location.href;

    let cancelled = false;

    (async () => {
      try {
        await loadPlaidLinkScript();
        if (cancelled || !window.Plaid) return;

        const handler = window.Plaid.create({
          token: storedToken,
          receivedRedirectUri: redirectHref,
          onSuccess: async (publicToken, metadata) => {
            sessionStorage.removeItem(OAUTH_LINK_TOKEN_KEY);
            sessionStorage.removeItem(OAUTH_COUNTRIES_KEY);
            cleanOAuthQueryParam();
            try {
              const syncRes = await api.exchangePlaidPublicToken({
                public_token: publicToken,
                institution_id: metadata.institution?.institution_id || null,
                institution_name: metadata.institution?.name || null,
                country_codes: storedCountries,
              });
              onSynced(
                syncRes.status_note ||
                  `Connected ${syncRes.item.institution_name || "your bank"} (${syncRes.accounts_linked} accounts)`
              );
            } catch (err) {
              onError(err instanceof Error ? err.message : "Unable to finish connecting your bank.");
            }
          },
          onExit: (err) => {
            sessionStorage.removeItem(OAUTH_LINK_TOKEN_KEY);
            sessionStorage.removeItem(OAUTH_COUNTRIES_KEY);
            cleanOAuthQueryParam();
            if (err?.display_message) {
              onError(err.display_message);
            }
          },
        });
        handler.open();
      } catch (err) {
        onError(err instanceof Error ? err.message : "Unable to complete bank sign-in.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [onSynced, onError]);

  return null;
}

function cleanOAuthQueryParam() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.delete("oauth_state_id");
  window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
}

export function PlaidConnectModal({
  onClose,
  onSynced,
  onError,
  language = "en",
}: {
  onClose: () => void;
  onSynced: (msg: string) => void;
  onError: (msg: string) => void;
  language?: string;
}) {
  const [status, setStatus] = useState<PlaidStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedCountries, setSelectedCountries] = useState<string[]>([
    "PL",
    "FR",
    "DE",
    "ES",
    "NL",
    "IE",
  ]);
  const [localError, setLocalError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setLocalError(null);
    try {
      const s = await api.getPlaidStatus();
      setStatus(s);
      if (s.country_codes?.length) {
        setSelectedCountries(s.country_codes);
      }
    } catch {
      setLocalError("Unable to reach bank connection service right now.");
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const toggleCountry = (code: string) => {
    setSelectedCountries((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      return [...prev, code];
    });
  };

  const handleLaunchBankLink = async () => {
    setBusy(true);
    setLocalError(null);
    try {
      await loadPlaidLinkScript();
      if (!window.Plaid) {
        throw new Error("Bank connection window could not open in this browser.");
      }

      const tokenRes = await api.createPlaidLinkToken({
        country_codes: selectedCountries,
        language,
      });

      sessionStorage.setItem(OAUTH_LINK_TOKEN_KEY, tokenRes.link_token);
      sessionStorage.setItem(OAUTH_COUNTRIES_KEY, selectedCountries.join(","));

      const handler = window.Plaid.create({
        token: tokenRes.link_token,
        onSuccess: async (publicToken, metadata) => {
          setBusy(true);
          sessionStorage.removeItem(OAUTH_LINK_TOKEN_KEY);
          sessionStorage.removeItem(OAUTH_COUNTRIES_KEY);
          try {
            const syncRes = await api.exchangePlaidPublicToken({
              public_token: publicToken,
              institution_id: metadata.institution?.institution_id || null,
              institution_name: metadata.institution?.name || null,
              country_codes: selectedCountries,
            });
            await loadStatus();
            onSynced(
              syncRes.status_note ||
                `Connected ${syncRes.item.institution_name || "bank"} · ${syncRes.accounts_linked} accounts synced`
            );
            onClose();
          } catch (err) {
            const msg = err instanceof Error ? err.message : "Unable to connect bank account.";
            setLocalError(msg);
            onError(msg);
          } finally {
            setBusy(false);
          }
        },
        onExit: (err) => {
          setBusy(false);
          if (err?.display_message) {
            setLocalError(err.display_message);
          }
        },
      });

      handler.open();
    } catch (err) {
      setBusy(false);
      setLocalError(err instanceof Error ? err.message : "Unable to start bank connection.");
    }
  };

  const handleSyncItem = async (itemId: string, instName: string | null) => {
    setBusy(true);
    setLocalError(null);
    try {
      const res = await api.syncPlaidItem(itemId);
      await loadStatus();
      onSynced(
        res.status_note ||
          `${instName || "Bank"} updated · ${res.transactions_added} new transactions`
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Unable to refresh bank transactions.");
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectItem = async (itemId: string, instName: string | null) => {
    setBusy(true);
    setLocalError(null);
    try {
      await api.disconnectPlaidItem(itemId);
      await loadStatus();
      onSynced(`Disconnected ${instName || "bank"} (past transactions kept in your ledger)`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Unable to disconnect bank.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Connect Your Bank" onClose={onClose} width={580}>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {localError && <div className="error-banner">{localError}</div>}

        {loadingStatus ? (
          <div className="muted" style={{ padding: "18px 0", textAlign: "center" }}>
            Preparing secure bank connection…
          </div>
        ) : !status?.configured ? (
          <div
            style={{
              border: "1.5px solid var(--border-2)",
              borderRadius: "var(--r-md)",
              padding: 18,
              background: "var(--surface-2)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 15 }}>
              Automatic bank linking is currently unavailable
            </div>
            <div className="muted" style={{ fontSize: 13.5, lineHeight: 1.55 }}>
              You can still add accounts manually at any time or import bank statements from CSV on
              the Transactions page.
            </div>
          </div>
        ) : (
          <>
            <div className="muted" style={{ fontSize: 13.5, lineHeight: 1.5 }}>
              Select your banking country below to securely link your accounts and keep balances
              and everyday expenses updated automatically.
            </div>

            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
                Select Country
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {EU_PLAID_COUNTRIES.map((c) => {
                  const active = selectedCountries.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => toggleCountry(c.code)}
                      className={"btn btn--sm " + (active ? "btn--primary" : "btn--ghost")}
                      style={{ height: 34, padding: "0 13px", fontSize: 13 }}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", paddingTop: 4 }}>
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy}
                onClick={handleLaunchBankLink}
              >
                <Icon name="building" />{" "}
                {busy ? "Opening bank window…" : "Continue to Bank Selection"}
              </button>
            </div>
          </>
        )}

        {status && status.items.length > 0 && (
          <div style={{ borderTop: "1px solid var(--line)", paddingTop: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>
              Connected Banks ({status.items.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {status.items.map((it) => (
                <div
                  key={it.id}
                  className="between"
                  style={{
                    padding: "12px 14px",
                    borderRadius: "var(--r-sm)",
                    border: "1px solid var(--border)",
                    background: "var(--surface-2)",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <BankLogo
                      institutionName={it.institution_name}
                      logoUrl={it.institution_logo_url}
                      size={36}
                    />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>
                        {it.institution_name || "Connected Bank"}{" "}
                        <span className="badge badge--blue" style={{ marginLeft: 6 }}>
                          {it.account_count} {it.account_count === 1 ? "account" : "accounts"}
                        </span>
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {it.last_synced_at
                          ? `Updated ${new Date(it.last_synced_at).toLocaleString()}`
                          : "Ready to sync"}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={busy}
                      onClick={() => handleSyncItem(it.id, it.institution_name)}
                    >
                      <Icon name="refresh" /> Refresh
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={busy}
                      onClick={() => handleDisconnectItem(it.id, it.institution_name)}
                    >
                      <Icon name="trash" /> Disconnect
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
