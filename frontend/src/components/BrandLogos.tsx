import { useState } from "react";
import type { AccountType, TxType } from "../types";
import { Icon } from "./Icons";

export interface BrandDefinition {
  id: string;
  name: string;
  keywords: string[];
  domain: string;
  monogram: string;
}

/**
 * Curated directory of 45+ European, Polish, French, German, Dutch, Spanish,
 * Irish, UK, and North American financial institutions.
 */
export const BANK_BRAND_DIRECTORY: BrandDefinition[] = [
  { id: "ing", name: "ING", keywords: ["ing bank", "ing "], domain: "ing.com", monogram: "ING" },
  { id: "pkobp", name: "PKO Bank Polski", keywords: ["pko", "ipko"], domain: "pkobp.pl", monogram: "PKO" },
  { id: "mbank", name: "mBank", keywords: ["mbank"], domain: "mbank.pl", monogram: "mB" },
  { id: "santander", name: "Santander", keywords: ["santander"], domain: "santander.com", monogram: "SAN" },
  { id: "pekao", name: "Bank Pekao", keywords: ["pekao"], domain: "pekao.com.pl", monogram: "PEK" },
  { id: "millennium", name: "Bank Millennium", keywords: ["millennium"], domain: "bankmillennium.pl", monogram: "MIL" },
  { id: "alior", name: "Alior Bank", keywords: ["alior"], domain: "aliorbank.pl", monogram: "ALI" },
  { id: "revolut", name: "Revolut", keywords: ["revolut"], domain: "revolut.com", monogram: "REV" },
  { id: "wise", name: "Wise", keywords: ["wise", "transferwise"], domain: "wise.com", monogram: "W" },
  { id: "n26", name: "N26", keywords: ["n26"], domain: "n26.com", monogram: "N26" },
  { id: "bnp", name: "BNP Paribas", keywords: ["bnp", "paribas"], domain: "bnpparibas.com", monogram: "BNP" },
  { id: "socgen", name: "Société Générale", keywords: ["societe generale", "société générale", "sg "], domain: "societegenerale.com", monogram: "SG" },
  { id: "creditagricole", name: "Crédit Agricole", keywords: ["credit agricole", "crédit agricole"], domain: "credit-agricole.com", monogram: "CA" },
  { id: "bourso", name: "BoursoBank", keywords: ["bourso", "boursorama"], domain: "boursobank.com", monogram: "BB" },
  { id: "deutsche", name: "Deutsche Bank", keywords: ["deutsche bank"], domain: "db.com", monogram: "DB" },
  { id: "commerzbank", name: "Commerzbank", keywords: ["commerzbank"], domain: "commerzbank.de", monogram: "CB" },
  { id: "sparkasse", name: "Sparkasse", keywords: ["sparkasse"], domain: "sparkasse.de", monogram: "SPK" },
  { id: "abnamro", name: "ABN AMRO", keywords: ["abn amro", "abnamro"], domain: "abnamro.nl", monogram: "ABN" },
  { id: "rabobank", name: "Rabobank", keywords: ["rabobank"], domain: "rabobank.nl", monogram: "RAB" },
  { id: "bunq", name: "bunq", keywords: ["bunq"], domain: "bunq.com", monogram: "bq" },
  { id: "bbva", name: "BBVA", keywords: ["bbva"], domain: "bbva.com", monogram: "BBVA" },
  { id: "caixabank", name: "CaixaBank", keywords: ["caixabank", "la caixa"], domain: "caixabank.es", monogram: "CX" },
  { id: "aib", name: "AIB", keywords: ["allied irish", "aib"], domain: "aib.ie", monogram: "AIB" },
  { id: "boi", name: "Bank of Ireland", keywords: ["bank of ireland"], domain: "bankofireland.com", monogram: "BOI" },
  { id: "unicredit", name: "UniCredit", keywords: ["unicredit"], domain: "unicreditgroup.eu", monogram: "UC" },
  { id: "intesa", name: "Intesa Sanpaolo", keywords: ["intesa"], domain: "intesasanpaolo.com", monogram: "ISP" },
  { id: "hsbc", name: "HSBC", keywords: ["hsbc"], domain: "hsbc.com", monogram: "HSBC" },
  { id: "barclays", name: "Barclays", keywords: ["barclays"], domain: "barclays.co.uk", monogram: "BAR" },
  { id: "monzo", name: "Monzo", keywords: ["monzo"], domain: "monzo.com", monogram: "M" },
  { id: "starling", name: "Starling Bank", keywords: ["starling"], domain: "starlingbank.com", monogram: "S" },
  { id: "lloyds", name: "Lloyds Bank", keywords: ["lloyds"], domain: "lloydsbank.com", monogram: "LB" },
  { id: "natwest", name: "NatWest", keywords: ["natwest"], domain: "natwest.com", monogram: "NW" },
  { id: "chase", name: "Chase", keywords: ["chase", "jpmorgan"], domain: "chase.com", monogram: "CH" },
  { id: "bofa", name: "Bank of America", keywords: ["bank of america", "bofa"], domain: "bankofamerica.com", monogram: "BOA" },
  { id: "citi", name: "Citi", keywords: ["citibank", "citi "], domain: "citi.com", monogram: "CITI" },
  { id: "capitalone", name: "Capital One", keywords: ["capital one"], domain: "capitalone.com", monogram: "C1" },
  { id: "amex", name: "American Express", keywords: ["american express", "amex"], domain: "americanexpress.com", monogram: "AMEX" },
  { id: "wells", name: "Wells Fargo", keywords: ["wells fargo"], domain: "wellsfargo.com", monogram: "WF" },
  { id: "fidelity", name: "Fidelity", keywords: ["fidelity"], domain: "fidelity.com", monogram: "FID" },
  { id: "schwab", name: "Charles Schwab", keywords: ["schwab"], domain: "schwab.com", monogram: "CS" },
  { id: "vanguard", name: "Vanguard", keywords: ["vanguard"], domain: "vanguard.com", monogram: "VG" },
];

/**
 * Curated directory of 70+ everyday merchants (food, ride-share, groceries,
 * retail, airlines, fuel, telecom, subscriptions, and payment platforms).
 * Ordered from most specific ("uber eats") to general ("uber").
 */
export const MERCHANT_BRAND_DIRECTORY: BrandDefinition[] = [
  // Food, Fast Food & Coffee
  { id: "ubereats", name: "Uber Eats", keywords: ["uber eats", "ubereats"], domain: "ubereats.com", monogram: "UE" },
  { id: "kfc", name: "KFC", keywords: ["kfc", "kentucky fried"], domain: "kfc.com", monogram: "KFC" },
  { id: "mcdonalds", name: "McDonald's", keywords: ["mcdonald", "mcdonalds", "mc donald"], domain: "mcdonalds.com", monogram: "M" },
  { id: "burgerking", name: "Burger King", keywords: ["burger king"], domain: "bk.com", monogram: "BK" },
  { id: "starbucks", name: "Starbucks", keywords: ["starbucks"], domain: "starbucks.com", monogram: "SB" },
  { id: "costa", name: "Costa Coffee", keywords: ["costa coffee", "costa "], domain: "costa.co.uk", monogram: "CC" },
  { id: "subway", name: "Subway", keywords: ["subway"], domain: "subway.com", monogram: "SUB" },
  { id: "dominos", name: "Domino's", keywords: ["domino's", "dominos"], domain: "dominos.com", monogram: "DP" },
  { id: "pizzahut", name: "Pizza Hut", keywords: ["pizza hut"], domain: "pizzahut.com", monogram: "PH" },
  { id: "wolt", name: "Wolt", keywords: ["wolt"], domain: "wolt.com", monogram: "W" },
  { id: "glovo", name: "Glovo", keywords: ["glovo"], domain: "glovoapp.com", monogram: "G" },
  { id: "pyszne", name: "Pyszne.pl", keywords: ["pyszne", "just eat", "takeaway"], domain: "pyszne.pl", monogram: "PY" },
  { id: "deliveroo", name: "Deliveroo", keywords: ["deliveroo"], domain: "deliveroo.co.uk", monogram: "DR" },
  { id: "doordash", name: "DoorDash", keywords: ["doordash"], domain: "doordash.com", monogram: "DD" },
  { id: "chipotle", name: "Chipotle", keywords: ["chipotle"], domain: "chipotle.com", monogram: "CMG" },

  // Ride-share, Fuel & Travel
  { id: "uber", name: "Uber", keywords: ["uber"], domain: "uber.com", monogram: "U" },
  { id: "bolt", name: "Bolt", keywords: ["bolt"], domain: "bolt.eu", monogram: "B" },
  { id: "freenow", name: "FREENOW", keywords: ["free now", "freenow"], domain: "free-now.com", monogram: "FN" },
  { id: "lyft", name: "Lyft", keywords: ["lyft"], domain: "lyft.com", monogram: "LY" },
  { id: "shell", name: "Shell", keywords: ["shell"], domain: "shell.com", monogram: "SH" },
  { id: "orlen", name: "ORLEN", keywords: ["orlen"], domain: "orlen.pl", monogram: "ORL" },
  { id: "bp", name: "BP", keywords: ["bp station", "bp fuel", "bp "], domain: "bp.com", monogram: "BP" },
  { id: "circlek", name: "Circle K", keywords: ["circle k"], domain: "circlek.com", monogram: "CK" },
  { id: "ryanair", name: "Ryanair", keywords: ["ryanair"], domain: "ryanair.com", monogram: "FR" },
  { id: "wizzair", name: "Wizz Air", keywords: ["wizz air", "wizzair"], domain: "wizzair.com", monogram: "W6" },
  { id: "lot", name: "LOT Polish Airlines", keywords: ["lot polish", "lot airlines"], domain: "lot.com", monogram: "LOT" },
  { id: "lufthansa", name: "Lufthansa", keywords: ["lufthansa"], domain: "lufthansa.com", monogram: "LH" },
  { id: "airbnb", name: "Airbnb", keywords: ["airbnb"], domain: "airbnb.com", monogram: "AB" },
  { id: "booking", name: "Booking.com", keywords: ["booking.com", "booking "], domain: "booking.com", monogram: "B." },
  { id: "pkp", name: "PKP Intercity", keywords: ["pkp", "intercity"], domain: "intercity.pl", monogram: "PKP" },

  // Supermarkets, Groceries & Retail
  { id: "biedronka", name: "Biedronka", keywords: ["biedronka"], domain: "biedronka.pl", monogram: "BD" },
  { id: "lidl", name: "Lidl", keywords: ["lidl"], domain: "lidl.com", monogram: "LI" },
  { id: "aldi", name: "Aldi", keywords: ["aldi"], domain: "aldi.com", monogram: "AL" },
  { id: "carrefour", name: "Carrefour", keywords: ["carrefour"], domain: "carrefour.com", monogram: "CF" },
  { id: "auchan", name: "Auchan", keywords: ["auchan"], domain: "auchan.fr", monogram: "AU" },
  { id: "zabka", name: "Żabka", keywords: ["żabka", "zabka"], domain: "zabka.pl", monogram: "Ż" },
  { id: "kaufland", name: "Kaufland", keywords: ["kaufland"], domain: "kaufland.com", monogram: "KL" },
  { id: "tesco", name: "Tesco", keywords: ["tesco"], domain: "tesco.com", monogram: "TS" },
  { id: "wholefoods", name: "Whole Foods", keywords: ["whole foods"], domain: "wholefoodsmarket.com", monogram: "WF" },
  { id: "walmart", name: "Walmart", keywords: ["walmart"], domain: "walmart.com", monogram: "WM" },
  { id: "target", name: "Target", keywords: ["target"], domain: "target.com", monogram: "TG" },
  { id: "costco", name: "Costco", keywords: ["costco"], domain: "costco.com", monogram: "CO" },
  { id: "amazon", name: "Amazon", keywords: ["amazon", "amzn"], domain: "amazon.com", monogram: "AMZ" },
  { id: "allegro", name: "Allegro", keywords: ["allegro"], domain: "allegro.pl", monogram: "ALG" },
  { id: "ikea", name: "IKEA", keywords: ["ikea"], domain: "ikea.com", monogram: "IK" },
  { id: "zara", name: "Zara", keywords: ["zara"], domain: "zara.com", monogram: "ZR" },
  { id: "hm", name: "H&M", keywords: ["h&m"], domain: "hm.com", monogram: "H&M" },
  { id: "nike", name: "Nike", keywords: ["nike"], domain: "nike.com", monogram: "NK" },
  { id: "adidas", name: "Adidas", keywords: ["adidas"], domain: "adidas.com", monogram: "AD" },
  { id: "rossmann", name: "Rossmann", keywords: ["rossmann"], domain: "rossmann.pl", monogram: "RM" },
  { id: "sephora", name: "Sephora", keywords: ["sephora"], domain: "sephora.com", monogram: "SP" },
  { id: "decathlon", name: "Decathlon", keywords: ["decathlon"], domain: "decathlon.com", monogram: "DC" },

  // Subscriptions, Tech, Telecom & Payments
  { id: "netflix", name: "Netflix", keywords: ["netflix"], domain: "netflix.com", monogram: "N" },
  { id: "spotify", name: "Spotify", keywords: ["spotify"], domain: "spotify.com", monogram: "SP" },
  { id: "apple", name: "Apple", keywords: ["apple", "icloud", "app store"], domain: "apple.com", monogram: "AP" },
  { id: "youtube", name: "YouTube", keywords: ["youtube"], domain: "youtube.com", monogram: "YT" },
  { id: "disney", name: "Disney+", keywords: ["disney"], domain: "disneyplus.com", monogram: "D+" },
  { id: "google", name: "Google", keywords: ["google"], domain: "google.com", monogram: "G" },
  { id: "microsoft", name: "Microsoft", keywords: ["microsoft", "xbox"], domain: "microsoft.com", monogram: "MS" },
  { id: "openai", name: "OpenAI", keywords: ["openai", "chatgpt"], domain: "openai.com", monogram: "AI" },
  { id: "adobe", name: "Adobe", keywords: ["adobe"], domain: "adobe.com", monogram: "AD" },
  { id: "steam", name: "Steam", keywords: ["steam"], domain: "steampowered.com", monogram: "ST" },
  { id: "playstation", name: "PlayStation", keywords: ["playstation", "psn"], domain: "playstation.com", monogram: "PS" },
  { id: "orange", name: "Orange", keywords: ["orange"], domain: "orange.com", monogram: "OR" },
  { id: "tmobile", name: "T-Mobile", keywords: ["t-mobile", "tmobile"], domain: "t-mobile.com", monogram: "T" },
  { id: "play", name: "Play", keywords: ["play mobile", "p4 sp"], domain: "play.pl", monogram: "PL" },
  { id: "vodafone", name: "Vodafone", keywords: ["vodafone"], domain: "vodafone.com", monogram: "VF" },
  { id: "stripe", name: "Stripe", keywords: ["stripe"], domain: "stripe.com", monogram: "S" },
  { id: "paypal", name: "PayPal", keywords: ["paypal"], domain: "paypal.com", monogram: "PP" },
  { id: "klarna", name: "Klarna", keywords: ["klarna"], domain: "klarna.com", monogram: "K." },
  { id: "revolut-pay", name: "Revolut", keywords: ["revolut"], domain: "revolut.com", monogram: "R" },
  { id: "wise-pay", name: "Wise", keywords: ["wise"], domain: "wise.com", monogram: "W" },
];

function buildDomainIconUrl(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}

export function resolveBankBrand(
  institutionName?: string | null,
  accountName?: string | null
): BrandDefinition | null {
  const haystack = ` ${(institutionName || "")} ${(accountName || "")} `.toLowerCase();
  if (!haystack.trim()) return null;
  for (const entry of BANK_BRAND_DIRECTORY) {
    if (entry.keywords.some((kw) => haystack.includes(kw))) {
      return entry;
    }
  }
  return null;
}

export function resolveMerchantBrand(
  description?: string | null,
  merchantName?: string | null
): BrandDefinition | null {
  const haystack = ` ${(merchantName || "")} ${(description || "")} `.toLowerCase();
  if (!haystack.trim()) return null;
  for (const entry of MERCHANT_BRAND_DIRECTORY) {
    if (entry.keywords.some((kw) => haystack.includes(kw))) {
      return entry;
    }
  }
  return null;
}

const ACCOUNT_FALLBACK_ICON: Record<AccountType, string> = {
  checking: "building",
  savings: "piggy",
  investment: "trendUp",
  credit: "card",
  cash: "cash",
};

export function BankLogo({
  institutionName,
  accountName,
  logoUrl,
  accountType = "checking",
  size = 32,
}: {
  institutionName?: string | null;
  accountName?: string | null;
  logoUrl?: string | null;
  accountType?: AccountType;
  size?: number;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const matched = resolveBankBrand(institutionName, accountName);
  const resolvedSrc = !imgFailed
    ? logoUrl || (matched ? buildDomainIconUrl(matched.domain) : null)
    : null;

  if (resolvedSrc) {
    return (
      <span
        className="brand-badge"
        style={{ width: size, height: size }}
        title={institutionName || matched?.name || accountName || "Bank"}
        data-brand-logo={matched?.id || "custom-bank"}
      >
        <img
          src={resolvedSrc}
          alt={institutionName || matched?.name || accountName || "Bank"}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  if (matched) {
    return (
      <span
        className="brand-badge brand-badge--monogram"
        style={{
          width: size,
          height: size,
          fontSize: Math.max(9, Math.round(size * 0.32)),
        }}
        title={matched.name}
        data-brand-logo={matched.id}
      >
        {matched.monogram}
      </span>
    );
  }

  return (
    <span
      className="brand-badge brand-badge--icon"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
    >
      <Icon name={ACCOUNT_FALLBACK_ICON[accountType] || "building"} />
    </span>
  );
}

export function MerchantLogo({
  description,
  merchantName,
  logoUrl,
  categoryIcon,
  txType = "debit",
  size = 32,
}: {
  description?: string | null;
  merchantName?: string | null;
  logoUrl?: string | null;
  categoryIcon?: string | null;
  txType?: TxType;
  size?: number;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const matched = resolveMerchantBrand(description, merchantName);
  const resolvedSrc = !imgFailed
    ? logoUrl || (matched ? buildDomainIconUrl(matched.domain) : null)
    : null;

  if (resolvedSrc) {
    return (
      <span
        className="brand-badge"
        style={{ width: size, height: size }}
        title={matched?.name || merchantName || description || "Merchant"}
        data-merchant-logo={matched?.id || "custom-merchant"}
      >
        <img
          src={resolvedSrc}
          alt={matched?.name || merchantName || description || "Merchant"}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  if (matched) {
    return (
      <span
        className="brand-badge brand-badge--monogram"
        style={{
          width: size,
          height: size,
          fontSize: Math.max(9, Math.round(size * 0.32)),
        }}
        title={matched.name}
        data-merchant-logo={matched.id}
      >
        {matched.monogram}
      </span>
    );
  }

  const fallbackIcon =
    categoryIcon ||
    (txType === "credit" ? "trendUp" : txType === "transfer" ? "arrowR" : "shopping");
  const isPositive = txType === "credit";

  return (
    <span
      className={"brand-badge brand-badge--icon" + (isPositive ? " brand-badge--blue" : "")}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.48) }}
    >
      <Icon name={fallbackIcon} />
    </span>
  );
}
