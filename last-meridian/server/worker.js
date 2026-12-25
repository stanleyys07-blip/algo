// Cloudflare Worker: serves the game (static assets) and runs each match in its own Durable Object.
import {DurableObject} from 'cloudflare:workers';
import './globals.js';
import '../assets/map.js';
import '../assets/maps/malaysia/map.js';
import '../assets/maps/semenanjung/map.js';
import '../assets/maps/borneo/map.js';
import '../assets/maps/klang/map.js';
import '../assets/maps/asean/map.js';
import '../js/rules.js';
import {Room} from './room.js';
const LM = globalThis.LM, boards = Object.fromEntries(Object.entries(globalThis.MAPS).map(([k, m]) => [k, LM.create(m)])), ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', MAX = 48 * 1024;
const json = (o, status = 200) => Response.json(o, {status, headers: {'cache-control': 'no-store'}});
const newCode = () => { let s = ''; while (s.length < 5) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += ALPHA[b % ALPHA.length]; } return s; };

export default {
  async fetch(req, env) {
    const url = new URL(req.url), path = url.pathname, origin = req.headers.get('origin');
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (path === '/api/health') return json({ok: true, game: 'last-meridian'});
    if (origin && new URL(origin).host !== url.host) return json({error: 'Wrong site'}, 403);
    const room = c => env.ROOMS.get(env.ROOMS.idFromName(c));
    if (path === '/api/rooms' && req.method === 'POST') { for (let i = 0; i < 6; i++) { const code = newCode(); if (await room(code).create(code)) return json({code}); } return json({error: 'Try again'}, 503); }
    const m = path.match(/^\/api\/rooms\/([A-Z2-9]{5})\/ws$/);
    if (m && req.headers.get('upgrade') === 'websocket') return room(m[1]).fetch(req);
    return json({error: 'Not found'}, 404);
  },
};

export class MatchRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.io = {now: () => Date.now(), seed: () => crypto.getRandomValues(new Int32Array(1))[0], online: id => this.sockets(id).length > 0, send: (id, m) => { const s = JSON.stringify(m); for (const w of this.sockets(id)) try { w.send(s); } catch {} }};
    ctx.blockConcurrencyWhile(async () => { const d = await ctx.storage.get('room'); this.room = d ? new Room(LM, boards, this.io, d) : null; });
  }
  sockets(id) { return this.ctx.getWebSockets('p' + id).filter(w => w.readyState === 1 && !w.deserializeAttachment()?.dead); }
  async create(code) { if (this.room) return false; this.room = new Room(LM, boards, this.io, Room.fresh(code, Date.now())); await this.save(); return true; }
  async save() { if (!this.room) return; await this.ctx.storage.put('room', this.room.d); const t = this.room.nextWake(); if (t == null) await this.ctx.storage.deleteAlarm(); else await this.ctx.storage.setAlarm(t); }
  async fetch(req) {
    const [client, ws] = Object.values(new WebSocketPair()), done = () => new Response(null, {status: 101, webSocket: client, headers: {'sec-websocket-protocol': 'meridian'}});
    const refuse = msg => { ws.accept(); ws.send(JSON.stringify({t: 'error', msg, fatal: true})); ws.close(4000, 'refused'); return done(); };
    if (!this.room) return refuse('No room has that code. Check it with whoever invited you.');
    // identity travels as WebSocket subprotocols, so it never appears in a URL or log
    const [, token, name] = (req.headers.get('sec-websocket-protocol') || '').split(',').map(s => s.trim()); let nick = ''; if (/^n([0-9a-f]{2}){0,96}$/.test(name)) nick = new TextDecoder().decode(Uint8Array.from(name.slice(1).match(/../g) || [], h => parseInt(h, 16)));
    const r = this.room.hello(token, nick); if (r.error) return refuse(r.error);
    for (const w of this.sockets(r.id)) { w.serializeAttachment({id: r.id, dead: true}); try { w.send(JSON.stringify({t: 'error', msg: 'You joined from another tab, so this one was disconnected.', fatal: true})); w.close(4001, 'replaced'); } catch {} }
    this.ctx.acceptWebSocket(ws, ['p' + r.id]); ws.serializeAttachment({id: r.id}); this.room.joined(r.id); await this.save();
    return done();
  }
  async webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment(); if (!this.room || !a || a.dead || typeof data !== 'string') return; if (data.length > MAX) return ws.close(1009, 'too big');
    let m; try { m = JSON.parse(data); } catch { return; }
    if (m?.t === 'leave') { ws.serializeAttachment({...a, dead: true}); ws.close(1000, 'left'); }
    this.room.message(a.id, m); await this.save();
  }
  async drop(ws) { const a = ws.deserializeAttachment(); if (!this.room || !a || a.dead) return; ws.serializeAttachment({...a, dead: true}); this.room.gone(a.id); await this.save(); }
  async webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} await this.drop(ws); }
  async webSocketError(ws) { await this.drop(ws); }
  async alarm() { if (!this.room) return; if (this.room.wake()) { this.room = null; await this.ctx.storage.deleteAll(); return; } await this.save(); }
}
