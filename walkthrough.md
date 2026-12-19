# Security Summary

Conducted an end-to-end bot logic, execution reliability, risk/accounting consistency, and API security audit across `5` trading engine and server orchestration modules (`server.ts`, `src/services/serverSecurityGuards.ts`, `src/services/botExecutionEngine.ts`, `src/services/scannerSingleBotEngine.ts`, `src/services/serverAutoRunnerEngine.ts`) and `2` client orchestration views (`src/App.tsx`, `src/components/ScannerBot/CoinScannerSingleBotWorkspace.tsx`). All confirmed vulnerabilities and execution/accounting defects were remediated in code and verified with regression unit tests, lint checks, and production build validation.

### Issues Resolved

| Severity | Finding Summary | Location | Resolution |
| --- | --- | --- | --- |
| High | TradingView webhook cross-tenant fallback scan when supplied `uid` failed secret verification, plus simulated fallback bypass for `LIVE`/`DEMO` modes lacking keys and untracked Paper Futures margin exits | `server.ts` | Fail closed when supplied `uid` fails secret verification; reject `LIVE`/`DEMO` webhooks without connected exchange keys (`400`); track isolated Paper Futures margin/PnL on open/close/reduceOnly; enforce idempotency replay protection |
| High | Async real-exchange dispatch overwrote concurrent bot pause/deletion state and clobbered concurrent Spot wallet updates across ticks | `server.ts`, `src/App.tsx` | Guard deleted and mid-flight `PAUSED` bots before merging async fills; replay confirmed Spot fills and cancellations onto fresh mode wallets whenever concurrent wallet updates occurred |
| High | Bybit `MARKET` & Spot `quoteOrderQty` executions returned `executedPrice: 0` / `executedQty: 0`, corrupting fills and fee calculations | `server.ts`, `src/services/serverSecurityGuards.ts` | Query signed `/v5/order/realtime` and `/v5/market/tickers` fallback and derive accurate fill price, quantity, quote total, and fee via `resolveBybitOrderFillSummary`; enforce `validateExchangeId` allowlist |
| Medium | Exchange-rejected `ENTRY` orders left phantom `activePosition` open in Scanner Bot, and client real-order lock dropped concurrent exit orders | `server.ts`, `src/components/ScannerBot/CoinScannerSingleBotWorkspace.tsx` | Roll back `activePosition` when an `ENTRY` exchange order fails; chain client scanner exchange dispatches through a sequential promise queue |
| Medium | Isolated Scanner Bot Paper loss capped wallet credit at `0` while recording uncapped negative PnL in `realizedPnlUsd` and trade history | `src/services/scannerSingleBotEngine.ts`, `src/components/ScannerBot/CoinScannerSingleBotWorkspace.tsx` | Clamp `effectiveNetPnl` at `-marginUsed` / `-releasedMargin` across `closeFull`, `closePartial`, Telegram formatting, and manual closes |
| Medium | `manuallyCancelBotOrder` ignored `PARTIALLY_FILLED` orders, allowed canceling `FILLED` orders, and UI released full amount instead of `remainingQuantity` | `src/services/botExecutionEngine.ts`, `src/App.tsx` | Reject cancellation on terminal `FILLED`/`CANCELED` orders; include `PARTIALLY_FILLED` in active order counts and release exact unfilled `remainingQuantity` |
| Medium | Missing per-endpoint rate limiting and input bounds on `/api/v1/demo/*`, `/api/community/media`, `/api/runner/*`, and `/api/scanner-bot/*` | `server.ts` | Enforce sliding-window rate limits, symbol/side/type/amount bounds on Demo API routes, and 32 KB sandbox snippet ceiling |

### Safeguards Verified

| Control Domain | Implementation Details | Status |
| --- | --- | --- |
| Exchange SSRF & Key Custody | `resolveSafeExchangeBaseUrl`, `isSafePublicHttpUrlWithDns`, AES-256-GCM `.vault` encryption, and `sanitizeSessionForDisk` / `sanitizeSessionForClient` secret scrubbing | Verified |
| Authentication & Authorization | Firebase ID token verification on protected exchange, MT5, runner, scanner, and media routes; verified-email and magic-byte enforcement on media uploads | Verified |
| Spot Order Book Realism & Ledger Integrity | L2 order book matching (`simulateOrderBookMatch`) enforced in Spot bots, Scanner Bot, and TradingView webhooks; double-entry wallet ledger & daily loss circuit breaker | Verified |
| Injection & Client DOM Safety | Zero `innerHTML`, `dangerouslySetInnerHTML`, `eval`, or dynamic `Function` execution in React client sources; server-side parameterized/JSON upstream calls | Verified |

---

## PoC Verification

### 1. TradingView Webhook Cross-Tenant Fallback & LIVE Simulated Bypass (`server.ts:7855-7936`, `server.ts:8139-8235`)
- **Attack / Fault Input**: `POST /api/webhook/tradingview` with `{ "uid": "victim_uid", "secret": "attacker_valid_secret_16chars", "mode": "LIVE", "marketType": "FUTURES", "symbol": "BTC/USDT", "side": "BUY" }` when `uid` had a valid key mismatch or no `LIVE` key connected.
- **Pre-Fix Trace**: On secret mismatch for `uid`, execution continued into `for (const sess of serverRunnerSessions.values())` (scanning arbitrary tenants); when `mode === 'LIVE'` lacked `exchangeKey`, execution fell through to simulated execution (`AUVYQ_LIVE_SIMULATED`), and Paper Futures deducted only fees without locking margin.
- **Post-Fix Verification (`server.ts:7868-7935`, `server.ts:8140-8242`)**: When non-empty `uid` fails `verifyWebhookSecretTimingSafe` against `serverRunnerSessions.get(uid)`, the fallback loop is skipped and HTTP `403` is returned; duplicate deliveries bearing an `idempotencyKey` return `409`; `LIVE`/`DEMO` without real credentials return `400`; Paper Futures entries lock `marginUsed + fee` in `targetSession.tvFuturesPositions` and release margin plus realized PnL on opposite closes.

### 2. Async Real Exchange Dispatch Bot Resurrection & Wallet Clobbering (`server.ts:6651-6765`, `src/App.tsx:2275-2355`)
- **Attack / Fault Input**: Bot A places a `LIVE`/`DEMO` Spot order while in flight (`executeServerExchangeOrder` / `submitRealExchangeOrder`). Before HTTP confirmation resolves, the trader deletes or pauses Bot A, or Bot B executes a trade in the same mode wallet.
- **Pre-Fix Trace**: Completion handlers blindly replaced the bot with pre-flight `item.updatedBot` (`status: 'RUNNING'`) and assigned `wallets[item.botMode] = item.updatedWallet`, erasing concurrent Bot B trades and reverting Bot A's pause state.
- **Post-Fix Verification (`server.ts:6651-6755`, `src/App.tsx:2275-2352`)**: Post-await reconciliation checks whether Bot A was deleted (`deletedBotIds` / missing from `bots`) or paused mid-flight (`PAUSED` fields preserved) and replays only confirmed fills/cancellations onto the latest wallet whenever `curLatestWallet.updatedAt !== item.preWalletUpdatedAt`.

### 3. Bybit Market Order Zero Fill / Qty Corruption (`server.ts:4129-4265`, `src/services/serverSecurityGuards.ts:350-440`)
- **Attack / Fault Input**: Spot BUY `MARKET` order to Bybit with `quoteOrderQty: 500` and no explicit `quantity` or `price`.
- **Pre-Fix Trace**: After `/v5/order/create` returned `{ retCode: 0, result: { orderId } }`, `server.ts` returned `executedQty: Number(quantity || 0)` (`0`) and `executedPrice: Number(price || 0)` (`0`).
- **Post-Fix Verification (`server.ts:4210-4272`, `src/services/serverSecurityGuards.test.ts:152-186`)**: Server queries signed `/v5/order/realtime` (with `/v5/market/tickers` fallback) and derives positive price, base quantity, quote notional, and fee through `resolveBybitOrderFillSummary`.

### 4. Scanner Bot Isolated Paper Loss Divergence & Real `ENTRY` Phantom Position (`src/services/scannerSingleBotEngine.ts:1182-1365`, `server.ts:6955-7022`, `src/components/ScannerBot/CoinScannerSingleBotWorkspace.tsx:471-525`)
- **Attack / Fault Input**: (a) Isolated $200 5x Futures Paper position drops -50% (-$500 raw PnL) triggering Stop-Loss; (b) `TESTNET`/`LIVE` `ENTRY` exchange order returns HTTP 400 rejection.
- **Pre-Fix Trace**: `paperBalanceUsd` returned `$0` margin (-$200 loss), but `realizedPnlUsd` and trade history logged `-500`; exchange rejection left `activePosition` open despite zero position on exchange.
- **Post-Fix Verification (`src/services/scannerSingleBotEngine.ts:1185-1196`, `src/services/scannerSingleBotEngine.test.ts:578-619`, `server.ts:6990-7020`, `src/components/ScannerBot/CoinScannerSingleBotWorkspace.tsx:492-517`)**: `effectiveNetPnl` clamps Paper losses at `-marginUsed`, aligning `realizedPnlUsd` (`-200.5`) and `trade.pnlUsd` (`-200`) with `paperBalanceUsd`; rejected `ENTRY` exchange orders clear `activePosition` and record `[ENTRY ROLLED BACK]`.

### 5. Partial-Fill Manual Cancel Reservation Accounting (`src/services/botExecutionEngine.ts:4364-4399`, `src/App.tsx:5372-5385`)
- **Attack / Fault Input**: Manually canceling a `PARTIALLY_FILLED` grid order (`amount: 0.01`, `filledQuantity: 0.004`, `remainingQuantity: 0.006`) or attempting to cancel an already `FILLED` order.
- **Pre-Fix Trace**: `manuallyCancelBotOrder` reverted `FILLED` orders to `CANCELED`, omitted `PARTIALLY_FILLED` from `activeOrdersCount`, and `App.tsx` skipped reservation release unless status was strictly `'OPEN'`.
- **Post-Fix Verification (`src/services/botExecutionEngine.ts:4364-4398`, `src/services/botExecutionEngine.test.ts:2698-2745`, `src/App.tsx:5375-5384`)**: Terminal orders return unchanged; `PARTIALLY_FILLED` cancels cleanly, zeroes `remainingQuantity`, updates `activeOrdersCount`, and releases exact unfilled reservation quantities.
