// One match. Pure logic: the host passes in the clock and the ways to send and save.
import {viewState, viewEvents, rotate} from './view.js';
export const GRACE = 60e3, HQ_TIME = 120e3, TIMERS = [0, 60, 120, 300], IDLE = 24 * 3600e3;
export const CHAT_KEEP = 60, CHAT_LEN = 200, CHAT_BURST = 5, CHAT_WINDOW = 8e3;
const clean = (s, n = 16) => [...String(s ?? '').slice(0, 2000).replace(/\s+/g, ' ').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim()].slice(0, n).join('');
const blank = () => ({deploy: {}, moves: [], ops: []}), used = o => o && (o.moves.length || o.ops.length || Object.keys(o.deploy).length);

export class Room {
  // boards: rules engine per map id. io: {now(), send(personId, message), online(personId) -> bool, seed()}
  constructor(LM, boards, io, data) { this.LM = LM; this.boards = boards; this.io = io; this.d = data; this.d.opts.map ??= 'world'; }
  get G() { return this.boards[this.d.opts.map]; }
  static fresh(code, now) { return {v: 1, code, phase: 'lobby', opts: {map: 'world', ai: 2, diff: 'veteran', goal: 60, fog: false, timer: 120}, people: [], host: null, S: null, drafts: [], ready: [], deadline: 0, touched: now, next: 1, chat: []}; }
  person(id) { return this.d.people.find(q => q.id === id); }
  seat(id) { return this.d.people.findIndex(q => q.id === id); }
  here(q) { return !q.left && this.io.online(q.id); }

  // Returns the person's id, or an error message.
  hello(token, name) {
    const d = this.d; if (typeof token !== 'string' || !/^[\w-]{16,64}$/.test(token)) return {error: 'Could not join. Reload and try again.'}; let q = d.people.find(x => x.token === token);
    if (!q) {
      if (d.phase !== 'lobby') return {error: 'That match has already started.'}; if (d.people.length >= this.LM.FACTIONS.length) return {error: 'That room is full.'};
      const f = this.LM.FACTIONS.findIndex((_, i) => !d.people.some(x => x.f === i)); q = {id: d.next++, token, name: '', f, away: 0, left: false}; d.people.push(q); this.fit();
    }
    q.name = clean(name) || q.name || `Player ${q.id}`; q.left = false; q.away = 0; this.touch(); return {id: q.id};
  }
  // Call after the socket is registered as online.
  joined(id) { this.io.send(id, {t: 'chat', you: id, all: true, list: (this.d.chat || []).filter(x => this.mayRead(x, id))}); this.pickHost(); if (this.d.phase === 'lobby') return this.lobby(); if (this.playing() && !this.d.deadline) this.clock(); this.sendState(id); this.status(); }
  gone(id, left = false) {
    const d = this.d, q = this.person(id); if (!q) return; q.away = this.io.now(); if (left) q.left = true;
    if (d.phase === 'lobby') { if (left) d.people = d.people.filter(x => x !== q); this.pickHost(); return this.lobby(); }
    this.pickHost(); this.status(); this.advance();
  }
  pickHost() { const d = this.d, h = this.person(d.host); if (h && !h.left && (this.here(h) || !d.people.some(q => this.here(q)))) return; d.host = (d.people.find(q => this.here(q)) || d.people[0])?.id ?? null; }
  playing() { return this.d.phase === 'hq' || this.d.phase === 'plan'; }
  touch() { this.d.touched = this.io.now(); }
  fit() { const d = this.d; d.opts.ai = Math.max(d.people.length < 2 ? 1 : 0, Math.min(d.opts.ai, this.LM.FACTIONS.length - d.people.length)); }

  message(id, m) {
    const d = this.d, q = this.person(id), p = this.seat(id); if (!q || !m || typeof m !== 'object') return; this.touch(); const no = (msg, of) => this.io.send(id, {t: 'error', msg, ...(of ? {of} : {})});
    if (m.t === 'leave') return this.gone(id, true);
    if (m.t === 'chat') return this.chat(q, m, no);
    if (d.phase === 'lobby') {
      if (m.t === 'faction') { if (!this.LM.FACTIONS[m.f] || !Number.isInteger(m.f)) return; if (d.people.some(x => x !== q && x.f === m.f)) return no('Someone already picked that faction.'); q.f = m.f; return this.lobby(); }
      if (d.host !== id) return;
      if (m.t === 'opts' && m.opts) { const o = m.opts, w = d.opts; if (typeof o.map === 'string' && Object.hasOwn(this.boards, o.map)) w.map = o.map; if (Number.isInteger(o.ai) && o.ai >= 0) w.ai = o.ai; if (Object.hasOwn(this.LM.DIFF, o.diff)) w.diff = o.diff; if ([45, 60, 100].includes(o.goal)) w.goal = o.goal; if (typeof o.fog === 'boolean') w.fog = o.fog; if (TIMERS.includes(o.timer)) w.timer = o.timer; this.fit(); return this.lobby(); }
      if (m.t === 'start') return this.start(); return;
    }
    if (d.phase === 'over') { if (m.t === 'again' && d.host === id) { Object.assign(d, {phase: 'lobby', S: null, drafts: [], ready: [], deadline: 0}); d.people = d.people.filter(x => this.here(x)); this.fit(); this.lobby(); } return; }
    if (m.t === 'pact') return d.phase === 'plan' ? this.pact(q, p, m, no) : undefined;
    if (d.phase === 'hq') { if (m.t !== 'hq' || this.G.settled(d.S, p)) return; if (!this.G.unsettle(d.S, p, m.at)) { if (!this.G.canSettle(d.S, p, m.at)) return no(d.S.owner[m.at] >= 0 ? 'That spot is taken. Pick another.' : 'You cannot start with a whole theatre. Pick elsewhere.'); this.G.settle(d.S, p, m.at); } d.people.forEach(x => this.sendState(x.id)); this.status(); return this.advance(); }
    if (m.turn !== d.S.turn || !d.S.players[p].alive) return; // late message from an earlier turn
    if (m.t === 'draft' && !d.ready[p]) d.drafts[p] = this.G.sanitize(d.S, p, m.ord);
    else if (m.t === 'ready') { d.drafts[p] = this.G.sanitize(d.S, p, m.ord); d.ready[p] = true; this.status(); this.advance(); }
    else if (m.t === 'unready') { d.ready[p] = false; this.status(); }
  }
  // Public lines go to everyone; private ones only to the two people involved. Public and private history are
  // trimmed separately, and lines carry no running number, so nobody can tell that others are whispering.
  chat(q, m, no) {
    const d = this.d, now = this.io.now(), text = typeof m.text === 'string' ? clean(m.text, CHAT_LEN) : ''; if (!text) return; let to = null;
    if (m.to != null) { to = this.person(m.to); if (!to) return no('That player has left the room.', 'chat'); if (to === q) return; }
    q.spoke = (q.spoke || []).filter(t => now - t < CHAT_WINDOW); if (q.spoke.length >= CHAT_BURST) return no('Slow down a little, then send that again.', 'chat'); q.spoke.push(now);
    const line = {id: q.id, name: q.name, f: q.f, text, ...(to ? {to: to.id} : {})}, all = [...(d.chat || []), line], over = all.filter(x => !x.to === !to).length - CHAT_KEEP; if (over > 0) all.splice(all.findIndex(x => !x.to === !to), 1); d.chat = all;
    d.people.forEach(x => { if (this.here(x) && this.mayRead(line, x.id)) this.io.send(x.id, {t: 'chat', you: x.id, list: [line]}); });
  }
  mayRead(line, id) { return !line.to || line.to === id || line.id === id; }
  roster() { return this.d.people.map(q => ({id: q.id, name: q.name, f: q.f, on: this.here(q)})); }
  start() {
    const d = this.d; d.people = d.people.filter(q => this.here(q)); this.fit(); const o = d.opts;
    d.S = this.G.newGame({seats: d.people.map(q => q.f), rivals: o.ai, diff: o.diff, goal: o.goal, fog: o.fog, seed: this.io.seed()}); d.S.pacts = []; d.offers = []; d.phase = 'hq'; d.drafts = []; d.ready = []; this.clock(); d.people.forEach(q => this.sendState(q.id)); this.status();
  }
  // Alliances are secret: updates go only to the two players involved.
  pact(q, p, m, no) {
    const d = this.d, S = d.S, G = this.G, o = this.person(m.with), r = o ? this.seat(o.id) : -1, bad = t => no(t, 'pact'); d.offers ||= []; S.pacts ||= [];
    if (!o || o === q || !S.players[p].alive || !S.players[r].alive) return bad('That player is out of the war.');
    const from = (x, y) => d.offers.some(z => z.from === x.id && z.to === y.id), drop = (x, y) => { d.offers = d.offers.filter(z => !(z.from === x.id && z.to === y.id)); }, tell = (x, kind) => this.tellPact(x, {kind, who: x === q ? o.id : q.id});
    if (m.do === 'break') { const x = G.pactOf(S, p); if (!G.allied(S, p, r) || x.ends) return; x.ends = S.turn + 1; this.sendState(q.id, {kind: 'ending', who: o.id}); return this.sendState(o.id, {kind: 'broke', who: q.id}); }
    if (m.do === 'withdraw') { if (from(q, o)) { drop(q, o); tell(q, null); tell(o, null); } return; }
    if (m.do === 'decline') { if (from(o, q)) { drop(o, q); tell(q, null); tell(o, 'declined'); } return; }
    if (m.do !== 'offer' && m.do !== 'accept') return; if (S.players.filter(x => x.alive).length < 3) return bad('Only two sides are left, so there is no one to ally against.'); if (G.allyOf(S, p) >= 0) return bad('You already have an ally.');
    if (!from(o, q)) { // a fresh offer
      if (m.do === 'accept') return bad('That offer is gone.'); if (from(q, o)) return; if (q.asked?.turn !== S.turn) q.asked = {turn: S.turn, ids: []}; if (q.asked.ids.includes(o.id)) return bad('You already asked them this turn. Try again next turn.');
      q.asked.ids.push(o.id); d.offers.push({from: q.id, to: o.id}); tell(q, null); return tell(o, 'offer');
    }
    if (G.allyOf(S, r) >= 0) { drop(o, q); tell(q, null); tell(o, null); return bad('That offer is gone.'); }
    S.pacts.push({a: p, b: r, ends: null}); drop(o, q); drop(q, o); d.offers = d.offers.filter(z => z.from !== q.id && z.from !== o.id); // neither can take another ally now
    for (const i of [p, r]) if (d.drafts[i]) d.drafts[i] = G.sanitize(S, i, d.drafts[i]); // attacks on the new ally are off
    this.sendState(q.id, {kind: 'allied', who: o.id}); this.sendState(o.id, {kind: 'allied', who: q.id});
  }
  tellPact(q, note) { if (this.here(q)) this.io.send(q.id, {t: 'pact', ...this.pactInfo(this.seat(q.id)), ...(note.kind ? {note} : {})}); }
  pactInfo(p) { const d = this.d, id = d.people[p].id, x = this.G.pactOf(d.S, p), o = d.offers || []; return {pact: x ? {with: d.people[this.G.allyOf(d.S, p)].id, ends: x.ends || null} : null, offers: {in: o.filter(z => z.to === id).map(z => z.from), out: o.filter(z => z.from === id).map(z => z.to)}}; }
  clock(extra = 0) { const d = this.d, ms = d.phase === 'hq' ? HQ_TIME : d.opts.timer * 1000; d.deadline = ms ? this.io.now() + ms + extra : 0; }
  // Someone we no longer wait for: they left, or have been gone past the grace period.
  absent(q) { return q.left || (!this.io.online(q.id) && this.io.now() - q.away >= GRACE); }
  advance() {
    const d = this.d; if (!this.playing() || !d.people.some(q => this.here(q))) return; const late = d.deadline && this.io.now() >= d.deadline;
    const waiting = d.people.some((q, p) => d.S.players[p].alive && !this.absent(q) && !(d.phase === 'hq' ? this.G.settled(d.S, p) : d.ready[p])); if (waiting && !late) return;
    if (d.phase === 'hq') { this.G.fillHQs(d.S); d.phase = 'plan'; d.ready = []; d.drafts = []; this.clock(4000); d.people.forEach(q => this.sendState(q.id)); return this.status(); }
    this.resolve();
  }
  resolve() {
    const d = this.d, S = d.S, G = this.G, before = {...S, players: S.players.map(q => ({...q})), owner: S.owner.slice(), army: S.army.slice()};
    const orders = S.players.map((q, p) => { if (!q.alive) return null; const h = d.people[p]; if (!h) return G.think(S, p); if (used(d.drafts[p]) || d.ready[p] || this.here(h)) return G.autoDeploy(S, p, d.drafts[p] || blank()); return G.think(S, p); });
    const ev = G.resolve(S, orders); d.offers = (d.offers || []).filter(z => [z.from, z.to].every(i => S.players[this.seat(i)]?.alive));
    const ended = p => { const o = G.allyOf(before, p); return o >= 0 && S.winner == null && G.allyOf(S, p) < 0 && S.players[p].alive && S.players[o].alive ? {note: {kind: G.pactOf(before, p).ends ? 'ended' : 'twoleft', who: d.people[o].id}} : {}; }; d.drafts = []; d.ready = []; d.phase = S.winner != null ? 'over' : 'plan';
    if (d.phase === 'over') d.deadline = 0; else this.clock(Math.min(45e3, 4e3 + ev.filter(e => e.type !== 'deploy').length * 500)); // time to watch the turn play out
    d.people.forEach((q, p) => { if (this.here(q)) this.io.send(q.id, {t: 'turn', ev: viewEvents(G, before, ev, p, !before.fog || !before.players[p].alive), state: this.view(p), ...this.info(p), ...ended(p)}); }); this.touch();
  }
  view(p) { return viewState(this.G, this.d.S, p, this.d.S.players.map((_, i) => this.d.people[i]?.name ?? null)); }
  info(p) { const d = this.d, n = d.S.players.length, by = f => rotate(Array.from({length: n}, (_, i) => f(i)), p); return {people: this.roster(), ...this.pactInfo(p), phase: d.phase, left: d.deadline ? Math.max(0, d.deadline - this.io.now()) : null, ready: by(i => !d.people[i] || (d.phase === 'hq' ? this.G.settled(d.S, i) : !!d.ready[i])), on: by(i => !d.people[i] || this.here(d.people[i])), host: d.host === d.people[p].id}; }
  sendState(id, note) { const p = this.seat(id), q = this.d.people[p]; if (!q || !this.here(q)) return; this.io.send(id, {t: 'state', state: this.view(p), ord: this.d.drafts[p] || blank(), ...this.info(p), ...(note ? {note} : {})}); }
  status() { if (this.d.S) this.d.people.forEach((q, p) => { if (this.here(q)) this.io.send(q.id, {t: 'status', turn: this.d.S.turn, ...this.info(p)}); }); }
  lobby() { const d = this.d; d.people.forEach(q => { if (this.here(q)) this.io.send(q.id, {t: 'lobby', people: this.roster(), code: d.code, opts: d.opts, host: d.host === q.id, seats: d.people.map(x => ({name: x.name, f: x.f, on: this.here(x), you: x === q, host: x.id === d.host}))}); }); }

  // Timer handling. wake() returns true when the room has expired and should be deleted.
  wake() {
    const d = this.d, now = this.io.now(), any = d.people.some(q => this.here(q)); if (!any && now - d.touched >= IDLE) return true;
    if (d.phase === 'lobby') { const n = d.people.length; d.people = d.people.filter(q => this.here(q) || now - q.away < GRACE); if (d.people.length !== n) { this.pickHost(); this.fit(); this.lobby(); } }
    else if (!any) d.deadline = 0; else this.advance(); return false; // everyone away: the match waits for them
  }
  nextWake() {
    const d = this.d, now = this.io.now(), any = d.people.some(q => this.here(q)), t = any ? [] : [d.touched + IDLE]; if (any && this.playing() && d.deadline) t.push(d.deadline);
    if (any || d.phase === 'lobby') for (const q of d.people) if (!this.here(q) && !q.left && q.away + GRACE > now) t.push(q.away + GRACE); return t.length ? Math.max(now + 50, Math.min(...t)) : null;
  }
}
