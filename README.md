# Binance Safe Spot Bot

A conservative Binance Spot trading assistant MVP.

It is intentionally defensive:

- Paper trading by default
- Binance Spot only
- BTCUSDT and ETHUSDT only by default
- No futures
- No margin
- No leverage
- No withdrawal support
- Real live BUY orders capped at **10 USDT total**
- App-level profit locking
- Daily/weekly loss pause
- Consecutive-loss pause
- Simple local dashboard

## Important warning

This project does not guarantee profit. Trading can lose money. Do not use money meant for tuition, rent, food, visa, or emergency needs.

## Setup

```bash
cp .env.example .env
npm install
npm run dev
```

Open:

```txt
http://localhost:3000
```

## Modes

Set `TRADING_MODE` in `.env`:

```txt
paper        # fake orders only; default and recommended
manual_live  # connects to Binance and can place real capped Spot BUY orders
```

Live trading is still blocked unless this is also set:

```txt
ENABLE_LIVE_TRADING=true
```

## Recommended tiny live config

```txt
TRADING_MODE=manual_live
ENABLE_LIVE_TRADING=true
MAX_LIVE_TRADING_USDT=10
LIVE_ORDER_USDT=5
MIN_LIVE_NOTIONAL_USDT=5
BINANCE_API_KEY=your_key_here
BINANCE_API_SECRET=your_secret_here
```

With that setup, each live BUY order is capped by `LIVE_ORDER_USDT`, and the bot refuses to allocate more than `MAX_LIVE_TRADING_USDT`. The code also clamps `MAX_LIVE_TRADING_USDT` to 10 even if you accidentally set a higher value.

## Binance API key safety

Use a separate Binance API key with:

- Spot trading only
- Withdrawals disabled
- Futures disabled
- Margin disabled
- IP whitelist enabled

Never paste API secrets into ChatGPT or commit them to GitHub.

## Live trading behavior

In `manual_live` with `ENABLE_LIVE_TRADING=true`:

- The bot can place **market BUY** orders only.
- It spends USDT using Binance `quoteOrderQty`, so `1` means **1 USDT worth**, not 1 BTC.
- Live SELL is intentionally rejected. Sell/rebalancing should be done manually from Binance until you are fully comfortable with the system.
- The bot persists live spent amount in `.bot-data/state.json` so restarting the server does not reset the 10 USDT cap.

## Profit locking

Example:

- Baseline: 10 USDT
- Equity reaches: 10.60 USDT
- Profit: 0.60 USDT
- Lock rule: 60%
- Locked profit: 0.36 USDT
- New baseline: 10.24 USDT

The locked amount is excluded from tradable balance. In this MVP, locking is app-level only. It does not move funds externally.

## Endpoints

```txt
GET  /api/status
GET  /api/journal
POST /api/tick
POST /api/pause
POST /api/resume
```

`POST /api/tick` runs one bot cycle.

## Tests

```bash
npm test
```

## Important paper/live order note

Orders are recorded by **quote quantity**. For example, `BUY 1 USDT of BTCUSDT` means the bot spent 1 USDT worth of BTC, not that it bought 1 whole BTC.

## v0.1.6 note

This version uses Binance REST endpoints directly with Node fetch + HMAC signing. It does not use `binance-api-node`, which avoids the `TypeError: Binance is not a function` import issue on Node 22/ESM.


## Manual vs automatic execution

The dashboard now has two execution styles:

- **Manual tick**: you click once, the bot checks one symbol once, then stops.
- **Automatic mode**: the server checks one allowed symbol every chosen interval and rotates through BTCUSDT/ETHUSDT.

Safety rules still apply in automatic mode:

- Live trading must still be explicitly enabled with `ENABLE_LIVE_TRADING=true`.
- Live mode is still BUY-only.
- The total live spend is still hard-capped at 10 USDT.
- The bot still rejects HOLD signals.
- Daily/weekly loss, consecutive-loss, pause, and profit-lock rules still apply.
- Automatic mode does not start automatically when the server starts; press **Start automatic** from the dashboard.

If the bot keeps saying HOLD, that means the conservative strategy does not see a clean setup. Automatic mode will keep checking on schedule, but it should not force a trade just because the user wants activity.


## v0.1.6 control fix

Fixes Stop automatic and Pause everything by avoiding empty JSON POST requests from the browser, clearing the automatic timer reliably, and showing visible control messages/errors on the dashboard.


## v0.1.6 notes

- Stop automatic now uses a run cancellation token so old timers cannot restart themselves.
- Pause everything forces manual execution and stops the automatic loop.
- Emergency stop button added.
- Live order size defaults to 5 USDT because Binance rejects very small BTC/ETH market orders with `Filter failure: NOTIONAL`.
- Total live cap remains hard-clamped to 10 USDT.
