/* Screens, input and turn flow. */
(async function () {
const $ = id => document.getElementById(id), {FACTIONS, OPS, DIFF, MAX_INTEL} = LM, KEY = 'last-meridian', MAPS = window.MAPS, ORDER = ['world', 'malaysia', 'semenanjung', 'borneo', 'klang', 'asean'].filter(k => MAPS[k]);
let G = null; const boards = {}, board = id => Object.hasOwn(MAPS, id) ? boards[id] ||= LM.create(MAPS[id]) : null;
const icon = n => `<svg aria-hidden="true"><use href="#${n}"/></svg>`, name = t => G.T[t].name;
const store = {get(k, d) { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? d; } catch { return d; } }, set(k, v) { try { v == null ? localStorage.removeItem(KEY + k) : localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} }};
let NET = null, queue = [], shown = 1, S = null, V, mode = 'title', ord = blank(), sel = -1, dst = -1, op = null, skip = false, busy = false, cfg = {map: 'world', faction: 0, rivals: 4, diff: 'veteran', goal: 60, fog: false, ...store.get('-cfg', {})}; if (!Object.hasOwn(MAPS, cfg.map)) cfg.map = 'world';
const prefs = {sound: true, quality: 'auto', ...store.get('-prefs', {})}; prefs.ui = UI.clean(prefs.ui); UI.apply(prefs.ui);
function blank() { return {deploy: {}, moves: [], ops: []}; }
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), counts = () => S.counts || G.counts(S), who = p => S.players[p].name || F(p).name;
const F = p => FACTIONS[S.players[p].f], left = () => G.income(S, 0).total - Object.values(ord.deploy).reduce((a, b) => a + b, 0), intelLeft = () => S.players[0].intel - ord.ops.reduce((n, o) => n + G.opCost(S, 0, o.kind), 0);
const garrison = t => S.army[t] + (ord.deploy[t] || 0) - ord.ops.reduce((n, o) => n + (o.kind === 'airlift' ? (o.from === t ? o.n : 0) : 0), 0), arriving = t => ord.ops.reduce((n, o) => n + (o.kind === 'airlift' && o.to === t ? o.n : 0), 0);
const free = (t, but) => garrison(t) - 1 - ord.moves.reduce((n, m) => n + (m !== but && m.from === t ? m.n : 0), 0);
const forecast = m => { let g = S.army[m.to]; const struck = ord.ops.some(o => o.kind === 'strike' && o.to === m.to); if (struck) g -= Math.min(g, Math.max(2, Math.round(g * .4))); for (const k of ord.moves) { if (k === m) break; if (k.to === m.to && S.owner[k.to] !== 0) { const c = G.clash(S, 0, k.from, k.to, k.n, g, false); if (c.win) return {taken: true}; g = c.left; } } return {g, ...G.clash(S, 0, m.from, m.to, m.n, g, false)}; };

// ---------- map input
const pts = new Map(); let drag = null, pinch = 0;
function bind(cv) {
pts.clear(); drag = null;
cv.addEventListener('pointerdown', e => { if (!S) return; cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); drag = pts.size === 1 ? {x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false} : null; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
cv.addEventListener('pointermove', e => { if (!S) return; if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) V.zoom(pinch / d, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; return; } if (drag && pts.size === 1) { if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true; if (drag.moved) V.pan(drag.lx, drag.ly, e.clientX, e.clientY); drag.lx = e.clientX; drag.ly = e.clientY; if (drag.moved) { cv.style.cursor = 'grabbing'; return; } } if (e.pointerType === 'mouse') { const t = V.pick(e.clientX, e.clientY); if (t !== V.view.hover) { V.view.hover = t; if (mode === 'hq') { sel = t; renderIntel(false); sel = -1; } } cv.style.cursor = t >= 0 ? 'pointer' : 'grab'; } });
const up = e => { const d = drag, had = pts.delete(e.pointerId); if (pts.size < 2) pinch = 0; if (e.type === 'pointerup' && had && d && !d.moved && e.button === 0) click(V.pick(e.clientX, e.clientY), e); drag = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => V.view.hover = -1);
cv.addEventListener('contextmenu', e => { e.preventDefault(); if (mode === 'plan') { const t = V.pick(e.clientX, e.clientY); if (t >= 0 && ord.deploy[t]) deploy(t, -1); else { op = null; setSel(-1); render(); } } });
cv.addEventListener('wheel', e => { e.preventDefault(); if (S) V.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .0032), e.clientX, e.clientY); }, {passive: false});
}

const title = $('title'); title.classList.add('loading');
try { await document.fonts.load('700 16px Saira'); } catch {}
// Only one map is loaded at a time. Each gets a fresh canvas, because the old one's graphics context is thrown away.
let loading = Promise.resolve();
function loadMap(id, quiet) { const run = loading.then(() => swapMap(id, quiet)); loading = run.catch(() => {}); return run; }
async function swapMap(id, quiet) {
  if (V?.map.id === id) return; const M = MAPS[id], box = $('loader'); if (V && !quiet) { box.querySelector('p').textContent = M.name; box.querySelector('b').style.width = '3%'; box.hidden = false; }
  try {
    const files = await Scene.load(M, p => $('load-b').style.width = box.querySelector('b').style.width = p * 100 + '%'); await new Promise(ok => setTimeout(ok, 30));
    const old = $('gl'), cv = old.cloneNode(false); cv.style.cursor = ''; V?.destroy(); old.replaceWith(cv); G = board(id); V = Scene.create(cv, $('labels'), G, M, files); V.quality(prefs.quality); look(); bind(cv);
  } finally { box.hidden = true; }
}
const look = () => { V.options({style: prefs.ui.style, names: prefs.ui.names, zones: prefs.ui.zones, badge: prefs.ui.badge}); V.setSpeed(prefs.ui.pace); };
const linked = async () => { const m = location.hash.match(/^#replay=([\w-]+)$/); if (!m) return null; try { return await Replay.decode(m[1], board); } catch { return null; } };
const isReplay = () => location.hash.startsWith('#replay='), shared = await linked(), first = shared?.map ?? store.get('-save', null)?.map ?? cfg.map;
try { try { await loadMap(Object.hasOwn(MAPS, first) ? first : 'world'); } catch (e) { if (/WebGL/i.test(e.message)) throw e; await loadMap('world'); } }
catch (e) { console.error(e); $('load-t').textContent = /WebGL/i.test(e.message) ? 'This game needs WebGL. Turn on hardware acceleration in your browser, then reload.' : 'The map did not load. Check your connection, then reload.'; return; }
window.LMdebug = {get V() { return V; }, get G() { return G; }, get S() { return S; }, get ord() { return ord; }, get mode() { return mode; }};
Sound.set(prefs.sound);
addEventListener('pointerdown', () => Sound.start(), {capture: true}); addEventListener('keydown', () => Sound.start(), {capture: true});

// ---------- helpers
let bannerT; function banner(txt, sub, col, ms = 1500) { const b = $('banner'); b.innerHTML = '<div><span></span><small></small></div>'; b.querySelector('span').textContent = txt; b.querySelector('small').textContent = sub || ''; b.style.setProperty('--b', col || 'var(--bone)'); b.classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('on'), ms); }
function show(id) { for (const s of ['title', 'setup', 'online', 'hud']) $(s).hidden = s !== id; }
function segs(host, items, get, set) { let d = host.querySelector('div'); if (!d) { d = document.createElement('div'); d.setAttribute('role', 'radiogroup'); d.setAttribute('aria-label', host.querySelector('span').textContent); host.append(d); } d.innerHTML = items.map(([v, l, t]) => `<button class="seg" role="radio" aria-checked="${get() === v}" title="${t || ''}">${l}</button>`).join(''); [...d.children].forEach((b, i) => b.onclick = () => { Sound.click(); set(items[i][0]); segs(host, items, get, set); d.children[i].focus(); }); }
function modal(html, dock) { $('modal').classList.toggle('dock', !!dock); $('sheet').innerHTML = html; $('modal').hidden = false; $('sheet').querySelector('button')?.focus({preventScroll: true}); $('sheet').querySelectorAll('[data-x]').forEach(b => b.onclick = closeModal); }
function closeModal() { $('modal').hidden = true; }
$('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
function paint(f) { document.documentElement.style.setProperty('--fac', FACTIONS[f].color); }
function push(owner = S.owner, army = S.army) { const w = V.view; w.owner = owner.slice(); w.army = army.slice(); w.color = S.players.map((_, p) => F(p).color); w.hq = S.players.map(q => q.hq); w.vis = mode === 'hq' || S.players[0].hq < 0 ? Array(G.N).fill(true) : G.visible({...S, owner}, 0); w.zones = G.zones.map(z => { const o = owner[z.t[0]]; return o >= 0 && z.t.every(i => owner[i] === o) ? o : -1; }); w.show = true; V.sync(); }
let draftT; const save = () => { if (mode === 'replay' || mode === 'over') return; if (NET) { clearTimeout(draftT); if (mode === 'plan') { const turn = S.turn; draftT = setTimeout(() => NET && mode === 'plan' && S.turn === turn && Net.send({t: 'draft', turn, ord}), 350); } return; } store.set('-save', S && mode !== 'hq' && S.players[0].hq >= 0 && S.winner == null ? {S, ord, map: G.id} : null); };

// ---------- title and setup
let fly; const FOCUS = {world: 'indus', malaysia: 'kl', semenanjung: 'raub', borneo: 'ranau', klang: 'bukitbintang', asean: 'bangkok'};
function fronts(eye) { if (G.id === 'world') return ['turkey', 'indus', 'silk', 'yamal', 'yellow', 'bengal'].map(i => G.idx[i]); const far = G.hops(eye), near = far.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0]).map(x => x[1]); for (const gap of [3, 2, 1]) { const out = []; for (const i of near) if (out.every(j => G.hops(j)[i] >= gap)) out.push(i); if (out.length >= 6) return out.slice(0, 6); } return near.slice(0, 6); }
function picker(host, get, set, on = true) { host.innerHTML = ORDER.map(k => { const m = MAPS[k]; return `<button class="map" role="radio" aria-checked="${get() === k}" title="${m.text}" ${on ? '' : 'disabled'}><img src="${m.dir}/thumb.jpg" alt=""><span><b>${m.name}</b>${m.t.length} territories</span></button>`; }).join(''); [...host.children].forEach((b, i) => b.onclick = () => { Sound.click(); set(ORDER[i]); [...host.children].forEach((c, k) => c.setAttribute('aria-checked', get() === ORDER[k])); }); }
function toTitle() {
  if (NET) leaveNet();
  stopReplay(); mode = 'title'; S = null; show('title'); $('modal').hidden = true; const w = V.view; w.show = false; w.owner = Array(G.N).fill(-1); w.army = Array(G.N).fill(0); w.vis = Array(G.N).fill(true); w.hq = []; w.sel = w.hover = -1; w.targets = new Set(); w.fort = new Set(); V.setOrders([]);
  // a living front line behind the menu
  w.color = FACTIONS.map(f => f.color); const eye = G.idx[FOCUS[G.id]], seeds = fronts(eye).map(i => G.hops(i)); for (let i = 0; i < G.N; i++) { const d = seeds.map(h => h[i]), m = Math.min(...d); if (m < 3) { w.owner[i] = d.indexOf(m); w.army[i] = 6 + (i * 7) % 22; } } V.sync();
  const at = G.id === 'world' ? {x: 36, z: -14} : V.anchor[eye]; V.cinematic({x: at.x + 11, y: 8.4, z: at.z + 27, lx: at.x, ly: .6, lz: at.z}); clearInterval(fly); const go = () => mode === 'title' && !document.hidden && V.flyby('#cfd6d4'); setTimeout(go, 900); fly = setInterval(go, 14000);
  const sv = store.get('-save', null), b = $('btn-continue'); b.hidden = !sv; if (sv) b.textContent = `Continue turn ${sv.S.turn}`; $('btn-replays').hidden = !reps().length;
}
function toSetup() {
  mode = 'setup'; show('setup'); paint(cfg.faction); picker($('maps'), () => cfg.map, v => cfg.map = v);
  $('factions').innerHTML = FACTIONS.map((f, i) => `<button class="fac" role="radio" aria-checked="${i === cfg.faction}" style="--c:${f.color}">${icon('e-' + f.id)}<h3>${f.name.replace(' ', '<br>')}</h3><p><b>${f.perk}</b>${f.text}</p></button>`).join('');
  [...$('factions').children].forEach((b, i) => b.onclick = () => { Sound.deploy(); cfg.faction = i; paint(i); [...$('factions').children].forEach((c, k) => c.setAttribute('aria-checked', k === i)); });
  segs($('opt-rivals'), [2, 3, 4, 5].map(n => [n, n]), () => cfg.rivals, v => cfg.rivals = v);
  segs($('opt-diff'), Object.entries(DIFF).map(([k, d]) => [k, d.name, d.text]), () => cfg.diff, v => cfg.diff = v);
  segs($('opt-goal'), [[45, '45%'], [60, '60%'], [100, 'Everything']], () => cfg.goal, v => cfg.goal = v);
  segs($('opt-fog'), [[false, 'Off'], [true, 'On', 'You only see territories next to yours.']], () => cfg.fog, v => cfg.fog = v);
}
async function begin() { store.set('-cfg', cfg); try { await loadMap(cfg.map); } catch { return banner('That map did not load', 'Check your connection, then try again', 'var(--bad)', 3000); } if (mode !== 'setup') return; clearInterval(fly); S = G.newGame(cfg); ord = blank(); V.cinematic(null); mode = 'hq'; show('hud'); push(); V.overview(); render(); banner('Choose three territories', 'Your first pick is your headquarters', F(0).color, 2400); Sound.turn(); }
async function resume(sv) { try { await loadMap(sv.map ?? 'world'); } catch { return banner('That map did not load', 'Check your connection, then try again', 'var(--bad)', 3000); } clearInterval(fly); S = sv.S; S.players.forEach((q, i) => q.stats ||= i ? {won: 0, lost: 0, taken: 0, killed: 0} : S.stats); ord = {...blank(), ...sv.ord}; paint(S.players[0].f); V.cinematic(null); show('hud'); startTurn(true); }
$('btn-new').onclick = () => { Sound.click(); toSetup(); }; $('setup-back').onclick = () => { Sound.click(); toTitle(); }; $('btn-start').onclick = begin; $('btn-continue').onclick = () => { const sv = store.get('-save', null); if (sv) resume(sv); };
$('btn-how').onclick = how; $('btn-set').onclick = settings; $('btn-replays').onclick = () => { Sound.click(); listReplays(); };
function how() { modal(`<h2>How to play</h2><ol>
<li><b>Choose your start.</b> Pick three territories anywhere. The first is your headquarters. Keep them together to finish a theatre, or spread out.</li>
<li><b>Deploy.</b> Click your territories to add reinforcements. Owning more land, and every territory in a theatre, earns more each turn.</li>
<li><b>Give orders.</b> Click one of your territories, then a neighbour. Drag the slider to set how many armies go. The forecast shows the result if nothing changes first.</li>
<li><b>Execute.</b> Everyone's orders play out at the same time, one at a time per side, so a garrison can change before you arrive.</li>
<li><b>Use intel.</b> You gain 1 a turn, and 1 more when you capture something. Spend it on airstrikes, fortifications and airlifts.</li></ol>
<p>Each attacker destroys 0.62 defenders, and each defender destroys 0.66 attackers. Highlands defend 10% better, mountains 25%, headquarters another 20%. A headquarters pays +3 to whoever holds it. One army always stays behind.</p>${NET ? '<p style="margin-top:12px"><b>Alliances.</b> Open a player\'s chat tab to offer one. Allies cannot attack each other and share sight in fog. Only one ally at a time, nobody else is told, and there is still one winner. Ending it takes effect after the next turn.</p>' : ''}
<p class="credit">Drag to pan, scroll or pinch to zoom. Shift-click deploys 5. Space executes, Z undoes, Esc cancels. Online, Enter opens chat.</p><div class="acts"><button data-x class="go">Got it</button></div>`); }
function settings() { modal(`<h2>${S && !NET && mode !== 'replay' ? 'Paused' : 'Settings'}</h2><div class="opt" id="o-s"><span>Sound</span></div><div class="opt" id="o-q"><span>Graphics</span></div><div class="acts"><button data-x class="go">${S && mode !== 'replay' ? 'Back to the war' : 'Done'}</button><button id="m-ui">Customise interface</button>${S ? `<button id="m-how">How to play</button><button id="m-quit">${mode === 'replay' || mode === 'over' ? 'Main menu' : NET ? 'Leave match' : 'Save and quit'}</button>` : ''}</div><p class="credit">Map data: Natural Earth, AWS Terrain Tiles (Mapzen, SRTM, ETOPO1, GMTED2010) and NASA imagery. Malaysian districts and constituencies: Department of Statistics Malaysia (Open Data Licence). Land cover: © ESA WorldCover project 2021, contains modified Copernicus Sentinel data, CC BY 4.0. Territories are drawn for play and take no position on real borders.</p>`);
  segs($('o-s'), [[true, 'On'], [false, 'Off']], () => prefs.sound, setSound); segs($('o-q'), [['auto', 'Automatic'], ['high', 'High'], ['low', 'Low']], () => prefs.quality, v => { prefs.quality = v; V.quality(v); store.set('-prefs', prefs); }); $('m-ui').onclick = customise; if (S) { $('m-how').onclick = how; $('m-quit').onclick = () => { if (!busy) save(); skip = true; toTitle(); }; } }
function customise() {
  const u = prefs.ui, id = k => 'u-' + k; Sound.click();
  modal(`<h2>Interface</h2>${UI.OPTIONS.map(([t, rows]) => `<h3>${t}</h3>${rows.map(([k, l]) => `<div class="opt" id="${id(k)}"><span>${l}</span></div>`).join('')}`).join('')}<div class="swatches"></div><p id="twins" role="status"></p><div class="acts"><button data-x class="go">Done</button><button id="u-reset">Reset all</button></div>`, true);
  const swatches = () => {
    const own = u.colors === 'custom', cols = UI.palette(u), host = $('sheet').querySelector('.swatches'), t = UI.twins(cols); host.classList.toggle('fixed', !own); $('twins').textContent = own && t ? `${FACTIONS[t[0]].name} and ${FACTIONS[t[1]].name} look alike.` : '';
    host.innerHTML = FACTIONS.map((f, i) => `<label style="--c:${cols[i]}" title="${f.name}">${icon('e-' + f.id)}${own ? `<input type="color" value="${u.custom[i]}" aria-label="${f.name} colour">` : ''}</label>`).join('');
    host.querySelectorAll('input').forEach((el, i) => { el.oninput = () => { u.custom[i] = el.value; done(); el.parentNode.style.setProperty('--c', UI.palette(u)[i]); const t = UI.twins(UI.palette(u)); $('twins').textContent = t ? `${FACTIONS[t[0]].name} and ${FACTIONS[t[1]].name} look alike.` : ''; }; });
  };
  const done = () => { store.set('-prefs', prefs); UI.apply(u); look(); recolor(); };
  for (const [, rows] of UI.OPTIONS) for (const [k,, items] of rows) segs($(id(k)), items, () => u[k], v => { if (k === 'colors' && v === 'custom' && u.colors === 'safe' && u.custom.every((c, i) => c === UI.STANDARD[i])) u.custom = UI.palette(u).slice(); u[k] = v; done(); if (k === 'colors') swatches(); });
  $('u-reset').onclick = () => { Object.assign(u, UI.clean(null)); u.custom = UI.STANDARD.slice(); done(); customise(); }; swatches();
}
function recolor() { if (S) { paint(S.players[0].f); V.view.color = S.players.map((_, p) => F(p).color); V.sync(); if (mode === 'plan') refreshOrders(); if (['plan', 'hq', 'sent', 'over', 'replay', 'watch'].includes(mode)) render(); } else { V.view.color = FACTIONS.map(f => f.color); V.sync(); paint(cfg.faction); } }
function setSound(v) { prefs.sound = v; Sound.set(v); store.set('-prefs', prefs); $('t-sound').innerHTML = icon(v ? 'i-sound' : 'i-mute'); }
setSound(prefs.sound); $('t-sound').onclick = () => setSound(!prefs.sound); $('t-menu').onclick = settings; $('t-globe').onclick = () => { Sound.click(); V.overview(); };

// ---------- turn flow
function startTurn(quiet) {
  mode = 'plan'; shown = S.turn; busy = false; skip = false; sel = dst = -1; op = null; V.view.fort = new Set(); push(); refreshOrders(); const mine = S.owner.map((o, i) => o === 0 ? i : -1).filter(i => i >= 0);
  if (!mine.length) { mode = 'watch'; V.overview(); return render(); }
  const hq = S.owner[S.players[0].hq] === 0 ? S.players[0].hq : mine[0]; { const by = G.nb[hq].filter(j => !G.isSea(hq, j)); V.look([hq, ...(by.length ? by : G.nb[hq])], .9); } if (!quiet) save(); render(); banner(`Turn ${S.turn}`, `${G.income(S, 0).total} reinforcements ready`, F(0).color, 1300);
}
function refreshOrders() { V.setOrders([...ord.moves.map(m => ({...m, color: S.owner[m.to] === 0 ? '#dfe5df' : F(0).color})), ...ord.ops.filter(o => o.kind === 'airlift').map(o => ({...o, color: '#8fd8ff'}))]); const a = S.army.slice(); for (let i = 0; i < G.N; i++) if (S.owner[i] === 0) a[i] = garrison(i) + arriving(i); V.view.army = a; V.view.fort = new Set(ord.ops.filter(o => o.kind === 'fortify').map(o => o.to)); V.sync(); }
function setSel(t, d = -1) { sel = t; dst = d; const w = V.view; w.sel = t; w.targets = new Set(op ? opTargets() : t >= 0 && S.owner[t] === 0 && !left() && d < 0 ? G.nb[t].filter(j => S.owner[j] !== 0 && !G.allied(S, 0, S.owner[j])) : d >= 0 && S.owner[d] !== 0 ? [d] : []); }
const opTargets = () => op === 'strike' ? S.owner.map((o, i) => o !== 0 && !G.allied(S, 0, o) && V.view.vis[i] && G.nb[i].some(j => S.owner[j] === 0) ? i : -1).filter(i => i >= 0) : [];
function deploy(t, n) { n = Math.min(n, left()); if (n < 0) n = -Math.min(-n, ord.deploy[t] || 0, Math.max(0, free(t))); if (!n) return Sound.no(); ord.deploy[t] = (ord.deploy[t] || 0) + n; if (!ord.deploy[t]) delete ord.deploy[t]; if (n > 0) hist.push({k: 'deploy', t, n}); Sound.deploy(); V.pop(t); V.floatText(t, '+' + (ord.deploy[t] || 0), '#f0ece0'); setSel(t); changed(); }
let hist = [];
function changed() { refreshOrders(); save(); render(); }
function undo() { const h = hist.pop(); if (!h || busy) return Sound.no(); if (h.k === 'deploy') { const n = Math.min(h.n, ord.deploy[h.t] || 0); ord.deploy[h.t] -= n; if (!ord.deploy[h.t]) delete ord.deploy[h.t]; trim(); } else if (h.k === 'move') ord.moves = ord.moves.filter(m => m !== h.m); else ord.ops = ord.ops.filter(o => o !== h.o); Sound.click(); setSel(-1); changed(); }
function trim() { for (const o of ord.ops) if (o.kind === 'airlift') o.n = Math.min(o.n, S.army[o.from] + (ord.deploy[o.from] || 0) - 1); ord.ops = ord.ops.filter(o => o.kind !== 'airlift' || o.n > 0); for (const m of ord.moves) m.n = Math.min(m.n, free(m.from, m)); ord.moves = ord.moves.filter(m => m.n > 0); }
function click(t, ev) {
  if (mode === 'replay') { sel = t; dst = -1; V.view.sel = t; Sound.click(); return render(); }
  if (mode === 'hq') { if (t < 0) return; if (G.settled(S, 0)) return; const mine = S.owner[t] === 0; if (!mine && !G.canSettle(S, 0, t)) { Sound.no(); return flashHint(S.owner[t] >= 0 ? 'That spot is taken. Pick another.' : 'You cannot start with a whole theatre. Pick elsewhere.'); }
    if (NET) { Net.send({t: 'hq', at: t}); return; } if (mine) { G.unsettle(S, 0, t); Sound.click(); push(); return render(); } G.settle(S, 0, t); V.ring(V.anchor[t], 7, F(0).color); Sound.boom(.6); if (!G.settled(S, 0)) { push(); return render(); } mode = 'wait'; G.fillHQs(S); push(); hist = []; ord = blank(); mode = 'wait'; render(); setTimeout(() => mode === 'wait' && startTurn(), 900); return; }
  if (mode !== 'plan') return; const mine = t >= 0 && S.owner[t] === 0;
  if (op) { useOp(t); return; }
  if (t < 0) { setSel(-1); render(); return; }
  if (left() > 0) { if (mine) return deploy(t, ev.shiftKey ? 5 : 1); setSel(t); Sound.click(); return render(); }
  if (sel >= 0 && t !== sel && S.owner[sel] === 0 && G.nb[sel].includes(t) && (dst < 0 || !mine)) { if (G.allied(S, 0, S.owner[t])) { Sound.no(); return flashHint(`${who(S.owner[t])} is your ally. End the alliance before you attack.`); } let m = ord.moves.find(m => m.from === sel && m.to === t); if (!m) { const n = free(sel); if (n < 1) { Sound.no(); if (mine) { setSel(t); render(); } else flashHint(`${name(sel)} has no armies left to send. One must stay behind.`); return; } m = {from: sel, to: t, n}; ord.moves.push(m); hist.push({k: 'move', m}); } Sound.order(); setSel(sel, t); return changed(); }
  Sound.click(); setSel(t); render();
}
function useOp(t) {
  const say = m => { Sound.no(); flashHint(m); }; if (t < 0) { op = null; setSel(-1); return render(); } const mine = S.owner[t] === 0; let o;
  if (op === 'strike') { if (!opTargets().includes(t)) return say('Airstrikes reach enemy territories next to yours.'); if (ord.ops.some(o => o.kind === 'strike' && o.to === t)) return say('That target is already marked.'); o = {kind: 'strike', to: t}; }
  else if (!mine) return say('Pick one of your own territories.');
  else if (op === 'fortify') { if (ord.ops.some(o => o.kind === 'fortify' && o.to === t)) return say('Already fortified this turn.'); o = {kind: 'fortify', to: t}; }
  else { if (sel < 0 || S.owner[sel] !== 0) { if (free(t) < 1) return say('No armies there to fly out.'); setSel(t); Sound.click(); return render(); } if (sel === t) { setSel(-1); return render(); } o = {kind: 'airlift', from: sel, to: t, n: free(sel)}; }
  ord.ops.push(o); hist.push({k: 'op', o}); op = null; Sound.order(); setSel(o.kind === 'airlift' ? o.from : t, o.kind === 'airlift' ? t : -1); changed();
}
let hintT; function flashHint(m) { $('hint').textContent = m; $('hint').classList.add('flash'); clearTimeout(hintT); hintT = setTimeout(render, 2200); }

async function execute() {
  if (mode !== 'plan' || busy) return;
  if (NET) { clearTimeout(draftT); if (!Net.send({t: 'ready', turn: S.turn, ord})) return flashHint('Waiting for the connection. Your orders are safe here.'); mode = 'sent'; op = null; setSel(-1); Sound.turn(); return render(); }
  G.autoDeploy(S, 0, ord); const o0 = S.owner.slice(), a0 = S.army.slice(), ev = G.resolve(S, S.players.map((q, p) => p === 0 ? ord : q.alive ? G.think(S, p) : null)); return play(ev, o0, a0);
}
async function play(ev, o0, a0) {
  busy = true; mode = 'play'; skip = false; op = null; setSel(-1); V.setOrders([]); V.view.fort = new Set(); render(); if (!NET) Sound.turn(); const game = S;
  const o = o0, a = a0, w = V.view, flights = [];
  const seen = e => (e.after || []).some(([t]) => w.vis[t]) || e.p === 0 || e.d === 0, apply = e => { for (const [t, x, y] of e.reveal || []) { o[t] = x; a[t] = y; } for (const [t, x, y] of e.after || []) { if (o[t] !== x) { V.ring(V.anchor[t], 5, x < 0 ? '#ffffff' : F(x).color, 1.1); V.pop(t); } o[t] = x; a[t] = y; } push(o, a); };
  ord = blank(); hist = []; save(); push(o, a); w.army = a.slice();
  for (const e of ev.filter(e => e.type === 'deploy')) { apply(e); if (w.vis[e.t]) { V.pop(e.t); if (!skip) V.floatText(e.t, '+' + e.n, '#f0ece0'); } } if (!skip) { V.overview(); Sound.deploy(); await V.wait(.9); }
  for (const e of ev) {
    if (S !== game || mode !== 'play') return; if (e.type === 'deploy') continue; if (e.type === 'sync' || skip || !seen(e)) { apply(e); if (!['zone', 'out'].includes(e.type)) continue; } const c = e.p >= 0 ? F(e.p).color : '#fff', mine = e.p === 0 || e.d === 0 || e.victim === 0;
    if (e.type === 'fortify') { w.fort.add(e.t); V.sync(); V.ring(V.anchor[e.t], 3.5, c); }
    else if (e.type === 'airlift') { if (e.p === 0) V.look([e.from, e.to]); Sound.engine(); await V.airlift(e.from, e.to, e.n, c); apply(e); }
    else if (e.type === 'strike') { if (mine) { V.look([e.t, ...G.nb[e.t].slice(0, 2)], .8); await V.wait(.45); } const src = G.nb[e.t].find(j => o[j] === e.p); Sound.jet(); setTimeout(() => skip || Sound.boom(1), 800); await V.strike(src, e.t, c); V.floatText(e.t, '−' + e.n, '#ff8a66', true); apply(e); await V.wait(mine ? .5 : .15); }
    else if (e.type === 'stand') { if (e.p === 0) { V.floatText(e.to, 'Your ally holds this', '#f0ece0', true); await V.wait(.5); } }
    else if (e.type === 'move') { const run = V.march(e.from, e.to, e.n, c, .6); a[e.from] = e.after[0][2]; push(o, a); if (e.p === 0) { Sound.engine(); await V.wait(.22); } run.then(() => { }); flights.push(run); apply(e); }
    else if (e.type === 'battle') {
      const go = async () => { const g = [...a]; g[e.from] -= e.n; if (mine) { w.army = g; } const m = V.march(e.from, e.to, e.n, c, mine ? .62 : .5); if (mine) Sound.engine(); await V.wait(mine ? .4 : .3); if (mine) Sound.guns(); const b = V.battle(e.from, e.to, mine ? 1 : .6); await Promise.all([m, b]); if (skip && S !== game) return; Sound.boom(mine ? .7 : .22); if (mine) V.floatText(e.to, e.win ? 'Captured' : `Held, −${e.kill}`, e.win ? c : '#f0ece0', true); };
      if (mine) { V.look([e.from, e.to]); await V.wait(.28); await go(); apply(e); await V.wait(e.win ? .32 : .5); if (e.hqFell >= 0) { banner('Headquarters captured', `${who(e.p)} took ${name(e.to)} from ${who(e.hqFell)}`, c); await V.wait(1.4); } } else { V.dist() < 90 && !flights.length && V.overview(); const r = go(); await V.wait(.34); apply(e); flights.push(r); }
    }
    else if (e.type === 'zone' && (e.p === 0 || !skip)) { if (e.p === 0) { V.look(G.zones[e.z].t, .85); } Sound.zone(); banner(G.zones[e.z].name, `${who(e.p)} holds the theatre: +${G.zones[e.z].bonus} every turn`, c, 1500); await V.wait(e.p === 0 ? 1.5 : 1.1); }
    else if (e.type === 'out') { banner(`${who(e.p)} eliminated`, `Finished by ${who(e.by)}`, F(e.by).color, 1700); Sound.boom(1); await V.wait(1.5); }
  }
  if (S !== game || mode !== 'play') return; await V.wait(skip ? .1 : .5); if (S !== game || mode !== 'play') return; if (S.winner != null) return finish(); if (NET?.late?.turn === S.turn) S = NET.late; startTurn(); if (NET) { NET.late = null; if (NET.note && !queue.length) pactNote(NET.note); nextTurn(); }
}
function finish() {
  mode = 'over'; busy = false; push(); if (!NET) store.set('-save', null); keepReplay(); V.overview(); render(); const win = S.winner === 0, f = F(S.winner), c = counts(); win ? Sound.win() : Sound.lose();
  if (win) for (let i = 0; i < 9; i++) setTimeout(() => V.ring(V.anchor[S.players[0].hq], 8 + i * 5, f.color, 1.6), i * 260);
  const g = S; setTimeout(() => S !== g || mode !== 'over' || endSheet(), win ? 1900 : 1100);
}
function endSheet() {
  const win = S.winner === 0, f = F(S.winner), h = S.history, c = counts(), X = i => i / Math.max(1, h.length - 1) * 640, Y = v => 180 - v / Math.max(...h.flat(), 1) * 170;
  modal(`<h2 style="color:${f.color}">${win ? G.id === 'world' ? 'The world is yours' : `${G.name} is yours` : `${esc(who(S.winner))} wins`}</h2><p>${win ? `You hold ${c[0]} of ${G.N} territories after ${S.turn - 1} ${S.turn === 2 ? 'turn' : 'turns'}.` : c[0] ? `They hold ${c[S.winner]} territories to your ${c[0]}.` : 'Your last territory has fallen.'}</p>
<div class="nums">${[['taken', 'territories captured'], ['killed', 'armies destroyed'], ['lost', 'armies lost']].map(([k, l]) => `<div><b>${S.players[0].stats[k]}</b><span>${l}</span></div>`).join('')}<div><b>${S.turn - 1}</b><span>${S.turn === 2 ? 'turn' : 'turns'}</span></div></div>
<svg id="chart" viewBox="0 0 640 184" preserveAspectRatio="none" role="img" aria-label="Territories held by each faction over time">${S.players.map((_, p) => `<polyline fill="none" stroke="${F(p).color}" stroke-width="${p ? 2.5 : 5}" vector-effect="non-scaling-stroke" points="${h.map((r, i) => X(i).toFixed(1) + ',' + Y(r[p]).toFixed(1)).join(' ')}"/>`).join('')}</svg><p class="credit">Territories held, turn by turn. Your line is the thick one.</p>
<div class="acts">${NET ? NET.host ? '<button class="go" id="f-new">Play again</button>' : '<p>The host can start another match.</p>' : '<button class="go" id="f-new">New campaign</button>'}${S.log?.length > 1 ? '<button id="f-rep">Watch replay</button><button id="f-share">Share replay</button>' : ''}<button id="f-map">Look at the map</button><button id="f-title">Main menu</button></div>`);
  if ($('f-new')) $('f-new').onclick = () => { if (NET) return Net.send({t: 'again'}); $('modal').hidden = true; toTitle(); toSetup(); }; $('f-map').onclick = closeModal; $('f-title').onclick = toTitle;
  if ($('f-rep')) { const rep = G.record(S); $('f-rep').onclick = () => { const was = S; startReplay(rep, () => { S = was; mode = 'over'; paint(S.players[0].f); push(); V.overview(); render(); endSheet(); }); }; $('f-share').onclick = e => share(rep, e.target); }
}

// ---------- replays
let R = null; const STEP = 1700; // ms a turn takes at normal speed
const reps = () => { const l = store.get('-replays', []); return Array.isArray(l) ? l.filter(x => x?.rep && Object.hasOwn(MAPS, x.rep.map)) : []; };
function keepReplay() { if (!(S.log?.length > 1)) return; const rep = G.record(S), key = JSON.stringify(rep.log.at(-1)), old = reps(); if (old[0] && JSON.stringify(old[0].rep.log.at(-1)) === key) return; store.set('-replays', [{at: Date.now(), won: S.winner === 0, rep}, ...old].slice(0, 6)); }
const badLink = () => { history.replaceState(null, '', location.pathname); banner('That replay link does not work', 'Ask for a new one. It may have been cut short.', 'var(--bad)', 3600); };
function listReplays() {
  const l = reps(); modal(`<h2>Replays</h2>${l.length ? `<div class="reps">${l.map((x, i) => { const w = x.rep.players[x.rep.winner], f = FACTIONS[w.f]; return `<div class="rep" style="--c:${f.color}"><img src="${MAPS[x.rep.map].dir}/thumb.jpg" alt=""><div><b>${x.won ? 'You won' : `${esc(w.name || f.name)} won`}</b><small>${MAPS[x.rep.map].name}, ${x.rep.log.length - 1} turns, ${new Date(x.at).toLocaleDateString(undefined, {day: 'numeric', month: 'short'})}</small></div><button data-s="${i}">Share</button><button data-w="${i}">Watch</button></div>`; }).join('')}</div>` : '<p>Finish a match and it appears here.</p>'}<p class="credit">Your last six matches, kept in this browser.</p><div class="acts"><button data-x class="go">Done</button></div>`);
  $('sheet').querySelectorAll('[data-w]').forEach(b => b.onclick = () => startReplay(l[b.dataset.w].rep, () => { toTitle(); listReplays(); })); $('sheet').querySelectorAll('[data-s]').forEach(b => b.onclick = () => share(l[b.dataset.s].rep, b));
}
async function share(rep, b) {
  const was = b.textContent, link = location.origin + location.pathname + '#replay=' + await Replay.encode(rep), names = rep.players.some(q => q.name); Sound.click();
  try { await navigator.clipboard.writeText(link); b.textContent = 'Link copied'; setTimeout(() => b.isConnected && (b.textContent = was), 2500); if (names) flashHint('The link shows the names players used.'); }
  catch { let i = $('share-link'); if (!i) { i = document.createElement('input'); i.id = 'share-link'; i.readOnly = true; i.setAttribute('aria-label', 'Replay link'); $('modal').hidden ? modal('<h2>Share replay</h2><p>Copy this link.</p><div class="acts"><button data-x class="go">Done</button></div>') : 0; $('sheet').querySelector('.acts').before(i); } i.value = link; i.select(); }
}
async function startReplay(rep, back) {
  rep = board(rep.map)?.checkReplay(rep); if (!rep) return badLink(); $('modal').hidden = true; try { await loadMap(rep.map); } catch { return banner('That map did not load', 'Check your connection, then try again', 'var(--bad)', 3000); }
  clearInterval(fly); stopReplay(); R = {rep, back, k: 0, playing: false, speed: 1, timers: []}; mode = 'replay'; ord = blank(); hist = []; sel = dst = -1; op = null; busy = false;
  S = {v: 1, turn: 1, diff: 'veteran', goal: rep.goal, fog: false, winner: rep.winner, players: rep.players.map(q => ({...q, human: false, alive: true, intel: 0, stats: {}})), history: []};
  paint(S.players[0].f); V.cinematic(null); V.setOrders([]); V.view.sel = -1; V.view.targets = new Set(); V.view.fort = new Set(); show('hud'); $('cmd').innerHTML = ''; seek(0); V.overview(); play2(true);
}
function stopReplay() { if (!R) return; R.timers.forEach(clearTimeout); R = null; $('cmd').className = ''; $('cmd').innerHTML = ''; $('banner').classList.remove('on'); V.view.sel = -1; if (isReplay()) history.replaceState(null, '', location.pathname); }
function leaveReplay() { const b = R?.back; stopReplay(); b?.(); }
const ownersAt = k => [...R.rep.log[k].o].map(c => c === '.' ? -1 : +c), later = (fn, ms) => { const me = R; R.timers.push(setTimeout(() => R === me && fn(), ms)); };
function seek(k) { R.timers.forEach(clearTimeout); R.timers = []; R.k = Math.max(0, Math.min(R.rep.log.length - 1, k)); S.owner = ownersAt(R.k); S.army = R.rep.log[R.k].a.slice(); S.turn = R.k + 1; alive(); push(); render(); }
const alive = () => S.players.forEach((q, p) => q.alive = S.owner.includes(p));
// One turn: columns drive in from where the attack must have come from, a few at a time, then the board settles on the recorded state.
function step() {
  if (R.k >= R.rep.log.length - 1) return play2(false); const from = ownersAt(R.k), to = ownersAt(R.k + 1), next = R.rep.log[R.k + 1], ms = STEP / R.speed, took = to.flatMap((o, t) => o !== from[t] ? [t] : []).sort((a, b) => to[a] - to[b]); R.k++; S.turn = R.k + 1; render();
  took.forEach((t, i) => later(() => { const src = G.nb[t].find(j => from[j] === to[t]); if (src != null && R.speed < 4) V.march(src, t, next.a[t] + 1, F(to[t]).color, .5); later(() => { S.owner[t] = to[t]; S.army[t] = next.a[t]; V.pop(t); V.ring(V.anchor[t], 4, F(to[t]).color, .9); push(); if (R.speed < 4 && i % 3 === 0) Sound.boom(.18); }, R.speed < 4 ? 380 / R.speed : 0); }, ms * .6 * i / Math.max(1, took.length)));
  for (const e of next.e) if (e[0] === 'h' && R.speed < 4) later(() => V.ring(V.anchor[e[3]], 12, F(e[1]).color, 1.6), ms * .5);
  later(() => { S.owner = to; S.army = next.a.slice(); alive(); push(); render(); if (R.k === R.rep.log.length - 1) { play2(false); banner(`${who(S.winner)} won`, `${G.counts(S)[S.winner]} of ${G.N} territories after ${R.k} ${R.k === 1 ? 'turn' : 'turns'}`, F(S.winner).color, 2600); Sound.zone(); } else if (R.playing) step(); }, ms);
}
function play2(on) { if (on && R.k >= R.rep.log.length - 1) seek(0); R.playing = on; if (on) { seek(R.k); later(step, 500 / R.speed); } render(); }
function caption() {
  const x = R.rep.log[R.k], c = [...x.o].reduce((n, o) => (o !== '.' && n[+o]++, n), S.players.map(() => 0)), top = c.indexOf(Math.max(...c)), say = {h: e => `${who(e[1])} took ${who(e[2])}'s headquarters at ${name(e[3])}`, x: e => `${who(e[2])} knocked out ${who(e[1])}`, z: e => `${who(e[1])} holds all of ${G.zones[e[2]].name}`};
  if (!R.k) return 'Everyone has chosen their three territories.'; const e = ['x', 'h', 'z'].flatMap(k => x.e.filter(e => e[0] === k)).slice(0, 2).map(e => say[e[0]](e)); return (e.length ? e.join('. ') : `${who(top)} leads with ${c[top]} territories`) + '.';
}
function replayBar() {
  const cmd = $('cmd'), L = R.rep.log.length - 1; cmd.hidden = false;
  if (!$('r-at')) {
    // The scrubber is the match itself: each side's share of the map, stacked, turn by turn.
    const rows = R.rep.log.map(x => { const n = S.players.map(() => 0); for (const o of x.o) if (o !== '.') n[+o]++; return n; }), X = i => (i / Math.max(1, L) * 1000).toFixed(1), Y = n => (100 - n / G.N * 100).toFixed(1); let low = rows.map(() => 0);
    const areas = S.players.map((_, p) => { const up = low.map((v, i) => v + rows[i][p]), d = up.map((v, i) => X(i) + ',' + Y(v)).join(' ') + ' ' + low.map((v, i) => X(i) + ',' + Y(v)).reverse().join(' '); low = up; return `<polygon data-p="${p}" points="${d}"/>`; }).join('');
    cmd.className = 'replay'; cmd.innerHTML = `<button id="r-play"></button><div class="time"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${areas}</svg><input type="range" id="r-at" min="0" max="${L}" step="1" aria-label="Turn"></div><button id="r-speed" title="Speed"></button><button id="r-share" aria-label="Copy replay link" title="Copy replay link">${icon('i-link')}</button><button class="go" id="r-done">Done</button>`;
    $('r-play').onclick = () => { Sound.click(); play2(!R.playing); }; $('r-at').oninput = e => { R.playing = false; seek(+e.target.value); }; $('r-speed').onclick = () => { Sound.click(); R.speed = {1: 2, 2: 4, 4: 1}[R.speed]; render(); }; $('r-done').onclick = leaveReplay;
    $('r-share').onclick = async () => { const link = location.origin + location.pathname + '#replay=' + await Replay.encode(R.rep); try { await navigator.clipboard.writeText(link); flashHint(R.rep.players.some(q => q.name) ? 'Link copied. It shows the names players used.' : 'Link copied. Anyone who opens it can watch.'); } catch { share(R.rep, $('r-share')); } };
  }
  cmd.querySelectorAll('polygon').forEach(a => a.setAttribute('fill', F(+a.dataset.p).color));
  $('r-play').innerHTML = icon(R.playing ? 'i-pause' : 'i-play'); $('r-play').setAttribute('aria-label', R.playing ? 'Pause' : 'Play'); $('r-speed').textContent = R.speed + '×'; $('r-speed').setAttribute('aria-label', `Speed ${R.speed} times`); $('r-at').value = R.k; $('r-at').setAttribute('aria-valuetext', `Turn ${R.k + 1}`); cmd.querySelector('.time').style.setProperty('--at', R.k / Math.max(1, L) * 100 + '%');
}
function replayKey(k, e) { if (k === ' ' && !e.target.matches('button')) { e.preventDefault(); play2(!R.playing); return true; } if (k === 'arrowleft' || k === 'arrowright') { R.playing = false; seek(R.k + (k === 'arrowleft' ? -1 : 1)); return true; } return k === 'z' || k === 'enter' || k === ' '; }

// ---------- hud
function render() {
  if (!S) return; const f = F(0), c = counts(), goal = G.goalCount(S), L = mode === 'plan' ? left() : 0, plan = mode === 'plan';
  $('me').innerHTML = `${icon('e-' + f.id)}<div><b>${esc(who(0))}</b><span>${mode === 'replay' ? `Replay, turn ${R.k + 1} of ${R.rep.log.length}` : mode === 'hq' ? G.settled(S, 0) ? 'Ready' : `Territory ${G.counts(S)[0] + 1} of ${G.PICKS}` : `Turn ${shown}, need ${goal} to win`}</span></div>`;
  $('standings').hidden = mode === 'hq' && !NET; $('standings').innerHTML = S.players.map((_, p) => [c[p], p]).sort((a, b) => b[0] - a[0]).map(([n, p]) => `<div class="st ${n || mode === 'hq' ? '' : 'dead'} ${NET && !NET.on[p] ? 'off' : ''}" style="--c:${F(p).color}" title="${esc(who(p))}: ${n} territories${NET && S.players[p].name ? NET.on[p] ? '' : ', offline' : ''}">${icon('e-' + F(p).id)}${NET && S.players[p].name ? `<em>${esc(p ? S.players[p].name : 'You')}</em>` : ''}${p && G.allied(S, 0, p) ? '<span class="ally">Ally</span>' : ''}${n}${NET && S.players[p].name && (n || mode === 'hq') ? `<span class="tick ${NET.ready[p] ? 'on' : ''}" title="${NET.ready[p] ? 'Ready' : 'Still planning'}"></span>` : ''}<i><b style="width:${Math.min(100, n / goal * 100)}%"></b></i></div>`).join('');
  renderOrders(plan); renderIntel(plan); if (NET && chat.open) drawPact();
  const wait = NET ? S.players.flatMap((q, i) => i && q.name && q.alive && NET.on[i] && !NET.ready[i] ? [q.name] : []) : [], waitFor = wait.length ? `Waiting for ${wait.length > 2 ? `${wait.length} players` : wait.join(' and ')}.` : 'Waiting for the turn to resolve.';
  $('hint').classList.toggle('flash', mode === 'replay'); $('hint').textContent = mode === 'replay' ? caption() : mode === 'hq' && G.settled(S, 0) || mode === 'sent' ? waitFor : mode === 'watch' ? 'You are out of the war. Keep watching, or leave from the menu.' : mode === 'hq' ? S.players[0].hq < 0 ? 'Pick your headquarters. It starts with 6 armies.' : `Pick ${G.PICKS - G.counts(S)[0]} more, anywhere on the map. Click a pick to undo it.` : mode === 'over' ? `${who(S.winner)} won the war.` : !plan ? '' : op === 'strike' ? 'Pick an enemy territory next to yours.' : op === 'fortify' ? 'Pick one of your territories to fortify.' : op === 'airlift' ? (sel >= 0 && S.owner[sel] === 0 ? 'Now pick where they land.' : 'Pick the territory to fly armies from.') : L > 0 ? `Click your territories to deploy ${L} more.` : dst >= 0 ? 'Set how many go, or click another territory.' : sel >= 0 && S.owner[sel] === 0 ? 'Click a neighbour to attack it or move there.' : ord.moves.length ? 'Give more orders, or execute the turn.' : 'Click one of your territories to give it orders.';
  if (mode === 'replay') return replayBar();
  const cmd = $('cmd'); cmd.className = ''; cmd.hidden = mode === 'wait' || mode === 'hq' && !NET?.end || mode === 'watch' && !NET; const clock = NET?.end ? '<div class="pool t"><b id="clock"></b><span>left</span></div>' : '';
  if (mode === 'hq') { cmd.innerHTML = clock; tick(); return; }
  if (mode === 'watch') { cmd.innerHTML = clock + '<button class="go" id="c-menu">Leave match</button>'; $('c-menu').onclick = toTitle; tick(); return; }
  if (mode === 'sent') { cmd.innerHTML = clock + '<div class="pool"><span>Orders sent</span></div><button class="go" id="c-edit">Change orders</button>'; $('c-edit').onclick = () => { if (!Net.send({t: 'unready', turn: S.turn})) return; Sound.click(); mode = 'plan'; render(); }; tick(); return; }
  if (mode === 'play') { cmd.innerHTML = `<div class="pool"><span>All sides are moving</span></div><button class="go" id="c-skip">Skip ahead</button>`; $('c-skip').onclick = () => { skip = true; V.setSpeed(12); setTimeout(() => V.setSpeed(prefs.ui.pace), 1500); }; return; }
  if (mode === 'over') { cmd.innerHTML = `<button id="c-res">Results</button><button class="go" id="c-menu">Main menu</button>`; $('c-res').onclick = endSheet; $('c-menu').onclick = toTitle; return; }
  if (!plan) return; const I = intelLeft(), inc = G.income(S, 0);
  cmd.innerHTML = clock + `<div class="pool" title="Base ${inc.base}, land ${inc.land}, theatres ${inc.zones}, headquarters ${inc.hq}${inc.perk ? `, ${f.perk.toLowerCase()} ${inc.perk}` : ''}"><b>${L}</b><span>to<br>deploy</span></div><div class="pool in" title="Intel: ${I} of ${MAX_INTEL}"><b>${I}</b><span>intel</span><div class="meter">${Array.from({length: MAX_INTEL}, (_, i) => `<i class="${i < I ? 'on' : ''}"></i>`).join('')}</div></div>
${Object.entries(OPS).map(([k, o]) => { const cost = G.opCost(S, 0, k); return `<button class="op ${op === k ? 'on' : ''}" data-op="${k}" title="${o.text} Costs ${cost} intel." aria-label="${o.name}, costs ${cost} intel" ${I < cost && op !== k ? 'disabled' : ''}>${icon('i-' + k)}${o.name}<span class="cost">${'<i></i>'.repeat(cost)}</span></button>`; }).join('')}<button class="go" id="c-go">Execute</button>`;
  cmd.querySelectorAll('[data-op]').forEach(b => b.onclick = () => { Sound.click(); op = op === b.dataset.op ? null : b.dataset.op; setSel(-1); render(); }); $('c-go').onclick = () => { if (left() > 0 && !render.warned) { render.warned = true; Sound.no(); return flashHint(`${left()} armies are not deployed. Press Execute again to send them to your weakest front.`); } render.warned = false; execute(); };
}
function renderOrders(plan) {
  const host = $('orders'); if (!plan || !(ord.moves.length + ord.ops.length)) { host.innerHTML = ''; return; } const rows = [...ord.ops.map(o => ({o, op: true})), ...ord.moves.map(o => ({o}))];
  host.innerHTML = `<h3>Orders <span>${rows.length}</span></h3>` + rows.map(({o, op}, i) => { const l = op ? OPS[o.kind].name + (o.kind === 'airlift' ? ` from ${name(o.from)}` : '') : S.owner[o.to] === 0 ? `Move from ${name(o.from)}` : `Attack from ${name(o.from)}`; return `<div class="ord ${!op && o.from === sel && o.to === dst ? 'on' : ''}" data-i="${i}"><div>${name(o.to)}<small>${l}</small></div><b>${o.n || ''}</b><button aria-label="Cancel order" data-x="${i}">${icon('i-x')}</button></div>`; }).join('');
  host.querySelectorAll('.ord').forEach(el => el.onclick = e => { const {o, op} = rows[el.dataset.i]; if (e.target.closest('[data-x]')) { if (op) { ord.ops = ord.ops.filter(k => k !== o); trim(); } else ord.moves = ord.moves.filter(k => k !== o); hist = hist.filter(h => h.m !== o && h.o !== o); Sound.click(); setSel(-1); return changed(); } setSel(o.from ?? o.to, o.from != null ? o.to : -1); V.look([o.from ?? o.to, o.to]); render(); });
}
function renderIntel(plan) {
  const host = $('intel'), t = dst >= 0 ? dst : sel >= 0 ? sel : -1; host.classList.toggle('peek', mode === 'hq'); if (t < 0 || mode === 'hq' && V.view.hover < 0) { host.innerHTML = ''; return; }
  const o = S.owner[t], vis = V.view.vis[t], z = G.zones[G.zoneOf[t]], col = o < 0 || !vis ? '#b4bcb6' : F(o).color, m = dst >= 0 && (ord.moves.find(m => m.from === sel && m.to === dst) || ord.ops.find(k => k.kind === 'airlift' && k.from === sel && k.to === dst)), hq = S.players.findIndex(q => q.hq === t); host.style.setProperty('--c', col); let act = '';
  if (plan && m) { const max = m.kind ? garrison(sel) + m.n - 1 - ord.moves.reduce((n, k) => n + (k.from === sel ? k.n : 0), 0) : free(sel, m); act = `<div id="fc"></div><label><span class="row"><span>From ${name(sel)}</span><b id="amt"></b></span><input type="range" id="rng" min="1" max="${Math.max(1, max)}" value="${m.n}" aria-label="Armies to send"></label>`; }
  else if (plan && o === 0 && (L0() > 0 || ord.deploy[t])) act = `<div class="stepper"><button data-n="-1" aria-label="Remove one">−1</button><button data-n="1">+1</button><button data-n="5">+5</button><button data-n="999">All</button></div>`;
  host.innerHTML = `<header><h3>${name(t)}</h3><p>${!vis ? 'Unknown' : o < 0 ? 'Neutral' : S.players[o].name ? esc(who(o)) : F(o).name}${o > 0 && vis && G.allied(S, 0, o) ? ', your ally' : ''}${hq >= 0 && vis ? ', headquarters' : ''}</p></header><div class="body">${act}${m && o !== 0 ? '' : `<div class="row"><span>Garrison</span><b>${!vis ? 'Unknown' : o === 0 ? garrison(t) + arriving(t) : S.army[t]}</b></div>`}<div class="row wide"><span>${G.terrain[t].name}</span><b>${G.defence(S, t) > 1 ? `Defends ${Math.round(G.defence(S, t) * 100 - 100)}% better` : 'No defence bonus'}</b></div><div class="wide"><div class="row"><span>${z.name}</span><b>+${z.bonus} a turn</b></div><div class="pips">${z.t.map(i => S.owner[i]).map((p, i) => V.view.vis[z.t[i]] ? p : -1).sort((a, b) => (a < 0) - (b < 0) || a - b).map(p => `<i style="${p < 0 ? '' : `background:${F(p).color}`}"></i>`).join('')}</div></div></div>`;
  host.querySelectorAll('[data-n]').forEach(b => b.onclick = () => deploy(t, +b.dataset.n));
  const r = $('rng'); if (r) { const draw = () => { $('amt').textContent = `${m.n} of ${r.max}`; r.style.setProperty('--v', (r.max > 1 ? (m.n - 1) / (r.max - 1) * 100 : 100) + '%'); const x = $('fc'); if (o === 0 || m.kind) { x.innerHTML = `<p class="fc"><strong>${m.n} on the way</strong>${m.kind ? 'By air, before any attack lands.' : 'They arrive when orders execute.'}</p>`; return; } if (!vis) { x.innerHTML = '<p class="fc no"><strong>No forecast</strong>You can\'t see this garrison.</p>'; return; } const k = forecast(m); if (k.taken) { x.innerHTML = '<p class="fc"><strong>Moves in behind</strong>An earlier order should already have taken it.</p>'; return; } const need = G.needed(S, 0, m.from, m.to, k.g); x.innerHTML = `<div class="duel"><span>${m.n}</span><i><b style="width:${m.n / (m.n + k.g) * 100}%;background:${F(0).color}"></b><b style="flex:1;background:${col}"></b></i><span>${k.g}</span></div><p class="fc ${k.win ? '' : 'no'}" style="margin-top:10px"><strong>${k.win ? 'Captured' : 'Attack fails'}</strong>${k.win ? `${k.left} ${k.left === 1 ? 'army survives' : 'armies survive'}.` : `Needs ${need}. You would lose ${k.loss} and destroy ${k.kill}.`}</p>`; }; r.oninput = () => { m.n = +r.value; draw(); refreshOrders(); }; r.onchange = () => { trim(); save(); renderOrders(true); }; draw(); }
}
const L0 = () => left();
function tick() { const c = $('clock'); if (!c || !NET?.end) return; const s = Math.max(0, Math.ceil((NET.end - performance.now()) / 1000)); c.textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; c.classList.toggle('hot', s <= 10); }
setInterval(tick, 250);

// ---------- online
const CODE = /^[A-HJ-NP-Z2-9]{5}$/, nick = $('nick'), codeIn = $('code'); nick.value = store.get('-nick', '');
const say = m => $('join-msg').textContent = m || '';
function toOnline(msg) { mode = 'online'; show('online'); $('join').hidden = false; $('lobby').hidden = true; $('online-h').textContent = 'Play with friends'; say(msg); }
function setInfo(m) { setPact(m); Object.assign(NET, {ready: m.ready, on: m.on, host: m.host, end: m.left == null ? 0 : (m.at ?? performance.now()) + m.left}); }
function leaveNet() { NET = null; held = null; clearTimeout(warm); resetChat(); queue = []; clearTimeout(draftT); $('lost').hidden = true; Net.leave(); store.set('-room', null); if (location.hash.startsWith('#join-')) history.replaceState(null, '', location.pathname); }
function connect(code) {
  code = code.trim().toUpperCase(); if (!nick.value.trim()) { nick.focus(); return say('Enter a name so your friends know who you are.'); } if (!CODE.test(code)) { codeIn.focus(); return say('Room codes have five letters or numbers.'); }
  store.set('-nick', nick.value.trim()); store.set('-room', code); say('Connecting'); queue = []; NET = {code, ready: [], on: [], host: false, end: 0};
  Net.connect(code, nick.value.trim(), {online: ok => { if (NET) $('lost').hidden = ok || !NET.in; }, fatal: m => { const was = S; NET = null; resetChat(); queue = []; $('lost').hidden = true; store.set('-room', null); if (was) toTitle(); toOnline(m); }, message: onMessage});
}
let held = null; // messages wait here while the match's map loads
function onMessage(m) {
  if (!NET) return; m.at ??= performance.now(); if (held) return void held.push(m);
  const need = m.state && (m.state.map ?? 'world'); if (need && need !== V.map.id && Object.hasOwn(MAPS, need)) { const mine = NET, q = held = [m]; const flush = () => { if (held === q) held = null; if (NET === mine) q.forEach(onMessage); }; loadMap(need).then(flush, () => { held = null; if (NET !== mine) return; toTitle(); toOnline('The map did not load. Check your connection, then join again.'); }); return; } NET.in = true; roster(m.people);
  if (m.t === 'lobby') return lobby(m);
  if (m.t === 'chat') return hear(m);
  if (m.t === 'pact') { setPact(m); if (m.note) pactNote(m.note); return; }
  if (m.t === 'error') { Sound.no(); if (m.of === 'chat') return refused(m.msg); if (m.of === 'pact') return chat.open ? say2(m.msg) : flashHint(m.msg); return S ? flashHint(m.msg) : banner(m.msg, '', '#ff6a4d'); }
  if (m.t === 'status') { if (S && m.turn === (queue.at(-1)?.state ?? S).turn) { setInfo(m); if (mode === 'plan' && m.ready[0]) { mode = 'sent'; setSel(-1); } if (['hq', 'plan', 'sent', 'watch'].includes(mode) && !dragging()) render(); } return; }
  if (m.t === 'turn') { queue.push(m); setInfo(m); if (mode === 'play') $('c-skip')?.click(); else nextTurn(); return; }
  if (m.t === 'state') {
    if (mode === 'replay' && m.phase === 'over') return setInfo(m); if (mode === 'replay') stopReplay();
    if (S && mode === 'play' && S.turn === m.state.turn) { setInfo(m); NET.late = m.state; if (m.note) pactNote(m.note); return; } // reconnected, or an alliance changed, while the turn plays out
    if (S && S.turn === m.state.turn && m.phase === 'plan' && (mode === 'plan' || mode === 'sent')) return refresh(m);
    const fresh = !S, before = mode, same = S?.turn === m.state.turn; queue = []; clearInterval(fly); S = m.state; setInfo(m); paint(S.players[0].f); V.cinematic(null); if (fresh || m.phase !== 'over') $('modal').hidden = true; show('hud');
    if (m.phase === 'over') return finish();
    if (m.phase === 'hq') { mode = 'hq'; push(); V.view.vis.fill(true); if (before !== 'hq') { V.overview(); banner('Choose three territories', 'First come, first served', F(0).color, 2400); Sound.turn(); } const now = S.owner.flatMap((o, i) => o === 0 ? [i] : []); if (before === 'hq') for (const i of now) if (!NET.picks?.includes(i)) { V.ring(V.anchor[i], 7, F(0).color); Sound.boom(.6); } NET.picks = now; return render(); }
    if (same && before === 'plan') m.ord = ord; hist = []; ord = m.ord; startTurn(same && before !== 'hq'); if (m.ready[0] && mode === 'plan') { mode = 'sent'; render(); } else if (same) save();
  }
}
// New facts about the turn being planned: keep the camera and the orders, minus attacks on a new ally.
function refresh(m) {
  S = m.state; setInfo(m); const ok = o => o.kind === 'airlift' || o.kind === 'fortify' || !G.allied(S, 0, S.owner[o.to]), n = ord.moves.length + ord.ops.length; ord.moves = ord.moves.filter(ok); ord.ops = ord.ops.filter(ok); hist = hist.filter(h => ok(h.m || h.o || {to: h.t}));
  mode = m.ready[0] ? 'sent' : 'plan'; if (dst >= 0 && G.allied(S, 0, S.owner[dst]) || mode === 'sent') setSel(-1); else setSel(sel, dst); push(); refreshOrders(); save(); render(); if (m.note) pactNote(m.note); if (n > ord.moves.length + ord.ops.length) flashHint('Attacks on your new ally were cancelled.');
}
const dragging = () => document.activeElement?.id === 'rng' && document.activeElement.matches(':active');
function nextTurn() { if (!NET || mode === 'play' || !queue.length) return; const m = queue.shift(); NET.note = m.note; NET.late = null; const o0 = S.owner.slice(), a0 = S.army.slice(); S = m.state; if (mode === 'plan') flashHint('Time is up.'); play(m.ev, o0, a0); }
let warm; // fetch the chosen map while people are still in the lobby
function lobby(m) {
  if (mode === 'replay') stopReplay();
  if (S) { V.view.show = false; V.view.sel = -1; V.setOrders([]); S = null; $('modal').hidden = true; const n = NET; NET = null; toTitle(); NET = n; } mode = 'online'; show('online'); $('join').hidden = true; $('lobby').hidden = false; $('online-h').textContent = m.host ? 'Your room' : 'Waiting for the host to start'; $('room-code').textContent = m.code; if (location.hash !== '#join-' + m.code) history.replaceState(null, '', '#join-' + m.code);
  const mine = m.seats.find(q => q.you); if (mine) paint(mine.f);
  $('seats').innerHTML = FACTIONS.map((f, i) => { const q = m.seats.find(q => q.f === i), t = q ? [q.you && 'You', q.host && 'Host', !q.on && 'Offline'].filter(Boolean).join(', ') : ''; return `<button class="fac ${q && !q.you ? 'held' : ''} ${q && !q.on ? 'off' : ''}" ${q ? 'disabled' : ''} ${q?.you ? 'aria-checked="true" style="opacity:1;' : 'style="'}--c:${f.color}">${icon('e-' + f.id)}${q ? `<div class="who">${esc(q.name)}<small>${t}</small></div>` : ''}<h3>${f.name.replace(' ', '<br>')}</h3><p><b>${f.perk}</b>${f.text}</p></button>`; }).join('');
  [...$('seats').children].forEach((b, i) => b.onclick = () => { Sound.deploy(); Net.send({t: 'faction', f: i}); });
  const set = k => v => Net.send({t: 'opts', opts: {[k]: v}}), o = m.opts, n = m.seats.length; picker($('lo-maps'), () => o.map, set('map'), m.host); clearTimeout(warm); warm = setTimeout(() => NET && mode === 'online' && loadMap(o.map, true).catch(() => {}), 900); const  seg = (id, items, k) => { segs($(id), items, () => o[k], set(k)); $(id).querySelectorAll('button').forEach(b => b.disabled = !m.host); };
  seg('lo-ai', Array.from({length: 7 - n}, (_, i) => [i, i]).filter(([i]) => n + i > 1), 'ai'); seg('lo-diff', Object.entries(DIFF).map(([k, d]) => [k, d.name, d.text]), 'diff'); seg('lo-goal', [[45, '45%'], [60, '60%'], [100, 'Everything']], 'goal'); seg('lo-timer', [[60, '1 min'], [120, '2 min'], [300, '5 min'], [0, 'None']], 'timer'); seg('lo-fog', [[false, 'Off'], [true, 'On']], 'fog');
  $('btn-launch').hidden = !m.host; $('btn-launch').textContent = n < 2 ? 'Start against AI' : `Start with ${n} players`;
}
// ---------- chat
// Threads are keyed by the other person's id; 0 is the whole room.
const chat = {open: false, at: 0, unread: new Map(), list: [], people: [], you: 0, muted: new Set(), drafts: new Map(), sent: null, toast: 0, key: ''};
const thread = x => x.to == null ? 0 : x.id === chat.you ? x.to : x.id, person = id => chat.people.find(q => q.id === id), hint2 = () => chat.at ? `Message ${person(chat.at)?.name ?? 'player'} privately` : 'Message everyone';
const say2 = m => { $('say').placeholder = m; setTimeout(() => $('say').placeholder = hint2(), 3000); };
function resetChat() { Object.assign(chat, {open: false, at: 0, list: [], people: [], sent: null, key: ''}); chat.unread.clear(); chat.muted.clear(); chat.drafts.clear(); $('say').value = ''; $('toast').hidden = true; drawChat(); }
function openChat(v, focus = true) { if (v && !NET) return; chat.open = v; if (v) { chat.unread.delete(chat.at); $('toast').hidden = true; $('log').dataset.was = ''; } drawChat(); if (v && focus) $('say').focus({preventScroll: true}); else if (!v) document.activeElement?.blur?.(); }
// Each thread keeps its own unsent text, so a private message can't end up in front of everyone.
function openThread(id, focus = true) { if (id && !person(id)) id = 0; if (id !== chat.at) { chat.drafts.set(chat.at, $('say').value); chat.at = id; sure = 0; $('say').value = chat.drafts.get(id) || ''; } openChat(true, focus); }
function roster(list) { if (!list) return; const k = JSON.stringify(list); if (k === chat.key) return; chat.key = k; chat.people = list; if (chat.at && !person(chat.at)) { const o = chat.open; openThread(0, false); if (!o) openChat(false); } drawChat(); }
function refused(m) { Sound.no(); say2(m); const s = chat.sent; chat.sent = null; if (!s) return; if (s.to === chat.at) { if (!$('say').value) $('say').value = s.text; } else if (!chat.drafts.get(s.to)) chat.drafts.set(s.to, s.text); }
function hear(m) {
  chat.you = m.you; chat.list = m.all ? m.list : [...chat.list, ...m.list].slice(-240); if (!m.all && m.list.some(x => x.id === chat.you)) chat.sent = null;
  const x = m.all ? null : m.list.filter(x => x.id !== chat.you && !chat.muted.has(x.id)).at(-1);
  if (x) { const k = thread(x); Sound.message(); if (!chat.open || chat.at !== k) chat.unread.set(k, (chat.unread.get(k) || 0) + 1);
    if (!chat.open) { const t = $('toast'); t.style.setProperty('--c', FACTIONS[x.f].color); t.innerHTML = '<span><b></b> </span>'; t.querySelector('b').textContent = k ? `${x.name}, privately:` : x.name; t.firstChild.append(x.text); t.hidden = false; t.onclick = () => openThread(k); clearTimeout(chat.toast); chat.toast = setTimeout(() => t.hidden = true, 6000); } }
  drawChat();
}
// ---------- alliances: only the two players involved are told anything
function setPact(m) { if (m.pact === undefined) return; NET.pact = m.pact; NET.offers = m.offers; for (const id of m.offers.in) if (!chat.open && !chat.unread.get(id) && !chat.muted.has(id) && !NET.seen?.has(id)) chat.unread.set(id, 1); NET.seen = new Set(m.offers.in); if (S?.pacts && m.pact && S.pacts[0]) S.pacts[0].ends = m.pact.ends; drawChat(); }
function pactNote({kind, who: id}) {
  const n = person(id)?.name ?? 'A player', f = FACTIONS[person(id)?.f ?? 0].color; if (kind === 'offer' && chat.muted.has(id)) return; kind === 'allied' ? Sound.zone() : kind === 'broke' || kind === 'ended' ? Sound.no() : Sound.message();
  const t = {offer: [`${n} offers you an alliance`, 'Answer in their chat tab'], allied: [`Allied with ${n}`, S?.fog ? 'You share sight and cannot attack each other' : 'You cannot attack each other'], declined: [`${n} turned down your alliance`, ''], ending: ['Notice given', `Your alliance with ${n} holds through turn ${NET.pact?.ends}`], broke: [`${n} is ending your alliance`, `It holds through turn ${NET.pact?.ends}. After that they can attack.`], ended: [`Alliance with ${n} is over`, 'You can attack each other again'], twoleft: [`Alliance with ${n} is over`, 'Only two sides are left']}[kind];
  if (t) banner(t[0], t[1], f, 3400);
}
let sure = 0;
function drawPact() {
  const el = $('pact'), id = chat.at, o = person(id), seat = o && S ? S.players.findIndex((q, i) => i && q.name && q.f === o.f) : -1, on = NET && S && S.winner == null && seat > 0 && S.players[seat].alive && S.players[0].alive && mode !== 'hq'; el.hidden = !on; if (!on) return;
  const P = NET.pact, off = NET.offers || {in: [], out: []}, only = S.players.filter(q => q.alive).length < 3; let text, acts = [];
  if (P?.with === id) { if (P.ends) text = `Alliance ends after turn ${P.ends}`; else if (sure === id) { text = `End it? It still holds through turn ${S.turn + 1}.`; acts = [['break', 'End it', 1], ['keep', 'Keep']]; } else { text = S.fog ? 'Allied: shared sight, no attacks' : 'Allied: no attacks'; acts = [['sure', 'End alliance']]; } }
  else if (off.in.includes(id)) { text = P ? 'Offers an alliance, but you already have an ally' : 'Offers you an alliance'; acts = [...(P ? [] : [['accept', 'Accept', 1]]), ['decline', 'Decline']]; }
  else if (off.out.includes(id)) { text = 'Alliance offered'; acts = [['withdraw', 'Withdraw']]; }
  else if (P) text = 'You can only have one ally at a time'; else if (only) { el.hidden = true; return; } else { text = 'No alliance'; acts = [['offer', 'Offer alliance', 1]]; }
  const key = id + text; if (el.dataset.key === key) return; const had = el.contains(document.activeElement); el.dataset.key = key; el.innerHTML = '<span></span>' + acts.map(([k, l, y]) => `<button type="button" data-do="${k}" class="${y ? 'yes' : ''}">${l}</button>`).join(''); el.firstChild.textContent = text;
  el.querySelectorAll('button').forEach(b => b.onclick = () => { Sound.click(); const k = b.dataset.do; sure = k === 'sure' ? id : 0; if (k !== 'sure' && k !== 'keep') Net.send({t: 'pact', do: k, with: id}); drawPact(); }); if (had) el.querySelector('button')?.focus();
}
function mute(id) { if (chat.muted.has(id)) chat.muted.delete(id); else { chat.muted.add(id); chat.unread.delete(id); } drawChat(); }
function drawChat() {
  const total = [...chat.unread.values()].reduce((a, b) => a + b, 0), at = chat.at, other = person(at);
  $('chat').hidden = !chat.open; document.body.classList.toggle('chatting', chat.open); $('t-chat').hidden = !NET; for (const b of document.querySelectorAll('.chat-btn')) { const n = b.querySelector('b'); n.hidden = !total; n.textContent = Math.min(99, total); if (b.id === 't-chat') b.setAttribute('aria-label', total ? `Chat, ${total} unread` : 'Chat'); }
  if (!chat.open) return;
  const tabs = $('tabs'), others = chat.people.filter(q => q.id !== chat.you), html = [{id: 0, name: 'Everyone', on: true}, ...others].map(q => { const n = chat.unread.get(q.id) || 0; return `<button type="button" data-id="${+q.id}" aria-pressed="${q.id === at}" class="${q.on ? '' : 'off'}" title="${q.id ? `Private messages with ${esc(q.name)}${q.on ? '' : ', offline'}` : 'Everyone in the room'}" ${q.id ? `style="--c:${FACTIONS[q.f].color}"` : ''}><span>${esc(q.name)}</span>${n ? `<i>${Math.min(99, n)}</i>` : ''}</button>`; }).join('');
  tabs.hidden = !others.length; if (tabs.dataset.html !== html) { const f = tabs.contains(document.activeElement) ? document.activeElement.dataset.id : null; tabs.dataset.html = html; tabs.innerHTML = html; tabs.querySelectorAll('button').forEach(b => b.onclick = () => { Sound.click(); openThread(+b.dataset.id); }); if (f) tabs.querySelector(`[data-id="${f}"]`)?.focus(); tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({block: 'nearest', inline: 'nearest'}); }
  $('private').hidden = !at; if (at) { $('private').firstChild.textContent = other?.on ? `Only you and ${other.name} see this` : `${other?.name} is offline and gets this on return`; $('btn-mute').textContent = chat.muted.has(at) ? 'Unmute' : 'Mute'; $('btn-mute').onclick = () => mute(at); }
  $('chat').style.setProperty('--to', other ? FACTIONS[other.f].color : 'var(--fac)'); drawPact(); $('f-chat').style.setProperty('--to', at && other ? FACTIONS[other.f].color : ''); if (!at) $('f-chat').style.removeProperty('--to'); $('say').placeholder = hint2(); $('say').setAttribute('aria-label', hint2());
  const log = $('log'), end = log.scrollHeight - log.scrollTop - log.clientHeight < 40 || log.dataset.was !== at + '-', done = new Set(), note = t => { const p = document.createElement('p'); p.className = 'none'; p.textContent = t; log.append(p); }; log.innerHTML = '';
  const lines = chat.list.filter(x => thread(x) === at);
  for (const x of lines) {
    const mine = x.id === chat.you, off = chat.muted.has(x.id); if (off && done.has(x.id)) continue; done.add(x.id); const p = document.createElement('p'), link = !mine && !at && person(x.id), by = document.createElement(link ? 'button' : 'span'); by.className = 'by'; by.style.setProperty('--c', FACTIONS[x.f].color); by.textContent = mine ? 'You' : x.name;
    if (link) { by.type = 'button'; by.title = `Message ${x.name} privately`; by.setAttribute('aria-label', by.title); by.onclick = () => openThread(x.id); } if (off) p.className = 'none'; p.append(by, off ? 'is muted.' : x.text); log.append(p);
  }
  if (!lines.length) note(at ? 'No private messages yet.' : others.length ? 'No messages yet. Pick a name above to talk to one player in private.' : 'No messages yet. Everyone in the room can read what you send here.');
  log.dataset.was = at + '-'; if (end) log.scrollTop = log.scrollHeight;
}
for (const id of ['t-chat', 'lo-chat']) $(id).onclick = () => { Sound.click(); openChat(!chat.open); }; $('chat-x').onclick = () => openChat(false);
$('f-chat').onsubmit = e => { e.preventDefault(); const t = $('say').value.trim(); if (!t) return; if (!Net.send({t: 'chat', text: t, ...(chat.at ? {to: chat.at} : {})})) return $('lost').hidden = false; chat.sent = {to: chat.at, text: t}; $('say').value = ''; chat.drafts.delete(chat.at); $('say').focus(); };
$('say').onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') openChat(false); };
$('btn-online').onclick = () => { Sound.click(); toOnline(); if (!nick.value) nick.focus(); }; $('online-back').onclick = () => { Sound.click(); const inRoom = NET; toTitle(); if (inRoom) toOnline(); }; $('btn-launch').onclick = () => Net.send({t: 'start'});
$('f-join').onsubmit = e => { e.preventDefault(); connect(codeIn.value); }; $('f-create').onsubmit = async e => { e.preventDefault(); if (!nick.value.trim()) { nick.focus(); return say('Enter a name so your friends know who you are.'); } $('btn-create').disabled = true; say(''); try { connect(await Net.create()); } catch { say('Could not reach the server. Try again in a moment.'); } $('btn-create').disabled = false; };
$('btn-copy').onclick = async () => { const link = location.origin + location.pathname + '#join-' + NET.code; try { await navigator.clipboard.writeText(link); $('btn-copy').textContent = 'Copied'; } catch { $('btn-copy').textContent = link; } setTimeout(() => $('btn-copy').textContent = 'Copy invite link', 2500); };


// ---------- input
addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('modal').hidden) return closeModal(); if (mode === 'plan') { if (op || sel >= 0) { op = null; setSel(-1); render(); } else settings(); } else if (mode === 'setup') toTitle(); else if (mode === 'replay') leaveReplay(); return; } if (!S || !$('modal').hidden || e.target.matches('input') || e.ctrlKey && e.key !== 'z') return; const c = V.cam, s = c.td * .1, k = e.key.toLowerCase(); if (mode === 'replay' && replayKey(k, e)) return; if (k === 'arrowleft' || k === 'a') c.tx -= s; else if (k === 'arrowright' || k === 'd') c.tx += s; else if (k === 'arrowup' || k === 'w') c.tz -= s; else if (k === 'arrowdown' || k === 's') c.tz += s; else if (k === 'z') undo(); else if (k === 'enter' && NET && !e.target.matches('button')) { e.preventDefault(); openChat(true); } else if (k === ' ' && !e.target.matches('button')) { e.preventDefault(); (mode === 'play' ? $('c-skip') : $('c-go'))?.click(); } });

title.classList.remove('loading'); toTitle(); if (shared) startReplay(shared, toTitle); else if (isReplay()) badLink();
const invited = () => location.hash.match(/^#join-([A-Za-z0-9]{5})$/)?.[1];
Net.available().then(ok => { if (!ok || mode !== 'title') { $('btn-online').hidden = !ok; return; } $('btn-online').hidden = false; const code = invited(), last = store.get('-room', null); if (code) { codeIn.value = code.toUpperCase(); toOnline(); if (nick.value && last === code.toUpperCase()) connect(code); } });
addEventListener('hashchange', async () => { if (isReplay() && !NET && (!S || mode === 'replay')) { const rep = await linked(); if (NET || S && mode !== 'replay') return; if (!rep) return badLink(); if (S) toTitle(); return startReplay(rep, toTitle); } const c = invited(); if (c && !NET && !S) { codeIn.value = c.toUpperCase(); toOnline(); } });
const hot = window.claude?.hot; hot?.snapshot?.(() => S && !NET && mode === 'plan' ? {S, ord, map: G.id} : {}); hot?.ready?.(d => { if (d?.S) resume(d); });
})();
