import type { Category } from "./category";

export type TagSource = "agent" | "user";

export type MerchantTag = {
  needle: string;
  category: Category;
  source: TagSource;
  label: string;
};

export function merchantHaystack(name: string, merchantName?: string | null): string {
  return [merchantName, name].filter((part) => part && part.trim()).join(" ");
}

export function merchantKey(name: string, merchantName?: string | null): string {
  const source = merchantName?.trim() || name;
  const cleaned = source
    .toUpperCase()
    .replace(/^(MOBILE\s+)?PURCHASE(\s+\d{4})?\s+/, "")
    .replace(/\s+XXXXX\S+/g, "")
    .replace(/\s+RECURRING\b/, "")
    .replace(/[^A-Z0-9*]+/g, " ")
    .trim();
  return cleaned.split(/\s+/).filter(Boolean).slice(0, 4).join(" ");
}

export function lookupMerchantTag(
  haystack: string,
  tags: MerchantTag[],
  source?: TagSource,
): MerchantTag | null {
  const hay = haystack.toUpperCase();
  const pool = source ? tags.filter((tag) => tag.source === source) : tags;
  const userHit = longestMatch(
    pool.filter((tag) => tag.source === "user" && hay.includes(tag.needle.toUpperCase())),
  );
  if (userHit) return userHit;
  return longestMatch(pool.filter((tag) => hay.includes(tag.needle.toUpperCase())));
}

function longestMatch(tags: MerchantTag[]): MerchantTag | null {
  return tags.reduce<MerchantTag | null>((best, tag) => {
    if (!best || tag.needle.length > best.needle.length) return tag;
    return best;
  }, null);
}
