import { createHmac } from "node:crypto";
import type { Candle } from "../domain/strategy.js";
import type { ExchangeClient, OrderRequest, OrderResult } from "./exchange.js";

type LiveSafetyConfig = {
  enableLiveTrading: boolean;
  maxLiveTradingUsdt: number;
  liveOrderUsdt: number;
  minLiveNotionalUsdt: number;
};

type BinanceKline = [
  number,
  string,
  string,
  string,
  string,
  string,
  number,
  string,
  number,
  string,
  string,
  string
];

type BinanceAccountInfo = {
  balances: Array<{ asset: string; free: string; locked: string }>;
};

type BinancePriceResponse = {
  symbol: string;
  price: string;
};

type BinanceOrderResponse = {
  orderId?: number;
  fills?: Array<{ price: string; qty: string }>;
};

const BINANCE_BASE_URL = "https://api.binance.com";

function baseAssetFromSymbol(symbol: string) {
  return symbol.replace("USDT", "");
}

function roundUsdt(value: number) {
  return Number(value.toFixed(2));
}

function estimateBaseQuantity(symbol: string, quoteQuantity: number, price: number): number {
  if (price <= 0) return 0;
  const decimals = symbol.startsWith("BTC") ? 8 : 6;
  return Number((quoteQuantity / price).toFixed(decimals));
}

function ensureSuccess(response: Response, body: string) {
  if (!response.ok) {
    throw new Error(`Binance API error ${response.status}: ${body}`);
  }
}

export class BinanceManualExchange implements ExchangeClient {
  constructor(
    private apiKey: string,
    private apiSecret: string,
    private safety: LiveSafetyConfig
  ) {}

  private sign(query: string) {
    return createHmac("sha256", this.apiSecret).update(query).digest("hex");
  }

  private async signedRequest<T>(method: "GET" | "POST", path: string, params: Record<string, string | number>) {
    const search = new URLSearchParams({
      ...Object.fromEntries(Object.entries(params).map(([key, value]) => [key, String(value)])),
      timestamp: String(Date.now())
    });
    search.set("signature", this.sign(search.toString()));

    const url = `${BINANCE_BASE_URL}${path}${method === "GET" ? `?${search.toString()}` : ""}`;
    const response = await fetch(url, {
      method,
      headers: {
        "X-MBX-APIKEY": this.apiKey,
        ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {})
      },
      body: method === "POST" ? search.toString() : undefined
    });

    const text = await response.text();
    ensureSuccess(response, text);
    return JSON.parse(text) as T;
  }

  async getCandles(symbol: string): Promise<Candle[]> {
    const params = new URLSearchParams({ symbol, interval: "15m", limit: "60" });
    const response = await fetch(`${BINANCE_BASE_URL}/api/v3/klines?${params.toString()}`);
    const text = await response.text();
    ensureSuccess(response, text);
    const candles = JSON.parse(text) as BinanceKline[];
    return candles.map((c) => ({ close: Number(c[4]) }));
  }

  async getFreeUsdtBalance(): Promise<number> {
    const account = await this.signedRequest<BinanceAccountInfo>("GET", "/api/v3/account", {});
    const usdt = account.balances.find((balance) => balance.asset === "USDT");
    return Number(usdt?.free ?? 0);
  }

  async getLastPrice(symbol: string): Promise<number> {
    const params = new URLSearchParams({ symbol });
    const response = await fetch(`${BINANCE_BASE_URL}/api/v3/ticker/price?${params.toString()}`);
    const text = await response.text();
    ensureSuccess(response, text);
    const price = JSON.parse(text) as BinancePriceResponse;
    return Number(price.price ?? 0);
  }

  async placeOrder(order: OrderRequest): Promise<OrderResult> {
    if (!this.safety.enableLiveTrading) {
      return {
        id: crypto.randomUUID(),
        paper: false,
        symbol: order.symbol,
        action: order.action,
        quoteQuantity: 0,
        quoteAsset: "USDT",
        fillPrice: null,
        estimatedBaseQuantity: null,
        status: "PENDING_MANUAL_APPROVAL"
      };
    }

    if (order.action !== "BUY") {
      return {
        id: crypto.randomUUID(),
        paper: false,
        symbol: order.symbol,
        action: order.action,
        quoteQuantity: 0,
        quoteAsset: "USDT",
        fillPrice: null,
        estimatedBaseQuantity: null,
        status: "REJECTED"
      };
    }

    const freeUsdt = await this.getFreeUsdtBalance();
    const requested = Math.min(order.quoteQuantity, this.safety.liveOrderUsdt, this.safety.maxLiveTradingUsdt);
    const quoteOrderQty = roundUsdt(Math.min(requested, freeUsdt));

    if (quoteOrderQty > 0 && quoteOrderQty < this.safety.minLiveNotionalUsdt) {
      return {
        id: crypto.randomUUID(),
        paper: false,
        symbol: order.symbol,
        action: order.action,
        quoteQuantity: quoteOrderQty,
        quoteAsset: "USDT",
        fillPrice: null,
        estimatedBaseQuantity: null,
        status: "REJECTED"
      };
    }

    if (quoteOrderQty <= 0) {
      return {
        id: crypto.randomUUID(),
        paper: false,
        symbol: order.symbol,
        action: order.action,
        quoteQuantity: 0,
        quoteAsset: "USDT",
        fillPrice: null,
        estimatedBaseQuantity: null,
        status: "REJECTED"
      };
    }

    // Market BUY using quoteOrderQty means “spend this much USDT”, not “buy 1 BTC/ETH”.
    const liveOrder = await this.signedRequest<BinanceOrderResponse>("POST", "/api/v3/order", {
      symbol: order.symbol,
      side: "BUY",
      type: "MARKET",
      quoteOrderQty: quoteOrderQty.toFixed(2),
      newOrderRespType: "FULL"
    });

    const fill = liveOrder.fills?.[0];
    const fillPrice = fill ? Number(fill.price) : await this.getLastPrice(order.symbol);
    const filledBase = liveOrder.fills?.reduce((sum, f) => sum + Number(f.qty), 0) ?? estimateBaseQuantity(order.symbol, quoteOrderQty, fillPrice);

    return {
      id: String(liveOrder.orderId ?? crypto.randomUUID()),
      paper: false,
      symbol: order.symbol,
      action: order.action,
      quoteQuantity: quoteOrderQty,
      quoteAsset: "USDT",
      fillPrice,
      estimatedBaseQuantity: Number(filledBase.toFixed(order.symbol.startsWith("BTC") ? 8 : 6)),
      status: "FILLED"
    };
  }
}
