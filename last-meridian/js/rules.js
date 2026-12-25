/* Last Meridian rules engine. No DOM: runs in the page and in node (tools/simulate.mjs). */
(function (root) {
const FACTIONS = [
  {id: 'halcyon', name: 'Halcyon Compact', color: '#3d8bff', perk: 'Logistics network', text: '+3 reinforcements a turn (+1 in Klang Valley).'},
  {id: 'ember', name: 'Ember Legion', color: '#f0433a', perk: 'Shock doctrine', text: 'Attacks hit 10% harder.'},
  {id: 'sylvan', name: 'Sylvan Guard', color: '#4cc26a', perk: 'Deep defences', text: 'Defenders are 15% tougher.'},
  {id: 'auric', name: 'Auric Dominion', color: '#f5b52e', perk: 'War economy', text: 'Each full theatre pays +2 extra.'},
  {id: 'umbra', name: 'Umbra Directorate', color: '#a56bff', perk: 'Black budget', text: 'Operations cost 1 less intel.'},
  {id: 'tide', name: 'Tidewatch', color: '#25cfc4', perk: 'Naval mastery', text: 'Sea attacks hit 25% harder.'},
];
const OPS = {
  strike: {name: 'Airstrike', cost: 3, text: 'Destroys 40% of an enemy garrison before any attack lands.'},
  fortify: {name: 'Fortify', cost: 2, text: 'Your territory defends 50% better this turn.'},
  airlift: {name: 'Airlift', cost: 2, text: 'Flies armies between any two of your territories.'},
};
const DIFF = {
  recruit: {name: 'Recruit', income: .75, noise: .5, text: 'Enemies get 25% fewer reinforcements.'},
  veteran: {name: 'Veteran', income: 1, noise: .18, text: 'An even fight.'},
  elite: {name: 'Elite', income: 1.25, noise: .05, text: 'Enemies get 25% more reinforcements.'},
};
const NEW_STATS = () => ({won: 0, lost: 0, taken: 0, killed: 0});
const ATTACK = .62, DEFEND = .66, HQ_INCOME = 3, MAX_INTEL = 9;

function create(MAP) {
  const T = MAP.t, N = T.length, idx = Object.fromEntries(T.map((t, i) => [t.id, i]));
  const nb = T.map(() => []), sea = new Set(MAP.sea.map(([a, b]) => a * 1000 + b));
  for (const [a, b] of MAP.adj) { nb[a].push(b); nb[b].push(a); }
  const zones = MAP.zones.map(z => ({...z, t: T.map((t, i) => t.zone === z.id ? i : -1).filter(i => i >= 0)}));
  const zoneOf = T.map(t => zones.findIndex(z => z.id === t.zone));
  const isSea = (a, b) => sea.has(Math.min(a, b) * 1000 + Math.max(a, b));
  const terrain = T.map(t => t.elev >= 1300 ? {name: 'Mountains', def: 1.25} : t.elev >= 700 ? {name: 'Highlands', def: 1.1} : {name: 'Lowlands', def: 1});

  function rng(s) { s.seed = (s.seed + 0x6D2B79F5) | 0; let t = Math.imul(s.seed ^ s.seed >>> 15, 1 | s.seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function hops(from) { const d = Array(N).fill(99), q = [].concat(from); q.forEach(i => d[i] = 0); for (let k = 0; k < q.length; k++) for (const j of nb[q[k]]) if (d[j] === 99) { d[j] = d[q[k]] + 1; q.push(j); } return d; }

  function newGame({faction = 0, rivals = 4, seats = null, diff = 'veteran', goal = 60, fog = false, seed = Date.now() | 0} = {}) {
    const s = {v: 1, seed, turn: 1, diff, goal, fog, winner: null, owner: Array(N).fill(-1), army: Array(N).fill(0), players: [], history: []};
    const taken = seats || [faction], pool = FACTIONS.map((_, i) => i).filter(i => !taken.includes(i)); // seats: factions of the human players, for online games
    for (let i = pool.length - 1; i > 0; i--) { const j = rng(s) * (i + 1) | 0; [pool[i], pool[j]] = [pool[j], pool[i]]; }
    [...taken, ...pool.slice(0, rivals)].forEach((f, i) => s.players.push({f, human: i < taken.length, alive: true, intel: 2, hq: -1, stats: NEW_STATS()}));
    for (let i = 0; i < N; i++) s.army[i] = 2 + (rng(s) < .35 ? 1 : 0) + (terrain[i].def > 1.2 ? 1 : 0);
    return s;
  }
  /* Starts: everyone picks PICKS territories, the first being their headquarters. players[p].picks exists only until the war begins. */
  const PICKS = 3, settled = (s, p) => { const q = s.players[p]; return q.hq >= 0 && !(q.picks && q.picks.length < PICKS); };
  const garrison = (s, p) => { const q = s.players[p]; q.picks.forEach((x, i) => s.army[x.t] = i ? 3 : 6); q.hq = q.picks.length ? q.picks[0].t : -1; };
  function settle(s, p, t) { (s.players[p].picks ||= []).push({t, n: s.army[t]}); s.owner[t] = p; garrison(s, p); }
  function unsettle(s, p, t) { const q = s.players[p], x = q.picks?.find(x => x.t === t); if (!x || settled(s, p)) return false; q.picks = q.picks.filter(y => y !== x); s.owner[t] = -1; s.army[t] = x.n; garrison(s, p); return true; }
  // Nobody may start with a whole theatre: its bonus would decide the opening.
  const canSettle = (s, p, t) => Number.isInteger(t) && t >= 0 && t < N && !settled(s, p) && s.owner[t] < 0 && !zones[zoneOf[t]].t.every(i => i === t || s.owner[i] === p);
  function placeHQs(s, humanHQ) { settle(s, 0, humanHQ); fillHQs(s); }
  function fillHQs(s) {
    for (let p = 0; p < s.players.length; p++) while (!settled(s, p)) {
      const hq = s.players[p].hq, d = hops(s.owner.map((o, i) => o >= 0 && o !== p ? i : -1).filter(i => i >= 0)), near = hq < 0 ? null : hops(s.owner.map((o, i) => o === p ? i : -1).filter(i => i >= 0)), open = T.map((_, i) => i).filter(i => canSettle(s, p, i));
      const roomy = open.filter(i => nb[i].filter(j => s.owner[j] < 0).length >= 2);
      settle(s, p, (roomy.length ? roomy : open).map(i => [Math.min(d[i], 4) * 2 - zones[zoneOf[i]].t.length * .35 + rng(s) * 2.5 + (near ? (zoneOf[i] === zoneOf[hq] ? 2 : 0) + (near[i] === 1 ? 2 : 0) : 0), i]).sort((a, b) => b[0] - a[0])[0][1]);
    }
    s.players.forEach(q => delete q.picks); s.history.push(counts(s)); s.log = [frame(s)];
  }
  /* Replays: s.log[k] is the board at the start of turn k + 1. o is one character per territory, a the garrisons, e what stood out on the way there. */
  const frame = (s, e = []) => ({o: s.owner.map(o => o < 0 ? '.' : o).join(''), a: s.army.slice(), e});
  const record = s => ({v: 1, map: MAP.id, goal: s.goal, winner: s.winner, players: s.players.map(q => ({f: q.f, name: q.name || null, hq: q.hq})), log: s.log});
  // Links can be edited by anyone, so nothing in one is trusted: returns a clean copy, or null.
  function checkReplay(r) {
    const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi; if (!r || r.v !== 1 || r.map !== MAP.id || ![45, 60, 100].includes(r.goal) || !Array.isArray(r.players) || !Array.isArray(r.log)) return null;
    const P = r.players.length; if (P < 2 || P > FACTIONS.length || !int(r.winner, 0, P - 1) || !int(r.log.length, 1, 1000)) return null;
    const players = r.players.map(q => q && int(q.f, 0, FACTIONS.length - 1) && int(q.hq, 0, N - 1) ? {f: q.f, hq: q.hq, name: typeof q.name === 'string' ? [...q.name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')].slice(0, 16).join('') || null : null} : null); if (players.includes(null) || new Set(players.map(q => q.f)).size !== P) return null;
    const log = r.log.map(x => { if (!x || typeof x.o !== 'string' || x.o.length !== N || [...x.o].some(c => c !== '.' && !(c >= '0' && c < String(P))) || !Array.isArray(x.a) || x.a.length !== N || !x.a.every(n => int(n, 0, 1e6)) || !Array.isArray(x.e) || x.e.length > 99) return null;
      const e = x.e.map(k => !Array.isArray(k) ? null : k[0] === 'z' && int(k[1], 0, P - 1) && int(k[2], 0, zones.length - 1) ? k.slice(0, 3) : k[0] === 'h' && int(k[1], 0, P - 1) && int(k[2], 0, P - 1) && int(k[3], 0, N - 1) ? k.slice(0, 4) : k[0] === 'x' && int(k[1], 0, P - 1) && int(k[2], 0, P - 1) ? k.slice(0, 3) : null); return e.includes(null) ? null : {o: x.o, a: x.a.slice(), e}; });
    return log.includes(null) ? null : {v: 1, map: MAP.id, goal: r.goal, winner: r.winner, players, log};
  }
  const fac = (s, p) => p < 0 ? null : FACTIONS[s.players[p].f].id;
  const counts = s => s.players.map((_, p) => s.owner.reduce((n, o) => n + (o === p), 0));
  const holds = (s, p, z) => zones[z].t.every(i => s.owner[i] === p);
  function income(s, p) {
    const land = Math.floor(counts(s)[p] / 3), z = zones.reduce((n, q, i) => n + (holds(s, p, i) ? q.bonus + (fac(s, p) === 'auric' ? 2 : 0) : 0), 0);
    const hq = s.players.reduce((n, q) => n + (q.hq >= 0 && s.owner[q.hq] === p ? HQ_INCOME : 0), 0), perk = fac(s, p) === 'halcyon' ? N < 40 ? 1 : 3 : 0;
    const raw = 5 + land + z + hq + perk, mul = s.players[p].human ? 1 : DIFF[s.diff].income;
    return {total: counts(s)[p] ? Math.max(3, Math.round(raw * mul)) : 0, base: 5, land, zones: z, hq, perk};
  }
  const opCost = (s, p, k) => OPS[k].cost - (fac(s, p) === 'umbra' ? 1 : 0);
  function defence(s, t, fort) {
    const o = s.owner[t]; let m = terrain[t].def;
    if (s.players.some(q => q.hq === t)) m += .2;
    if (fac(s, o) === 'sylvan') m += .15;
    if (fort) m += .5;
    return m;
  }
  /* Deterministic: what the forecast shows is what happens, if the garrison doesn't change first. */
  function clash(s, p, from, to, n, garrison, fort) {
    let a = ATTACK; if (fac(s, p) === 'ember') a *= 1.1; if (fac(s, p) === 'tide' && isSea(from, to)) a *= 1.25;
    const kill = Math.min(garrison, Math.round(n * a / defence(s, to, fort))), win = kill >= garrison;
    const loss = Math.min(win ? n - 1 : n, Math.round(garrison * DEFEND));
    return {kill, loss, win, left: win ? n - loss : garrison - kill};
  }
  const needed = (s, p, from, to, garrison, fort) => { for (let n = 1; n < 999; n++) if (clash(s, p, from, to, n, garrison, fort).win) return n; return 999; };

  /* Alliances: s.pacts = [{a, b, ends}]. Allies can't attack each other and share sight. `ends` is the last protected turn once notice is given. */
  const pactOf = (s, p) => (s.pacts || []).find(x => x.a === p || x.b === p) || null, allyOf = (s, p) => { const x = pactOf(s, p); return x ? x.a === p ? x.b : x.a : -1; }, allied = (s, p, q) => p >= 0 && q >= 0 && allyOf(s, p) === q;

  function resolve(s, orders) {
    const ev = [], P = s.players.length, ready = s.army.slice(), fort = new Set(), took = Array(P).fill(0), before = s.players.map((_, p) => zones.map((_, z) => holds(s, p, z)));
    const snap = (...ts) => ts.map(t => [t, s.owner[t], s.army[t]]);
    const push = (e, ...ts) => ev.push({...e, after: snap(...ts)});
    const hqMul = new Map();
    for (let p = 0; p < P; p++) { let left = income(s, p).total; for (const [k, v] of Object.entries(orders[p]?.deploy || {})) { const t = +k, n = Math.min(left, v | 0); if (n <= 0 || s.owner[t] !== p) continue; left -= n; s.army[t] += n; ready[t] = s.army[t]; push({type: 'deploy', p, t, n}, t); } }
    for (const kind of ['fortify', 'airlift', 'strike']) for (let p = 0; p < P; p++) for (const o of orders[p]?.ops || []) {
      if (o.kind !== kind || s.players[p].intel < opCost(s, p, kind)) continue;
      if (kind === 'fortify' && s.owner[o.to] === p) { fort.add(o.to); push({type: 'fortify', p, t: o.to}, o.to); }
      else if (kind === 'airlift' && s.owner[o.to] === p && s.owner[o.from] === p) { const n = Math.min(o.n, s.army[o.from] - 1); if (n < 1) continue; s.army[o.from] -= n; s.army[o.to] += n; ready[o.from] = Math.min(ready[o.from], s.army[o.from]); push({type: 'airlift', p, from: o.from, to: o.to, n}, o.from, o.to); }
      else if (kind === 'strike' && s.owner[o.to] !== p && !allied(s, p, s.owner[o.to])) { const n = Math.min(s.army[o.to], Math.max(2, Math.round(s.army[o.to] * .4))); s.army[o.to] -= n; ready[o.to] = Math.min(ready[o.to], s.army[o.to]); push({type: 'strike', p, t: o.to, n, victim: s.owner[o.to]}, o.to); }
      else continue;
      s.players[p].intel -= opCost(s, p, kind);
    }
    const queue = [], rounds = Math.max(0, ...orders.map(o => o?.moves?.length || 0));
    for (let r = 0; r < rounds; r++) for (let k = 0; k < P; k++) { const p = (k + r + s.turn) % P, m = orders[p]?.moves?.[r]; if (m) queue.push([p, m]); }
    for (const [p, m] of queue) {
      if (s.owner[m.from] !== p || !nb[m.from].includes(m.to)) continue;
      const n = Math.min(m.n, ready[m.from], s.army[m.from] - 1); if (n < 1) continue;
      if (allied(s, p, s.owner[m.to])) { push({type: 'stand', p, d: s.owner[m.to], from: m.from, to: m.to, n}, m.from, m.to); continue; } // an ally got there first
      ready[m.from] -= n; s.army[m.from] -= n;
      if (s.owner[m.to] === p) { s.army[m.to] += n; push({type: 'move', p, from: m.from, to: m.to, n}, m.from, m.to); continue; }
      const d = s.owner[m.to], g = s.army[m.to], c = clash(s, p, m.from, m.to, n, g, fort.has(m.to));
      if (c.win) { s.owner[m.to] = p; s.army[m.to] = c.left; ready[m.to] = 0; fort.delete(m.to); took[p]++; }
      else { s.army[m.to] = c.left; s.army[m.from] += n - c.loss; ready[m.to] = Math.min(ready[m.to], c.left); }
      { const k = s.players[p].stats; k.killed += c.kill; k.lost += c.loss; if (c.win) { k.taken++; k.won++; } }
      if (d >= 0) { s.players[d].stats.killed += c.loss; s.players[d].stats.lost += c.kill; }
      const hq = c.win && s.players.findIndex(q => q.hq === m.to);
      push({type: 'battle', p, d, from: m.from, to: m.to, n, garrison: g, ...c, hqFell: c.win && hq >= 0 && hq !== p ? hq : -1}, m.from, m.to);
      if (d >= 0 && c.win && !s.owner.includes(d)) { s.players[d].alive = false; push({type: 'out', p: d, by: p}); }
    }
    for (let p = 0; p < P; p++) { if (!s.players[p].alive) continue; zones.forEach((_, z) => { if (holds(s, p, z) && !before[p][z]) push({type: 'zone', p, z}); }); s.players[p].intel = Math.min(MAX_INTEL, s.players[p].intel + 1 + (took[p] ? 1 : 0)); }
    const c = counts(s), alive = s.players.map((q, p) => p).filter(p => s.players[p].alive), top = alive.reduce((a, b) => c[b] > c[a] ? b : a, alive[0]);
    if (alive.length === 1 || c[top] >= goalCount(s)) s.winner = top;
    else if (s.players.some(q => q.human) && !s.players.some(q => q.human && q.alive)) s.winner = top;
    s.turn++; s.history.push(c); s.log?.push(frame(s, ev.flatMap(e => e.type === 'zone' ? [['z', e.p, e.z]] : e.type === 'out' ? [['x', e.p, e.by]] : e.hqFell >= 0 ? [['h', e.p, e.hqFell, e.to]] : []))); if (s.pacts) s.pacts = s.pacts.filter(x => s.players[x.a].alive && s.players[x.b].alive && alive.length > 2 && !(x.ends && s.turn > x.ends));
    if (s.winner != null) push({type: 'win', p: s.winner});
    return ev;
  }
  const goalCount = s => Math.ceil(N * s.goal / 100);

  function think(s, p) {
    const D = DIFF[s.diff], me = i => s.owner[i] === p, ally = allyOf(s, p), foe = i => s.owner[i] !== p && (ally < 0 || s.owner[i] !== ally), jitter = () => 1 + (rng(s) - .5) * 2 * D.noise;
    const own = s.owner.map((o, i) => o === p ? i : -1).filter(i => i >= 0), out = {deploy: {}, moves: [], ops: []};
    if (!own.length) return out;
    let cash = income(s, p).total, intel = s.players[p].intel;
    const army = s.army.slice(), spent = Array(N).fill(0), c = counts(s), leader = c.indexOf(Math.max(...c));
    const threat = own.reduce((m, i) => (m[i] = Math.max(0, ...nb[i].filter(j => s.owner[j] >= 0 && foe(j)).map(j => s.army[j] - 1)), m), {});
    const worth = t => {
      const z = zones[zoneOf[t]], mine = z.t.filter(me).length, frac = (mine + 1) / z.t.length; let v = 2 + z.bonus / z.t.length * 2 + frac * frac * z.bonus * 1.6;
      const o = s.owner[t]; if (o >= 0) { v += 1.2; if (holds(s, o, zoneOf[t])) v += z.bonus * 1.3; if (o === leader && c[o] > N * .3) v += 3; if (s.players.some(q => q.hq === t)) v += 6; }
      return v + nb[t].filter(me).length * .35;
    };
    const put = (t, n) => { n = Math.min(n, cash); if (n > 0) { out.deploy[t] = (out.deploy[t] || 0) + n; army[t] += n; cash -= n; } return n; };
    // hold what matters first: the HQ and finished theatres
    const hq = s.players[p].hq;
    for (const i of own) if ((i === hq || holds(s, p, zoneOf[i])) && threat[i] * ATTACK > army[i] * terrain[i].def) put(i, Math.min(Math.ceil(cash * .4), Math.ceil(threat[i] * ATTACK - army[i]) + 1));
    if (hq >= 0 && me(hq) && intel >= opCost(s, p, 'fortify') && threat[hq] * ATTACK > army[hq]) { out.ops.push({kind: 'fortify', to: hq}); intel -= opCost(s, p, 'fortify'); }
    const goals = []; for (const a of own) for (const t of nb[a]) if (foe(t)) goals.push([a, t, worth(t) * jitter()]);
    const taken = new Set();
    for (let guard = 0; guard < 60; guard++) {
      let best = null;
      for (const [a, t, v] of goals) {
        if (taken.has(t)) continue;
        const guess = s.army[t] + (s.owner[t] >= 0 ? 1 + Math.floor(s.army[t] * .15) : 0), need = needed(s, p, a, t, guess), free = army[a] - 1 - spent[a], short = Math.max(0, need - free);
        if (short > cash) continue;
        const sc = v / (need * .55 + short * .45 + 2); if (!best || sc > best.sc) best = {a, t, need, short, sc};
      }
      if (!best) break;
      put(best.a, best.short); spent[best.a] += best.need; taken.add(best.t); out.moves.push({from: best.a, to: best.t, n: best.need});
    }
    const front = own.filter(i => nb[i].some(foe));
    if (cash > 0 && front.length) { const f = front.map(i => [Math.max(...nb[i].filter(foe).map(worth)) + threat[i] * .5, i]).sort((x, y) => y[0] - x[0]); put(f[0][1], Math.ceil(cash * .7)); put((f[1] || f[0])[1], cash); }
    if (cash > 0) put(own[0], cash);
    // softening strike on the stiffest stack next to us
    if (intel >= opCost(s, p, 'strike')) { const t = goals.map(g => g[1]).filter(t => s.owner[t] >= 0 && s.army[t] >= 6).sort((a, b) => s.army[b] - s.army[a])[0]; if (t != null) out.ops.push({kind: 'strike', to: t}); }
    // spare front-line armies pile onto the attack; the interior marches to the front
    for (const m of out.moves) { const free = army[m.from] - 1 - spent[m.from], keep = threat[m.from] > 3 ? Math.ceil(free * .5) : 0, x = Math.max(0, free - keep); if (x && nb[m.from].filter(foe).length <= 1) { m.n += x; spent[m.from] += x; } }
    const d = hops(front.length ? front : own);
    for (const i of own) if (!front.includes(i)) { const free = army[i] - 1 - spent[i], j = nb[i].filter(j => me(j) && d[j] < d[i])[0]; if (free > 0 && j != null) out.moves.push({from: i, to: j, n: free}); }
    return out;
  }
  /* Reinforcements nobody placed go to the most threatened territory. */
  function autoDeploy(s, p, o) {
    const left = income(s, p).total - Object.values(o.deploy).reduce((a, b) => a + b, 0), own = s.owner.map((q, i) => q === p ? i : -1).filter(i => i >= 0); if (left <= 0 || !own.length) return o;
    const t = own.map(i => [nb[i].filter(j => s.owner[j] >= 0 && s.owner[j] !== p && !allied(s, p, s.owner[j])).reduce((n, j) => n + s.army[j], 0), i]).sort((a, b) => b[0] - a[0])[0][1]; o.deploy[t] = (o.deploy[t] || 0) + left; return o;
  }
  /* Rebuilds orders from untrusted input, keeping only what this player could really have ordered. */
  function sanitize(s, p, raw) {
    const out = {deploy: {}, moves: [], ops: []}, ok = t => Number.isInteger(t) && t >= 0 && t < N, mine = t => ok(t) && s.owner[t] === p, num = n => Number.isInteger(n) && n > 0 && n < 1e6; if (!raw || typeof raw !== 'object') return out;
    let left = income(s, p).total, intel = s.players[p].intel;
    if (raw.deploy && typeof raw.deploy === 'object') for (let t = 0; t < N; t++) if (Object.hasOwn(raw.deploy, t) && mine(t) && num(raw.deploy[t])) { const n = Math.min(left, raw.deploy[t]); if (n) { out.deploy[t] = n; left -= n; } }
    const free = s.army.map((a, t) => a + (out.deploy[t] || 0) - 1), seen = new Set();
    for (const o of Array.isArray(raw.ops) ? raw.ops.slice(0, 9) : []) {
      if (!o || !Object.hasOwn(OPS, o.kind) || !ok(o.to) || intel < opCost(s, p, o.kind)) continue; let c = {kind: o.kind, to: o.to};
      if (o.kind === 'airlift') { if (!mine(o.to) || !mine(o.from) || o.from === o.to || !num(o.n)) continue; c.from = o.from; c.n = Math.min(o.n, free[o.from]); if (c.n < 1) continue; free[o.from] -= c.n; }
      else { if (seen.has(o.kind + o.to) || (o.kind === 'fortify') !== mine(o.to) || (o.kind === 'strike' && (!nb[o.to].some(mine) || allied(s, p, s.owner[o.to])))) continue; seen.add(o.kind + o.to); }
      intel -= opCost(s, p, o.kind); out.ops.push(c);
    }
    for (const m of Array.isArray(raw.moves) ? raw.moves.slice(0, 400) : []) { if (!m || !mine(m.from) || !ok(m.to) || !nb[m.from].includes(m.to) || allied(s, p, s.owner[m.to]) || !num(m.n) || seen.has(m.from + '>' + m.to)) continue; const n = Math.min(m.n, free[m.from]); if (n < 1) continue; free[m.from] -= n; seen.add(m.from + '>' + m.to); out.moves.push({from: m.from, to: m.to, n}); }
    return out;
  }
  function visible(s, p) { if (!s.fog || s.winner != null) return Array(N).fill(true); const q = allyOf(s, p), ours = o => o === p || (q >= 0 && o === q), v = s.owner.map(ours); s.owner.forEach((o, i) => { if (ours(o)) nb[i].forEach(j => v[j] = true); }); return v; }
  return {id: MAP.id, name: MAP.name, record, checkReplay, T, N, idx, nb, zones, zoneOf, isSea, terrain, newGame, placeHQs, fillHQs, canSettle, settle, unsettle, settled, PICKS, autoDeploy, sanitize, counts, holds, income, opCost, defence, clash, needed, resolve, goalCount, think, visible, pactOf, allyOf, allied, hops};
}
root.LM = {FACTIONS, OPS, DIFF, MAX_INTEL, create};
})(typeof window === 'undefined' ? globalThis : window);
