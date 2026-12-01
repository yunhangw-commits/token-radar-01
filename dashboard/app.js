// Token Launch Radar dashboard: renders window.RADAR (written by main.ts
// beside this page as ../data.js). No network, no framework: the board, a
// per-protocol detail view with its farm plan, and live filters over the
// ranked rows, plus the model's own workings shown next to the numbers.
(function () {
  'use strict';
  var R = window.RADAR;
  var $ = function (id) { return document.getElementById(id); };
  if (!R) { $('rows').innerHTML = '<tr><td colspan="8">No data: run main.ts first.</td></tr>'; return; }

  function money(n) {
    if (n === null || n === undefined) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  }
  function pct(n) {
    if (n === null || n === undefined) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function ageText(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days < 365) return days + 'd';
    return (days / 365).toFixed(1) + 'y';
  }

  // Header: the headline counts and the model, stated where a reader sees it.
  var totalImplied = R.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  $('stats').innerHTML = [
    [R.board_size, 'protocols ranked'],
    [R.watchlist_size, 'watchlist covered'],
    [R.early_size, 'early finds'],
    [money(totalImplied), 'total implied value'],
    ['×' + R.global_multiple.toFixed(2), 'median market multiple'],
    [R.as_of, 'snapshot date']
  ].map(function (s) { return '<div class="stat"><b>' + esc(s[0]) + '</b><span>' + esc(s[1]) + '</span></div>'; }).join('');
  $('method').innerHTML =
    'Model <code>' + esc(R.model_version) + '</code>: implied value = TVL × <b>effective category multiple</b> × growth × maturity × breadth × <b>quality</b>. ' +
    'The category multiple is not a guess: it is the median market-cap/TVL the snapshot itself records for protocols in that ' +
    'category whose token already trades, shrunk toward the global median when a category has few traded peers — and then ' +
    'pulled toward that median again by the category\u2019s <b>evidence confidence</b>, graded from how many traded peers priced ' +
    'it and how tightly they agree, so a barely-priced category cannot flood the top of the board. Quality discounts TVL in ' +
    'free fall (and, gently, blow-off spikes) and credits a protocol\u2019s standing against its own category\u2019s median TVL. ' +
    'Growth uses the 7-day TVL change (clamped −50%…+100%, weight 0.6); maturity rewards time tracked with no token ' +
    '(saturating at 3 years); breadth adds 3% per extra chain, capped at +15%. Every protocol below records no token in the ' +
    'snapshot; protocols whose token already trades are never ranked — they sit under “Already trading” as the calibration ' +
    'set the multiples come from. Each detail view shows its evidence confidence and its risk flags, and its farm plan ' +
    'reacts to them: falling TVL is farmed in tranches, a young protocol at starter size.';

  // Filter option lists, built from the data itself.
  var cats = {}, chains = {};
  R.rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  $('cat').innerHTML = '<option value="">All categories</option>' + Object.keys(cats).sort().map(function (c) {
    return '<option>' + esc(c) + '</option>';
  }).join('');
  $('chain').innerHTML = '<option value="">All chains</option>' + Object.keys(chains).sort().map(function (c) {
    return '<option>' + esc(c) + '</option>';
  }).join('');

  var state = { q: '', cat: '', chain: '', set: 'all', sort: 'implied', selected: null };

  function filtered() {
    var out = R.rows.filter(function (r) {
      if (state.q && (r.name + ' ' + r.slug).toLowerCase().indexOf(state.q) === -1) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) === -1) return false;
      if (state.set === 'watch' && !r.watchlist) return false;
      if (state.set === 'early' && r.watchlist) return false;
      return true;
    });
    var key = {
      implied: function (r) { return r.implied_value_usd; },
      tvl: function (r) { return r.tvl_usd; },
      growth: function (r) { return r.change_7d === null ? -1e9 : r.change_7d; },
      score: function (r) { return r.farm_score; },
      age: function (r) { return r.age_days === null ? -1 : r.age_days; }
    }[state.sort];
    out.sort(function (a, b) { return key(b) - key(a) || a.rank - b.rank; });
    return out;
  }

  function renderBoard() {
    var rows = filtered();
    $('count').textContent = rows.length + ' of ' + R.board_size + ' shown';
    $('empty').hidden = rows.length > 0;
    $('rows').innerHTML = rows.map(function (r) {
      var g = r.change_7d === null ? '' : (r.change_7d >= 0 ? 'up' : 'down');
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="pname">' + esc(r.name) + '</span>' +
        '<span class="badge ' + (r.watchlist ? 'w' : 'e') + '">' + (r.watchlist ? 'WATCHLIST' : 'EARLY') + '</span>' +
        '<br><span class="pslug">' + esc(r.slug) + ' · ' + esc(r.chains.slice(0, 3).join(', ') || '—') + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + g + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">×' + r.category_multiple.toFixed(2) + '</td>' +
        '<td class="implied">' + money(r.implied_value_usd) + '</td>' +
        '<td><div class="score"><div class="bar"><i style="width:' + r.farm_score + '%"></i></div>' + r.farm_score + '</div></td>' +
        '</tr>';
    }).join('');
    var trs = $('rows').querySelectorAll('tr');
    for (var i = 0; i < trs.length; i++) {
      trs[i].addEventListener('click', function () { select(this.getAttribute('data-slug'), true); });
    }
  }

  function bySlug(slug) {
    for (var i = 0; i < R.rows.length; i++) if (R.rows[i].slug === slug) return R.rows[i];
    return null;
  }

  // Detail view: the numbers, the model's arithmetic for this one protocol,
  // and the full farm plan. This is the view the second screenshot shows.
  function select(slug, pushHash) {
    var r = bySlug(slug);
    if (!r) return;
    state.selected = slug;
    if (pushHash) { try { history.replaceState(null, '', '#p/' + slug); } catch (e) { /* file URLs in some browsers */ } }
    var base = Math.round(r.tvl_usd * r.category_multiple);
    $('detail').innerHTML =
      '<h2>' + esc(r.name) + '</h2>' +
      '<div class="sub">#' + r.rank + ' of ' + R.board_size + ' · ' + esc(r.category || 'Uncategorised') + ' · records no token in the snapshot · ' +
      (r.watchlist ? 'on the watchlist' : 'early find below the $50M floor') + '</div>' +
      '<div class="kv">' +
      '<div><span>Implied launch value</span><b>' + money(r.implied_value_usd) + '</b></div>' +
      '<div><span>Farm score</span><b>' + r.farm_score + ' / 100</b></div>' +
      '<div><span>TVL</span><b>' + money(r.tvl_usd) + '</b></div>' +
      '<div><span>7-day change</span><b>' + pct(r.change_7d) + '</b></div>' +
      '<div><span>Tracked for</span><b>' + ageText(r.age_days) + '</b></div>' +
      '<div><span>Chains</span><b>' + r.chains.length + '</b></div>' +
      '<div><span>Evidence confidence</span><b>' + Math.round(r.confidence * 100) + '%</b></div>' +
      '<div><span>Quality</span><b>×' + r.quality_multiplier.toFixed(2) + '</b></div>' +
      '</div>' +
      (r.risks.length > 0
        ? '<div class="risks">' + r.risks.map(function (x) { return '<span class="chip">' + esc(x) + '</span>'; }).join('') + '</div>'
        : '<div class="risks"><span class="chip ok">No risk flags on its snapshot record</span></div>') +
      '<div class="formula">TVL <b>' + money(r.tvl_usd) + '</b> × category <b>×' + r.category_multiple.toFixed(2) + '</b> = ' + money(base) +
      '<br>× growth <b>×' + r.growth_multiplier.toFixed(2) + '</b> × maturity <b>×' + r.maturity_multiplier.toFixed(2) +
      '</b> × breadth <b>×' + r.breadth_multiplier.toFixed(2) + '</b> × quality <b>×' + r.quality_multiplier.toFixed(2) +
      '</b> = <span class="res">' + money(r.implied_value_usd) + '</span></div>' +
      '<p class="hint">Chains: ' + esc(r.chains.join(', ') || '—') + (r.listed_at ? ' · tracked since ' + esc(r.listed_at) : '') + '</p>' +
      '<h3>How to farm it</h3>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '<p class="hint">Implied value is this radar\u2019s own claim from the snapshot\u2019s figures, not a prediction that a token will launch.</p>';
    renderBoard();
  }

  // The multiples table: the market evidence behind every implied value.
  $('multiples').innerHTML =
    '<h2>Where the multiples come from</h2>' +
    '<p>Each multiple below is read off the snapshot itself: for every protocol whose token already trades, market cap ÷ TVL is one ' +
    'observation. A category\u2019s multiple is its median observation, shrunk toward the global median (×' + R.global_multiple.toFixed(2) +
    ') by its peer count and clamped to ×0.02…×3.00, so thin categories cannot mint giant values. The confidence grade says how ' +
    'far that evidence can be trusted — peer count plus how tightly the peers agree — and the multiple a protocol is scored ' +
    'with is pulled from the category figure toward the global median by exactly that confidence. A protocol whose category has ' +
    'no traded peers is scored at the global median and marked with 0 peers in its detail view.</p>' +
    '<table><thead><tr><th>Category</th><th>Traded peers</th><th>Raw median mcap/TVL</th><th>Multiple (shrunk)</th><th>Confidence</th></tr></thead><tbody>' +
    R.multiples.map(function (m) {
      return '<tr><td>' + esc(m.category) + '</td><td class="num">' + m.peers + '</td><td class="num">×' + m.raw_median.toFixed(2) +
        '</td><td class="num"><b>×' + m.multiple.toFixed(2) + '</b></td><td class="num">' + Math.round(m.confidence * 100) + '%</td></tr>';
    }).join('') + '</tbody></table>';

  // Already trading: kept apart from the board, shown as calibration.
  $('live').innerHTML =
    '<h2>Already trading — calibration only, never ranked</h2>' +
    '<p>These protocols record a token in the snapshot, so there is nothing to farm ahead of a launch. They are shown because their ' +
    'market values are the evidence the multiples above are built from, and because a radar that mixed them into the board would be ' +
    'ranking the past against the future.</p>' +
    '<table><thead><tr><th>Protocol</th><th>Category</th><th>Market cap</th><th>TVL</th><th>Mcap/TVL</th><th>7d</th></tr></thead><tbody>' +
    R.live.map(function (l) {
      var g = l.change_7d === null ? '' : (l.change_7d >= 0 ? 'up' : 'down');
      return '<tr><td><span class="pname">' + esc(l.name) + '</span><br><span class="pslug">' + esc(l.slug) + '</span></td>' +
        '<td>' + esc(l.category || '—') + '</td><td class="num">' + money(l.mcap_usd) + '</td><td class="num">' + money(l.tvl_usd) +
        '</td><td class="num">' + (l.mcap_tvl === null ? '—' : '×' + l.mcap_tvl.toFixed(2)) + '</td><td class="num ' + g + '">' + pct(l.change_7d) + '</td></tr>';
    }).join('') + '</tbody></table>';

  $('foot').innerHTML =
    '<b>Data:</b> ' + esc(R.source) + ' · snapshot as of ' + esc(R.as_of) + ', floor ' + money(R.floor_usd) + '. ' +
    '<b>Reading the board:</b> “records no token” is what the snapshot says, not proof a token does not exist; a wrapped, staked or ' +
    'bridged product of a traded token is never treated as a launch candidate. Farm plans assume one wallet per protocol and small ' +
    'positions; costs are estimates in USD. Model ' + esc(R.model_version) + ', computed by the program from the snapshot alone — ' +
    're-run it on a newer snapshot and the board, the multiples and the plans rebuild themselves.';

  // Controls and hash routes: #p/<slug> opens a detail, #f/<category> filters.
  $('q').addEventListener('input', function () { state.q = this.value.trim().toLowerCase(); renderBoard(); });
  $('cat').addEventListener('change', function () { state.cat = this.value; renderBoard(); });
  $('chain').addEventListener('change', function () { state.chain = this.value; renderBoard(); });
  $('set').addEventListener('change', function () { state.set = this.value; renderBoard(); });
  $('sort').addEventListener('change', function () { state.sort = this.value; renderBoard(); });

  var hash = location.hash || '';
  var pm = hash.match(/^#p\/(.+)$/);
  var fm = hash.match(/^#f\/(.+)$/);
  if (fm) {
    var catName = decodeURIComponent(fm[1]);
    if (cats[catName]) { state.cat = catName; $('cat').value = catName; }
  }
  renderBoard();
  if (pm && bySlug(decodeURIComponent(pm[1]))) select(decodeURIComponent(pm[1]), false);
  else if (fm && filtered().length > 0) select(filtered()[0].slug, false);
  else if (R.rows.length > 0) select(R.rows[0].slug, false);
})();
