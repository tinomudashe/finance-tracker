export type RouteId =
  | "dashboard"
  | "transactions"
  | "accounts"
  | "budgets"
  | "reports"
  | "settings";

export type FontPreset = "modern" | "heritage" | "fintech";
export type IconStyle = "line" | "3d-vault" | "3d-fluent";

export interface Preferences {
  theme: "light" | "dark" | "system";
  language: "en" | "pl" | "fr";
  currency: "USD" | "EUR" | "GBP";
  avatar_style?: string;
  avatar_seed?: string | null;
  avatar_bg?: string;
  custom_avatar_url?: string | null;
  font_preset?: FontPreset;
  card_wallpaper?: string;
  custom_wallpaper_url?: string | null;
  header_pattern?: string;
  custom_header_pattern_url?: string | null;
  icon_style?: IconStyle;
}

export interface User {
  id: string;
  email: string;
  username: string | null;
  full_name: string | null;
  is_active: boolean;
  preferences: Preferences;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export type AccountType = "checking" | "savings" | "credit" | "investment" | "cash";

export interface AccountMiniTx {
  id: string;
  transaction_date: string;
  description: string | null;
  type: string;
  amount: string | number;
  signed_amount: string | number;
}

export interface Account {
  id: string;
  user_id: string;
  name: string;
  account_type: AccountType;
  currency: string;
  opening_balance: string | number;
  current_balance: string | number;
  money_in: string | number;
  money_out: string | number;
  institution_name?: string | null;
  institution_logo_url?: string | null;
  mask?: string | null;
  is_plaid_linked?: boolean;
  is_active: boolean;
  recent_transactions: AccountMiniTx[];
}

export interface PlaidItem {
  id: string;
  item_id: string;
  institution_id: string | null;
  institution_name: string | null;
  institution_logo_url?: string | null;
  country_codes: string;
  status: string;
  account_count: number;
  last_synced_at: string | null;
  created_at: string;
}

export interface PlaidStatusResponse {
  configured: boolean;
  environment: string;
  country_codes: string[];
  redirect_uri_configured: boolean;
  items: PlaidItem[];
}

export interface PlaidLinkTokenResponse {
  link_token: string;
  expiration?: string | null;
  environment: string;
  country_codes: string[];
  oauth_redirect_missing?: boolean;
}

export interface PlaidSyncResponse {
  item: PlaidItem;
  accounts_linked: number;
  transactions_added: number;
  transactions_modified: number;
  transactions_removed: number;
  status_note?: string | null;
}

export type CategoryType = "income" | "expense" | "transfer";

export interface Category {
  id: string;
  user_id: string;
  parent_id: string | null;
  name: string;
  type: CategoryType;
  color: string;
  icon: string | null;
  is_system: boolean;
}

export type TxType = "debit" | "credit" | "transfer";

export interface Transaction {
  id: string;
  account_id: string;
  account_name: string;
  account_institution_name?: string | null;
  account_logo_url?: string | null;
  category_id: string;
  category_name: string;
  category_color: string;
  category_icon?: string | null;
  user_id: string;
  amount: string | number;
  signed_amount: string | number;
  transaction_date: string;
  type: TxType;
  description: string | null;
  merchant_name?: string | null;
  merchant_logo_url?: string | null;
  reference_no: string | null;
  is_reconciled: boolean;
  created_at: string;
}

export interface PaginatedTransactions {
  transactions: Transaction[];
  total: number;
  page: number;
  limit: number;
  total_in: string | number;
  total_out: string | number;
}

export interface BudgetUtilization {
  id: string;
  user_id: string;
  category_id: string;
  category_name: string;
  category_color: string;
  name: string;
  amount_limit: string | number;
  period: "weekly" | "monthly" | "yearly";
  start_date: string;
  end_date: string;
  alert_threshold: string | number;
  amount_spent: string | number;
  remaining_balance: string | number;
  pct_used: string | number;
  alert_triggered: boolean;
  over_budget: boolean;
}

export interface TrendPoint {
  month: string;
  income: string | number;
  expense: string | number;
}

export interface CategoryBreakdownItem {
  category_id: string;
  label: string;
  value: string | number;
  pct: number;
  color: string;
}

export interface DashboardSummary {
  reference_month: string;
  net_worth: string | number;
  month_income: string | number;
  month_expense: string | number;
  savings_rate: number;
  income_delta_pct: number;
  expense_delta_pct: number;
  net_worth_delta_pct: number;
  trend: TrendPoint[];
  breakdown: CategoryBreakdownItem[];
  budgets: BudgetUtilization[];
  recent_transactions: Transaction[];
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  time: string;
  kind: "warn" | "pos" | "info";
}

export interface ReportAnalyticsSummary {
  period_label: string;
  start_date: string;
  end_date: string;
  total_income: string | number;
  total_expense: string | number;
  net_savings: string | number;
  transaction_count: number;
  trend: TrendPoint[];
  breakdown: CategoryBreakdownItem[];
}

export interface ReportRecord {
  id: string;
  user_id: string;
  title: string;
  report_type: string;
  period_start: string;
  period_end: string;
  status: string;
  generated_at: string | null;
  created_at: string;
}

export interface CSVPreviewRow {
  row_number: number;
  transaction_date: string;
  description: string;
  amount: string | number;
  type: TxType;
  suggested_category_id: string | null;
  suggested_category_name: string | null;
  is_duplicate: boolean;
}

export interface CSVImportPreviewResponse {
  columns: string[];
  detected_mapping: Record<string, string>;
  sample_rows: CSVPreviewRow[];
  total_rows: number;
}

export type ReceiptLocale = "pl" | "en";

export interface ReceiptBox {
  text: string;
  bbox: [number, number, number, number] | number[];
  ocr_conf: number;
  pred_label: "OTHER" | "COMPANY" | "DATE" | "ADDRESS" | "TOTAL" | string;
  pred_prob: number;
  probs: Record<string, number>;
}

export interface ReceiptConfidences {
  company: number | null;
  date: number | null;
  address: number | null;
  total: number | null;
}

export interface ReceiptHealthResponse {
  status: "ok" | "warming" | "offline";
  device: string | null;
  models: Record<string, { model_type?: string; meta?: Record<string, unknown> }>;
  latency_ms: number | null;
  detail?: string | null;
}

export interface ReceiptExtractResponse {
  company: string | null;
  date: string | null;
  address: string | null;
  total: string | null;
  confidences: ReceiptConfidences;
  locale: ReceiptLocale | string;
  model_type: string | null;
  image_size: [number, number] | number[];
  boxes: ReceiptBox[];
  suggested_category_id: string | null;
  suggested_category_name: string | null;
}

export interface SavedReceiptScan {
  id: string;
  scannedAt: string;
  fileName: string;
  thumbnailDataUrl: string | null;
  edited: {
    company: string;
    date: string;
    address: string;
    total: string;
  };
  result: ReceiptExtractResponse;
}
