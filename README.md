# Token Launch Radar (radar-2)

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
multiples and the farm plans rebuild themselves — nothing is hardcoded
to this snapshot's protocol list.

## The model (radar-2)

Implied value is built only from the snapshot's own figures:

```
implied = TVL × category_multiple × growth_mult × maturity_mult × breadth_mult
```

- **Category multiple** — the heart of radar-2. Every protocol whose token
  already trades contributes one observation of what the market pays for a
  dollar of TVL in its category (`mcap_usd / tvl_usd`). A category's
  multiple is the median of its observations, with two honesty guards:
  each observation is winsorised to [0.01, 2] so one outlier market cannot
  set a category's price, and the median is shrunk toward the global
  median with a weight of 5 phantom peers, so a category with a single
  traded peer lands most of the way to the market-wide figure. The result
  is clamped to [0.02, 3]. A protocol whose category has no traded peers
  is scored at the global median.
- **Growth** — 7-day TVL change, clamped to [-50%, +100%], weight 0.6,
  multiplier floored at 0.5.
- **Maturity** — days DefiLlama has tracked the protocol with no token,
  0.65 + 0.35 × min(age, 1095d) / 1095d; unknown age counts as 300 days.
- **Breadth** — +3% per chain beyond the first, capped at +15%.

The board covers all 40 watchlist protocols and adds the 143 strongest
early finds below the $50M floor, selected by the model's own preliminary
implied value (excluding wrapped, staked, bridged and restaking products
of tokens that already trade, exchange products and versioned pools).
Protocols whose token already trades are never ranked; the dashboard
shows the top 24 separately as the calibration set the multiples come
from. Each row also carries a 0–100 farm score blending size, momentum,
seasoning and reach.

## Farm plans

Six steps per protocol, generated from its own record — category (the
core action differs for lending, DEX, perps, bridges, staking, yield,
curators, RWA, prediction, launchpads, privacy and chains), first chain,
TVL tier (starter capital $50–$300) and age (30–60 day hold). Every step
states its cost and how long it takes.

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard data + dossier out
- `lib/model.ts` — the model: multiples, scoring, farm plans, validation
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte
- `dashboard/` — the static page (board, detail view, filters, multiples
  table, live-token calibration table); renders with no network
- `screenshots/` — the board, a detail view and a filtered view

## License

MIT — see `LICENSE`.
