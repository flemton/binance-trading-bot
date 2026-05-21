import { describe, expect, it } from "vitest";
import { calculateProfitLock } from "../src/domain/profitLock.js";

describe("calculateProfitLock", () => {
  it("locks profit when trigger is hit", () => {
    const result = calculateProfitLock({
      baselineEquity: 100,
      currentEquity: 106,
      profitTriggerPercent: 0.05,
      profitLockPercent: 0.6
    });
    expect(result.shouldLock).toBe(true);
    expect(result.amountToLock).toBe(3.6);
    expect(result.newBaseline).toBe(102.4);
  });

  it("does not lock when trigger is not hit", () => {
    const result = calculateProfitLock({
      baselineEquity: 100,
      currentEquity: 103,
      profitTriggerPercent: 0.05,
      profitLockPercent: 0.6
    });
    expect(result.shouldLock).toBe(false);
  });
});
