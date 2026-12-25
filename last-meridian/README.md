# Last Meridian

A turn-based world conquest game that runs in the browser: 3D maps built from real elevation data, six factions, and AI rivals. Everyone's orders resolve at the same time. Each player starts by picking three territories anywhere on the map; the first is their headquarters.

## Maps

| Map | Territories | Drawn from |
| --- | --- | --- |
| The World | 86 | countries and regions |
| Malaysia | 49 | districts, joined up |
| Peninsular Malaysia | 65 | districts |
| Sabah & Sarawak | 50 | districts |
| Klang Valley | 30 | parliamentary constituencies |
| Southeast Asia | 46 | states and provinces |

Only the chosen map is downloaded (2 to 6 MB each).

## Replays

Every finished match can be watched again from the end screen, or from "Replays" on the title screen, which keeps the last six in the browser. "Share replay" makes a link that holds the whole match, so nothing is stored on a server. Links from online matches include the names players used. Online, a full replay is sent only once the match is over, so it cannot reveal anything through fog.

## Interface options

Settings > Customise interface: panel colour, size and transparency, side of the orders list, satellite, night or atlas map, names, army counts, animation speed, and faction colours (standard, colour-blind safe, or your own). Saved in the browser.

## Run it

```bash
cd last-meridian && python3 -m http.server 8000
```

Then open http://localhost:8000. It needs a web server (opening `index.html` directly will not load the textures) and a browser with WebGL2. There is no build step; any static host works for single-player.

## Multiplayer

"Play with friends" appears when the page is served by the match server, a Cloudflare Worker with one Durable Object per match.

Try it locally (open http://localhost:8787 in two different browsers, or one normal and one private window):

```bash
npm install && npm run dev
```

Put it online (needs a Cloudflare account; the first command opens a browser to sign in):

```bash
npx wrangler login
```

```bash
npm run deploy
```

Or deploy from GitHub with nothing installed: in the Cloudflare dashboard, create an application from this repository named `last-meridian`, with root directory `last-meridian`, no build command, and deploy command `npx wrangler deploy`. Under Settings > Build > Branch control, choose the branch that contains this folder. Every push to it then goes live.

How it behaves:

- The server owns the match. Browsers send orders, the server checks and resolves them, and each player is sent only what they can see.
- A turn resolves when everyone is ready or the timer runs out. Orders made so far still count.
- A player offline for 60 seconds is no longer waited for, and AI plays their turns until they return. If everyone leaves, the match pauses.
- Chat has a tab for everyone and one per player. Private messages are sent only to the two people involved, and an offline player gets theirs on return. They are not end-to-end encrypted: whoever runs the server could read them in its storage. The room keeps the latest 60 public and 60 private messages; each player can send 5 every 8 seconds, and can mute others from their tab.
- Two players can ally from each other's chat tab. Allies cannot attack or airstrike each other and share sight in fog. Each player can have one ally. Only the pair is told. Ending an alliance leaves it in force for the current turn and the next one. It ends at once when only two sides are left, and there is always a single winner.
- Rooms are deleted after 24 hours without anyone in them.
- There are no accounts. A random ID in the browser holds your seat, so rejoin from the same browser.
- Anyone who can reach the site can create rooms; add a Cloudflare rate-limiting rule on `/api/rooms` before sharing it widely.

## Files

- `js/rules.js`: rules, combat and AI, with no browser code. Balance numbers are at the top.
- `js/scene.js`: map shaders, armies, effects, camera and labels (three.js).
- `js/game.js`: screens, input and turn flow. `js/audio.js`: synthesised sound.
- `js/ui.js`: interface options. `js/replay.js`: packs replays into links.
- `js/net.js`: browser side of the match connection.
- `server/room.js`: match logic (lobby, turns, timers, dropouts), no network code. `server/view.js`: what each player may see. `server/worker.js`: the Cloudflare host. `wrangler.jsonc`: its settings.
- `tools/test-rooms.mjs`: plays online matches with bad input, dropouts and fog-leak checks. `npm test` runs all tests.
- `tools/territories.json`: which regions make up each territory, plus sea routes. Edited through `tools/mk_terr.py`.
- `tools/simulate.mjs`: plays AI-only games to check rules and balance: `node tools/simulate.mjs 60 klang`.

## Rebuilding the regional maps

Territories, theatres and sea routes are in `tools/regions.txt`. Into one data folder put `d1.json` (districts, `administrative_2_district.geojson`) and `electoral_0_parlimen.json` from the Department of Statistics Malaysia's open data repository, `ne10.geojson` (Natural Earth 10m states/provinces), and `npm i three@0.170.0 cdt2d esbuild`. Elevation and land cover download themselves; Southeast Asia takes several minutes. Needs Python with numpy, scipy, shapely, rasterio and Pillow.

```bash
python3 tools/build_region.py malaysia DATA assets/maps/malaysia && node tools/build_mesh.mjs DATA DATA/malaysia.json assets/maps/malaysia && python3 tools/build_thumb.py DATA/malaysia.json assets/maps/malaysia/map-s.jpg assets/maps/malaysia/thumb.jpg
```

A new map also needs a line in `index.html`, `server/worker.js`, `tools/maps.mjs`, and `ORDER` and `FOCUS` in `js/game.js`.

## Rebuilding the world map

Only needed after changing territories. Into one data folder put: `ne/` with Natural Earth's 50m countries, 50m states/provinces, 50m lakes and `NE2_LR_LC_SR_W` (in `ne/ne2`), `tiles/` with the 1,024 zoom-5 terrarium tiles from AWS Terrain Tiles saved as `x-y.png`, `earth-blue-marble.jpg` and `earth-night.jpg` from the `three-globe` npm package, and `npm i three@0.170.0 cdt2d esbuild`. Then:

```bash
python3 tools/mk_terr.py && python3 tools/build_map.py DATA assets && node tools/build_mesh.mjs DATA DATA/mesh.json assets three
```

## Credits

Malaysian district and constituency boundaries: Department of Statistics Malaysia, Open Data Licence. Land cover on the regional maps: © ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium, CC BY 4.0. Natural Earth (public domain). AWS Terrain Tiles by Mapzen, using SRTM, GMTED2010 and ETOPO1. NASA Blue Marble and night lights. three.js (MIT). Saira typeface (SIL Open Font License, `assets/saira-LICENSE.txt`). Borders are drawn for play and take no position on real ones.
