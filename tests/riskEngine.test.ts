import { describe, expect, it } from "vitest";
import { approveTrade, evaluatePause } from "../src/domain/riskEngine.js";
import type { BotAccount, RiskSnapshot, TradeSignal } from "../src/domain/types.js";

const config = {
  allowedSymbols: ["BTCUSDT", "ETHUSDT"],
  minConfidence: 0.65,
  maxDailyLossPercent: 0.02,
  maxWeeklyLossPercent: 0.05,
  maxConsecutiveLosses: 3,
  maxRiskPerTradePercent: 0.005
};

const risk: RiskSnapshot = {
  dailyLossPercent: 0,
  weeklyLossPercent: 0,
  consecutiveLosses: 0,
  botState: "ACTIVE"
};

const account: BotAccount = {
  startingEquity: 100,
  baselineEquity: 100,
  currentEquity: 100,
  lockedProfit: 0,
  tradableBalance: 100
};

const signal: TradeSignal = {
  action: "BUY",
  symbol: "BTCUSDT",
  confidence: 0.7,
  reason: "test",
  maxPositionUsdt: 10,
  stopLossPercent: 0.004,
  takeProfitPercent: 0.008
};

describe("risk engine", () => {
  it("pauses on daily loss", () => {
    expect(evaluatePause({ ...risk, dailyLossPercent: 0.021 }, config)).toBe("PAUSED_DAILY_LOSS");
  });

  it("pauses on weekly loss", () => {
    expect(evaluatePause({ ...risk, weeklyLossPercent: 0.051 }, config)).toBe("PAUSED_WEEKLY_LOSS");
  });

  it("pauses on consecutive losses", () => {
    expect(evaluatePause({ ...risk, consecutiveLosses: 3 }, config)).toBe("PAUSED_CONSECUTIVE_LOSSES");
  });

  it("rejects low confidence", () => {
    const decision = approveTrade({ ...signal, confidence: 0.3 }, risk, account, config);
    expect(decision.approved).toBe(false);
  });

  it("rejects disallowed symbol", () => {
    const decision = approveTrade({ ...signal, symbol: "DOGEUSDT" }, risk, account, config);
    expect(decision.approved).toBe(false);
  });

  it("approves conservative valid signal", () => {
    const decision = approveTrade(signal, risk, account, config);
    expect(decision.approved).toBe(true);
  });
});
