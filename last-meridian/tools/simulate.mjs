// Plays AI-only games and checks the rules, the maps and replays never break. Usage: node tools/simulate.mjs [games per map] [map ...]
import assert from 'assert/strict'; import {ids, boards} from './maps.mjs';
const n = +process.argv[2] || 60, pick = process.argv.slice(3);
for (const id of pick.length ? pick : ids) {
let longest = 0; const G = boards[id], wins = {}, turns = [];
assert.equal(new Set(G.T.map(t => t.name)).size, G.N, 'names are unique'); assert(G.zones.every(z => z.t.length >= 2 && z.bonus > 0)); assert(G.nb.every((a, i) => a.length && a.length === new Set(a).size && !a.includes(i)));
assert(G.hops(0).every(d => d < 99), 'map is connected');
for (let g = 0; g < n; g++) {
  const s = G.newGame({faction: g % 6, rivals: 2 + g % 4, seed: g * 7919, diff: Object.keys(LM.DIFF)[g % 3]});
  s.players[0].human = false; G.placeHQs(s, (g * 13) % G.N);
  while (s.winner == null && s.turn < 150) {
    const sum = s.army.reduce((a, b) => a + b), ord = s.players.map((_, p) => s.players[p].alive ? G.think(s, p) : null);
    ord.forEach((o, p) => { if (o) assert(Object.values(o.deploy).reduce((a, b) => a + b, 0) === G.income(s, p).total, 'spends its income'); });
    const ev = G.resolve(s, ord);
    s.army.forEach((a, i) => assert(Number.isInteger(a) && a >= 0 && (a >= 1 || s.owner[i] < 0 || ev.some(e => e.type === 'strike' && e.t === i)), `army ${a} at ${G.T[i].id}`));
    assert(s.players.every(q => q.intel >= 0 && q.intel <= LM.MAX_INTEL)); JSON.parse(JSON.stringify(s));
  }
  const r = G.record(s); assert.equal(r.log.length, s.turn); assert.deepEqual([...r.log.at(-1).o].map(c => c === '.' ? -1 : +c), s.owner); assert.deepEqual(r.log.at(-1).a, s.army); assert.deepEqual(r.log.map(x => s.players.map((_, p) => [...x.o].filter(c => c === String(p)).length)), s.history);
  if (g < 6 && s.winner != null) {
    const link = await Replay.encode(r), size = link.length, back = await Replay.decode(link, k => boards[k]); assert.deepEqual(back, JSON.parse(JSON.stringify(r))); longest = Math.max(longest, size);
    for (const bad of [{map: '__proto__'}, {map: 'nowhere'}, {winner: 9}, {goal: 5}, {players: []}, {players: [{}, {}]}, {log: []}, {log: [{}]}, {log: [{...r.log[0], o: '9'.repeat(G.N)}]}, {log: [{...r.log[0], a: r.log[0].a.map(() => -1)}]}, {log: [{...r.log[0], e: [['z', 0, 999]]}]}, {log: [{...r.log[0], e: [['constructor', 0]]}]}]) assert.equal(await Replay.decode(await Replay.encode({...r, ...bad, log: (bad.log || r.log).map(x => ({o: '', a: [], e: [], ...x}))}), k => Object.hasOwn(boards, k) ? boards[k] : null).catch(() => null), null, JSON.stringify(bad).slice(0, 60));
    for (const cut of [link.slice(0, -9), link.slice(5), 'AAAA', '<b>']) assert.equal(await Replay.decode(cut, k => boards[k]).catch(() => null), null);
  }
  turns.push(s.turn); const w = s.winner == null ? 'none' : LM.FACTIONS[s.players[s.winner].f].name; wins[w] = (wins[w] || 0) + 1;
}
turns.sort((a, b) => a - b); console.log(id, {territories: G.N, games: n, longestLink: longest, wins, median: turns[n >> 1], min: turns[0], max: turns[n - 1]});
}
