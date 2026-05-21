import type { Candle } from "../domain/strategy.js";
import type { ExchangeClient, OrderRequest, OrderResult } from "./exchange.js";

function estimateBaseQuantity(symbol: string, quoteQuantity: number, price: number): number {
  if (price <= 0) return 0;
  const decimals = symbol.startsWith("BTC") ? 8 : 6;
  return Number((quoteQuantity / price).toFixed(decimals));
}

export class PaperExchange implements ExchangeClient {
  private prices = new Map<string, number>();

  async getCandles(symbol: string): Promise<Candle[]> {
    const base = this.prices.get(symbol) ?? (symbol === "ETHUSDT" ? 3000 : 65000);
    const candles: Candle[] = [];
    let price = base;
    for (let i = 0; i < 60; i++) {
      const drift = Math.sin(i / 6) * 0.002 + (Math.random() - 0.48) * 0.006;
      price = Math.max(1, price * (1 + drift));
      candles.push({ close: Number(price.toFixed(2)) });
    }
    this.prices.set(symbol, candles[candles.length - 1].close);
    return candles;
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    const fillPrice = this.prices.get(order.symbol) ?? (order.symbol === "ETHUSDT" ? 3000 : 65000);
    return {
      id: crypto.randomUUID(),
      paper: true,
      symbol: order.symbol,
      action: order.action,
      quoteQuantity: Number(order.quoteQuantity.toFixed(2)),
      quoteAsset: "USDT",
      fillPrice,
      estimatedBaseQuantity: estimateBaseQuantity(order.symbol, order.quoteQuantity, fillPrice),
      status: "FILLED"
    };
  }
}
