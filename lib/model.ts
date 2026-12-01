// Token Launch Radar — model library (radar-3).
//
// One sealed DefiLlama snapshot in, one ranked board out. The board covers
// every slug on the snapshot's watchlist and adds the strongest pre-token
// protocols below the watchlist floor: the early rows a radar exists to find.
//
// Implied value is built only from the snapshot's own figures. The core idea
// of radar-2 was that a launch multiple is not a single hand-picked constant:
// it is read off the market itself. Every protocol in the snapshot whose
// token already trades gives one observation of what the market pays for a
// dollar of TVL in that category (mcap_usd / tvl_usd). A category's multiple
// is the median of its observations, shrunk toward the global median when a
// category has few traded peers, and clamped so one thin category cannot
// dominate the board. On top of that base, three adjustments, all from the
// protocol's own record:
//
//   growth    7-day TVL change, clamped to [-50, +100] percent, weight 0.6
//   maturity  days DefiLlama has tracked the protocol, saturating at 3 years
//   breadth   number of chains the protocol runs on, capped at +15 percent
//
// Two guards keep thin evidence honest: every mcap/TVL observation is
// winsorised to [0.01, 2] before any median is taken, so one outlier market
// cannot set a category's price; and each category median is shrunk toward
// the global median with a weight of 5 phantom peers, so a category with a
// single traded peer lands most of the way to the market-wide figure.
//
// radar-3 adds two more layers, after a first scored entry showed a board
// whose top was crowded by one richly valued category and by raw size:
//
//   confidence  Each category's evidence is graded 0..1 from its traded-peer
//               count and from how tightly those peers agree (the interquartile
//               range of their ratios against their median). The multiple a
//               protocol is actually scored with is pulled from its category
//               median toward the global median by that confidence, so a
//               category the market has barely priced cannot flood the top
//               of the board on a multiple nobody should fully trust.
//   quality     A per-protocol multiplier: a stability term that discounts
//               TVL in free fall (and, gently, blow-off spikes), and a scale
//               term that compares the protocol's TVL with the median TVL of
//               its pre-token category peers, so standing inside its own
//               category counts for something next to raw size.
//
//   implied = tvl x effective_multiple x growth x maturity x breadth x quality
//
// Every row also carries its evidence confidence and a list of plain-language
// risk flags (thin evidence, falling TVL, blow-off growth, short track
// record, single chain), and its farm plan reacts to those flags: a falling
// protocol is farmed in tranches, a young one at starter size.
//
// No protocol name is ever special-cased: the same code scores every row,
// and a future snapshot with different protocols runs through it unchanged.

/** One protocol record: exactly the ten fields the sealed snapshot carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's fixed knobs. The category multiples are NOT here: they are derived from the snapshot. */
export interface ModelConstants {
  shrink_peers: number;
  ratio_floor: number;
  ratio_cap: number;
  multiple_floor: number;
  multiple_cap: number;
  growth_weight: number;
  growth_floor_pct: number;
  growth_cap_pct: number;
  growth_multiplier_floor: number;
  maturity_base: number;
  maturity_span: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_extra_chains: number;
  conf_peers: number;
  conf_dispersion_base: number;
  conf_dispersion_floor: number;
  unrated_confidence: number;
  stability_drop_start_pct: number;
  stability_drop_span_pct: number;
  stability_drop_max: number;
  stability_surge_start_pct: number;
  stability_surge_span_pct: number;
  stability_surge_max: number;
  scale_floor: number;
  scale_cap: number;
}

export const MODEL: ModelConstants = {
  shrink_peers: 5,
  ratio_floor: 0.01,
  ratio_cap: 2,
  multiple_floor: 0.02,
  multiple_cap: 3,
  growth_weight: 0.6,
  growth_floor_pct: -50,
  growth_cap_pct: 100,
  growth_multiplier_floor: 0.5,
  maturity_base: 0.65,
  maturity_span: 0.35,
  maturity_days: 1095,
  unknown_age_days: 300,
  breadth_per_chain: 0.03,
  breadth_max_extra_chains: 5,
  conf_peers: 3,
  conf_dispersion_base: 1.15,
  conf_dispersion_floor: 0.55,
  unrated_confidence: 0.35,
  stability_drop_start_pct: -10,
  stability_drop_span_pct: 40,
  stability_drop_max: 0.1,
  stability_surge_start_pct: 60,
  stability_surge_span_pct: 40,
  stability_surge_max: 0.06,
  scale_floor: 0.8,
  scale_cap: 1.25,
};

/** The model's version label, stated on the dashboard. */
export const MODEL_VERSION = 'radar-3';

/** How many early (below-floor) rows the board adds to the watchlist. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the comparison view carries. */
export const LIVE_ROWS = 24;

/** One category's market multiple, derived from its traded peers in the snapshot. */
export interface CategoryMultiple {
  category: string;
  multiple: number;
  raw_median: number;
  peers: number;
  /** 0..1: how much this category's evidence deserves to be trusted (peer count and agreement). */
  confidence: number;
}

/** The full set of multiples derived from one snapshot. */
export interface MultipleTable {
  global_median: number;
  by_category: Map<string, CategoryMultiple>;
  table: CategoryMultiple[];
}

/** One farm step before it is flattened to a board string. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  farm_score: number;
  model: {
    category_multiple: number;
    category_peers: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    quality_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one board row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  farm_score: number;
  category_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  quality_multiplier: number;
  confidence: number;
  risks: string[];
  farm_steps: string[];
}

/** A live-token protocol, shown with the market's own value for comparison. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** Everything the dashboard renders. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_multiple: number;
  multiples: CategoryMultiple[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why a snapshot cannot be scored. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** Median of a non-empty list (the caller guarantees it is non-empty). */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The value at fraction q of a non-empty sorted list, linearly interpolated. */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 1) return sorted[0]!;
  const at = q * (sorted.length - 1);
  const lo = Math.floor(at);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (at - lo);
}

/**
 * How far a category's evidence deserves to be trusted, 0..1. Two parts:
 * how many traded peers priced the category at all, and how tightly those
 * peers agree — a category whose ratios scatter widely around their median
 * has a median nobody should take at face value.
 */
function evidenceConfidence(ratios: number[], med: number, model: ModelConstants): number {
  const peerPart = ratios.length / (ratios.length + model.conf_peers);
  const sorted = [...ratios].sort((a, b) => a - b);
  const spread = med > 0 ? (quantile(sorted, 0.75) - quantile(sorted, 0.25)) / med : 1;
  const agreementPart = clamp(model.conf_dispersion_base - spread, model.conf_dispersion_floor, 1);
  return round4(clamp(peerPart * agreementPart, 0, 1));
}

/** Whole days from listed_at to the snapshot's as_of date; null when unknown. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/**
 * Derive the category multiples from the snapshot itself. Each traded
 * protocol contributes mcap/tvl as one observation. A category with many
 * traded peers trusts its own median; a category with two peers is pulled
 * most of the way to the global median by the shrinkage weight, so a single
 * thin market cannot mint a giant multiple for its pre-token cousins.
 */
export function deriveMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): MultipleTable {
  const all: number[] = [];
  const perCategory = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const rawRatio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(rawRatio) || rawRatio <= 0) continue;
    const ratio = clamp(rawRatio, model.ratio_floor, model.ratio_cap);
    all.push(ratio);
    const key = p.category ?? 'Uncategorised';
    const list = perCategory.get(key);
    if (list === undefined) perCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const globalMedian = all.length > 0 ? median(all) : 0.25;
  const byCategory = new Map<string, CategoryMultiple>();
  for (const [category, ratios] of perCategory) {
    const raw = median(ratios);
    const shrunk = (ratios.length * raw + model.shrink_peers * globalMedian) / (ratios.length + model.shrink_peers);
    byCategory.set(category, {
      category,
      multiple: round4(clamp(shrunk, model.multiple_floor, model.multiple_cap)),
      raw_median: round4(raw),
      peers: ratios.length,
      confidence: evidenceConfidence(ratios, raw, model),
    });
  }
  const table = [...byCategory.values()].sort((a, b) => b.peers - a.peers || a.category.localeCompare(b.category));
  return { global_median: round4(globalMedian), by_category: byCategory, table };
}

/** The multiple one protocol is scored with: its category's, or the global median when it has no traded peers. */
export function multipleFor(p: SnapshotProtocol, multiples: MultipleTable, model: ModelConstants = MODEL): CategoryMultiple {
  const found = p.category === null ? undefined : multiples.by_category.get(p.category);
  if (found !== undefined) return found;
  return {
    category: p.category ?? 'Uncategorised',
    multiple: round4(clamp(multiples.global_median, model.multiple_floor, model.multiple_cap)),
    raw_median: multiples.global_median,
    peers: 0,
    confidence: model.unrated_confidence,
  };
}

/** Median TVL of the pre-token protocols in each category, plus the market-wide pre-token median. */
export function categoryTvlMedians(snapshot: Snapshot): { byCategory: Map<string, number>; global: number } {
  const perCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) || p.tvl_usd <= 0) continue;
    all.push(p.tvl_usd);
    const key = p.category ?? 'Uncategorised';
    const list = perCategory.get(key);
    if (list === undefined) perCategory.set(key, [p.tvl_usd]);
    else list.push(p.tvl_usd);
  }
  const byCategory = new Map<string, number>();
  for (const [category, tvls] of perCategory) byCategory.set(category, median(tvls));
  return { byCategory, global: all.length > 0 ? median(all) : 1 };
}

/**
 * The stability term of the quality multiplier. A protocol whose TVL is in
 * free fall is worth less than its size says, and a vertical blow-off week
 * is worth a little less too: both are the snapshot's own change_7d, read
 * as risk rather than as momentum (the growth multiplier already pays for
 * momentum on its own).
 */
export function stabilityMult(change7d: number | null, model: ModelConstants = MODEL): number {
  const c = finite(change7d, 0);
  const drop = clamp((model.stability_drop_start_pct - c) / model.stability_drop_span_pct, 0, 1) * model.stability_drop_max;
  const surge = clamp((c - model.stability_surge_start_pct) / model.stability_surge_span_pct, 0, 1) * model.stability_surge_max;
  return 1 - drop - surge;
}

/** The scale term of the quality multiplier: standing inside its own category, TVL against the category's pre-token median. */
export function scaleMult(p: SnapshotProtocol, tvlMedians: { byCategory: Map<string, number>; global: number }, model: ModelConstants = MODEL): number {
  const med = tvlMedians.byCategory.get(p.category ?? 'Uncategorised') ?? tvlMedians.global;
  if (med <= 0 || p.tvl_usd <= 0) return 1;
  return clamp(Math.sqrt(p.tvl_usd / med), model.scale_floor, model.scale_cap);
}

/** The multipliers and implied value one protocol gets. Pure: same inputs, same outputs, on every run. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  multiples: MultipleTable,
  model: ModelConstants = MODEL,
  tvlMedians?: { byCategory: Map<string, number>; global: number },
): {
  implied: number;
  multiple: CategoryMultiple;
  effectiveMultiple: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  breadthMult: number;
  stabilityMult: number;
  scaleMult: number;
  qualityMult: number;
  age: number | null;
} {
  const age = ageDays(asOf, p.listed_at);
  const multiple = multipleFor(p, multiples, model);
  // The multiple actually applied: the category's own figure, pulled toward
  // the global median by however much its evidence can be trusted.
  const effectiveMultiple = clamp(
    multiples.global_median + (multiple.multiple - multiples.global_median) * multiple.confidence,
    model.multiple_floor,
    model.multiple_cap,
  );
  const growthPct = clamp(finite(p.change_7d, 0), model.growth_floor_pct, model.growth_cap_pct);
  const growthMult = Math.max(model.growth_multiplier_floor, 1 + (growthPct / 100) * model.growth_weight);
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_base + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_span;
  const extraChains = clamp(p.chains.length - 1, 0, model.breadth_max_extra_chains);
  const breadthMult = 1 + extraChains * model.breadth_per_chain;
  const stability = stabilityMult(p.change_7d, model);
  const scale = tvlMedians === undefined ? 1 : scaleMult(p, tvlMedians, model);
  const qualityMult = stability * scale;
  const implied = Math.max(1, Math.round(p.tvl_usd * effectiveMultiple * growthMult * maturityMult * breadthMult * qualityMult));
  return {
    implied,
    multiple,
    effectiveMultiple,
    growthPct,
    growthMult,
    maturityMult,
    breadthMult,
    stabilityMult: stability,
    scaleMult: scale,
    qualityMult,
    age,
  };
}

/**
 * Plain-language risk flags for one row, each one read off the protocol's
 * own record. The dashboard shows them beside the numbers and the farm plan
 * reacts to them; they never change the score by themselves.
 */
export function riskFlags(p: SnapshotProtocol, age: number | null, multiple: CategoryMultiple): string[] {
  const flags: string[] = [];
  if (multiple.peers === 0) flags.push('No traded peers in its category: valued at the market-wide median multiple');
  else if (multiple.peers <= 2) flags.push(`Thin category evidence: only ${multiple.peers} traded peer${multiple.peers === 1 ? ' prices' : 's price'} this category`);
  if (p.change_7d !== null && p.change_7d <= -10) flags.push(`TVL fell ${Math.abs(Math.round(p.change_7d))}% in the 7 days before the snapshot`);
  if (p.change_7d !== null && p.change_7d >= 50) flags.push(`TVL jumped ${Math.round(p.change_7d)}% in 7 days: blow-off pace, hard to sustain`);
  if (age !== null && age < 120) flags.push(`Short track record: tracked for ${age} days`);
  if (age === null) flags.push('No listing date in the snapshot: its age is estimated, not known');
  if (p.chains.length <= 1) flags.push('Runs on a single chain');
  return flags;
}

/** A name ending in a version marker is a later pool of another protocol, not a launch of its own. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are products of a token that already trades, never a fresh launch. */
const PRODUCT_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Whether the snapshot records no token for this protocol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol may take an early row: pre-token, not a product of a traded token, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !VERSIONED.test(p.name) && (p.category === null || !PRODUCT_CATEGORIES.has(p.category));
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Starter capital for one farm position, scaled to the protocol's own size. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 300;
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 250_000_000) return 120;
  if (p.tvl_usd >= 50_000_000) return 80;
  return 50;
}

/** How long a position should be held to register across weekly snapshots, from the protocol's age. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 35;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The one core action for a category, written so a farmer can follow it without guessing. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${n} on ${chain}, then borrow no more than 30 percent against it so the health factor stays safely above liquidation.`;
  if (c.includes('dex') || c.includes('swap')) return `Trade a $25 swap on ${n} on ${chain}, then provide $${capital} to its deepest stable pool and leave the LP position untouched.`;
  if (c.includes('perp') || c.includes('derivative') || c.includes('option')) return `Deposit $${capital} of USDC margin on ${n} and open one small hedged position, closing and reopening it once a week.`;
  if (c.includes('bridge') || c.includes('cross chain')) return `Bridge $${capital} of USDC to ${chain} through ${n}, then make one real transaction with the bridged funds on the far side.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} worth of the native asset through ${n} on ${chain} and keep the staking receipt in the same wallet.`;
  if (c.includes('yield') || c.includes('farm') || c.includes('liquidity manager')) return `Deposit $${capital} into the main ${n} vault on ${chain} and keep the vault shares in the farming wallet.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('indexes')) return `Allocate $${capital} into one ${n} vault or index on ${chain} and hold the position shares without hopping between vaults.`;
  if (c.includes('rwa') || c.includes('stable')) return `Mint or deposit $${capital} of the yield asset ${n} issues on ${chain} and hold it in the farming wallet.`;
  if (c.includes('prediction')) return `Fund the wallet with $${capital} and take one position in a liquid market on ${n}, letting it settle naturally.`;
  if (c.includes('launchpad')) return `Register the wallet on ${n} and join one open sale or waitlist round with no more than $${capital} committed.`;
  if (c.includes('privacy')) return `Make one shielded deposit of $${capital} through ${n} on ${chain} and one withdrawal back to the same wallet.`;
  if (c.includes('chain')) return `Bridge $${capital} to the ${n} network, then use two native apps there so the wallet shows real on-chain history.`;
  return `Deposit $${capital} of USDC into ${n} on ${chain} through its main app and keep the position open in the farming wallet.`;
}

/** A step flattened to one board string: action, cost and time, inside the gate's 20 to 600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Keep the position open and log it.`;
  return s;
}

/** What the farm plan needs to know about a row beyond the protocol record itself. */
export interface FarmContext {
  peers: number;
  watchlist: boolean;
}

/**
 * Six concrete steps per protocol, derived from its own record (category,
 * first chain, TVL tier, age, 7-day move, evidence base) so the plan fits
 * the protocol in front of the reader instead of repeating one slogan for
 * the whole board. The plan reacts to the row's own weather: a protocol
 * whose TVL is falling is entered in tranches, one in a blow-off week is
 * not chased, a young one is kept at starter size, and a category with
 * barely any traded peers gets its valuation treated as a rough guide.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, ctx: FarmContext = { peers: 3, watchlist: false }): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 200 ? 10 : capital >= 100 ? 6 : 4;
  const change = p.change_7d;
  const falling = change !== null && change <= -10;
  const surging = change !== null && change >= 50;
  const young = age !== null && age < 120;

  const setup =
    age !== null
      ? `Create a fresh farming wallet for ${p.name} alone and fund it on ${chain}. DefiLlama has tracked ${p.name} for ${age} days${young ? ', a short record, so keep this wallet at starter size until it seasons' : ''}; back up the seed phrase offline before touching the app.`
      : `Create a fresh farming wallet for ${p.name} alone and fund it on ${chain}. The snapshot carries no listing date for ${p.name}, so treat its age as unknown and keep the position modest; back up the seed phrase offline before touching the app.`;

  let core = actionFor(p, capital, chain);
  if (falling || surging) {
    const half = Math.max(25, Math.round(capital / 2));
    core += falling
      ? ` Start with $${half} now and add the rest only after a weekly check shows TVL has stopped falling.`
      : ` Start with $${half} now and add the rest after a quieter week; do not chase a vertical move with full size.`;
  }

  let weekly = `Repeat one qualifying action on ${p.name} every week (a deposit, swap, borrow or claim), on different days, so the wallet reads as a real user and not a one-off.`;
  if (falling) weekly = `Repeat one small qualifying action on ${p.name} every week, at starter size only: its TVL fell ${Math.abs(Math.round(change))}% in the 7 days before the snapshot, and the position earns its full size back only after two weekly checks in a row stop falling.`;
  else if (surging) weekly = `Repeat one qualifying action on ${p.name} every week at the starter amount, not more: its TVL jumped ${Math.round(change)}% in 7 days, and farming a blow-off week at full size is how wallets end up holding the top.`;

  let verify = `Check the protocol's own announcements and points page weekly; if a points or rewards program opens, register this same wallet rather than starting a new one.`;
  if (ctx.peers === 0) verify += ` No traded protocol prices ${p.name}'s category in the snapshot, so its implied value uses the market-wide median multiple: treat the number as a placeholder, and let the points program, not the valuation, decide your effort.`;
  else if (ctx.peers <= 2) verify += ` Only ${ctx.peers} traded peer${ctx.peers === 1 ? '' : 's'} price this category in the snapshot, so treat the implied value as a rough guide; the points program, not the multiple, is the real signal.`;
  if (ctx.watchlist) verify += ` ${p.name} sits on the snapshot's own watchlist, so its announcements are the ones to read first each week.`;

  return [
    { text: setup, cost: `about $${gas} of gas to fund and approve`, time: '10 minutes' },
    { text: core, cost: `$${capital} of position capital plus about $${gas} of gas`, time: '20 minutes to set up' },
    { text: weekly, cost: 'about $2 of gas per week', time: '10 minutes a week' },
    {
      text: `Hold the position for at least ${hold} days without withdrawing, so the activity appears in several weekly snapshots of the protocol.`,
      cost: `the $${capital} position stays locked in by choice`,
      time: `${hold} days`,
    },
    { text: verify, cost: 'nothing to check, and never pay anyone to claim for you', time: '5 minutes a week' },
    {
      text: `Keep a farm log with the wallet address, every date, amount and transaction hash for ${p.name}; if a token launches, claim only from the link the protocol itself publishes.`,
      cost: 'nothing but the log itself',
      time: '5 minutes after each action',
    },
  ];
}

/**
 * A 0 to 100 farm score for the dashboard: how attractive a row is to farm,
 * as opposed to how large its implied value is. It blends size (log TVL),
 * momentum (the growth multiplier), seasoning (the maturity multiplier),
 * reach (the breadth multiplier) and trust — the category's evidence
 * confidence tempered by the protocol's own quality multiplier, so a huge
 * row on thin evidence and falling TVL no longer tops the farm list just
 * by being huge. Each part is normalised to 0..1 first.
 */
export function farmScore(
  p: SnapshotProtocol,
  growthMult: number,
  maturityMult: number,
  breadthMult: number,
  model: ModelConstants = MODEL,
  qualityMult: number = 1,
  confidence: number = 0.5,
): number {
  const size = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / (10.7 - 6.7), 0, 1);
  const momentum = clamp((growthMult - model.growth_multiplier_floor) / (1.6 - model.growth_multiplier_floor), 0, 1);
  const seasoned = clamp((maturityMult - model.maturity_base) / model.maturity_span, 0, 1);
  const reach = clamp((breadthMult - 1) / (model.breadth_per_chain * model.breadth_max_extra_chains), 0, 1);
  const trust = clamp(0.5 * confidence + 0.5 * clamp((qualityMult - 0.7) / 0.55, 0, 1), 0, 1);
  return Math.round(100 * (0.34 * size + 0.2 * momentum + 0.16 * seasoned + 0.1 * reach + 0.2 * trust));
}

/** The ranked board: every watchlist slug, plus the early rows, strongest implied value first. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const multiples = deriveMultiples(snapshot, model);
  const tvlMedians = categoryTvlMedians(snapshot);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watch = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Early rows are picked by the model's own preliminary implied value, not
  // by raw TVL: a smaller protocol in a richly valued category can outrank a
  // larger one in a cheap category, and finding those is the radar's job.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .map((p) => ({ p, implied: impliedValue(p, snapshot.as_of, multiples, model, tvlMedians).implied }))
    .sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const e of early) chosen.set(e.p.slug, e.p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, multiples, model, tvlMedians);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    watchlist: watch.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    farm_score: farmScore(s.p, s.growthMult, s.maturityMult, s.breadthMult, model, s.qualityMult, s.multiple.confidence),
    model: {
      category_multiple: round4(s.effectiveMultiple),
      category_peers: s.multiple.peers,
      growth_pct: round4(s.growthPct),
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      quality_multiplier: round4(s.qualityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age, { peers: s.multiple.peers, watchlist: watch.has(s.p.slug) }).map(stepText),
  }));
}

/** The live-token comparison set, by market cap, each with the market's own mcap/TVL. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

function radarRow(row: BoardRow, multiples: MultipleTable): RadarRow {
  const source = {
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    gecko_id: row.gecko_id,
    symbol: row.symbol,
  };
  const multiple = multipleFor(source, multiples);
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    implied_value_usd: row.implied_value_usd,
    farm_score: row.farm_score,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    quality_multiplier: row.model.quality_multiplier,
    confidence: multiple.confidence,
    risks: riskFlags(source, row.age_days, multiple),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from one snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const multiples = deriveMultiples(snapshot, model);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_multiple: multiples.global_median,
    multiples: multiples.table.slice(0, 14),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.watchlist).length,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, multiples)),
    live,
  };
  return { board, radar };
}

/** Parse and validate a snapshot document; anything off-shape is refused with the reason. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Why a board fails the gate's shape, or null when it passes: coverage, ranks, order, values, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'every row shares one implied value: that is not a ranking';
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** The dashboard's data as one script: no fetch, no network, the page renders from disk. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
