import type { Category } from "@/domain/category";

/** Only merchants that bank-text / Plaid rules cannot place. */
export const AGENT_MERCHANT_TAGS: Array<{ needle: string; category: Category; label: string }> = [
  { needle: "CHENGDU MEMORY", category: "dining", label: "Chengdu Memory" },
  { needle: "CHENGDUJIYI", category: "dining", label: "成都记忆" },
];
