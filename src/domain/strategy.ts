import type { TradeSignal } from "./types.js";

export type Candle = {
  close: number;
};

function sma(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const slice = values.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / period;
}

function rsi(values: number[], period = 14): number | null {
  if (values.length <= period) return null;
  let gains = 0;
  let losses = 0;
  const slice = values.slice(-(period + 1));
  for (let i = 1; i < slice.length; i++) {
    const diff = slice[i] - slice[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  if (losses === 0) return 100;
  const rs = gains / losses;
  return 100 - 100 / (1 + rs);
}

export function generateSignal(symbol: string, candles: Candle[], tradableBalance: number): TradeSignal {
  const closes = candles.map((c) => c.close);
  const fast = sma(closes, 9);
  const slow = sma(closes, 21);
  const currentRsi = rsi(closes);

  if (!fast || !slow || currentRsi === null) {
    return {
      action: "HOLD",
      symbol,
      confidence: 0.3,
      reason: "Not enough market data yet.",
      maxPositionUsdt: 0,
      stopLossPercent: null,
      takeProfitPercent: null
    };
  }

  if (fast > slow && currentRsi >= 45 && currentRsi <= 68) {
    return {
      action: "BUY",
      symbol,
      confidence: 0.68,
      reason: "Short trend is above long trend and RSI is not overbought.",
      maxPositionUsdt: Number((tradableBalance * 0.1).toFixed(2)),
      stopLossPercent: 0.004,
      takeProfitPercent: 0.008
    };
  }

  if (fast < slow && currentRsi > 70) {
    return {
      action: "SELL",
      symbol,
      confidence: 0.66,
      reason: "Trend is weakening while RSI is elevated.",
      maxPositionUsdt: Number((tradableBalance * 0.1).toFixed(2)),
      stopLossPercent: 0.004,
      takeProfitPercent: 0.008
    };
  }

  return {
    action: "HOLD",
    symbol,
    confidence: 0.52,
    reason: "No clean conservative setup.",
    maxPositionUsdt: 0,
    stopLossPercent: null,
    takeProfitPercent: null
  };
}
