# Last Meridian

A turn-based world conquest game that runs in the browser: a 3D map built from real elevation data, 86 territories in 15 theatres, six factions, and AI rivals. Everyone's orders resolve at the same time.

## Run it

```bash
cd last-meridian && python3 -m http.server 8000
```

Then open http://localhost:8000. It needs a web server (opening `index.html` directly will not load the textures) and a browser with WebGL2. There is no build step; any static host works.

## Files

- `js/rules.js`: rules, combat and AI, with no browser code. Balance numbers are at the top.
- `js/scene.js`: map shaders, armies, effects, camera and labels (three.js).
- `js/game.js`: screens, input and turn flow. `js/audio.js`: synthesised sound.
- `tools/territories.json`: which regions make up each territory, plus sea routes. Edited through `tools/mk_terr.py`.
- `tools/simulate.mjs`: plays AI-only games to check rules and balance: `node tools/simulate.mjs 60`.

## Rebuilding the map

Only needed after changing territories. Into one data folder put: `ne/` with Natural Earth's 50m countries, 50m states/provinces, 50m lakes and `NE2_LR_LC_SR_W` (in `ne/ne2`), `tiles/` with the 1,024 zoom-5 terrarium tiles from AWS Terrain Tiles saved as `x-y.png`, `earth-blue-marble.jpg` and `earth-night.jpg` from the `three-globe` npm package, and `npm i three@0.170.0 cdt2d esbuild`. Then:

```bash
python3 tools/mk_terr.py && python3 tools/build_map.py DATA assets && node tools/build_mesh.mjs DATA assets
```

## Credits

Natural Earth (public domain). AWS Terrain Tiles by Mapzen, using SRTM, GMTED2010 and ETOPO1. NASA Blue Marble and night lights. three.js (MIT). Saira typeface (SIL Open Font License, `assets/saira-LICENSE.txt`). Borders are drawn for play and take no position on real ones.
