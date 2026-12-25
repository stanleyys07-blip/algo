// Loads the rules and every map for the command-line tools.
import '../server/globals.js'; import fs from 'fs';
export const ids = ['world', 'malaysia', 'semenanjung', 'borneo', 'klang', 'asean'];
for (const f of [...ids.map(k => k === 'world' ? 'assets/map.js' : `assets/maps/${k}/map.js`), 'js/rules.js', 'js/replay.js']) (0, eval)(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
export const boards = Object.fromEntries(ids.map(k => [k, LM.create(MAPS[k])]));
