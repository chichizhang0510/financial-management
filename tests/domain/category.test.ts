import { describe, expect, it } from "vitest";
import { AGENT_MERCHANT_TAGS } from "@/application/agent-merchant-tags";
import { ALL_CATEGORIES, classifyBankDescription, classifyTransaction } from "@/domain/category";
import { parseUsdToCents } from "@/domain/money";

const agentTags = AGENT_MERCHANT_TAGS.map((tag) => ({ ...tag, source: "agent" as const }));

describe("classifyBankDescription", () => {
  it("handles bank operations", () => {
    expect(classifyBankDescription("ZELLE TO ALEX")).toBe("people");
    expect(classifyBankDescription("Online Banking transfer to CHK 4612")).toBe("transfer");
    expect(classifyBankDescription("BKOFAMERICA MOBILE PAYMENT THANK YOU")).toBe("credit_card_payment");
    expect(classifyBankDescription("PAYROLL DIRECT DEP")).toBe("income");
  });
});

describe("classifyTransaction", () => {
  it("uses merchant rules before asking the agent", () => {
    expect(classifyTransaction({ name: "SAFEWAY STORE 1234", tags: agentTags })).toBe("groceries");
    expect(classifyTransaction({ name: "CURSOR, AI POWERED IDE", tags: agentTags })).toBe("subscriptions");
    expect(classifyTransaction({ name: "SOME UNKNOWN CAFE", tags: agentTags })).toBe("dining");
    expect(classifyTransaction({ name: "ABO ANITABORGMEMBRSHIP", tags: agentTags })).toBe("education");
  });

  it("uses an agent tag only when rules cannot place the merchant", () => {
    expect(classifyTransaction({ name: "CHENGDU MEMORY", tags: agentTags })).toBe("dining");
    expect(classifyTransaction({ name: "chengdujiyi", tags: agentTags })).toBe("dining");
    expect(classifyTransaction({ name: "CHENGDU MEMORY" })).toBe("other");
  });

  it("lets a user tag override rules", () => {
    expect(
      classifyTransaction({
        name: "SAFEWAY STORE 1234",
        tags: [{ needle: "SAFEWAY", category: "shopping", source: "user", label: "override" }],
      }),
    ).toBe("shopping");
  });

  it("does not let an agent tag beat a Plaid or name rule", () => {
    expect(
      classifyTransaction({
        name: "CHENGDU MEMORY",
        pfcPrimary: "GENERAL_MERCHANDISE",
        tags: agentTags,
      }),
    ).toBe("shopping");
  });

  it("falls back to Plaid when the name is unknown", () => {
    expect(
      classifyTransaction({
        name: "SOME UNKNOWN SHOP",
        pfcPrimary: "FOOD_AND_DRINK",
        pfcDetailed: "FOOD_AND_DRINK_RESTAURANT",
      }),
    ).toBe("dining");
    expect(
      classifyTransaction({
        name: "CONCERT VENUE",
        pfcPrimary: "ENTERTAINMENT",
      }),
    ).toBe("entertainment");
    expect(
      classifyTransaction({
        name: "CLINIC VISIT",
        pfcPrimary: "MEDICAL",
      }),
    ).toBe("medical");
  });

  it("includes education, entertainment, and medical", () => {
    expect(ALL_CATEGORIES).not.toContain("personal");
    expect(ALL_CATEGORIES).toContain("education");
    expect(ALL_CATEGORIES).toContain("entertainment");
    expect(ALL_CATEGORIES).toContain("medical");
    expect(ALL_CATEGORIES).toContain("travel");
    expect(ALL_CATEGORIES).toContain("clothing");
    expect(classifyTransaction({ name: "UW MEDICINE" })).toBe("medical");
  });

  it("does not mistake a merchant location named University for education", () => {
    expect(classifyTransaction({ name: "LULULEMON UNIVERSITY V" })).not.toBe("education");
  });
});

describe("parseUsdToCents", () => {
  it("reads bank formatting", () => {
    expect(parseUsdToCents("-47.82")).toBe(-4782);
    expect(parseUsdToCents("1,234.56")).toBe(123456);
    expect(parseUsdToCents("($12.00)")).toBe(-1200);
  });
});

describe("card payments from checking or savings", () => {
  it("are card payments, not unknown money", () => {
    expect(classifyBankDescription("PAYMENT FROM CHK 4612 CONF#abc")).toBe("credit_card_payment");
    expect(classifyBankDescription("PAYMENT FROM SAV 4625 CONF#abc")).toBe("credit_card_payment");
  });
});

describe("whole-word rent", () => {
  it("matches rent but not Renton, parent or current", () => {
    expect(classifyTransaction({ name: "RENT PAYMENT OCT" })).toBe("housing");
    expect(classifyTransaction({ name: "IKEA RENTON WA" })).not.toBe("housing");
    expect(classifyTransaction({ name: "PARENTS DAY SHOP" })).not.toBe("housing");
  });
});
