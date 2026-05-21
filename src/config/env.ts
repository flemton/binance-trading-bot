import dotenv from "dotenv";
import { z } from "zod";

 dotenv.config();

const schema = z.object({
  TRADING_MODE: z.enum(["paper", "manual_live"]).default("paper"),
  PORT: z.coerce.number().default(3000),
  BINANCE_API_KEY: z.string().optional().default(""),
  BINANCE_API_SECRET: z.string().optional().default(""),
  ALLOWED_SYMBOLS: z.string().default("BTCUSDT,ETHUSDT"),
  MAX_RISK_PER_TRADE_PERCENT: z.coerce.number().default(0.5),
  MAX_DAILY_LOSS_PERCENT: z.coerce.number().default(2),
  MAX_WEEKLY_LOSS_PERCENT: z.coerce.number().default(5),
  MAX_CONSECUTIVE_LOSSES: z.coerce.number().default(3),
  PROFIT_TRIGGER_PERCENT: z.coerce.number().default(5),
  PROFIT_LOCK_PERCENT: z.coerce.number().default(60),
  MIN_CONFIDENCE: z.coerce.number().default(0.65),

  // Live safety rails. Live trading stays disabled unless this is explicitly true.
  ENABLE_LIVE_TRADING: z.coerce.boolean().default(false),
  MAX_LIVE_TRADING_USDT: z.coerce.number().default(10),
  LIVE_ORDER_USDT: z.coerce.number().default(5),
  MIN_LIVE_NOTIONAL_USDT: z.coerce.number().default(5)
});

const parsed = schema.parse(process.env);

export const env = {
  ...parsed,
  ALLOWED_SYMBOLS: parsed.ALLOWED_SYMBOLS.split(",").map((s) => s.trim()).filter(Boolean),
  MAX_RISK_PER_TRADE_PERCENT: parsed.MAX_RISK_PER_TRADE_PERCENT / 100,
  MAX_DAILY_LOSS_PERCENT: parsed.MAX_DAILY_LOSS_PERCENT / 100,
  MAX_WEEKLY_LOSS_PERCENT: parsed.MAX_WEEKLY_LOSS_PERCENT / 100,
  PROFIT_TRIGGER_PERCENT: parsed.PROFIT_TRIGGER_PERCENT / 100,
  PROFIT_LOCK_PERCENT: parsed.PROFIT_LOCK_PERCENT / 100,
  MAX_LIVE_TRADING_USDT: Math.min(Math.max(parsed.MAX_LIVE_TRADING_USDT, 0), 10),
  MIN_LIVE_NOTIONAL_USDT: Math.min(Math.max(parsed.MIN_LIVE_NOTIONAL_USDT, 1), 10),
  LIVE_ORDER_USDT: Math.min(Math.max(parsed.LIVE_ORDER_USDT, Math.min(Math.max(parsed.MIN_LIVE_NOTIONAL_USDT, 1), 10)), 10)
};
