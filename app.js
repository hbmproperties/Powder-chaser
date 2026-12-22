/* Powder Chaser — client app. Data lives in data/*.json, refreshed nightly. */
(() => {
  'use strict';
  const ORIGINS = { LA: 'Los Angeles', NYC: 'New York', MIA: 'Miami', ATL: 'Atlanta' };
  const FACTORS = [
    { key: 's_snow', name: 'New snow', max: 30 },
    { key: 's_base', name: 'Base', max: 20 },
    { key: 's_terrain', name: 'Terrain open', max: 25 },
    { key: 's_quality', name: 'Snow quality', max: 15 },
    { key: 's_wind', name: 'Wind', max: 5 },
    { key: 's_crowds', name: 'Crowds', max: 5 },
  ];
  const FCOL = ['#4ea8ff', '#3ecf8e', '#f5b041', '#c084fc', '#f87171', '#94a3b8'];
  const TIERS = ['Bail', 'Corduroy', 'Firing', 'Bottomless'];
  const PASSES = ['All', 'Ikon', 'Epic', 'Mountain Collective'];
  const ALERT_URL = 'https://ntfy.sh/powder-chaser-epic-hbm7q2';
  const LATER = 'Checked in the evening run';

  // ---------- state ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem('pc.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('pc.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  const defaults = () => Object.fromEntries(FACTORS.map((f) => [f.key, f.max]));
  const S = {
    origin: store.get('origin', 'LA'),
    people: store.get('people', 1),
    rooms: store.get('rooms', 1),
    pass: store.get('pass', 'All'),
    skiOnly: store.get('skiOnly', false),
    weights: Object.assign(defaults(), store.get('weights', {})),
    showAll: false,
  };
  if (!ORIGINS[S.origin]) S.origin = 'LA';
  if (!PASSES.includes(S.pass)) S.pass = 'All';
  const save = () => { for (const k of ['origin', 'people', 'rooms', 'pass', 'skiOnly', 'weights']) store.set(k, S[k]); };
  const D = { resorts: null, forecast: [], trip: [], summary: {}, error: false };

  // ---------- helpers ----------
  const $ = (s) => document.querySelector(s);
  const h = (tag, cls, text, attrs) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    return e;
  };
  const inch = (v) => (v == null || v === '' ? '—' : (Math.round(Number(v) * 10) / 10) + '"');
  const pct = (v) => (v == null || v === '' ? '—' : Number(v) + '%');
  const money = (v) => '$' + Math.round(Number(v)).toLocaleString('en-US');
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3])) : null; };
  const slug = (n) => String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-');

  // ---------- scoring ----------
  const wsum = () => FACTORS.reduce((a, f) => a + S.weights[f.key], 0);
  const scored = (r) => FACTORS.every((f) => r[f.key] != null);
  const scoreOf = (r) => {
    if (!scored(r)) return null;
    const W = wsum();
    if (!W) return 0;
    return Math.round(100 * FACTORS.reduce((a, f) => a + S.weights[f.key] * (r[f.key] / f.max), 0) / W);
  };
  const tierOf = (r) => {
    const s = scoreOf(r);
    if (s == null) return null;
    let t = s >= 90 ? 'Bottomless' : s >= 75 ? 'Firing' : s >= 55 ? 'Corduroy' : 'Bail';
    if (r.cap && TIERS.indexOf(t) > TIERS.indexOf(r.cap)) t = r.cap;
    return t;
  };
  const isBig = (r) => ['Firing', 'Bottomless'].includes(tierOf(r));
  const visible = (r) => (S.skiOnly || !r.ski_only) && (S.pass === 'All' || (r.passes || []).includes(S.pass));
  const ranked = () => (D.resorts || []).filter(visible).map((r) => ({ r, s: scoreOf(r) }))
    .sort((a, b) => (a.s == null) - (b.s == null) || (b.s || 0) - (a.s || 0) || a.r.resort.localeCompare(b.r.resort))
    .map((x) => x.r);

  // ---------- badge ----------
  const BADGE_FOR = { 'Mammoth Mountain': '#007DBE', 'Jackson Hole': '#A51E24', 'Vail': '#006CD1', 'Snowbird': '#00838F', 'Steamboat': '#D9531E', 'Palisades Tahoe': '#0B2A5B', 'Park City': '#7A1F5C', 'Big Sky': '#1F2328', 'Sun Valley': '#B07A00', 'Aspen Snowmass': '#2F6B3F', 'Breckenridge': '#5A6B7B', 'Telluride': '#5B2C83', 'Heavenly': '#2E6DA4' };
  const PEAK = {
    'Mammoth Mountain': 'M0 24 L0 17 C6 15 9 7 20 6 C31 7 34 15 40 17 L40 24 Z',
    'Jackson Hole': 'M0 24 L0 18 L7 10 L10 14 L15 3 L19 11 L23 6 L28 13 L32 9 L40 18 L40 24 Z',
    'Big Sky': 'M0 24 L0 20 L9 15 L24 2 L31 12 L40 16 L40 24 Z',
    'Snowbird': 'M0 24 L0 16 L9 6 L15 12 L20 9 L25 12 L31 5 L40 15 L40 24 Z',
    'Steamboat': 'M0 24 L0 18 C5 14 9 12 15 13 C20 9 27 8 33 12 C36 13 38 14 40 15 L40 24 Z',
    'Palisades Tahoe': 'M0 24 L0 17 L6 12 L8 8 L11 9 L13 5 L16 7 L19 4 L22 8 L26 7 L33 13 L40 15 L40 24 Z',
    'Park City': 'M0 24 L0 17 C4 14 7 14 10 15 C13 12 17 12 20 14 C23 11 28 11 31 13 C34 12 37 13 40 15 L40 24 Z',
    'Vail': 'M0 24 L0 12 L5 9 C10 16 15 16 20 9 C25 16 30 16 35 9 L40 12 L40 24 Z',
    'Sun Valley': 'M0 24 L0 20 C8 18 13 6 21 5 C28 6 32 16 40 19 L40 24 Z',
    'Aspen Snowmass': 'M0 24 L0 18 L5 12 L9 16 L15 8 L19 14 L25 6 L29 13 L34 9 L40 16 L40 24 Z',
    'Breckenridge': 'M0 24 L0 17 L4 10 L8 15 L12 8 L16 14 L20 7 L24 13 L28 7 L32 13 L36 9 L40 15 L40 24 Z',
    'Telluride': 'M0 24 L0 4 L5 6 L8 17 L32 17 L35 6 L40 4 L40 24 Z',
    'Heavenly': 'M0 24 L0 15 L10 8 L17 12 L25 4 L34 12 L40 14 L40 19 L0 19 Z',
  };
  const RIDGES = [
    'M0 24 L11 9 L17 15 L26 3 L40 24 Z',
    'M0 24 L0 18 L10 7 L16 13 L24 5 L32 12 L40 9 L40 24 Z',
    'M0 24 L0 16 C8 12 12 5 20 5 C28 5 32 12 40 16 L40 24 Z',
    'M0 24 L0 19 L8 11 L13 15 L21 4 L27 12 L33 8 L40 17 L40 24 Z',
  ];
  const hashI = (s) => { let x = 7; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; };
  const initials = (n) => { const w = String(n).replace(/^Mt\.\s*/, 'Mt ').split(/\s+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : String(n).slice(0, 2)).toUpperCase(); };
  const badge = (name, big) => {
    const b = h('span', 'pw-badge' + (big ? ' lg' : ''), initials(name), { 'aria-hidden': 'true' });
    const hx = hashI(name);
    b.style.background = BADGE_FOR[name] || 'hsl(' + (hx % 360) + ' 55% 36%)';
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 40 24');
    s.setAttribute('preserveAspectRatio', 'none');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', PEAK[name] || RIDGES[hx % RIDGES.length]);
    p.setAttribute('fill', 'rgba(255,255,255,0.88)');
    s.append(p);
    if (name === 'Heavenly') {
      const lake = document.createElementNS(NS, 'rect');
      lake.setAttribute('x', '0'); lake.setAttribute('y', '19'); lake.setAttribute('width', '40'); lake.setAttribute('height', '5');
      lake.setAttribute('fill', '#8fd3ff');
      s.append(lake);
    }
    b.append(s);
    return b;
  };

  // ---------- pieces ----------
  const tierChip = (t) => h('span', 'pw-chip t-' + (t ? t.toLowerCase() : 'none'), t || 'Not checked yet');
  const chips = (r) => {
    const c = h('div', 'pw-chips');
    c.append(tierChip(tierOf(r)));
    (r.passes && r.passes.length ? r.passes : ['Independent']).forEach((p) => c.append(h('span', 'pw-chip', p)));
    if (r.ski_only) c.append(h('span', 'pw-chip warn', 'Skiers only'));
    return c;
  };
  const spectrum = (r) => {
    const v = Math.max(0, Math.min(100, Number(r.board_ski ?? 50)));
    const label = r.ski_only ? 'Skiers only: no snowboards allowed' : v <= 34 ? 'Great for snowboarding' : v <= 65 ? 'Works for both' : 'Better for skiing';
    const w = h('div', 'pw-spec');
    const top = h('div', 'pw-spec-top');
    top.append(h('span', null, 'Snowboard'), h('span', 'pw-spec-label', label), h('span', null, 'Ski'));
    const bar = h('div', 'pw-spec-bar', null, { role: 'img', 'aria-label': label + ' (' + v + ' on a 0 snowboard to 100 ski scale)' });
    const dot = h('span', 'pw-spec-dot'); dot.style.left = v + '%';
    bar.append(dot);
    w.append(top, bar);
    return w;
  };
  const routeLine = (r) => {
    const rt = r.routes && r.routes[S.origin];
    const p = h('p', 'pw-route');
    p.append(h('b', null, 'From ' + ORIGINS[S.origin] + ': '));
    if (!rt) { p.append(r.gateway ? 'fly to ' + r.gateway + ' · ' + LATER.toLowerCase() : LATER); return p; }
    p.append([rt.from && rt.to ? rt.from + ' → ' + rt.to : rt.to, rt.time, rt.nonstop].filter(Boolean).join(' · '));
    return p;
  };
  const frac = (r, a, b) => {
    const s = h('b');
    if (r[a] == null && r[b] == null) { s.textContent = '—'; return s; }
    s.append(String(r[a] ?? '—'), h('span', 'pw-of', '/' + (r[b] ?? '—')));
    return s;
  };
  const tile = (valEl, label, sub) => { const d = h('div', 'pw-tile'); d.append(valEl, h('span', 'pw-muted', label)); if (sub) d.append(h('span', 'pw-sub', sub)); return d; };
  const val = (r, f, fmt) => h('b', null, r[f] == null || r[f] === '' ? '—' : (fmt ? fmt(r[f]) : String(r[f])));
  const sec = (title, ...tiles) => {
    const s = h('div', 'pw-sec');
    s.append(h('p', 'pw-sec-h', title));
    const g = h('div', 'pw-tiles');
    g.style.gridTemplateColumns = 'repeat(' + tiles.length + ',minmax(0,1fr))';
    g.append(...tiles);
    s.append(g);
    return s;
  };
  const report = (r) => {
    const wrap = h('div', 'pw-report');
    const days = D.forecast.filter((d) => d.resort === r.resort).sort((a, b) => (a.day < b.day ? -1 : 1)).slice(0, 8);
    const fsec = h('div', 'pw-sec');
    const fh = h('p', 'pw-sec-h', 'Forecasted snow');
    if (r.snow8_in != null) fh.append(' · ' + inch(r.snow8_in) + ' in 8 days');
    if (r.snow72_in != null) fh.append(' · ' + inch(r.snow72_in) + ' best 72 hr');
    fsec.append(fh);
    if (days.length) {
      const strip = h('div', 'pw-strip');
      days.forEach((d) => {
        const dt = day(d.day);
        const c = h('div', 'pw-day' + (d.inches != null && d.inches >= 6 ? ' big' : ''));
        c.append(h('b', null, d.inches == null ? '–' : inch(d.inches)), h('span', null, dt ? DOW[dt.getUTCDay()] : d.day), h('span', 'pw-sub', dt ? String(dt.getUTCDate()) : ''));
        strip.append(c);
      });
      fsec.append(strip);
    } else fsec.append(h('p', 'pw-muted', r.snow_note || 'No daily forecast yet'));
    wrap.append(fsec);
    wrap.append(sec('Terrain', tile(frac(r, 'lifts_open', 'lifts_total'), 'Lifts open'), tile(frac(r, 'runs_open', 'runs_total'), 'Runs open'), tile(val(r, 'open_pct', pct), 'Terrain open')));
    wrap.append(sec('Parks & pipes', tile(frac(r, 'parks_open', 'parks_total'), 'Parks open'), tile(frac(r, 'pipes_open', 'pipes_total'), 'Pipes open')));
    const depth = sec('Snow depths', tile(val(r, 'base_in', inch), 'Base', r.base_surface), tile(val(r, 'mid_in', inch), 'Middle', r.mid_surface), tile(val(r, 'summit_in', inch), 'Summit', r.summit_surface));
    if (r.pct_avg != null) depth.append(h('p', 'pw-muted pw-center', r.pct_avg + '% of average depth for this date'));
    wrap.append(depth);
    return wrap;
  };
  const detailsKv = (r) => {
    const kv = h('dl', 'pw-kv');
    [['Biggest day', r.peak_in != null ? r.peak_day + ' (' + inch(r.peak_in) + ')' : null],
     ['Status', [r.status, r.report ? 'report ' + r.report : null].filter(Boolean).join(' · ') || null],
     ['Roads', r.access_risk ? r.access_risk + (r.access_note ? ': ' + r.access_note : '') : null],
     ['Upper mountain', r.upper_terrain], ['Bluebird day', r.bluebird], ['Getting there', r.transfer],
     ['Parking', r.parking], ['Snowboarding', [r.park, r.flats].filter(Boolean).join(' ') || null], ['Pass note', r.pass_note],
    ].forEach(([l, v]) => { if (v) kv.append(h('dt', null, l), h('dd', null, v)); });
    return kv;
  };
  const breakdown = (r) => {
    const W = wsum() || 1;
    const pts = FACTORS.map((f) => Math.round(100 * S.weights[f.key] * (r[f.key] / f.max) / W));
    const bar = h('div', 'pw-bar', null, { role: 'img', 'aria-label': 'Score breakdown: ' + FACTORS.map((f, i) => f.name + ' ' + pts[i]).join(', ') });
    FACTORS.forEach((f, i) => { const s = h('span'); s.style.width = pts[i] + '%'; s.style.background = FCOL[i]; bar.append(s); });
    const p = h('p', 'pw-break');
    FACTORS.forEach((f, i) => { if (i) p.append(' · '); p.append(f.name + ' '); p.append(h('b', null, String(pts[i]))); p.append(h('span', 'pw-of', '/' + Math.round(100 * S.weights[f.key] / W))); });
    const w = h('div'); w.append(bar, p);
    return w;
  };

  // ---------- trip pricing ----------
  const tripRows = (r) => D.trip.filter((t) => t.resort === r.resort && t.origin === S.origin);
  const mult = (t) => (t.unit === 'room' ? S.rooms : S.people);
  const tripTotal = (rows) => {
    const f = rows.find((t) => /^flight/i.test(t.item)), ho = rows.find((t) => /^hotel/i.test(t.item)), l = rows.find((t) => /^lift/i.test(t.item));
    if (!f && !ho && !l) return null;
    return { total: [f, ho, l].reduce((a, t) => a + (t ? Number(t.price) * mult(t) : 0), 0), parts: [f, ho, l].filter(Boolean) };
  };
  const partyText = () => S.people + (S.people === 1 ? ' traveler' : ' travelers') + ' · ' + S.rooms + (S.rooms === 1 ? ' room' : ' rooms');
  const tripBlock = (r, full, key) => {
    const rows = tripRows(r);
    const box = h('div', 'pw-trip');
    const head = h('div', 'pw-total');
    const left = h('div');
    left.append(h('p', 'pw-sec-h', 'Trip from ' + ORIGINS[S.origin]));
    if (!rows.length) {
      const others = Object.keys(ORIGINS).filter((o) => o !== S.origin && D.trip.some((t) => t.resort === r.resort && t.origin === o));
      left.append(h('p', 'pw-muted', 'Not priced from ' + ORIGINS[S.origin] + ' yet.' + (others.length ? ' Priced from ' + others.map((o) => ORIGINS[o]).join(', ') + '.' : ' Trips get priced when a resort hits Firing (75+).')));
      head.append(left); box.append(head); return box;
    }
    const tt = tripTotal(rows);
    left.append(h('p', 'pw-muted', partyText() + ' · before tax'));
    head.append(left, h('span', 'pw-big sm', money(tt.total)));
    box.append(head);
    let holder = box;
    if (!full) { const [d, s] = det('trip-' + key, 'pw-more'); s.textContent = 'Flights, hotels and lift tickets'; holder = d; box.append(d); }
    const list = (title, re) => {
      const items = rows.filter((t) => re.test(t.item));
      if (!items.length) return;
      const g = h('div', 'pw-group'); g.append(h('p', 'pw-sec-h', title));
      const ul = h('ul', 'pw-rows');
      items.forEach((t, i) => {
        const li = h('li');
        const m = mult(t);
        li.append(h('span', 'nm', (/^hotel/i.test(t.item) ? (i + 1) + '. ' : '') + t.choice), h('span', 'pr', money(t.price * m)));
        li.append(h('span', 'dt', [m > 1 ? money(t.price) + (t.unit === 'room' ? ' per room' : ' per person') + ' × ' + m : null, t.detail].filter(Boolean).join(' · ')));
        ul.append(li);
      });
      g.append(ul); holder.append(g);
    };
    list('Flights', /^flight/i); list('Top 5 hotels', /^hotel/i); list('Lift ticket', /^lift/i);
    return box;
  };

  // ---------- cards ----------
  const nameRow = (r, big) => {
    const n = h('div', 'pw-namerow');
    const t = h('div');
    t.append(h('h3', big ? 'pw-name' : 'pw-name sm', r.resort), h('span', 'pw-muted', r.region));
    n.append(badge(r.resort, big), t);
    return n;
  };
  const scoreBox = (r, big) => {
    const s = scoreOf(r);
    const b = h('div', 'pw-scorebox');
    b.append(h('span', big ? 'pw-big' : 'pw-score', s == null ? '—' : String(s)));
    if (big) b.append(h('span', 'pw-muted', ' /100'));
    return b;
  };
  // A <details> that remembers being open across re-renders, and builds its body only when first opened.
  const det = (key, cls, build) => {
    const d = h('details', cls, null, { 'data-k': key });
    const s = h('summary');
    d.append(s);
    if (build) { let done = false; d.addEventListener('toggle', () => { if (d.open && !done) { done = true; d.append(build()); } }); }
    return [d, s];
  };
  const heldNote = (r) => (r.cap && r.cap_reason && TIERS.indexOf(tierOf({ ...r, cap: null })) > TIERS.indexOf(r.cap)) ? h('p', 'pw-heads', 'Held at ' + r.cap + ': ' + r.cap_reason) : null;
  const headsUp = (r) => { if (!r.access_note) return null; const p = h('p', 'pw-heads'); p.append(h('b', null, 'Heads up: '), r.access_note); return p; };
  const mountainMore = (r) => {
    const w = h('div', 'pw-report');
    w.append(spectrum(r), routeLine(r));
    if (r.report) w.append(h('p', 'pw-route', 'Snow report: ' + r.report));
    w.append(detailsKv(r), breakdown(r));
    return w;
  };

  // ---------- favorites ----------
  const favs = new Set(store.get('favs', []));
  const star = (r) => {
    const on = favs.has(r.resort);
    const b = h('button', 'pw-star' + (on ? ' on' : ''), on ? '★' : '☆', { type: 'button', 'aria-pressed': String(on), 'aria-label': (on ? 'Unpin ' : 'Pin ') + r.resort });
    b.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      if (favs.has(r.resort)) favs.delete(r.resort); else favs.add(r.resort);
      store.set('favs', [...favs]);
      render();
    };
    return b;
  };

  // ---------- cards ----------
  // Best bet: the headline numbers and trip total up front, everything else one tap away.
  const bigCard = (r) => {
    const k = slug(r.resort);
    const c = h('article', 'pw-card pw-bigcard', null, { id: 'best-' + k });
    const top = h('div', 'pw-top');
    const left = h('div'); left.append(nameRow(r, true), chips(r));
    const right = h('div', 'pw-topr'); right.append(star(r), scoreBox(r, true));
    top.append(left, right);
    c.append(top);
    [heldNote(r), headsUp(r)].forEach((n) => n && c.append(n));
    if (r.note) c.append(h('p', 'pw-line', r.note));
    const g = h('div', 'pw-tiles'); g.style.gridTemplateColumns = 'repeat(3,minmax(0,1fr))';
    g.append(tile(val(r, 'snow72_in', inch), 'Best 72 hr', r.peak_day), tile(val(r, 'base_in', inch), 'Base'), tile(val(r, 'open_pct', pct), 'Open'));
    c.append(g, tripBlock(r, false, 'big-' + k));
    const [cd, cs] = det('big-cond-' + k, 'pw-more', () => report(r)); cs.textContent = 'Snow forecast, terrain & depths';
    const [md, ms] = det('big-more-' + k, 'pw-more', () => mountainMore(r)); ms.textContent = 'Mountain details';
    c.append(cd, md);
    return c;
  };
  const statLine = (r) => [r.region, r.snow72_in != null ? inch(r.snow72_in) + ' new' : null, r.base_in != null ? inch(r.base_in) + ' base' : null, r.open_pct != null ? pct(r.open_pct) + ' open' : null].filter(Boolean).join(' · ');
  // One line per resort; tap to open the full report.
  const row = (r, rank, where) => {
    const k = slug(r.resort);
    const body = () => {
      const b = h('div', 'pw-rowbody');
      b.append(chips(r));
      if (!scored(r)) { b.append(h('p', 'pw-muted', 'Conditions come in with the evening run (about 8 PM Pacific).'), mountainMore(r)); return b; }
      [heldNote(r), isBig(r) ? headsUp(r) : null].forEach((n) => n && b.append(n));
      if (r.note) b.append(h('p', 'pw-line', r.note));
      b.append(report(r));
      if (tripRows(r).length) b.append(tripBlock(r, false, where + '-' + k));
      const [md, ms] = det(where + '-more-' + k, 'pw-more', () => mountainMore(r)); ms.textContent = 'Mountain details';
      b.append(md);
      return b;
    };
    const [d, s] = det(where + '-' + k, 'pw-row' + (isBig(r) ? ' big' : ''), body);
    d.id = where + '-' + k;
    if (rank) s.append(h('span', 'pw-rank', String(rank)));
    s.append(badge(r.resort, false));
    const mid = h('div', 'pw-rmid');
    mid.append(h('span', 'pw-rname', r.resort), h('span', 'pw-rstat', statLine(r)));
    const sc = scoreOf(r), t = tierOf(r);
    const right = h('div', 'pw-rright');
    right.append(h('span', 'pw-score', sc == null ? '—' : String(sc)), h('span', 'pw-rtier t-' + (t ? t.toLowerCase() : 'none'), t || '—'));
    s.append(mid, right, star(r));
    return d;
  };

  // ---------- controls ----------
  const stepper = (label, key, min, max, onChange) => {
    const w = h('div', 'pw-step');
    w.append(h('span', 'pw-step-l', label));
    const minus = h('button', 'pw-btn', '−', { type: 'button', 'aria-label': 'Fewer ' + label.toLowerCase() });
    const v = h('b', 'pw-step-v', String(S[key]));
    const plus = h('button', 'pw-btn', '+', { type: 'button', 'aria-label': 'More ' + label.toLowerCase() });
    const set = (n) => { S[key] = Math.max(min, Math.min(max, n)); v.textContent = String(S[key]); onChange && onChange(); save(); render(); };
    minus.onclick = () => set(S[key] - 1);
    plus.onclick = () => set(S[key] + 1);
    const g = h('div', 'pw-step-g'); g.append(minus, v, plus);
    w.append(g);
    return w;
  };
  const buildControls = () => {
    const box = $('#controls');
    box.replaceChildren();
    // From
    const from = h('label', 'pw-field');
    from.append(h('span', 'pw-step-l', 'Leaving from'));
    const sel = h('select', 'pw-select', null, { 'aria-label': 'Leaving from' });
    Object.entries(ORIGINS).forEach(([k, n]) => { const o = h('option', null, n, { value: k }); if (k === S.origin) o.selected = true; sel.append(o); });
    sel.onchange = () => { S.origin = sel.value; save(); render(); };
    from.append(sel);
    box.append(from);
    box.append(stepper('Travelers', 'people', 1, 12, () => { if (S.rooms > S.people) S.rooms = S.people; if (S.rooms < Math.ceil(S.people / 4)) S.rooms = Math.ceil(S.people / 4); buildControls(); }));
    box.append(stepper('Hotel rooms', 'rooms', 1, 12));
    // Pass
    const pf = h('div', 'pw-field');
    pf.append(h('span', 'pw-step-l', 'Pass'));
    const seg = h('div', 'pw-seg', null, { role: 'group', 'aria-label': 'Pass filter' });
    PASSES.forEach((p) => {
      const b = h('button', 'pw-segb' + (S.pass === p ? ' on' : ''), p === 'Mountain Collective' ? 'Mtn Collective' : p, { type: 'button', 'aria-pressed': String(S.pass === p) });
      b.onclick = () => { S.pass = p; save(); buildControls(); render(); };
      seg.append(b);
    });
    pf.append(seg);
    box.append(pf);
    // Ski-only
    const tg = h('label', 'pw-toggle');
    const cb = h('input', null, null, { type: 'checkbox' });
    cb.checked = S.skiOnly;
    cb.onchange = () => { S.skiOnly = cb.checked; save(); render(); };
    tg.append(cb, h('span', 'pw-switch'), h('span', null, 'Include skiers-only resorts (Alta, Deer Valley, Mad River Glen)'));
    box.append(tg);
  };
  const buildWeights = () => {
    const box = $('#weights');
    box.replaceChildren();
    FACTORS.forEach((f, i) => {
      const row = h('div', 'pw-step');
      const l = h('span', 'pw-step-l');
      const dot = h('i', 'pw-dot'); dot.style.background = FCOL[i];
      l.append(dot, f.name);
      const minus = h('button', 'pw-btn', '−', { type: 'button', 'aria-label': 'Less weight on ' + f.name });
      const v = h('b', 'pw-step-v', String(S.weights[f.key]));
      const plus = h('button', 'pw-btn', '+', { type: 'button', 'aria-label': 'More weight on ' + f.name });
      const set = (n) => { S.weights[f.key] = Math.max(0, Math.min(60, n)); save(); buildWeights(); render(); };
      minus.onclick = () => set(S.weights[f.key] - 5);
      plus.onclick = () => set(S.weights[f.key] + 5);
      const g = h('div', 'pw-step-g'); g.append(minus, v, plus);
      row.append(l, g);
      box.append(row);
    });
    const changed = FACTORS.some((f) => S.weights[f.key] !== f.max);
    const foot = h('div', 'pw-wfoot');
    foot.append(h('span', 'pw-muted', 'Total ' + wsum() + ' points, scaled to 100. ' + (changed ? 'Custom weights, saved on this phone.' : 'Default weights.')));
    const reset = h('button', 'pw-refresh', 'Reset', { type: 'button' });
    reset.disabled = !changed;
    reset.onclick = () => { S.weights = defaults(); save(); buildWeights(); render(); };
    foot.append(reset);
    box.append(foot);
  };

  // ---------- render ----------
  const render = () => {
    const sum = D.summary || {};
    $('#lede').textContent = sum.headline || (D.error ? 'Couldn\'t load today\'s snow data. Check your connection and tap Refresh.' : 'Loading today\'s snow…');
    $('#lede').classList.toggle('dash-skeleton', !D.resorts && !D.error);
    const up = day(sum.updated);
    $('#updated').textContent = up ? MON[up.getUTCMonth()] + ' ' + up.getUTCDate() : '—';
    const epic = sum.epic_alert;
    const eb = $('#epic');
    eb.hidden = !epic;
    if (epic) eb.textContent = '❄ Epic dump: ' + epic;
    if (!D.resorts) return;

    const open = new Set([...document.querySelectorAll('details[data-k][open]')].map((d) => d.dataset.k));
    const list = ranked();
    const big = list.filter(isBig);
    $('#best-none').hidden = big.length > 0;
    $('#bigcards').replaceChildren(...big.map(bigCard));
    // Favorites ignore the pass and skiers-only filters: you picked them.
    const fav = (D.resorts || []).filter((r) => favs.has(r.resort)).sort((a, b) => (scoreOf(b) ?? -1) - (scoreOf(a) ?? -1));
    $('#favlist').replaceChildren(...fav.map((r) => row(r, 0, 'fav')));
    $('#fav-none').hidden = fav.length > 0;
    $('#trip-sum').textContent = [ORIGINS[S.origin], partyText(), S.pass === 'All' ? 'all passes' : S.pass].join(' · ');
    const filt = [S.pass !== 'All' ? S.pass + ' only' : null, S.skiOnly ? 'incl. skiers-only' : 'snowboard-friendly'].filter(Boolean).join(' · ');
    $('#filters-line').textContent = list.length + ' resorts · ' + filt + ' · tap a resort for its report';
    const shown = S.showAll ? list : list.slice(0, TOP_N);
    $('#cards').replaceChildren(...shown.map((r, i) => row(r, i + 1, 'r')));
    const more = $('#show-all');
    more.hidden = list.length <= TOP_N;
    more.textContent = S.showAll ? 'Show top ' + TOP_N + ' only' : 'Show all ' + list.length + ' resorts';
    heat(list);
    document.querySelectorAll('details[data-k]').forEach((d) => { if (open.has(d.dataset.k)) d.open = true; });
  };
  const TOP_N = 12;
  $('#show-all').onclick = () => { S.showAll = !S.showAll; render(); };
  const heat = (list) => {
    const el = $('#heat');
    const names = list.map((r) => r.resort).filter((n) => D.forecast.some((d) => d.resort === n));
    const days = Array.from(new Set(D.forecast.map((d) => d.day))).sort().slice(0, 8);
    if (!names.length) { el.replaceChildren(h('div', 'pw-muted rn', 'No daily forecasts for these resorts yet.')); return; }
    const by = new Map(D.forecast.map((d) => [d.resort + '|' + d.day, d.inches]));
    const cells = [h('div', 'rn dh', '')];
    days.forEach((d) => { const dt = day(d); cells.push(h('div', 'dh', dt ? DOW[dt.getUTCDay()].slice(0, 2) + '\n' + dt.getUTCDate() : d)); });
    names.forEach((n) => {
      cells.push(h('div', 'rn', n));
      days.forEach((d) => {
        const v = by.get(n + '|' + d);
        if (v == null) { cells.push(h('div', 'z', '–')); return; }
        const c = h('div', v >= 10 ? 'hi' : v === 0 ? 'z' : null, v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));
        if (v > 0) c.style.background = 'color-mix(in srgb, #4ea8ff ' + Math.round(12 + Math.min(1, v / 20) * 78) + '%, transparent)';
        cells.push(c);
      });
    });
    el.replaceChildren(...cells);
  };

  // ---------- data ----------
  let last = 0;
  const get = (f) => fetch('data/' + f + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const load = () => {
    last = Date.now();
    return Promise.all([get('resorts.json'), get('forecast.json'), get('trip.json').catch(() => []), get('summary.json').catch(() => [{}])])
      .then(([r, f, t, s]) => { D.resorts = r; D.forecast = f || []; D.trip = t || []; D.summary = (s && s[0]) || {}; D.error = false; })
      .catch(() => { D.error = !D.resorts; })
      .then(render);
  };
  window.pcReload = load;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - last > 10 * 60 * 1000) load(); });
  $('#alert-link').href = ALERT_URL;
  buildControls();
  buildWeights();
  render();
  load();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
