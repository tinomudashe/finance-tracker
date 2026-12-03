import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  ClerkProvider,
  Show,
  SignIn,
  SignUp,
  useAuth,
  useClerk,
  UserButton,
  useUser,
} from "@clerk/react";
import { configureClerkBridge } from "../api/client";

const viteEnv = (
  import.meta as unknown as { env?: Record<string, string | undefined> }
).env;

export const CLERK_PUBLISHABLE_KEY =
  viteEnv?.VITE_CLERK_PUBLISHABLE_KEY?.trim() ||
  "pk_test_dGVuZGVyLXdhcnRob2ctNzYzNi5jbGVyay5hY2NvdW50cy5kZXYk";

interface ClerkBridgeState {
  enabled: boolean;
  isLoaded: boolean;
  isSignedIn: boolean;
  clerkUserId: string | null;
  clerkImageUrl: string | null;
  clerkHasCustomImage: boolean;
  setClerkProfileImage: (file: File | Blob | null) => Promise<string | null>;
  signOutClerk: () => Promise<void>;
}

const DEFAULT_BRIDGE_STATE: ClerkBridgeState = {
  enabled: false,
  isLoaded: true,
  isSignedIn: false,
  clerkUserId: null,
  clerkImageUrl: null,
  clerkHasCustomImage: false,
  setClerkProfileImage: async () => null,
  signOutClerk: async () => {},
};

const ClerkBridgeContext = createContext<ClerkBridgeState>(DEFAULT_BRIDGE_STATE);

export function useClerkBridge(): ClerkBridgeState {
  return useContext(ClerkBridgeContext);
}

/**
 * Builds FinanceTrace's bespoke Blue & Black Clerk `appearance` configuration:
 * - Zero box-shadows, zero pastel tints
 * - Crisp 1.5px architectural ink borders (#0B0F17 / #334155)
 * - Royal Blue (#0352FF) primary actions & focus rings
 * - Synced with active Light (#F4F3EF / #FFFFFF) and Dark (#05070A / #0B0F17) themes
 */
export function buildFinanceTraceClerkAppearance(isDark = false) {
  return {
    variables: {
      colorPrimary: "#0352ff",
      colorBackground: isDark ? "#0b0f17" : "#ffffff",
      colorText: isDark ? "#f8fafc" : "#0b0f17",
      colorTextSecondary: isDark ? "#94a3b8" : "#475569",
      colorInputBackground: isDark ? "#0f1522" : "#ffffff",
      colorInputText: isDark ? "#f8fafc" : "#0b0f17",
      colorNeutral: isDark ? "#cbd5e1" : "#0b0f17",
      colorDanger: "#0352ff",
      borderRadius: "12px",
      fontFamily: "var(--font-sans)",
    },
    options: {
      socialButtonsPlacement: "top" as const,
      socialButtonsVariant: "blockButton" as const,
    },
    elements: {
      rootBox: "ft-cl-root",
      cardBox: "ft-cl-cardbox",
      card: "ft-cl-card",
      main: "ft-cl-main",
      logoBox: "ft-cl-hidden",
      header: "ft-cl-header",
      headerTitle: "ft-cl-header-title",
      headerSubtitle: "ft-cl-header-sub",
      socialButtonsRoot: "ft-cl-social-root",
      socialButtons: "ft-cl-social-grid",
      socialButtonsBlockButton: "ft-cl-social-btn",
      socialButtonsBlockButtonText: "ft-cl-social-btn-text",
      lastAuthenticationStrategyBadge: "ft-cl-last-used-badge",
      dividerRow: "ft-cl-divider-row",
      dividerLine: "ft-cl-divider-line",
      dividerText: "ft-cl-divider-text",
      form: "ft-cl-form",
      formFieldRow: "ft-cl-field-row",
      formFieldLabel: "ft-cl-label",
      formFieldInput: "ft-cl-input",
      formFieldInputShowPasswordButton: "ft-cl-eye-btn",
      otpCodeFieldInput: "ft-cl-otp-input",
      formButtonPrimary: "ft-cl-primary-btn",
      footerAction: "ft-cl-hidden",
      footer: "ft-cl-footer",
      identityPreview: "ft-cl-identity-pill",
      identityPreviewEditButton: "ft-cl-link-btn",
      formFieldAction: "ft-cl-link-btn",
      formResendCodeLink: "ft-cl-link-btn",
      alert: "ft-cl-alert",
      userButtonAvatarBox: "ft-cl-avatar-box",
      userButtonPopoverCard: "ft-cl-user-popover",
      userButtonPopoverActionButton: "ft-cl-user-action",
      userButtonPopoverFooter: "ft-cl-user-footer",
    },
  };
}

function ClerkRuntimeSynchronizer({ children }: { children: React.ReactNode }) {
  const { isLoaded: authLoaded, isSignedIn, userId, getToken } = useAuth();
  const { isLoaded: userLoaded, user } = useUser();
  const clerk = useClerk();

  const isReady = Boolean(authLoaded && (!isSignedIn || userLoaded));
  const primaryEmail = user?.primaryEmailAddress?.emailAddress || null;
  const fullName = user?.fullName || user?.firstName || null;
  const username = user?.username || null;

  const latestRef = useRef({
    isReady,
    isSignedIn: Boolean(isSignedIn),
    getToken,
    primaryEmail,
    fullName,
    username,
  });
  latestRef.current = {
    isReady,
    isSignedIn: Boolean(isSignedIn),
    getToken,
    primaryEmail,
    fullName,
    username,
  };

  const syncBridge = useCallback(() => {
    const cur = latestRef.current;
    if (cur.isReady && cur.isSignedIn) {
      configureClerkBridge({
        getToken: () => latestRef.current.getToken(),
        get email() {
          return latestRef.current.primaryEmail;
        },
        get fullName() {
          return latestRef.current.fullName;
        },
        get username() {
          return latestRef.current.username;
        },
      });
    } else {
      configureClerkBridge(null);
    }
  }, []);

  // Synchronously wire bridge during render so child `useEffect`s (e.g. App's `api.me()`)
  // always have the Clerk token bridge before parent `useEffect` hooks run.
  syncBridge();

  // Also restore inside `useEffect` so React 18 StrictMode double-effect cleanup/setup stays synced.
  useEffect(() => {
    syncBridge();
    return () => {
      configureClerkBridge(null);
    };
  }, [syncBridge, isReady, isSignedIn, userId]);

  const clerkImageUrl = user?.imageUrl || null;
  const clerkHasCustomImage = Boolean(user?.hasImage);

  const setClerkProfileImage = useCallback(
    async (file: File | Blob | null): Promise<string | null> => {
      if (!user) {
        throw new Error("Clerk user session is not active");
      }
      const res = await user.setProfileImage({ file });
      await user.reload();
      return res?.publicUrl ?? user.imageUrl ?? null;
    },
    [user]
  );

  const signOutClerk = useCallback(async () => {
    configureClerkBridge(null);
    await clerk.signOut();
  }, [clerk]);

  const value = useMemo<ClerkBridgeState>(
    () => ({
      enabled: true,
      isLoaded: isReady,
      isSignedIn: Boolean(isReady && isSignedIn),
      clerkUserId: isReady && isSignedIn ? userId || null : null,
      clerkImageUrl: isReady && isSignedIn ? clerkImageUrl : null,
      clerkHasCustomImage: Boolean(isReady && isSignedIn && clerkHasCustomImage),
      setClerkProfileImage,
      signOutClerk,
    }),
    [
      isReady,
      isSignedIn,
      userId,
      clerkImageUrl,
      clerkHasCustomImage,
      setClerkProfileImage,
      signOutClerk,
    ]
  );

  return <ClerkBridgeContext.Provider value={value}>{children}</ClerkBridgeContext.Provider>;
}

const FINANCETRACE_CLERK_LOCALIZATION = {
  signIn: {
    start: {
      title: "Sign in to FinanceTrace",
      subtitle: "Continue with Google, Microsoft, or your email",
    },
  },
  signUp: {
    start: {
      title: "Create your account",
      subtitle: "Get started with Google, Microsoft, or your email",
    },
  },
};

export function FinanceTraceClerkProvider({ children }: { children: React.ReactNode }) {
  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-theme") === "dark";
  const appearance = useMemo(() => buildFinanceTraceClerkAppearance(isDark), [isDark]);

  return (
    <ClerkProvider
      publishableKey={CLERK_PUBLISHABLE_KEY}
      appearance={appearance}
      localization={FINANCETRACE_CLERK_LOCALIZATION}
    >
      <ClerkRuntimeSynchronizer>{children}</ClerkRuntimeSynchronizer>
    </ClerkProvider>
  );
}

function ClerkMountPlaceholder({ mode }: { mode: "login" | "register" }) {
  return (
    <div
      aria-hidden="true"
      style={{
        width: "100%",
        minHeight: mode === "login" ? 320 : 390,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        paddingTop: 6,
      }}
    >
      <div className="mp-skeleton" style={{ height: 46, width: "100%" }} />
      <div className="mp-skeleton" style={{ height: 46, width: "100%" }} />
      <div className="mp-skeleton" style={{ height: 46, width: "100%", marginTop: 18 }} />
      {mode === "register" && <div className="mp-skeleton" style={{ height: 46, width: "100%" }} />}
      <div className="mp-skeleton" style={{ height: 46, width: "100%", marginTop: 6 }} />
    </div>
  );
}

export function ClerkPortalEmbed({
  mode,
  isDark = false,
}: {
  mode: "login" | "register";
  isDark?: boolean;
}) {
  const appearance = useMemo(() => buildFinanceTraceClerkAppearance(isDark), [isDark]);

  return (
    <Show when="signed-out">
      <div className="ft-clerk-embed-wrap">
        {mode === "login" ? (
          <SignIn
            routing="hash"
            fallbackRedirectUrl="/"
            appearance={appearance}
            fallback={<ClerkMountPlaceholder mode="login" />}
          />
        ) : (
          <SignUp
            routing="hash"
            fallbackRedirectUrl="/"
            appearance={appearance}
            fallback={<ClerkMountPlaceholder mode="register" />}
          />
        )}
      </div>
    </Show>
  );
}

export function ClerkHeaderUserControl() {
  const { enabled } = useClerkBridge();
  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-theme") === "dark";
  const appearance = useMemo(() => buildFinanceTraceClerkAppearance(isDark), [isDark]);

  if (!enabled) return null;

  return (
    <Show when="signed-in">
      <div className="ft-clerk-userbtn-wrap">
        <UserButton appearance={appearance} />
      </div>
    </Show>
  );
}
