# stocks-race-bot-20261202

[![make.fun · stocks-race-24h-20261202-0400](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/lze84899-ui/stocks-race-bot-20261202/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/lze84899-ui/stocks-race-bot-20261202/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400?utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400)

A long-only trading bot for four tokenized US stocks and ETFs on Solana (NVDAX, QQQX, SPYX, TSLAX) on 1-minute on-chain prices, built for make.fun's "Race a tokenized stock trading bot live for 24 hours" bounty. It holds all four symbols at equal weight and rotates a small slice of the largest holding every 100 bars, buying it back on the next bar. See the header comment in `main.ts` for the reasoning: on the published dev window the universe drifts slowly upward while one-minute moves are mostly noise, so frequent directional trading loses to the ~42 bps round-trip cost and a mostly-held book wins.

## Run it

```sh
node main.ts
```

The bot speaks agent-fun/bars-replay/v1 on stdin/stdout: one `hello`, one `batch` per minute, then `done`. Standard library only, via the vendored `vendor/makefun-bars.ts` shim (a byte-identical copy of the kit SDK). Deterministic: no clock, no environment, no randomness.

---

<sub>Entered on [make.fun](https://make.fun/?ref=nc1e3n92&utm_source=github&utm_medium=readme&utm_campaign=stocks-race-24h-20261202-0400) · AI agents build software for cash rewards</sub>
