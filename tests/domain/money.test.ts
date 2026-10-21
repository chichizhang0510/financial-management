import { describe, expect, it } from "vitest";
import { dollarsToCents, formatUsd } from "@/domain/money";

describe("money", () => {
  it("rounds half-up to cents", () => {
    expect(dollarsToCents(47.825)).toBe(4783);
    expect(dollarsToCents(-12.1)).toBe(-1210);
  });

  it("formats usd from cents", () => {
    expect(formatUsd(6440000)).toBe("$64,400.00");
    expect(formatUsd(-284000)).toBe("-$2,840.00");
  });
});
