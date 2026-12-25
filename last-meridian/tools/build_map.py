"""Builds the Last Meridian map from public-domain Natural Earth vectors/rasters
and AWS Terrain Tiles elevation. Usage: python3 build_map.py <data-dir> <out-dir>
data-dir needs ne/ (Natural Earth downloads), tiles/ (terrarium z5) and three-globe's
earth-blue-marble.jpg / earth-night.jpg. See README.md."""
import sys, json, re, warnings
import numpy as np, shapefile, shapely
from shapely.geometry import shape, box, MultiPolygon, Polygon
from shapely.ops import unary_union, transform
from shapely.algorithms.polylabel import polylabel
from scipy.ndimage import map_coordinates, distance_transform_edt, gaussian_filter
from PIL import Image, ImageDraw
warnings.filterwarnings('ignore'); Image.MAX_IMAGE_PIXELS=None
D,O=sys.argv[1],sys.argv[2]
W=200.0; LON0=-169.0
def my(lat): return 1.25*np.log(np.tan(np.pi/4+0.4*np.radians(lat)))*W/(2*np.pi)
TOP,BOT=my(80.0),my(-57.0); H=TOP-BOT
def proj(x,y,z=None):
    x=np.asarray(x,float); y=np.clip(np.asarray(y,float),-57,80)
    return (x-LON0)/360*W, TOP-my(y)          # map units, y down

T=json.load(open(sys.path[0]+'/territories.json'))
A0={};A1={}
for r in shapefile.Reader(D+'/ne/ne_50m_admin_0_countries/ne_50m_admin_0_countries',encoding='utf8').iterShapeRecords():
    A0[r.record['ADM0_A3']]=shape(r.shape.__geo_interface__).buffer(0)
for r in shapefile.Reader(D+'/ne/ne_50m_admin_1_states_provinces/ne_50m_admin_1_states_provinces',encoding='utf8').iterShapeRecords():
    A1[r.record['adm0_a3']+'/'+r.record['name']]=shape(r.shape.__geo_interface__).buffer(0)
lakes=unary_union([shape(r.shape.__geo_interface__).buffer(0) for r in shapefile.Reader(D+'/ne/ne_50m_lakes/ne_50m_lakes',encoding='utf8').iterShapeRecords() if r.record['scalerank']<=1])
used=set(); geoms=[]
KEEP=box(-169,-57,180,80); FAR=box(-180,50,-169,80)
BOXES={'FRA':box(-6,40,12,52),'NLD':box(2,50,8,54),'PRT':box(-10,36,-6,43),'NOR':box(3,57,33,80),'ECU':box(-82,-6,-74,3),'CHL':box(-77,-57,-65,-17),
 'NZL':box(165,-48,179.9,-33),'ESP':box(-19,27,5,44),'FJI':box(176,-20,180,-15),'AUS/x':None}
for t in T['territories']:
    parts=[]
    for m in t['of']:
        if m=='GUF': g=A0['FRA'].intersection(box(-55,1,-51,7))
        elif '/' in m:
            c,pat=m.split('/')
            ks=[k for k in A1 if k.startswith(c+'/') and (pat=='*' or k==m) and k not in used]
            assert ks,m
            used.update(ks); g=unary_union([A1[k] for k in ks])
        else:
            assert m not in used,m
            used.add(m); g=A0[m]
            if m in BOXES: g=g.intersection(BOXES[m])
        if m.startswith('RUS'):
            f=g.intersection(FAR); g=g.intersection(KEEP)
            if not f.is_empty: parts.append(shapely.affinity.translate(f,360).buffer(1e-4))
            g=g.buffer(1e-4)
        else: g=g.intersection(KEEP)
        parts.append(g)
    g=unary_union(parts).difference(lakes)
    geoms.append(transform(proj,g).buffer(.004).buffer(-.004))
left=[k for k in A0 if k not in used and k not in {x.split('/')[0] for x in used}]
print('unused',left); print('unused1',[k for k in A1 if k not in used and k.split('/')[0] in {x.split('/')[0] for x in used if '/' in x}])

n=len(geoms)
def polys(g): return [p for p in getattr(g,'geoms',[g]) if isinstance(p,Polygon)]
# ---- adjacency
ids={t['id']:i for i,t in enumerate(T['territories'])}
adj=set(); sea=set()
big=[MultiPolygon([p for p in polys(g) if p.area>.02]) for g in geoms]
for i in range(n):
    for j in range(i+1,n):
        if big[i].distance(big[j])<.09:
            if big[i].buffer(.06).intersection(big[j].buffer(.06)).area>.02: adj.add((i,j))
for a,b in T['sea']:
    i,j=sorted((ids[a],ids[b]))
    if (i,j) not in adj: adj.add((i,j)); sea.add((i,j))
for a,b in T.get('cut',[]): adj.discard(tuple(sorted((ids[a],ids[b]))))

# ---- elevation in map space
def elev_grid(w):
    h=round(w*H/W)
    M=np.empty((8192,8192),np.float32)
    for x in range(32):
        for y in range(32):
            a=np.asarray(Image.open(f'{D}/tiles/{x}-{y}.png').convert('RGB')).astype(np.float32)
            M[y*256:y*256+256,x*256:x*256+256]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
    lon=LON0+(np.arange(w)+.5)/w*360
    yy=TOP-(np.arange(h)+.5)/h*H
    lat=np.degrees(2.5*np.arctan(np.exp(.8*yy*2*np.pi/W))-.625*np.pi)
    mx=((lon+180)%360)/360*8192-.5
    s=np.radians(lat); mv=(1-np.log(np.tan(s)+1/np.cos(s))/np.pi)/2*8192-.5
    G=np.meshgrid(mv,mx,indexing='ij')
    return map_coordinates(M,G,order=1,mode='grid-wrap'),lon,lat
def equi(path,lon,lat,sm=0):
    im=np.asarray(Image.open(path).convert('RGB')); ih,iw=im.shape[:2]
    G=np.meshgrid((90-lat)/180*ih-.5,((lon+180)%360)/360*iw-.5,indexing='ij')
    return np.stack([map_coordinates(im[...,c],G,order=1,mode='grid-wrap',output=np.float32) for c in range(3)],-1)/255
w=8192; E,lon,lat=elev_grid(w); h=E.shape[0]; print('raster',w,h)

# ---- id mask + distance fields (4096)
fw,fh=4096,round(4096*H/W); s=fw/W
idm=Image.new('I',(fw,fh),0); dr=ImageDraw.Draw(idm)
for i,g in enumerate(geoms):
    for p in polys(g):
        dr.polygon([(x*s,y*s) for x,y in p.exterior.coords],fill=i+1)
        for q in p.interiors:
            if Polygon(q).within(lakes) or True:
                if not any(o.contains(Polygon(q).representative_point()) for k,o in enumerate(geoms) if k!=i): dr.polygon([(x*s,y*s) for x,y in q.coords],fill=0)
idm=np.asarray(idm); land=idm>0
edge=np.zeros_like(land)
edge[:,1:]|=idm[:,1:]!=idm[:,:-1]; edge[1:]|=idm[1:]!=idm[:-1]; edge[:,:-1]|=idm[:,1:]!=idm[:,:-1]; edge[:-1]|=idm[1:]!=idm[:-1]
dl=distance_transform_edt(~edge)/s; ds=distance_transform_edt(~land)/s
night=equi(D+'/earth-night.jpg',LON0+(np.arange(fw)+.5)/fw*360,lat[::2][:fh] if len(lat[::2])>=fh else np.interp(np.arange(fh)*2,np.arange(h),lat))
nl=np.clip((night[...,0]*.6+night[...,1]*.4-.16)*1.6,0,1)*land
F=np.stack([np.clip(np.sqrt(np.clip(dl/3,0,1)),0,1),np.clip(np.sqrt(np.clip(ds/6,0,1)),0,1),nl],-1)
Image.fromarray((F*255).astype(np.uint8)).save(O+'/field.jpg',quality=90,subsampling=0)

# ---- colour bake
ne=equi(D+'/ne/ne2/NE2_LR_LC_SR_W.tif',lon,lat); bm=equi(D+'/earth-blue-marble.jpg',lon,lat)
def shade(E,ex,sg=0):
    Z=gaussian_filter(E,sg) if sg else E
    k=ex*w/40075000/np.maximum(np.cos(np.radians(lat)),.25)[:,None]
    gy,gx=np.gradient(Z); gx*=k; gy*=k
    L=np.array([-.55,-.55,.63]); L/=np.linalg.norm(L)
    return np.clip((-gx*L[0]-gy*L[1]+L[2])/np.sqrt(gx*gx+gy*gy+1),0,1.4)/L[2]
e=np.maximum(E,0)
hs=.55*shade(e,13)+.45*shade(e,22,5)
ao=np.clip((e-gaussian_filter(e,14))/900,-.35,.35)
lum=lambda a:(a@np.array([.3,.59,.11],np.float32))[...,None]
base=ne**1.35*.62+np.clip(bm*1.35,0,1)*.38
base=lum(base)+(base-lum(base))*1.12
col=base*(.25+.75*hs[...,None])*(1+ao[...,None])*np.array([1.03,1.0,.93],np.float32)
col=np.clip(col,0,1.2); col=col/(1+.12*col)
# sea: petrol ramp by depth with sculpted sea floor
d=np.clip(-E,0,7000); t=np.stack([np.interp(d,[0,60,220,1500,4000,6500],v) for v in ([.30,.20,.115,.062,.036,.020],[.55,.44,.30,.195,.135,.09],[.54,.46,.345,.245,.185,.135])],-1)
seac=t*(.35+.65*shade(np.minimum(E,0),7,1.2)[...,None])
lm=np.asarray(Image.fromarray((land*255).astype(np.uint8)).resize((w,h),Image.BICUBIC)).astype(np.float32)[...,None]/255
lm=np.clip(gaussian_filter(lm[...,0],1)*1.0,0,1)[...,None]
C=np.clip(col*lm+seac*(1-lm),0,1)
im=Image.fromarray((C*255).astype(np.uint8))
im.save(O+'/world-8k.jpg',quality=86); im.resize((4096,fh),Image.LANCZOS).save(O+'/world-4k.jpg',quality=88)

# ---- vector output for triangulation
def el(x,y): return map_coordinates(E,[[v/H*h-.5 for v in y],[v/W*w-.5 for v in x]],order=1,mode='nearest')
Es=E; E=gaussian_filter(np.maximum(E,0),3)
out=[]; SP=.32
for i,g in enumerate(geoms):
    ps=[p for p in polys(g.simplify(.012).buffer(-.022,join_style=2)) if p.area>.006]
    big_=max(ps,key=lambda p:p.area); L=polylabel(big_,.05)
    P=[]
    for p in ps:
        rings=[list(p.exterior.coords)[:-1]]+[list(q.coords)[:-1] for q in p.interiors if Polygon(q).area>.01]
        # densify
        R=[]
        for r in rings:
            q=[]
            for a,b in zip(r,r[1:]+r[:1]):
                k=max(1,int(np.hypot(b[0]-a[0],b[1]-a[1])/.4))
                q+=[(a[0]+(b[0]-a[0])*u/k,a[1]+(b[1]-a[1])*u/k) for u in range(k)]
            R.append(q)
        x0,y0,x1,y1=p.bounds; I=[]
        gy=np.arange(np.floor(y0/SP)*SP,y1,SP*.866)
        pts=np.array([(x+(j%2)*SP/2,y) for j,y in enumerate(gy) for x in np.arange(np.floor(x0/SP)*SP,x1,SP)]).reshape(-1,2)
        inn=p.buffer(-.1)
        if len(pts) and not inn.is_empty: I=pts[shapely.contains_xy(inn,pts[:,0],pts[:,1])].tolist()
        allp=[c for r in R for c in r]+I
        P.append(dict(rings=[len(r) for r in R],pts=[[round(a,4),round(b,4)] for a,b in allp],e=[int(v) for v in el([c[0] for c in allp],[c[1] for c in allp])]))
    m=idm==i+1; mean=float(np.maximum(Es[::2,::2][:fh,:fw],0)[m[:Es[::2].shape[0]]].mean())
    t=T['territories'][i]
    out.append(dict(id=t['id'],name=t['name'],zone=t['zone'],at=[round(t.get('at',[L.x])[0] if False else L.x,3),round(L.y,3)],r=round(L.distance(big_.exterior),2),area=round(g.area,1),elev=round(mean),P=P))
json.dump(dict(W=W,H=H,zones=T['zones'],t=out,adj=sorted(map(list,adj)),sea=sorted(map(list,sea))),open(D+'/mesh.json','w'))
nb=[[] for _ in range(n)]
for i,j in adj: nb[i].append(out[j]['id']); nb[j].append(out[i]['id'])
for i in range(n): print(out[i]['id'],out[i]['elev'],out[i]['r'],out[i]['at'],nb[i])
