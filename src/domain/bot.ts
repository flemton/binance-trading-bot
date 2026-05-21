import { env } from "../config/env.js";
import { BinanceManualExchange } from "../exchange/binanceExchange.js";
import type { ExchangeClient } from "../exchange/exchange.js";
import { PaperExchange } from "../exchange/paperExchange.js";
import { store } from "../storage/store.js";
import { calculateProfitLock } from "./profitLock.js";
import { approveTrade, evaluatePause } from "./riskEngine.js";
import { generateSignal } from "./strategy.js";
import type { BotStatus } from "./types.js";

const riskConfig = {
  allowedSymbols: env.ALLOWED_SYMBOLS,
  minConfidence: env.MIN_CONFIDENCE,
  maxDailyLossPercent: env.MAX_DAILY_LOSS_PERCENT,
  maxWeeklyLossPercent: env.MAX_WEEKLY_LOSS_PERCENT,
  maxConsecutiveLosses: env.MAX_CONSECUTIVE_LOSSES,
  maxRiskPerTradePercent: env.MAX_RISK_PER_TRADE_PERCENT
};

function getExchange(): ExchangeClient {
  if (env.TRADING_MODE === "manual_live") {
    if (!env.BINANCE_API_KEY || !env.BINANCE_API_SECRET) {
      throw new Error("Binance keys are required for manual_live mode.");
    }
    return new BinanceManualExchange(env.BINANCE_API_KEY, env.BINANCE_API_SECRET, {
      enableLiveTrading: env.ENABLE_LIVE_TRADING,
      maxLiveTradingUsdt: env.MAX_LIVE_TRADING_USDT,
      liveOrderUsdt: env.LIVE_ORDER_USDT,
      minLiveNotionalUsdt: env.MIN_LIVE_NOTIONAL_USDT
    });
  }
  return new PaperExchange();
}

const exchange = getExchange();

async function syncLiveAccountIfNeeded() {
  if (!(exchange instanceof BinanceManualExchange)) return;

  const freeUsdt = await exchange.getFreeUsdtBalance();
  const remainingBotCap = Math.max(0, env.MAX_LIVE_TRADING_USDT - store.liveSpentUsdt - store.account.lockedProfit);
  const tradable = Number(Math.min(freeUsdt, remainingBotCap).toFixed(2));

  store.account.startingEquity = env.MAX_LIVE_TRADING_USDT;
  store.account.baselineEquity = Math.min(store.account.baselineEquity, env.MAX_LIVE_TRADING_USDT);
  store.account.currentEquity = Number(Math.min(env.MAX_LIVE_TRADING_USDT, store.liveSpentUsdt + tradable + store.account.lockedProfit).toFixed(2));
  store.account.tradableBalance = tradable;
}

function applyPaperPnL() {
  if (env.TRADING_MODE !== "paper") return;

  // Tiny random paper PnL so profit-lock and loss-pause behavior can be tested locally.
  const change = (Math.random() - 0.47) * 0.8;
  store.account.currentEquity = Number(Math.max(0, store.account.currentEquity + change).toFixed(2));
  store.account.tradableBalance = Number(
    Math.max(0, store.account.currentEquity - store.account.lockedProfit).toFixed(2)
  );

  const dailyChange = (store.account.startingEquity - store.account.currentEquity) / store.account.startingEquity;
  store.risk.dailyLossPercent = Number(Math.max(0, dailyChange).toFixed(4));
  store.risk.weeklyLossPercent = store.risk.dailyLossPercent;
}

function applyProfitLock() {
  const result = calculateProfitLock({
    baselineEquity: store.account.baselineEquity,
    currentEquity: store.account.currentEquity,
    profitTriggerPercent: env.PROFIT_TRIGGER_PERCENT,
    profitLockPercent: env.PROFIT_LOCK_PERCENT
  });

  if (!result.shouldLock) return;

  store.account.lockedProfit = Number((store.account.lockedProfit + result.amountToLock).toFixed(8));
  store.account.baselineEquity = result.newBaseline;
  store.account.tradableBalance = Number(
    Math.max(0, store.account.currentEquity - store.account.lockedProfit - store.liveSpentUsdt).toFixed(2)
  );
  store.persist();
  store.addJournal("PROFIT_LOCK", `Locked ${result.amountToLock} USDT of profit.`, result);
}

export function getStatus(): BotStatus {
  return {
    mode: env.TRADING_MODE,
    executionMode: store.executionMode,
    autoRunning: store.autoRunning,
    autoIntervalSeconds: store.autoIntervalSeconds,
    nextAutoTickAt: store.nextAutoTickAt,
    state: store.state,
    account: store.account,
    risk: store.risk,
    allowedSymbols: env.ALLOWED_SYMBOLS,
    maxLiveTradingUsdt: env.MAX_LIVE_TRADING_USDT,
    liveSpentUsdt: store.liveSpentUsdt,
    liveOrderUsdt: env.LIVE_ORDER_USDT,
    minLiveNotionalUsdt: env.MIN_LIVE_NOTIONAL_USDT,
    enableLiveTrading: env.ENABLE_LIVE_TRADING
  };
}

export async function runTick(symbol = env.ALLOWED_SYMBOLS[0]) {
  if (store.state !== "ACTIVE") {
    store.addJournal("REJECTED", `Tick blocked because bot state is ${store.state}. Press Resume before trading again.`);
    return getStatus();
  }

  if (!env.ALLOWED_SYMBOLS.includes(symbol)) {
    store.addJournal("REJECTED", `Symbol ${symbol} is not allowed.`);
    return getStatus();
  }

  await syncLiveAccountIfNeeded();
  applyPaperPnL();
  applyProfitLock();

  const pauseState = evaluatePause(store.risk, riskConfig);
  if (pauseState) {
    store.setState(pauseState);
    store.addJournal("PAUSE", `Trading paused: ${pauseState}`);
    return getStatus();
  }

  if (env.TRADING_MODE === "manual_live" && !env.ENABLE_LIVE_TRADING) {
    store.addJournal("INFO", "manual_live is connected, but ENABLE_LIVE_TRADING is false, so no real order will be placed.");
  }

  const candles = await exchange.getCandles(symbol);
  const signal = generateSignal(symbol, candles, store.account.tradableBalance);

  if (env.TRADING_MODE === "manual_live") {
    const remainingLiveCap = Math.max(0, env.MAX_LIVE_TRADING_USDT - store.liveSpentUsdt);
    const desiredLiveOrder = Math.min(env.LIVE_ORDER_USDT, remainingLiveCap, store.account.tradableBalance);
    if (signal.action === "BUY" && desiredLiveOrder < env.MIN_LIVE_NOTIONAL_USDT) {
      store.addJournal("REJECTED", `Live BUY blocked before Binance: ${desiredLiveOrder.toFixed(2)} USDT is below the minimum live order size of ${env.MIN_LIVE_NOTIONAL_USDT.toFixed(2)} USDT. Increase LIVE_ORDER_USDT or keep enough USDT in Spot.`, { desiredLiveOrder, minLiveNotionalUsdt: env.MIN_LIVE_NOTIONAL_USDT });
      return getStatus();
    }
    signal.maxPositionUsdt = desiredLiveOrder;
  }

  store.addJournal("SIGNAL", `${signal.action} ${symbol}: ${signal.reason}`, signal);

  const decision = approveTrade(signal, store.risk, store.account, riskConfig);
  if (!decision.approved) {
    store.addJournal("REJECTED", decision.reason, { signal, decision });
    return getStatus();
  }

  if (signal.action === "HOLD") return getStatus();

  if (env.TRADING_MODE === "manual_live" && signal.action !== "BUY") {
    store.addJournal("REJECTED", "Live mode currently allows BUY only. Sell/rebalancing should be handled manually.", { signal });
    return getStatus();
  }

  const order = await exchange.placeOrder({
    symbol: signal.symbol,
    action: signal.action,
    quoteQuantity: signal.maxPositionUsdt
  });

  if (env.TRADING_MODE === "manual_live" && order.status === "FILLED") {
    store.liveSpentUsdt = Number(Math.min(env.MAX_LIVE_TRADING_USDT, store.liveSpentUsdt + order.quoteQuantity).toFixed(2));
    store.persist();
    await syncLiveAccountIfNeeded();
  }

  const quantityText =
    order.estimatedBaseQuantity && order.fillPrice
      ? `${order.quoteQuantity} ${order.quoteAsset} of ${order.symbol} (~${order.estimatedBaseQuantity} ${order.symbol.replace("USDT", "")} @ ${order.fillPrice} USDT)`
      : `${order.quoteQuantity} ${order.quoteAsset} of ${order.symbol}`;

  store.addJournal("ORDER", `${order.status}: ${order.action} ${quantityText}`, order);
  return getStatus();
}

export function pauseManually() {
  store.setState("PAUSED_MANUAL");
  store.addJournal("PAUSE", "Trading paused manually.");
  return getStatus();
}

export function setExecutionMode(mode: "manual" | "auto", intervalSeconds?: number) {
  store.setExecutionMode(mode);
  if (intervalSeconds) store.setAutoIntervalSeconds(intervalSeconds);
  store.addJournal("INFO", `Execution mode set to ${mode}${mode === "auto" ? ` every ${store.autoIntervalSeconds} seconds` : ""}.`);
  return getStatus();
}

export function resumeManually() {
  store.risk.consecutiveLosses = 0;
  store.risk.dailyLossPercent = 0;
  store.risk.weeklyLossPercent = 0;
  store.setState("ACTIVE");
  store.addJournal("RESUME", "Trading resumed manually.");
  return getStatus();
}
