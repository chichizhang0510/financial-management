import { lookupMerchantTag, merchantHaystack, type MerchantTag } from "./merchant-tag";

export const SPEND_CATEGORIES = [
  "housing",
  "utilities",
  "groceries",
  "dining",
  "transport",
  "travel",
  "subscriptions",
  "shopping",
  "clothing",
  "home",
  "personal_care",
  "education",
  "entertainment",
  "medical",
  "people",
  "other",
  "unconfirmed",
] as const;

export const NON_SPEND_CATEGORIES = [
  "income",
  "transfer",
  "credit_card_payment",
  "savings_transfer",
] as const;

export const ALL_CATEGORIES = [...SPEND_CATEGORIES, ...NON_SPEND_CATEGORIES] as const;

/**
 * "unconfirmed" is the system's own bucket for spend it could not identify yet.
 * It counts toward spend totals, but a model may never choose it.
 */
export const UNCONFIRMED = "unconfirmed" as const;

/** Categories a classification model may return. */
export const MODEL_CATEGORIES = ALL_CATEGORIES.filter((category) => category !== UNCONFIRMED);

export type SpendCategory = (typeof SPEND_CATEGORIES)[number];
export type NonSpendCategory = (typeof NON_SPEND_CATEGORIES)[number];
export type Category = SpendCategory | NonSpendCategory;

export function isSpendCategory(category: string): category is SpendCategory {
  return (SPEND_CATEGORIES as readonly string[]).includes(category);
}

export function isCategory(value: string): value is Category {
  return (ALL_CATEGORIES as readonly string[]).includes(value);
}

const BANK_OP_RULES: Array<{ category: Category; needles: string[] }> = [
  {
    category: "credit_card_payment",
    // "PAYMENT FROM CHK/SAV ####" is the card side of paying the card from checking or savings.
    needles: ["PAYMENT THANK YOU", "CREDIT CARD BILL", "MOBILE BANKING PAYMENT TO CRD", "PAYMENT FROM CHK", "PAYMENT FROM SAV"],
  },
  { category: "savings_transfer", needles: ["TRANSFER TO SAV", "KEEP THE CHANGE", "SAVINGS TRANSFER"] },
  { category: "income", needles: ["PAYROLL", "DIRECT DEP", "DIRECT DEPOSIT", "DES:PAYROLL", "CASHREWARD", "CASH REWARDS"] },
  // Zelle to or from a person is real spending (rent, split bills); money back offsets it.
  // Transfers between the operator's own accounts stay "transfer" and never count.
  { category: "people", needles: ["ZELLE"] },
  { category: "transfer", needles: ["WIRE TYPE", "ONLINE BANKING TRANSFER", "TRANSFER", "WITHDRWL", "WITHDRAWAL"] },
];

const MERCHANT_RULES: Array<{ category: Category; needles: string[] }> = [
  {
    category: "subscriptions",
    needles: [
      "NETFLIX",
      "SPOTIFY",
      "APPLE.COM/BILL",
      "AMAZON PRIME",
      "AMAZON GROCERY SUBSCR",
      "YOUTUBE PREMIUM",
      "YOUTUBE",
      "CURSOR",
      "GOOGLE ONE",
      "OPENAI",
      "CHATGPT",
      "CLAUDE.AI",
      "ANTHROPIC",
      "ZOOM",
      "LINKEDIN",
      "VISIBLE",
      "FLOW FITNESS",
      "ICLOUD",
      "ADOBE",
      "DROPBOX",
      "GITHUB",
      "MICROSOFT 365",
      "HULU",
      "DISNEY+",
      "HBO",
      "AWS",
    ],
  },
  {
    category: "education",
    needles: ["COURSERA", "UDEMY", "CHEGG", "TUITION", "UW BOOKSTORE", "ANITABORG", "ANITA BORG"],
  },
  {
    category: "entertainment",
    needles: ["AMC", "REGAL", "CINEMA", "MOVIE", "TICKETMASTER", "STEAM", "PLAYSTATION", "NINTENDO", "CONCERT"],
  },
  {
    category: "medical",
    needles: [
      "UW MEDICINE",
      "HARBORVIEW",
      "KAISER",
      "CVS",
      "WALGREENS",
      "RITE AID",
      "PHARMACY",
      "HOSPITAL",
      "CLINIC",
      "DENTAL",
      "DENTIST",
      "OPTICAL",
      "VISION",
      "URGENT CARE",
    ],
  },
  {
    category: "groceries",
    needles: ["SAFEWAY", "H MART", "H-MART", "HMART", "QFC", "TRADER JOE", "WHOLE FOODS", "GROCERY", "WEEE"],
  },
  {
    category: "dining",
    needles: [
      "UBER EATS",
      "DOORDASH",
      "STARBUCKS",
      "RESTAURANT",
      "CAFE",
      "COFFEE",
      "BITE AND BENTO",
      "BENTO",
      "FANTUAN",
      "HUNGRYPANDA",
      "HUNGRY PANDA",
      "TST*",
      "CANTEEN",
      "VENDING",
      "NITRO",
    ],
  },
  { category: "transport", needles: ["UBER", "LYFT", "ORCA", "ORC*", "CHEVRON", "SHELL OIL", "EXXON", "BP#"] },
  { category: "housing", needles: ["RENT"] },
  {
    category: "utilities",
    needles: ["COMCAST", "XFINITY", "PUGET SOUND ENERGY", "SEATTLE CITY LIGHT", "GUARDIAN WATER", "WATER AND POWER"],
  },
  {
    category: "shopping",
    needles: ["UNIQLO", "AMAZON MKTPLACE", "AMAZON MKTPL", "AMAZON.COM", "AMZN.COM", "WALMART", "NORDSTROM", "TARGET"],
  },
];

/** Short needles must match a whole word: "RENT" must not hit RENTON, PARENT or CURRENT. */
const WHOLE_WORD_NEEDLES = new Set(["RENT"]);

function needleMatches(hay: string, needle: string): boolean {
  if (!WHOLE_WORD_NEEDLES.has(needle)) return hay.includes(needle);
  return new RegExp(`(^|[^A-Z])${needle}([^A-Z]|$)`).test(hay);
}

function firstNeedleMatch(hay: string, rules: Array<{ category: Category; needles: string[] }>): Category {
  for (const rule of rules) {
    if (rule.needles.some((needle) => needleMatches(hay, needle))) return rule.category;
  }
  return "other";
}

export function classifyBankDescription(name: string): Category {
  return firstNeedleMatch(name.toUpperCase(), BANK_OP_RULES);
}

export function classifyMerchantDescription(name: string): Category {
  return firstNeedleMatch(name.toUpperCase(), MERCHANT_RULES);
}

export function classifyByRules(input: {
  name: string;
  merchantName?: string | null;
  pfcPrimary?: string | null;
  pfcDetailed?: string | null;
}): Category {
  const hay = merchantHaystack(input.name, input.merchantName);
  const bankOp = classifyBankDescription(hay);
  if (bankOp !== "other") return bankOp;
  const merchant = classifyMerchantDescription(hay);
  if (merchant !== "other") return merchant;
  return mapPlaidPfc(input.pfcPrimary, input.pfcDetailed);
}

export function classifyTransaction(input: {
  name: string;
  merchantName?: string | null;
  pfcPrimary?: string | null;
  pfcDetailed?: string | null;
  tags?: MerchantTag[];
}): Category {
  const hay = merchantHaystack(input.name, input.merchantName);
  const tags = input.tags ?? [];
  const userTag = lookupMerchantTag(hay, tags, "user");
  if (userTag) return userTag.category;

  const fromRules = classifyByRules(input);
  if (fromRules !== "other") return fromRules;

  const agentTag = lookupMerchantTag(hay, tags, "agent");
  if (agentTag) return agentTag.category;
  return "other";
}

export function mapPlaidPfc(primary: string | null | undefined, detailed?: string | null): Category {
  const p = (primary ?? "").toUpperCase();
  const d = (detailed ?? "").toUpperCase();

  if (p === "INCOME") return "income";
  if (p === "TRANSFER_IN" || p === "TRANSFER_OUT") {
    if (d.includes("SAVINGS") || d.includes("INVESTMENT")) return "savings_transfer";
    return "transfer";
  }
  if (p === "LOAN_PAYMENTS") {
    if (d.includes("CREDIT_CARD")) return "credit_card_payment";
    return "transfer";
  }
  if (p === "RENT_AND_UTILITIES") return "housing";
  if (p === "TRANSPORTATION") return "transport";
  if (p === "GENERAL_MERCHANDISE") return "shopping";
  if (p === "FOOD_AND_DRINK") {
    if (d.includes("GROCER")) return "groceries";
    return "dining";
  }
  if (p === "ENTERTAINMENT") return "entertainment";
  if (p === "MEDICAL") return "medical";
  if (d.includes("EDUCATION") || d.includes("TUITION") || d.includes("SCHOOL")) return "education";
  if (d.includes("PHARMACY") || d.includes("HOSPITAL") || d.includes("DENTAL")) return "medical";
  if (p === "GENERAL_SERVICES") {
    if (d.includes("SUBSCRIPTION") || d.includes("STREAMING") || d.includes("MEMBERSHIP")) return "subscriptions";
  }
  return "other";
}
