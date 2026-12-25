/* The war table: terrain, sea, armies, effects and camera. window.Scene.create(canvas, overlay, G, map, onProgress) */
(function () {
const NOISE = 256;
const heightOf = m => Math.pow(m / 1000, .85) * .42, BASE = .5;

// Mesh files are large, so each loads only when its map is opened.
function loadMesh(MAP) {
  return new Promise((ok, no) => { const e = document.createElement('script'); e.src = MAP.dir + '/mesh.js'; e.onload = () => { e.remove(); const m = window.MESH64; window.MESH64 = null; m ? ok(m) : no(new Error('Could not load ' + e.src)); }; e.onerror = () => { e.remove(); no(new Error('Could not load ' + e.src)); }; document.head.append(e); }).then(b64 => {
    const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(); }).then(buf => {
    const b = new Uint8Array(buf), nv = MAP.verts, ni = MAP.idx; let at = 0;
    const col = n => { const a = new Int32Array(n); let p = 0; for (let i = 0; i < n; i++) { const z = b[at + i] | b[at + n + i] << 8 | b[at + 2 * n + i] << 16; p += (z >>> 1) ^ -(z & 1); a[i] = p; } at += 3 * n; return a; };
    return {x: col(nv), y: col(nv), e: col(nv), f: col(nv), i: col(ni)};
  });
}

function shaders(MAP) {
const world_ = MAP.id === 'world';
const COMMON = `
uniform sampler2D uMap,uField,uNoise; uniform vec4 uBlast[6]; uniform float uTime,uNight,uHaze; uniform vec3 uFog,uSunCol;
const vec2 MAPS=vec2(${MAP.W.toFixed(4)},${MAP.H.toFixed(4)}); uniform float uStyle;
vec3 styled(vec3 g,vec3 paper,vec3 ink){float l=dot(g,vec3(.3,.59,.11));return mix(ink,paper,smoothstep(.0,.42,l));}
vec3 lin(vec3 c){return c*c*(c*.3+.7);}
vec3 blasts(vec3 p){vec3 s=vec3(0.);for(int i=0;i<6;i++){float d=length(p.xz-uBlast[i].xy);s+=vec3(1.,.48,.16)*uBlast[i].w*exp(-d*d/(uBlast[i].z*uBlast[i].z));}return s;}
vec3 fogged(vec3 c,vec3 p){float d=length(p-cameraPosition);return mix(c,uFog,smoothstep(uHaze,uHaze*2.6,d)*.9);}`;

const landVert = `
attribute float tid; attribute float flag; uniform sampler2D uTerr; uniform float uCount;
varying vec2 vUv; varying vec3 vP; varying float vFlag; varying vec4 vA,vB;
void main(){ vec2 k=vec2((tid+.5)/uCount,0.); vA=texture2D(uTerr,k+vec2(0.,.25)); vB=texture2D(uTerr,k+vec2(0.,.75));
 vec3 p=position; vUv=vec2(p.x/${MAP.W.toFixed(4)}+.5,p.z/${MAP.H.toFixed(4)}+.5);
 if(flag>1.5) p.y=-.4; else p.y+=vB.x; vFlag=flag; vP=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const landFrag = COMMON + `
varying vec2 vUv; varying vec3 vP; varying float vFlag; varying vec4 vA,vB;
void main(){
 vec3 own=vA.rgb; float owned=vA.a, hot=vB.y, target=vB.z, vis=vB.w;
 vec3 c=lin(texture2D(uMap,vUv).rgb); vec3 f=texture2D(uField,vUv).rgb; float d=f.r*f.r*3.;
 float n=texture2D(uNoise,vUv*MAPS*.45).r; c*=.86+.28*n; if(uStyle>1.5) c=styled(c,vec3(.66,.56,.38),vec3(.16,.11,.06)); float L=dot(c,vec3(.3,.59,.11));
 vec3 g;
 if(vFlag>.5){ g=mix(vec3(.10,.085,.07),own*.32,owned)*(.35+.75*smoothstep(-.3,1.,vP.y))*(.8+.4*n); if(vFlag<1.4) g+=own*owned*.35; }
 else {
  own=mix(vec3(dot(own,vec3(.33))),own,.86); vec3 tint=own*(L*1.25+.02);
  g=mix(c*.80,mix(c*.7,tint,.60),owned);
  g=mix(g,vec3(L)*vec3(.84,.92,.95)*.86,(1.-owned)*.55);
  float aa=max(fwidth(d),.012);
  float line=1.-smoothstep(.035,.035+aa*1.5,d);
  g+=own*owned*(exp(-d*4.6)*.50+exp(-d*1.2)*.055);
  g=mix(g,mix(vec3(.75,.78,.74)*.42,own*1.15+.05,owned),line*.8);
  vec3 city=vec3(1.,.70,.36)*f.b*f.b*(1.6+.5*sin(uTime*.7+n*30.)); g+=city*uNight;
  g*=mix(vec3(1.),vec3(.62,.72,.92),uNight*.35)*uSunCol;
  float pulse=.5+.5*sin(uTime*4.);
  g+=mix(vec3(.9,.95,.9),own,owned*.6)*hot*(.07+.55*exp(-d*3.));
  float h=smoothstep(.42,.5,abs(fract((vP.x+vP.z)*.85-uTime*.5)-.5));
  g=mix(g,g*.75+vec3(1.,.30,.16)*(h*.20+exp(-d*3.4)*(.45+.45*pulse)),target);
 }
 g+=blasts(vP)*(L*2.2+.12);
 g=mix(vec3(dot(g,vec3(.33)))*vec3(.30,.36,.40),g,vis);
 gl_FragColor=vec4(fogged(g,vP),1.);
}`;
const seaFrag = COMMON + `
varying vec3 vP; uniform vec3 uSun;
void main(){
 vec2 uv=vP.xz/MAPS+.5; vec2 q=clamp(uv,.002,.998);
 vec3 c=lin(texture2D(uMap,q).rgb); vec3 f=texture2D(uField,q).rgb;
 vec2 o=max(max(-uv,uv-1.),0.)*MAPS; float out_=smoothstep(0.,9.,length(o));
 vec2 e=${world_ ? 'smoothstep(vec2(0.),vec2(.03,.05),min(uv,1.-uv))' : 'smoothstep(vec2(0.),vec2(15.),min(uv,1.-uv)*MAPS+(texture2D(uNoise,vP.xz*.013).r-.5)*7.)'}; vec3 deep=vec3(.004,.022,.032); c=mix(deep,c,e.x*e.y);
 float d=f.g*f.g*6.; if(length(o)>0.) d=6.;
 vec3 V=normalize(cameraPosition-vP); float dist=length(cameraPosition-vP);
 vec2 w=vP.xz; vec2 n=(texture2D(uNoise,w*.11+vec2(uTime*.010,uTime*.006)).rg+texture2D(uNoise,w*.043-vec2(uTime*.005,-.003*uTime)).gr-1.);
 n+=(texture2D(uNoise,w*.37+uTime*.014).rg-.5)*.7*smoothstep(90.,25.,dist);
 vec3 N=normalize(vec3(n.x*.2,1.,n.y*.2)); vec3 H=normalize(V+uSun);
 float fr=pow(1.-max(dot(N,V),0.),4.); float sp=pow(max(dot(N,H),0.),420.);
 if(uStyle>1.5) c=mix(vec3(.16,.23,.22),vec3(.30,.37,.33),smoothstep(0.,.10,dot(c,vec3(.33))));
 c*=.95+n.x*.35; c=mix(c,vec3(.10,.155,.17),fr*.75)+vec3(1.,.72,.46)*sp*.35*smoothstep(.75,.25,V.y)*uSunCol;
 vec2 so=vec2(-.45,-.5)/MAPS; float sh=1.-smoothstep(.0,.05,texture2D(uField,q+so).g); sh=max(sh,.6*(1.-smoothstep(0.,.05,texture2D(uField,q+so*1.8).g))); c*=1.-.6*sh*step(length(o),0.);
 float foam=smoothstep(.55,.95,sin(d*11.-uTime*.9+n.x*5.))*exp(-d*3.2)*.30; c+=vec3(.55,.75,.72)*foam*(1.-out_);
 vec2 gd=abs(fract(w/10.+.5)-.5)*10.; vec2 gw=fwidth(w)*.9; float gl=max(1.-smoothstep(0.,gw.x,gd.x),1.-smoothstep(0.,gw.y,gd.y)); c+=vec3(.22,.42,.42)*gl*.075*(1.-out_);
 c+=blasts(vP)*.35*(.6+n.y);
 gl_FragColor=vec4(fogged(c,vP),1.);
}`;

return {landVert, landFrag, seaFrag};
}

function models(T) {
  const paint = (g, v, m) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(v); g.setAttribute('color', new T.BufferAttribute(c, 3)); g.deleteAttribute('uv'); if (m) g.applyMatrix4(m); return g; };
  const at = (x, y, z, rx = 0, ry = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1));
  const box = (w, h, d, v, ...p) => paint(new T.BoxGeometry(w, h, d), v, at(...p));
  const cyl = (a, b, h, s, v, ...p) => paint(new T.CylinderGeometry(a, b, h, s), v, at(...p));
  const prism = (pts, d, v, m) => { const s = new T.Shape(pts.map(p => new T.Vector2(...p))), g = new T.ExtrudeGeometry(s, {depth: d, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 1}); g.translate(0, 0, -d / 2); return paint(g, v, m); };
  // everything faces +x
  const wheels = []; for (const z of [-.3, .3]) for (let i = 0; i < 5; i++) wheels.push(cyl(.085, .085, .15, 10, .16, -.42 + i * .21, .1, z, Math.PI / 2));
  const tank = T.mergeGeometries([
    prism([[-.6, .16], [-.52, .06], [.5, .06], [.62, .18], [.5, .24], [-.56, .24]], .14, .10, at(0, 0, -.3)), prism([[-.6, .16], [-.52, .06], [.5, .06], [.62, .18], [.5, .24], [-.56, .24]], .14, .10, at(0, 0, .3)), ...wheels,
    prism([[-.58, .2], [.44, .2], [.62, .27], [.34, .36], [-.56, .36]], .62, .95), box(.2, .05, .5, .45, -.42, .39, 0),
    prism([[-.34, .38], [.2, .38], [.3, .44], [.14, .55], [-.3, .56]], .40, 1.12), box(.16, .1, .34, .6, -.42, .47, 0),
    cyl(.034, .042, .72, 8, .5, .56, .475, 0, 0, 0, Math.PI / 2), cyl(.055, .055, .13, 8, .3, .9, .475, 0, 0, 0, Math.PI / 2), cyl(.08, .09, .06, 10, .7, -.12, .59, .09), cyl(.008, .008, .4, 4, .2, -.3, .75, -.13)]);
  const wing = (s, v) => prism([[.12, 0], [-.22, s], [-.4, s], [-.34, 0]], .025, v, at(0, 0, 0, Math.PI / 2));
  const jet = T.mergeGeometries([
    paint(new T.ConeGeometry(.1, .5, 8), 1, at(.72, 0, 0, 0, 0, -Math.PI / 2)), cyl(.1, .115, .95, 8, .95, 0, 0, 0, 0, 0, Math.PI / 2), wing(.72, .85), wing(-.72, .85),
    prism([[-.32, 0], [-.52, .3], [-.64, .3], [-.58, 0]], .02, .75, at(0, 0, 0, Math.PI / 2)), prism([[-.32, 0], [-.52, -.3], [-.64, -.3], [-.58, 0]], .02, .75, at(0, 0, 0, Math.PI / 2)),
    prism([[-.25, .05], [-.52, .36], [-.64, .36], [-.56, .05]], .02, .8, at(0, 0, .07, .25)), prism([[-.25, .05], [-.52, .36], [-.64, .36], [-.56, .05]], .02, .8, at(0, 0, -.07, -.25)),
    paint(new T.SphereGeometry(.09, 8, 6), .12, new T.Matrix4().makeScale(2.1, .9, .85).setPosition(.36, .085, 0)), cyl(.075, .06, .1, 8, .1, -.52, 0, .06, 0, 0, Math.PI / 2), cyl(.075, .06, .1, 8, .1, -.52, 0, -.06, 0, 0, Math.PI / 2)]);
  const lift = T.mergeGeometries([cyl(.15, .15, 1.2, 10, .9, 0, 0, 0, 0, 0, Math.PI / 2), paint(new T.SphereGeometry(.15, 10, 8), .9, new T.Matrix4().makeScale(1.5, 1, 1).setPosition(.6, 0, 0)), paint(new T.ConeGeometry(.15, .5, 10), .85, at(-.84, .04, 0, 0, 0, Math.PI / 2 + .15)),
    box(.26, .03, 2.1, .8, .12, .13, 0), box(.18, .03, .72, .8, -.92, .1, 0), prism([[-.8, .08], [-1.0, .46], [-1.12, .46], [-1.06, .08]], .03, 1), ...[-.7, -.36, .36, .7].map(z => cyl(.05, .05, .3, 8, .35, .2, .08, z, 0, 0, Math.PI / 2)), box(.16, .06, .1, .1, .66, .07, 0)]);
  const base = T.mergeGeometries([cyl(.92, 1.02, .16, 6, .35, 0, .08, 0), cyl(.8, .86, .08, 6, 1, 0, .2, 0), box(.62, .4, .5, .75, -.16, .42, -.08), box(.36, .2, .3, 1, -.24, .7, -.08), box(.3, .26, .3, .6, .4, .35, .3),
    cyl(.018, .035, 1.1, 5, .4, -.3, 1.3, -.1), cyl(.018, .03, .7, 5, .4, -.1, 1.05, -.2), box(.16, .015, .16, .5, -.3, 1.45, -.1), ...[0, 1, 2, 3, 4, 5].map(i => box(.1, .22, .1, .9, Math.cos(i * 1.047 + .52) * .86, .28, Math.sin(i * 1.047 + .52) * .86))]);
  const dish = T.mergeGeometries([cyl(.04, .05, .3, 6, .5, 0, .12, 0), paint(new T.SphereGeometry(.27, 12, 6, 0, Math.PI * 2, 0, 1.0), 1, at(-.17, .3, 0, 0, 0, -Math.PI / 2 + .25)), cyl(.012, .012, .24, 4, .4, .2, .34, 0, 0, 0, Math.PI / 2)]);
  return {tank, jet, lift, base, dish};
}

let maxTex = 0;
// Fetches a map's files. Separate from create() so a failed download leaves the current map standing.
async function load(MAP, onProgress = () => {}) {
  if (!maxTex) { const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) throw new Error('WebGL is not available'); maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  const big = maxTex >= 8192 && Math.min(screen.width, screen.height) >= 700, [L, s] = MAP.id === 'world' ? ['/world-8k.jpg', '/world-4k.jpg'] : ['/map.jpg', '/map-s.jpg']; let done = 0;
  const step = p => p.then(v => (onProgress(++done / 3), v)), img = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Could not load ' + src)); i.src = src; });
  const [world, field, geo] = await Promise.all([step(img(MAP.dir + (big ? L : s))), step(img(MAP.dir + '/field.jpg')), step(loadMesh(MAP))]); return {world, field, geo};
}
function create(canvas, overlay, G, MAP, assets) {
  const {landVert, landFrag, seaFrag} = shaders(MAP), MW = MAP.W, X = v => v - MW / 2, world_ = MAP.id === 'world'; let opts = {names: 'auto', zones: true, badge: 1};
  const T = THREE, H = MAP.H, N = G.N, V3 = T.Vector3, reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new T.WebGLRenderer({canvas, antialias: false, powerPreference: 'high-performance'});
  const {world, field, geo} = assets;
  const tex = (img, o = {}) => { const t = new T.Texture(img); Object.assign(t, {flipY: false, anisotropy: renderer.capabilities.getMaxAnisotropy(), generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter}, o); t.needsUpdate = true; return t; };
  // tileable value noise, two octave sets in rg
  const nd = new Uint8Array(NOISE * NOISE * 4), oct = c => { const out = new Float32Array(NOISE * NOISE); let amp = .5; for (let f = 8; f <= 128; f *= 2, amp *= .55) { const g = Float32Array.from({length: f * f}, Math.random); for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) { const u = x / NOISE * f, v = y / NOISE * f, i = u | 0, j = v | 0; let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const s = (p, q) => g[(q % f) * f + p % f]; out[y * NOISE + x] += amp * ((s(i, j) * (1 - a) + s(i + 1, j) * a) * (1 - b) + (s(i, j + 1) * (1 - a) + s(i + 1, j + 1) * a) * b); } } for (let i = 0; i < out.length; i++) nd[i * 4 + c] = Math.min(255, out[i] * 240); };
  oct(0); oct(1); oct(2); const noise = new T.DataTexture(nd, NOISE, NOISE); Object.assign(noise, {wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true});

  const sun = new V3(-.55, .5, -.62).normalize();
  const U = {uMap: {value: tex(world)}, uField: {value: tex(field)}, uNoise: {value: noise}, uTime: {value: 0}, uNight: {value: .7}, uStyle: {value: 0}, uHaze: {value: 75}, uFog: {value: new T.Color(.060, .112, .125)}, uSunCol: {value: new T.Color(1.08, 1, .92)}, uSun: {value: sun}, uBlast: {value: Array.from({length: 6}, () => new T.Vector4(0, 0, 1, 0))}};
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(36, 1, .5, 900);
  scene.add(new T.HemisphereLight(0xcfe4ea, 0x3b2f24, 1.5)); const key = new T.DirectionalLight(0xffe2bd, 2.7); key.position.copy(sun).multiplyScalar(50); scene.add(key);

  // ---- land: one draw call; per-territory state lives in a small texture
  const terr = new T.DataTexture(new Float32Array(N * 2 * 4), N, 2, T.RGBAFormat, T.FloatType); terr.needsUpdate = true;
  const nv = MAP.verts, pos = new Float32Array(nv * 3), tid = new Float32Array(nv), flag = new Float32Array(nv), hy = -H / 2;
  for (let i = 0; i < nv; i++) { pos[i * 3] = X(geo.x[i] / 65535 * 200); pos[i * 3 + 1] = BASE + heightOf(geo.e[i]); pos[i * 3 + 2] = geo.y[i] / 65535 * 200 + hy; flag[i] = geo.f[i]; }
  const index = new Uint32Array(MAP.idx), cells = new Map();
  MAP.t.forEach((t, k) => { tid.fill(k, t.v0, t.v0 + t.vn); for (let i = t.i0; i < t.i0 + t.in; i += 3) { const v = [0, 1, 2].map(j => index[i + j] = geo.i[i + j] + t.v0); if (flag[v[0]]) continue; const xs = v.map(j => pos[j * 3]), zs = v.map(j => pos[j * 3 + 2]); for (let cx = Math.floor(Math.min(...xs)); cx <= Math.max(...xs); cx++) for (let cz = Math.floor(Math.min(...zs)); cz <= Math.max(...zs); cz++) { const key = cx * 4096 + cz; (cells.get(key) || cells.set(key, []).get(key)).push(i); } } });
  const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(pos, 3)); lg.setAttribute('tid', new T.BufferAttribute(tid, 1)); lg.setAttribute('flag', new T.BufferAttribute(flag, 1)); lg.setIndex(new T.BufferAttribute(index, 1));
  const land = new T.Mesh(lg, new T.ShaderMaterial({uniforms: {...U, uTerr: {value: terr}, uCount: {value: N}}, vertexShader: landVert, fragmentShader: landFrag, side: T.DoubleSide})); land.frustumCulled = false; scene.add(land);
  function hit(x, z) { // -> {t, y} from triangles under a point
    for (const i of cells.get(Math.floor(x) * 4096 + Math.floor(z)) || []) { const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], x0 = pos[a], z0 = pos[a + 2], d = (pos[b + 2] - pos[c + 2]) * (x0 - pos[c]) + (pos[c] - pos[b]) * (z0 - pos[c + 2]); const u = ((pos[b + 2] - pos[c + 2]) * (x - pos[c]) + (pos[c] - pos[b]) * (z - pos[c + 2])) / d, v = ((pos[c + 2] - z0) * (x - pos[c]) + (x0 - pos[c]) * (z - pos[c + 2])) / d; if (u >= -.001 && v >= -.001 && u + v <= 1.001) return {t: tid[index[i]], y: u * pos[a + 1] + v * pos[b + 1] + (1 - u - v) * pos[c + 1]}; }
    return null;
  }
  const sea = new T.Mesh(new T.PlaneGeometry(900, 700).rotateX(-Math.PI / 2), new T.ShaderMaterial({uniforms: U, vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: seaFrag})); scene.add(sea);
  const sky = new T.Mesh(new T.SphereGeometry(600, 32, 16), new T.ShaderMaterial({side: T.BackSide, depthWrite: false, uniforms: U, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}', fragmentShader: `uniform vec3 uFog;uniform sampler2D uNoise;uniform float uTime;varying vec3 vD;void main(){vec3 d=normalize(vD);float h=max(d.y,0.);float s=max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(-.35,0.,-1.))),0.);
    vec3 c=mix(uFog,vec3(.012,.035,.052),smoothstep(0.,.42,h)); c+=vec3(1.,.42,.17)*pow(s,5.)*exp(-h*9.)*.62; c+=vec3(1.,.75,.5)*pow(s,40.)*exp(-h*18.)*.7;
    float n=texture2D(uNoise,vec2(d.x/(h+.12),d.z/(h+.12))*.07+uTime*.0006).r+texture2D(uNoise,vec2(d.x/(h+.12),d.z/(h+.12))*.21).g*.4; c+=vec3(1.,.55,.32)*smoothstep(.72,1.05,n)*exp(-h*5.)*(.08+.4*pow(s,3.)); gl_FragColor=vec4(c,1.);}`})); scene.add(sky);
  const clouds = new T.Mesh(new T.PlaneGeometry(420, 260).rotateX(-Math.PI / 2), new T.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {...U, uA: {value: 1}}, vertexShader: 'varying vec3 vP;void main(){vP=vec3(position.x,6.5,position.z);gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}', fragmentShader: `uniform sampler2D uNoise;uniform float uTime,uA;varying vec3 vP;void main(){vec2 q=vP.xz*.0062+uTime*.0011;q+=(texture2D(uNoise,q*.8).rg-.5)*.16;float n=texture2D(uNoise,q).r*.72+texture2D(uNoise,q*3.7+.3).g*.34;float l=texture2D(uNoise,q-vec2(.004,.005)).r*.72+texture2D(uNoise,q*3.7+.29).g*.34;float a=smoothstep(.56,.86,n);float d=length(vP-cameraPosition);a*=smoothstep(14.,34.,d)*(1.-smoothstep(130.,210.,d));gl_FragColor=vec4(vec3(.62,.66,.68)+clamp((n-l)*2.4,-.25,.3)*vec3(1.,.8,.6),a*.5*uA);}`})); scene.add(clouds);

  // ---- armies
  const M = models(T), metal = new T.MeshStandardMaterial({vertexColors: true, roughness: .72, metalness: .1, flatShading: true});
  const inst = (g, n) => { const m = new T.InstancedMesh(g, metal, n); m.frustumCulled = false; m.count = 0; m.setColorAt(0, new T.Color(1, 1, 1)); scene.add(m); return m; };
  const tanks = inst(M.tank, 900), jets = inst(M.jet, 40), lifts = inst(M.lift, 60), bases = inst(M.base, 8), dishes = inst(M.dish, 8);
  const blobMat = new T.ShaderMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;void main(){gl_FragColor=vec4(0.,.01,.015,.6*(1.-smoothstep(.2,1.,length(u))));}'});
  const blobs = new T.InstancedMesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), blobMat, 900); blobs.frustumCulled = false; blobs.count = 0; scene.add(blobs);
  const beamGeo = new T.CylinderGeometry(.05, .26, 13, 12, 1, true).translate(0, 6.5, 0), beamMat = c => new T.ShaderMaterial({transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: {c: {value: c}}, vertexShader: 'varying float h;void main(){h=uv.y;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}', fragmentShader: 'uniform vec3 c;varying float h;void main(){gl_FragColor=vec4(c*pow(1.-h,3.)*.42,1.);}'});
  const domeMat = new T.ShaderMaterial({transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: {...U, c: {value: new T.Color(1, 1, 1)}}, vertexShader: 'varying vec3 n,v,p;void main(){p=position;n=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);v=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: 'uniform vec3 c;uniform float uTime;varying vec3 n,v,p;void main(){float f=pow(1.-abs(dot(n,v)),2.);float b=smoothstep(.9,1.,sin(p.y*26.-uTime*3.));gl_FragColor=vec4(c*(f*.75+b*.10+.03),1.);}'});
  const domes = [], beams = [];

  // ---- order ribbons
  const ribbonMat = (color, dash) => new T.ShaderMaterial({transparent: true, depthWrite: false, depthTest: false, side: T.DoubleSide, uniforms: {...U, c: {value: color}, len: {value: 1}, dash: {value: dash}, a: {value: 1}}, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: `uniform vec3 c;uniform float len,uTime,dash,a;varying vec2 u;void main(){float x=u.x*len,y=abs(u.y-.5)*2.;float hl=1.15;float body=step(x,len-hl);float w=body>.5?.42:1.-(x-(len-hl))/hl;float e=fwidth(y)*1.5;float m=1.-smoothstep(w-e,w,y);if(m<.01)discard;float ch=smoothstep(.0,.12,abs(fract(x*.8-uTime*.9+y*.35)-.5)-.17);float edge=smoothstep(w-.16,w-.05,y);vec3 k=mix(c*.55,mix(c,vec3(1.),.35)*1.05,max(ch*body,(1.-body)*.8));k=mix(k,vec3(1.,.98,.92),edge*.85);gl_FragColor=vec4(k,m*a*.95*smoothstep(0.,.9,x));}`});
  const groundY = (x, z) => { const h = hit(x, z); return h ? h.y : .02; };
  const anchor = MAP.t.map(t => { const x = X(t.at[0]), z = t.at[1] + hy; return new V3(x, groundY(x, z), z); });
  function arc(a, b, lift = 1) { const d = a.distanceTo(b); const m = a.clone().lerp(b, .5); m.y += (1 + d * .22) * lift; return new T.QuadraticBezierCurve3(a.clone(), m, b.clone()); }
  function ribbon(from, to, color, dash = 0) {
    const a = anchor[from].clone(), b = anchor[to].clone(); a.y += .5; b.y += .35; const dir = b.clone().sub(a).setY(0).normalize(); a.addScaledVector(dir, .9); b.addScaledVector(dir, -.75);
    const c = arc(a, b, G.isSea(from, to) ? .8 : .35), n = 40, w = .85, g = new T.BufferGeometry(), P = [], uv = [], ix = [];
    for (let i = 0; i <= n; i++) { const p = c.getPoint(i / n), t = c.getTangent(i / n), s = new V3(-t.z, 0, t.x).normalize().multiplyScalar(w); P.push(p.x - s.x, p.y, p.z - s.z, p.x + s.x, p.y, p.z + s.z); uv.push(i / n, 0, i / n, 1); if (i < n) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } }
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new T.Mesh(g, ribbonMat(new T.Color(color), dash)); m.material.uniforms.len.value = c.getLength(); m.renderOrder = 5; m.frustumCulled = false; m.mid = c.getPoint(.5); return m;
  }

  // ---- particles (positions computed on the GPU from birth state)
  function particles(n, additive) {
    const g = new T.BufferGeometry(), a = {p: new Float32Array(n * 3), v: new Float32Array(n * 3), k: new Float32Array(n * 4), c: new Float32Array(n * 3)}; a.k.fill(-99);
    g.setAttribute('position', new T.BufferAttribute(a.p, 3)); g.setAttribute('vel', new T.BufferAttribute(a.v, 3)); g.setAttribute('kin', new T.BufferAttribute(a.k, 4)); g.setAttribute('col', new T.BufferAttribute(a.c, 3));
    const m = new T.ShaderMaterial({transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending, uniforms: {...U, uPx: {value: 1}}, vertexShader: `attribute vec3 vel,col;attribute vec4 kin;uniform float uTime,uPx;varying vec3 vC;varying float vL,vR;void main(){float t=uTime-kin.x;vL=t/kin.y;vC=col;vR=kin.x*37.;if(vL<0.||vL>1.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;return;}float dr=(1.-exp(-t*2.6))/2.6;vec3 p=position+vel*dr;p.y+=${additive ? '-kin.w*t*t' : 'kin.w*t'};vec4 q=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=min(400.,kin.z*(${additive ? '1.-vL*.55' : '.5+vL*1.5'})*uPx/-q.z);}`,
      fragmentShader: additive ? 'varying vec3 vC;varying float vL,vR;void main(){float d=length(gl_PointCoord-.5)*2.;float a=exp(-d*d*5.)-.007;if(a<0.)discard;float f=(1.-vL);gl_FragColor=vec4(mix(vC*vec3(.9,.25,.08),vC,f)*a*f*2.6,1.);}' : 'uniform sampler2D uNoise;varying vec3 vC;varying float vL,vR;void main(){vec2 q=gl_PointCoord-.5;float d=length(q)*2.;float n=texture2D(uNoise,q*.35+fract(vR)).r;float a=smoothstep(1.,.15,d+(n-.5)*1.1)*(1.-vL)*.62*smoothstep(0.,.08,vL);if(a<.004)discard;gl_FragColor=vec4(vC*(.55+n*.9-q.y*.5),a);}'});
    const o = new T.Points(g, m); o.frustumCulled = false; o.renderOrder = additive ? 7 : 6; scene.add(o); let i = 0;
    return {m, add(p, v, life, size, col, grav = 0, delay = 0) { const j = i++ % n; a.p.set([p.x, p.y, p.z], j * 3); a.v.set([v.x, v.y, v.z], j * 3); a.k.set([U.uTime.value + delay, life, size, grav], j * 4); a.c.set(col, j * 3); g._d = true; }, flush() { if (g._d) { for (const k in g.attributes) g.attributes[k].needsUpdate = true; g._d = false; } }};
  }
  const smoke = particles(1400, false), fire = particles(3600, true), R = (a = 1, b = -a) => b + Math.random() * (a - b);
  const rings = Array.from({length: 10}, () => { const m = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new T.ShaderMaterial({transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, uniforms: {t: {value: 1}, c: {value: new T.Color()}}, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}', fragmentShader: 'uniform float t;uniform vec3 c;varying vec2 u;void main(){float d=length(u);float r=1.-pow(1.-t,3.);float a=smoothstep(r-.22,r,d)*(1.-smoothstep(r,r+.02,d));gl_FragColor=vec4(c*a*(1.-t)*1.6,1.);}'})); m.visible = false; m.renderOrder = 6; scene.add(m); return m; });
  let ringI = 0, blastI = 0, shake = 0; const live = [];
  const ring = (p, r, col, dur = .9) => { const m = rings[ringI++ % rings.length]; m.visible = true; m.position.copy(p).setY(p.y + .1); m.scale.setScalar(r); m.material.uniforms.c.value.set(col); m.t0 = U.uTime.value; m.dur = dur; };
  function explode(p, s = 1) {
    for (let i = 0; i < 26 * s; i++) fire.add(p, new V3(R(), R(1.4, .1), R()).multiplyScalar(R(4.2, 1) * s), R(.8, .35), R(1.3, .5) * s, [.62, R(.34, .2), .08]);
    for (let i = 0; i < 34 * s; i++) fire.add(p, new V3(R(), R(1.5, .3), R()).multiplyScalar(R(11, 4) * s), R(1.1, .5), R(.24, .1), [1.8, 1.1, .45], 2.2);
    for (let i = 0; i < 12 * s; i++) smoke.add(p, new V3(R(), R(.8, .1), R()).multiplyScalar(2.4 * s), R(2.8, 1.4), R(1.6, .8) * s, [.075, .068, .062], .5, .06);
    fire.add(p, new V3(), .14, 3.4 * s, [1.3, 1.0, .65]); const b = U.uBlast.value[blastI++ % 6]; b.set(p.x, p.z, 2.8 * s, .9 * s); if (!reduce) shake = Math.min(1, shake + .22 * s);
  }

  // ---- view state: what is on the table right now
  const view = {owner: Array(N).fill(-1), army: Array(N).fill(0), color: [], hq: [], vis: Array(N).fill(true), hover: -1, sel: -1, targets: new Set(), fort: new Set(), label: true, show: false, zones: []};
  const cur = Array.from({length: N}, () => ({r: .5, g: .5, b: .5, a: 0, up: 0, hot: 0, tg: 0, vis: 1, pop: 0})), tmpC = new T.Color(), WHITE = new T.Color(1, 1, 1);
  let armyDirty = true; const slots = [[0, 0], [-.85, .62], [-.85, -.62], [.75, .85], [.75, -.85], [-1.75, 0]], count = n => n < 1 ? 0 : n < 4 ? 1 : n < 9 ? 2 : n < 16 ? 3 : n < 28 ? 5 : 6;
  const face = MAP.t.map((_, i) => (i * 2.399) % 6.28);
  const convoys = new Set(), mat = new T.Matrix4(), q = new T.Quaternion(), UP = new V3(0, 1, 0), sc = new V3();
  const colorOf = p => p < 0 ? tmpC.set(0x8f958f) : tmpC.set(view.color[p]);

  // ---- camera
  const cam = {x: world_ ? 8 : 0, z: 0, d: 150, tx: world_ ? 8 : 0, tz: 0, td: 150, cine: null, yaw: 0};
  const maxD = () => world_ ? maxWorld() : Math.max(40, Math.min(215, Math.max(MW * .56 / Math.max(.6, camera.aspect), H * .5) / Math.tan(camera.fov * Math.PI / 360) * .9));
  const maxWorld = () => Math.min(170, 92 / Math.tan(camera.fov * Math.PI / 360) / Math.max(1, Math.min(2.05, camera.aspect)) * .92);
  function place(dt) {
    const k = 1 - Math.exp(-dt * 6);
    if (cam.cine) { const t = U.uTime.value * .028, c = cam.cine; camera.position.set(c.x + Math.sin(t) * 5, c.y + Math.sin(t * .7) * .5, c.z + Math.cos(t * .8) * 2); camera.lookAt(c.lx + Math.sin(t) * 3, c.ly, c.lz); return; }
    cam.td = Math.max(20, Math.min(maxD(), cam.td)); const mx = Math.max(6, MW / 2 - cam.td * .28); cam.tx = Math.max(-mx, Math.min(mx, cam.tx)); cam.tz = Math.max(-H / 2 + 8, Math.min(H / 2 - 6, cam.tz));
    cam.x += (cam.tx - cam.x) * k; cam.z += (cam.tz - cam.z) * k; cam.d += (cam.td - cam.d) * k;
    const f = Math.min(1, Math.max(0, (cam.d - 20) / 100)), pitch = .74 + f * .44; // steeper when high up
    const s = shake * shake * .7, t = U.uTime.value * 40; camera.position.set(cam.x + Math.sin(t) * s, Math.sin(pitch) * cam.d + Math.cos(t * 1.3) * s, cam.z + Math.cos(pitch) * cam.d); camera.lookAt(cam.x, 0, cam.z);
  }
  const ray = new T.Raycaster(), ground = new T.Plane(UP, 0);
  function world2(px, py, y = .6) { const r = canvas.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((px - r.left) / r.width * 2 - 1, 1 - (py - r.top) / r.height * 2), camera); ground.constant = -y; const o = new V3(); return ray.ray.intersectPlane(ground, o) ? o : null; }
  const badge = [];
  function pick(px, py) {
    if (view.show) for (let i = 0; i < N; i++) { const b = badge[i]; if (b && Math.abs(px - b.x) < b.w / 2 + 4 && Math.abs(py - b.y) < b.h / 2 + 4) return i; }
    let y = .6, h = null; for (let k = 0; k < 4; k++) { const p = world2(px, py, y); if (!p) return -1; const n = hit(p.x, p.z); if (!n) { if (!h) y = .5; else break; continue; } h = n; y = n.y; }
    if (h) return h.t; const p = world2(px, py); let best = -1, bd = Math.min(2.2, cam.d * .02); if (p) for (let i = 0; i < N; i++) { const d = Math.hypot(anchor[i].x - p.x, anchor[i].z - p.z); if (d < bd) { bd = d; best = i; } } return best;
  }

  // ---- post
  const composer = new T.EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, {type: T.HalfFloatType, samples: 4})); composer.addPass(new T.RenderPass(scene, camera));
  const bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), .42, .55, .82); composer.addPass(bloom);
  const grade = new T.ShaderPass({uniforms: {tDiffuse: {value: null}, t: {value: 0}, flash: {value: 0}}, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `uniform sampler2D tDiffuse;uniform float t,flash;varying vec2 u;vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}void main(){vec3 c=texture2D(tDiffuse,u).rgb;vec2 q=u-.5;c*=1.-dot(q,q)*.95;c=aces(c*1.12);c=pow(c,vec3(1./2.2));float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.10);c+=mix(vec3(-.008,.006,.014),vec3(.016,.006,-.014),l);float n=fract(sin(dot(gl_FragCoord.xy+t,vec2(12.9898,78.233)))*43758.5453);c+=(n-.5)*.022;c+=flash;gl_FragColor=vec4(c,1.);}`}); composer.addPass(grade);
  let ratio = Math.min(devicePixelRatio || 1, Math.min(screen.width, screen.height) < 700 ? 1.5 : 2), W = 0, Hh = 0; const ctx = overlay.getContext('2d');
  function resize() { W = canvas.clientWidth; Hh = canvas.clientHeight; if (!W || !Hh) return; renderer.setPixelRatio(ratio); renderer.setSize(W, Hh, false); composer.setPixelRatio(ratio); composer.setSize(W, Hh); camera.aspect = W / Hh; camera.updateProjectionMatrix(); const o = Math.min(devicePixelRatio || 1, 2.5); overlay.width = W * o; overlay.height = Hh * o; ctx.setTransform(o, 0, 0, o, 0, 0); const px = Hh * ratio / (2 * Math.tan(camera.fov * Math.PI / 360)); fire.m.uniforms.uPx.value = smoke.m.uniforms.uPx.value = px; }
  const watcher = new ResizeObserver(resize); watcher.observe(canvas); resize();

  function put(m, n, p, yaw, s, col, k = 1, pitch = 0) { q.setFromEuler(new T.Euler(0, -yaw, pitch, 'YXZ')); mat.compose(p, q, sc.setScalar(s)); m.setMatrixAt(n, mat); m.setColorAt(n, tmpC.copy(col).multiplyScalar(k)); }
  const unitScale = () => .8 + Math.max(0, cam.cine ? 0 : cam.d - 40) * .012;
  const vec = new V3(), colT = new T.Color();
  function armies() {
    let nt = 0, nb = 0, nj = 0, nl = 0, nh = 0; const us = unitScale();
    if (view.show || cam.cine) for (let i = 0; i < N; i++) {
      if (!view.vis[i] || view.owner[i] < 0) continue; colT.copy(colorOf(view.owner[i]));
      const n = count(view.army[i]), r = Math.min(1, .45 + MAP.t[i].r * .3) * us, hq = view.hq.includes(i), a = anchor[i], up = cur[i].up, pop = 1 + cur[i].pop * .5;
      for (let k = 0; k < n; k++) { const c = Math.cos(face[i]), s = Math.sin(face[i]), ox = (slots[k][0] * c - slots[k][1] * s) * r * 1.05 + (hq ? 1.3 * r : 0), oz = (slots[k][0] * s + slots[k][1] * c) * r * .85 + (hq ? .9 * r : 0); const h = hit(a.x + ox, a.z + oz), y = h && h.t === i ? h.y : a.y; vec.set(a.x + ox, y + up + .02, a.z + oz); put(tanks, nt++, vec, face[i], r * pop * .92, colT); mat.compose(vec, q.identity(), sc.setScalar(r)); blobs.setMatrixAt(nb++, mat); }
    }
    view.hq.forEach((t, p) => { if (t == null || t < 0 || !view.show || !view.vis[t]) return; colT.copy(colorOf(view.owner[t])); vec.copy(anchor[t]); vec.y += cur[t].up; const s = us * 1.05; put(bases, nh, vec, .5, s, colT); vec.y += .24 * s; vec.x += .42 * s; vec.z -= .4 * s; put(dishes, nh++, vec, U.uTime.value * .8, s, colT); });
    for (const c of convoys) { colT.set(c.color); for (let k = 0; k < c.n; k++) { const t = c.t - k * c.gap; if (t < 0 || t > 1) continue; const p = c.curve.getPoint(t), g = c.curve.getTangent(t), yaw = Math.atan2(g.z, g.x); if (c.kind === 'tank') { p.y = groundY(p.x, p.z) + .03; put(tanks, nt++, p, yaw, us * .85, colT); mat.compose(p, q.identity(), sc.setScalar(us * .9)); blobs.setMatrixAt(nb++, mat); } else { const m = c.kind === 'jet' ? jets : lifts, i = c.kind === 'jet' ? nj++ : nl++; if (c.off) { p.x -= Math.sin(yaw) * c.off[k]; p.z += Math.cos(yaw) * c.off[k]; } put(m, i, p, yaw, us * (c.kind === 'jet' ? 1.25 : .95), colT, 1, Math.asin(Math.max(-1, Math.min(1, g.y))) * .6); if (Math.random() < .7) smoke.add(p.clone().addScaledVector(g, -.6), new V3(), .9, .32 * us, [.5, .53, .55], 0); } } }
    for (const [m, n] of [[tanks, nt], [blobs, nb], [jets, nj], [lifts, nl], [bases, nh], [dishes, nh]]) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  function sync() { // light beams follow the headquarters
    beams.splice(0).forEach(b => scene.remove(b)); view.hq.forEach(t => { if (t == null || t < 0 || !view.vis[t]) return; const b = new T.Mesh(beamGeo, beamMat(new T.Color(colorOf(view.owner[t])))); b.position.copy(anchor[t]); b.renderOrder = 4; scene.add(b); beams.push(b); });
    domes.splice(0).forEach(b => scene.remove(b)); view.fort.forEach(t => { const m = domeMat.clone(); m.uniforms.uTime = U.uTime; m.uniforms.c.value = new T.Color(colorOf(view.owner[t])); const d = new T.Mesh(new T.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), m); d.position.copy(anchor[t]); d.scale.setScalar(2.2); d.renderOrder = 4; scene.add(d); domes.push(d); });
  }

  const orderG = new T.Group(); scene.add(orderG); let orders = [];
  function setOrders(list) { orderG.children.slice().forEach(m => { m.geometry.dispose(); m.material.dispose(); orderG.remove(m); }); orders = list.map(o => { const m = ribbon(o.from, o.to, o.color); orderG.add(m); return {...o, mid: m.mid}; }); }

  // ---- crisp 2D labels
  const proj = (p, dy = 0) => { vec.copy(p); vec.y += dy; vec.project(camera); return vec.z > 1 ? null : {x: (vec.x + 1) / 2 * W, y: (1 - vec.y) / 2 * Hh}; };
  const zoneAt = G.zones.map(z => { const p = new V3(); let w = 0; z.t.forEach(i => { p.addScaledVector(anchor[i], MAP.t[i].area); w += MAP.t[i].area; }); return p.multiplyScalar(1 / w); });
  const FONT = 'Saira, "Arial Narrow", sans-serif';
  function chip(x, y, txt, col, o = {}) {
    const s = o.s || 1, h = 21 * s; ctx.font = `700 ${14.5 * s}px ${FONT}`; ctx.fontStretch = 'semi-condensed'; const tw = ctx.measureText(txt).width, w = Math.max(24 * s, tw + 13 * s) + (o.hq ? 14 * s : 0), l = x - w / 2, t = y - h / 2, c = 5 * s;
    ctx.beginPath(); ctx.moveTo(l + c, t); ctx.lineTo(l + w, t); ctx.lineTo(l + w, t + h - c); ctx.lineTo(l + w - c, t + h); ctx.lineTo(l, t + h); ctx.lineTo(l, t + c); ctx.closePath();
    ctx.fillStyle = o.solid ? col : 'rgba(8,18,21,.86)'; ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 6; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 1.5; ctx.strokeStyle = o.solid ? 'rgba(255,255,255,.55)' : col; ctx.stroke();
    ctx.fillStyle = o.ink || (o.solid ? '#07100f' : '#f4f1e8'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + (o.hq ? 7 * s : 0), y + 1 * s);
    if (o.hq) { const sx = l + 11 * s, r = 5 * s; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * .42 : r; ctx.lineTo(sx + Math.cos(a) * k, y + Math.sin(a) * k); } ctx.fill(); }
    return {x, y, w, h};
  }
  const floats = [];
  function labels() {
    ctx.clearRect(0, 0, W, Hh); badge.length = 0; if (!view.show) return;
    const near = opts.names === 'always' || opts.names === 'auto' && cam.d < 78, s = Math.max(.72, Math.min(1.12, 1.25 - cam.d * .0045)) * (W < 700 ? .92 : 1) * opts.badge;
    for (let i = 0; i < N; i++) {
      const p = proj(anchor[i], cur[i].up + (cam.d < 60 ? .1 : 0)); if (!p || p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > Hh + 40) continue; const y = p.y + (cam.d < 60 ? 24 * s : 0), o = view.owner[i], known = view.vis[i];
      badge[i] = chip(p.x, y, known ? String(view.army[i]) : '?', o < 0 || !known ? 'rgba(190,196,188,.55)' : view.color[o], {s: s * (1 + cur[i].pop * .35), solid: o >= 0 && known, hq: known && view.hq.includes(i)});
      if (near || view.hover === i || view.sel === i) { ctx.font = `600 ${13 * Math.max(1, s)}px ${FONT}`; ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(4,14,17,.8)'; ctx.fillStyle = '#ece8dc'; ctx.strokeText(MAP.t[i].name, p.x, y + 20 * s); ctx.fillText(MAP.t[i].name, p.x, y + 20 * s); }
    }
    if (opts.zones && cam.d > Math.min(84, maxD() * .72) && W > 800) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 14px ${FONT}`; const put = badge.filter(Boolean).slice(); G.zones.forEach((z, i) => { const p = proj(zoneAt[i]); if (!p) return; const o = view.zones[i], t = `${z.name} +${z.bonus}`, w = ctx.measureText(t).width; let best = null; for (const dy of [0, -22, 22, -34, 34, -48, 48, -62, 62]) for (const dx of [0, -36, 36, -72, 72]) { const c = {x: p.x + dx, y: p.y + dy, w, h: 17}; const over = put.reduce((n, b) => n + Math.max(0, (b.w + c.w) / 2 + 3 - Math.abs(b.x - c.x)) * Math.max(0, (b.h + c.h) / 2 + 2 - Math.abs(b.y - c.y)), 0) * 6 + Math.abs(dx) * .5 + Math.abs(dy); if (!best || over < best.over) best = {...c, over}; } put.push(best); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(4,14,17,.75)'; ctx.fillStyle = o >= 0 ? view.color[o] : '#f0ece0'; ctx.strokeText(t, best.x, best.y); ctx.fillText(t, best.x, best.y); }); }
    for (const o of orders) { const p = proj(o.mid); if (p) chip(p.x, p.y, String(o.n), o.color, {s: .95, ink: '#fff'}); }
    for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i], t = (U.uTime.value - f.t0) / 1.5; if (t > 1) { floats.splice(i, 1); continue; } const p = proj(f.p); if (!p) continue; p.y -= 26 + t * 34; ctx.globalAlpha = Math.min(1, (1 - t) * 2.5); ctx.font = `800 ${f.big ? 24 : 18}px ${FONT}`; ctx.textAlign = 'center'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(4,14,17,.85)'; ctx.strokeText(f.txt, p.x, p.y); ctx.fillStyle = f.col; ctx.fillText(f.txt, p.x, p.y); ctx.globalAlpha = 1; }
  }
  const floatText = (t, txt, col, big) => { for (let i = floats.length - 1; i >= 0; i--) if (floats[i].t === t) floats.splice(i, 1); floats.push({t, p: anchor[t], txt, col, big, t0: U.uTime.value}); };

  // ---- loop
  let last = performance.now(), slow = 0, frames = 0, speed = 1, fps = 0, running = true, auto = true;
  function frame(now) {
    if (!running) return; requestAnimationFrame(frame); const real = Math.min(.25, (now - last) / 1000), dt = Math.min(.05, real); last = now; U.uTime.value += dt; if (!W) return;
    // keep it smooth: drop resolution once if the machine can't hold ~28 fps
    if (auto && ++frames > 40) { slow += real > .036 ? 1 : -1; slow = Math.max(0, slow); if (slow > 50 && ratio > .8) { ratio = Math.max(.75, ratio * .75); slow = 0; frames = 0; resize(); } }
    const k = 1 - Math.exp(-dt * 9), d = terr.image.data;
    for (let i = 0; i < N; i++) { const c = cur[i], o = view.owner[i]; colorOf(view.vis[i] ? o : -1); const m = (a, b) => a + (b - a) * k; c.r = m(c.r, tmpC.r); c.g = m(c.g, tmpC.g); c.b = m(c.b, tmpC.b); c.a = m(c.a, o >= 0 && view.vis[i] ? 1 : 0); const sel = view.sel === i, hv = view.hover === i; c.up = m(c.up, sel ? .55 : hv ? .22 : 0); c.hot = m(c.hot, sel ? 1 : hv ? .55 : 0); c.tg = m(c.tg, view.targets.has(i) ? 1 : 0); c.vis = m(c.vis, view.vis[i] ? 1 : .15); c.pop *= Math.exp(-dt * 5); d.set([c.r, c.g, c.b, c.a], i * 4); d.set([c.up, c.hot, c.tg, c.vis], (N + i) * 4); } terr.needsUpdate = true;
    U.uBlast.value.forEach(b => b.w *= Math.exp(-dt * 5)); shake *= Math.exp(-dt * 4.5);
    rings.forEach(m => { if (m.visible) { const t = (U.uTime.value - m.t0) / m.dur; m.material.uniforms.t.value = t; if (t >= 1) m.visible = false; } });
    for (let i = live.length - 1; i >= 0; i--) if (live[i](dt * speed) === false) live.splice(i, 1);
    place(dt); U.uHaze.value = cam.cine ? 48 : Math.max(75, cam.d * 1.35); camera.updateMatrixWorld(); clouds.material.uniforms.uA.value = cam.cine ? .8 : .6; armies(); smoke.flush(); fire.flush(); grade.uniforms.t.value = U.uTime.value % 10; composer.render(dt); labels();
  }
  requestAnimationFrame(frame);

  // ---- scripted effects, each resolves when the hit lands
  const tween = (dur, fn) => new Promise(ok => { let t = 0; live.push(dt => { t += dt / dur; fn(Math.min(1, t)); if (t >= 1) { ok(); return false; } }); });
  const wait = s => tween(s, () => {});
  async function march(from, to, n, color, dur = .8) { const water = G.isSea(from, to), c = {kind: water ? 'lift' : 'tank', curve: arc(anchor[from], anchor[to], water ? 1 : .2), t: 0, n: water ? Math.min(3, count(n)) : Math.min(5, count(n)), gap: water ? .13 : .1, color}; convoys.add(c); await tween(dur, t => c.t = t * t * (3 - 2 * t) * (water ? 1 : .86)); live.push(dt => { c.t += dt * 1.3; if (c.t > 1 + c.n * c.gap) { convoys.delete(c); return false; } }); }
  async function battle(from, to, s = 1) { const a = anchor[from], b = anchor[to], dir = b.clone().sub(a).setY(0).normalize(), o = b.clone().addScaledVector(dir, -Math.min(2.6, a.distanceTo(b) * .45)); o.y = groundY(o.x, o.z) + .35; for (let i = 0; i < 16; i++) { const p = o.clone().add(new V3(R(.6), R(.12, 0), R(.6))), v = b.clone().sub(p).add(new V3(R(.7), R(.5, 0), R(.7))).multiplyScalar(5); fire.add(p, v, .34, .34, [2.2, 1.35, .5], 0, i * .025); const r = b.clone().add(new V3(R(.6), .35, R(.6))); fire.add(r, o.clone().sub(r).multiplyScalar(5), .34, .3, [2, .9, .4], 0, .05 + i * .025); } await wait(.22); explode(b.clone().add(new V3(R(.6), .3, R(.6))), s * .8); await wait(.12); explode(b.clone().add(new V3(R(1), .3, R(1))), s); }
  async function strike(from, to, color) { const b = anchor[to], a = from != null ? anchor[from].clone() : b.clone().add(new V3(-30, 0, 12)), dir = b.clone().sub(a).setY(0); if (dir.length() < 14) a.copy(b).addScaledVector(dir.normalize(), -14); a.y = 6; const e = b.clone().add(b.clone().sub(a).setY(0)); e.y = 9; const mid = b.clone(); mid.y = 2.6; const c = {kind: 'jet', curve: new T.QuadraticBezierCurve3(a, mid, e), t: 0, n: 3, gap: .035, off: [0, 1.6, -1.6], color}; convoys.add(c); const run = tween(1.7, t => c.t = t * 1.1); run.then(() => convoys.delete(c)); await wait(.8); for (let i = 0; i < 3; i++) { explode(b.clone().add(new V3(R(1.1), .3, R(1.1))), 1.25); if (!i) ring(b, 6, '#ffb06a'); await wait(.13); } }
  const airlift = async (from, to, n, color) => { const c = {kind: 'lift', curve: arc(anchor[from], anchor[to], 1), t: 0, n: 2, gap: .09, off: [0, 1.4], color}; convoys.add(c); await tween(1.2, t => c.t = t); convoys.delete(c); };

  return {view, cam, anchor, pick, world2, sync, setOrders, floatText, explode, ring, march, battle, strike, airlift, wait, resize, camera,
    pop: t => cur[t].pop = 1, setSpeed: v => speed = v, map: MAP,
    options(o) { Object.assign(opts, o); if (o.style) { const k = {satellite: 0, night: 1, atlas: 2}[o.style] ?? 0; U.uStyle.value = k; U.uNight.value = k === 1 ? 2.2 : k === 2 ? 0 : .7; U.uSunCol.value.setRGB(...(k === 1 ? [.34, .43, .66] : [1.08, 1, .92])); } },
    destroy() { running = false; watcher.disconnect(); live.length = 0; scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => m.dispose()); }); [U.uMap.value, U.uField.value, noise, terr].forEach(t => t.dispose()); composer.dispose(); renderer.dispose(); renderer.forceContextLoss(); }, dist: () => cam.d,
    look(ts, pad = 1) { const P = ts.map(t => anchor[t]), x0 = Math.min(...P.map(p => p.x)), x1 = Math.max(...P.map(p => p.x)), z0 = Math.min(...P.map(p => p.z)), z1 = Math.max(...P.map(p => p.z)); cam.tx = (x0 + x1) / 2; cam.tz = (z0 + z1) / 2; cam.td = Math.max(38, Math.max((x1 - x0) / Math.min(1.8, camera.aspect), z1 - z0) * 1.9 * pad + 22); cam.td = Math.min(cam.td, maxD()); },
    overview() { cam.tx = world_ ? 6 : 0; cam.tz = world_ ? -3 : 2; cam.td = maxD(); }, cinematic(c) { cam.cine = c; if (!c) convoys.clear(); }, zoom(f, px, py) { const a = world2(px, py), d0 = cam.td; cam.td = Math.max(20, Math.min(maxD(), cam.td * f)); if (a) { const k = 1 - cam.td / d0; cam.tx += (a.x - cam.tx) * k; cam.tz += (a.z - cam.tz) * k; } },
    pan(ax, ay, bx, by) { const a = world2(ax, ay), b = world2(bx, by); if (a && b) { cam.tx += a.x - b.x; cam.tz += a.z - b.z; cam.x = cam.tx; cam.z = cam.tz; } },
    quality(v) { auto = v === 'auto'; ratio = v === 'low' ? .75 : Math.min(devicePixelRatio || 1, 2); bloom.enabled = v !== 'low'; frames = slow = 0; resize(); }, flyby(color) { const o = cam.cine; if (!o) return; const y = 6 + Math.random() * 2, c = {kind: 'jet', curve: new T.QuadraticBezierCurve3(new V3(o.x + 31, y + 3, o.z - 7), new V3(o.x + 1, y, o.z - 23), new V3(o.x - 43, y + 3, o.z - 35)), t: 0, n: 3, gap: .02, off: [0, 1.7, -1.7], color}; convoys.add(c); tween(9, t => c.t = t * 1.05).then(() => convoys.delete(c)); }};
}
window.Scene = {load, create};
})();
