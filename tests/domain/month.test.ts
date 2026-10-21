import { describe, expect, it } from "vitest";
import {
  addCalendarDays,
  daysInMonth,
  elapsedDays,
  lastClosedYearMonths,
  resolveAnalysisWindow,
  shiftYearMonth,
  toYearMonth,
} from "@/domain/month";

describe("month", () => {
  it("counts days in August 2026", () => {
    expect(daysInMonth(2026, 8)).toBe(31);
    expect(toYearMonth(2026, 8)).toBe("2026-08");
  });

  it("uses full month length for a closed month", () => {
    expect(elapsedDays("2026-07", new Date("2026-08-16T20:00:00Z"))).toBe(31);
  });

  it("shifts months across years and lists closed months", () => {
    expect(shiftYearMonth("2026-01", -1)).toBe("2025-12");
    expect(addCalendarDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(lastClosedYearMonths(new Date("2026-08-17T20:00:00Z"), 3)).toEqual([
      "2026-05",
      "2026-06",
      "2026-07",
    ]);
  });

  it("compares this month against the same elapsed days of last month", () => {
    const window = resolveAnalysisWindow("this_month", new Date("2026-08-17T20:00:00Z"));
    expect(window).toMatchObject({
      start: "2026-08-01",
      end: "2026-08-17",
      priorStart: "2026-07-01",
      priorEnd: "2026-07-17",
    });
  });

  it("builds rolling 30-day windows", () => {
    const window = resolveAnalysisWindow("last_30", new Date("2026-08-17T20:00:00Z"));
    expect(window.start).toBe("2026-07-19");
    expect(window.end).toBe("2026-08-17");
    expect(window.priorStart).toBe("2026-06-19");
    expect(window.priorEnd).toBe("2026-07-18");
  });
});
