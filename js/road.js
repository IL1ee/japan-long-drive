// The highway as data: route blending, a real 3D centre line, terrain profile, scenery sections, time of day.
// Nothing here draws; world.js turns it into geometry.
(function () {
  const P = JLD.px, R = JLD.road = {};
  const SEG = R.SEG = 5;                 // metres per segment
  R.HALF = 6.4;                          // edge line distance incl. shoulder (3 lanes of 3.6 m)
  R.LANES = [-3.6, 0, 3.6];
  const GUARD = R.GUARD = 7.7;           // guardrail distance
  R.quality = 2;

  // ---------- biome blending along the route ----------
  R.routeMix = function (route, frac) {
    let i = 0; while (i < route.length - 1 && frac >= route[i + 1][1]) i++;
    const a = route[i][0], next = route[i + 1];
    if (next) { const w = 0.05, e = next[1]; if (frac > e - w) return [a, next[0], P.smooth(P.clamp((frac - (e - w)) / w, 0, 1))]; }
    return [a, a, 0];
  };
  // one flat list of look values per biome, mixed linearly during a transition
  R.look = function (a, b, t) {
    const A = JLD.LOOK[a], B = JLD.LOOK[b], o = { a, b, t };
    for (const k in A) o[k] = Array.isArray(A[k]) ? P.mix(A[k], B[k], t) : P.lerp(A[k], B[k], t);
    return o;
  };

  // ---------- scenery sections: every stretch of road is one composed scene ----------
  // [name, length in segments, flags]
  const SECTIONS = {
    sakura: [['avenue', 70], ['village', 56], ['paddies', 60], ['avenue', 60], ['shrine', 40], ['river', 34, { bridge: true }], ['orchard', 60]],
    forest: [['deep', 80], ['gorge', 34, { bridge: true }], ['deep', 60], ['shrinewood', 44], ['deep', 70], ['clearing', 44]],
    bamboo: [['grove', 80], ['teahouse', 44], ['grove', 60], ['creek', 26, { bridge: true }], ['grove', 50], ['village', 50]],
    mountain: [['slope', 60], ['tunnel', 64, { tunnel: true }], ['vista', 60], ['gorge', 48, { bridge: true }], ['slope', 60], ['tunnel', 48, { tunnel: true }], ['vista', 56]],
    coast: [['seawall', 66], ['harbour', 54], ['cliff', 56], ['bay', 60, { bridge: true }], ['seawall', 60], ['headland', 50]],
    neon: [['downtown', 80], ['crossing', 40], ['downtown', 70], ['canal', 36, { bridge: true }], ['towers', 70]],
    snow: [['snowwood', 70], ['farm', 54], ['snowfield', 60], ['snowwood', 60], ['icebridge', 34, { bridge: true }], ['farm', 50]],
    rain: [['town', 70], ['wetwood', 60], ['town', 50], ['river', 34, { bridge: true }], ['paddies', 54]]
  };
  // terrain profile per section: heights relative to the road at 24, 70, 170 and 400 m, for [left, right], + roughness
  const T0 = [0, 1, 5, 18, 5], PROFILE = {
    avenue: [[0.4, 3, 12, 34, 5], [0, -1, 2, 18, 5]], village: [[0.2, 1, 9, 34, 4], [0, 0, 6, 26, 4]], orchard: [[1.5, 8, 22, 46, 6], [-1, -4, -3, 16, 5]],
    paddies: [[-0.8, -1, -0.8, 14, 0.5], [-0.8, -1, -0.8, 16, 0.5]], shrine: [[2, 10, 28, 60, 6], [0, 1, 6, 24, 5]],
    deep: [[1.6, 9, 30, 80, 9], [-0.5, 3, 20, 60, 9]], shrinewood: [[2.4, 12, 34, 80, 8], [0.5, 4, 20, 60, 8]], clearing: [[0, 2, 16, 60, 5], [-1, -3, 4, 50, 5]],
    grove: [[0.6, 5, 20, 50, 5], [0.4, 3, 16, 44, 5]], teahouse: [[0.2, 1, 12, 46, 4], [0.2, 2, 14, 44, 4]],
    slope: [[5, 24, 70, 160, 16], [-3, -14, -18, 30, 14]], vista: [[7, 30, 84, 180, 18], [-6, -26, -46, -20, 12]], tunnel: [[16, 40, 90, 170, 16], [16, 38, 80, 150, 16]],
    seawall: [[2, 9, 26, 60, 7], T0], harbour: [[0.6, 3, 18, 60, 5], T0], cliff: [[6, 20, 44, 80, 12], T0], headland: [[3, 12, 30, 64, 9], T0],
    downtown: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], crossing: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], towers: [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]],
    snowwood: [[1.4, 7, 24, 70, 8], [0, 2, 14, 50, 8]], farm: [[0.2, 1.5, 8, 40, 4], [0, 0.5, 4, 34, 4]], snowfield: [[-0.4, -1, 3, 40, 3], [-0.6, -2, -2, 30, 3]],
    town: [[0.2, 1, 10, 40, 4], [0, 0, 5, 30, 3]], wetwood: [[1.6, 8, 28, 70, 9], [0, 3, 18, 56, 8]]
  };
  const LATS = [24, 70, 170, 400];
  const SEA = { seawall: 1, harbour: 1, cliff: 1, headland: 1, bay: 1 };

  // ---------- build ----------
  R.build = function (dest, lengthM, seed) {
    const rnd = P.rng(seed || 12345), segs = [], main = Math.floor(lengthM / SEG), total = main + 420;
    let lastY = 30, heading = 0, cx = 0, cz = 0; const cur = {};
    const first = dest.route[0][0]; if (first === 'coast') lastY = 12;
    while (segs.length < total) {
      const frac = Math.min(1, segs.length / main), [a, b, t] = R.routeMix(dest.route, frac), key = t > 0.5 ? b : a;
      cur[key] = cur[key] === undefined ? 0 : (cur[key] + 1) % SECTIONS[key].length;
      let sec = SECTIONS[key][cur[key]];
      if (segs.length < 60 && sec[2]) sec = SECTIONS[key][0];
      const n = Math.round(sec[1] * (0.85 + rnd() * 0.35)), flat = sec[2] || key === 'neon';
      // height: each biome lives at its own altitude, with gentle highway grades
      const goal = { coast: 11, neon: 12, mountain: 74, snow: 40, forest: 52, bamboo: 30, sakura: 26, rain: 24 }[key] + (rnd() - 0.5) * (key === 'coast' || key === 'neon' ? 4 : 20);
      const y1 = flat ? lastY : lastY + P.clamp(goal - lastY, -n * SEG * 0.034, n * SEG * 0.034);
      // bends steer the heading back towards north so the road never crosses itself
      let c = sec[2] ? (rnd() - 0.5) * 0.016 : (0.012 + rnd() * 0.034) * (rnd() < 0.5 + heading * 0.62 ? -1 : 1);
      if (!sec[2] && rnd() < 0.12) c = 0;
      const start = segs.length, prof = PROFILE[sec[0]] || [T0, T0], ss = (rnd() * 1e6) | 0;
      for (let i = 0; i < n; i++) {
        const idx = segs.length, k = P.smooth(P.clamp(Math.min(i / (n * 0.25), (n - i) / (n * 0.25)), 0, 1)), y = P.lerp(lastY, y1, P.smooth((i + 1) / n));
        const s = { i: idx, x: cx, z: cz, h: heading, y1: idx ? segs[idx - 1].y2 : lastY, y2: y, curve: c * k, sec: sec[0], si: i, sn: n, sseed: ss, key, a, b, t, tunnel: !!(sec[2] && sec[2].tunnel), bridge: !!(sec[2] && sec[2].bridge), lamp: key === 'neon' || !!(sec[2] && sec[2].bridge) || sec[0] === 'village' || sec[0] === 'town' || sec[0] === 'harbour' ? 1 : 0, prof, sea: SEA[sec[0]] ? 1 : 0, low: sec[2] && sec[2].bridge ? 1 : 0 };
        const m = R.routeMix(dest.route, Math.min(1, idx / main)); s.a = m[0]; s.b = m[1]; s.t = m[2];
        segs.push(s);
        heading += s.curve * 0.235; cx += Math.sin(heading) * SEG; cz -= Math.cos(heading) * SEG;
      }
      lastY = y1; void start;
    }
    // soften the terrain profile between neighbouring sections
    const N = segs.length, W = 9;
    for (let i = 0; i < N; i++) {
      const p = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]]; let sea = 0, low = 0, c = 0;
      for (let k = -W; k <= W; k += 3) { const q = segs[P.clamp(i + k, 0, N - 1)]; for (let s = 0; s < 2; s++) for (let j = 0; j < 5; j++) p[s][j] += q.prof[s][j]; sea += q.sea; c++; }
      for (let k = -2; k <= 2; k++) low += segs[P.clamp(i + k, 0, N - 1)].low / 5;
      segs[i].p = p.map(a => a.map(v => v / c)); segs[i].seaK = sea / c; segs[i].lowK = low;
    }
    // viewpoints and signs
    const viewpoints = [], signs = [];
    for (const f of [0.31, 0.66]) { let i = Math.floor(main * f); while (i < main - 80 && (segs[i].tunnel || segs[i].bridge)) i++; viewpoints.push({ seg: i, found: false }); signs.push({ seg: i - 40, top: '展望台', bottom: 'Scenic view', brown: true }); }
    const every = Math.max(200, main / 9 | 0);
    for (let i = 50; i < main - 60; i += every) { let j = i; while (segs[j].tunnel || (segs[j + 1] && segs[j + 1].tunnel) || (segs[j - 1] && segs[j - 1].tunnel)) j++; signs.push({ seg: j, top: dest.jp + '  ' + dest.name, bottom: Math.max(1, Math.round(dest.km * (1 - j / main))) + ' km' }); }
    return { segs, main, lengthM: main * SEG, dest, viewpoints, signs, seed: seed || 1 };
  };

  // position, heading and pitch anywhere on the road. o is reused when given.
  R.frame = function (tr, z, lat, o) {
    o = o || {}; const f = P.clamp(z / SEG, 0, tr.segs.length - 2.001), i = f | 0, t = f - i, s = tr.segs[i], n = tr.segs[i + 1], q = tr.segs[Math.max(0, i - 1)];
    const h = P.lerp(s.h, n.h, t); lat = lat || 0;
    const g0 = (s.y2 - q.y1) / (2 * SEG), g1 = (n.y2 - s.y1) / (2 * SEG);
    o.x = P.lerp(s.x, n.x, t) + Math.cos(h) * lat; o.z = P.lerp(s.z, n.z, t) + Math.sin(h) * lat; o.y = P.lerp(s.y1, n.y1, t);
    o.h = h; o.pitch = Math.atan(P.lerp(g0, g1, t)); o.seg = s; return o;
  };
  // terrain height (absolute) at a segment node and lateral distance
  R.ground = function (s, lat) {
    const a = Math.abs(lat), side = lat < 0 ? 0 : 1, p = s.p[side], y = s.y1;
    if (s.tunnel) return y + 9.4 + P.ss(9, 60, a) * p[1] + P.ss(60, 300, a) * p[2] * 0.6 + (P.fbm((s.x + a) * 0.02 + 50, (s.z) * 0.02 + 50, 3) - 0.5) * 10 * P.ss(12, 60, a);
    let v; if (a <= 9) v = 0; else if (a < LATS[0]) v = P.lerp(0, p[0], P.smooth((a - 9) / 15)); else { let k = 0; while (k < 2 && a > LATS[k + 1]) k++; v = P.lerp(p[k], p[k + 1], P.smooth(P.clamp((a - LATS[k]) / (LATS[k + 1] - LATS[k]), 0, 1))); }
    const wx = s.x + Math.cos(s.h) * lat, wz = s.z + Math.sin(s.h) * lat;
    v += (P.fbm(wx * 0.011 + 90, wz * 0.011 + 90, 4) - 0.5) * p[4] * 3.2 * P.ss(13, 90, a); v += y - 0.05;
    if (side && s.seaK > 0) v = P.lerp(v, P.lerp(y - 1.2, -7 - a * 0.03, P.ss(12, 36 + P.noise(wz * 0.02, 3) * 22, a)), s.seaK);
    if (s.lowK > 0) v = P.lerp(v, Math.min(v, P.lerp(y - 5, -5 + P.fbm(wx * 0.03 + 9, wz * 0.03 + 9, 2) * 3, P.ss(8.5, 26, a))), s.lowK);
    return v;
  };

  // ---------- time of day ----------
  // hour, zenith, middle, horizon, sun colour, sun strength, ambient sky, night
  const KEYS = [
    [0, '#050a22', '#0d1840', '#24305e', '#9fb8ff', 0.36, '#2f4488', 1], [4.4, '#0a1030', '#1c2456', '#4d4478', '#9fb8ff', 0.3, '#334488', 1],
    [5.3, '#2a3878', '#8f6aa6', '#ff9f8a', '#ff9a78', 0.7, '#6a6cb0', 0.5], [6.3, '#4a78c4', '#c9a6cc', '#ffc49a', '#ffb67c', 2.0, '#93a4d8', 0.06],
    [8, '#3b86d8', '#8fc4ee', '#e4edf0', '#fff0d2', 2.7, '#a5c6f0', 0], [12, '#2a78d8', '#72b8f0', '#cfe8f6', '#fffaf0', 2.9, '#a9cdf4', 0], [15.4, '#3a80d4', '#94c0e8', '#f3e6d0', '#ffeac0', 2.7, '#a8c4ea', 0],
    [16.8, '#4a6cc0', '#d8a8c0', '#ffc98c', '#ffc07a', 2.4, '#a8a4d4', 0.03], [17.8, '#4b4a9c', '#dc7ea8', '#ff9a6a', '#ff8a5a', 1.7, '#9080c0', 0.2],
    [18.7, '#2a2a6c', '#8a4a94', '#f0708a', '#ff7a8a', 0.6, '#5c58a4', 0.62], [19.7, '#0c1238', '#28285e', '#5c3f78', '#9fb0ff', 0.3, '#3a4890', 1], [24, '#050a22', '#0d1840', '#24305e', '#9fb8ff', 0.36, '#2f4488', 1]
  ].map(k => k.map(v => typeof v === 'string' ? P.hex(v) : v));
  R.light = function (hour, lk, w) {
    hour = ((hour % 24) + 24) % 24; w = w || {};
    let i = 0; while (hour > KEYS[i + 1][0]) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = P.smooth((hour - A[0]) / (B[0] - A[0])), m = k => P.mix(A[k], B[k], t);
    const L = { zen: m(1), mid: m(2), hor: m(3), sunC: m(4), sun: P.lerp(A[5], B[5], t), amb: m(6), night: P.lerp(A[7], B[7], t), hour };
    // biome tint of the sky, strongest near the horizon
    const day = 1 - L.night; L.zen = P.mix(L.zen, lk.skyT, lk.skyK * 0.5 * day); L.mid = P.mix(L.mid, lk.skyM, lk.skyK * 0.75 * day); L.hor = P.mix(L.hor, lk.skyH, lk.skyK * day);
    if (lk.city) { const c = lk.city * L.night; L.hor = P.mix(L.hor, [122, 52, 128], c * 0.8); L.mid = P.mix(L.mid, [44, 28, 84], c * 0.7); L.amb = P.mix(L.amb, [96, 74, 150], c * 0.7); }
    // overcast
    const c = P.clamp((w.cloud || 0) * 0.75 + (w.rain || 0) * 0.35 + (w.fog || 0) * 0.45, 0, 1), g = v => { const q = (v[0] * 0.3 + v[1] * 0.55 + v[2] * 0.15); return [q * 0.92, q * 0.97, q * 1.06]; };
    L.zen = P.mix(L.zen, P.mul(g(L.zen), 0.95), c * 0.85); L.mid = P.mix(L.mid, P.mul(g(L.mid), 0.92), c * 0.8); L.hor = P.mix(L.hor, P.mul(g(L.hor), 0.96), c * 0.62);
    L.sun *= 1 - c * 0.86; L.over = c; L.amb = P.mix(L.amb, P.mul(g(L.amb), 1.05), c * 0.6);
    // sun path: rises ahead right, swings to the side at noon, sets ahead left; the moon takes over at night
    const d = (hour - 5.2) / 13.6, up = d > -0.02 && d < 1.02 && L.night < 0.85;
    const el = up ? Math.sin(P.clamp(d, 0, 1) * Math.PI) * 0.92 + 0.045 : 0.62, az = up ? 0.42 - d * 0.86 + Math.sin(P.clamp(d, 0, 1) * Math.PI) * 1.5 : -0.5;
    L.moon = !up; L.dir = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]; L.el = el;
    L.warm = P.clamp(1 - Math.abs(hour - 6) / 1.4, 0, 1) + P.clamp(1 - Math.abs(hour - 17.7) / 1.5, 0, 1);
    return L;
  };

  R.newWeather = k => { const l = JLD.BIOMES[k].weather; return l[Math.random() * l.length | 0]; };
  R.WEATHER_NAMES = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', snow: 'Snow', fog: 'Mist', petals: 'Blossom breeze' };
})();
