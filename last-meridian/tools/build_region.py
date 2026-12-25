"""Builds one regional map (tools/regions.txt) into the format tools/build_mesh.mjs reads.
Usage: python3 build_region.py <map-id> <data-dir> <out-dir>
data-dir holds d1.json (DOSM districts), electoral_0_parlimen.json (DOSM constituencies) and
ne10.geojson (Natural Earth 10m admin-1). Elevation (AWS Terrain Tiles) and land cover
(ESA WorldCover 2021) are downloaded and cached there. See README.md."""
import sys, json, os, io, warnings, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, shapely, rasterio
from rasterio.vrt import WarpedVRT
from rasterio.transform import from_bounds
from rasterio.enums import Resampling
from shapely.geometry import shape, Polygon, MultiPolygon, box
from shapely.ops import unary_union, transform
from shapely.algorithms.polylabel import polylabel
from scipy.ndimage import map_coordinates, distance_transform_edt, gaussian_filter
from PIL import Image, ImageDraw
warnings.filterwarnings('ignore'); Image.MAX_IMAGE_PIXELS = None
ID, D, O = sys.argv[1:4]; os.makedirs(O, exist_ok=True)

# ---- read the definition
M = None; zones = []; terr = []; links = []; cuts = []; on = False
for ln in open(os.path.join(sys.path[0], 'regions.txt'), encoding='utf8'):
    ln = ln.strip()
    if not ln or ln[0] == '#': continue
    if ln.startswith('map '):
        f = [x.strip() for x in ln[4:].split('|')]; on = f[0] == ID
        if on: M = f
    elif not on: continue
    elif ln.startswith('zone '): f = [x.strip() for x in ln[5:].split('|')]; zones.append(dict(id=f[0], name=f[1], bonus=int(f[2])))
    elif ln.startswith('sea '): links += [p.split() for p in ln[4:].split(',')]
    elif ln.startswith('cut '): cuts += [p.split() for p in ln[4:].split(',')]
    else: f = [x.strip() for x in ln.split('|')]; terr.append(dict(id=f[0], name=f[1], zone=zones[-1]['id'], of=[x.strip() for x in f[2].split(';')]))
_, NAME, TEXT, SRC, frame, W, w, Z, RISE = M; lon0, lon1, lat0, lat1 = map(float, frame.split()); W = float(W); w = int(w); Z = int(Z); RISE = float(RISE)
K = W / (lon1 - lon0); KY = K / np.cos(np.radians((lat0 + lat1) / 2)); H = (lat1 - lat0) * KY; h = round(w * H / W); MPP = 111320 * (lat1 - lat0) / h
proj = lambda x, y, z=None: ((np.asarray(x) - lon0) * K, (lat1 - np.asarray(y)) * KY)
print(ID, 'units', round(W), round(H, 1), 'px', w, h, 'm/px', round(MPP))

# ---- territories
units = {}; used = set()
if SRC == 'district':
    for q in json.load(open(D + '/d1.json'))['features']: units[q['properties']['district']] = shape(q['geometry']).buffer(0)
elif SRC == 'seat':
    for q in json.load(open(D + '/electoral_0_parlimen.json'))['features']: units[q['properties']['code_parlimen']] = shape(q['geometry']).buffer(0)
else:
    for k, q in enumerate(json.load(open(D + '/ne10.geojson'))['features']):
        p = q['properties']
        if p['adm0_a3'] in ('MMR', 'THA', 'LAO', 'KHM', 'VNM', 'MYS', 'SGP', 'BRN', 'IDN', 'PHL', 'TLS'): units[(p['adm0_a3'], p['name'], str(p.get('region')), k)] = shape(q['geometry']).buffer(0)
def find(part):
    if SRC != 'asia': assert part in units and part not in used, part; return [part]
    c, f = part.split('/'); ks = [k for k in units if k[0] == c and k not in used]
    if f == '*': r = ks
    elif f[0] == '#': r = [k for k in ks if f[1:] in k[2]] if f[1:] != 'Northern' else [k for k in ks if k[2] == 'Northern']
    elif f.startswith('lat>'): r = [k for k in ks if units[k].centroid.y > float(f[4:])]
    else: r = [k for k in ks if k[1] == f]
    assert r, part; return r
geoms = []; view = box(lon0 + .01, lat0 + .01, lon1 - .01, lat1 - .01)
for t in terr:
    g = []
    for part in t['of']:
        for k in find(part): used.add(k); g.append(units[k])
    e = .004 if SRC == 'district' else .0006 if SRC == 'seat' else .006      # close hairline gaps between parts
    g = unary_union(g).buffer(e).buffer(-e).intersection(view); geoms.append(transform(proj, g).buffer(0))
if SRC != 'seat': print('unused', [k for k in units if k not in used][:200])
n = len(geoms); polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if isinstance(p, Polygon)]
for i in range(n):                                                    # no overlaps
    for j in range(i):
        if geoms[i].intersects(geoms[j]) and geoms[i].intersection(geoms[j]).area > 1e-6: geoms[i] = geoms[i].difference(geoms[j])
ids = {t['id']: i for i, t in enumerate(terr)}; assert len(ids) == n; adj = set(); sea = set()
big = [MultiPolygon([p for p in polys(g) if p.area > .02]) for g in geoms]
for i in range(n):
    for j in range(i + 1, n):
        if big[i].distance(big[j]) < .12 and big[i].buffer(.08).intersection(big[j].buffer(.08)).area > .06: adj.add((i, j))
for a, b in links:
    p = tuple(sorted((ids[a], ids[b])))
    if p not in adj: adj.add(p); sea.add(p)
    else: print('already neighbours:', a, b)
for a, b in cuts: adj.discard(tuple(sorted((ids[a], ids[b]))))
seen = {0}; q = [0]
while q:
    c = q.pop()
    for a, b in adj:
        for x, y in ((a, b), (b, a)):
            if x == c and y not in seen: seen.add(y); q.append(y)
assert len(seen) == n, ('not connected', [t['id'] for i, t in enumerate(terr) if i not in seen])

# ---- elevation
def tile(z, x, y):
    p = f'{D}/terr/{z}-{x}-{y}.png'
    if not os.path.exists(p):
        for k in range(4):
            try: b = urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=30).read(); break
            except Exception as e:
                if k == 3: raise
        os.makedirs(D + '/terr', exist_ok=True); open(p + '.part%d' % os.getpid(), 'wb').write(b); os.replace(p + '.part%d' % os.getpid(), p)
    a = np.asarray(Image.open(p).convert('RGB')).astype(np.float32); return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
S = 256 * 2 ** Z; mx = lambda lo: (np.asarray(lo) + 180) / 360 * S; my = lambda la: (1 - np.log(np.tan(np.radians(la)) + 1 / np.cos(np.radians(la))) / np.pi) / 2 * S
X0, X1, Y0, Y1 = int(mx(lon0) // 256), int(mx(lon1) // 256), int(my(lat1) // 256), int(my(lat0) // 256)
A = np.empty(((Y1 - Y0 + 1) * 256, (X1 - X0 + 1) * 256), np.float32)
def grab(c): x, y = c; A[(y - Y0) * 256:(y - Y0 + 1) * 256, (x - X0) * 256:(x - X0 + 1) * 256] = tile(Z, x, y)
with ThreadPoolExecutor(24) as P: list(P.map(grab, [(x, y) for x in range(X0, X1 + 1) for y in range(Y0, Y1 + 1)]))
lon = lon0 + (np.arange(w) + .5) / w * (lon1 - lon0); lat = lat1 - (np.arange(h) + .5) / h * (lat1 - lat0)
E = map_coordinates(A, np.meshgrid(my(lat) - Y0 * 256 - .5, mx(lon) - X0 * 256 - .5, indexing='ij'), order=1, mode='nearest'); del A; print('elevation', E.min(), E.max())

# ---- land cover, sampled at twice the output size then averaged as colour
cache = f'{D}/lc-{ID}-{w}.npy'
if os.path.exists(cache): LC = np.load(cache)
else:
    LC = np.zeros((h * 2, w * 2), np.uint8); B = rasterio.Env(AWS_NO_SIGN_REQUEST='YES', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='4', GDAL_HTTP_RETRY_DELAY='1', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif')
    def cover(c):
        a, o = c; name = f"{'N' if a >= 0 else 'S'}{abs(a):02d}{'E' if o >= 0 else 'W'}{abs(o):03d}"
        x0, x1 = max(o, lon0), min(o + 3, lon1); y0, y1 = max(a, lat0), min(a + 3, lat1); c0, c1 = round((x0 - lon0) / (lon1 - lon0) * w * 2), round((x1 - lon0) / (lon1 - lon0) * w * 2); r0, r1 = round((lat1 - y1) / (lat1 - lat0) * h * 2), round((lat1 - y0) / (lat1 - lat0) * h * 2)
        if c1 <= c0 or r1 <= r0: return
        try:
            with B, rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{name}_Map.tif') as f:
                with WarpedVRT(f, crs='EPSG:4326', transform=from_bounds(x0, y0, x1, y1, c1 - c0, r1 - r0), width=c1 - c0, height=r1 - r0, resampling=Resampling.nearest, nodata=0) as v: LC[r0:r1, c0:c1] = v.read(1)
        except rasterio.errors.RasterioIOError as e:
            if '404' not in str(e) and 'does not exist' not in str(e) and 'not recognized' not in str(e): raise
    cells = [(a, o) for a in range(int(np.floor(lat0 / 3)) * 3, int(np.ceil(lat1)), 3) for o in range(int(np.floor(lon0 / 3)) * 3, int(np.ceil(lon1)), 3)]
    with ThreadPoolExecutor(12) as P: list(P.map(cover, cells))
    np.save(cache, LC)
print('land cover', dict(zip(*[v.tolist() for v in np.unique(LC, return_counts=True)])))
PAL = np.zeros((256, 3), np.float32)
for c, v in {10: (.30, .42, .235), 20: (.47, .50, .30), 30: (.56, .575, .33), 40: (.60, .59, .335), 50: (.70, .655, .60), 60: (.70, .62, .47), 70: (.95, .95, .95), 80: (.17, .36, .40), 90: (.36, .47, .31), 95: (.215, .345, .235), 100: (.55, .56, .45)}.items(): PAL[c] = v
half = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
col = np.stack([half(PAL[..., k][LC]) for k in range(3)], -1); dry = half(((LC != 80) & (LC != 0)).astype(np.float32)); built = half((LC == 50).astype(np.float32)); del LC
have = dry > .25; blank = (col.sum(-1) < .05)
col[blank] = PAL[10]

# ---- masks
fw = min(4096, w); fh = round(fw * H / W); s = fw / W
def raster(W_, H_, sc):
    im = Image.new('I', (W_, H_), 0); dr = ImageDraw.Draw(im)
    for i, g in enumerate(geoms):
        for p in polys(g):
            dr.polygon([(x * sc, y * sc) for x, y in p.exterior.coords], fill=i + 1)
            for r in p.interiors: dr.polygon([(x * sc, y * sc) for x, y in r.coords], fill=0)
    for i, g in sorted(enumerate(geoms), key=lambda v: -v[1].area):      # enclaves sit in other territories' holes
        for p in polys(g):
            if not p.interiors: dr.polygon([(x * sc, y * sc) for x, y in p.exterior.coords], fill=i + 1)
    return np.asarray(im)
idm = raster(fw, fh, s); land = idm > 0
edge = np.zeros_like(land); edge[:, 1:] |= idm[:, 1:] != idm[:, :-1]; edge[1:] |= idm[1:] != idm[:-1]; edge[:, :-1] |= idm[:, 1:] != idm[:, :-1]; edge[:-1] |= idm[1:] != idm[:-1]
dl = distance_transform_edt(~edge) / s; ds = distance_transform_edt(~land) / s
rs = lambda a, W_, H_: np.asarray(Image.fromarray(a.astype(np.float32)).resize((W_, H_), Image.BILINEAR))
city = np.clip(gaussian_filter(rs(built, fw, fh), 1.2) * 1.15 - .12, 0, 1) * land * (.45 if SRC == 'seat' else .8)
F = np.stack([np.clip(np.sqrt(np.clip(dl / 3, 0, 1)), 0, 1), np.clip(np.sqrt(np.clip(ds / 6, 0, 1)), 0, 1), city], -1)
Image.fromarray((F * 255).astype(np.uint8)).save(O + '/field.jpg', quality=88, subsampling=0)

# ---- colour bake
def shade(Zs, ex, sg=0):
    if sg: Zs = gaussian_filter(Zs, sg)
    gy, gx = np.gradient(Zs); gx = gx * ex / MPP; gy = gy * ex / MPP; L = np.array([-.55, -.55, .63]); L /= np.linalg.norm(L)
    return np.clip((-gx * L[0] - gy * L[1] + L[2]) / np.sqrt(gx * gx + gy * gy + 1), 0, 1.4) / L[2]
e = np.maximum(E, 0); ex = 1.6 + MPP / 160
hs = .6 * shade(e, ex) + .4 * shade(e, ex * 2, 5); ao = np.clip((e - gaussian_filter(e, 14)) / 650, -.32, .32); high = np.clip(e / 2200, 0, 1)[..., None]
col = col * (1 - high * .25) + np.array([.42, .47, .36], np.float32) * high * .25
rnd = np.random.default_rng(7); mott = sum(np.asarray(Image.fromarray(rnd.random((max(2, h // k), max(2, w // k)), np.float32)).resize((w, h), Image.BICUBIC)) * a for k, a in ((160, .5), (48, .3), (14, .2)))
col = col * (.86 + .28 * mott[..., None]) * (.26 + .74 * hs[..., None]) * (1 + ao[..., None]) * np.array([1.03, 1, .94], np.float32)
coast = rs(distance_transform_edt(~(land | (rs(have.astype(np.float32), fw, fh) > .5))) / s, w, h)
d = np.clip(gaussian_filter(np.maximum(-E, 0), 9 if SRC != 'seat' else 30), 0, 7000) + np.clip(coast * 7, 0, 90); ramp = [0, 25, 70, 200, 1500, 4500]
seac = np.stack([np.interp(d, ramp, v) for v in ([.27, .17, .105, .072, .045, .025], [.52, .40, .285, .205, .145, .095], [.52, .43, .33, .255, .195, .14])], -1) * (.45 + .55 * shade(np.minimum(E, 0), ex * 1.2, 2)[..., None])
lm = np.clip(gaussian_filter(rs(land, w, h), 1), 0, 1)[..., None]
near = np.clip(gaussian_filter(((have) & (E > -3)).astype(np.float32), 1) * 1.1, 0, 1)[..., None] * (1 - lm)   # land that isn't in play: printed on the table, muted
lum = (col @ np.array([.3, .59, .11], np.float32))[..., None]; off = (lum + (col - lum) * .28) * np.array([.44, .50, .50], np.float32) + np.array([.02, .035, .04], np.float32)
C = np.clip(col * lm + (off * near + seac * (1 - near)) * (1 - lm), 0, 1); im = Image.fromarray((C * 255).astype(np.uint8))
im.save(O + '/map.jpg', quality=84); im.resize((w // 2, round(h / 2)), Image.LANCZOS).save(O + '/map-s.jpg', quality=84)

# ---- vector output for triangulation
hE, wE = E.shape; Eg = gaussian_filter(e, 3) * RISE
el = lambda x, y: map_coordinates(Eg, [[v / H * hE - .5 for v in y], [v / W * wE - .5 for v in x]], order=1, mode='nearest')
out = []; SP = .36; Ei = rs(Eg, fw, fh)
for i, g in enumerate(geoms):
    ps = [p for p in polys(g.simplify(.02).buffer(-.022, join_style=2)) if p.area > .02]; assert ps, terr[i]['id']
    L0 = max(ps, key=lambda p: p.area); L = polylabel(L0, .05); P = []
    for p in ps:
        rings = [list(p.exterior.coords)[:-1]] + [list(q.coords)[:-1] for q in p.interiors if Polygon(q).area > .01]; R = []
        for r in rings:
            q = []
            for a, b in zip(r, r[1:] + r[:1]):
                k = max(1, int(np.hypot(b[0] - a[0], b[1] - a[1]) / .45)); q += [(a[0] + (b[0] - a[0]) * u / k, a[1] + (b[1] - a[1]) * u / k) for u in range(k)]
            R.append(q)
        x0, y0, x1, y1 = p.bounds; I = []; pts = np.array([(x + (j % 2) * SP / 2, y) for j, y in enumerate(np.arange(np.floor(y0 / SP) * SP, y1, SP * .866)) for x in np.arange(np.floor(x0 / SP) * SP, x1, SP)]).reshape(-1, 2); inn = p.buffer(-.1)
        if len(pts) and not inn.is_empty: I = pts[shapely.contains_xy(inn, pts[:, 0], pts[:, 1])].tolist()
        allp = [c for r in R for c in r] + I; P.append(dict(rings=[len(r) for r in R], pts=[[round(a, 4), round(b, 4)] for a, b in allp], e=[int(v) for v in el([c[0] for c in allp], [c[1] for c in allp])]))
    m = idm == i + 1; t = terr[i]
    out.append(dict(id=t['id'], name=t['name'], zone=t['zone'], at=[round(L.x, 3), round(L.y, 3)], r=round(L.distance(L0.exterior), 2), area=round(g.area, 1), elev=round(float(Ei[m].mean())) if m.any() else 0, P=P))
json.dump(dict(id=ID, name=NAME, text=TEXT, dir='assets/maps/' + ID, W=W, H=round(H, 4), zones=zones, t=out, adj=sorted(map(list, adj)), sea=sorted(map(list, sea))), open(f'{D}/{ID}.json', 'w'))
nb = [[] for _ in range(n)]
for i, j in adj: nb[i].append(out[j]['id']); nb[j].append(out[i]['id'])
for i in range(n): print(out[i]['id'], 'elev', out[i]['elev'], 'r', out[i]['r'], 'area', out[i]['area'], *nb[i])
