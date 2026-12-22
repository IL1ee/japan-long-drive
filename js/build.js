// Architecture kit: collects quads for one stretch of scenery into a single mesh, and knows how to build
// houses, shops, towers, temples, bridges, lamps... Local axes: x right, y up, buildings face +z.
(function () {
  const P = JLD.px, T = P.TILE;
  const hx = h => typeof h === 'string' ? P.hex(h).map(v => v / 255) : h;
  const B = JLD.Build = function () { this.p = []; this.n = []; this.u = []; this.l = []; this.c = []; this.glows = []; this.lamps = []; this.at(0, 0, 0, 0); };
  const W = B.prototype;
  W.at = function (x, y, z, yaw, k) { this.ox = x; this.oy = y; this.oz = z; this.co = Math.cos(yaw || 0); this.si = Math.sin(yaw || 0); this.k = k || 1; return this; };
  W.pt = function (a) { const x = a[0] * this.k, z = a[2] * this.k; return [this.ox + this.co * x + this.si * z, this.oy + a[1] * this.k, this.oz - this.si * x + this.co * z]; };
  // counter-clockwise quad seen from outside; uv spans (u,v) tile repeats
  W.quad = function (a, b, c, d, u, v, t, col, em, lit) {
    a = this.pt(a); b = this.pt(b); c = this.pt(c); d = this.pt(d); col = hx(col || '#ffffff');
    const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], e2 = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
    const uv = [[0, 0], [u, 0], [u, v], [0, v]], q = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) { this.p.push(q[i][0], q[i][1], q[i][2]); this.n.push(nx, ny, nz); this.u.push(uv[i][0], uv[i][1]); this.l.push(t, em || 0, lit || 0); this.c.push(col[0], col[1], col[2]); }
  };
  const rep = (len, size) => Math.max(1, Math.round(len / size));
  // box standing on y. s = {t, w, h (tile size in m), em, lit}; o = {top, topT, noTop, noBack, bottom}
  W.box = function (x, y, z, w, h, d, s, col, o) {
    o = o || {}; const t = s.t || 0, X = w / 2, Z = d / 2, a = s.w ? rep(w, s.w) : 1, b = s.w ? rep(d, s.w) : 1, v = s.h ? rep(h, s.h) : 1, em = s.em, lit = s.lit;
    this.quad([x - X, y, z + Z], [x + X, y, z + Z], [x + X, y + h, z + Z], [x - X, y + h, z + Z], a, v, t, col, em, lit);
    this.quad([x + X, y, z + Z], [x + X, y, z - Z], [x + X, y + h, z - Z], [x + X, y + h, z + Z], b, v, t, col, em, lit);
    if (!o.noBack) this.quad([x + X, y, z - Z], [x - X, y, z - Z], [x - X, y + h, z - Z], [x + X, y + h, z - Z], a, v, t, col, em, lit);
    this.quad([x - X, y, z - Z], [x - X, y, z + Z], [x - X, y + h, z + Z], [x - X, y + h, z - Z], b, v, t, col, em, lit);
    if (!o.noTop) this.quad([x - X, y + h, z + Z], [x + X, y + h, z + Z], [x + X, y + h, z - Z], [x - X, y + h, z - Z], rep(w, 3), rep(d, 3), o.topT === undefined ? 0 : o.topT, o.top || col, 0);
    if (o.bottom) this.quad([x - X, y, z - Z], [x + X, y, z - Z], [x + X, y, z + Z], [x - X, y, z + Z], 1, 1, 0, o.bottom === true ? col : o.bottom, o.bem || 0);
  };
  W.cyl = function (x, y, z, r0, r1, h, n, s, col, cap) {
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (r, q, yy) => [x + Math.sin(q) * r, yy, z + Math.cos(q) * r]; this.quad(p(r0, a, y), p(r0, b, y), p(r1, b, y + h), p(r1, a, y + h), 1, s.v || 1, s.t || 0, col, s.em, s.lit); if (cap) this.quad(p(r1, a, y + h), p(r1, b, y + h), [x, y + h, z], [x, y + h, z], 1, 1, 0, cap, 0); }
  };
  // square beam from a to b
  W.beam = function (a, b, th, col, t, em) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], m = Math.hypot(d[0], d[1], d[2]) || 1, f = d.map(v => v / m), up = Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let s = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]]; const sm = Math.hypot(s[0], s[1], s[2]); s = s.map(v => v / sm * th / 2);
    const w = [s[1] * f[2] - s[2] * f[1], s[2] * f[0] - s[0] * f[2], s[0] * f[1] - s[1] * f[0]], o = (p, i, j) => [p[0] + s[0] * i + w[0] * j, p[1] + s[1] * i + w[1] * j, p[2] + s[2] * i + w[2] * j];
    for (const [i, j, k, l] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) this.quad(o(a, i, j), o(a, k, l), o(b, k, l), o(b, i, j), 1, rep(m, 2), t || 0, col, em || 0);
  };
  W.glow = function (x, y, z, size, col, flat) { const q = this.pt([x, y, z]); this.glows.push(q[0], q[1], q[2], size * this.k, col[0], col[1], col[2], flat || 0); };
  W.lamp = function (x, y, z, col) { this.lamps.push({ p: this.pt([x, y, z]), c: col }); };

  // ---------- roofs ----------
  // concave gable roof, ridge along x
  W.gable = function (y, w, d, h, over, col, tile, z0) {
    const X = w / 2 + over * 0.7, Z = d / 2 + over, n = 4, t = tile === undefined ? T.kawara : tile, dark = hx(col).map(v => v * 0.45); z0 = z0 || 0;
    const pz = k => Z * (1 - k), py = k => y + h * Math.pow(k, 1.3) - 0.1;
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, r = rep(X * 2, 3.2), v = 0.5;
      this.quad([-X, py(a), z0 + pz(a)], [X, py(a), z0 + pz(a)], [X, py(b), z0 + pz(b)], [-X, py(b), z0 + pz(b)], r, v, t, col);
      this.quad([X, py(a), z0 - pz(a)], [-X, py(a), z0 - pz(a)], [-X, py(b), z0 - pz(b)], [X, py(b), z0 - pz(b)], r, v, t, col);
      for (const s of [-1, 1]) { const g = s * w / 2, za = pz(a), zb = pz(b); if (s > 0) this.quad([g, py(a), z0 + za], [g, py(a), z0 - za], [g, py(b), z0 - zb], [g, py(b), z0 + zb], 1, 0.3, T.plaster, '#e8dcc6'); else this.quad([g, py(a), z0 - za], [g, py(a), z0 + za], [g, py(b), z0 + zb], [g, py(b), z0 - zb], 1, 0.3, T.plaster, '#e8dcc6'); }
    }
    for (const s of [-1, 1]) this.box(0, py(0) - 0.16, z0 + s * (Z - 0.06), X * 2, 0.18, 0.14, { t: 0 }, dark);
    this.box(0, y + h - 0.12, z0, X * 2 + 0.15, 0.34, 0.36, { t: T.kawara, w: 1, h: 1 }, hx(col).map(v => v * 0.8));
    for (const s of [-1, 1]) this.box(s * (X + 0.02), y + h - 0.1, z0, 0.22, 0.6, 0.42, { t: 0 }, dark);
    this.quad([-X, py(0) - 0.12, z0 - Z], [X, py(0) - 0.12, z0 - Z], [X, py(0) - 0.12, z0 + Z], [-X, py(0) - 0.12, z0 + Z], 1, 1, T.wood, '#7a5c48');
  };
  // hipped roof with upturned corners (temples, pagodas, castles)
  W.hip = function (y, w, d, h, over, up, topK, col, tile) {
    const X = w / 2 + over, Z = d / 2 + over, n = 4, m = 6, t = tile === undefined ? T.kawara : tile;
    const ring = k => { const q = 1 - k * (1 - topK); return [X * q, Z * (topK === 0 ? 1 - k : q), y + h * Math.pow(k, 1.45)]; };
    const lift = (u, k) => up * Math.pow(Math.abs(u), 3.5) * (1 - k) * (1 - k);
    for (let i = 0; i < n; i++) { const a = ring(i / n), b = ring((i + 1) / n), ka = i / n, kb = (i + 1) / n;
      for (let j = 0; j < m; j++) { const u = -1 + 2 * j / m, v = -1 + 2 * (j + 1) / m;
        this.quad([a[0] * u, a[2] + lift(u, ka), a[1]], [a[0] * v, a[2] + lift(v, ka), a[1]], [b[0] * v, b[2] + lift(v, kb), b[1]], [b[0] * u, b[2] + lift(u, kb), b[1]], X / m * 0.7, 0.5, t, col);
        this.quad([-a[0] * u, a[2] + lift(u, ka), -a[1]], [-a[0] * v, a[2] + lift(v, ka), -a[1]], [-b[0] * v, b[2] + lift(v, kb), -b[1]], [-b[0] * u, b[2] + lift(u, kb), -b[1]], X / m * 0.7, 0.5, t, col);
        this.quad([a[0], a[2] + lift(u, ka), -a[1] * u], [a[0], a[2] + lift(v, ka), -a[1] * v], [b[0], b[2] + lift(v, kb), -b[1] * v], [b[0], b[2] + lift(u, kb), -b[1] * u], Z / m * 0.7, 0.5, t, col);
        this.quad([-a[0], a[2] + lift(u, ka), a[1] * u], [-a[0], a[2] + lift(v, ka), a[1] * v], [-b[0], b[2] + lift(v, kb), b[1] * v], [-b[0], b[2] + lift(u, kb), b[1] * u], Z / m * 0.7, 0.5, t, col);
      } }
    this.quad([-X, y - 0.02, -Z], [X, y - 0.02, -Z], [X, y - 0.02, Z], [-X, y - 0.02, Z], 3, 3, T.wood, '#8a4a34');
    if (topK > 0) this.quad([-X * topK, y + h, Z * topK], [X * topK, y + h, Z * topK], [X * topK, y + h, -Z * topK], [-X * topK, y + h, -Z * topK], 1, 1, t, col);
  };

  // ---------- buildings ----------
  const ROOFS = ['#5a6a86', '#6a7078', '#4e5f58', '#7a5a50', '#56607a'], WARM = [1, 0.72, 0.38];
  W.house = function (r, snow) {
    const w = 8 + r() * 4, d = 6.5 + r() * 2, two = r() < 0.55, roof = snow ? '#ffffff' : ROOFS[r() * 5 | 0], rt = snow ? T.snowroof : T.kawara, wall = ['#ffffff', '#f3e6d2', '#e6e4dc'][r() * 3 | 0];
    this.box(0, -1.2, 0, w + 0.8, 1.45, d + 0.8, { t: T.ishigaki, w: 3, h: 2 }, '#ffffff', { top: '#a9a49a' });
    this.box(0, 0.25, 0, w, 2.9, d, { t: T.shoji, w: 2.7, h: 2.9, em: 1.5, lit: 0.62 }, wall, { noTop: true });
    if (two) { this.gable(3.05, w, d, 0.95, 0.95, roof, rt); this.box(0.4, 3.3, 0, w * 0.76, 2.7, d * 0.74, { t: T.shoji, w: 2.6, h: 2.7, em: 1.5, lit: 0.45 }, wall, { noTop: true }); this.at2(0.4, 0, 0, () => this.gable(5.9, w * 0.76, d * 0.74, 1.9, 0.85, roof, rt)); }
    else this.gable(3.05, w, d, 2.5, 1.05, roof, rt);
    this.box(-w * 0.2, 0.05, d / 2 + 0.55, 2.6, 0.22, 1.1, { t: T.wood, w: 1, h: 1 }, '#c9a07a'); // engawa step
    this.box(w * 0.24, 0.25, d / 2 + 0.05, 1.7, 2.15, 0.12, { t: T.wood, w: 1.7, h: 2.2 }, '#8a5a40'); this.lanternPaper(w * 0.24 + 1.25, 1.9, d / 2 + 0.3);
    this.glow(0, 1.7, d / 2 + 0.5, 5, [0.5, 0.32, 0.15]);
  };
  W.at2 = function (x, y, z, fn) { const o = [this.ox, this.oy, this.oz], q = this.pt([x, y, z]); this.ox = q[0]; this.oy = q[1]; this.oz = q[2]; fn(); [this.ox, this.oy, this.oz] = o; };
  W.lanternPaper = function (x, y, z) { this.cyl(x, y - 0.32, z, 0.13, 0.2, 0.12, 8, { t: T.glow, em: 1.4 }, '#ff7a4a'); this.cyl(x, y - 0.2, z, 0.2, 0.2, 0.26, 8, { t: T.glow, em: 1.4 }, '#ff8a58'); this.cyl(x, y + 0.06, z, 0.2, 0.12, 0.1, 8, { t: T.glow, em: 1.4 }, '#ff7a4a'); this.box(x, y + 0.15, z, 0.18, 0.05, 0.18, { t: 0 }, '#2a2020'); this.glow(x, y, z, 2, [0.75, 0.3, 0.12]); };
  W.shop = function (r) { // two-storey street shop
    const w = 5 + r() * 2.5, d = 8, h2 = 2.9, col = ['#d9cdb8', '#c7b299', '#e8e0d0', '#b9a58c', '#a8b0b0'][r() * 5 | 0], sg = T['signH' + (r() * 8 | 0)], sv = T['signV' + (r() * 8 | 0)];
    this.box(0, 0, 0, w, 3.2, d, { t: T.shopfront, w: 4, h: 3.2, em: 1.1 }, '#ffffff', { noTop: true, noBack: true }); this.box(0, 3.2, -0.2, w, h2, d - 0.4, { t: T.shoji, w: 2.6, h: h2, em: 1.3, lit: 0.5 }, col, { noTop: true, noBack: true });
    this.box(0, 3.15, d / 2 + 0.5, w + 0.3, 0.16, 1.3, { t: T.kawara, w: 1.5, h: 1 }, '#59647a', { topT: T.kawara, top: '#66728a' });
    if (r() < 0.6) this.gable(3.2 + h2, w, d - 0.4, 1.8, 0.7, ROOFS[r() * 5 | 0]); else { this.box(0, 3.2 + h2, -0.2, w + 0.1, 0.7, d - 0.3, { t: T.concrete, w: 4, h: 4 }, col, { top: '#8c8c90' }); this.box(-w * 0.2, 3.9 + h2, -2, 1.4, 1, 1, { t: T.corrug, w: 1, h: 1 }, '#c8ccd0'); }
    this.box(0, 3.7, d / 2 - 0.1, w * 0.6, 1.25, 0.35, { t: sg, em: 1.4 }, '#ffffff'); if (r() < 0.65) this.box(w / 2 - 0.2, 3.6, d / 2 + 0.65, 0.24, 3, 0.95, { t: sv, em: 1.7 }, '#ffffff');
    for (const s of [-1, 1]) this.lanternPaper(s * w * 0.36, 2.55, d / 2 + 0.75);
    this.glow(0, 1.8, d / 2 + 1, 7, [0.85, 0.5, 0.2]); this.glow(0, 0.06, d / 2 + 3.2, 8, [0.8, 0.45, 0.18], 1);
  };
  W.store = function () { this.box(0, 0, 0, 13, 3.9, 9, { t: T.store, w: 4.35, h: 3.9, em: 1.05 }, '#ffffff', { top: '#8d9298', noBack: true }); this.box(0, 3.9, 0, 13.2, 0.4, 9.2, { t: 0 }, '#e9ecec', { top: '#9a9ea2' }); this.glow(0, 2, 5.2, 12, [0.6, 0.72, 0.7]); this.glow(0, 0.06, 8.5, 14, [0.55, 0.66, 0.64], 1); this.box(9, 0, 5, 0.3, 6, 0.3, { t: 0 }, '#c8ccd0'); this.box(9, 5, 5, 2.4, 2, 0.4, { t: T.signH1, em: 1.5 }, '#ffffff'); };
  W.apartment = function (r, fl) {
    const w = 11 + r() * 7, d = 10, h = fl * 3, col = ['#ffffff', '#ead9c4', '#cfd8dc', '#d9c0a8', '#c2c8b8'][r() * 5 | 0];
    this.box(0, 0, 0, w, h, d, { t: T.flat, w: 3.6, h: 3, em: 1.35, lit: 0.5 }, col, { topT: T.concrete, top: '#b0b0b0' }); this.box(0, h, 0, w + 0.3, 0.8, d + 0.3, { t: T.concrete, w: 4, h: 4 }, col, { top: '#9a9a9c' });
    this.box(w * 0.25, h + 0.8, -1, 3, 2.4, 3, { t: T.concrete, w: 4, h: 4 }, '#d8d8d4'); this.cyl(-w * 0.25, h + 0.8, 0, 1, 1, 1.9, 10, { t: T.corrug }, '#dfe6ea', '#b8c0c4'); this.box(-w * 0.1, h + 0.8, 1.5, 0.08, 3.6, 0.08, { t: 0 }, '#777');
    this.box(0, 0, d / 2 + 0.05, w * 0.98, 3, 0.2, { t: T.shopfront, w: 4, h: 3, em: 1 }, '#ffffff');
  };
  W.tower = function (r, fl, lite) { // city block with stacked neon
    const w = 13 + r() * 11, d = 13 + r() * 8, h = fl * 3.5, gl = r() < 0.42, col = gl ? ['#ffffff', '#cfe4ff', '#d8f0ea'][r() * 3 | 0] : ['#c9ccd6', '#b3a9b8', '#d9cfc2', '#8f97a8'][r() * 4 | 0], s = gl ? { t: T.glass, w: 8, h: 7, em: 1, lit: 0.72 } : { t: T.office, w: 4.4, h: 3.5, em: 1.2, lit: 0.56 };
    this.box(0, 0, 0, w + 0.6, 4.4, d + 0.6, { t: r() < 0.5 ? T.shopfront : T.store, w: 4.4, h: 4.4, em: 1.1 }, '#ffffff', { top: '#5a5a66' }); this.box(0, 4.4, 0, w, h, d, s, col, { topT: T.concrete, top: '#8d8f98' });
    if (r() < 0.5) this.box(w * 0.06, 4.4 + h, 0, w * 0.66, 7, d * 0.66, s, col, { topT: T.concrete, top: '#8d8f98' });
    this.box(0, 4.4 + h, 0, w + 0.4, 1, d + 0.4, { t: T.concrete, w: 4, h: 4 }, '#a9adb8', { top: '#74767e' });
    if (!lite) {
      const N = 2 + (r() * 3 | 0); for (let i = 0; i < N; i++) { const s2 = i % 2 ? 1 : -1, hh = 8 + r() * 6, y = 5.5 + r() * Math.max(1, h * 0.5 - 6), k = r() * 8 | 0, c = P.hex(['#ff3ea5', '#36e8ff', '#ffd23e', '#ff5a3c', '#8c7bff', '#4dffa0', '#ff8a2b', '#ff4f7b'][k]).map(v => v / 255 * 0.7); this.box(s2 * (w / 2 - 0.9 - i * 0.7), y, d / 2 + 1.6, 0.4, hh, hh * 0.42, { t: T['signV' + k], em: 2 }, '#ffffff'); this.glow(s2 * (w / 2 - 0.9), y + hh / 2, d / 2 + 2, hh * 1.5, c); if (i < 2) this.glow(s2 * w * 0.3, 0.07, d / 2 + 6, 13, c.map(v => v * 0.7), 1); }
      if (r() < 0.6) { const k = r() * 8 | 0; this.box(0, 5 + h * 0.62, d / 2 + 0.3, w * 0.8, w * 0.34, 0.5, { t: T['signH' + k], em: 1.6 }, '#ffffff'); }
    }
    if (h > 40) { this.box(-w * 0.3, 5.4 + h, 0, 0.3, 9, 0.3, { t: 0 }, '#9a9aa4'); this.glow(-w * 0.3, 14.6 + h, 0, 4, [1, 0.1, 0.08], 2); }
  };
  W.farm = function (r, snow) { // red barn with a snow roof, silo and warm windows
    this.box(0, 0, 0, 13, 4.4, 8, { t: T.corrug, w: 3, h: 4.4 }, '#b0432f', { noTop: true }); this.gable(4.4, 13, 8, 4, 0.8, snow ? '#ffffff' : '#7a4a42', snow ? T.snowroof : T.corrug);
    this.box(-2, 0, 4.05, 3, 3.2, 0.15, { t: T.wood, w: 1.5, h: 3 }, '#f0e6d8'); for (const x of [2, 4.6]) { this.box(x, 1.3, 4.05, 1.5, 1.4, 0.12, { t: T.glow, em: 1.3 }, '#ffc878'); this.glow(x, 2, 4.6, 4, [0.9, 0.55, 0.22]); }
    this.cyl(9.5, 0, -1, 1.9, 1.9, 8, 12, { t: T.corrug, v: 3 }, '#cfd6dc'); this.cyl(9.5, 8, -1, 1.95, 0.2, 1.6, 12, { t: snow ? T.snowroof : T.corrug }, snow ? '#ffffff' : '#9aa');
    if (snow) this.glow(0, 0.1, 7, 9, [0.8, 0.48, 0.2], 1);
  };
  W.torii = function (k, noKasa) { // k = height in metres
    const s = k / 7, red = '#d8412c', dark = '#2b2226'; for (const q of [-1, 1]) { this.beam([q * 3.25 * s, -1.5, 0], [q * 2.95 * s, 6.3 * s, 0], 0.62 * s, red); this.box(q * 3.22 * s, -0.4, 0, 0.98 * s, 1.1 * s, 0.98 * s, { t: 0 }, dark); }
    this.box(0, 4.5 * s, 0, 7.5 * s, 0.5 * s, 0.4 * s, { t: 0 }, red, { bottom: '#a02c1e' });
    for (let i = -4; i < 4; i++) { const f = u => 0.36 * Math.pow(Math.abs(u) / 4, 2.4) * s, a = i, b = i + 1, X = 1.18 * s; for (const [y, h, d, c] of [[6.2, 0.45, 0.56, red], [6.65, 0.36, 0.86, dark]]) { const y0 = y * s, H = h * s, D = d * s / 2; const q = (u, yy, z) => [u * X, y0 + yy + f(u), z]; this.quad(q(a, 0, D), q(b, 0, D), q(b, H, D), q(a, H, D), 1, 1, 0, c); this.quad(q(b, 0, -D), q(a, 0, -D), q(a, H, -D), q(b, H, -D), 1, 1, 0, c); this.quad(q(a, H, D), q(b, H, D), q(b, H, -D), q(a, H, -D), 1, 1, 0, c); this.quad(q(a, 0, -D), q(b, 0, -D), q(b, 0, D), q(a, 0, D), 1, 1, 0, '#7a2018'); } }
    this.box(0, 5 * s, 0, 0.9 * s, 1.2 * s, 0.34 * s, { t: 0 }, dark); this.box(0, 5.15 * s, 0, 0.66 * s, 0.9 * s, 0.4 * s, { t: 0 }, '#d9b04a');
  };
  W.toro = function () { const c = '#b9b7ae'; this.box(0, -0.4, 0, 0.8, 0.65, 0.8, { t: T.rockG, w: 1, h: 1 }, c); this.cyl(0, 0.25, 0, 0.17, 0.15, 1, 8, { t: T.rockG }, c); this.box(0, 1.25, 0, 0.66, 0.16, 0.66, { t: 0 }, c); this.box(0, 1.41, 0, 0.44, 0.42, 0.44, { t: T.glow, em: 1.2 }, '#ffd59a'); for (const x of [-1, 1]) for (const z of [-1, 1]) this.box(x * 0.2, 1.41, z * 0.2, 0.09, 0.42, 0.09, { t: 0 }, c); this.hip(1.83, 0.5, 0.5, 0.34, 0.24, 0.1, 0.15, c, T.rockG); this.box(0, 2.15, 0, 0.16, 0.24, 0.16, { t: 0 }, c); this.glow(0, 1.6, 0, 2.6, [0.8, 0.5, 0.2]); this.glow(0, 0.08, 0, 4, [0.6, 0.36, 0.14], 1); };
  W.pagoda = function (n, k, wall) { // n storeys, k = scale
    let y = 0; this.box(0, -1.5, 0, 9.4 * k, 2.4, 9.4 * k, { t: T.ishigaki, w: 3, h: 2.4 }, '#ffffff', { top: '#c2bcae' }); y = 0.9;
    for (let i = 0; i < n; i++) { const w = (6.6 - i * 0.66) * k, h = 2.7 * k; this.box(0, y, 0, w, h, w, { t: T.lattice, w: 2.2 * k, h: 2.7 * k, em: 1.1 }, wall || '#ffffff', { noTop: true }); this.box(0, y + 0.55 * k, 0, w + 1 * k, 0.12 * k, w + 1 * k, { t: 0 }, '#a03222'); this.hip(y + h - 0.12, w, w, 1.35 * k, 1.75 * k, 0.62 * k, 0.48, '#66707e'); this.glow(0, y + h * 0.5, w / 2 + 0.6, w * 1.1, [0.36, 0.2, 0.08]); y += h + 0.72 * k; }
    this.box(0, y + 0.4 * k, 0, 0.9 * k, 0.4 * k, 0.9 * k, { t: 0 }, '#b88a3a'); this.cyl(0, y + 0.8 * k, 0, 0.12 * k, 0.05 * k, 6 * k, 6, { t: 0 }, '#c79a44'); for (let i = 0; i < 8; i++) this.cyl(0, y + (1.3 + i * 0.5) * k, 0, (0.5 - i * 0.035) * k, (0.5 - i * 0.035) * k, 0.1 * k, 8, { t: 0 }, '#d8ac52', '#d8ac52');
  };
  W.temple = function (w, d, k, col) { // great hall with a double roof
    this.box(0, -1.5, 0, w + 5, 2.7, d + 5, { t: T.ishigaki, w: 3, h: 2.7 }, '#ffffff', { topT: T.paveG, top: '#d8d2c4' }); for (let i = 0; i < 6; i++) this.box(0, -1.5, d / 2 + 2.6 + i * 0.36, 6, 2.6 - i * 0.44, 0.38, { t: 0 }, '#c9c2b4');
    const y = 1.2, h = 4.2 * k; this.box(0, y, 0, w, h, d, { t: T.lattice, w: 3, h, em: 1.2 }, col || '#ffffff', { noTop: true }); const n = Math.round(w / 3); for (let i = 0; i <= n; i++) for (const z of [-1, 1]) this.cyl(-w / 2 + i * w / n, y, z * (d / 2 + 1.5), 0.24, 0.22, h, 8, { t: 0 }, '#b8351f');
    this.hip(y + h - 0.2, w + 1, d + 1, 2.4 * k, 2.8 * k, 0.9 * k, 0.62, '#606c78'); this.box(0, y + h + 1.7 * k, 0, w * 0.62, 1.9 * k, d * 0.62, { t: T.lattice, w: 3, h: 2 }, '#ffffff', { noTop: true }); this.gable(y + h + 3.4 * k, w * 0.66, d * 0.66, 3.4 * k, 2 * k, '#606c78');
    for (const s of [-1, 1]) this.box(s * w * 0.4, y + h + 6.7 * k, 0, 0.5, 1.5 * k, 0.6, { t: 0 }, '#d8ac52'); this.glow(0, 3, d / 2 + 2, w * 0.8, [0.5, 0.3, 0.12]); this.glow(0, 0.1, d / 2 + 7, w, [0.5, 0.3, 0.12], 1);
  };
  W.castle = function (k) {
    for (let i = 0; i < 4; i++) { const a = (17 - i * 0.95) * k, b = (17 - (i + 1) * 0.95) * k, y = i * 2.4 * k, z = y + 2.4 * k; const q = (s, yy) => [[-s, yy, s], [s, yy, s], [s, yy, -s], [-s, yy, -s]]; const A = q(a, y), C = q(b, z); for (let j = 0; j < 4; j++) this.quad(A[j], A[(j + 1) % 4], C[(j + 1) % 4], C[j], Math.round(a / 2.2), 1, T.ishigaki, '#ffffff'); if (i === 3) this.quad(C[0], C[1], C[2], C[3], 6, 6, T.paveG, '#c9c2b2'); }
    let y = 9.6 * k; [[20, 4.6], [16.4, 4.2], [12.6, 3.9], [9, 3.7], [6.4, 3.4]].forEach(([w, h], i) => { this.box(0, y, 0, w * k, h * k, w * 0.86 * k, { t: T.castle, w: 4 * k, h: h * k, em: 1.2, lit: 0.8 }, '#ffffff', { noTop: true }); if (i < 4) { this.hip(y + h * k - 0.1, w * k, w * 0.86 * k, 1.9 * k, 1.5 * k, 0.7 * k, 0.72, '#5f9a86'); if (i % 2 === 0) this.at2(0, 0, w * 0.3 * k, () => this.gable(y + h * k + 0.2, 0.1, w * 0.3 * k, 0.1, 0.1, '#5f9a86')); } else { this.hip(y + h * k - 0.1, w * k, w * 0.86 * k, 1.3 * k, 1.5 * k, 0.7 * k, 0.66, '#5f9a86'); this.gable(y + (h + 1.1) * k, w * 0.72 * k, w * 0.6 * k, 2.4 * k, 0.6 * k, '#5f9a86'); for (const s of [-1, 1]) this.beam([s * w * 0.34 * k, y + (h + 3.4) * k, 0], [s * w * 0.42 * k, y + (h + 5) * k, 0], 0.45 * k, '#f2c64a'); } y += (h + 0.9) * k; });
    this.glow(0, 26 * k, 9 * k, 40 * k, [0.4, 0.34, 0.22]);
  };
  W.skytower = function (h) { // original red and white broadcasting tower
    const n = 15, f = t => 15 * Math.pow(1 - t, 2.1) + 1.1; for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, ra = f(a) * h / 110, rb = f(b) * h / 110, ya = a * h * 0.82, yb = b * h * 0.82, c = i % 3 === 1 ? '#f6efe6' : '#e8472c'; const q = [[-1, 1], [1, 1], [1, -1], [-1, -1]];
      for (let j = 0; j < 4; j++) { const p = q[j], s = q[(j + 1) % 4], A = [p[0] * ra, ya, p[1] * ra], C = [p[0] * rb, yb, p[1] * rb], D = [s[0] * ra, ya, s[1] * ra], E = [s[0] * rb, yb, s[1] * rb], th = h * 0.011; this.beam(A, C, th * (1.5 - a * 0.7), c, T.glow, 0.7); this.beam(A, E, th * 0.55, c, T.glow, 0.5); this.beam(D, C, th * 0.55, c, T.glow, 0.5); this.beam(C, E, th * 0.6, c, T.glow, 0.6); } }
    const y1 = h * 0.42, r1 = f(0.5) * h / 110 * 1.9; this.box(0, y1, 0, r1 * 2.3, h * 0.055, r1 * 2.3, { t: T.glass, w: 6, h: 6, em: 2 }, '#ffffff'); this.box(0, h * 0.72, 0, h * 0.05, h * 0.03, h * 0.05, { t: T.glass, w: 4, h: 3, em: 2 }, '#ffffff'); this.cyl(0, h * 0.82, 0, h * 0.008, h * 0.002, h * 0.18, 6, { t: T.glow, em: 0.8 }, '#f6efe6');
    for (const [t, s] of [[0.12, 60], [0.4, 46], [0.7, 26]]) this.glow(0, h * t, 0, h * s / 100, [1, 0.42, 0.16]); this.glow(0, h, 0, 9, [1, 0.12, 0.1], 2);
  };
  W.redBridge = function (len, rise, w) { const n = 22, y = u => rise * (1 - u * u), red = '#d23a24'; for (let i = 0; i < n; i++) { const a = -1 + 2 * i / n, b = -1 + 2 * (i + 1) / n, x0 = a * len / 2, x1 = b * len / 2, z = w / 2; this.quad([x0, y(a), z], [x1, y(b), z], [x1, y(b), -z], [x0, y(a), -z], 1, 2, T.wood, '#b8826a'); for (const s of [-1, 1]) { this.beam([x0, y(a) - 0.35, s * z], [x1, y(b) - 0.35, s * z], 0.6, red); this.beam([x0, y(a) + 1.15, s * z], [x1, y(b) + 1.15, s * z], 0.18, red); this.beam([x0, y(a) + 0.62, s * z], [x1, y(b) + 0.62, s * z], 0.1, red); if (i % 2 === 0) { this.beam([x0, y(a) - 0.3, s * z], [x0, y(a) + 1.35, s * z], 0.22, red); this.box(x0, y(a) + 1.35, s * z, 0.26, 0.2, 0.26, { t: 0 }, '#e2b44c'); } } if (i % 5 === 3) for (const s of [-1, 1]) this.beam([x0, y(a) - 0.4, s * z * 0.8], [x0, -7, s * z * 0.8], 0.45, '#8f2c1e'); } };
  W.lighthouse = function () { this.cyl(0, -3, 0, 5, 4.6, 3.4, 12, { t: T.ishigaki }, '#ffffff', '#c4bfb2'); for (let i = 0; i < 6; i++) this.cyl(0, 0.4 + i * 3, 0, 2.5 - i * 0.17, 2.33 - i * 0.17, 3, 14, { t: T.concrete }, i % 2 ? '#ea4b3a' : '#ffffff'); this.cyl(0, 18.4, 0, 2.2, 2.2, 0.3, 14, { t: 0 }, '#e8e8e8', '#cfcfcf'); this.cyl(0, 18.7, 0, 1.1, 1.1, 2.1, 10, { t: T.glow, em: 2.4 }, '#fff2c0'); this.cyl(0, 20.8, 0, 1.5, 0.1, 1.3, 10, { t: 0 }, '#c23a2a'); this.glow(0, 19.8, 0, 16, [1, 0.86, 0.5]); };
  W.boat = function (r, k) { k = k || 1; const c = ['#f4f1ea', '#dfe8ee', '#4d86a8'][r() * 3 | 0]; const h = [[-4, 0.5], [-3.6, 1.2], [0, 1.45], [3, 1.15], [4.6, 0.05]]; for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const a = h[i], b = h[i + 1], p = [a[0] * k, 0, s * a[1] * 0.75 * k], q = [b[0] * k, 0, s * b[1] * 0.75 * k], P2 = [a[0] * k, (1.1 + (i > 2 ? 0.3 : 0)) * k, s * a[1] * k], Q = [b[0] * k, (1.1 + (i > 1 ? 0.35 : 0)) * k, s * b[1] * k]; if (s > 0) this.quad(p, q, Q, P2, 2, 1, T.wood, c); else this.quad(q, p, P2, Q, 2, 1, T.wood, c); this.quad([a[0] * k, 0.9 * k, a[1] * k], [b[0] * k, 0.9 * k, b[1] * k], [b[0] * k, 0.9 * k, -b[1] * k], [a[0] * k, 0.9 * k, -a[1] * k], 1, 1, T.wood, '#c9a57e'); } this.box(-1.4 * k, 0.9 * k, 0, 2.2 * k, 1.8 * k, 1.7 * k, { t: T.castle, w: 2.2 * k, h: 1.8 * k, em: 1 }, '#ffffff', { top: '#3f6c94' }); this.box(1.4 * k, 0.9 * k, 0, 0.12 * k, 4 * k, 0.12 * k, { t: 0 }, '#8a6a50'); this.glow(1.4 * k, 4.9 * k, 0, 3, [0.9, 0.7, 0.4]); };
  W.vending = function (k) { this.box(0, 0, 0, 1.1, 1.95, 0.8, { t: T.vending, em: 1.6 }, k ? '#ffffff' : '#b8d4ff', { top: '#c8c8c8' }); this.glow(0, 1.2, 0.7, 3.4, [0.62, 0.68, 0.66]); this.glow(0, 0.06, 1.4, 4, [0.5, 0.56, 0.54], 1); };

  // ---------- road furniture ----------
  W.lampPost = function (dir, h, col) { h = h || 9; const c = '#8e98a4', L = col || [1, 0.8, 0.5]; this.cyl(0, 0, 0, 0.14, 0.09, h, 6, { t: 0 }, c); this.box(0, 0, 0, 0.42, 0.7, 0.42, { t: 0 }, '#77808a'); this.beam([0, h, 0], [dir * 1.3, h + 0.5, 0], 0.13, c); this.beam([dir * 1.3, h + 0.5, 0], [dir * 2.9, h + 0.58, 0], 0.12, c); this.box(dir * 3.1, h + 0.45, 0, 1.1, 0.16, 0.36, { t: 0 }, '#a8b0ba', { bottom: '#fff1d0', bem: 0 }); this.box(dir * 3.1, h + 0.37, 0, 0.9, 0.08, 0.28, { t: T.glow, em: 3 }, L.map(v => Math.min(1, v * 1.05))); this.glow(dir * 3.1, h + 0.3, 0, 5, L.map(v => v * 0.8)); this.glow(dir * 3.4, 0.09, 0, 17, L.map(v => v * 0.52), 1); this.lamp(dir * 3.1, h, 0, L); };
  W.pole = function (r) { const c = '#a5a39b'; this.cyl(0, -0.5, 0, 0.19, 0.13, 11.6, 7, { t: T.concrete, v: 3 }, c); this.box(0, 10.3, 0, 2.6, 0.14, 0.14, { t: 0 }, '#7d8078'); this.box(0, 9.1, 0, 1.9, 0.12, 0.12, { t: 0 }, '#7d8078'); for (const x of [-1.15, 0, 1.15]) this.cyl(x, 10.44, 0, 0.09, 0.06, 0.24, 6, { t: 0 }, '#f1efe8'); if (r() < 0.45) { this.cyl(0.42, 7.5, 0, 0.3, 0.3, 0.95, 8, { t: 0 }, '#aab0b2', '#c4cacc'); } this.box(0, 1.4, 0, 0.42, 1.4, 0.42, { t: 0 }, '#e9c93f'); this.box(0, 1.75, 0, 0.43, 0.2, 0.43, { t: 0 }, '#2b2b2e'); this.box(0, 2.25, 0, 0.43, 0.2, 0.43, { t: 0 }, '#2b2b2e'); };
  W.fence = function (len, h, col) { const n = Math.round(len / 1.6); for (let i = 0; i <= n; i++) this.box(-len / 2 + i * len / n, -0.3, 0, 0.13, h + 0.35, 0.13, { t: T.wood }, col || '#8a6248'); for (const y of [0.45, 0.92]) this.box(0, h * y, 0, len, 0.09, 0.07, { t: T.wood, w: 2 }, col || '#9a7052'); };
  W.bench = function () { this.box(0, 0.42, 0, 1.9, 0.08, 0.5, { t: T.wood }, '#d0a27a'); this.box(0, 0.62, -0.24, 1.9, 0.34, 0.06, { t: T.wood }, '#d0a27a'); for (const s of [-1, 1]) this.box(s * 0.78, 0, -0.02, 0.08, 0.95, 0.42, { t: 0 }, '#3a3d44'); };
  W.person = function (r) { const c = ['#c84a4a', '#4a6cc8', '#e8d8b8', '#3a3a48', '#6a9a6a', '#d88aa8'][r() * 6 | 0]; for (const s of [-1, 1]) this.box(s * 0.1, 0, 0, 0.15, 0.8, 0.17, { t: 0 }, '#2c2e3c'); this.box(0, 0.76, 0, 0.44, 0.62, 0.26, { t: 0 }, c); for (const s of [-1, 1]) this.box(s * 0.28, 0.8, 0.02, 0.12, 0.56, 0.15, { t: 0 }, c); this.box(0, 1.4, 0, 0.23, 0.26, 0.24, { t: 0 }, '#efc6a2'); this.box(0, 1.52, -0.02, 0.27, 0.19, 0.28, { t: 0 }, '#241a18'); if (r() < 0.3) { this.cyl(0.25, 1.9, 0.1, 0.72, 0.05, 0.3, 8, { t: 0 }, ['#e8e8f0', '#d84a4a', '#5a8ad8'][r() * 3 | 0]); this.box(0.25, 1, 0.1, 0.03, 1.1, 0.03, { t: 0 }, '#555'); } };
})();
