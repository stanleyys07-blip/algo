// What one player is allowed to know. Seats are rotated so the viewer is always player 0,
// which is what the game client expects.
export function viewState(G, S, p, names) {
  const n = S.players.length, rot = q => q < 0 || q == null ? q : (q - p + n) % n, back = i => (i + p) % n;
  const over = S.winner != null, open = over || !S.fog || !S.players[p].alive, vis = open ? null : G.visible(S, p), see = t => !vis || vis[t];
  const placing = !G.settled(S, p) && S.fog && !over; // rivals' starts stay hidden while you choose
  return {
    v: 1, map: G.id, turn: S.turn, diff: S.diff, goal: S.goal, fog: !open, winner: rot(S.winner),
    owner: S.owner.map((o, t) => placing ? (o === p ? 0 : -1) : see(t) ? rot(o) : -1), army: S.army.map((a, t) => see(t) || placing ? a : 0),
    pacts: (S.pacts || []).filter(x => x.a === p || x.b === p).map(x => ({a: 0, b: rot(x.a === p ? x.b : x.a), ends: x.ends || null})), // only ever your own
    ...(S.winner != null && S.log ? {log: S.log.map(x => ({o: [...x.o].map(c => c === '.' ? c : rot(+c)).join(''), a: x.a, e: x.e.map(k => k[0] === 'z' ? ['z', rot(k[1]), k[2]] : [k[0], rot(k[1]), rot(k[2]), ...k.slice(3)])}))} : {}), // the whole match, only once it is over
    counts: rotate(G.counts(S), p), history: S.history.map(h => rotate(h, p)),
    players: S.players.map((_, i) => { const q = S.players[back(i)]; return {f: q.f, human: q.human, alive: q.alive, name: names[back(i)], intel: i === 0 ? q.intel : 0, hq: q.hq >= 0 && (placing ? i === 0 : see(q.hq)) ? q.hq : -1, ...(i === 0 ? {stats: q.stats, ...(q.picks ? {picks: q.picks.map(x => x.t)} : {})} : {})}; }),
  };
}
export const rotate = (a, p) => a.map((_, i) => a[(i + p) % a.length]);

// Replays the turn from this player's side: hidden events are dropped, half-hidden ones become plain
// updates, and territories that come into sight are revealed as it happens.
export function viewEvents(G, S0, ev, p, open) {
  const n = S0.players.length, rot = q => q < 0 || q == null ? q : (q - p + n) % n, owner = S0.owner.slice(), army = S0.army.slice(), out = [];
  const look = () => open ? null : G.visible({...S0, winner: null, owner}, p); let vis = look();
  for (const e of ev) {
    const old = vis; for (const [t, o, a] of e.after) { owner[t] = o; army[t] = a; }
    if (!open && e.after.length) vis = look();
    const see = t => !vis || vis[t] || old[t], after = e.after.filter(([t]) => see(t)).map(([t, o, a]) => [t, rot(o), a]);
    const reveal = vis ? owner.map((_, t) => t).filter(t => vis[t] && !old[t] && !e.after.some(x => x[0] === t)).map(t => [t, rot(owner[t]), army[t]]) : [];
    const c = {...e, after}; if (reveal.length) c.reveal = reveal; for (const k of ['p', 'd', 'by', 'victim', 'hqFell']) if (k in c) c[k] = rot(c[k]);
    if (e.type === 'stand' && e.p !== p && e.d !== p) continue; // would give the alliance away
    if (e.type === 'zone' && !open && e.p !== p) continue;
    if (!e.after.length) { out.push(c); continue; }
    if (after.length === e.after.length) out.push(c); else if (after.length) out.push({type: 'sync', after, ...(reveal.length ? {reveal} : {})});
  }
  return out;
}
