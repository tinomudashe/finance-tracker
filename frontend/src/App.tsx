import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, hasAccessToken, setAccessToken } from "./api/client";
import { AppToastProvider, BaseScrollArea, showAppToast } from "./components/BaseControls";
import { useClerkBridge } from "./components/ClerkPortal";
import { MotionTooltipProvider, ReportsSkeleton, WorkspaceSkeleton } from "./components/MotionPatterns";
import { PlaidOAuthRedirectHandler } from "./components/PlaidConnectModal";
import { BottomTabBar, HeaderBar, TopNav } from "./components/Shell";
import {
  HeaderPatternProvider,
  resolveHeaderPatternCss,
  resolveWallpaperCss,
} from "./components/Wallpapers";
import { BP_MD, useMediaQuery } from "./hooks/useMediaQuery";
import type {
  Account,
  BudgetUtilization,
  Category,
  DashboardSummary,
  NotificationItem,
  Preferences,
  RouteId,
  Transaction,
  User,
} from "./types";

const AuthView = lazy(() =>
  import("./features/AuthView").then((m) => ({ default: m.AuthView }))
);
const DashboardView = lazy(() =>
  import("./features/DashboardView").then((m) => ({ default: m.DashboardView }))
);
const TransactionsView = lazy(() =>
  import("./features/TransactionsView").then((m) => ({ default: m.TransactionsView }))
);
const TransactionFormModal = lazy(() =>
  import("./features/TransactionsView").then((m) => ({ default: m.TransactionFormModal }))
);
const AccountsView = lazy(() =>
  import("./features/AccountsView").then((m) => ({ default: m.AccountsView }))
);
const BudgetsView = lazy(() =>
  import("./features/BudgetsView").then((m) => ({ default: m.BudgetsView }))
);
const ReportsView = lazy(() =>
  import("./features/ReportsView").then((m) => ({ default: m.ReportsView }))
);
const SettingsView = lazy(() =>
  import("./features/SettingsView").then((m) => ({ default: m.SettingsView }))
);
const NotificationsDrawer = lazy(() =>
  import("./features/SettingsView").then((m) => ({ default: m.NotificationsDrawer }))
);
const ReceiptScannerModal = lazy(() =>
  import("./features/ReceiptScannerStudio").then((m) => ({ default: m.ReceiptScannerModal }))
);

export default function App() {
  const {
    enabled: clerkEnabled,
    isLoaded: clerkLoaded,
    isSignedIn: clerkSignedIn,
    clerkUserId,
    signOutClerk,
  } = useClerkBridge();
  const isDesktop = useMediaQuery(BP_MD, true);
  const scrollViewportRef = useRef<HTMLDivElement | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [authSyncError, setAuthSyncError] = useState<string | null>(null);
  const [authRetryTick, setAuthRetryTick] = useState(0);
  const prevClerkSignedIn = useRef(false);
  const [route, setRoute] = useState<RouteId>(
    () => (localStorage.getItem("ft_route") as RouteId) || "dashboard"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<BudgetUtilization[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [txModal, setTxModal] = useState<Transaction | "new" | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [scanModalOpen, setScanModalOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    showAppToast(msg);
  }, []);

  const showErrorToast = useCallback((msg: string) => {
    showAppToast(msg, { type: "alert" });
  }, []);

  useEffect(() => {
    const pref = user?.preferences?.theme || "light";
    const resolved =
      pref === "system"
        ? window.matchMedia?.("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : pref;
    document.documentElement.setAttribute("data-theme", resolved);
    document.documentElement.setAttribute("data-font", user?.preferences?.font_preset || "fintech");
  }, [user?.preferences?.theme, user?.preferences?.font_preset]);

  const refreshWorkspace = useCallback(async () => {
    const [dash, accts, cats, txPage, bgs, notifs] = await Promise.all([
      api.getDashboard(),
      api.listAccounts(),
      api.listCategories(),
      api.listTransactions({ limit: 200 }),
      api.listBudgets(),
      api.getNotifications(),
    ]);
    setSummary(dash);
    setAccounts(accts);
    setCategories(cats);
    setTransactions(txPage.transactions);
    setBudgets(bgs);
    setNotifications(notifs);
    setRefreshTick((n) => n + 1);
  }, []);

  useEffect(() => {
    if (clerkEnabled && !clerkLoaded) {
      return;
    }

    let cancelled = false;

    if (clerkEnabled && clerkSignedIn) {
      prevClerkSignedIn.current = true;
      setAccessToken(null);
      setBooting(true);
      setAuthSyncError(null);

      (async () => {
        try {
          const u = await api.me();
          if (!cancelled) {
            setUser(u);
            setAuthSyncError(null);
          }
        } catch {
          await new Promise((r) => setTimeout(r, 350));
          if (cancelled) return;
          try {
            const u = await api.me();
            if (!cancelled) {
              setUser(u);
              setAuthSyncError(null);
            }
          } catch (err) {
            if (!cancelled) {
              setUser(null);
              const detail =
                err instanceof Error && err.message && !err.message.startsWith("Request failed")
                  ? err.message
                  : "Unable to connect to your account right now. Please try again.";
              setAuthSyncError(detail);
            }
          }
        } finally {
          if (!cancelled) setBooting(false);
        }
      })();

      return () => {
        cancelled = true;
      };
    }

    if (prevClerkSignedIn.current) {
      prevClerkSignedIn.current = false;
      setAccessToken(null);
      setUser(null);
      setSummary(null);
      setAuthSyncError(null);
      setBooting(false);
      return;
    }

    if (clerkEnabled && !hasAccessToken()) {
      setUser(null);
      setBooting(false);
      return;
    }

    setBooting(true);
    api
      .me()
      .then((u) => {
        if (!cancelled) setUser(u);
      })
      .catch(() => {
        if (!cancelled) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clerkEnabled, clerkLoaded, clerkSignedIn, clerkUserId, authRetryTick]);

  useEffect(() => {
    if (user) {
      refreshWorkspace().catch(() => {});
    }
  }, [user, refreshWorkspace]);

  const seenNotifIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (seenNotifIds.current === null && notifications.length >= 0 && summary) {
      seenNotifIds.current = new Set(notifications.map((n) => n.id));
    }
  }, [notifications, summary]);

  const hasLinkedBank = accounts.some((a) => Boolean(a.is_plaid_linked));
  useEffect(() => {
    if (!user || !hasLinkedBank) return;
    let stopped = false;
    const tick = async () => {
      if (stopped || document.hidden) return;
      try {
        await api.syncAllPlaidItems();
        const notifs = await api.getNotifications();
        const seen = seenNotifIds.current ?? new Set<string>();
        const fresh = notifs.filter(
          (n) => n.id.startsWith("plaid-") && !seen.has(n.id)
        );
        if (fresh.length > 0 && !stopped) {
          fresh.forEach((n) => seen.add(n.id));
          seenNotifIds.current = seen;
          await refreshWorkspace();
          const top = fresh[0];
          showToast(`${top.title} — ${top.body}`);
        }
      } catch {
        /* background refresh is best-effort */
      }
    };
    const timer = window.setInterval(tick, 45000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [user, hasLinkedBank, refreshWorkspace, showToast]);

  const go = (r: RouteId) => {
    setRoute(r);
    localStorage.setItem("ft_route", r);
    scrollViewportRef.current?.scrollTo?.({ top: 0 });
  };

  const handleGlobalSearch = (q: string) => {
    setSearchQuery(q);
    if (q.trim() && route !== "transactions") {
      go("transactions");
    }
  };

  const handleSelectLanguage = async (next: Preferences["language"]) => {
    if (!user || user.preferences?.language === next) return;
    const updated = await api.updateProfile({
      preferences: { ...user.preferences, language: next },
    });
    setUser(updated);
    const names: Record<Preferences["language"], string> = {
      en: "English",
      pl: "Polski",
      fr: "Français",
    };
    showAppToast(`Language switched to ${names[next]}`);
  };

  const handleLogout = async () => {
    prevClerkSignedIn.current = false;
    setAuthSyncError(null);
    if (clerkSignedIn) {
      await signOutClerk();
    }
    await api.logout().catch(() => {
      setAccessToken(null);
    });
    setUser(null);
    setSummary(null);
  };

  const currency = user?.preferences?.currency || "USD";
  const prefTheme = user?.preferences?.theme || "light";
  const isDarkTheme =
    prefTheme === "dark" ||
    (prefTheme === "system" &&
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches));
  const wallpaperCss = resolveWallpaperCss(user?.preferences);
  const headerPatternCss = resolveHeaderPatternCss(user?.preferences, isDarkTheme);

  return (
    <AppToastProvider>
      <HeaderPatternProvider patternCss={headerPatternCss} isDark={isDarkTheme}>
        <MotionTooltipProvider>
          {booting || (clerkEnabled && !clerkLoaded) ? (
            <WorkspaceSkeleton />
          ) : !user ? (
            clerkEnabled && clerkSignedIn ? (
              authSyncError ? (
                <div className="auth-shell">
                  <div
                    className="auth-card auth-card--portal"
                    style={{ textAlign: "center", maxWidth: 440 }}
                  >
                    <h2 className="ft-portal-heading" style={{ marginBottom: 8 }}>
                      Connecting your FinanceTrace Vault
                    </h2>
                    <p className="ft-portal-subtitle" style={{ marginBottom: 20 }}>
                      {authSyncError}
                    </p>
                    <div
                      style={{
                        display: "flex",
                        gap: 10,
                        justifyContent: "center",
                        flexWrap: "wrap",
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => setAuthRetryTick((n) => n + 1)}
                      >
                        Retry Connection
                      </button>
                      <button type="button" className="btn btn--ghost" onClick={handleLogout}>
                        Sign Out
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <WorkspaceSkeleton />
              )
            ) : (
              <Suspense fallback={<WorkspaceSkeleton />}>
                <AuthView onAuth={(u) => setUser(u)} />
              </Suspense>
            )
          ) : !summary ? (
            <WorkspaceSkeleton />
          ) : (
            <div className="app">
              <PlaidOAuthRedirectHandler
                onSynced={async (msg) => {
                  await refreshWorkspace();
                  showToast(msg);
                }}
                onError={showErrorToast}
              />
              <HeaderBar
                user={user}
                searchQuery={searchQuery}
                onSearchChange={handleGlobalSearch}
                onBell={() => setNotifOpen(true)}
                hasAlerts={notifications.some((n) => n.kind === "warn")}
                onSelectLanguage={handleSelectLanguage}
                onGoHome={() => go("dashboard")}
                onGoSettings={() => go("settings")}
                onLogout={handleLogout}
              />
              {isDesktop && <TopNav route={route} go={go} language={user.preferences?.language} />}

              <main className="main">
                <BaseScrollArea
                  className="bui-scroll-flex"
                  fadeEdges={false}
                  viewportRef={scrollViewportRef}
                  viewportClassName="scroll"
                >
                  <Suspense fallback={<ReportsSkeleton />}>
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={route}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      >
                        {route === "dashboard" && (
                          <DashboardView
                            user={user}
                            summary={summary}
                            accounts={accounts}
                            allTransactions={transactions}
                            wallpaperCss={wallpaperCss}
                            go={go}
                            openAddTx={() => setTxModal("new")}
                            openScanReceipt={() => setScanModalOpen(true)}
                          />
                        )}
                        {route === "transactions" && (
                          <TransactionsView
                            transactions={transactions}
                            accounts={accounts}
                            categories={categories}
                            currency={currency}
                            wallpaperCss={wallpaperCss}
                            refreshKey={refreshTick}
                            scrollContainerRef={scrollViewportRef}
                            externalSearch={searchQuery}
                            onExternalSearchChange={setSearchQuery}
                            onOpenAdd={() => setTxModal("new")}
                            onChanged={async (msg) => {
                              await refreshWorkspace();
                              showToast(msg);
                            }}
                            onDuplicate={async (t) => {
                              await api.duplicateTransaction(t.id);
                              await refreshWorkspace();
                              showToast("Transaction duplicated");
                            }}
                            onDelete={async (t) => {
                              await api.deleteTransaction(t.id);
                              await refreshWorkspace();
                              showToast("Transaction deleted");
                            }}
                            onImported={async (msg) => {
                              await refreshWorkspace();
                              showToast(msg);
                            }}
                          />
                        )}
                        {route === "accounts" && (
                          <AccountsView
                            accounts={accounts}
                            transactions={transactions}
                            currency={currency}
                            language={user.preferences?.language || "en"}
                            wallpaperCss={wallpaperCss}
                            onChanged={async (msg) => {
                              await refreshWorkspace();
                              showToast(msg);
                            }}
                            onError={showErrorToast}
                          />
                        )}
                        {route === "budgets" && (
                          <BudgetsView
                            budgets={budgets}
                            categories={categories}
                            transactions={transactions}
                            currency={currency}
                            wallpaperCss={wallpaperCss}
                            onChanged={async (msg) => {
                              await refreshWorkspace();
                              showToast(msg);
                            }}
                            onError={showErrorToast}
                          />
                        )}
                        {route === "reports" && (
                          <ReportsView
                            currency={currency}
                            wallpaperCss={wallpaperCss}
                            toast={showToast}
                            onError={showErrorToast}
                          />
                        )}
                        {route === "settings" && (
                          <SettingsView
                            user={user}
                            categories={categories}
                            notifications={notifications}
                            onUserUpdated={(u, msg) => {
                              setUser(u);
                              if (msg) showToast(msg);
                            }}
                            onCategoriesChanged={async (msg) => {
                              await refreshWorkspace();
                              showToast(msg);
                            }}
                            onError={showErrorToast}
                          />
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </Suspense>
                </BaseScrollArea>
              </main>

              {!isDesktop && (
                <BottomTabBar route={route} go={go} language={user.preferences?.language} />
              )}

              {txModal && (
                <Suspense fallback={null}>
                  <TransactionFormModal
                    accounts={accounts}
                    categories={categories}
                    currency={currency}
                    initial={txModal === "new" ? null : txModal}
                    onClose={() => setTxModal(null)}
                    onSaved={async (msg) => {
                      setTxModal(null);
                      await refreshWorkspace();
                      showToast(msg);
                    }}
                  />
                </Suspense>
              )}

              {notifOpen && (
                <Suspense fallback={null}>
                  <NotificationsDrawer
                    notifications={notifications}
                    onClose={() => setNotifOpen(false)}
                  />
                </Suspense>
              )}

              {scanModalOpen && (
                <Suspense fallback={null}>
                  <ReceiptScannerModal
                    accounts={accounts}
                    categories={categories}
                    currency={currency}
                    onClose={() => setScanModalOpen(false)}
                    onSaved={async (msg) => {
                      setScanModalOpen(false);
                      await refreshWorkspace();
                      showToast(msg);
                    }}
                  />
                </Suspense>
              )}
            </div>
          )}
        </MotionTooltipProvider>
      </HeaderPatternProvider>
    </AppToastProvider>
  );
}
