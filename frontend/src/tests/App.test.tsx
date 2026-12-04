import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AvatarPicker,
  buildDiceBearDataUri,
  DICEBEAR_STYLES,
  UserAvatar,
} from "../components/Avatar";
import {
  AppToastProvider,
  BaseDatePicker,
  BaseScrollArea,
  BaseSelect,
  LanguageDropdown,
  showAppToast,
} from "../components/BaseControls";
import {
  BankLogo,
  MerchantLogo,
  resolveBankBrand,
  resolveMerchantBrand,
} from "../components/BrandLogos";
import { BarChart, DonutChart, LineChart } from "../components/Charts";
import {
  configureClerkBridge,
  hasAccessToken,
  hasClerkBridge,
  setAccessToken,
} from "../api/client";
import {
  buildFinanceTraceClerkAppearance,
  CLERK_PUBLISHABLE_KEY,
} from "../components/ClerkPortal";
import { Icon } from "../components/Icons";
import {
  AnimatedNotificationsList,
  MorphEditButton,
  MotionTooltipProvider,
  SkeletonShimmer,
} from "../components/MotionPatterns";
import {
  HEADER_PATTERNS,
  PEXELS_WALLPAPERS,
  resolveHeaderPatternCss,
  resolveWallpaperCss,
} from "../components/Wallpapers";
import { EU_PLAID_COUNTRIES } from "../components/PlaidConnectModal";
import { BottomTabBar, HeaderBar } from "../components/Shell";
import { AccountsView } from "../features/AccountsView";
import { AuthView } from "../features/AuthView";
import { DashboardView } from "../features/DashboardView";
import { SettingsView } from "../features/SettingsView";
import { TransactionsView } from "../features/TransactionsView";
import { fmtK, fmtMoney, LABELS, userInitials } from "../utils/format";

if (typeof globalThis.IntersectionObserver === "undefined") {
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

describe("FinanceTrace formatting & i18n utilities", () => {
  it("formats positive and negative amounts across USD, EUR, and GBP", () => {
    expect(fmtMoney(4820.55, { currency: "USD" })).toBe("$4,820.55");
    expect(fmtMoney(-1165.4, { sign: true, currency: "EUR" })).toBe("−€1,165.40");
    expect(fmtMoney(26400, { cents: false, currency: "GBP" })).toBe("£26,400");
    expect(fmtK(7500, "USD")).toBe("$7.5k");
    expect(userInitials("Daniel Brooks", "d@example.com")).toBe("DB");
    expect(LABELS.pl.transactions).toBe("Transakcje");
  });
});

describe("Motion.dev Patterns, Base UI Controls & Views", () => {
  it("renders interactive contour lines, logo, and toggles Create Account via Base UI Tabs", () => {
    const { container } = render(<AuthView onAuth={vi.fn()} />);
    expect(container.querySelector('img[src="/logo.svg"]')).not.toBeNull();
    expect(container.querySelector("svg.interactive-contour-svg")).not.toBeNull();
    expect(container.querySelectorAll("svg.interactive-contour-svg path").length).toBe(10);
    expect(screen.getByText("Explore Demo Workspace (Daniel Brooks)")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Create Account" }));
    expect(screen.getByLabelText("Full name")).toBeInTheDocument();
    expect(screen.getByText("Choose Avatar Style")).toBeInTheDocument();
  });

  it("renders Base UI Toast, LanguageDropdown, BaseSelect, and BaseDatePicker", () => {
    const onLang = vi.fn();
    const onSelect = vi.fn();
    const onDate = vi.fn();

    const { container } = render(
      <AppToastProvider>
        <LanguageDropdown language="en" onSelectLanguage={onLang} />
        <BaseSelect
          value="usd"
          onValueChange={onSelect}
          options={[
            { value: "usd", label: "USD — US Dollar" },
            { value: "eur", label: "EUR — Euro" },
          ]}
        />
        <BaseDatePicker value="2026-05-28" onChange={onDate} />
        <BaseScrollArea maxHeight={160} keepMounted>
          <div style={{ height: 420 }}>Scrollable ledger content</div>
        </BaseScrollArea>
      </AppToastProvider>
    );

    expect(screen.getByText("EN")).toBeInTheDocument();
    expect(screen.getByText("USD — US Dollar")).toBeInTheDocument();
    expect(screen.getByText("28 May 2026")).toBeInTheDocument();
    expect(screen.getByText("Scrollable ledger content")).toBeInTheDocument();
    expect(container.querySelector(".bui-scroll-viewport")).not.toBeNull();
    expect(container.querySelector(".bui-scrollbar__thumb")).not.toBeNull();

    act(() => {
      showAppToast("Budget saved via Base UI");
    });
    expect(screen.getByText("Budget saved via Base UI")).toBeInTheDocument();
  });

  it("supports SkeletonShimmer, MorphEditButton expansion, and AnimatedNotificationsList stack/dismiss", () => {
    const { container } = render(
      <MotionTooltipProvider>
        <SkeletonShimmer width={140} height={20} />
        <MorphEditButton morphId="test-1" title="Quick Edit Item" tooltip="Open quick edit">
          {(close) => (
            <div>
              <span>Inline Morphed Form</span>
              <button type="button" onClick={close}>
                Done
              </button>
            </div>
          )}
        </MorphEditButton>
        <AnimatedNotificationsList
          notifications={[
            { id: "n1", title: "Dining over budget", body: "Spent $388 of $350", time: "2m", kind: "warn" },
            { id: "n2", title: "Salary received", body: "+$6,200 credited", time: "1d", kind: "pos" },
          ]}
        />
      </MotionTooltipProvider>
    );

    expect(container.querySelector(".mp-skeleton")).not.toBeNull();
    expect(screen.getByText("2 active notifications")).toBeInTheDocument();

    // Morph Edit button -> expanded panel (react-create-button)
    fireEvent.click(screen.getByLabelText("Open quick edit"));
    expect(screen.getByText("Inline Morphed Form")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Done"));

    // Stack & dismiss notifications (vue-notifications-list)
    fireEvent.click(screen.getByText("Stack cards"));
    expect(screen.getByText("Expand list")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Expand list"));
    fireEvent.click(screen.getByLabelText("Dismiss Dining over budget"));
    expect(screen.getByText("1 active notification")).toBeInTheDocument();
  });

  it("renders Flaticon UIcons, Pexels wallpaper resolver, and interactive DiceBear AvatarPicker", () => {
    const onChange = vi.fn();
    const { container } = render(
      <div>
        <Icon name="wallet" />
        <Icon name="language" />
        <AvatarPicker styleId="notionists" seed="Daniel Brooks" bg="0352ff" onChange={onChange} />
      </div>
    );
    expect(container.querySelector("i.fi.fi-rr-wallet")).not.toBeNull();
    expect(container.querySelector("i.fi.fi-rr-language")).not.toBeNull();
    expect(PEXELS_WALLPAPERS.length).toBeGreaterThanOrEqual(6);
    expect(
      resolveWallpaperCss({
        theme: "light",
        language: "en",
        currency: "USD",
        card_wallpaper: "pexels-blue-marble",
      })
    ).toContain("images.pexels.com/photos/3255761");
    expect(DICEBEAR_STYLES.length).toBeGreaterThanOrEqual(12);
    const uri = buildDiceBearDataUri({ styleId: "lorelei", seed: "Daniel", bg: "05070a" });
    expect(uri.startsWith("data:image/svg+xml")).toBe(true);

    const { container: clerkPhotoContainer } = render(
      <UserAvatar
        user={{
          full_name: "Daniel Brooks",
          email: "d@example.com",
          preferences: {
            theme: "light",
            language: "en",
            currency: "USD",
            avatar_style: "clerk-photo",
            custom_avatar_url: "https://img.clerk.com/mock-avatar.png",
          },
        }}
        size={68}
      />
    );
    expect(
      clerkPhotoContainer.querySelector('img[src="https://img.clerk.com/mock-avatar.png"]')
    ).not.toBeNull();

    fireEvent.click(screen.getByText("Lorelei"));
    expect(onChange).toHaveBeenCalledWith({
      styleId: "lorelei",
      seed: "Daniel Brooks",
      bg: "0352ff",
    });
  });

  it("renders Dashboard KPI cards with Shuffle reorder and opens App Store shared-layout sheet", () => {
    const mockUser = {
      id: "u1",
      email: "daniel.brooks@gmail.com",
      username: "danielbrooks",
      full_name: "Daniel Brooks",
      is_active: true,
      preferences: {
        theme: "light" as const,
        language: "en" as const,
        currency: "USD" as const,
        avatar_style: "notionists",
        font_preset: "modern" as const,
      },
      created_at: "2026-05-01T00:00:00Z",
    };
    const mockSummary = {
      reference_month: "May 2026",
      net_worth: 49125.15,
      month_income: 7672.3,
      month_expense: 2971.71,
      savings_rate: 61,
      income_delta_pct: 11.4,
      expense_delta_pct: -5.2,
      net_worth_delta_pct: 5.2,
      trend: [
        { month: "Apr", income: 6890, expense: 3100 },
        { month: "May", income: 7672, expense: 2971 },
      ],
      breakdown: [
        { category_id: "c1", label: "Rent", value: 1450, pct: 48.8, color: "#0b0f17" },
        { category_id: "c2", label: "Dining", value: 388.45, pct: 13.1, color: "#0352ff" },
      ],
      budgets: [
        {
          id: "b1",
          user_id: "u1",
          category_id: "c2",
          category_name: "Dining",
          category_color: "#0352ff",
          name: "Dining Budget",
          amount_limit: 350,
          period: "monthly" as const,
          start_date: "2026-05-01",
          end_date: "2026-05-31",
          alert_threshold: 80,
          amount_spent: 388.45,
          remaining_balance: -38.45,
          pct_used: 110.99,
          alert_triggered: true,
          over_budget: true,
        },
      ],
      recent_transactions: [],
    };

    render(
      <MotionTooltipProvider>
        <DashboardView
          user={mockUser}
          summary={mockSummary}
          accounts={[
            {
              id: "a1",
              user_id: "u1",
              name: "Everyday Checking",
              account_type: "checking",
              currency: "USD",
              opening_balance: 2000,
              current_balance: 4820.55,
              money_in: 7530,
              money_out: -4709.45,
              is_active: true,
              recent_transactions: [],
            },
          ]}
          allTransactions={[]}
          go={vi.fn()}
          openAddTx={vi.fn()}
        />
      </MotionTooltipProvider>
    );

    expect(screen.getByText("Welcome back, Daniel")).toBeInTheDocument();
    expect(screen.getByText("61%")).toBeInTheDocument();
    expect(screen.queryByText("Shuffle")).toBeNull();
    expect(screen.queryByText("Reset")).toBeNull();

    // Click Net Worth KPI card to open App Store shared-layout sheet (js-app-store)
    fireEvent.click(screen.getByText("Net Worth"));
    expect(screen.getByText("Net worth breakdown")).toBeInTheDocument();
    expect(screen.getByText("Everyday Checking")).toBeInTheDocument();
  });

  it("renders 6-dot hover handles on Transactions fixed-grid ledger and 2-dot hover handles on Categories", () => {
    const mockUser = {
      id: "u1",
      email: "daniel.brooks@gmail.com",
      username: "danielbrooks",
      full_name: "Daniel Brooks",
      is_active: true,
      preferences: {
        theme: "light" as const,
        language: "en" as const,
        currency: "USD" as const,
      },
      created_at: "2026-05-01T00:00:00Z",
    };

    const { container: txContainer } = render(
      <MotionTooltipProvider>
        <TransactionsView
          transactions={[
            {
              id: "tx-1",
              user_id: "u1",
              account_id: "a1",
              account_name: "Everyday Checking",
              category_id: "c1",
              category_name: "Groceries",
              category_color: "#0352ff",
              amount: 84.5,
              signed_amount: -84.5,
              transaction_date: "2026-05-24",
              type: "debit",
              description: "FreshMart Market",
              reference_no: null,
              is_reconciled: true,
              created_at: "2026-05-24T10:00:00Z",
            },
          ]}
          accounts={[
            {
              id: "a1",
              user_id: "u1",
              name: "Everyday Checking",
              account_type: "checking",
              currency: "USD",
              opening_balance: 1000,
              current_balance: 915.5,
              money_in: 0,
              money_out: -84.5,
              is_active: true,
              recent_transactions: [],
            },
          ]}
          categories={[
            {
              id: "c1",
              user_id: "u1",
              parent_id: null,
              is_system: false,
              name: "Groceries",
              type: "expense",
              color: "#0352ff",
              icon: "shopping",
            },
          ]}
          currency="USD"
          externalSearch=""
          onExternalSearchChange={vi.fn()}
          onOpenAdd={vi.fn()}
          onChanged={vi.fn()}
          onDuplicate={vi.fn()}
          onDelete={vi.fn()}
          onImported={vi.fn()}
        />
      </MotionTooltipProvider>
    );

    expect(txContainer.querySelector(".tx-ledger")).not.toBeNull();
    const sixDotSvg = txContainer.querySelector('svg[data-dots="6"]');
    expect(sixDotSvg).not.toBeNull();
    expect(sixDotSvg?.querySelectorAll("circle").length).toBe(6);

    // 3-dot row menu button reveals Edit, Duplicate, Delete actions
    const threeDotSvg = txContainer.querySelector('svg[data-dots="3"]');
    expect(threeDotSvg).not.toBeNull();
    expect(threeDotSvg?.querySelectorAll("circle").length).toBe(3);
    fireEvent.click(screen.getByLabelText("Actions for FreshMart Market"));
    expect(screen.getByText("Edit transaction")).toBeInTheDocument();
    expect(screen.getByText("Duplicate")).toBeInTheDocument();
    expect(screen.getByText("Delete")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Edit transaction"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText("Auto-tag")).toBeNull();

    const onUserUpdated = vi.fn();
    const { container: settingsContainer } = render(
      <MotionTooltipProvider>
        <SettingsView
          user={mockUser}
          categories={[
            {
              id: "c1",
              user_id: "u1",
              parent_id: null,
              is_system: false,
              name: "Groceries",
              type: "expense",
              color: "#0352ff",
              icon: "shopping",
            },
            {
              id: "c2",
              user_id: "u1",
              parent_id: null,
              is_system: false,
              name: "Salary",
              type: "income",
              color: "#0b0f17",
              icon: "briefcase",
            },
          ]}
          notifications={[]}
          onUserUpdated={onUserUpdated}
          onCategoriesChanged={vi.fn()}
          onError={vi.fn()}
        />
      </MotionTooltipProvider>
    );

    fireEvent.click(screen.getByRole("tab", { name: /Categories/i }));
    const catSixDotSvg = settingsContainer.querySelector('svg[data-dots="6"]');
    expect(catSixDotSvg).not.toBeNull();
    expect(catSixDotSvg?.querySelectorAll("circle").length).toBe(6);

    // Preferences tab applies changes immediately with NO Save preferences button
    fireEvent.click(screen.getByRole("tab", { name: /Preferences/i }));
    expect(screen.queryByText("Icon Style (Line vs. 3D Icons)")).toBeNull();
    expect(screen.queryByText(/Save preferences/i)).toBeNull();
    expect(screen.getByText("Card Header Pattern")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Dark" }));
    expect(onUserUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        preferences: expect.objectContaining({ theme: "dark" }),
      })
    );

    // Verify Card Header Patterns & Card-scoped 3D Icons (forceStyle="3d-vault" | "3d-fluent")
    expect(HEADER_PATTERNS.length).toBeGreaterThanOrEqual(7);
    expect(resolveHeaderPatternCss({ theme: "light", language: "en", currency: "USD", header_pattern: "guilloche" })).toContain(
      "data:image/svg+xml"
    );
    expect(resolveHeaderPatternCss({ theme: "light", language: "en", currency: "USD", header_pattern: "none" })).toBe(
      "none"
    );

    const { container: icon3dContainer } = render(
      <div>
        <Icon name="wallet" forceStyle="3d-vault" />
        <Icon name="utensils" forceStyle="3d-fluent" />
      </div>
    );
    expect(icon3dContainer.querySelector('svg[data-icon-3d="vault"]')).not.toBeNull();
    expect(icon3dContainer.querySelector('img[data-icon-3d="fluent"]')).not.toBeNull();

    // Verify Clerk publishable key & bespoke Blue/Black zero-shadow appearance theme
    expect(CLERK_PUBLISHABLE_KEY.startsWith("pk_")).toBe(true);
    const lightClerkTheme = buildFinanceTraceClerkAppearance(false);
    const darkClerkTheme = buildFinanceTraceClerkAppearance(true);
    expect(lightClerkTheme.variables.colorPrimary).toBe("#0352ff");
    expect(lightClerkTheme.variables.colorBackground).toBe("#ffffff");
    expect(darkClerkTheme.variables.colorBackground).toBe("#0b0f17");
    expect(lightClerkTheme.elements.formButtonPrimary).toBe("ft-cl-primary-btn");
    expect(lightClerkTheme.elements.socialButtonsBlockButton).toBe("ft-cl-social-btn");

    // Verify synchronous Clerk bridge & local demo token helpers prevent race loops
    expect(hasClerkBridge()).toBe(false);
    configureClerkBridge({ getToken: async () => "mock_rs256_jwt", email: "user@example.com" });
    expect(hasClerkBridge()).toBe(true);
    configureClerkBridge(null);
    expect(hasClerkBridge()).toBe(false);
    setAccessToken("demo_tok");
    expect(hasAccessToken()).toBe(true);
    setAccessToken(null);
    expect(hasAccessToken()).toBe(false);

    // Verify client-ready Bank & Merchant Brand Logos (Uber, KFC, ING, Revolut) & AccountsView
    expect(EU_PLAID_COUNTRIES.some((c) => c.code === "PL")).toBe(false);
    expect(EU_PLAID_COUNTRIES.some((c) => c.code === "IE" && c.label === "Ireland")).toBe(true);
    expect(EU_PLAID_COUNTRIES.some((c) => c.code === "FR" && c.label === "France")).toBe(true);
    expect(resolveMerchantBrand("Uber — Airport Ride")?.id).toBe("uber");
    expect(resolveMerchantBrand("Uber Eats — Dinner")?.id).toBe("ubereats");
    expect(resolveMerchantBrand("KFC — Family Bucket")?.id).toBe("kfc");
    expect(resolveBankBrand("ING Bank")?.id).toBe("ing");
    expect(resolveBankBrand("Revolut")?.id).toBe("revolut");

    const { container: logosContainer } = render(
      <div>
        <BankLogo institutionName="ING Bank" size={36} />
        <MerchantLogo description="KFC — Family Bucket" txType="debit" size={32} />
        <MerchantLogo description="Uber — Airport Ride" txType="debit" size={32} />
      </div>
    );
    expect(logosContainer.querySelector('[data-brand-logo="ing"]')).not.toBeNull();
    expect(logosContainer.querySelector('[data-merchant-logo="kfc"]')).not.toBeNull();
    expect(logosContainer.querySelector('[data-merchant-logo="uber"]')).not.toBeNull();

    render(
      <MotionTooltipProvider>
        <AccountsView
          accounts={[
            {
              id: "pa-1",
              user_id: "u1",
              name: "ING Bank · Konto Direct EUR",
              account_type: "checking",
              currency: "EUR",
              opening_balance: 850,
              current_balance: 4250.75,
              money_in: 3500,
              money_out: -99.25,
              institution_name: "ING Bank",
              mask: "4821",
              is_plaid_linked: true,
              is_active: true,
              recent_transactions: [],
            },
          ]}
          transactions={[]}
          currency="EUR"
          language="pl"
          onChanged={vi.fn()}
          onError={vi.fn()}
        />
      </MotionTooltipProvider>
    );
    expect(screen.getByText("Connect Bank")).toBeInTheDocument();
    expect(screen.getByText("Sync Banks")).toBeInTheDocument();
    expect(screen.getByText(/ING Bank · ••4821 · Synced/)).toBeInTheDocument();
  });

  it("renders standalone DonutChart, BarChart, and LineChart SVG primitives", () => {
    const { container } = render(
      <MotionTooltipProvider>
        <div>
          <DonutChart
            data={[{ category_id: "1", label: "Rent", value: 1450, pct: 100, color: "#0b0f17" }]}
          />
          <BarChart data={[{ month: "May", income: 7000, expense: 3500 }]} />
          <LineChart
            data={[
              { month: "Apr", income: 6500, expense: 3200 },
              { month: "May", income: 7000, expense: 3500 },
            ]}
          />
        </div>
      </MotionTooltipProvider>
    );
    expect(container.querySelectorAll("svg").length).toBe(2);
    expect(screen.getByText("May")).toBeInTheDocument();
  });
});

describe("Mobile-First Architecture, matchMedia Swapping, Focus Trap & Virtualization", () => {
  function installMatchMediaMock(initialDesktop: boolean) {
    let isDesktop = initialDesktop;
    const listeners = new Set<(e: MediaQueryListEvent) => void>();

    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("768px") ? isDesktop : false,
      media: query,
      onchange: null,
      addEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.add(cb);
      },
      removeEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.delete(cb);
      },
      addListener: (cb: (e: MediaQueryListEvent) => void) => listeners.add(cb),
      removeListener: (cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb),
      dispatchEvent: () => true,
    }));

    return {
      setDesktop(next: boolean) {
        isDesktop = next;
        listeners.forEach((cb) =>
          cb({ matches: next, media: "(min-width: 768px)" } as MediaQueryListEvent)
        );
      },
      restore() {
        window.matchMedia = originalMatchMedia;
      },
    };
  }

  it("renders BottomTabBar and expandable mobile HeaderBar search on < 768px", () => {
    const mq = installMatchMediaMock(false);
    try {
      const onGo = vi.fn();
      const onSearch = vi.fn();

      render(
        <MotionTooltipProvider>
          <HeaderBar
            user={{
              id: "u1",
              username: "danielbrooks",
              email: "daniel.brooks@gmail.com",
              full_name: "Daniel Brooks",
              is_active: true,
              created_at: "2026-05-01T00:00:00Z",
              preferences: { theme: "light", language: "en", currency: "USD" },
            }}
            searchQuery=""
            onSearchChange={onSearch}
            onBell={vi.fn()}
            hasAlerts={true}
            onSelectLanguage={vi.fn()}
            onGoHome={vi.fn()}
            onGoSettings={vi.fn()}
            onLogout={vi.fn()}
          />
          <BottomTabBar route="dashboard" go={onGo} language="en" />
        </MotionTooltipProvider>
      );

      // Bottom tab bar uses semantic <nav> and aria-current="page"
      const mobileNav = screen.getByRole("navigation", { name: "Primary mobile navigation" });
      expect(mobileNav).toBeInTheDocument();
      const dashTab = screen.getByRole("button", { name: "Dashboard" });
      expect(dashTab).toHaveAttribute("aria-current", "page");
      fireEvent.click(screen.getByRole("button", { name: "Budgets" }));
      expect(onGo).toHaveBeenCalledWith("budgets");

      // Mobile header collapses search into a 44x44 toggle button & restores focus on Escape
      const searchToggle = screen.getByRole("button", { name: "Search transactions" });
      expect(searchToggle).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(searchToggle);
      expect(searchToggle).toHaveAttribute("aria-expanded", "true");

      const mobileInput = screen.getByPlaceholderText("Search transactions and categories…");
      fireEvent.change(mobileInput, { target: { value: "Uber" } });
      expect(onSearch).toHaveBeenCalledWith("Uber");

      fireEvent.keyDown(mobileInput, { key: "Escape" });
      expect(searchToggle).toHaveAttribute("aria-expanded", "false");
      expect(document.activeElement).toBe(searchToggle);
    } finally {
      mq.restore();
    }
  });

  it("swaps virtualized <MobileTransactionCardList /> and .tx-ledger via matchMedia", async () => {
    const mq = installMatchMediaMock(false);
    try {
      const manyTx = Array.from({ length: 80 }, (_, idx) => ({
        id: `virt-tx-${idx}`,
        account_id: "a1",
        account_name: "Everyday Checking",
        category_id: "c1",
        category_name: "Dining",
        category_color: "#0352ff",
        user_id: "u1",
        amount: 24.5,
        signed_amount: -24.5,
        transaction_date: "2026-05-20",
        type: "debit" as const,
        description: `Coffee Order #${idx + 1}`,
        reference_no: null,
        created_at: "2026-05-20T00:00:00Z",
        is_reconciled: true,
      }));

      const listSpy = vi.spyOn(
        await import("../api/client").then((m) => m.api),
        "listTransactions"
      ).mockResolvedValue({
        transactions: manyTx,
        total: manyTx.length,
        page: 1,
        limit: 80,
        total_in: "0.00",
        total_out: "-1960.00",
      });

      const { container } = render(
        <MotionTooltipProvider>
          <TransactionsView
            transactions={manyTx}
            accounts={[
              {
                id: "a1",
                user_id: "u1",
                name: "Everyday Checking",
                account_type: "checking",
                currency: "USD",
                opening_balance: 1000,
                current_balance: 1000,
                money_in: 0,
                money_out: 0,
                is_active: true,
                recent_transactions: [],
              },
            ]}
            categories={[
              {
                id: "c1",
                user_id: "u1",
                parent_id: null,
                name: "Dining",
                type: "expense",
                color: "#0352ff",
                icon: "utensils",
                is_system: true,
              },
            ]}
            currency="USD"
            externalSearch=""
            onExternalSearchChange={vi.fn()}
            onOpenAdd={vi.fn()}
            onChanged={vi.fn()}
            onDuplicate={vi.fn()}
            onDelete={vi.fn()}
            onImported={vi.fn()}
          />
        </MotionTooltipProvider>
      );

      // Mobile (< 768px): mounts semantic <article> cards with DOM virtualization (< 30 of 80 mounted)
      const mobileList = await screen.findByTestId("mobile-tx-card-list");
      expect(mobileList).toHaveAttribute("data-virtualized", "true");
      expect(container.querySelector(".tx-ledger")).toBeNull();
      const mountedCards = mobileList.querySelectorAll("article.tx-mobile-card");
      expect(mountedCards.length).toBeGreaterThan(0);
      expect(mountedCards.length).toBeLessThan(30);

      // Crossing 768px via matchMedia event swaps cleanly to desktop .tx-ledger table
      act(() => {
        mq.setDesktop(true);
      });
      expect(container.querySelector(".tx-ledger")).not.toBeNull();
      expect(screen.queryByTestId("mobile-tx-card-list")).toBeNull();
      listSpy.mockRestore();
    } finally {
      mq.restore();
    }
  });

  it("traps Tab cycling inside MorphEditButton dialog and restores focus on Escape", () => {
    render(
      <MotionTooltipProvider>
        <MorphEditButton morphId="trap-test" title="Edit Vault Item" tooltip="Open trap dialog">
          {(close) => (
            <div>
              <input aria-label="First field" />
              <button type="button" onClick={close}>
                Save Item
              </button>
            </div>
          )}
        </MorphEditButton>
      </MotionTooltipProvider>
    );

    const trigger = screen.getByRole("button", { name: "Open trap dialog" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Edit Vault Item" });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    const closeBtn = screen.getByRole("button", { name: "Close editor" });
    const saveBtn = screen.getByRole("button", { name: "Save Item" });

    // Tab from last focusable wraps back to first focusable inside dialog
    saveBtn.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from first focusable wraps to last focusable inside dialog
    closeBtn.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(saveBtn);

    // Escape closes dialog and restores focus to trigger
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
  });
});
