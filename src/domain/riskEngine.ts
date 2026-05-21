import type { BotAccount, BotState, RiskSnapshot, TradeSignal } from "./types.js";

export type RiskConfig = {
  allowedSymbols: string[];
  minConfidence: number;
  maxDailyLossPercent: number;
  maxWeeklyLossPercent: number;
  maxConsecutiveLosses: number;
  maxRiskPerTradePercent: number;
};

export type RiskDecision = {
  approved: boolean;
  state?: BotState;
  reason: string;
};

export function evaluatePause(risk: RiskSnapshot, config: RiskConfig): BotState | null {
  if (risk.botState !== "ACTIVE") return risk.botState;
  if (risk.dailyLossPercent >= config.maxDailyLossPercent) return "PAUSED_DAILY_LOSS";
  if (risk.weeklyLossPercent >= config.maxWeeklyLossPercent) return "PAUSED_WEEKLY_LOSS";
  if (risk.consecutiveLosses >= config.maxConsecutiveLosses) return "PAUSED_CONSECUTIVE_LOSSES";
  return null;
}

export function approveTrade(
  signal: TradeSignal,
  risk: RiskSnapshot,
  account: BotAccount,
  config: RiskConfig
): RiskDecision {
  const pauseState = evaluatePause(risk, config);
  if (pauseState) return { approved: false, state: pauseState, reason: `Trading paused: ${pauseState}` };

  if (signal.action === "HOLD") return { approved: false, reason: "Signal is HOLD" };
  if (!config.allowedSymbols.includes(signal.symbol)) return { approved: false, reason: "Symbol is not allowed" };
  if (signal.confidence < config.minConfidence) return { approved: false, reason: "Signal confidence is too low" };
  if (signal.maxPositionUsdt <= 0) return { approved: false, reason: "Position size must be positive" };
  const maxPositionFraction = account.startingEquity <= 10 ? 0.6 : 0.15;
  if (signal.maxPositionUsdt > account.tradableBalance * maxPositionFraction) {
    return { approved: false, reason: `Position size exceeds ${(maxPositionFraction * 100).toFixed(0)}% of tradable balance` };
  }
  if (signal.stopLossPercent && signal.stopLossPercent > config.maxRiskPerTradePercent) {
    return { approved: false, reason: "Stop loss risk exceeds max risk per trade" };
  }

  return { approved: true, reason: "Approved by risk engine" };
}
