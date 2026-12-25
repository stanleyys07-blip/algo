"""Draws the small preview used in the map picker. Usage: python3 build_thumb.py <map-json> <map-image> <out.jpg>"""
import sys, json, numpy as np
from PIL import Image, ImageDraw, ImageFilter
J, I, O = sys.argv[1:]; M = json.load(open(J)); W, H = M['W'], M['H']; im = Image.open(I).convert('RGB'); s = im.width / W
R = [[p['pts'][:p['rings'][0]] for p in t['P']] for t in M['t']]; xs = [x for t in R for r in t for x, _ in r]; ys = [y for t in R for r in t for _, y in r]
x0, x1, y0, y1 = min(xs) - 4, max(xs) + 4, min(ys) - 4, max(ys) + 4; cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; w = max(x1 - x0, (y1 - y0) * 1.7); h = w / 1.7; TW, TH = 1020, 600
p = int(max(0, w / 2 - cx, cx + w / 2 - W, h / 2 - cy, cy + h / 2 - H) * s) + 2; im = Image.fromarray(np.pad(np.asarray(im), ((p, p), (p, p), (0, 0)), 'edge'))
if p > 2: # past the edge of the map: open water, softened so no streaks show
    soft = im.resize((im.width // 40, im.height // 40), Image.BILINEAR).filter(ImageFilter.GaussianBlur(5)).resize(im.size, Image.BICUBIC); k = Image.new('L', im.size, 0); ImageDraw.Draw(k).rectangle([p + 40, p + 40, im.width - p - 40, im.height - p - 40], fill=255); im = Image.composite(im, soft, k.resize((im.width // 20, im.height // 20)).filter(ImageFilter.GaussianBlur(2)).resize(im.size, Image.BICUBIC))
box = [round(v * s) + p for v in (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)]; base = im.crop(box).resize((TW, TH), Image.LANCZOS)
f = lambda r: [((x - cx + w / 2) * TW / w, (y - cy + h / 2) * TH / h) for x, y in r]
cols = [(226, 178, 92), (196, 92, 72), (110, 168, 190), (206, 200, 168), (142, 128, 178), (128, 168, 104), (214, 132, 88), (92, 148, 140)]; zone = {z['id']: cols[i % 8] for i, z in enumerate(M['zones'])}
tint = base.copy(); d = ImageDraw.Draw(tint)
for t, rs in zip(M['t'], R):
    for r in rs: d.polygon(f(r), fill=zone[t['zone']])
base = Image.blend(base, tint, .42); d = ImageDraw.Draw(base)
for t, rs in zip(M['t'], R):
    for r in rs: p = f(r); d.line(p + p[:1], fill=(16, 24, 24), width=2)
base.resize((510, 300), Image.LANCZOS).save(O, quality=82)
