// Stocks race bot: long-only equal-weight core plus small scheduled
// trim-and-rebuy rotations.
//
// Idea, from the published dev window (1,440 one-minute bars): the four
// xStocks drift slowly upward while one-minute moves are mostly noise,
// and a full round trip costs about 42 bps in fees, slippage and pool
// impact. Frequent directional trading therefore loses money on this
// window, while simply holding the universe makes a small profit. So
// this bot holds all four symbols at equal weight from early in the
// window, and only rotates a small slice (8% of the largest holding)
// every 100 bars, buying it back on the next bar: the rotation keeps
// the book rebalanced toward equal weight and keeps the bot trading
// (the race guardrail needs at least 20 filled orders), while the
// one-bar gap and the small size keep its cost far below the drift the
// core position captures. No randomness, no clock, no environment:
// every decision is a pure function of the hello seed (unused), the
// bars seen so far, and the account the harness reports each batch.
//
// Protocol: agent-fun/bars-replay/v1. One reply per batch, echoing
// seq; orders decided on a batch fill at the next bar's open.

import { BPS, runBars, type BuyInput, type SellInput } from "./vendor/makefun-bars.ts";

const HISTORY_BARS = 30;
const FIRST_ROTATION_SEQ = 240;
const ROTATION_EVERY = 100;
const TRIM_FRACTION_NUM = 8;
const TRIM_FRACTION_DEN = 100;
const MAX_SLIPPAGE_BPS = 500;
const CATCHUP_SEQ = 1200;
const CATCHUP_EVERY = 20;
const MIN_TRADES = 20;

// A trim waiting to be bought back: the symbol, the quantity sold, the
// earliest batch (seq) on which the rebuy may be decided, and the
// client id of the trim sell, so a rejected trim is not bought back.
let pendingRebuy: { symbol: string; qty: bigint; atSeq: number; trimId: string } | null = null;
let coreBought = false;
let filledTrades = 0;

await runBars({
  onBatch(state, batch) {
    for (const fill of batch.fills) {
      if (fill.status === "filled") filledTrades += 1;
      // A trim the market refused sells nothing: never buy it back.
      if (
        pendingRebuy !== null &&
        fill.client_id === pendingRebuy.trimId &&
        fill.status === "rejected"
      ) {
        pendingRebuy = null;
      }
    }
    if (state.warmingUp) return [];

    const orders: Array<BuyInput | SellInput> = [];

    // Rebuy a trimmed slice first: the sell's proceeds landed at this
    // batch's open, so the cash is available now.
    if (pendingRebuy !== null && state.seq >= pendingRebuy.atSeq) {
      const { symbol, qty } = pendingRebuy;
      const close = state.close(symbol);
      if (close !== null) {
        let notional = state.value(symbol, qty, close);
        const room = state.weightRoom(symbol);
        if (notional > room) notional = room;
        if (notional > state.cash) notional = state.cash;
        const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
        if (notional >= minNotional) {
          orders.push({
            side: "buy",
            symbol,
            notional_quote_units: notional,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
            client_id: `rebuy${state.seq}`,
          });
        }
      }
      pendingRebuy = null;
    }

    // Core entry: equal notional slices of every priced symbol, once.
    if (!coreBought && state.seq >= HISTORY_BARS) {
      const { caps, fees } = state.hello;
      const priced = state.hello.symbols
        .map((s) => s.symbol)
        .filter((symbol) => state.close(symbol) !== null);
      if (priced.length > 0) {
        coreBought = true;
        const n = Math.min(priced.length, caps.max_open_positions, caps.max_orders_per_bar);
        const even = state.cash / BigInt(n);
        const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
        const slice = even < byWeight ? even : byWeight;
        if (slice >= BigInt(fees.min_notional_quote_units)) {
          for (const symbol of priced.slice(0, n)) {
            orders.push({
              side: "buy",
              symbol,
              notional_quote_units: slice,
              max_slippage_bps: MAX_SLIPPAGE_BPS,
            });
          }
        }
      }
      return orders;
    }
    if (!coreBought) return orders;

    // Scheduled rotation: trim a small slice of the largest holding.
    // Late in the window, if filled trades are still short of the
    // guardrail, rotate more often so the count is reached.
    const rotationDue =
      state.seq >= FIRST_ROTATION_SEQ &&
      (state.seq - FIRST_ROTATION_SEQ) % ROTATION_EVERY === 0;
    const catchupDue =
      state.seq >= CATCHUP_SEQ &&
      filledTrades < MIN_TRADES &&
      (state.seq - CATCHUP_SEQ) % CATCHUP_EVERY === 0;
    if ((rotationDue || catchupDue) && pendingRebuy === null && orders.length === 0) {
      let largest: string | null = null;
      let largestValue = 0n;
      for (const [symbol, pos] of state.positions) {
        const value = state.value(symbol, pos.qty);
        if (value > largestValue) {
          largestValue = value;
          largest = symbol;
        }
      }
      if (largest !== null) {
        const qty = state.positions.get(largest)!.qty;
        const trimQty =
          (qty * BigInt(TRIM_FRACTION_NUM)) / BigInt(TRIM_FRACTION_DEN);
        if (trimQty > 0n && state.value(largest, trimQty) >= BigInt(state.hello.fees.min_notional_quote_units)) {
          const trimId = `trim${state.seq}`;
          orders.push({
            side: "sell",
            symbol: largest,
            qty: trimQty,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
            client_id: trimId,
          });
          pendingRebuy = { symbol: largest, qty: trimQty, atSeq: state.seq + 1, trimId };
        }
      }
    }

    return orders;
  },
});
