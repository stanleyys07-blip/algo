/* Packs finished matches into links and back. window.Replay */
window.Replay = (() => {
  const LIMIT = 4e6, pipe = (bytes, s) => new Blob([bytes]).stream().pipeThrough(s);
  // Garrisons that did not change since the turn before are left blank; deflate does the rest.
  const pack = r => ({v: 1, m: r.map, g: r.goal, w: r.winner, p: r.players.map(q => [q.f, q.hq, q.name]), l: r.log.map((x, i) => [x.o, x.a.map((n, t) => i && r.log[i - 1].a[t] === n ? '' : n).join(), x.e])});
  function unpack(d) { let was = []; return {v: d.v, map: d.m, goal: d.g, winner: d.w, players: d.p.map(([f, hq, name]) => ({f, hq, name})), log: d.l.slice(0, 1001).map(([o, a, e]) => { was = a.split(',').map((n, t) => n === '' ? was[t] : +n); return {o, a: was, e}; })}; }
  async function encode(r) { const b = new Uint8Array(await new Response(pipe(JSON.stringify(pack(r)), new CompressionStream('deflate-raw'))).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  // boards(id) returns the rules engine for a map, or nothing. Throws or returns null when the text is not a valid replay.
  async function decode(txt, boards) {
    if (txt.length > 4e5 || !/^[\w-]+$/.test(txt)) return null; const b = Uint8Array.from(atob(txt.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), rd = pipe(b, new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
    for (;;) { const {done, value} = await rd.read(); if (done) break; if ((n += value.length) > LIMIT) { rd.cancel(); return null; } parts.push(value); }
    const r = unpack(JSON.parse(await new Blob(parts).text())); return boards(r.map)?.checkReplay(r) ?? null;
  }
  return {encode, decode};
})();
