// All sound is made live with Web Audio, no samples: engine, road, weather, nature, city, and an original
// score (plucked koto strings, shakuhachi, electric piano, pads, drums) that follows the place and the film.
(function () {
  const A = JLD.audio = {};
  let ctx = null, master, musicBus, sfxBus, ambBus, ambLP, noiseBuf, reverb, hall, driveShape;
  const st = { vol: { master: 0.8, music: 0.6, sfx: 0.8 }, station: 'lofi', mood: 0, scene: 'menu', film: null, filmT: 0 };
  A.state = st;

  A.start = function () {
    if (ctx) { if (ctx.state !== 'running' && ctx.state !== 'closed' && !document.hidden) ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // heard even with the iPhone's silent switch on
    ctx = new AC(); master = ctx.createGain(); master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25; comp.connect(master);
    musicBus = ctx.createGain(); musicBus.connect(comp); sfxBus = ctx.createGain(); sfxBus.connect(comp);
    ambLP = ctx.createBiquadFilter(); ambLP.type = 'lowpass'; ambLP.frequency.value = 18000; ambBus = ctx.createGain(); ambBus.connect(ambLP); ambLP.connect(sfxBus);
    reverb = ctx.createConvolver(); reverb.buffer = impulse(3.4, 2.6); const rv = ctx.createGain(); rv.gain.value = 0.42; reverb.connect(rv); rv.connect(musicBus);
    hall = ctx.createConvolver(); hall.buffer = impulse(1.5, 2); A.hallG = ctx.createGain(); A.hallG.gain.value = 0; hall.connect(A.hallG); A.hallG.connect(sfxBus);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    A.applyVolume(); buildLoops(); setInterval(tick, 60);
  };
  A.ctx = () => ctx;
  function impulse(sec, pow) { const n = ctx.sampleRate * sec | 0, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const k = 1 - i / n; lp += ((Math.random() * 2 - 1) - lp) * (0.15 + 0.6 * k); d[i] = lp * Math.pow(k, pow); } } return b; }
  A.applyVolume = function () { if (!ctx) return; master.gain.value = st.vol.master * 1.5; musicBus.gain.value = st.vol.music * 2; sfxBus.gain.value = st.vol.sfx; };
  const ramp = (p, v, t) => p.setTargetAtTime(v, ctx.currentTime, t || 0.08);
  function noise(type, freq, q, bus) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 0.7; const g = ctx.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(bus || ambBus); s.start(0, Math.random() * 2); return { f, g }; }

  // ---------- continuous layers ----------
  const L = {};
  function buildLoops() {
    // engine: a pulse train (one pulse per firing) through a soft clipper and two moving body resonances
    const n = 24, re = new Float32Array(n), im = new Float32Array(n); for (let i = 1; i < n; i++) im[i] = (i % 2 ? 1 : 0.62) / Math.pow(i, 1.05); const wave = ctx.createPeriodicWave(re, im);
    driveShape = ctx.createWaveShaper(); const cv = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; cv[i] = Math.tanh(x * 2.1); } driveShape.curve = cv;
    const mk = (type, g) => { const o = ctx.createOscillator(), a = ctx.createGain(); if (type) o.type = type; else o.setPeriodicWave(wave); a.gain.value = g; o.connect(a); a.connect(driveShape); o.start(); return o; };
    const e = L.engine = { o1: mk(null, 0.5), o2: mk(null, 0.34), sub: mk('sine', 0.5), lp: ctx.createBiquadFilter(), res: ctx.createBiquadFilter(), g: ctx.createGain(), air: noise('bandpass', 700, 0.8, sfxBus) };
    e.lp.type = 'lowpass'; e.lp.frequency.value = 400; e.res.type = 'peaking'; e.res.Q.value = 1.4; e.res.gain.value = 7; e.g.gain.value = 0; driveShape.connect(e.res); e.res.connect(e.lp); e.lp.connect(e.g); e.g.connect(sfxBus); e.g.connect(hall);
    e.lfo = ctx.createOscillator(); e.lfoG = ctx.createGain(); e.lfo.frequency.value = 7; e.lfoG.gain.value = 0.4; e.lfo.connect(e.lfoG); e.lfoG.connect(e.o1.frequency); e.lfoG.connect(e.o2.frequency); e.lfo.start();
    L.wind = noise('bandpass', 500, 0.5, sfxBus); L.tyre = noise('lowpass', 180, 0.8, sfxBus); L.hiss = noise('highpass', 3200, 0.3, sfxBus);
    L.rain = noise('highpass', 2600, 0.3); L.rainLow = noise('bandpass', 420, 0.6); L.wave1 = noise('lowpass', 520, 0.5); L.wave2 = noise('bandpass', 1700, 0.4); L.city = noise('lowpass', 210, 0.6); L.leaf = noise('bandpass', 2700, 0.35); L.river = noise('bandpass', 950, 0.5); L.cold = noise('bandpass', 620, 3.5);
    L.tyre.g.connect(hall);
  }
  const GEARS = [0, 28, 54, 86, 124, 166, 999]; let gear = 1, shiftT = 0, birdT = 1, cityT = 3, bellT = 8, chimeT = 4; A.gear = () => gear;
  // d: {speed m/s, throttle, vehicle, on, rain, snow, ambient, tunnel, offroad, inside}
  A.update = function (dt, d) {
    const kmh = d.speed * 3.6; let g = 1; while (kmh > GEARS[g] && g < 6) g++; if (g !== gear) { gear = g; shiftT = 0.16; } if (!ctx) return;
    shiftT = Math.max(0, shiftT - dt); const e = L.engine, v = d.vehicle && d.vehicle.engine || { f: 45, top: 6 }, lo = GEARS[gear - 1], hi = Math.min(GEARS[gear], 215), rpm = P01(gear === 1 ? 0.12 + 0.88 * kmh / hi : 0.42 + 0.58 * (kmh - lo) / (hi - lo)), thr = shiftT > 0 ? 0 : d.throttle;
    const base = v.f * (0.72 + rpm * (0.75 + v.top * 0.13)) * (1 + thr * 0.03), k = d.inside ? 0.72 : 1; ramp(e.o1.frequency, base, 0.06); ramp(e.o2.frequency, base * 1.503, 0.06); ramp(e.sub.frequency, base * 0.5, 0.06); ramp(e.res.frequency, 190 + rpm * 420, 0.08); ramp(e.lp.frequency, (240 + rpm * 1150 + thr * 1250) * k, 0.07);
    ramp(e.g.gain, d.on ? (0.034 + rpm * 0.034 + thr * 0.05) * (d.tunnel ? 1.35 : 1) : 0, d.on ? 0.1 : 0.22); ramp(e.air.f.frequency, 420 + rpm * 1500, 0.1); ramp(e.air.g.gain, d.on ? thr * (0.012 + rpm * 0.022) : 0, 0.1); ramp(A.hallG.gain, d.tunnel ? 0.75 : 0, 0.3);
    const s = Math.min(1, kmh / 170), on = d.on ? 1 : 0, open = d.tunnel ? 0 : 1, amb = d.ambient, t = ctx.currentTime, swell = 0.55 + 0.45 * Math.sin(t * 0.52), gust = 0.7 + 0.3 * Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1);
    ramp(ambLP.frequency, d.inside ? 2400 : 18000, 0.2); ramp(L.wind.g.gain, on * s * s * 0.17 * k, 0.3); ramp(L.wind.f.frequency, 260 + s * 760, 0.3); ramp(L.tyre.g.gain, on * (s * 0.13 + (d.offroad ? 0.24 * Math.min(1, s * 4) : 0)), 0.18); ramp(L.hiss.g.gain, on * s * d.rain * 0.05, 0.3);
    ramp(L.rain.g.gain, d.rain * 0.075 * open, 0.5); ramp(L.rainLow.g.gain, d.rain * (d.inside ? 0.2 : 0.06) * open, 0.5); ramp(L.wave1.g.gain, amb === 'waves' ? 0.17 * swell * open : 0, 0.5); ramp(L.wave2.g.gain, amb === 'waves' ? 0.045 * Math.pow(swell, 3) * open : 0, 0.5);
    ramp(L.city.g.gain, amb === 'city' ? 0.12 * open : 0, 0.5); ramp(L.leaf.g.gain, (amb === 'birds' ? 0.016 : amb === 'wind' ? 0.02 : 0) * gust * open, 0.6); ramp(L.river.g.gain, amb === 'river' ? 0.12 : 0, 0.8); ramp(L.cold.g.gain, (amb === 'wind' ? 0.05 : 0) * gust * open + d.snow * 0.02, 0.6); ramp(L.cold.f.frequency, 480 + gust * 260, 0.8);
    birdT -= dt; cityT -= dt; bellT -= dt; chimeT -= dt;
    if ((amb === 'birds' || amb === 'river') && open && birdT < 0 && d.rain < 0.3) { Math.random() < 0.28 ? warbler() : chirp(); birdT = 1.6 + Math.random() * 4.5; }
    if (amb === 'waves' && open && birdT < 0) { gull(); birdT = 5 + Math.random() * 9; }
    if (amb === 'city' && open && cityT < 0) { Math.random() < 0.5 ? crossing() : horn(); cityT = 7 + Math.random() * 9; }
    if (st.scene === 'cinematic' && /kyoto|nara|nikko|hiroshima|hakone/.test(st.film || '') && bellT < 0) { bell(); bellT = 17 + Math.random() * 8; }
    if (st.scene === 'cinematic' && chimeT < 0 && amb !== 'city') { windChime(); chimeT = 7 + Math.random() * 9; }
  };
  const P01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  A.silenceDrive = function () { if (!ctx) return; for (const k in L) if (L[k].g) ramp(L[k].g.gain, 0, 0.3); ramp(L.engine.air.g.gain, 0, 0.3); };

  // ---------- small one-shot voices ----------
  function tone(f, t, dur, type, vol, f2, bus, rev, atk) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (atk || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(bus || sfxBus); if (rev) g.connect(reverb); o.start(t); o.stop(t + dur + 0.02); return o; }
  function burst(freq, t, dur, vol, type, q, bus) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q || 0.8; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(bus || sfxBus); s.start(t, Math.random() * 2); s.stop(t + dur + 0.02); }
  const chirp = () => { const t = ctx.currentTime, n = 2 + Math.random() * 4 | 0, f = 2300 + Math.random() * 1900, v = 0.008 + Math.random() * 0.014; for (let i = 0; i < n; i++) tone(f * (1 + (i % 2) * 0.08), t + i * 0.12, 0.085, 'sine', v, f * 1.45, ambBus); };
  const warbler = () => { const t = ctx.currentTime, v = 0.02; const o = tone(1650, t, 0.8, 'sine', v, 1700, ambBus, true, 0.3); void o; tone(2100, t + 0.86, 0.12, 'sine', v, 3100, ambBus, true); tone(3000, t + 0.99, 0.11, 'sine', v, 2300, ambBus, true); tone(2300, t + 1.12, 0.24, 'sine', v, 1700, ambBus, true); }; // "hoo-hokekyo", the spring bush warbler
  const gull = () => { const t = ctx.currentTime; for (let i = 0; i < 3; i++) tone(1250 - i * 60, t + i * 0.34, 0.27, 'triangle', 0.012, 820, ambBus, true, 0.05); };
  const horn = () => { const t = ctx.currentTime; for (const f of [392, 494]) tone(f, t, 0.3, 'square', 0.0035, f * 0.995, ambBus, true, 0.03); };
  const crossing = () => { const t = ctx.currentTime; for (let i = 0; i < 4; i++) { tone(1175, t + i * 0.62, 0.12, 'sine', 0.012, 1150, ambBus); tone(932, t + i * 0.62 + 0.16, 0.2, 'sine', 0.012, 915, ambBus); } }; // pedestrian signal cuckoo
  const bell = () => { const t = ctx.currentTime; for (const [r, v, d] of [[1, 0.09, 9], [2.02, 0.04, 6], [2.74, 0.03, 4.5], [3.9, 0.014, 2.5], [5.2, 0.008, 1.4]]) tone(98 * r, t, d, 'sine', v, 97.4 * r, ambBus, true, 0.012); burst(260, t, 0.12, 0.06, 'lowpass'); };
  const windChime = () => { const t = ctx.currentTime, f = 2093; for (let i = 0; i < 3; i++) tone(f * [1, 1.335, 1.498][Math.random() * 3 | 0], t + i * (0.13 + Math.random() * 0.2), 1.6, 'sine', 0.006, 0, ambBus, true); };

  A.sfx = function (kind) {
    if (!ctx) return; const t = ctx.currentTime;
    if (kind === 'click') { tone(1320, t, 0.05, 'sine', 0.05); burst(3400, t, 0.02, 0.03); }
    else if (kind === 'select') { pluck(74, t, 0.16, sfxBus); pluck(81, t + 0.07, 0.12, sfxBus); }
    else if (kind === 'bump') { burst(140, t, 0.25, 0.4, 'lowpass'); tone(80, t, 0.2, 'sine', 0.25, 40); burst(2300, t, 0.12, 0.05); }
    else if (kind === 'shutter') { burst(4200, t, 0.04, 0.22); burst(2400, t + 0.07, 0.06, 0.18); }
    else if (kind === 'doorOpen') { burst(1500, t, 0.03, 0.2); burst(420, t + 0.015, 0.1, 0.2, 'lowpass'); tone(190, t + 0.05, 0.25, 'sine', 0.012, 240); }
    else if (kind === 'door') { burst(240, t, 0.2, 0.5, 'lowpass'); tone(92, t, 0.17, 'sine', 0.28, 48); burst(1800, t + 0.012, 0.04, 0.09); }
    else if (kind === 'engineOff') { tone(52, t, 0.55, 'sawtooth', 0.05, 20); for (let i = 0; i < 5; i++) burst(2600, t + 1 + i * (0.7 + i * 0.22), 0.012, 0.03); } // cooling metal ticks
    else if (kind === 'chime') [74, 77, 81, 86].forEach((m, i) => pluck(m, t + i * 0.13, 0.15, sfxBus, true));
    else if (kind === 'step') { burst(1100, t, 0.05, 0.085); tone(130, t, 0.05, 'sine', 0.06, 70); }
    else if (kind === 'snowstep') { burst(2700, t, 0.11, 0.07); burst(700, t + 0.02, 0.09, 0.06); }
    else if (kind === 'camera') burst(900, t, 0.07, 0.06);
  };

  // ---------- instruments ----------
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12), strings = {};
  // plucked string (Karplus-Strong), rendered once per base note
  function stringBuf(m) { if (strings[m]) return strings[m]; const sr = ctx.sampleRate, n = sr * 2.8 | 0, b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0), N = Math.round(sr / mtof(m)), q = new Float32Array(N); let lp = 0; for (let i = 0; i < N; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.62; q[i] = lp - (i > N * 0.18 ? 0 : 0); } let mx = 0; for (let i = 0; i < n; i++) { const j = i % N, a = q[j], c = q[(j + 1) % N]; d[i] = a; q[j] = (a * 0.52 + c * 0.48) * 0.9968; mx = Math.max(mx, Math.abs(a)); } for (let i = 0; i < n; i++) d[i] = d[i] / mx * (1 - Math.pow(i / n, 3)); return (strings[m] = b); }
  function pluck(m, t, vol, bus, rev, bend) { const base = Math.round(m / 5) * 5, s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = stringBuf(base); const r = Math.pow(2, (m - base) / 12); s.playbackRate.setValueAtTime(bend ? r * Math.pow(2, -bend / 12) : r, t); if (bend) s.playbackRate.linearRampToValueAtTime(r, t + 0.16); g.gain.value = vol; s.connect(g); g.connect(bus || musicBus); if (rev !== false) g.connect(reverb); s.start(t); s.stop(t + 2.7); }
  function flute(m, t, dur, vol) { // shakuhachi: soft attack, slow vibrato, breath
    const f = mtof(m), o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), g2 = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = 'sine'; o2.type = 'triangle'; o.frequency.setValueAtTime(f * 0.965, t); o.frequency.linearRampToValueAtTime(f, t + 0.13); o2.frequency.value = f * 2; g2.gain.value = 0.13; l.frequency.value = 4.7; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.009, t + Math.min(1, dur * 0.7)); l.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.14); g.gain.linearRampToValueAtTime(vol * 0.8, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur); o.connect(g); o2.connect(g2); g2.connect(g); g.connect(musicBus); g.connect(reverb);
    const s = ctx.createBufferSource(), bf = ctx.createBiquadFilter(), bg = ctx.createGain(); s.buffer = noiseBuf; bf.type = 'bandpass'; bf.frequency.value = f * 2; bf.Q.value = 2; bg.gain.setValueAtTime(0.0001, t); bg.gain.linearRampToValueAtTime(vol * 0.32, t + 0.05); bg.gain.exponentialRampToValueAtTime(vol * 0.05, t + 0.35); bg.gain.linearRampToValueAtTime(0.0001, t + dur); s.connect(bf); bf.connect(bg); bg.connect(reverb); bg.connect(musicBus);
    for (const x of [o, o2, l]) { x.start(t); x.stop(t + dur + 0.05); } s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function pad(m, t, dur, vol, cut) { const g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cut * 0.55, t); f.frequency.linearRampToValueAtTime(cut, t + dur * 0.45); f.frequency.linearRampToValueAtTime(cut * 0.5, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.35); g.gain.linearRampToValueAtTime(vol * 0.8, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.25); for (const c of [-6, 5]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = c; o.connect(f); o.start(t); o.stop(t + dur * 1.25 + 0.05); } f.connect(g); g.connect(musicBus); g.connect(reverb); }
  function epiano(m, t, dur, vol) { const c = ctx.createOscillator(), md = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), f = mtof(m); c.frequency.value = f; md.frequency.value = f * 2; mg.gain.setValueAtTime(f * 1.1, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + dur * 0.6); md.connect(mg); mg.connect(c.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); c.connect(g); g.connect(musicBus); g.connect(reverb); c.start(t); md.start(t); c.stop(t + dur + 0.02); md.stop(t + dur + 0.02); }
  const bass = (m, t, dur, vol) => { tone(mtof(m), t, dur, 'sine', vol, 0, musicBus, false, 0.02); tone(mtof(m + 12), t, dur * 0.5, 'triangle', vol * 0.18, 0, musicBus, false, 0.01); };
  const kick = (t, v) => tone(118, t, 0.28, 'sine', v, 42, musicBus), snare = (t, v) => { burst(1900, t, 0.16, v, 'bandpass', 0.6, musicBus); tone(190, t, 0.09, 'triangle', v * 0.5, 140, musicBus); }, hat = (t, v) => burst(7800, t, 0.045, v, 'highpass', 0.7, musicBus);
  const taiko = (t, v) => { tone(86, t, 1.1, 'sine', v, 47, musicBus, true); burst(210, t, 0.12, v * 0.5, 'lowpass', 0.7, musicBus); };

  // ---------- composition: four-bar phrases with question and answer, built from a small motif ----------
  const SC = { yo: [0, 2, 5, 7, 9], in: [0, 1, 5, 7, 8], maj: [0, 2, 4, 7, 9], min: [0, 3, 5, 7, 10], ryu: [0, 4, 5, 7, 11] };
  const CH = { warm: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]], pop: [[5, 9, 12, 16], [7, 11, 14, 17], [4, 7, 11, 14], [9, 12, 16, 19]], night: [[0, 3, 7, 10], [8, 12, 15, 19], [5, 8, 12, 15], [7, 10, 14, 17]], open: [[0, 7, 14], [5, 12, 19], [-3, 4, 12], [7, 14, 17]], still: [[0, 7, 12], [-4, 3, 8], [5, 12, 17], [7, 12, 19]] };
  const STYLE = { lofi: { bpm: 76, sc: 'maj', ch: 'warm', root: 50, lead: 'ep', beat: 'lofi', swing: 0.16 }, citypop: { bpm: 106, sc: 'maj', ch: 'pop', root: 48, lead: 'ep', beat: 'pop' }, koto: { bpm: 66, sc: 'in', ch: 'still', root: 50, lead: 'koto', fl: 0.5 }, night: { bpm: 82, sc: 'min', ch: 'night', root: 45, lead: 'ep', beat: 'lofi', swing: 0.1 }, menu: { bpm: 68, sc: 'yo', ch: 'open', root: 50, lead: 'koto', fl: 0.7 } };
  const FILM = { fuji: ['yo', 'open', 50], kyoto: ['in', 'still', 52], tokyo: ['min', 'night', 45], osaka: ['maj', 'warm', 48], hakone: ['yo', 'open', 47], kawaguchi: ['maj', 'open', 50], nara: ['in', 'still', 50], nikko: ['yo', 'open', 45], hokkaido: ['min', 'night', 47], hiroshima: ['ryu', 'warm', 48] };
  let nextT = 0, step = 0, motif = null, variation = 0; const newMotif = () => { const m = []; let d = 5 + (Math.random() * 3 | 0); for (const b of [0, 3, 4, 6, 8, 11, 12]) if (Math.random() < 0.78 || b === 0) { d = Math.max(3, Math.min(11, d + [-2, -1, -1, 1, 1, 2][Math.random() * 6 | 0])); m.push([b, d]); } return m; };
  const deg = (S, d) => { const s = SC[S.sc], n = s.length; return S.root + 12 + s[((d % n) + n) % n] + 12 * (Math.floor(d / n) - 1); };
  A.setStation = id => { st.station = id; step = 0; motif = null; }; A.setScene = (s, id) => { if (st.scene !== s || s === 'cinematic') { step = 0; motif = null; } st.scene = s; st.film = id || null; st.filmT = 0; bellT = 20; }; A.setMood = m => { st.mood = m; }; A.filmTime = t => { st.filmT = t; };
  function tick() {
    if (!ctx || ctx.state !== 'running') return; const cine = st.scene === 'cinematic', id = st.scene === 'drive' ? st.station : st.scene; if (id === 'off') { nextT = 0; return; }
    let S = STYLE[id]; if (cine) { const f = FILM[st.film] || FILM.fuji; S = { bpm: 62, sc: f[0], ch: f[1], root: f[2], lead: 'film' }; } S = S || STYLE.lofi; const e = 60 / S.bpm / 2; if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.06;
    while (nextT < ctx.currentTime + 0.26) { play(S, nextT + (S.swing && step % 2 ? e * S.swing : 0), step, e, cine); nextT += e; step++; }
  }
  function play(S, t, s, e, cine) {
    const shift = st.scene === 'drive' ? [0, 2, -2, 0, -5][st.mood || 0] || 0 : 0; S = Object.assign({}, S, { root: S.root + shift }); const beat = s % 8, bar = s / 8 | 0, half = s % 16, ph = (s / 16 | 0) % 4, ch = CH[S.ch][bar % 4], T = st.filmT;
    if (!motif || s % 128 === 0) { motif = newMotif(); variation = 0; } if (s % 64 === 0) variation++;
    // how full the arrangement is: films follow their picture, the road breathes slowly
    const full = cine ? (T < 12 ? 0.35 : T < 28 ? 0.12 : T < 50 ? 0.45 : T < 76 ? 1 : 0.5) : 0.55 + 0.45 * Math.sin(bar * 0.2);
    if (beat === 0) { if (!cine || T > 1) for (const n of ch) pad(S.root + 12 + n, t, e * 8, (cine ? 0.011 + full * 0.017 : 0.013), 500 + full * 1100); if (S.beat || (cine && full > 0.4)) bass(S.root - 12 + ch[0], t, e * 5, cine ? 0.1 * full : 0.13); }
    if (S.beat && beat === 5) bass(S.root - 12 + ch[0] + 7, t, e * 2.5, 0.08);
    if (S.beat === 'lofi') { if (beat === 0 || (beat === 5 && bar % 2)) kick(t, 0.24); if (beat === 4) snare(t, 0.055); hat(t, beat % 2 ? 0.01 : 0.018); }
    if (S.beat === 'pop') { if (beat === 0 || beat === 3 || beat === 4) kick(t, beat === 3 ? 0.14 : 0.27); if (beat === 2 || beat === 6) snare(t, 0.085); hat(t, beat % 2 ? 0.028 : 0.014); }
    // melody: phrase A, answer (shifted), A again with a new ending, long rest note
    const note = motif.find(m => m[0] === half), up = [0, 1, 0, -1][ph], rest = ph === 3 && half > 6;
    if (note && !rest) { const d = note[1] + up + (ph === 2 && half > 8 ? 1 : 0), m = deg(S, d), h = 0.8 + Math.random() * 0.3; if (S.lead === 'ep') { epiano(m, t, 1.6, 0.042 * h); if (Math.random() < 0.3) epiano(deg(S, d + 2), t, 1.4, 0.022); } else if (S.lead === 'koto') { pluck(m, t, 0.2 * h, musicBus, true, Math.random() < 0.18 ? 1 : 0); if (half === 0) pluck(deg(S, d - 5), t + 0.03, 0.13, musicBus); } else if (full > 0.3 || half === 0) { pluck(m, t, (0.08 + 0.06 * full) * h, musicBus, true, Math.random() < 0.2 ? 1 : 0); if (full > 0.8) { pluck(deg(S, d - 5), t + 0.02, 0.07, musicBus); if (half % 4 === 0) flute(deg(S, d), t, e * 3.6, 0.042); } } }
    if (S.fl && ph === 1 && half === 8 && variation % 2 && Math.random() < S.fl) flute(deg(S, motif[0][1] + 2), t, e * 6, 0.03);
    if (S.beat && beat === 2) for (const n of ch.slice(1)) epiano(S.root + 12 + n, t, 0.9, 0.013);
    if (cine) { if (T > 50 && T < 76 && beat === 0) taiko(t, 0.16); if (T > 50 && T < 76 && bar % 2 && beat === 6) taiko(t, 0.08); if (T > 46 && T < 51 && s % 2 === 0) taiko(t, 0.03 + (T - 46) * 0.016); if (T > 30 && T < 48 && half === 4 && ph % 2 === 0) flute(deg(S, motif[0][1] + 1), t, e * 7, 0.034); if (full > 0.8 && beat % 2) pluck(deg(S, 2 + (s * 3) % 7), t, 0.035, musicBus); }
  }
})();
