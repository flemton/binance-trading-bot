export type TradingMode = "paper" | "manual_live";
export type ExecutionMode = "manual" | "auto";
export type BotState =
  | "ACTIVE"
  | "PAUSED_MANUAL"
  | "PAUSED_DAILY_LOSS"
  | "PAUSED_WEEKLY_LOSS"
  | "PAUSED_CONSECUTIVE_LOSSES"
  | "PAUSED_API_ERROR"
  | "MANUAL_REVIEW_REQUIRED";

export type TradeAction = "BUY" | "SELL" | "HOLD";

export type TradeSignal = {
  action: TradeAction;
  symbol: string;
  confidence: number;
  reason: string;
  maxPositionUsdt: number;
  stopLossPercent: number | null;
  takeProfitPercent: number | null;
};

export type BotAccount = {
  startingEquity: number;
  baselineEquity: number;
  currentEquity: number;
  lockedProfit: number;
  tradableBalance: number;
};

export type RiskSnapshot = {
  dailyLossPercent: number;
  weeklyLossPercent: number;
  consecutiveLosses: number;
  botState: BotState;
};

export type JournalEntry = {
  id: string;
  timestamp: string;
  type: "SIGNAL" | "REJECTED" | "ORDER" | "PAUSE" | "RESUME" | "PROFIT_LOCK" | "INFO";
  message: string;
  data?: unknown;
};

export type BotStatus = {
  mode: TradingMode;
  executionMode: ExecutionMode;
  autoRunning: boolean;
  autoIntervalSeconds: number;
  nextAutoTickAt: string | null;
  state: BotState;
  account: BotAccount;
  risk: RiskSnapshot;
  allowedSymbols: string[];
  maxLiveTradingUsdt: number;
  liveSpentUsdt: number;
  liveOrderUsdt: number;
  minLiveNotionalUsdt: number;
  enableLiveTrading: boolean;
};
