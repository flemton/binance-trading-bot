import type { Candle } from "../domain/strategy.js";
import type { TradeAction } from "../domain/types.js";

export type OrderRequest = {
  symbol: string;
  action: Exclude<TradeAction, "HOLD">;
  quoteQuantity: number; // USDT amount to spend/sell in paper/manual-live approval mode
};

export type OrderResult = {
  id: string;
  paper: boolean;
  symbol: string;
  action: string;
  quoteQuantity: number;
  quoteAsset: "USDT";
  fillPrice: number | null;
  estimatedBaseQuantity: number | null;
  status: "FILLED" | "REJECTED" | "PENDING_MANUAL_APPROVAL";
};

export interface ExchangeClient {
  getCandles(symbol: string): Promise<Candle[]>;
  placeOrder(order: OrderRequest): Promise<OrderResult>;
}
