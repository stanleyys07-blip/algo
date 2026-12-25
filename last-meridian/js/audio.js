/* All sound is synthesised here; there are no audio files. */
window.Sound = (() => {
  let ac, out, music, on = true, noise, beat;
  function start() {
    if (ac) { ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const comp = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = on ? .8 : 0; out.connect(comp).connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    music = ac.createGain(); music.gain.value = .16; music.connect(out);
    // slow minor drone that breathes, with a distant pulse
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; f.Q.value = 3; f.connect(music); const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = .045; lg.gain.value = 170; l.connect(lg).connect(f.frequency); l.start();
    [43.65, 65.41, 87.6, 103.83, 130.9].forEach((h, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = i % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = h; o.detune.value = i * 3 - 6; g.gain.value = .22 / (1 + i * .5); o.connect(g).connect(f); o.start(); });
    let n = 0; beat = setInterval(() => { if (!on || document.hidden) return; n++; thump(n % 4 ? 46 : 38, n % 4 ? .10 : .22, .5); if (n % 8 === 6) tone(207.6, .04, 1.8, 'triangle'); if (n % 8 === 0) tone(174.6, .04, 2.2, 'triangle'); }, 1700);
  }
  const env = (g, v, dur, t = ac.currentTime) => { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dur); };
  function tone(f, v, dur, type = 'sine', to = f) { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur); env(g, v, dur); o.connect(g).connect(out); o.start(); o.stop(t + dur); }
  const thump = (f, v, dur) => tone(f * 2.6, v, dur, 'sine', f * .7);
  function hiss(f0, f1, v, dur, type = 'lowpass', q = 1) { if (!ac) return; const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, v, dur); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur); }
  return {start, set(v) { on = v; if (out) out.gain.setTargetAtTime(v ? .8 : 0, ac.currentTime, .05); },
    click() { hiss(5000, 1800, .16, .045, 'bandpass', 2); tone(620, .05, .05, 'square', 420); }, deploy() { thump(70, .4, .16); hiss(2600, 500, .22, .09); }, order() { tone(392, .07, .09, 'triangle'); setTimeout(() => tone(587, .07, .13, 'triangle'), 60); }, no() { tone(150, .12, .14, 'square', 110); },
    message() { tone(523.2, .06, .1, 'triangle'); setTimeout(() => tone(784, .05, .16, 'triangle'), 80); },
    guns() { for (let i = 0; i < 7; i++) setTimeout(() => hiss(3200, 700, .13, .06), i * 42 + Math.random() * 16); }, boom(s = 1) { hiss(1500, 60, .75 * s, 1.1 * s); thump(44, .85 * s, .7); }, jet() { hiss(300, 2400, .28, .85, 'bandpass', 1.3); }, engine() { hiss(160, 90, .22, .7); },
    win() { [174.6, 220, 261.6, 349.2, 440].forEach((f, i) => setTimeout(() => tone(f, .16, 1.9, 'sawtooth'), i * 130)); thump(40, .8, 1.2); }, lose() { [220, 207.6, 174.6, 130.8].forEach((f, i) => setTimeout(() => tone(f, .13, 1.7, 'triangle'), i * 330)); }, zone() { [261.6, 349.2, 523.2].forEach((f, i) => setTimeout(() => tone(f, .10, .7, 'triangle'), i * 80)); thump(50, .5, .6); }, turn() { thump(48, .7, .8); hiss(900, 120, .22, .6); }};
})();
