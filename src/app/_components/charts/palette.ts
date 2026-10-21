export const CATEGORY_INK: Record<string, string> = {
  housing: "#6b5344",
  groceries: "#1f4d3a",
  dining: "#8a5a12",
  transport: "#3d5a6c",
  subscriptions: "#5c4a7a",
  shopping: "#7a3e3e",
  education: "#2f5d62",
  entertainment: "#8a4a2a",
  medical: "#4a6b52",
  other: "#8a8478",
};

export function categoryInk(category: string): string {
  return CATEGORY_INK[category] ?? CATEGORY_INK.other;
}
