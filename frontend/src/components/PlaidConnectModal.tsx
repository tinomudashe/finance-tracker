import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import type { PlaidStatusResponse } from "../types";
import { BaseSelect } from "./BaseControls";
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
  error_type?: string;
  error_code?: string;
  error_message?: string;
  display_message?: string | null;
}

interface PlaidLinkExitMetadata {
  status?: string | null;
  link_session_id?: string;
  request_id?: string;
}

interface PlaidLinkConfig {
  token: string;
  receivedRedirectUri?: string;
  onLoad?: () => void;
  onSuccess: (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => void;
  onExit?: (err: PlaidLinkExitError | null, metadata?: PlaidLinkExitMetadata) => void;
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
  { code: "US", label: "United States" },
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

function formatPlaidExitError(err: PlaidLinkExitError | null | undefined): string | null {
  if (!err) return null;
  if (err.display_message) return err.display_message;

  const combined = `${err.error_code || ""} ${err.error_message || ""}`.toLowerCase();
  if (!combined.trim()) return null;

  if (combined.includes("redirect") || combined.includes("oauth")) {
    return (
      "European bank sign-in requires http://localhost:3000/ to be added under Allowed Redirect URIs " +
      "in your Plaid Dashboard (Developers -> API), or click Connect Sample Bank below."
    );
  }
  if (combined.includes("transparency") || combined.includes("use case") || combined.includes("compliance")) {
    return (
      "Please save a Link Use Case in your Plaid Dashboard (Customize -> Link -> Data Transparency), " +
      "or click Connect Sample Bank below."
    );
  }
  if (err.error_message) {
    return (
      `${err.error_message} — Check that http://localhost:3000/ is listed under Allowed Redirect URIs ` +
      "and a Use Case is saved under Customize -> Link -> Data Transparency in your Plaid Dashboard."
    );
  }
  return (
    "Unable to open bank selection right now. Ensure http://localhost:3000/ is added under Allowed Redirect URIs " +
    "and a Use Case is saved under Customize -> Link -> Data Transparency in your Plaid Dashboard, or click Connect Sample Bank."
  );
}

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
          onLoad: () => {
            if (!cancelled) {
              handler.open();
            }
          },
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
            const msg = formatPlaidExitError(err);
            if (msg) {
              onError(msg);
            }
          },
        });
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

/**
 * Official Plaid Quickstart `usePlaidLink` hook pattern:
 * Pre-initializes `window.Plaid.create({ token, onLoad })` ahead of user click so the Link
 * iframe finishes loading (`ready === true`) and `open()` runs synchronously inside the click
 * gesture without popup-blocker or iframe-initialization races.
 */
function usePlaidLink({
  token,
  onSuccess,
  onExit,
}: {
  token: string | null;
  onSuccess: (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => void;
  onExit: (err: PlaidLinkExitError | null, metadata?: PlaidLinkExitMetadata) => void;
}) {
  const [ready, setReady] = useState(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const handlerRef = useRef<PlaidHandler | null>(null);
  const callbacksRef = useRef({ onSuccess, onExit });
  callbacksRef.current = { onSuccess, onExit };

  useEffect(() => {
    setReady(false);
    if (!token) {
      return;
    }

    let cancelled = false;
    let instance: PlaidHandler | null = null;

    (async () => {
      try {
        await loadPlaidLinkScript();
        if (cancelled || !window.Plaid) return;

        instance = window.Plaid.create({
          token,
          onLoad: () => {
            if (!cancelled) {
              setReady(true);
            }
          },
          onSuccess: (pubToken, meta) => callbacksRef.current.onSuccess(pubToken, meta),
          onExit: (err, meta) => callbacksRef.current.onExit(err, meta),
        });
        handlerRef.current = instance;
      } catch (err) {
        if (!cancelled) {
          setScriptError(
            err instanceof Error ? err.message : "Unable to load bank connection window."
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      handlerRef.current = null;
      try {
        instance?.destroy?.();
      } catch {
        // Ignore teardown errors on already-closed Link instances
      }
    };
  }, [token]);

  const open = useCallback(() => {
    if (handlerRef.current) {
      handlerRef.current.open();
    }
  }, []);

  return { open, ready, scriptError };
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
  const [sampleBusy, setSampleBusy] = useState(false);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [loadingToken, setLoadingToken] = useState(false);
  const [linkTokenSeed, setLinkTokenSeed] = useState(0);
  const [linkOverlayOpen, setLinkOverlayOpen] = useState(false);
  const [selectedCountries, setSelectedCountries] = useState<string[]>(["US"]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoNote, setInfoNote] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setLocalError(null);
    try {
      const s = await api.getPlaidStatus();
      setStatus(s);
    } catch {
      setLocalError("Unable to reach bank connection service right now.");
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const countriesKey = selectedCountries.join(",");

  // Step 1 of Plaid Quickstart: Pre-generate `link_token` whenever country selection settles
  useEffect(() => {
    if (!status?.configured) return;

    let cancelled = false;
    setLinkToken(null);
    setLoadingToken(true);

    const timer = window.setTimeout(async () => {
      try {
        const codes = countriesKey ? countriesKey.split(",") : ["US"];
        const res = await api.createPlaidLinkToken({
          country_codes: codes,
          language,
        });
        if (!cancelled) {
          setLinkToken(res.link_token);
        }
      } catch (err) {
        if (!cancelled) {
          setLocalError(
            err instanceof Error ? err.message : "Unable to prepare secure bank connection."
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingToken(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [status?.configured, countriesKey, language, linkTokenSeed]);

  // Step 2 of Plaid Quickstart: Initialize `usePlaidLink` and wait for `ready` (`onLoad`)
  const { open: openPlaidLink, ready: linkReady, scriptError } = usePlaidLink({
    token: linkToken,
    onSuccess: async (publicToken, metadata) => {
      setLinkOverlayOpen(false);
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
      setLinkOverlayOpen(false);
      setBusy(false);
      const msg = formatPlaidExitError(err);
      if (msg) {
        setLocalError(msg);
      }
      // Refresh link_token for a clean subsequent attempt
      setLinkTokenSeed((s) => s + 1);
    },
  });

  useEffect(() => {
    if (scriptError) {
      setLocalError(scriptError);
    }
  }, [scriptError]);

  const selectCountry = (code: string) => {
    setLocalError(null);
    setInfoNote(null);
    setSelectedCountries([code]);
  };

  // Step 3 of Plaid Quickstart: Synchronously invoke `open()` inside user click gesture
  const handleLaunchBankLink = () => {
    if (!linkToken || !linkReady) return;
    setLocalError(null);
    sessionStorage.setItem(OAUTH_LINK_TOKEN_KEY, linkToken);
    sessionStorage.setItem(OAUTH_COUNTRIES_KEY, countriesKey);
    setLinkOverlayOpen(true);
    openPlaidLink();
  };

  const handleSampleBankConnect = async () => {
    setSampleBusy(true);
    setLocalError(null);
    setInfoNote(null);
    try {
      const syncRes = await api.plaidSandboxQuickConnect({
        institution_id: "ins_109508",
        institution_name: "First Platypus Bank",
      });
      await loadStatus();
      onSynced(
        syncRes.status_note ||
          `Connected ${syncRes.item.institution_name || "Sample Bank"} · ${syncRes.accounts_linked} accounts & ${syncRes.transactions_added} transactions synced`
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to connect sample bank.";
      setLocalError(msg);
    } finally {
      setSampleBusy(false);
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

  if (linkOverlayOpen) {
    return null;
  }

  return (
    <Modal title="Connect Your Bank" onClose={onClose} width={580}>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {localError && <div className="error-banner">{localError}</div>}
        {infoNote && !localError && (
          <div
            style={{
              padding: "11px 14px",
              borderRadius: "var(--r-sm)",
              border: "1.5px solid var(--blue-600)",
              background: "var(--surface-2)",
              fontSize: 13,
              lineHeight: 1.45,
              color: "var(--ink)",
            }}
          >
            {infoNote}
          </div>
        )}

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
              Choose your banking country to securely link your accounts and keep balances
              and everyday expenses updated automatically.
            </div>

            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>
                Select Country
              </div>
              <BaseSelect
                ariaLabel="Banking country"
                value={selectedCountries[0] || "US"}
                onValueChange={selectCountry}
                options={EU_PLAID_COUNTRIES.map((c) => ({ value: c.code, label: c.label }))}
              />
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", paddingTop: 4 }}>
              <button
                type="button"
                className="btn btn--primary"
                disabled={busy || sampleBusy || loadingToken || !linkReady}
                onClick={handleLaunchBankLink}
              >
                <Icon name="building" />{" "}
                {busy
                  ? "Syncing bank…"
                  : loadingToken || !linkReady
                  ? "Preparing bank window…"
                  : "Continue to Bank Selection"}
              </button>
              {status.environment === "sandbox" && (
                <button
                  type="button"
                  className="btn btn--ghost"
                  disabled={busy || sampleBusy}
                  onClick={handleSampleBankConnect}
                >
                  <Icon name="wallet" />{" "}
                  {sampleBusy ? "Connecting live demo…" : "Dynamic Transactions Demo"}
                </button>
              )}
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
