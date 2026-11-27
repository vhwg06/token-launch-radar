// Token Launch Radar — the dashboard. Static page, no network: it reads the
// board main.ts wrote into ../data.js (window.RADAR) and renders it.
//
// Tabs: Pre-token board | Live tokens | Set aside | Method. The board is
// sortable and filterable; every row opens a detail view with the model's
// own breakdown and the protocol's farm plan. State lives in the URL hash,
// so a filtered view or a detail view is a link: #tab=board&cat=Dexs,
// #detail=steakhouse-financial. The model sandbox re-ranks the board live
// with different constants; it never rewrites board.json, which stays the
// submitted ranking.

(function () {
  'use strict';
  var DATA = window.RADAR || { rows: [], live: [], excluded: [] };
  var app = document.getElementById('app');
  var dialog = document.getElementById('detail');

  var state = {
    tab: 'board', q: '', cat: 'all', chain: 'all', risk: 'all',
    watch: false, minTvl: 0, sort: 'rank', dir: -1, detail: null,
    base: null, growth: null,
  };

  function money(n) {
    if (n === null || n === undefined) return '—';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + String(Math.round(n));
  }
  function pct(n) {
    if (n === null || n === undefined) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (k === 'text') n.textContent = attrs[k];
        else if (k === 'html') n.innerHTML = attrs[k];
        else if (k === 'onclick') n.addEventListener('click', attrs[k]);
        else if (k === 'oninput') n.addEventListener('input', attrs[k]);
        else if (k === 'onchange') n.addEventListener('change', attrs[k]);
        else n.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function readHash() {
    var h = location.hash.replace(/^#/, '');
    var p = new URLSearchParams(h);
    state.tab = p.get('tab') || 'board';
    state.q = p.get('q') || '';
    state.cat = p.get('cat') || 'all';
    state.chain = p.get('chain') || 'all';
    state.risk = p.get('risk') || 'all';
    state.watch = p.get('watch') === '1';
    state.minTvl = Number(p.get('minTvl') || 0);
    state.sort = p.get('sort') || 'rank';
    state.dir = p.get('dir') === '1' ? 1 : -1;
    state.detail = p.get('detail') || null;
    state.base = p.get('base') ? Number(p.get('base')) : null;
    state.growth = p.get('growth') ? Number(p.get('growth')) : null;
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.tab !== 'board') p.set('tab', state.tab);
    if (state.q) p.set('q', state.q);
    if (state.cat !== 'all') p.set('cat', state.cat);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.risk !== 'all') p.set('risk', state.risk);
    if (state.watch) p.set('watch', '1');
    if (state.minTvl) p.set('minTvl', String(state.minTvl));
    if (state.sort !== 'rank') p.set('sort', state.sort);
    if (state.dir === 1) p.set('dir', '1');
    if (state.detail) p.set('detail', state.detail);
    if (state.base !== null) p.set('base', String(state.base));
    if (state.growth !== null) p.set('growth', String(state.growth));
    var s = p.toString();
    history.replaceState(null, '', s ? '#' + s : location.pathname + location.search);
  }

  /** Implied value under the sandbox constants, else the submitted value. */
  function impliedOf(r) {
    if (state.base === null && state.growth === null) return r.implied_value_usd;
    var m = DATA.model;
    var base = state.base === null ? m.base_multiple : state.base;
    var w = state.growth === null ? m.growth_weight : state.growth;
    var g = r.change_7d === null ? 0 : Math.min(m.growth_cap, Math.max(m.growth_floor, r.change_7d));
    var growthMult = 1 + (g / 100) * w;
    return Math.max(1, Math.round(r.tvl_usd * base * growthMult * r.maturity_multiplier * r.breadth_multiplier * r.category_multiplier));
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var list = DATA.rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      if (state.cat !== 'all' && (r.category || 'Other') !== state.cat) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (state.risk !== 'all' && r.risk_band !== state.risk) return false;
      if (state.watch && !r.on_watchlist) return false;
      if (r.tvl_usd < state.minTvl) return false;
      return true;
    });
    var key = state.sort;
    var dir = state.dir;
    function cmp(a, b) {
      var va, vb;
      if (key === 'name') { va = a.name; vb = b.name; return (va < vb ? -1 : va > vb ? 1 : 0) * dir; }
      if (key === 'tvl') { va = a.tvl_usd; vb = b.tvl_usd; }
      else if (key === 'growth') { va = a.change_7d === null ? -999 : a.change_7d; vb = b.change_7d === null ? -999 : b.change_7d; }
      else if (key === 'age') { va = a.age_days === null ? -1 : a.age_days; vb = b.age_days === null ? -1 : b.age_days; }
      else if (key === 'risk') { va = a.risk_score; vb = b.risk_score; }
      else { va = impliedOf(a); vb = impliedOf(b); }
      return (va - vb) * dir || (a.slug < b.slug ? -1 : 1);
    }
    return list.sort(cmp);
  }

  function riskBadge(band) {
    return el('span', { 'class': 'badge ' + band.toLowerCase(), text: band });
  }
  function sortBtn(key, label) {
    var b = el('button', { type: 'button', text: label + (state.sort === key ? (state.dir < 0 ? ' ▼' : ' ▲') : '') });
    b.addEventListener('click', function () {
      if (state.sort === key) state.dir = -state.dir;
      else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
      writeHash(); render();
    });
    return b;
  }

  function boardTable() {
    var rows = filteredRows();
    var wrap = el('div');
    wrap.appendChild(el('p', { 'class': 'count', text: rows.length + ' of ' + DATA.rows.length + ' pre-token protocols shown' + (state.base !== null || state.growth !== null ? ' — sandbox values, not the submitted board' : '') }));
    if (!rows.length) {
      var empty = el('div', { 'class': 'empty' });
      empty.appendChild(el('p', { text: 'No protocol matches that filter.' }));
      empty.appendChild(el('button', { 'class': 'btn primary', type: 'button', text: 'Clear filters', onclick: function () {
        state.q = ''; state.cat = 'all'; state.chain = 'all'; state.risk = 'all'; state.watch = false; state.minTvl = 0;
        writeHash(); render();
      } }));
      wrap.appendChild(empty);
      return wrap;
    }
    var table = el('table', { 'class': 'board' });
    table.appendChild(el('caption', { text: 'Ranked by implied value. "Records no token" means DefiLlama lists no market cap, CoinGecko id or symbol — a record can be incomplete, so this is never stated as "has no token". Click a row for the detail view and farm plan.' }));
    var head = el('tr');
    [['rank', 'Rank'], ['name', 'Protocol'], ['tvl', 'TVL'], ['growth', '7d'], ['age', 'Age'], ['implied', 'Implied value'], ['risk', 'Risk']].forEach(function (pair) {
      var th = el('th', { 'class': (pair[0] === 'tvl' || pair[0] === 'growth' || pair[0] === 'age' || pair[0] === 'implied' || pair[0] === 'risk') ? 'num' : '' });
      th.appendChild(sortBtn(pair[0], pair[1]));
      head.appendChild(th);
    });
    table.appendChild(el('thead', {}, [head]));
    var body = el('tbody');
    rows.slice(0, 200).forEach(function (r) {
      var tr = el('tr');
      tr.addEventListener('click', function () { openDetail(r.slug); });
      tr.appendChild(el('td', { 'class': 'rank num', text: '#' + r.rank }));
      var nameTd = el('td');
      nameTd.appendChild(el('b', { text: r.name }));
      if (r.on_watchlist) nameTd.appendChild(el('span', { 'class': 'badge watchlist', text: ' watchlist' }));
      nameTd.appendChild(el('div', {}, [el('span', { 'class': 'pill', text: r.category || 'Other' })]));
      tr.appendChild(nameTd);
      tr.appendChild(el('td', { 'class': 'num', text: money(r.tvl_usd) }));
      var g = el('td', { 'class': 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) });
      tr.appendChild(g);
      tr.appendChild(el('td', { 'class': 'num', text: r.age_days === null ? 'unknown' : r.age_days + 'd' }));
      tr.appendChild(el('td', { 'class': 'num', text: money(impliedOf(r)) }));
      var riskTd = el('td', { 'class': 'num' });
      riskTd.appendChild(riskBadge(r.risk_band));
      tr.appendChild(riskTd);
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    if (rows.length > 200) wrap.appendChild(el('p', { 'class': 'count', text: 'Showing the first 200 of ' + rows.length + ' — narrow the filters to see the rest.' }));
    return wrap;
  }

  function liveTable() {
    var wrap = el('div');
    wrap.appendChild(el('p', { 'class': 'count', text: DATA.live.length + ' largest live-token protocols by market cap. Their value is the market\u2019s own fact, not a model — that is why they are set aside from the pre-token ranking.' }));
    var table = el('table', { 'class': 'board' });
    table.appendChild(el('caption', { text: 'Token live: these protocols already trade.' }));
    var head = el('tr');
    ['Protocol', 'Category', 'TVL', '7d', 'Market cap'].forEach(function (h, i) {
      head.appendChild(el('th', { 'class': i >= 2 ? 'num' : '', text: h }));
    });
    table.appendChild(el('thead', {}, [head]));
    var body = el('tbody');
    DATA.live.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', {}, [el('b', { text: r.name })]));
      tr.appendChild(el('td', { text: r.category || 'Other' }));
      tr.appendChild(el('td', { 'class': 'num', text: money(r.tvl_usd) }));
      tr.appendChild(el('td', { 'class': 'num ' + (r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) }));
      tr.appendChild(el('td', { 'class': 'num', text: money(r.mcap_usd) }));
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    return wrap;
  }

  function setAsideTable() {
    var wrap = el('div');
    wrap.appendChild(el('p', { 'class': 'count', text: DATA.excluded.length + ' pre-token protocols are set aside from the ranking: each is a wrapped, staked or bridged product of a token that already trades, a versioned release, or an exchange product — not a launch waiting to happen.' }));
    var table = el('table', { 'class': 'board' });
    table.appendChild(el('caption', { text: 'Set aside, with the reason each.' }));
    var head = el('tr');
    ['Protocol', 'Category', 'TVL', 'Why it is set aside'].forEach(function (h, i) {
      head.appendChild(el('th', { 'class': i === 2 ? 'num' : '', text: h }));
    });
    table.appendChild(el('thead', {}, [head]));
    var body = el('tbody');
    DATA.excluded.forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', {}, [el('b', { text: r.name })]));
      tr.appendChild(el('td', { text: r.category || 'Other' }));
      tr.appendChild(el('td', { 'class': 'num', text: money(r.tvl_usd) }));
      tr.appendChild(el('td', { text: r.reason }));
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    return wrap;
  }

  function methodView() {
    var m = DATA.model;
    var sec = el('section', { 'class': 'method' });
    sec.appendChild(el('h2', { text: 'How the radar works' }));
    var list = el('ol');
    [
      'Source: one sealed DefiLlama snapshot (' + esc(DATA.source) + '), as of ' + DATA.as_of + '. The snapshot never moves; every run of this entry reads the same bytes.',
      'Watchlist: ' + DATA.watchlist_size + ' protocols at or above the $' + (DATA.floor_usd / 1e6) + 'M floor that record no token and are not a wrapped, staked or bridged product. The floor is never the ceiling: the board also ranks ' + (DATA.board_size - DATA.watchlist_size) + ' pre-token protocols below it.',
      'Implied value (' + DATA.model_version + '): TVL x ' + m.base_multiple + ', times a growth factor from the 7-day TVL change (clamped ' + m.growth_floor + '% to +' + m.growth_cap + '%, weight ' + m.growth_weight + '), times a maturity factor from how long the protocol has run with no token (0.70 to 1.00 over ' + m.maturity_days + ' days), times a breadth factor for extra chains (+' + Math.round(m.breadth_per_chain * 100) + '% each, up to ' + m.breadth_max_chains + '), times 0.95 for fee-curator categories.',
      'Risk: a 0–100 score from falling TVL, a young or undated record, a single chain and a small TVL. Low is under 25, Watch 25–49, High 50 and over.',
      'Farm plans: seven steps per protocol, derived from its category, chains, TVL and age — what to do, what it costs and how long it takes. Nothing here predicts whether or when a token launches.',
      'Live tokens are shown apart with their market caps; wrapped, staked and bridged products are set aside with their reasons. A token that already trades in another form is not a launch.',
    ].forEach(function (t) { list.appendChild(el('li', { html: t })); });
    sec.appendChild(list);
    return sec;
  }

  function openDetail(slug) {
    state.detail = slug;
    writeHash();
    renderDetail();
  }
  function closeDetail() {
    state.detail = null;
    writeHash();
    if (dialog.open) dialog.close();
  }

  function renderDetail() {
    dialog.innerHTML = '';
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === state.detail) row = DATA.rows[i];
    if (!row) { if (dialog.open) dialog.close(); return; }
    var inner = el('div', { 'class': 'detail-inner' });
    var head = el('div', { 'class': 'detail-head' });
    var titleBox = el('div');
    titleBox.appendChild(el('h2', { id: 'detail-title', text: '#' + row.rank + ' ' + row.name }));
    titleBox.appendChild(el('p', { 'class': 'sub', text: (row.category || 'Other') + ' · ' + row.chains.join(', ') + (row.on_watchlist ? ' · on the watchlist' : '') }));
    head.appendChild(titleBox);
    head.appendChild(el('button', { 'class': 'btn', type: 'button', text: 'Close', onclick: closeDetail }));
    inner.appendChild(head);
    var facts = el('section');
    facts.appendChild(el('h3', { text: 'Snapshot figures' }));
    var dl = el('dl');
    [
      ['TVL', money(row.tvl_usd)], ['7-day change', pct(row.change_7d)],
      ['Listed', row.listed_at || 'unknown'], ['Age with no token', row.age_days === null ? 'unknown (365 days assumed)' : row.age_days + ' days'],
      ['Implied value', money(row.implied_value_usd)], ['Risk', row.risk_band + ' (' + row.risk_score + '/100)'],
    ].forEach(function (pair) {
      dl.appendChild(el('dt', { text: pair[0] }));
      dl.appendChild(el('dd', { text: pair[1] }));
    });
    facts.appendChild(dl);
    inner.appendChild(facts);
    var model = el('section');
    model.appendChild(el('h3', { text: 'How the implied value is built' }));
    var mdl = el('dl');
    [
      ['Base (TVL x ' + DATA.model.base_multiple + ')', money(row.tvl_usd * DATA.model.base_multiple)],
      ['Growth multiplier', 'x' + row.growth_multiplier.toFixed(2)],
      ['Maturity multiplier', 'x' + row.maturity_multiplier.toFixed(2)],
      ['Breadth multiplier', 'x' + row.breadth_multiplier.toFixed(2)],
      ['Category multiplier', 'x' + row.category_multiplier.toFixed(2)],
    ].forEach(function (pair) {
      mdl.appendChild(el('dt', { text: pair[0] }));
      mdl.appendChild(el('dd', { text: pair[1] }));
    });
    model.appendChild(mdl);
    inner.appendChild(model);
    var farm = el('section');
    farm.appendChild(el('h3', { text: 'Farm plan — seven steps' }));
    var ol = el('ol', { 'class': 'farm' });
    (row.farm_steps || []).forEach(function (s) { ol.appendChild(el('li', { text: s })); });
    farm.appendChild(ol);
    inner.appendChild(farm);
    inner.appendChild(el('p', { 'class': 'count', text: 'Snapshot as of ' + DATA.as_of + '. "Records no token" is what DefiLlama lists — a record can be incomplete.' }));
    dialog.appendChild(inner);
    if (!dialog.open) dialog.showModal();
  }

  function render() {
    app.innerHTML = '';
    var wrap = el('div', { 'class': 'wrap' });
    var hero = el('header', { 'class': 'hero' });
    hero.appendChild(el('h1', { html: 'Token Launch Radar<span class="dot">.</span>' }));
    hero.appendChild(el('p', { 'class': 'lede', text: 'Every protocol in the sealed DefiLlama snapshot that records no token yet, ranked by what its launch would be worth — with a farm plan for each one. Live tokens are shown apart; wrapped, staked and bridged products are set aside.' }));
    var stats = el('div', { 'class': 'stats' });
    [
      ['Protocols ranked', String(DATA.board_size)],
      ['On the watchlist', String(DATA.watchlist_size)],
      ['Live tokens set aside', String(DATA.live_size)],
      ['Set aside', String(DATA.excluded_size)],
      ['Top implied value', money(DATA.rows.length ? DATA.rows[0].implied_value_usd : 0)],
      ['Snapshot date', DATA.as_of],
    ].forEach(function (pair) {
      var s = el('div', { 'class': 'stat' });
      s.appendChild(el('span', { text: pair[0] }));
      s.appendChild(el('b', { 'class': pair[0] === 'Top implied value' ? 'green' : '', text: pair[1] }));
      stats.appendChild(s);
    });
    hero.appendChild(stats);
    var card = el('div', { 'class': 'modelcard' });
    var m = DATA.model;
    card.appendChild(el('h2', { text: 'The value model (' + DATA.model_version + ') — try it live' }));
    card.appendChild(el('p', { html: 'implied = TVL x <code>base</code> x growth x maturity x breadth x category. Move a slider to re-rank the board with your own constants; the submitted board.json never changes.' }));
    var sand = el('div', { 'class': 'sandbox' });
    function slider(label, key, min, max, step, val) {
      var lab = el('label', { text: label + ' ' });
      var out = el('output', { text: String(val) });
      var inp = document.createElement('input');
      inp.type = 'range'; inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.value = String(val);
      inp.addEventListener('input', function () {
        out.textContent = inp.value;
        state[key] = Number(inp.value);
        writeHash(); render();
      });
      lab.appendChild(inp); lab.appendChild(out);
      return lab;
    }
    sand.appendChild(slider('Base multiple', 'base', 0.1, 0.4, 0.01, state.base === null ? m.base_multiple : state.base));
    sand.appendChild(slider('Growth weight', 'growth', 0, 1, 0.05, state.growth === null ? m.growth_weight : state.growth));
    var reset = el('button', { 'class': 'btn', type: 'button', text: 'Reset to submitted model', onclick: function () {
      state.base = null; state.growth = null; writeHash(); render();
    } });
    sand.appendChild(reset);
    sand.appendChild(el('p', { 'class': 'note', text: 'Growth uses the 7-day TVL change clamped to ' + m.growth_floor + '%…+' + m.growth_cap + '%. Maturity runs 0.70–1.00 over ' + m.maturity_days + ' days; unknown age counts as ' + m.unknown_age_days + ' days.' }));
    card.appendChild(sand);
    hero.appendChild(card);
    wrap.appendChild(hero);

    var tabs = el('div', { 'class': 'tabs' });
    [['board', 'Pre-token board (' + DATA.board_size + ')'], ['live', 'Live tokens (' + DATA.live_size + ')'], ['setaside', 'Set aside (' + DATA.excluded_size + ')'], ['method', 'Method']].forEach(function (pair) {
      tabs.appendChild(el('button', {
        type: 'button', 'aria-pressed': state.tab === pair[0] ? 'true' : 'false', text: pair[1],
        onclick: function () { state.tab = pair[0]; writeHash(); render(); },
      }));
    });
    wrap.appendChild(tabs);

    if (state.tab === 'board') {
      var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
      var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains); }, []))).sort();
      var filters = el('div', { 'class': 'filters' });
      var qLab = el('label', { text: 'Search' });
      var qIn = el('input', { type: 'search', placeholder: 'Name or slug…', value: state.q });
      qIn.addEventListener('input', function () { state.q = qIn.value; writeHash(); render(); });
      qLab.appendChild(qIn);
      filters.appendChild(qLab);
      function select(label, options, cur, onPick) {
        var lab = el('label', { text: label });
        var sel = el('select');
        options.forEach(function (o) {
          var opt = el('option', { value: o, text: o === 'all' ? 'All' : o });
          if (o === cur) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', function () { onPick(sel.value); writeHash(); render(); });
        lab.appendChild(sel);
        return lab;
      }
      filters.appendChild(select('Category', ['all'].concat(cats), state.cat, function (v) { state.cat = v; }));
      filters.appendChild(select('Chain', ['all'].concat(chains), state.chain, function (v) { state.chain = v; }));
      filters.appendChild(select('Risk', ['all', 'Low', 'Watch', 'High'], state.risk, function (v) { state.risk = v; }));
      filters.appendChild(select('Min TVL', ['0', '50000000', '100000000', '250000000', '1000000000'], state.minTvl === 0 ? '0' : String(state.minTvl), function (v) { state.minTvl = Number(v); }));
      var watchLab = el('label', { 'class': 'check' });
      var watchIn = document.createElement('input');
      watchIn.type = 'checkbox'; watchIn.checked = state.watch;
      watchIn.addEventListener('change', function () { state.watch = watchIn.checked; writeHash(); render(); });
      watchLab.appendChild(watchIn);
      watchLab.appendChild(document.createTextNode('Watchlist only'));
      filters.appendChild(watchLab);
      var clear = el('button', { 'class': 'btn', type: 'button', text: 'Clear filters', onclick: function () {
        state.q = ''; state.cat = 'all'; state.chain = 'all'; state.risk = 'all'; state.watch = false; state.minTvl = 0;
        writeHash(); render();
      } });
      filters.appendChild(clear);
      wrap.appendChild(filters);
      wrap.appendChild(boardTable());
    } else if (state.tab === 'live') {
      wrap.appendChild(liveTable());
    } else if (state.tab === 'setaside') {
      wrap.appendChild(setAsideTable());
    } else {
      wrap.appendChild(methodView());
    }

    var foot = el('footer', { 'class': 'foot' });
    foot.appendChild(el('span', { text: 'Source: ' + DATA.source + ' · Snapshot as of ' + DATA.as_of + ' · Floor $' + (DATA.floor_usd / 1e6) + 'M · Model ' + DATA.model_version + '. Implied values are the model\u2019s claim, not a prediction of a launch.' }));
    wrap.appendChild(foot);
    app.appendChild(wrap);
    app.setAttribute('aria-busy', 'false');
    if (state.detail) renderDetail();
    else if (dialog.open) dialog.close();
  }

  dialog.addEventListener('close', function () {
    if (state.detail) { state.detail = null; writeHash(); }
  });
  window.addEventListener('hashchange', function () { readHash(); render(); });
  readHash();
  render();
})();
