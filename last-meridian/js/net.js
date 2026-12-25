/* Connection to the match server. window.Net */
window.Net = (() => {
  let ws, room, handlers, tries = 0, timer, beat, alive = 0, closed = true;
  const hex = s => 'n' + [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');
  const token = () => { let t; try { t = localStorage.getItem('last-meridian-id'); } catch {} if (!t) { t = [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('last-meridian-id', t); } catch {} } return t; };
  const me = token();
  function open() {
    clearTimeout(timer); const s = ws = new WebSocket(`${location.protocol === 'http:' ? 'ws' : 'wss'}://${location.host}/api/rooms/${room.code}/ws`, ['meridian', me, hex(room.name)]); alive = Date.now();
    s.onmessage = e => { if (s !== ws) return; alive = Date.now(); if (e.data === 'pong') return; const m = JSON.parse(e.data); tries = 0; if (m.t === 'error' && m.fatal) { shut(); handlers.fatal(m.msg); return; } handlers.message(m); };
    s.onopen = () => { if (s === ws) handlers.online(true); };
    s.onclose = () => { if (s !== ws || closed) return; handlers.online(false); clearTimeout(timer); timer = setTimeout(open, Math.min(8000, 500 * 2 ** tries++)); };
  }
  function shut() { closed = true; clearTimeout(timer); clearInterval(beat); const s = ws; ws = null; try { s?.close(); } catch {} }
  function retry() { const s = ws; ws = null; try { s?.close(); } catch {} handlers.online(false); open(); }
  return {
    available: () => fetch('api/health', {cache: 'no-store'}).then(r => r.ok ? r.json() : null).then(j => j?.game === 'last-meridian').catch(() => false),
    create: async () => { const r = await fetch('api/rooms', {method: 'POST'}); if (!r.ok) throw new Error('create failed'); return (await r.json()).code; },
    connect(code, name, h) { shut(); room = {code, name}; handlers = h; closed = false; tries = 0; open(); beat = setInterval(() => { if (ws?.readyState === 1) ws.send('ping'); if (Date.now() - alive > 45000) retry(); }, 15000); },
    send(m) { if (ws?.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; },
    leave() { this.send({t: 'leave'}); shut(); }, get code() { return closed ? null : room.code; },
  };
})();
addEventListener('online', () => { if (Net.code) Net.send('ping'); });
