// Plays AI-only games and checks the rules never break. Usage: node tools/simulate.mjs [games]
import fs from 'fs'; import {fileURLToPath} from 'url'; import assert from 'assert';
const dir = fileURLToPath(new URL('..', import.meta.url)); globalThis.window = globalThis;
for (const f of ['assets/map.js', 'js/rules.js']) (0, eval)(fs.readFileSync(dir + f, 'utf8'));
const G = LM.create(MAP), n = +process.argv[2] || 60, wins = {}, turns = [];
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
  turns.push(s.turn); const w = s.winner == null ? 'none' : LM.FACTIONS[s.players[s.winner].f].name; wins[w] = (wins[w] || 0) + 1;
}
turns.sort((a, b) => a - b); console.log({games: n, wins, median: turns[n >> 1], min: turns[0], max: turns[n - 1]});
