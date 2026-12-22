// Pixel-art studio: colour helpers, seeded random, and every hand-tuned painter used by the 3D world
// (plants, building materials, signs, clouds, mountain ranges, Mount Fuji).
(function () {
  const JLD = window.JLD = window.JLD || {};
  const P = JLD.px = {};

  P.lerp = (a, b, t) => a + (b - a) * t;
  P.mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  P.mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  P.rgb = (c, a) => a === undefined ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a < 0 ? 0 : a > 1 ? 1 : a})`;
  P.hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  P.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  P.smooth = t => t * t * (3 - 2 * t);
  P.ss = (a, b, v) => P.smooth(P.clamp((v - a) / (b - a), 0, 1));
  P.rng = function (seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  };
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; return [c, g]; }
  P.canvas = canvas;
  const R = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, w | 0, h | 0); };
  const dk = (h, k) => P.rgb(P.mul(P.hex(h), k).map(v => Math.min(255, v)));

  // value noise (tileable in x when `wrap` is given)
  const NT = new Float32Array(65536); { const r = P.rng(91); for (let i = 0; i < 65536; i++) NT[i] = r(); }
  const hash = (x, y) => NT[((x & 255) + (y & 255) * 256)];
  P.noise = function (x, y, wrap) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = P.smooth(x - xi), fy = P.smooth(y - yi);
    const m = v => wrap ? ((v % wrap) + wrap) % wrap : v, a = m(xi), b = m(xi + 1);
    return P.lerp(P.lerp(hash(a, yi), hash(b, yi), fx), P.lerp(hash(a, yi + 1), hash(b, yi + 1), fx), fy);
  };
  P.fbm = (x, y, o, wrap) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < o; i++) { s += P.noise(x, y + i * 17, wrap) * a; t += a; a *= 0.5; x *= 2; y *= 2; if (wrap) wrap *= 2; } return s / t; };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  P.dith = (x, y) => (BAYER[(x & 3) + (y & 3) * 4] + 0.5) / 16 - 0.5;

  // =====================================================================
  //  PLANTS (256x256 billboards). Each returns nothing; it paints the layer.
  // =====================================================================
  // a cluster of leaves shaded like a lit sphere, made of small overlapping dabs
  function cluster(g, cx, cy, rx, ry, pal, r, o) {
    o = o || {}; const n = (rx * ry * (o.den || 0.42)) | 0, last = pal.length - 1, dabs = [];
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * (r() < 0.12 ? 1.14 : 1), x = Math.cos(a) * d, y = Math.sin(a) * d;
      const t = 0.5 + (-x * 0.38 - y * 0.62) * 0.62 + (r() - 0.5) * 0.34;
      dabs.push([cx + x * rx, cy + y * ry, P.clamp(Math.round(t * last), 0, last)]);
    }
    dabs.sort((a, b) => a[2] - b[2]);
    const s = o.size || 3;
    for (const [x, y, k] of dabs) {
      g.fillStyle = pal[k]; const w = s - (r() < 0.45 ? 1 : 0), h = s - 1 - (r() < 0.4 ? 1 : 0);
      g.fillRect(x | 0, y | 0, w, Math.max(1, h)); if (r() < 0.3) g.fillRect((x - 1) | 0, (y + 1) | 0, w, 1);
    }
  }
  // recursive trunk and branches; returns branch ends
  function limb(g, x, y, ang, len, w, depth, r, bark, ends) {
    const steps = Math.max(3, len / 2 | 0); let a = ang;
    for (let i = 0; i < steps; i++) {
      a += (r() - 0.5) * 0.16; x += Math.cos(a) * len / steps; y += Math.sin(a) * len / steps;
      const ww = Math.max(1, w * (1 - 0.45 * i / steps));
      R(g, x - ww / 2, y, ww, 3, bark[1]); R(g, x - ww / 2, y, Math.max(1, ww * 0.3), 3, bark[2]); R(g, x + ww * 0.22, y, Math.max(1, ww * 0.3), 3, bark[0]);
      if (ww > 4 && r() < 0.25) R(g, x - ww * 0.2, y, ww * 0.4, 1, bark[0]);
    }
    if (depth <= 0) { ends.push([x, y]); return; }
    const n = 2 + (r() < 0.45 ? 1 : 0);
    for (let i = 0; i < n; i++) limb(g, x, y, a + (i - (n - 1) / 2) * (0.75 + r() * 0.3) + (r() - 0.5) * 0.2, len * (0.66 + r() * 0.16), w * 0.58, depth - 1, r, bark, ends);
  }
  const BARK = ['#2a1a1c', '#4c3230', '#7b564b'], BARK2 = ['#231a16', '#43322a', '#6d5444'];
  const PINK = ['#7c3558', '#a94d75', '#d0739a', '#ec9dbb', '#f8c4d6', '#fde4ec', '#ffffff'];
  const PINK2 = ['#8a3a50', '#bb5877', '#e07f9f', '#f5a9c0', '#fccddb', '#ffeaf1', '#ffffff'];
  const LEAF = ['#14301f', '#1f4a2b', '#2f6636', '#4b8742', '#74a84e', '#a7c866'];
  const LEAF2 = ['#1a3320', '#2c4f2a', '#456f33', '#689040', '#93b151', '#c3d472'];
  const MAPLE = ['#4a1518', '#7c1f1c', '#b1321f', '#d9532a', '#f08139', '#ffb757'];
  const NEEDLE = ['#0d211c', '#15332a', '#1f4a38', '#2f6446', '#498057', '#739e6b'];
  const CEDAR = ['#0c1f1e', '#132f2b', '#1c443a', '#2a5b49', '#41765a', '#6a9871'];

  function blossomTree(g, r, pal, spread, weep) {
    const ends = []; limb(g, 128, 255, -Math.PI / 2 + (r() - 0.5) * 0.2, 62, 20, 3, r, BARK, ends);
    R(g, 112, 250, 34, 6, BARK[1]); R(g, 106, 253, 46, 3, BARK[0]);
    const cl = ends.map(([x, y]) => [P.clamp(x + (x - 128) * spread, 34, 222), P.clamp(y - 4, 30, 176), 22 + r() * 15, 14 + r() * 10]);
    for (let i = 0; i < 9; i++) { const a = -Math.PI * (0.06 + 0.88 * i / 8); cl.push([128 + Math.cos(a) * (72 + r() * 14), 108 + Math.sin(a) * (62 + r() * 12), 24 + r() * 10, 16 + r() * 8]); }
    for (let i = 0; i < 6; i++) cl.push([80 + r() * 96, 56 + r() * 62, 28 + r() * 8, 18 + r() * 6]);
    cl.sort((a, b) => a[1] - b[1]);
    for (const c of cl) cluster(g, c[0], c[1] + 5, c[2] * 0.95, c[3], pal.slice(0, 3), r, { den: 0.2 });
    cl.forEach((c, i) => { cluster(g, c[0], c[1], c[2], c[3], pal, r, { den: 0.36 }); if (i % 5 === 2) { const e = ends[(r() * ends.length) | 0]; for (let k = 0; k < 14; k++) R(g, P.lerp(e[0], c[0], k / 14), P.lerp(e[1], c[1], k / 14), 2, 2, BARK[1]); } });
    if (weep) for (let i = 0; i < 44; i++) { const x = 26 + r() * 204, y0 = 70 + r() * 70, n = 24 + r() * 56; for (let k = 0; k < n; k += 2) if (r() < 0.86) R(g, x + Math.sin(k * 0.09 + i) * 2, y0 + k, 2, 2, pal[2 + ((r() * 4) | 0)]); }
    for (let i = 0; i < 60; i++) { const a = r() * 6.28, d = 0.8 + r() * 0.32; R(g, 128 + Math.cos(a) * 104 * d, 96 + Math.sin(a) * 76 * d, 2, 1, pal[3 + (r() * 3 | 0)]); }
  }
  function broadTree(g, r, pal) {
    const ends = []; limb(g, 128, 255, -Math.PI / 2, 60, 18, 2, r, BARK2, ends); R(g, 114, 251, 30, 5, BARK2[0]);
    const cl = []; for (let i = 0; i < 20; i++) { const a = r() * 6.28, d = Math.sqrt(r()); cl.push([128 + Math.cos(a) * d * 76, 100 + Math.sin(a) * d * 62, 26 + r() * 13, 18 + r() * 9]); }
    cl.sort((a, b) => a[1] - b[1]);
    for (const c of cl) cluster(g, c[0], c[1] + 6, c[2], c[3], pal.slice(0, 2), r, { den: 0.2 });
    for (const c of cl) cluster(g, c[0], c[1], c[2], c[3], pal, r, { den: 0.36 });
  }
  // conifer built of drooping branch sprays, optionally loaded with snow
  function conifer(g, r, pal, o) {
    const top = o.top, base = o.base, half = o.half;
    for (let y = top + 6; y < 256; y++) { const w = 2 + (y - top) * 0.045; R(g, 128 - w / 2, y, w, 1, BARK2[1]); R(g, 128 - w / 2, y, Math.max(1, w * 0.35), 1, BARK2[2]); R(g, 128 + w * 0.15, y, Math.max(1, w * 0.35), 1, BARK2[0]); }
    const levels = o.levels;
    for (let i = levels; i >= 0; i--) {
      const f = i / levels, y = P.lerp(top, base, f), w = half * (0.05 + 0.95 * Math.pow(f, o.pow || 0.85)) * (0.82 + r() * 0.3);
      for (const side of [1, -1]) {
        const n = Math.max(6, w * 1.5 | 0);
        for (let pass = 0; pass < 2; pass++) for (let k = 0; k < n; k++) {
          const u = k / n, x = 128 + side * u * w, droop = o.droop * u * u * w * 0.5 - u * w * (o.lift || 0);
          const lit = (side < 0 ? 0.62 : 0.36) + (1 - f) * 0.12 + (r() - 0.5) * 0.3 - (pass ? 0 : 0.3);
          const c = pal[P.clamp((lit * pal.length) | 0, 0, pal.length - 1)];
          const yy = y + droop + (pass ? 0 : 5 + r() * 5);
          R(g, x, yy, 2 + (r() < 0.4 ? 1 : 0), 2 + r() * (6 * (1 - u) + 2), c);
          if (o.snow && pass && r() < 0.86) { const h = 2 + (1 - u) * 4 * r(); R(g, x, yy - h + 1, 3, h, side < 0 ? (r() < 0.7 ? '#ffffff' : '#dfeafb') : (r() < 0.5 ? '#dbe6f8' : '#b4c6e6')); }
        }
      }
    }
    for (let y = top - 8; y < top + 8; y++) R(g, 127, y, 2, 1, pal[3]);
    if (o.snow) { cluster(g, 128, 252, 44, 5, ['#aebfdf', '#d5e1f4', '#f3f8ff', '#ffffff'], r, { den: 1 }); }
  }
  const PLANTS = {
    sakura: { n: 4, h: 11, w: 11, sway: 0.5, paint: (g, r, v) => blossomTree(g, r, v % 2 ? PINK2 : PINK, 0.12 + v * 0.05, v === 3) },
    broad: { n: 2, h: 10, w: 10, sway: 0.4, paint: (g, r, v) => broadTree(g, r, v ? LEAF2 : LEAF) },
    maple: { n: 2, h: 9, w: 9, sway: 0.4, paint: (g, r, v) => broadTree(g, r, v ? MAPLE : ['#5b2a14', '#8f4a18', '#c47422', '#e69c35', '#f7c654', '#ffe68a']) },
    cedar: { n: 3, h: 19, w: 19, sway: 0.18, paint: (g, r, v) => conifer(g, r, CEDAR, { top: 10 + v * 8, base: 218 - v * 8, half: 42 + v * 5, levels: 26, droop: 0.8, pow: 0.7 }) },
    fir: { n: 2, h: 12, w: 12, sway: 0.2, paint: (g, r, v) => conifer(g, r, NEEDLE, { top: 14, base: 232, half: 68 - v * 10, levels: 17, droop: 0.55, pow: 0.95 }) },
    snowFir: { n: 3, h: 12.5, w: 12.5, sway: 0.1, paint: (g, r, v) => conifer(g, r, ['#10262c', '#183840', '#234e52', '#356a68', '#4f8580'], { top: 14 + v * 14, base: 228, half: 70 - v * 9, levels: 13, droop: 0.75, pow: 0.95, snow: true }) },
    birch: { n: 1, h: 11, w: 11, sway: 0.3, paint: (g, r) => { // bare white birch with frosted twigs
      const ends = []; limb(g, 128, 255, -Math.PI / 2, 74, 9, 4, r, ['#8d97ab', '#d5dcea', '#ffffff'], ends);
      for (let y = 120; y < 252; y += 6 + r() * 9 | 0) R(g, 124 + r() * 3, y, 4, 2, '#3a4152');
      for (const [x, y] of ends) cluster(g, x, y, 13, 9, ['#93a7c9', '#c2d1ea', '#e6effb', '#ffffff'], r, { den: 0.16, size: 2 });
    } },
    pine: { n: 3, h: 9, w: 9, sway: 0.18, paint: (g, r, v) => { // Japanese black pine: crooked trunk, flat cloud pads
      let x = 128 - (v - 1) * 34, y = 255; const pts = [];
      for (let i = 0; i < 92; i++) { const t = i / 92; x += Math.sin(t * 7 + v * 2) * 1.5 + (v - 1) * 0.5; y -= 1.95; const w = 15 * (1 - t * 0.72); R(g, x - w / 2, y, w, 3, BARK2[1]); R(g, x - w / 2, y, w * 0.3, 3, BARK2[2]); R(g, x + w * 0.2, y, w * 0.3, 3, BARK2[0]); if (i % 14 === 8 && i > 26) pts.push([x, y, i % 28 === 8 ? 1 : -1, t]); }
      const pads = [[x, y - 2, 46, 13]];
      for (const [px, py, s, t] of pts) { const len = 60 * (1.15 - t * 0.6), ex = px + s * len, ey = py - 13; for (let k = 0; k < 30; k++) R(g, P.lerp(px, ex, k / 30), P.lerp(py, ey, k / 30), 4, 3, BARK2[1]); pads.push([ex, ey - 3, 40 * (1.1 - t * 0.4), 12]); }
      pads.sort((a, b) => a[1] - b[1]);
      for (const p of pads) { cluster(g, P.clamp(p[0], 40, 216), p[1] + 6, p[2] * 0.9, p[3] * 0.8, NEEDLE.slice(0, 2), r, { den: 0.4 }); cluster(g, P.clamp(p[0], 40, 216), Math.max(18, p[1]), p[2], p[3], NEEDLE, r, { den: 0.55, size: 3 }); }
    } },
    bamboo: { n: 3, h: 15, w: 15, sway: 0.75, paint: (g, r) => {
      const tones = [['#16301f', '#234a2a', '#356635'], ['#2a5228', '#437a33', '#6b9e44'], ['#3f6a2c', '#64963b', '#a2c45e']];
      for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 7; i++) {
        const c = tones[layer], x0 = 40 + (i + r()) * 25, lean = (r() - 0.5) * 34, top = 14 + r() * 46, w = 2 + layer * 0.8;
        for (let y = 255; y > top; y -= 1) {
          const t = (255 - y) / (255 - top), x = x0 + lean * t * t, ww = w * (1 - t * 0.55);
          R(g, x, y, ww + 1, 1, c[1]); R(g, x, y, Math.max(1, ww * 0.4), 1, c[2]); R(g, x + ww, y, 1, 1, c[0]);
          if ((y | 0) % (17 + i) === 0) { R(g, x - 1, y, ww + 3, 1, c[2]); R(g, x - 1, y + 1, ww + 3, 1, c[0]); }
        }
        for (let k = 0; k < 24; k++) { // arching leaf sprays
          const ly = top + r() * r() * 150, t = (255 - ly) / (255 - top), lx = x0 + lean * t * t, d = r() < 0.5 ? -1 : 1, n = 9 + r() * 14, cc = c[(r() * 3) | 0];
          for (let q = 0; q < n; q++) { R(g, lx + d * q * 1.3, ly + q * q * 0.05, 3, 1, cc); if (q % 3 === 1) R(g, lx + d * q * 1.3, ly + q * q * 0.05 + 1, 2, 4 + r() * 4, cc); }
        }
      }
    } },
    bush: { n: 3, h: 1.9, w: 3.2, sway: 0.25, paint: (g, r, v) => {
      const cl = []; for (let i = 0; i < 9; i++) cl.push([50 + r() * 156, 170 + r() * 46, 36 + r() * 20, 30 + r() * 16]);
      cl.sort((a, b) => a[1] - b[1]); const pal = v === 2 ? NEEDLE : LEAF;
      for (const c of cl) cluster(g, c[0], c[1], c[2], c[3], pal, r, { den: 0.24, size: 5 });
      if (v === 1) for (let i = 0; i < 130; i++) { const x = 26 + r() * 204, y = 140 + r() * 84; R(g, x, y, 6, 5, ['#d8447e', '#f06a9c', '#ff9dc0'][(r() * 3) | 0]); R(g, x + 1, y + 1, 2, 2, '#ffe3ee'); } // azalea
    } },
    snowBush: { n: 1, h: 1.5, w: 3, sway: 0, paint: (g, r) => { for (let i = 0; i < 8; i++) cluster(g, 44 + r() * 168, 190 + r() * 40, 40 + r() * 18, 28 + r() * 12, ['#7f97c2', '#a9bddf', '#d0def2', '#eef5ff', '#ffffff'], r, { den: 0.26, size: 5 }); } },
    grass: { n: 3, h: 0.9, w: 1.7, sway: 1, paint: (g, r, v) => {
      const pal = v === 1 ? ['#4d5a26', '#7c8436', '#b0ad4e', '#dcd07a'] : ['#1f4424', '#356a2e', '#5b913b', '#92bb55'];
      for (let i = 0; i < 74; i++) { const x = 20 + r() * 216, h = 60 + r() * 130, l = (r() - 0.5) * 70, c = pal[(r() * 4) | 0]; for (let k = 0; k < h; k += 3) { const t = k / h; R(g, x + l * t * t, 255 - k, 7 * (1 - t) + 2, 4, c); } }
      if (v === 2) for (let i = 0; i < 26; i++) { const x = 24 + r() * 208, y = 90 + r() * 110, c = ['#ffffff', '#ffd84d', '#ff8db4'][(r() * 3) | 0]; R(g, x - 5, y, 15, 5, c); R(g, x, y - 5, 5, 15, c); R(g, x, y, 5, 5, '#f4a52a'); }
    } },
    susuki: { n: 1, h: 2, w: 2, sway: 1.2, paint: (g, r) => { for (let i = 0; i < 40; i++) { const x = 78 + r() * 100, h = 130 + r() * 110, l = (r() - 0.5) * 150; for (let k = 0; k < h; k += 2) { const t = k / h; R(g, x + l * t * t, 255 - k, t > 0.74 ? 7 : 3, 3, t > 0.74 ? (r() < 0.5 ? '#fbeccd' : '#e2c591') : (r() < 0.5 ? '#8a8748' : '#6a7038')); } } } },
    fern: { n: 1, h: 1.1, w: 2, sway: 0.4, paint: (g, r) => { for (let i = 0; i < 15; i++) { const a = -Math.PI * (0.08 + 0.84 * i / 14), n = 90 + r() * 26; for (let k = 0; k < n; k += 3) { const t = k / n, x = 128 + Math.cos(a) * k * 1.1, y = 250 + Math.sin(a) * k * 1.4 + t * t * 80, c = ['#1f4d2a', '#357138', '#5b9a48', '#8cc060'][(r() * 4) | 0]; const w = 15 * (1 - t); R(g, x - w, y, w * 2, 3, c); } } } },
    rice: { n: 1, h: 0.75, w: 2.4, sway: 0.9, paint: (g, r) => { for (let i = 0; i < 90; i++) { const x = 6 + r() * 244, h = 90 + r() * 120, l = (r() - 0.5) * 50, c = ['#3d7a30', '#62a03c', '#8fc250', '#c2df78'][(r() * 4) | 0]; for (let k = 0; k < h; k += 4) { const t = k / h; R(g, x + l * t * t, 255 - k, 6 * (1 - t) + 2, 5, c); } } } },
    rock: { n: 2, h: 2.2, w: 3.4, sway: 0, paint: (g, r, v) => {
      const pal = v ? ['#23272f', '#39404a', '#565f69', '#7b858c', '#a6adad', '#cfd2cb'] : ['#2f2a2a', '#4b4542', '#6b645d', '#8f877b', '#b3ab9b', '#d6cfbd'];
      for (let y = 100; y < 256; y++) for (let x = 14; x < 242; x++) {
        const nx = (x - 128) / 112, top = 118 + 90 * nx * nx * nx * nx + (P.fbm(x * 0.03, v * 9, 3) - 0.5) * 56; if (y < top) continue;
        const h = P.fbm(x * 0.028, y * 0.028 + v * 20, 4) - P.fbm(x * 0.028 + 0.13, y * 0.028 + 0.17 + v * 20, 4);
        const t = 0.52 + h * 3.4 - (y - top) / 380 + P.dith(x >> 1, y >> 1) * 0.16; R(g, x, y, 1, 1, pal[P.clamp((t * 6) | 0, 0, 5)]);
      }
      cluster(g, 90, 214, 62, 22, ['#2b4a28', '#416a33', '#64903f'], r, { den: 0.12, size: 4 });
    } },
    deer: { n: 2, h: 1.6, w: 1.6, sway: 0, paint: (g, r, v) => {
      const c = ['#5e3a22', '#8a5a34', '#b07c4a', '#d4a670'];
      const body = (x, y, w, h) => { for (let i = 0; i < h; i += 4) R(g, x + (i < 6 || i > h - 8 ? 6 : 0), y + i, w - (i < 6 ? 12 : 0), 4, i < h * 0.3 ? c[2] : i < h * 0.72 ? c[1] : c[3]); };
      body(74, 122, 100, 46); for (const [x, h] of [[80, 86], [96, 82], [146, 84], [160, 86]]) { R(g, x, 164, 11, h, c[1]); R(g, x, 164, 4, h, c[2]); R(g, x, 164 + h - 8, 11, 8, '#2c1b12'); }
      const hy = v ? 188 : 66; for (let k = 0; k < 22; k++) R(g, 162 + k * 1.2, P.lerp(126, hy + 18, k / 22), 22, 7, c[k % 5 ? 1 : 2]);
      R(g, 182, hy, 36, 24, c[1]); R(g, 212, hy + 8, 18, 14, c[2]); R(g, 226, hy + 12, 6, 6, '#1a1210'); R(g, 200, hy + 7, 5, 6, '#120c0a'); R(g, 176, hy - 8, 16, 12, c[2]);
      if (!v) { for (const s of [0, 12]) { R(g, 186 + s, hy - 36, 4, 36, '#d9c39a'); R(g, 178 + s, hy - 30, 10, 4, '#d9c39a'); R(g, 190 + s, hy - 20, 10, 4, '#d9c39a'); } }
      for (let i = 0; i < 16; i++) R(g, 84 + r() * 80, 126 + r() * 22, 5, 4, '#f4e4c4'); R(g, 68, 126, 10, 18, '#fff4e0');
    } }
  };
  P.PLANTS = PLANTS;
  P.buildPlants = function () { // -> {data, size, layers, idx:{name:[first,count]}}
    const S = 256, list = []; const idx = {};
    for (const k in PLANTS) { idx[k] = [list.length, PLANTS[k].n]; for (let v = 0; v < PLANTS[k].n; v++) list.push([k, v]); }
    const data = new Uint8Array(S * S * 4 * list.length);
    list.forEach(([k, v], i) => {
      const [, g] = canvas(S, S); PLANTS[k].paint(g, P.rng(1000 + i * 37), v);
      const d = g.getImageData(0, 0, S, S).data; let a = 0, b = 0, c = 0, n = 0;
      for (let q = 0; q < d.length; q += 4) if (d[q + 3] > 128) { a += d[q]; b += d[q + 1]; c += d[q + 2]; n++; }
      for (let q = 0; q < d.length; q += 4) if (d[q + 3] < 129) { d[q] = a / n; d[q + 1] = b / n; d[q + 2] = c / n; d[q + 3] = 0; } else d[q + 3] = 255;
      // rows are flipped so v=0 is the foot of the plant
      const off = i * S * S * 4; for (let y = 0; y < S; y++) data.set(d.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), off + y * S * 4);
    });
    return { data, size: S, layers: list.length, idx };
  };

  // =====================================================================
  //  BUILDING MATERIALS (128x128, tile in both directions). m = glow mask.
  // =====================================================================
  const WORDS_V = ['ラーメン', '居酒屋', 'カラオケ', 'ホテル', '寿司処', '喫茶店', '焼き鳥', '電気街'];
  const WORDS_H = ['うどん', '薬局', '和菓子', '食堂', '古本屋', '銭湯', '花屋', '酒場'];
  const NEON = ['#ff3ea5', '#36e8ff', '#ffd23e', '#ff5a3c', '#8c7bff', '#4dffa0', '#ff8a2b', '#ff4f7b'];
  const text = (g, s, x, y, size, col, vert) => { g.fillStyle = col; g.font = `${size}px "DotGothic16", monospace`; g.textBaseline = 'top'; if (vert) [...s].forEach((c, i) => g.fillText(c, x, y + i * size)); else g.fillText(s, x, y); };
  function speck(g, r, n, cols, w, h) { for (let i = 0; i < n; i++) R(g, r() * 128, r() * 128, 1 + r() * (w || 2), 1 + r() * (h || 1), cols[(r() * cols.length) | 0]); }
  const TILES = [
    ['plain', (g) => { R(g, 0, 0, 128, 128, '#ffffff'); }],
    ['glow', (g, m) => { R(g, 0, 0, 128, 128, '#ffffff'); R(m, 0, 0, 128, 128, '#fff'); }],
    ['shoji', (g, m, r) => { // timber bay with a paper window
      R(g, 0, 0, 128, 128, '#eee4cf'); speck(g, r, 260, ['#e4d8c0', '#f7efdf', '#d9ccb2'], 3, 1); R(g, 0, 84, 128, 44, '#5b3c2a'); for (let x = 0; x < 128; x += 8) { R(g, x, 84, 1, 44, '#3e281c'); R(g, x + 2, 84, 1, 44, '#74503a'); }
      R(g, 18, 22, 92, 58, '#4a2f20'); R(g, 22, 26, 84, 50, '#fff0cf'); R(m, 22, 26, 84, 50, '#fff'); for (let x = 22; x < 106; x += 14) { R(g, x, 26, 2, 50, '#6d4a33'); R(m, x, 26, 2, 50, '#000'); } for (let y = 38; y < 76; y += 13) { R(g, 22, y, 84, 1, '#6d4a33'); }
      R(g, 62, 26, 4, 50, '#4a2f20'); R(m, 62, 26, 4, 50, '#000'); R(g, 0, 0, 6, 128, '#4a2f20'); R(g, 1, 0, 2, 128, '#7a5640'); R(g, 0, 0, 128, 7, '#4a2f20'); R(g, 0, 1, 128, 2, '#7a5640'); R(g, 0, 82, 128, 4, '#38231a');
    }],
    ['plaster', (g, m, r) => { R(g, 0, 0, 128, 128, '#efe6d4'); speck(g, r, 420, ['#e2d6c0', '#f9f3e7', '#d6c9b0'], 4, 1); R(g, 0, 96, 128, 32, '#6a4a35'); for (let x = 0; x < 128; x += 10) R(g, x, 96, 1, 32, '#4a3022'); R(g, 0, 0, 5, 128, '#4a2f20'); R(g, 0, 0, 128, 6, '#4a2f20'); R(g, 0, 50, 128, 3, '#5d4030'); }],
    ['kawara', (g, m, r) => { // rounded ceramic roof tiles
      for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) for (let k = 0; k < 16; k++) { const t = Math.sin((k + 0.5) / 16 * Math.PI), c = P.mix([92, 100, 116], [205, 212, 226], t * 0.75 + (r() - 0.5) * 0.12); R(g, x + k, y, 1, 16, P.rgb(c)); R(g, x + k, y + 13, 1, 2, P.rgb(P.mul(c, 0.55))); R(g, x + k, y, 1, 2, P.rgb(P.mul(c, 1.18))); }
    }],
    ['wood', (g, m, r) => { for (let x = 0; x < 128; x += 16) { const k = 0.82 + r() * 0.3; R(g, x, 0, 16, 128, P.rgb([150 * k, 108 * k, 78 * k])); for (let i = 0; i < 26; i++) R(g, x + 2 + r() * 12, r() * 128, 1, 8 + r() * 30, P.rgb([120 * k, 82 * k, 58 * k])); R(g, x, 0, 1, 128, '#3a261a'); R(g, x + 1, 0, 1, 128, '#b88a66'); } }],
    ['concrete', (g, m, r) => { for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) { const n = P.fbm(x / 16, y / 16, 3, 8), v = 168 + n * 60 + (r() - 0.5) * 14; R(g, x, y, 2, 2, P.rgb([v, v, v * 0.98])); } for (let i = 0; i < 9; i++) { const x = r() * 128; for (let y = 0; y < 60 * r() + 30; y += 2) R(g, x + Math.sin(y) * 0.6, y, 2, 2, 'rgba(70,72,78,0.28)'); } R(g, 0, 0, 128, 1, '#e6e6e2'); R(g, 0, 126, 128, 2, '#7d7f84'); R(g, 0, 0, 1, 128, '#8b8d92'); }],
    ['ishigaki', (g, m, r) => { // fitted castle stones
      R(g, 0, 0, 128, 128, '#3b3c42'); const rows = [0, 22, 45, 64, 88, 108]; rows.forEach((y, i) => { const h = (rows[i + 1] || 128) - y; let x = -((i * 13) % 24); while (x < 128) { const w = 18 + r() * 18, k = 0.75 + r() * 0.4; for (const ox of [0, 128]) { R(g, x - ox, y + 1, w - 2, h - 2, P.rgb([142 * k, 140 * k, 134 * k])); R(g, x - ox, y + 1, w - 2, 2, P.rgb([184 * k, 181 * k, 172 * k])); R(g, x - ox, y + h - 4, w - 2, 3, P.rgb([98 * k, 97 * k, 98 * k])); } x += w; } }); speck(g, r, 200, ['#6b6b68', '#b4b1a6', '#58684c']);
    }],
    ['flat', (g, m, r) => { // apartment bay: window, balcony, air conditioner
      R(g, 0, 0, 128, 128, '#d8d0c2'); speck(g, r, 160, ['#cbc2b2', '#e4ddd0'], 3); R(g, 14, 14, 78, 62, '#5b616b'); R(g, 18, 18, 34, 54, '#8fa8bd'); R(g, 54, 18, 34, 54, '#7d97ae'); R(m, 18, 18, 34, 54, '#fff'); R(m, 54, 18, 34, 54, '#fff'); R(g, 18, 18, 12, 54, '#c9b79a'); R(g, 20, 20, 5, 30, '#c4d6e4'); R(g, 56, 20, 5, 18, '#b7ccdc');
      R(g, 0, 84, 128, 36, '#b9b0a1'); for (let x = 3; x < 128; x += 7) { R(g, x, 88, 2, 28, '#8b8478'); R(g, x + 2, 88, 1, 28, '#d6cebf'); } R(g, 0, 82, 128, 5, '#efe8dc'); R(g, 0, 118, 128, 4, '#8a8276'); R(g, 98, 48, 26, 28, '#eceae4'); R(g, 102, 52, 18, 18, '#a9aca9'); R(g, 106, 56, 10, 10, '#6f7470'); R(g, 96, 0, 2, 82, '#9a9184');
    }],
    ['office', (g, m, r) => { R(g, 0, 0, 128, 128, '#59606e'); for (let k = 0; k < 2; k++) { const x = 4 + k * 64; R(g, x, 10, 56, 92, '#31465e'); R(m, x, 10, 56, 92, '#fff'); for (let i = 0; i < 40; i++) R(g, x + i, 10 + i * 1.4, 10, 2, '#4a6684'); R(g, x + 27, 10, 2, 92, '#262f3c'); R(m, x + 27, 10, 2, 92, '#000'); } R(g, 0, 104, 128, 20, '#79808e'); R(g, 0, 104, 128, 2, '#a3a9b4'); R(g, 0, 122, 128, 6, '#3c424d'); }],
    ['glass', (g, m, r) => { R(g, 0, 0, 128, 128, '#27405c'); for (let y = 0; y < 128; y += 32) for (let x = 0; x < 128; x += 32) { const k = 0.8 + r() * 0.6; R(g, x + 1, y + 1, 30, 30, P.rgb([48 * k, 82 * k, 116 * k])); for (let i = 0; i < 14; i++) R(g, x + 2 + i, y + 2 + i, 6, 1, P.rgb([90 * k, 134 * k, 168 * k])); if (r() < 0.72) R(m, x + 2, y + 4, 28, 26, '#fff'); } for (let i = 0; i < 128; i += 32) { R(g, i, 0, 2, 128, '#8296a8'); R(g, 0, i, 128, 2, '#93a6b6'); R(m, i, 0, 2, 128, '#000'); } }],
    ['shopfront', (g, m, r) => { // noren curtain, warm glass, menu boards
      R(g, 0, 0, 128, 128, '#4b3428'); R(g, 6, 34, 116, 90, '#ffd58c'); R(m, 6, 34, 116, 90, '#fff'); for (let i = 0; i < 5; i++) { R(g, 10 + i * 23, 78, 17, 46, '#d99a55'); R(g, 13 + i * 23, 58, 10, 16, '#8b4a2b'); } for (const x of [6, 44, 82, 118]) { R(g, x, 34, 5, 94, '#3a241a'); R(m, x, 34, 5, 94, '#000'); }
      for (let i = 0; i < 6; i++) { R(g, 26 + i * 13, 30, 12, 30, '#20386a'); R(m, 26 + i * 13, 30, 12, 30, '#333'); R(g, 26 + i * 13, 30, 2, 30, '#36559a'); } text(g, 'のれん', 32, 36, 22, '#f8f4e8'); R(g, 0, 0, 128, 30, '#33241c'); R(g, 0, 26, 128, 4, '#6a4a38'); for (let i = 0; i < 4; i++) { R(g, 8 + i * 32, 8, 14, 17, '#e2452f'); R(m, 8 + i * 32, 8, 14, 17, '#fff'); R(g, 8 + i * 32, 12, 14, 1, '#8b1d12'); R(g, 8 + i * 32, 19, 14, 1, '#8b1d12'); }
    }],
    ['store', (g, m, r) => { R(g, 0, 0, 128, 128, '#e8ecee'); R(g, 0, 0, 128, 30, '#2a8f63'); R(g, 0, 10, 128, 9, '#f4f4f0'); R(g, 0, 21, 128, 5, '#e8772e'); R(m, 0, 0, 128, 30, '#fff'); R(g, 4, 36, 120, 88, '#eefaff'); R(m, 4, 36, 120, 88, '#fff'); for (let y = 58; y < 120; y += 17) { R(g, 6, y, 116, 2, '#93a1a8'); for (let x = 8; x < 120; x += 6) R(g, x, y - 9, 4, 9, ['#e35b4a', '#f0b43c', '#58a86a', '#4d86c4', '#f3efe4', '#c65a93'][(r() * 6) | 0]); } for (const x of [0, 40, 84, 124]) { R(g, x, 32, 4, 96, '#8f9aa2'); R(m, x, 32, 4, 96, '#000'); } }],
    ['corrug', (g, m, r) => { for (let x = 0; x < 128; x += 8) { R(g, x, 0, 8, 128, '#d9d9d9'); R(g, x, 0, 2, 128, '#ffffff'); R(g, x + 5, 0, 3, 128, '#9b9b9f'); } for (let i = 0; i < 40; i++) R(g, r() * 128, r() * 128, 3, 5 + r() * 14, 'rgba(120,70,40,0.25)'); }],
    ['snowroof', (g, m, r) => { R(g, 0, 0, 128, 128, '#eef4fd'); speck(g, r, 700, ['#ffffff', '#dbe7f8', '#c8d8f0'], 5, 1); }],
    ['tunnel', (g, m, r) => { R(g, 0, 0, 128, 128, '#d8d2c4'); for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) { const k = 0.9 + r() * 0.14; R(g, x + 1, y + 1, 14, 14, P.rgb([214 * k, 206 * k, 190 * k])); R(g, x + 1, y + 1, 14, 1, '#efe9dc'); } R(g, 0, 0, 2, 128, '#8b867b'); speck(g, r, 180, ['rgba(80,74,66,0.35)'], 3, 6); }],
    ['hedge', (g, m, r) => { R(g, 0, 0, 128, 128, LEAF[1]); for (let i = 0; i < 2600; i++) R(g, r() * 128, r() * 128, 3, 2, LEAF[(r() * 6) | 0]); }],
    ['beam', (g, m, r) => { for (let y = 0; y < 128; y++) { const t = 0.5 + 0.5 * Math.sin(y / 128 * 12.56 + 0.6), v = 128 + t * 110; R(g, 0, y, 128, 1, P.rgb([v * 0.96, v, v * 1.03])); } for (let i = 0; i < 60; i++) R(g, r() * 128, r() * 128, 6 + r() * 14, 1, 'rgba(90,80,70,0.22)'); R(g, 124, 0, 2, 128, '#777d86'); }],
    ['barrier', (g, m, r) => { R(g, 0, 0, 128, 128, '#b9bec6'); for (let y = 0; y < 128; y += 32) { R(g, 0, y, 128, 2, '#e4e8ec'); R(g, 0, y + 29, 128, 3, '#7e8590'); for (let x = 6; x < 128; x += 9) R(g, x, y + 8, 5, 14, '#98a0ab'); } R(g, 0, 0, 5, 128, '#6f7681'); }],
    ['castle', (g, m, r) => { R(g, 0, 0, 128, 128, '#f7f3e8'); speck(g, r, 200, ['#ebe5d6', '#ffffff'], 4); R(g, 0, 0, 128, 10, '#d8d0bf'); for (let i = 0; i < 2; i++) { const x = 18 + i * 58; R(g, x, 36, 34, 40, '#2c2b30'); R(m, x, 36, 34, 40, '#fff'); for (let k = 0; k < 34; k += 8) { R(g, x + k, 36, 4, 40, '#f1ecdf'); R(m, x + k, 36, 4, 40, '#000'); } } R(g, 0, 108, 128, 20, '#38383f'); R(g, 0, 106, 128, 3, '#8c887e'); }],
    ['lattice', (g, m, r) => { // vermilion temple bay with green lattice windows
      R(g, 0, 0, 128, 128, '#f3ead8'); R(g, 0, 0, 14, 128, '#c23a26'); R(g, 2, 0, 4, 128, '#e8644a'); R(g, 0, 0, 128, 14, '#c23a26'); R(g, 0, 2, 128, 3, '#e8644a'); R(g, 0, 104, 128, 12, '#b23321'); R(g, 34, 26, 74, 70, '#2a3c30'); R(m, 34, 26, 74, 70, '#fff'); for (let x = 36; x < 108; x += 8) { R(g, x, 26, 5, 70, '#3f8262'); R(m, x, 26, 5, 70, '#000'); } R(g, 0, 116, 128, 12, '#cfc6b4');
    }],
    ['grassG', (g, m, r) => { for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) { const n = P.fbm(x / 16, y / 16, 4, 8), v = 150 + n * 100 + (r() - 0.5) * 36; R(g, x, y, 2, 2, P.rgb([v, v, v])); } for (let i = 0; i < 640; i++) { const v = 130 + r() * 125; R(g, r() * 128, r() * 126, 1, 2 + r() * 3, P.rgb([v, v, v])); } }],
    ['asphalt', (g, m, r) => { for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const n = P.fbm(x / 32, y / 32, 3, 4), v = 176 + n * 40 + (r() - 0.5) * 62; R(g, x, y, 1, 1, P.rgb([v, v, v])); } }],
    ['sandG', (g, m, r) => { for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) { const v = 196 + P.fbm(x / 16, y / 8, 4, 8) * 60 + (r() - 0.5) * 18; R(g, x, y, 2, 2, P.rgb([v, v, v])); } }],
    ['paveG', (g, m, r) => { R(g, 0, 0, 128, 128, '#8b8b8b'); for (let y = 0; y < 128; y += 32) for (let x = 0; x < 128; x += 32) { const o = (y / 32) % 2 * 16, v = 190 + r() * 46; for (const q of [0, 128]) { R(g, x + o + 1 - q, y + 1, 30, 30, P.rgb([v, v, v])); R(g, x + o + 1 - q, y + 1, 30, 1, '#fff'); } } speck(g, r, 260, ['#a6a6a6', '#dadada'], 2); }],
    ['rockG', (g, m, r) => { for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) { const a = P.fbm(x / 16, y / 16, 4, 8), b = P.fbm(x / 16 + 0.1, y / 16 + 0.14, 4, 8), v = P.clamp(180 + (a - b) * 900, 70, 250); R(g, x, y, 2, 2, P.rgb([v, v, v])); } }],
    ['vending', (g, m, r) => { R(g, 0, 0, 128, 128, '#d63a33'); R(g, 0, 0, 6, 128, '#f27068'); R(g, 10, 8, 108, 62, '#fffbe8'); R(m, 10, 8, 108, 62, '#fff'); for (let y = 0; y < 3; y++) for (let x = 0; x < 8; x++) { R(g, 15 + x * 13, 12 + y * 19, 8, 14, ['#e14b3b', '#3d9b5a', '#3f6fc4', '#f3b32f', '#7b4a2c', '#eeeeee'][(x + y * 3) % 6]); R(g, 15 + x * 13, 27 + y * 19, 8, 2, '#3a3a44'); } R(g, 14, 92, 80, 20, '#26262c'); R(g, 98, 76, 18, 30, '#e8e8e8'); R(g, 102, 80, 10, 5, '#2f6'); R(m, 102, 80, 10, 5, '#fff'); }]
  ];
  WORDS_V.forEach((w, i) => TILES.push(['signV' + i, (g, m) => { const c = NEON[i]; R(g, 0, 0, 128, 128, '#150f22'); R(m, 0, 0, 128, 128, '#221'); g.strokeStyle = c; m.strokeStyle = '#fff'; for (const q of [g, m]) { q.lineWidth = 5; q.strokeRect(40, 3, 48, 122); } const n = [...w].length, s = Math.min(38, 114 / n | 0); text(g, w, 64 - s / 2, 7 + (114 - n * s) / 2, s, c, true); text(m, w, 64 - s / 2, 7 + (114 - n * s) / 2, s, '#fff', true); }]));
  WORDS_H.forEach((w, i) => TILES.push(['signH' + i, (g, m) => { const lit = i % 2, c = NEON[(i + 3) % 8]; R(g, 0, 0, 128, 128, lit ? c : '#1a1326'); R(m, 0, 0, 128, 128, lit ? '#bbb' : '#221'); const n = [...w].length, s = Math.min(56, 116 / n | 0); R(g, 0, 0, 128, 6, '#fff'); R(g, 0, 122, 128, 6, '#fff'); R(m, 0, 0, 128, 6, '#fff'); R(m, 0, 122, 128, 6, '#fff'); text(g, w, 64 - n * s / 2, 64 - s / 2, s, lit ? '#fffbe8' : c); text(m, w, 64 - n * s / 2, 64 - s / 2, s, '#fff'); }]));
  P.TILE = {}; TILES.forEach((t, i) => { P.TILE[t[0]] = i; });
  P.buildTiles = function () {
    const S = 128, data = new Uint8Array(S * S * 4 * TILES.length);
    TILES.forEach(([, fn], i) => {
      const [, g] = canvas(S, S), [, m] = canvas(S, S); R(m, 0, 0, S, S, '#000'); fn(g, m, P.rng(500 + i * 31));
      const a = g.getImageData(0, 0, S, S).data, b = m.getImageData(0, 0, S, S).data;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const s = (y * S + x) * 4, d = (i * S * S + (S - 1 - y) * S + x) * 4; data[d] = a[s]; data[d + 1] = a[s + 1]; data[d + 2] = a[s + 2]; data[d + 3] = b[s]; }
    });
    return { data, size: S, layers: TILES.length };
  };

  // =====================================================================
  //  SKY AND DISTANCE. Channels: R = light tone, G = snow, B = window light, A = coverage
  // =====================================================================
  P.buildClouds = function () { // 2 x 4 towering cumulus and flat stratus, painted puff by puff
    const W = 1024, H = 1024, tone = new Float32Array(W * H).fill(-1), r = P.rng(77);
    const puff = (ox, oy, cx, cy, rad, sq, floor) => {
      for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
        const nx = x / rad, ny = y / rad / sq, d = nx * nx + ny * ny; if (d > 1) continue;
        const px = (cx + x) | 0, py = (cy + y) | 0; if (px < 2 || px > 509 || py < 2 || py > floor + Math.sin(px * 0.06) * 3) continue;
        const nz = Math.sqrt(1 - d), l = -nx * 0.42 - ny * 0.72 + nz * 0.42;
        const e = P.noise(px * 0.09, py * 0.09) * 0.2;
        if (d > 0.82 && P.noise(px * 0.22, py * 0.22) < 0.42) continue;
        tone[(oy + py) * W + ox + px] = P.clamp(0.36 + l * 0.5 + e - 0.1 - (py / 256) * 0.28 + 0.14, 0, 1);
      }
    };
    for (let i = 0; i < 8; i++) {
      const ox = (i % 2) * 512, oy = (i >> 1) * 256;
      if (i < 5) { // cumulus: a wide base that climbs into a few heads
        const heads = 2 + i % 3, floor = 226;
        for (let k = 0; k < 150; k++) {
          const t = k / 150, hx = 90 + (k % heads + 0.5) * 332 / heads, up = Math.pow(r(), 0.8) * (150 - Math.abs(hx - 256) * 0.32) * (1 - t * 0.15);
          puff(ox, oy, hx + (r() - 0.5) * 210 * (1 - up / 210), floor - 12 - up, 40 * (1 - t * 0.68) * (0.7 + r() * 0.5) | 0, 0.86, floor);
        }
      } else for (let q = 0; q < 6; q++) { const cx = 70 + r() * 370, cy = 50 + q * 30 + r() * 12, len = 50 + r() * 110; for (let k = 0; k < 26; k++) { const a = r() * 2 - 1; puff(ox, oy, cx + a * len, cy + (r() - 0.5) * 9, 5 + r() * 13 * (1 - a * a) + 2 | 0, 0.4, cy + 7); } }
    }
    const d = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const t = tone[y * W + x], o = ((H - 1 - y) * W + x) * 4; if (t < 0) { d[o] = 150; continue; } const q = Math.round(P.clamp(t + P.dith(x, y) * 0.11, 0, 1) * 7) / 7; d[o] = q * 255; d[o + 3] = 255; }
    return { data: d, w: W, h: H };
  };
  // a mountain range, tileable in x. o: {base, amp, freq, oct, sharp, snow, fine}
  P.buildRange = function (W, H, o) {
    const d = new Uint8Array(W * H * 4), F = o.freq, top = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const u = x / W * F; let v = 0, a = 1, s = 0, f = 1;
      for (let k = 0; k < o.oct; k++) { let n = P.noise(u * f, o.seed + k * 7, F * f); n = o.sharp ? 1 - Math.abs(n * 2 - 1) : n; v += n * a; s += a; a *= 0.5; f *= 2; }
      top[x] = H - (o.base + v / s * o.amp) * H;
    }
    for (let x = 0; x < W; x++) for (let y = Math.max(0, top[x] | 0); y < H; y++) {
      const dep = y - top[x], u = x / W * F;
      const wx = u * 3 + P.noise(u * 4, y * 0.02 + o.seed, F * 4) * 0.5;
      const h1 = 1 - Math.abs(P.fbm(wx, y * (o.sharp ? 0.022 : 0.055) + o.seed, 4, F * 3) * 2 - 1), h2 = 1 - Math.abs(P.fbm(wx + 0.035, y * (o.sharp ? 0.022 : 0.055) + o.seed + 0.03, 4, F * 3) * 2 - 1);
      const slope = top[(x + 3) % W] - top[(x + W - 3) % W];
      let t = 0.52 + (h1 - h2) * (o.sharp ? 3.2 : 1.9) - P.clamp(slope * 0.035, -0.26, 0.26) - dep / H * 0.14;
      if (o.trees) t += (P.noise(x * 0.7, y * 0.5 + 9) - 0.5) * 0.34 * P.clamp(dep / 6, 0.2, 1);
      if (dep < 1.5) t += 0.12;
      t = Math.round(P.clamp(t + P.dith(x, y) * 0.13, 0, 1) * 6) / 6;
      const sn = o.snow ? P.clamp((o.snow - (y / H) + (P.noise(u * 26, y * 0.05, F * 26) - 0.5) * 0.2 + (h1 - 0.6) * 0.12) * 9, 0, 1) : 0;
      const q = ((H - 1 - y) * W + x) * 4; d[q] = t * 255; d[q + 1] = sn > 0.5 + P.dith(x, y) * 0.8 ? 255 : 0; d[q + 3] = 255;
    }
    return { data: d, w: W, h: H };
  };
  P.buildCity = function (W, H, seed) { // skyline silhouettes with windows, tileable
    const d = new Uint8Array(W * H * 4), r = P.rng(seed);
    const put = (x, y, t, b) => { x = ((x % W) + W) % W | 0; if (y < 0 || y >= H) return; const q = ((H - 1 - (y | 0)) * W + x) * 4; d[q] = t; d[q + 2] = b; d[q + 3] = 255; };
    for (let layer = 0; layer < 2; layer++) for (let x = 0; x < W;) {
      const w = 10 + r() * 24 | 0, h = (layer ? 0.16 + r() * 0.38 : 0.3 + r() * r() * 0.66) * H | 0, y0 = H - h, lit = 0.25 + r() * 0.45, k = layer ? 0.62 : 0.36, step = r() < 0.4 ? 2 : 3, crown = r();
      for (let i = 0; i < w; i++) for (let y = y0; y < H; y++) { const side = i > w * 0.72 ? 0.62 : 1, win = i > 0 && i < w - 1 && i % step && (y - y0) % 4 > 1 && y > y0 + 3; put(x + i, y, 255 * k * side * (win ? 0.8 : 1), win && hash((x + i) / step | 0, (y / 4) | 0) < lit ? 120 + hash(i + x, y) * 135 : 0); }
      if (crown < 0.3) for (let i = 0; i < 16; i++) put(x + w / 2, y0 - i, 90, i > 14 ? 255 : 0);
      if (crown > 0.8) for (let i = 3; i < w - 3; i++) for (let q = 1; q < 5; q++) put(x + i, y0 - q, 100, q === 4 ? 255 : 0);
      x += w + (r() < 0.2 ? 5 : 0);
    }
    return { data: d, w: W, h: H };
  };
  P.buildFuji = function () {
    const W = 1024, H = 384, d = new Uint8Array(W * H * 4), C = W / 2, peak = 22, r = P.rng(5);
    const hw = y => { const t = (y - peak) / (H - peak); return 26 + t * 190 + Math.pow(t, 2.5) * 290; }; // concave flanks
    for (let y = peak - 4; y < H; y++) {
      const w = hw(Math.max(y, peak)), t = (y - peak) / (H - peak);
      for (let x = Math.max(0, C - w - 4 | 0); x < Math.min(W, C + w + 4); x++) {
        const u = (x - C) / w + (P.noise(x * 0.06, y * 0.09) - 0.5) * 0.02; if (Math.abs(u) > 1) continue;
        if (y < peak + 3 + Math.sin(x * 0.35) * 2 + (Math.abs(x - C - 4) < 8 ? 3 : 0)) continue; // crater rim
        const lon = Math.asin(P.clamp(u, -1, 1)), g1 = P.fbm(lon * 9 + 20, t * 1.7, 4), g2 = P.fbm(lon * 9 + 20.14, t * 1.7, 4);
        let v = 0.5 - Math.sin(lon + 0.28) * 0.3 + (g1 - g2) * 2.6; if (t > 0.55) v += (P.noise(x * 0.5, y * 0.4) - 0.5) * 0.28 * P.ss(0.55, 0.8, t);
        const line = 0.33 + (P.fbm(lon * 13 + 3, 4, 3) - 0.5) * 0.5 + (P.noise(lon * 60, t * 3) - 0.5) * 0.12, snow = t < line;
        if (snow) v = v * 0.75 + 0.25; v = Math.round(P.clamp(v + P.dith(x, y) * 0.11, 0, 1) * 7) / 7;
        const q = ((H - 1 - y) * W + x) * 4; d[q] = v * 255; d[q + 1] = snow ? 255 : 0; d[q + 3] = 255;
      }
    }
    return { data: d, w: W, h: H };
  };

  // highway sign with live text
  const signCache = {};
  P.sign = function (top, bottom, brown) {
    const key = top + '|' + bottom + '|' + brown; if (signCache[key]) return signCache[key];
    const [c, g] = canvas(256, 112), bg = brown ? '#6b3f22' : '#0f6b45';
    R(g, 0, 0, 256, 112, '#f4f6f4'); R(g, 4, 4, 248, 104, bg); R(g, 8, 8, 240, 96, brown ? '#7a4a2a' : '#13794f');
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '34px "DotGothic16", monospace'; g.fillText(top, 128, 38, 232); g.font = '28px "DotGothic16", monospace'; g.fillText(bottom, 128, 78, 232);
    return (signCache[key] = c);
  };
})();
