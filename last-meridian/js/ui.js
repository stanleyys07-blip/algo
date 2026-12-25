/* Player-chosen look of the interface: colours, sizes, what is shown. window.UI */
window.UI = (() => {
  const {FACTIONS} = LM, STANDARD = FACTIONS.map(f => f.color);
  // Chosen so the closest pair stays far apart in normal, red-weak, green-weak and blue-weak vision.
  const SAFE = ['#34afff', '#ff3500', '#148c68', '#f5ce57', '#ab80c8', '#e9edf0'];
  const DEFAULTS = {theme: 'petrol', style: 'satellite', text: 1, solid: 90, side: 'left', names: 'auto', zones: true, badge: 1, pace: 1, colors: 'standard', custom: STANDARD, standings: true, tips: true};
  // Lightness steps shared by every theme: inputs, panels, sheets, buttons, hover, lines, empty.
  const STEPS = [['--p0', .175], ['--deep', .195], ['--p2', .228], ['--slate', .252], ['--hover', .328], ['--line', .372], ['--off', .388]], TINT = {petrol: [212, .032], graphite: [240, .004], navy: [268, .055], olive: [118, .034], oxblood: [18, .05]};
  const OPTIONS = [
    ['Panels', [
      ['theme', 'Colour', [['petrol', 'Petrol'], ['graphite', 'Graphite'], ['navy', 'Navy'], ['olive', 'Olive'], ['oxblood', 'Oxblood']]],
      ['text', 'Size', [[.9, 'Small'], [1, 'Normal'], [1.15, 'Large'], [1.3, 'Largest']]],
      ['solid', 'Background', [[62, 'See-through'], [90, 'Normal'], [100, 'Solid']]],
      ['side', 'Orders list', [['left', 'Left'], ['right', 'Right']]],
      ['standings', 'Standings', [[true, 'Show'], [false, 'Hide']]],
      ['tips', 'Hints', [[true, 'Show'], [false, 'Hide']]],
    ]],
    ['Map', [
      ['style', 'Look', [['satellite', 'Satellite'], ['night', 'Night'], ['atlas', 'Atlas']]],
      ['names', 'Territory names', [['auto', 'Up close'], ['always', 'Always'], ['never', 'On hover']]],
      ['zones', 'Theatre names', [[true, 'Show'], [false, 'Hide']]],
      ['badge', 'Army counts', [[.85, 'Small'], [1, 'Normal'], [1.25, 'Large']]],
      ['pace', 'Turn animation', [[.7, 'Slow'], [1, 'Normal'], [1.8, 'Fast']]],
    ]],
    ['Faction colours', [['colors', 'Palette', [['standard', 'Standard'], ['safe', 'Colour-blind safe'], ['custom', 'Your own']]]]],
  ];
  const HEX = /^#[0-9a-f]{6}$/i, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const lum = c => c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
  // Dark text sits on faction colours, so a very dark pick is lightened until it can be read.
  function readable(h) { let c = rgb(h); for (let i = 0; i < 40 && lum(c) < .2; i++) c = c.map(v => v + (255 - v) * .06); return hex(c); }
  function clean(p) { const o = {...DEFAULTS, ...(p && typeof p === 'object' ? p : {})}; for (const [, rows] of OPTIONS) for (const [k,, items] of rows) if (!items.some(i => i[0] === o[k])) o[k] = DEFAULTS[k]; o.custom = STANDARD.map((c, i) => HEX.test(o.custom?.[i]) ? o.custom[i] : c); return o; }
  const palette = u => u.colors === 'safe' ? SAFE : u.colors === 'custom' ? u.custom.map(readable) : STANDARD;
  function twins(cols) { for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) { const a = rgb(cols[i]), b = rgb(cols[j]); if (Math.hypot(...a.map((v, k) => v - b[k])) < 70) return [j, i]; } return null; }
  function apply(u) {
    const r = document.documentElement.style, b = document.body.classList; for (const [k, l] of STEPS) u.theme === 'petrol' ? r.removeProperty(k) : r.setProperty(k, `oklch(${l} ${TINT[u.theme][1]} ${TINT[u.theme][0]})`);
    r.setProperty('--zoom', u.text); r.setProperty('--solid', u.solid + '%'); b.toggle('flip', u.side === 'right'); b.toggle('no-standings', !u.standings); b.toggle('no-tips', !u.tips); palette(u).forEach((c, i) => FACTIONS[i].color = c);
  }
  return {DEFAULTS, OPTIONS, STANDARD, clean, apply, palette, twins};
})();
