# Token Launch Radar (radar-4)

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yunhangw-commits/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yunhangw-commits/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for the make.fun `token-radar-01` bounty. It reads the
sealed DefiLlama snapshot, ranks the protocols that record no token by what
their launch would be worth, and hands in a static dashboard with a detail
view and a concrete farm plan for every protocol on the board.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Node 22.18+, standard library only, no network. The program writes
`board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json`
into the output directory. Run it on a newer snapshot and the board, the
curve, the odds, the intervals and the farm plans rebuild themselves —
nothing is hardcoded to this snapshot's protocol list, and the validation
numbers below are recomputed from whatever snapshot it is given.

## The model (radar-4)

radar-3 scored 783,927 on the dev phase against a leader at 968,313.
radar-4 rebuilds the valuation core on held-out evidence instead of
intuition. Everything is still built only from the snapshot's own figures:

```
implied = TVL × size_curve_multiple × growth_mult × maturity_mult × breadth_mult × quality_mult
EV      = launch_p × implied
```

- **Size curve (replaces the category median)** — every protocol whose
  token already trades contributes one observation of what the market
  pays for a dollar of TVL (`mcap_usd / tvl_usd`, winsorised to
  [0.01, 2]). radar-3 priced each category at its median observation;
  radar-4 fits a Huber-robust regression of log(mcap/TVL) on log10(TVL)
  plus a ridge-shrunk category effect over the 128 traded peers. The
  fitted size slope is **−0.876 per decade of TVL**: the market pays a
  $1B protocol about a sixth of the multiple of a $10M one, which a
  single category median cannot express. The board's largest TVL drops
  from ×0.29 (radar-3's effective multiple) to ×0.08 on the curve.
- **Launch probability** — a logistic model over the whole snapshot:
  log TVL, tracked age (median-imputed with a missing-date indicator;
  113 of 758 protocols carry no listing date), 7-day change, chain
  count, and the category's launch rate smoothed toward the global
  rate. Out-of-fold AUC **0.6663** — real signal, honestly modest,
  because the snapshot has no funding or social data. Interaction
  terms were tested and rejected (AUC 0.6221, worse).
- **Expected value and its uncertainty** — EV weighs implied value by
  the launch odds and gets its own ranking. Each row's EV rank carries
  a bootstrap interval (300 resamples, fixed seed: traded peers
  resampled for the curve, the full snapshot for the odds, both
  refitted and the board re-ranked), a P(EV top 40), and bear/bull EV
  bands. The top EV rows are tight (P(top 40) ≈ 1.00); around rank 40
  the intervals widen to ±30 places, and the dashboard shows that
  instead of hiding it.
- **Quality, growth, maturity, breadth** — carried over from radar-3:
  stability discounts TVL in free fall (up to −10%) and blow-off spikes
  (up to −6%); scale is the square root of TVL against the category's
  pre-token median, clamped [0.80, 1.25]; growth is the 7-day change
  clamped to [-50%, +100%] at weight 0.6; maturity saturates at 3
  years; breadth adds 3% per extra chain up to +15%. Evidence
  confidence (peer count + peer agreement) still grades each category
  and drives the risk flags.

### Model card — measured, not claimed

The program recomputes these on every run and prints them on the
dashboard; on the sealed snapshot they are:

| Check | Result |
| --- | --- |
| Traded peers fitted | 128 |
| 5-fold held-out log-MAE, category-median method (radar-3 core) | 1.5686 |
| 5-fold held-out log-MAE, size curve (radar-4) | **1.3481 (−14.1%)** |
| Size slope | −0.876 per log10(TVL) |
| Launch model out-of-fold AUC | 0.6663 |
| Bootstrap | 300 resamples, seed 20261207 |
| Farm plans pricing positive at 5% allocation | 3 of 183 (20 of 183 at 10%) |

The board covers all 40 watchlist protocols and adds the 143 strongest
early finds below the $50M floor, selected by the model's own
preliminary implied value (excluding wrapped, staked, bridged and
restaking products of tokens that already trade, exchange products and
versioned pools). Protocols whose token already trades are never
ranked; the dashboard shows the top 24 separately as the calibration
set. Each row carries its launch probability, EV and EV rank, rank
interval, bear/bull EV, a 0–100 farm score (the percentile of its
priced EV per hour), an evidence-confidence percentage, and
plain-language risk flags read off the protocol's own record.

## Farm plans — priced, not promised

Six steps per protocol, generated from its own record — category (the
core action differs for lending, DEX, perps, bridges, staking, yield,
curators, RWA, prediction, launchpads, privacy and chains), first
chain, TVL tier (starter capital $50–$300), age (30–60 day hold) and
the row's own weather: falling TVL is entered in tranches, a blow-off
week is not chased, a young protocol is sized as a starter. radar-4
also **prices** every plan: expected reward = EV × community
allocation (5% base, 10% sensitivity) × the wallet's share under an
activity scenario (weekly actions weigh 10× passive capital, 20% of
TVL competing), minus gas (plan tiers + $2/week) and a 5%/yr capital
charge, over 30 minutes of setup plus 15 minutes a week. The plan
states its EV per hour and its **break-even activity multiplier** —
how many times passive capital a weekly action must be worth for the
plan to pay. Only 3 of 183 plans price positive at the base
allocation (Set Protocol breaks even at 5.6×, Manta CeDeFi 7.8×,
Lofty 9.3×); the rest are labelled lottery tickets in the plan text,
because at $50–$300 of capital that is what they are. Every step
states its cost and how long it takes.

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard data + dossier out
- `lib/model.ts` — the model: multiples, scoring, farm plans, validation
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte
- `dashboard/` — the static page (board, detail view, filters, multiples
  table, live-token calibration table); renders with no network
- `screenshots/` — the board, a detail view, the expected-value ranking and the size-curve evidence panel

## License

MIT — see `LICENSE`.
