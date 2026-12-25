// Plays online matches against server/room.js with fake clocks and clients: random play, garbage input,
// dropouts, rejoining and fog leaks. Usage: node tools/test-rooms.mjs [matches]
import '../server/globals.js'; import fs from 'fs'; import assert from 'assert/strict';
for (const f of ['../assets/map.js', '../js/rules.js']) (0, eval)(fs.readFileSync(new URL(f, import.meta.url), 'utf8'));
const {Room, GRACE, HQ_TIME, IDLE} = await import('../server/room.js'), G = LM.create(MAP), tok = i => 'token-token-token-' + i;
let R; const rnd = () => { R = R * 48271 % 2147483647; return R / 2147483647; }, int = n => rnd() * n | 0;
function table(seed) {
  const w = {now: 1e6, on: new Set(), box: {}}; const io = {now: () => w.now, seed: () => seed, online: id => w.on.has(id), send: (id, m) => { assert(w.on.has(id)); (w.box[id] ||= []).push(JSON.parse(JSON.stringify(m))); }};
  w.room = new Room(LM, G, io, Room.fresh('ABCDE', w.now)); w.join = i => { const r = w.room.hello(tok(i), 'P' + i); if (r.id) { w.on.add(r.id); w.room.joined(r.id); } return r; };
  w.drop = id => { w.on.delete(id); w.room.gone(id); }; w.say = (id, m) => w.room.message(id, m); w.pass = ms => { w.now += ms; return w.room.wake(); }; w.reload = () => { w.room = new Room(LM, G, io, JSON.parse(JSON.stringify(w.room.d))); }; w.last = (id, t) => (w.box[id] || []).filter(m => m.t === t).at(-1); return w;
}
const junk = () => [null, 7, 'x', [], {}, {t: 'ready'}, {t: 'draft', turn: 1, ord: {deploy: {0: -5, 1: 1e9, '__proto__': 3, 900: 4}, moves: [{from: 0, to: 1, n: 1.5}, null, {from: -1, to: 999, n: 5}], ops: [{kind: 'strike', to: 'a'}, {kind: 'constructor', to: 1}]}}, {t: 'hq', at: -1}, {t: 'start'}, {t: 'opts', opts: {ai: 99}}, {t: 'again'}][int(11)];
let turns = 0, leaks = 0, pacts = 0, held = 0, matches = +process.argv[2] || 80;
for (let g = 0; g < matches; g++) {
  R = g * 9973 + 17; let w = table(g + 1); const n = 1 + g % 6, fog = g % 2 === 1; const ids = Array.from({length: n}, (_, i) => w.join(i).id);
  assert.equal(new Set(w.room.d.people.map(q => q.f)).size, n); w.say(ids[0], {t: 'opts', opts: {ai: g % 3, fog, timer: [0, 60][g % 2 ^ g % 3 > 1]}}); if (n > 1) { w.say(ids[1], {t: 'start'}); assert.equal(w.room.d.phase, 'lobby', 'only the host starts'); }
  w.say(ids[0], {t: 'start'}); assert.equal(w.room.d.phase, 'hq'); assert(w.room.d.S.players.length >= 2 && w.room.d.S.players.length <= 6); assert(w.join(9).error);
  for (const id of ids) { let at; do at = int(G.N); while (w.room.d.S.owner[at] >= 0); if (id === ids[1] && g % 4 === 1) continue; w.say(id, {t: 'hq', at}); } if (w.room.d.phase === 'hq') w.pass(HQ_TIME); assert.equal(w.room.d.phase, 'plan');
  for (let guard = 0; w.room.d.phase === 'plan' && guard < 400; guard++) {
    const S = w.room.d.S, turn = S.turn; turns++; if (guard % 5 === 0) w.reload(); // the server may be evicted at any time
    for (const id of ids) { if (rnd() < .3) w.say(id, junk()); }
    for (const id of ids) if (n > 2 && w.room.d.phase === 'plan' && w.on.has(id) && rnd() < .5) { const other = ids[int(n)], was = (w.room.d.S.pacts || []).length, sizes = ids.map(i => w.box[i].length); w.say(id, {t: 'pact', do: ['offer', 'accept', 'offer', 'accept', 'decline', 'withdraw', 'break'][rnd() < .95 ? int(6) : 6], with: other}); ids.forEach((i, k) => { if (i !== id && i !== other) assert.equal(w.box[i].length, sizes[k], 'outsiders hear nothing about alliances'); }); if (w.room.d.S.pacts.length > was) { pacts++; for (const i of [id, other]) (w.prev ||= {})[i] = w.last(i, 'state').state; } }
    const Q = w.room.d.S.pacts.map(x => ({...x})), seats = Q.flatMap(x => [x.a, x.b]); assert.equal(new Set(seats).size, seats.length, 'one ally each'); held += Q.length;
    if (n > 1 && guard % 7 === 3) { w.drop(ids[1]); if (guard % 2) { w.pass(GRACE); } assert.equal(w.join(1).id, ids[1], 'same seat after rejoining'); }
    if (w.room.d.phase !== 'plan') break; const T = w.room.d.S.turn;
    for (const id of ids) { const p = w.room.seat(id), Z = w.room.d.S; if (w.room.d.phase !== 'plan' || Z.turn !== T || !Z.players[p].alive) continue; w.say(id, {t: 'ready', turn: T - 1, ord: {}}); if (w.room.d.S.turn === T) assert(!w.room.d.ready[p], 'stale orders ignored'); w.say(id, {t: 'ready', turn: T, ord: G.think({...Z}, p)}); }
    if (w.room.d.S.turn === turn) w.pass(w.room.d.deadline ? 200e3 : GRACE); assert(w.room.d.S.turn > turn, 'turn resolved');
    if (w.room.d.S.turn === turn + 1) for (const id of ids) for (const e of w.last(id, 'turn')?.ev || []) if (e.type === 'battle' || e.type === 'strike' || e.type === 'stand') { const k = w.room.d.S.players.length, p = w.room.seat(id), un = q => (q + p) % k, a = un(e.p), dd = e.type === 'strike' ? e.victim : e.d; if (dd < 0) continue; const pair = Q.some(x => [x.a, x.b].includes(a) && [x.a, x.b].includes(un(dd))); if (e.type === 'stand') assert(pair && [a, un(dd)].includes(p), 'only the pair sees an ally stand down'); else assert(!pair, 'allies never fight'); }
    const E = w.room.d.S; ids.forEach((id, i) => {
      const m = w.last(id, 'turn'); if (!m || m.state.turn !== E.turn) return; const p = w.room.seat(id), v = m.state, k = E.players.length; assert(v.pacts.every(x => x.a === 0) && v.pacts.length === (G.pactOf(E, p) ? 1 : 0)); assert(!('seed' in v)); assert(!JSON.stringify(w.box[id]).includes('token-')); if (v.players.slice(1).some(q => q.intel || q.stats)) leaks++;
      const vis = E.winner == null && fog && E.players[p].alive ? G.visible(E, p) : null; E.owner.forEach((o, t) => { if (!vis || vis[t]) { assert.equal(v.owner[t], o < 0 ? -1 : (o - p + k) % k); assert.equal(v.army[t], E.army[t]); } else if (v.army[t] || v.owner[t] !== -1) leaks++; });
      // replaying the events must land exactly on the state that was sent
      const o = w.prev?.[id]; if (o && o.turn === v.turn - 1) { const ow = o.owner.slice(), ar = o.army.slice(); for (const e of m.ev) for (const [t, a, b] of [...e.after, ...(e.reveal || [])]) { ow[t] = a; ar[t] = b; } v.owner.forEach((x, t) => { if (vis ? vis[t] : !o.fog) assert.deepEqual([ow[t], ar[t]], [x, v.army[t]], `replay ${G.T[t].id}`); }); }
      (w.prev ||= {})[id] = v; w.box[id] = w.box[id].slice(-3);
    });
  }
  assert.equal(w.room.d.phase, 'over', 'match finishes'); w.say(ids[0], {t: 'again'}); assert.equal(w.room.d.phase, 'lobby'); ids.forEach(id => w.on.has(id) && w.drop(id)); w.pass(GRACE); assert.equal(w.room.d.people.length, 0); assert.equal(w.pass(IDLE), true, 'expires');
}
assert.equal(leaks, 0);
{ // everyone leaves: the match pauses, then resumes with a fresh clock
  const w = table(5), a = w.join(0).id, b = w.join(1).id; w.say(a, {t: 'start'}); w.say(a, {t: 'hq', at: 3}); w.say(b, {t: 'hq', at: 50}); w.drop(a); w.drop(b); const T = w.room.d.S.turn; w.pass(500e3); w.pass(500e3); assert.equal(w.room.d.S.turn, T); w.join(0); assert.equal(w.last(a, 'state').left, 120e3);
  w.pass(GRACE); w.say(a, {t: 'ready', turn: T, ord: {}}); assert.equal(w.room.d.S.turn, T + 1, 'does not wait for the absent player'); w.say(a, {t: 'leave'}); assert.equal(w.room.here(w.room.person(a)), false); }
{ // chat: delivery, cleaning, rate limit, history, survives a restart and a new match
  const w = table(6), a = w.join(0).id, b = w.join(1).id, got = id => (w.box[id] || []).filter(m => m.t === 'chat').flatMap(m => m.all ? [] : m.list); w.say(a, {t: 'chat', text: '  hi\n<b>there</b>\u0000 '}); assert.deepEqual([got(b)[0].text, got(b)[0].name], ['hi <b>there</b>', 'P0']); assert.equal(got(a).length, 1);
  for (const text of ['', '   ', null, 5, {}, ['x']]) w.say(a, {t: 'chat', text}); assert.equal(got(b).length, 1); w.say(b, {t: 'chat', text: 'é'.repeat(900)}); assert.equal(got(a).at(-1).text.length, 200);
  for (let i = 0; i < 20; i++) w.say(a, {t: 'chat', text: 'spam ' + i}); assert.equal(got(b).filter(x => x.id === a).length, 5); assert(w.last(a, 'error')); w.now += 8001; w.say(a, {t: 'chat', text: 'later'}); assert.equal(got(b).at(-1).text, 'later');
  w.say(a, {t: 'start'}); for (let i = 0; i < 80; i++) { w.now += 2000; w.say(b, {t: 'chat', text: 'm' + i}); } w.reload(); w.drop(b); w.join(1); const h = w.last(b, 'chat'); assert(h.all && h.list.length === 60 && h.list.at(-1).text === 'm79'); assert(!JSON.stringify(h).includes('token-')); }
{ // private messages: only the two people involved ever receive them, live, in history or by inference
  const w = table(7), [a, b, c] = [0, 1, 2].map(i => w.join(i).id), dump = id => JSON.stringify(w.box[id]); w.say(a, {t: 'chat', text: 'hello all'}); w.say(a, {t: 'chat', text: 'SECRET1', to: b}); w.say(b, {t: 'chat', text: 'SECRET2', to: a});
  for (const id of [a, b]) assert(/SECRET1/.test(dump(id)) && /SECRET2/.test(dump(id))); assert(!/SECRET/.test(dump(c)));
  for (const to of [999, 'x', {}, [b], true, a]) w.say(a, {t: 'chat', text: 'SECRET3', to}); assert(!/SECRET3/.test(dump(a) + dump(b) + dump(c)), 'a bad recipient never falls back to public'); assert.equal(w.last(a, 'error').of, 'chat');
  w.drop(b); w.now += 9e3; w.say(a, {t: 'chat', text: 'SECRET4', to: b}); w.reload(); w.join(1); assert(w.last(b, 'chat').all && w.last(b, 'chat').list.some(x => x.text === 'SECRET4')); w.drop(c); w.join(2); assert.deepEqual(w.last(c, 'chat').list.map(x => x.text), ['hello all']);
  for (let i = 0; i < 150; i++) { w.now += 2e3; w.say(a, {t: 'chat', text: 'SECRET' + i, to: b}); } w.drop(c); w.join(2); assert.deepEqual(w.last(c, 'chat').list.map(x => x.text), ['hello all'], 'whispers do not push out public history'); assert.equal(w.room.d.chat.length, 61); assert(!/SECRET/.test(dump(c)) && w.last(c, 'lobby').people.length === 3); }
{ // the life of an alliance
  const w = table(8), [a, b, c] = [0, 1, 2].map(i => w.join(i).id), P = (id, k, o) => w.say(id, {t: 'pact', do: k, with: o}), go = () => { const T = w.room.d.S.turn; for (const id of [a, b, c]) w.say(id, {t: 'ready', turn: T, ord: {}}); assert.equal(w.room.d.S.turn, T + 1); }; w.say(a, {t: 'opts', opts: {fog: true, ai: 0}}); w.say(a, {t: 'start'}); [[a, 44], [b, 18], [c, 3]].forEach(([id, at]) => w.say(id, {t: 'hq', at}));
  const S = w.room.d.S, before = w.last(a, 'state').state.owner.filter(o => o === 1).length; P(a, 'accept', b); assert.equal(w.last(a, 'error').of, 'pact'); P(a, 'offer', b); assert.equal(w.last(b, 'pact').note.kind, 'offer'); P(b, 'decline', a); assert.equal(w.last(a, 'pact').note.kind, 'declined'); P(a, 'offer', b); assert.match(w.last(a, 'error').msg, /already asked/); P(b, 'offer', a); w.reload(); P(a, 'accept', b);
  const s = w.last(a, 'state'); assert.equal(s.note.kind, 'allied'); assert.equal(before, 0); assert.equal(s.state.owner.filter(o => o === 1).length, 3, 'allies share sight'); P(c, 'offer', a); P(a, 'accept', c); assert.match(w.last(a, 'error').msg, /already have/); const t = w.room.d.S.turn; P(b, 'break', a); assert.equal(w.last(a, 'state').note.kind, 'broke'); assert.equal(w.last(a, 'state').pact.ends, t + 1); go(); assert(w.last(a, 'turn').pact, 'still protected next turn'); go(); assert.equal(w.last(a, 'turn').pact, null); assert.equal(w.last(a, 'turn').note.kind, 'ended'); assert.equal(w.last(a, 'turn').state.owner.filter(o => o === 1).length, 0); assert(!/"note"/.test(JSON.stringify(w.box[c].filter(m => m.t !== 'pact')))); }
assert(pacts > 20 && held > 40, 'the matches really used alliances'); console.log({pacts, held, matches, turns, leaks});
