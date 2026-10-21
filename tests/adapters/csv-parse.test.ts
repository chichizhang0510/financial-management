import { describe, expect, it } from "vitest";
import { parseBoaCsv } from "@/adapters/csv/parse";

const CHECKING = `Description,,Summary Amt.
Beginning balance as of 08/01/2026,,"1,000.00"
Total credits,,"3,200.00"
Total debits,,"-247.82"
Ending balance as of 08/17/2026,,"3,952.18"

Date,Description,Amount,Running Bal.
08/10/2026,PAYROLL DIRECT DEP,"3,200.00","4,200.00"
08/12/2026,SAFEWAY STORE 3142,-47.82,"4,152.18"
08/15/2026,ZELLE TO ALEX,-200.00,"3,952.18"
`;

const CARD = `Posted Date,Reference Number,Payee,Address,Amount
08/11/2026,12345,H MART SEATTLE,SEATTLE WA,-62.40
08/16/2026,12346,BKOFAMERICA MOBILE PAYMENT THANK YOU,,200.00
`;

describe("parseBoaCsv", () => {
  it("skips the checking preamble and reads running balance", () => {
    const parsed = parseBoaCsv(CHECKING);
    expect(parsed.kind).toBe("checking");
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[1]).toMatchObject({ date: "2026-08-12", name: "SAFEWAY STORE 3142", amountBankCents: -4782 });
    expect(parsed.endingBalanceCents).toBe(395218);
  });

  it("reads a credit-card export", () => {
    const parsed = parseBoaCsv(CARD);
    expect(parsed.kind).toBe("credit");
    expect(parsed.rows[0]?.amountBankCents).toBe(-6240);
  });
});
