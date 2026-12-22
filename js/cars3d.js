// Fully 3D cars. Every body is lofted from a side profile with rounded cross-sections, real wheel arches,
// a glass house with pillars, a driver's door that opens, and a furnished right-hand-drive cabin.
// Geometry is built once per vehicle and shared; each car only owns a few tiny materials.
// Car space: +x right, +y up, -z forward, origin on the ground under the middle of the car.
(function () {
  const P = JLD.px, W = JLD.world, C = JLD.cars = {};
  const lin3 = h => { const c = P.hex(h); return c.map(v => v / 255); };

  // ---------- vehicle shapes: absolute heights in metres, x measured from the rear bumper ----------
  const SH = {
    kaze: { yb: 0.17, rc: 0.075, top: [[0, 0.83], [0.1, 0.88], [0.6, 0.9], [1.4, 0.87], [3.0, 0.8], [3.7, 0.75], [4.15, 0.64], [4.4, 0.55]], rb: [0.42, 0.87], rt: [1.5, 1.3], ft: [2.3, 1.31], fb: [3.2, 0.8], hip: [1.98, 0.36], rec: 0.36, b: 0.44, wx: [0.84, 3.55], tw: 0.24, hT: 0.66, face: 'sport' },
    hoshi: { yb: 0.24, rc: 0.06, top: [[0, 0.83], [0.12, 0.88], [1.0, 0.9], [3.0, 0.89], [4.05, 0.86], [4.3, 0.8]], rb: [0.78, 0.88], rt: [1.42, 1.34], ft: [2.3, 1.35], fb: [2.98, 0.88], hip: [1.92, 0.43], rec: 0.3, b: 0.36, wx: [0.82, 3.42], tw: 0.2, hT: 0.72, face: 'classic' },
    tsubame: { yb: 0.2, rc: 0.08, top: [[0, 0.92], [0.15, 1.0], [0.9, 1.03], [3.2, 0.98], [4.1, 0.9], [4.5, 0.78], [4.7, 0.68]], rb: [0.6, 1.0], rt: [1.48, 1.45], ft: [2.75, 1.46], fb: [3.65, 0.97], hip: [2.16, 0.5], rec: 0.3, b: 0.42, wx: [0.88, 3.8], tw: 0.21, hT: 0.72, face: 'modern' },
    mame: { yb: 0.2, rc: 0.06, top: [[0, 0.95], [2.5, 0.96], [3.0, 0.92], [3.28, 0.85], [3.4, 0.78]], rb: [0.06, 0.94], rt: [0.2, 1.68], ft: [2.2, 1.7], fb: [2.84, 0.95], hip: [1.66, 0.6], rec: 0.22, b: 0.47, wx: [0.52, 2.84], tw: 0.16, hT: 0.8, face: 'cute' },
    yama: { yb: 0.4, rc: 0.055, top: [[0, 1.14], [3.4, 1.16], [4.2, 1.13], [4.5, 1.06], [4.6, 1.0]], rb: [0.1, 1.13], rt: [0.28, 1.84], ft: [2.7, 1.86], fb: [3.36, 1.14], hip: [2.06, 0.84], rec: 0.22, b: 0.5, wx: [0.86, 3.72], tw: 0.26, hT: 0.8, face: 'boxy' },
    kujira: { yb: 0.25, rc: 0.09, top: [[0, 1.02], [4.2, 1.02], [4.4, 1.0], [4.5, 0.97]], rb: [0.06, 1.0], rt: [0.12, 1.94], ft: [3.86, 1.96], fb: [4.3, 1.01], hip: [3.02, 0.84], rec: 0.18, b: 0.56, wx: [0.8, 3.74], tw: 0.18, hT: 0.83, face: 'van' }
  };
  C.SHAPES = SH;

  // ---------- surface specs: s = slot (0 own colour, 1 paint, 2 interior, 3 rim, 4 second tone) ----------
  const S = (c, g, m, e, s) => ({ c: lin3(c), g: g || 0, m: m || 0, e: e || 0, s: s || 0 });
  const X = { paint: S('#ffffff', 1, 0.35, 0, 1), roof: S('#ffffff', 1, 0.2, 0, 4), black: S('#121317', 0.35), matt: S('#17181b', 0.04), under: S('#0a0a0b', 0), chrome: S('#e4e8ee', 1, 1), steel: S('#8c9098', 0.7, 0.8), rim: S('#ffffff', 0.55, 0.7, 0, 3), tyre: S('#1b1b1d', 0.06), inn: S('#ffffff', 0.05, 0, 0, 2), inn2: S('#c8c8c8', 0.12, 0, 0, 2), dash: S('#1c1d22', 0.12), head: S('#f4f7ff', 0.8, 0, 1), tail: S('#8a0a0e', 0.8, 0, 2), gauge: S('#0c1420', 0.3, 0, 3), amber: S('#d07010', 0.7, 0, 4), mesh: S('#0b0c0e', 0.2, 0, 5), plate: S('#f0f0e6', 0.2), glassK: S('#0a0e14', 1, 0.1), caliper: S('#d02a22', 0.4), cloth: S('#3b3d44', 0), mirS: S('#10141a', 0.3, 0, 6), mirC: S('#10141a', 0.3, 0, 7) };
  C.X = X; C.spec = S;

  // ---------- geometry writer ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const m = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / m, a[1] / m, a[2] / m]; };
  class Geo {
    constructor() { this.p = []; this.n = []; this.m = []; this.c = []; }
    v(p, n, s) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.m.push(s.s, s.g, s.m, s.e); this.c.push(s.c[0], s.c[1], s.c[2]); }
    // smooth grid of points[i][j]; kind(i,j) -> spec or [Geo, spec] or null; centre decides which way is out
    grid(pt, kind, centre, flat) {
      const I = pt.length, J = pt[0].length, N = []; let s = 0; const cc = centre || [0, 0.6, 0];
      for (let i = 0; i < I; i++) { N.push([]); for (let j = 0; j < J; j++) { const a = sub(pt[Math.min(I - 1, i + 1)][j], pt[Math.max(0, i - 1)][j]), b = sub(pt[i][Math.min(J - 1, j + 1)], pt[i][Math.max(0, j - 1)]); let n = cross(a, b); if (Math.hypot(n[0], n[1], n[2]) < 1e-9) { const q = pt[i ? i - 1 : 1] || pt[i]; n = cross(sub(pt[Math.min(I - 1, i + 1)][Math.min(J - 1, j + 1)], q[j]), b); } if (Math.hypot(n[0], n[1], n[2]) < 1e-9) n = sub(pt[i][j], cc).map(v => v * (i * 2 < I ? 1 : 1)), n.fix = 1; const fx = n.fix; n = norm(n); n.fix = fx; const d = sub(pt[i][j], cc); if (!fx) s += n[0] * d[0] + n[1] * d[1] + n[2] * d[2]; N[i].push(n); } }
      const f = s < 0 ? -1 : 1; if (f < 0) for (const r of N) for (const n of r) if (n.fix) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
      for (let i = 0; i < I - 1; i++) for (let j = 0; j < J - 1; j++) { let k = kind(i, j), g = this; if (!k) continue; if (Array.isArray(k)) { g = k[0]; k = k[1]; } const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]; let fn = null; if (flat) { fn = norm(cross(sub(pt[i + 1][j + 1], pt[i][j]), sub(pt[i][j + 1], pt[i + 1][j]))); const d = sub(pt[i][j], cc); if (fn[0] * d[0] + fn[1] * d[1] + fn[2] * d[2] < 0) fn = fn.map(v => -v); } for (const t of [0, 1, 2, 0, 2, 3]) { const [a, b] = q[t], n = fn || N[a][b]; g.v(pt[a][b], [n[0] * (fn ? 1 : f), n[1] * (fn ? 1 : f), n[2] * (fn ? 1 : f)], k); } }
      return this;
    }
    // rounded box (superellipsoid) with optional tilt about x
    blob(x, y, z, w, h, d, s, o) { o = o || {}; const e = o.e || 0.35, I = o.i || 8, J = o.j || 12, sg = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p), pt = [], ct = Math.cos(o.tilt || 0), st = Math.sin(o.tilt || 0), cr = Math.cos(o.roll || 0), sr = Math.sin(o.roll || 0); for (let i = 0; i <= I; i++) { const a = -Math.PI / 2 + Math.PI * i / I, r = []; for (let j = 0; j <= J; j++) { const b = Math.PI * 2 * j / J; let px = sg(Math.cos(a), e) * sg(Math.cos(b), e) * w / 2, py = sg(Math.sin(a), e) * h / 2, pz = sg(Math.cos(a), e) * sg(Math.sin(b), e) * d / 2; if (o.shape) [px, py, pz] = o.shape(px, py, pz); let q = py * cr - px * sr; px = px * cr + py * sr; py = q; q = py * ct - pz * st; pz = py * st + pz * ct; py = q; r.push([x + px, y + py, z + pz]); } pt.push(r); } return this.grid(pt, () => s, [x, y, z]); }
    box(x, y, z, w, h, d, s, tilt) { const c = Math.cos(tilt || 0), t = Math.sin(tilt || 0), q = (a, b, e) => { const py = b * h / 2, pz = e * d / 2; return [x + a * w / 2, y + py * c - pz * t, z + py * t + pz * c]; }; for (const f of [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]]) { const v = f.map(k => q(...k)), n = norm(cross(sub(v[1], v[0]), sub(v[2], v[0]))); for (const i of [0, 1, 2, 0, 2, 3]) this.v(v[i], n, s); } return this; }
    // surface of revolution: pts [[axis, radius]...] around axis 'x','y' or 'z' through c
    lathe(c, ax, pts, n, kind, flat) { const g = []; for (const [a, r] of pts) { const row = []; for (let j = 0; j <= n; j++) { const t = j / n * Math.PI * 2, u = Math.cos(t) * r, v = Math.sin(t) * r; row.push(ax === 'x' ? [c[0] + a, c[1] + u, c[2] + v] : ax === 'y' ? [c[0] + u, c[1] + a, c[2] + v] : [c[0] + u, c[1] + v, c[2] + a]); } g.push(row); } const m = pts.reduce((s, q) => s + q[0], 0) / pts.length; return this.grid(g, typeof kind === 'function' ? kind : () => kind, ax === 'x' ? [c[0] + m, c[1], c[2]] : ax === 'y' ? [c[0], c[1] + m, c[2]] : [c[0], c[1], c[2] + m], flat); }
    // tube along a polyline
    tube(path, r, s, n) { n = n || 7; const g = path.map((p, i) => { const d = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])), u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), v = cross(d, u), rr = typeof r === 'function' ? r(i / (path.length - 1)) : r, row = []; for (let j = 0; j <= n; j++) { const t = j / n * 6.2832, a = Math.cos(t) * rr, b = Math.sin(t) * rr; row.push([p[0] + u[0] * a + v[0] * b, p[1] + u[1] * a + v[1] * b, p[2] + u[2] * a + v[2] * b]); } return row; }); const mid = path[path.length >> 1]; return this.grid(g, () => s, mid); }
    move(dx, dy, dz) { for (let i = 0; i < this.p.length; i += 3) { this.p[i] += dx; this.p[i + 1] += dy; this.p[i + 2] += dz; } return this; }
    build() { if (!this.p.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 4)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 3)); g.computeBoundingSphere(); return g; }
  }
  C.Geo = Geo;

  // ---------- body ----------
  const line = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) return P.lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])); return pts[pts.length - 1][1]; };
  const soft = (pts, x) => { let s = 0; for (let k = -3; k <= 3; k++) s += line(pts, x + k * 0.05); return s / 7; };

  function makeParts(v, lod) {
    const h = SH[v.id], L = v.len, HW = v.wid / 2, R = v.wheel, Ra = R + 0.05, G = { body: new Geo(), door: new Geo(), glass: new Geo(), dglass: new Geo(), steer: new Geo() }, zz = x => L / 2 - x, bow = h.face === 'van' || h.face === 'boxy' ? 0.07 : 0.13, x0 = bow, x1 = L - bow;
    const top = x => soft(h.top, x), wid = x => { const u = (x / L) * 2 - 1, e = Math.min(x - x0, x1 - x); let w = HW * (1 - 0.055 * Math.pow(Math.abs(u), 3)); if (e < 0.24) w -= 0.075 * Math.pow(1 - e / 0.24, 2); return w; };
    const flare = x => (h.face === 'boxy' ? 0.045 : h.face === 'sport' ? 0.035 : 0.02) * h.wx.reduce((s, c) => s + Math.exp(-Math.pow((x - c) / 0.44, 2)), 0);
    const low = x => { const e = Math.min(x, L - x); return h.yb + (e < 0.7 ? 0.07 * Math.pow(1 - e / 0.7, 2) : 0); };
    const arch = x => { let y = low(x); for (const c of h.wx) { const d = Math.abs(x - c); if (d < Ra) y = Math.max(y, R + Math.sqrt(Ra * Ra - d * d)); } return y; };
    const d1 = Math.min(h.fb[0] - 0.1, h.wx[1] - Ra - 0.03), bx = h.rb[0] + h.b * (h.fb[0] - h.rb[0]), d0 = Math.max(bx + 0.02, d1 - 1.3);
    // half width of the body skin at height y
    const F = [0, 0.05, 0.16, 0.3, 0.45, 0.6, 0.66, 0.8, 0.92, 1];
    const skin = (x, f) => wid(x) + flare(x) * (1 - 0.3 * f) - 0.045 * Math.pow(1 - Math.min(1, f / 0.3), 2) - (f > 0.63 ? 0.012 + 0.035 * Math.pow((f - 0.63) / 0.37, 1.6) : 0.012 * Math.sin(P.clamp((f - 0.16) / 0.47, 0, 1) * Math.PI));
    const xs = new Set([x0, x1, d0, d1]); for (let x = x0; x < x1; x += lod ? 0.2 : 0.1) xs.add(+x.toFixed(3)); for (const c of h.wx) { const n = lod ? 8 : 14; for (let k = 0; k <= n; k++) xs.add(+(c - Math.cos(k / n * Math.PI) * Ra).toFixed(4)); } for (const c of h.wx) { xs.add(+(c - Ra - 0.002).toFixed(4)); xs.add(+(c + Ra + 0.002).toFixed(4)); }
    const XS = [...xs].sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 0.0015 || x === d0 || x === d1);
    const shoulder = x => top(x) - h.rc, rowsS = F.length, arcN = 4, topN = 4;
    const section = x => { const ya = arch(x), ys = Math.max(ya + 0.02, shoulder(x)), out = []; for (const f of F) out.push([skin(x, f), P.lerp(ya, ys, f)]); const we = skin(x, 1); for (let k = 1; k <= arcN; k++) { const a = k / arcN * Math.PI / 2; out.push([we - h.rc * 1.25 * (1 - Math.cos(a)), ys + h.rc * Math.sin(a) + flare(x) * 0.5]); } const wt = we - h.rc * 1.25, yt = ys + h.rc; for (let k = 1; k <= topN; k++) { const q = 1 - k / topN; out.push([wt * q, yt + flare(x) * 0.5 * q * q + 0.028 * (1 - q * q)]); } return out; };
    for (const s of [1, -1]) {
      const g = XS.map(x => section(x).map(([a, y]) => [s * a, y, zz(x)]));
      G.body.grid(g, (i, j) => { const x = (XS[i] + XS[i + 1]) / 2; if (j < 1) return h.face === 'boxy' || v.chrome ? (v.chrome ? X.chrome : X.black) : X.paint; if (s > 0 && x > d0 && x < d1 && j >= 1 && j < rowsS + arcN) return [G.door, X.paint]; if (x > h.rb[0] + 0.15 && x < h.fb[0] - 0.12 && j >= rowsS + arcN - 1) return null; return X.paint; });
      // arch lips, wells and belly
      const well = XS.map(x => { const a = arch(x), w = skin(x, 0); return [[s * w, a, zz(x)], [s * (w - 0.3), a, zz(x)], [s * (w - 0.3), low(x), zz(x)], [0, low(x), zz(x)]]; }); G.body.grid(well, () => X.under, [0, 0.6, 0], true);
      if (!lod) { // door shut lines, handles, side sill, mirrors
        for (const x of [d0, d1]) { const p = []; for (let f = 0.1; f <= 1.001; f += 0.18) p.push([s * (skin(x, f) + 0.002), P.lerp(arch(x), shoulder(x), f), zz(x)]); G.body.tube(p, 0.006, X.under, 4); }
        const gx = d0 + 0.17, gd = s > 0 ? G.door : G.body; gd.blob(s * (skin(gx, 0.8) + 0.012), P.lerp(arch(gx), shoulder(gx), 0.82), zz(gx), 0.035, 0.03, 0.17, v.chrome ? X.chrome : X.paint, { i: 5, j: 8 });
      }
      G.body.box(s * (skin(L / 2, 0) - 0.03), h.yb + 0.02, zz((h.wx[0] + h.wx[1]) / 2), 0.1, 0.05, h.wx[1] - h.wx[0] - Ra * 2 - 0.02, X.black);
      { const mx = h.fb[0] - 0.22, my = line([[h.rb[0], h.rb[1]], [h.fb[0], h.fb[1]]], mx) + 0.1, gd = s > 0 && !lod ? G.door : G.body; gd.blob(s * (HW + 0.06), my, zz(mx), 0.19, 0.12, 0.11, X.paint, { e: 0.6 }); gd.box(s * (HW - 0.045), my - 0.05, zz(mx), 0.08, 0.03, 0.05, X.black); gd.box(s * (HW + 0.06), my, zz(mx) + 0.055, 0.155, 0.088, 0.01, X.mirS); h.mirY = my; }
    }

    // ---------- front and rear faces ----------
    const face = (front, sl, vl, kind) => { const x = front ? x1 : x0, yb = low(x), ys = shoulder(x), yt = top(x) + 0.004, hw = y => { const f = P.clamp((y - yb) / (ys - yb), 0, 1), a = skin(x, f); if (y <= ys) return a; const q = Math.min(1, (y - ys) / (yt - ys)); return a - h.rc * 1.25 * (1 - Math.sqrt(1 - q * q)) - (q > 0.98 ? 0.02 : 0); }; const SS = sl.slice().reverse().map(a => -a).concat(sl[0] === 0 ? sl.slice(1) : sl), at = (s, k) => { const y = P.lerp(yb, yt, k), out = bow * (1 - Math.pow(Math.abs(s), 2.6)) * (k > 0.5 ? 1 - 0.55 * Math.pow((k - 0.5) / 0.5, 2) : 0.82 + 0.18 * k * 2); return [s * hw(y), y, front ? -(L / 2 - bow) - out : (L / 2 - bow) + out]; };
      const g = SS.map(s => vl.map(k => at(s, k))); G.body.grid(g, (i, j) => kind(Math.abs(SS[i] + SS[i + 1]) / 2, (vl[j] + vl[j + 1]) / 2)); const lid = []; for (let i = -12; i <= 12; i++) { const a = at(i / 12, 0.985), e = front ? 1 : -1, w = skin(x, 1), y = q => top(x + q) + 0.028 * (1 - Math.pow(i / 12, 2)) + flare(x) * 0.3; lid.push([a, [a[0], P.lerp(a[1], y(0), 0.7), P.lerp(a[2], front ? -(L / 2 - bow) : L / 2 - bow, 0.5)], [P.clamp(a[0], -w, w), y(0), front ? -(L / 2 - bow) : L / 2 - bow], [P.clamp(a[0], -w, w), y(-e * 0.05) - 0.004, (front ? -1 : 1) * (L / 2 - bow - 0.05)]]); } G.body.grid(lid, () => X.paint, [0, 0.2, front ? -L / 2 + 0.8 : L / 2 - 0.8]); return at; };
    const bumper = v.chrome ? X.chrome : X.paint; let Ff, Fr; const inn = (a, x, b) => x > a && x < b;
    if (h.face === 'sport') {
      Ff = face(true, [0, 0.2, 0.4, 0.5, 0.54, 0.7, 0.74, 0.88, 0.92, 1], [0, 0.07, 0.14, 0.26, 0.4, 0.46, 0.58, 0.62, 0.72, 0.76, 0.88, 1], (s, k) => k < 0.07 ? X.black : inn(0.62, k, 0.72) && inn(0.54, s, 0.7) || inn(0.62, k, 0.72) && inn(0.74, s, 0.88) ? X.head : inn(0.58, k, 0.76) && inn(0.5, s, 0.92) ? X.glassK : inn(0.14, k, 0.4) && s < 0.5 ? X.mesh : inn(0.14, k, 0.46) && inn(0.7, s, 0.92) ? X.black : X.paint);
      Fr = face(false, [0, 0.16, 0.2, 0.34, 0.38, 0.6, 0.64, 0.9, 0.94, 1], [0, 0.1, 0.24, 0.3, 0.46, 0.54, 0.6, 0.64, 0.7, 0.76, 1], (s, k) => k < 0.24 ? (s < 0.64 ? X.black : X.paint) : inn(0.3, k, 0.46) && s < 0.2 ? X.plate : inn(0.6, k, 0.7) && (inn(0.38, s, 0.9)) || inn(0.6, k, 0.64) ? X.tail : inn(0.54, k, 0.76) && s < 0.94 ? X.glassK : X.paint);
    } else if (h.face === 'modern') {
      Ff = face(true, [0, 0.2, 0.42, 0.5, 0.54, 0.66, 0.7, 0.9, 0.95, 1], [0, 0.08, 0.16, 0.34, 0.42, 0.58, 0.64, 0.74, 0.8, 0.86, 1], (s, k) => k < 0.08 ? X.black : inn(0.64, k, 0.74) && inn(0.54, s, 0.9) ? X.head : inn(0.58, k, 0.8) && inn(0.5, s, 0.95) ? X.glassK : inn(0.42, k, 0.8) && s < 0.42 ? X.mesh : inn(0.16, k, 0.34) && s < 0.66 ? X.black : inn(0.16, k, 0.34) && inn(0.7, s, 0.9) ? X.steel : X.paint);
      Fr = face(false, [0, 0.2, 0.44, 0.5, 0.92, 0.96, 1], [0, 0.18, 0.4, 0.44, 0.56, 0.62, 0.68, 0.78, 0.84, 1], (s, k) => k < 0.18 ? X.black : inn(0.44, k, 0.56) && s < 0.2 ? X.plate : inn(0.62, k, 0.78) && inn(0.5, s, 0.92) || inn(0.62, k, 0.68) && s < 0.5 ? X.tail : X.paint);
    } else if (h.face === 'cute') {
      Ff = face(true, [0, 0.3, 0.5, 0.56, 0.88, 0.94, 1], [0, 0.1, 0.18, 0.34, 0.5, 0.56, 0.6, 0.86, 0.9, 1], (s, k) => k < 0.1 ? X.black : inn(0.6, k, 0.86) && inn(0.56, s, 0.88) ? X.head : inn(0.56, k, 0.9) && inn(0.5, s, 0.94) ? X.glassK : inn(0.18, k, 0.34) && s < 0.5 ? X.black : inn(0.6, k, 0.86) && s < 0.3 ? X.mesh : X.paint);
      Fr = face(false, [0, 0.22, 0.7, 0.74, 0.95, 1], [0, 0.16, 0.36, 0.52, 0.6, 0.9, 0.94, 1], (s, k) => k < 0.16 ? X.black : inn(0.36, k, 0.52) && s < 0.22 ? X.plate : inn(0.6, k, 0.9) && inn(0.74, s, 0.95) ? X.tail : X.paint);
    } else if (h.face === 'boxy') {
      Ff = face(true, [0, 0.12, 0.24, 0.36, 0.48, 0.56, 0.9, 0.96, 1], [0, 0.32, 0.4, 0.5, 0.84, 0.9, 1], (s, k) => k < 0.32 ? X.black : inn(0.5, k, 0.84) && s < 0.48 ? X.mesh : inn(0.5, k, 0.84) && s < 0.96 ? X.black : X.paint);
      Fr = face(false, [0, 0.22, 0.8, 0.84, 0.97, 1], [0, 0.3, 0.42, 0.54, 0.58, 0.9, 1], (s, k) => k < 0.3 ? X.black : inn(0.42, k, 0.54) && s < 0.22 ? X.plate : inn(0.58, k, 0.9) && inn(0.84, s, 0.97) ? X.tail : X.paint);
    } else { // classic and van: chrome bumpers and round lamps
      const van = h.face === 'van'; Ff = face(true, [0, 0.16, 0.32, 0.46, 0.6, 0.94, 1], van ? [0, 0.14, 0.3, 0.36, 0.6, 0.66, 0.95, 1] : [0, 0.14, 0.42, 0.5, 0.88, 0.94, 1], (s, k) => k < 0.14 ? X.black : van ? (inn(0.6, k, 0.66) ? X.chrome : X.paint) : inn(0.5, k, 0.88) && s < 0.94 ? (s < 0.46 ? X.mesh : X.black) : inn(0.88, k, 0.94) && s < 0.94 ? X.chrome : X.paint);
      Fr = face(false, [0, 0.2, 0.44, 0.5, 0.92, 1], van ? [0, 0.16, 0.34, 0.46, 0.5, 0.72, 1] : [0, 0.16, 0.42, 0.56, 0.6, 0.84, 0.88, 1], (s, k) => k < 0.16 ? X.black : inn(van ? 0.34 : 0.42, k, van ? 0.46 : 0.56) && s < 0.2 ? X.plate : van ? (inn(0.5, k, 0.72) && inn(0.5, s, 0.92) && s > 0.7 ? X.tail : X.paint) : inn(0.6, k, 0.84) && s > 0.5 && s < 0.92 ? X.tail : inn(0.6, k, 0.88) && s <= 0.5 ? X.black : X.paint);
    }
    const disc = (p, r, dir, kind, ring) => { G.body.lathe(p, 'z', [[dir * 0.05, 0.001], [dir * 0.045, r * 0.6], [dir * 0.02, r]], 16, kind); if (ring) G.body.lathe(p, 'z', [[dir * 0.0, r * 0.98], [dir * 0.05, r * 1.02], [dir * 0.04, r * 1.16], [dir * -0.02, r * 1.2]], 16, ring); };
    const lampP = [], tailP = [];
    if (h.face === 'classic') { for (const s of [-1, 1]) { disc(Ff(s * 0.79, 0.69), 0.088, -1, X.head, X.chrome); disc(Ff(s * 0.58, 0.69), 0.074, -1, X.head, X.chrome); disc(Ff(s * 0.72, 0.36), 0.035, -1, X.amber); } for (let i = -3; i <= 3; i++) { const p = Ff(i * 0.12, 0.69); G.body.box(p[0], p[1], p[2] - 0.012, 0.012, 0.15, 0.02, X.chrome); } }
    if (h.face === 'van') { for (const s of [-1, 1]) { disc(Ff(s * 0.68, 0.46), 0.1, -1, X.head, X.chrome); disc(Ff(s * 0.68, 0.24), 0.04, -1, X.amber); } }
    if (h.face === 'boxy') { for (const s of [-1, 1]) disc(Ff(s * 0.72, 0.67), 0.1, -1, X.head, X.steel); G.body.box(0, h.yb + 0.24, -L / 2 - 0.03, v.wid * 0.96, 0.17, 0.16, X.matt); G.body.box(0, h.yb + 0.24, L / 2 + 0.02, v.wid * 0.96, 0.17, 0.12, X.matt); G.body.lathe([0.2, 1.02, L / 2 + 0.05], 'z', [[-0.02, 0.36], [0.16, 0.37], [0.19, 0.3], [0.19, 0.001]], 20, i => i < 1 ? X.tyre : X.black); G.body.tube([[-0.55, h.yb + 0.3, -L / 2 - 0.08], [-0.5, 0.95, -L / 2 - 0.13], [0.5, 0.95, -L / 2 - 0.13], [0.55, h.yb + 0.3, -L / 2 - 0.08]], 0.028, X.black); }
    if (v.chrome) for (const [z, f] of [[-1, Ff], [1, Fr]]) { const p = []; for (let i = -8; i <= 8; i++) { const q = f(i / 8 * 0.99, h.face === 'van' ? 0.2 : 0.26); p.push([q[0] * 1.03, q[1], q[2] + z * 0.045]); } G.body.tube(p, 0.055, X.chrome, 8); }
    { const p = Ff(0, h.face === 'van' ? 0.2 : 0.3); G.body.box(0, p[1], p[2] - (v.chrome ? 0.12 : h.face === 'boxy' ? 0.14 : 0.012), 0.33, 0.12, 0.012, X.plate); }
    for (const s of [-1, 1]) { lampP.push(Ff(s * 0.74, h.face === 'van' ? 0.46 : 0.68)); tailP.push(Fr(s * 0.72, h.face === 'van' ? 0.6 : 0.68)); }
    if (h.face === 'sport') { for (const s of [-1, 1]) for (const q of [0.4, 0.52]) { const p = Fr(s * q, 0.13); G.body.lathe([p[0], p[1], p[2] + 0.02], 'z', [[-0.1, 0.042], [0.03, 0.044], [0.03, 0.034], [-0.06, 0.032]], 12, X.chrome); }
      const y = 1.02, z = zz(0.24), wing = []; for (let i = -8; i <= 8; i++) { const a = i / 8, X0 = a * HW * 0.94, dy = -0.05 * Math.pow(Math.abs(a), 4); wing.push([[X0, y + dy, z - 0.16], [X0, y + 0.03 + dy, z - 0.08], [X0, y + 0.035 + dy, z + 0.08], [X0, y + 0.05 + dy, z + 0.16], [X0, y + 0.02 + dy, z + 0.14], [X0, y - 0.005 + dy, z]]); } G.body.grid(wing, () => X.paint, [0, y + 0.01, z]); for (const s of [-1, 1]) { G.body.box(s * HW * 0.6, 0.94, z, 0.03, 0.16, 0.16, X.black); G.body.box(s * HW * 0.94, y - 0.03, z, 0.02, 0.12, 0.32, X.paint); }
      const sp = []; for (let i = -8; i <= 8; i++) { const q = Ff(i / 8, 0.02); sp.push([q[0] * 1.02, q[1] - 0.01, q[2] - 0.05]); } G.body.tube(sp, 0.018, X.black, 5); } else if (!v.chrome || h.face === 'classic') { const p = Fr(-0.55, 0.1); G.body.lathe([p[0], p[1] - 0.02, p[2] + 0.02], 'z', [[-0.12, 0.034], [0.05, 0.036], [0.05, 0.027], [-0.06, 0.025]], 10, X.chrome); }

    // ---------- glass house ----------
    const fD = P.clamp((d1 - h.rb[0]) / (h.fb[0] - h.rb[0]), 0, 1), pillar = v.twoTone ? X.roof : X.paint, dark = h.face === 'classic' || v.twoTone ? pillar : X.black;
    const ringF = []; for (const q of [0, 0.3, 0.6, 0.86]) ringF.push(['r', q]); const cEnd = h.face === 'sport' ? 0.2 : 0.09, sideF = [0, cEnd * 0.5, cEnd, P.lerp(cEnd, h.b, 0.5), h.b - 0.02, h.b + 0.025, P.lerp(h.b, 0.93, 0.5)]; if (fD < 0.88) sideF.push(fD); sideF.push(0.945, 1); sideF.sort((a, b) => a - b); for (const f of sideF) ringF.push(['s', f]); for (const q of [0.93, 0.6, 0.3, 0]) ringF.push(['f', q]);
    const rowsH = [0, 0.07, 0.2, 0.45, 0.7, 0.9, 0.96, 1], tops = [0.93, 0.78, 0.45, 0], hB = HW * 0.925, hT = HW * h.hT;
    const ringPt = ([k, q], t) => { const xr = P.lerp(h.rb[0], h.rt[0], t), xf = P.lerp(h.fb[0], h.ft[0], t), hw = P.lerp(hB, hT, Math.pow(t, 1.15)), bR = 0.1, bF = 0.17; let x, a; if (k === 'r') { x = xr - bR * (1 - q * q); a = q * hw * 0.97; } else if (k === 'f') { x = xf + bF * (1 - q * q); a = q * hw * 0.97; } else { x = P.lerp(xr, xf, q); a = hw * (1 - 0.05 * Math.pow(Math.abs(q * 2 - 1), 3)); } const fx = P.clamp((x - xr) / (xf - xr), 0, 1), yb = P.lerp(h.rb[1], h.fb[1], fx) - 0.02, yt = P.lerp(h.rt[1], h.ft[1], fx) - 0.045; return [a, P.lerp(yb, yt, t), zz(x), x]; };
    const midX = (h.rt[0] + h.ft[0]) / 2;
    for (const s of [1, -1]) {
      const g = []; for (const t of rowsH) g.push(ringF.map(r => { const p = ringPt(r, t); return [s * p[0], p[1], p[2]]; })); for (const k of tops) g.push(ringF.map(r => { const p = ringPt(r, 1), x = P.lerp(midX, p[3], k > 0.8 ? 0.985 : k), a = p[0] * k; return [s * a, p[1] + 0.045 * (1 - Math.pow(k, 2.2)) + (k > 0.9 ? 0.012 : 0), zz(x)]; }));
      const kind = (i, j) => { const a = ringF[j], b = ringF[j + 1], t0 = rowsH[i], win = i >= 1 && i < 5; if (i >= 5) return i >= 6 ? (v.twoTone ? X.roof : X.paint) : (a[0] === 's' && b[0] === 's' && v.chrome ? X.chrome : v.twoTone ? X.roof : X.paint); if (t0 === 0) return a[0] === 's' && b[0] === 's' ? (v.chrome ? X.chrome : X.black) : X.black;
        if (a[0] === 'r' && b[0] === 'r' || a[0] === 'f' && b[0] === 'f') return win ? 'g' : X.black; if (a[0] === 's' && b[0] === 's') { const m = (a[1] + b[1]) / 2; if (m < cEnd) return pillar; if (m > h.b - 0.02 && m < h.b + 0.025) return dark; if (m > 0.945) return dark; if (m > h.b && m < fD) return 'd'; return 'g'; } return a[0] === 'r' ? pillar : dark; };
      G.body.grid(g, (i, j) => { const k = kind(i, j); if (!lod && i === 0 && s > 0 && ringF[j][0] === 's' && ringF[j + 1][0] === 's' && ringF[j][1] > h.b && ringF[j + 1][1] <= fD + 0.001) return [G.door, k]; if (k === 'g' || k === 'd') return lod ? X.glassK : [k === 'd' && s > 0 ? G.dglass : G.glass, X.glassK]; return k; }, [0, h.rt[1] - 0.35, zz(midX)]);
    }
    if (v.roofRack) { const y = h.rt[1] + 0.06; for (const s of [-1, 1]) G.body.tube([[s * HW * 0.66, y - 0.08, zz(0.4)], [s * HW * 0.66, y, zz(0.5)], [s * HW * 0.66, y, zz(2.6)], [s * HW * 0.66, y - 0.06, zz(2.72)]], 0.022, X.matt); for (const x of [0.7, 1.25, 1.8, 2.35]) G.body.box(0, y, zz(x), v.wid * 0.66, 0.025, 0.05, X.matt); G.body.blob(0, y + 0.13, zz(1.1), 0.9, 0.24, 0.7, S('#4a5a42', 0), { e: 0.4 }); G.body.blob(0.05, y + 0.12, zz(1.9), 0.8, 0.2, 0.44, S('#b8863c', 0), { e: 0.5 }); }

    // ---------- cabin ----------
    const seatX = v.wid * 0.2, fl = h.yb + 0.05, hz = zz(h.hip[0]), hy = h.hip[1], swC = [seatX, hy + (h.face === 'van' ? 0.33 : 0.37), hz - 0.4], swT = h.face === 'van' ? 1.05 : 0.42; // tilt of the wheel from vertical
    if (!lod) {
      const b = G.body, zr = zz(h.rb[0] + 0.25), zf = zz(h.fb[0] + 0.02); b.box(0, fl, (zr + zf) / 2, v.wid * 0.86, 0.03, zr - zf, X.cloth); b.box(0, (fl + h.fb[1]) / 2, zf, v.wid * 0.84, h.fb[1] - fl, 0.03, X.dash); b.box(0, (fl + h.rb[1]) / 2, zz(Math.max(h.rb[0] + 0.28, h.hip[0] - 1.35)), v.wid * 0.84, h.rb[1] - fl, 0.04, X.inn);
      for (const s of [-1, 1]) { const w = HW - 0.1; for (const [a, e] of [[h.rb[0] + 0.25, d0], [d0, d1], [d1, h.fb[0]]]) { const tgt = s > 0 && a === d0 ? G.door : b; const zc = (zz(a) + zz(e)) / 2, len = Math.abs(zz(a) - zz(e)), y1 = Math.min(h.rb[1], h.fb[1]) - 0.03; if (len < 0.05) continue; tgt.box(s * w, (fl + y1) / 2 + 0.02, zc, 0.03, y1 - fl, len - 0.01, X.inn); if (a === d0) { tgt.blob(s * (w - 0.04), P.lerp(fl, y1, 0.62), zc + 0.05, 0.09, 0.07, len * 0.6, X.dash, { e: 0.5 }); tgt.box(s * (w - 0.02), P.lerp(fl, y1, 0.84), zc - len * 0.2, 0.02, 0.022, 0.13, X.chrome); if (s > 0) { const xE = d0 + 0.012; tgt.box((w + skin(xE, 0.6)) / 2, (fl + y1) / 2 + 0.03, zz(xE), skin(xE, 0.6) - w + 0.01, y1 - fl - 0.02, 0.02, X.paint); } } } }
      // dashboard: a soft roll across the cabin with an instrument hood
      const dz = hz - 0.56, dy = Math.min(h.fb[1] + 0.035, swC[1] + 0.12), prof = [[0.02, -0.3], [0.05, -0.2], [0.02, -0.11], [0.06, -0.07], [0.02, -0.01], [-0.1, 0.015], [-0.4, 0.0], [zf - dz - 0.02, -0.06]], g = []; for (let i = -6; i <= 6; i++) { const a = i / 6; g.push(prof.map(([z, y]) => [a * (HW - 0.1), dy + y, dz + z + 0.05 * a * a])); } b.grid(g, (i, j) => j === 2 ? X.black : X.dash, [0, dy - 0.2, dz - 0.3]);
      b.blob(seatX, dy + 0.02, dz - 0.03, 0.4, 0.12, 0.24, X.dash, { e: 0.6 }); for (const s of [-1, 1]) b.lathe([seatX + s * 0.085, dy + 0.012, dz + 0.082], 'z', [[0.006, 0.001], [0.006, 0.055], [0.0, 0.062]], 14, i => i ? X.chrome : X.gauge); b.box(0, dy - 0.08, dz + 0.055, 0.25, 0.12, 0.02, X.gauge); for (const x of [-0.42, -0.2, 0.2]) b.box(x * v.wid * 0.62, dy - 0.035, dz + 0.062, 0.14, 0.045, 0.012, X.black);
      b.blob(0, (fl + hy) / 2 + 0.06, hz - 0.05, 0.2, hy - fl + 0.12, 1.0, X.dash, { e: 0.35 }); b.tube([[0, hy + 0.08, hz - 0.3], [0.01, hy + 0.2, hz - 0.27]], 0.014, X.chrome); b.blob(0.01, hy + 0.23, hz - 0.265, 0.05, 0.06, 0.05, X.black, { e: 0.8 });
      // seats with bolsters and head rests; the cushion top sits exactly under the driver's hips
      const st = h.rec, seat = (x, z, k) => { const up = (d, o) => [x, hy - 0.06 + Math.cos(st) * d - Math.sin(st) * (o || 0), z + 0.13 + Math.sin(st) * d + Math.cos(st) * (o || 0)]; const roof = h.rt[1] - 0.12, H = Math.min(0.62, (roof - hy - 0.16) / Math.cos(st)); b.blob(x, hy - 0.135, z - 0.16, 0.5 * k, 0.15, 0.56, X.inn, { e: 0.4, tilt: 0.1 }); for (const s of [-1, 1]) b.blob(x + s * 0.225 * k, hy - 0.09, z - 0.17, 0.09, 0.13, 0.5, X.inn2, { e: 0.6, tilt: 0.1 }); let p = up(H * 0.5, 0.045); b.blob(p[0], p[1], p[2], 0.44 * k, H, 0.13, X.inn, { e: 0.42, tilt: st }); for (const s of [-1, 1]) { p = up(H * 0.46, 0.0); b.blob(p[0] + s * 0.215 * k, p[1], p[2], 0.09, H * 0.82, 0.15, X.inn2, { e: 0.6, tilt: st }); } p = up(H + 0.05, 0.05); if (p[1] < roof) b.blob(p[0], p[1], p[2], 0.25, 0.15, 0.1, X.inn, { e: 0.55, tilt: st }); b.box(x, (hy - 0.2 + fl) / 2, z - 0.15, 0.4, Math.max(0.03, hy - 0.2 - fl), 0.46, X.black); };
      seat(seatX, hz, 1); seat(-seatX, hz, 1); if (h.hip[0] - h.rb[0] > 1.35) for (const s of [-1, 1]) seat(s * v.wid * 0.21, hz + 0.86, 1);
      b.box(0.02, h.ft[1] - 0.13, zz(h.ft[0]) - 0.08, 0.22, 0.06, 0.02, X.black); b.box(0.02, h.ft[1] - 0.13, zz(h.ft[0]) - 0.068, 0.205, 0.048, 0.004, X.mirC); for (const s of [-1, 1]) b.box(s * seatX, h.ft[1] - 0.075, zz(h.ft[0]) - 0.02, 0.36, 0.02, 0.15, X.cloth, -0.35); for (const x of [-0.1, 0, 0.1]) b.box(seatX + x, fl + 0.12, hz - 0.92, 0.06, 0.1, 0.02, X.steel, 0.5); // pedals
      // steering wheel, modelled facing +z at the origin
      const w = G.steer, R0 = 0.178, ring = []; for (let i = 0; i <= 24; i++) { const t = i / 24 * 6.2832; ring.push([Math.sin(t) * R0, Math.cos(t) * R0, 0]); } w.tube(ring, 0.0165, X.black, 7); w.blob(0, 0, -0.01, 0.13, 0.11, 0.05, X.dash, { e: 0.6 }); for (const t of [Math.PI / 2, -Math.PI / 2, Math.PI]) w.tube([[Math.sin(t) * 0.05, Math.cos(t) * 0.05, -0.01], [Math.sin(t) * R0, Math.cos(t) * R0, 0]], 0.014, X.steel, 6); w.tube([[0, 0, -0.02], [0, 0, -0.22]], 0.03, X.dash, 7);
    }
    const geo = {}; for (const k in G) geo[k] = G[k].build();
    // the door turns about its front edge
    const pivot = [skin(d1, 0.5) - 0.02, 0, zz(d1)]; for (const k of ['door', 'dglass']) if (geo[k]) geo[k].translate(-pivot[0], 0, -pivot[2]);
    return { geo, info: { L, HW, R, seat: [seatX, hy, hz], rec: h.rec, floor: fl, sw: swC, swTilt: swT, swR: 0.178, pivot, doorLen: d1 - d0, sill: h.yb, sideX: skin((d0 + d1) / 2, 0.5), roof: h.rt[1], wx: h.wx.map(zz), lampP, tailP, belt: h.fb[1], mir: [h.mirY || 1, h.ft[1] - 0.13], dash: [seatX, Math.min(h.fb[1] + 0.035, swC[1] + 0.12) + 0.012, Math.min(h.fb[1] + 0.035, swC[1] + 0.12) - 0.08] } };
  }

  // box truck for the traffic
  function truckParts(v) {
    const b = new Geo(), L = v.len, W2 = v.wid / 2, white = S('#f2f2ec', 0.3), blue = S('#3a6fae', 0.5); b.box(0, 1.95, 0.95, v.wid, 2.3, 5, white); for (let i = -4; i <= 4; i++) b.box(0, 1.95, 0.95 + i * 0.55, v.wid + 0.015, 2.3, 0.03, S('#d4d6d6', 0.3)); b.box(0, 2.2, 0.95, v.wid + 0.02, 0.36, 5.01, blue); b.box(0, 0.7, 0.6, 1.0, 0.22, 5.8, X.under);
    b.blob(0, 1.62, -2.66, v.wid * 0.98, 1.95, 1.75, X.paint, { e: 0.22, i: 10, j: 16, shape: (x, y, z) => [x, y, z + (z < 0 && y > 0 ? y * 0.16 : 0)] }); b.box(0, 1.98, -3.46, v.wid * 0.84, 0.72, 0.05, X.glassK, 0.14); for (const s of [-1, 1]) { b.box(s * (W2 - 0.02), 1.98, -2.8, 0.05, 0.66, 0.95, X.glassK); b.box(s * 0.8, 1.02, -3.54, 0.4, 0.18, 0.04, X.head); b.box(s * 0.95, 0.72, 3.48, 0.3, 0.16, 0.05, X.tail); b.blob(s * (W2 + 0.16), 1.9, -3.3, 0.12, 0.42, 0.1, X.black); } b.box(0, 0.72, -3.53, v.wid * 0.96, 0.26, 0.08, X.steel); b.box(0, 1.02, -3.54, 1.0, 0.16, 0.03, X.mesh); b.box(0, 0.62, 3.46, 0.42, 0.16, 0.03, X.plate);
    return { geo: { body: b.build() }, info: { L, HW: W2, R: v.wheel, wx: [2.1, -2.3], lampP: [[-0.8, 1.02, -3.56], [0.8, 1.02, -3.56]], tailP: [[-0.95, 0.72, 3.5], [0.95, 0.72, 3.5]], seat: [0.4, 1.2, -2], roof: 2.6 } };
  }

  // ---------- wheels: axle along x, detailed face on +x ----------
  function wheelGeo(R, tw, style) {
    const g = new Geo(), rr = R * (style === 2 ? 0.7 : 0.74), w = tw / 2; g.lathe([0, 0, 0], 'x', [[-w, rr], [-w, R - 0.045], [-w + 0.025, R - 0.008], [-w + 0.05, R], [w - 0.05, R], [w - 0.025, R - 0.008], [w, R - 0.045], [w - 0.004, rr + 0.01], [w - 0.014, rr]], 28, X.tyre); for (const x of [-0.25, 0.25]) g.lathe([x * tw, 0, 0], 'x', [[-0.006, R + 0.001], [0.006, R + 0.001]], 28, X.under);
    g.lathe([0, 0, 0], 'x', [[w - 0.012, rr + 0.004], [w - 0.004, rr - 0.012], [w - 0.03, rr - 0.03], [w - (style === 2 ? 0.1 : 0.06), rr - 0.045], [-w, rr - 0.03]], 28, i => i < 2 ? (style === 2 ? X.chrome : X.rim) : X.steel); g.lathe([w - 0.12, 0, 0], 'x', [[0.0, 0.001], [0.0, rr * 0.8], [-0.02, rr * 0.8]], 24, X.steel); g.lathe([-w + 0.01, 0, 0], 'x', [[0, 0.001], [0, rr]], 16, X.under);
    const face = w - (style === 2 ? 0.075 : 0.028), spoke = (a, a2, wi, th) => { const d = (r, t, x) => [x, Math.cos(t) * r, Math.sin(t) * r], r0 = 0.045, r1 = rr - 0.02, p = []; for (const [r, x, k] of [[r0, face, 1.1], [P.lerp(r0, r1, 0.5), face - 0.004, 1], [r1, face - 0.012, 1.25]]) { const t = P.lerp(a, a2, (r - r0) / (r1 - r0)), h = wi * k / r / 2; p.push([d(r, t - h, x - th), d(r, t - h * 0.7, x), d(r, t + h * 0.7, x), d(r, t + h, x - th)]); } g.grid(p, () => X.rim, [face - 0.2, 0, 0]); };
    if (style === 0) for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832; spoke(a - 0.1, a - 0.2, 0.034, 0.035); spoke(a + 0.1, a + 0.2, 0.034, 0.035); } else if (style === 1) for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; spoke(a, a + 0.36, 0.016, 0.022); spoke(a, a - 0.36, 0.016, 0.022); } else for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; spoke(a, a, 0.055, 0.03); }
    g.lathe([face, 0, 0], 'x', [[0.014, 0.001], [0.012, 0.03], [0, 0.055], [-0.03, 0.06]], 14, i => i ? X.rim : X.chrome); for (let i = 0; i < 5; i++) { const a = (i + 0.5) / 5 * 6.2832; g.blob(face, Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0.014, 0.012, 0.012, X.steel, { i: 3, j: 5 }); }
    return g.build();
  }

  // ---------- materials ----------
  let FS = null; const GLOW_U = () => ({ uGlow: { value: 1 } });
  function shader() {
    const { COMMON, FSH } = W.glsl;
    FS = `${COMMON}${FSH}
      uniform vec3 uPaint,uTone,uInt,uRim,uLight,uDash;uniform vec2 uNeed,uMir;uniform float uHead,uTail,uBrake,uCity,uGlass;varying vec4 vM;varying vec3 vC,vW,vN,vP;
      // two dials with live needles and a small navigation screen, drawn from the position on the dashboard
      vec3 dials(){float on=.35+uHead*.75;vec2 q=vP.xy-uDash.xy;if(abs(q.x)>.16||q.y<-.07){vec2 s=(vP.xy-vec2(0.,uDash.z))/vec2(.125,.06);vec3 c=mix(vec3(.012,.03,.05),vec3(.03,.075,.07),step(.42,vn(s*vec2(3.2,1.8)+vec2(0.,uDash.x*9.+uNeed.y*0.))));vec2 g=abs(fract(s*vec2(3.,1.6)+vec2(.2,.35))-.5);c+=vec3(.05,.07,.09)*step(.44,max(g.x,g.y));float rd=abs(s.x*.8-.22*sin(s.y*3.));c=mix(c,vec3(.6,.17,.08),smoothstep(.13,.09,rd)*step(-.45,s.y));vec2 a=s-vec2(-.27,-.45);c=mix(c,vec3(.7),step(abs(a.x)*1.9+a.y,.2)*step(-.12,a.y));c=mix(c,vec3(.02,.03,.06),step(.66,s.y));c+=vec3(.5,.6,.7)*step(.76,s.y)*step(s.y,.88)*step(.5,h12(vec2(floor(s.x*14.),3.)))*step(s.x,.1);return c*on;}
        float sd=q.x<0.?-1.:1.;q.x-=sd*.085;float r=length(q)/.055,a=atan(q.x,q.y),n=-2.25+4.5*(sd<0.?uNeed.x:uNeed.y);vec3 c=vec3(.01,.013,.022);float in1=step(abs(a),2.3),k=(a+2.25)/4.5;c+=vec3(.42,.45,.5)*in1*step(.74,r)*step(r,.9)*step(abs(fract(k*8.+.5)-.5),.09);c+=vec3(.2,.22,.27)*in1*step(.82,r)*step(r,.9)*step(abs(fract(k*24.+.5)-.5),.16);c+=vec3(.9,.12,.06)*step(.84,k)*in1*step(.92,r)*step(r,.985)*step(0.,sd);c+=vec3(.1,.45,.6)*step(a,n)*in1*step(.92,r)*step(r,.985);vec2 e=vec2(sin(n),cos(n));float al=dot(q,e)/.055,ac=abs(q.x*e.y-q.y*e.x)/.055;c=mix(c,vec3(1.,.3,.12),step(ac,.045)*step(-.16,al)*step(al,.8));c=mix(c,vec3(.12),step(r,.13));return c*on;}
      vec3 env(vec3 r,float ro){float az=atan(r.x,-r.z);float tr=vn(vec2(az*5.+vW.z*.045,3.+vW.x*.05))*.55+vn(vec2(az*15.+vW.z*.12,9.))*.3;float hz=.03+tr*.2;vec3 gd=(uAmbG*1.1+uAmbS*.1)*.5;
        vec3 far=mix(uFogC*.55+uAmbG*.25,uSkyH,.25);vec3 c=mix(far,skyCol(r)*1.1,smoothstep(hz-.02-ro*.3,hz+.02+ro*.3,r.y));c=mix(gd,c,smoothstep(-.1-ro*.3,.02+ro*.1,r.y));
        c+=(uSkyH*.35+uAmbS*.5)*smoothstep(.62,.7,r.y)*smoothstep(.95,.86,r.y)*(1.-uNight*.6);                      // broad soft highlight along the roof and shoulders
        vec2 cq=vec2(az*9.+vW.z*.16,r.y*11.);float h=h12(floor(cq));cq=abs(fract(cq)-.5);vec3 nc=.5+.5*cos(6.283*(h*3.+vec3(0.,.33,.67)));c+=nc*step(.5,h)*smoothstep(.5,.12,cq.x)*smoothstep(.5,.2,cq.y)*smoothstep(-.02,.05,r.y)*smoothstep(.62,.2,r.y)*uCity*uNight*1.1;return c;}
      void main(){vec3 n=normalize(vN),V=normalize(vW-cameraPosition);float slot=floor(vM.x+.5),id=floor(vM.w+.5),gl=vM.y,me=vM.z;bool ins=dot(n,V)>0.;if(ins)n=-n;
        vec3 al=slot==1.?uPaint:slot==2.?uInt*toLin(vC):slot==3.?uRim:slot==4.?uTone:toLin(vC);if(ins&&(slot==1.||slot==4.)){al=vec3(.035,.035,.042);gl=0.;me=0.;}
        if(id==5.){vec2 g=fract(vP.xy*vec2(26.,34.)+vec2(floor(vP.y*34.)*.5,0.))-.5;al*=.5+2.6*step(.33,max(abs(g.x),abs(g.y)));}
        float sh=getShadowMask(),nl=max(dot(n,uSun),0.),nv=max(dot(n,-V),0.);vec3 amb=mix(uAmbG*1.1,uAmbS,n.y*.5+.5),R=reflect(V,n),loc=localLight(vW,n);
        vec3 c=al*(amb*.95+uSunC*nl*sh*.95+loc)*(1.-me*.55);float F=.045+.955*pow(1.-nv,5.);vec3 e=env(R,1.-gl);
        vec3 sp=uSunC*sh*(pow(max(dot(R,uSun),0.),gl>.6?420.:24.)*gl*(gl>.6?5.:.5)+pow(max(dot(R,uSun),0.),26.)*gl*.07);
        for(int i=0;i<6;i++){vec3 q=uLampP[i]-vW;float d=length(q);sp+=uLampC[i]*pow(max(dot(R,q/d),0.),gl>.6?160.:20.)*gl*(gl>.6?2.6:.3)*smoothstep(40.,10.,d);}
        c+=e*F*gl*1.1+(e*.62+sp*.5)*me*al+sp*mix(.4,1.,F)*(1.-me*.4);
        if(uGlass>.5){float a=clamp(.24+F*1.2+dot(sp,vec3(.3)),0.,.96);vec3 g=vec3(.012,.018,.022)*(uAmbS+.05)+e*(F*1.3+.05)+sp;gl_FragColor=vec4(fogIt(g/max(a,.01)*1.,vW),a);return;}
        if(id==1.)c+=uLight*(.25+uHead*5.5)*(.55+.45*nv);if(id==2.)c+=vec3(1.,.035,.03)*(.12+uTail*1.5+uBrake*4.);if(id==3.)c=dials()+c*.25;
        if(id>5.5){float k=id==6.?(vP.y-uMir.x)/.044:(vP.y-uMir.y)/.024,x=id==6.?vP.x*9.:vP.x*7.,sc=vW.z*.03+vW.x*.03;vec3 m=skyCol(normalize(vec3(-uSun.x*.2,max(k,0.)*.35,1.)));float tr=.12+vn(vec2(x*2.+sc,2.))*.5;m=mix(m,(uAmbG*.6+uSunC*.12)*vec3(.35,.5,.3)+uFogC*.25,step(k,tr));vec3 rd=(uAmbS*.5+uSunC*.12)*.32;rd=mix(rd,rd*3.2,step(abs(abs(x*.8)-(.12-k)*.45),.035));m=mix(m,rd,step(k,-.05));c=m*.85+sp*.2;}if(id==4.)c+=vec3(1.,.42,.04)*(.1+uHead*.5);
        gl_FragColor=vec4(fogIt(c,vW),1.);}`;
  }
  const VS = () => `${W.glsl.VSH}
      attribute vec4 aM;attribute vec3 aC;varying vec4 vM;varying vec3 vC,vW,vN,vP;void main(){vM=aM;vC=aC;vP=position;${W.glsl.WPOS}}`;
  C.material = function (o, glass) {
    if (!FS) shader(); const l = h => ({ value: new THREE.Vector3(...W.lin(P.hex(h))) });
    const u = o.uniforms || { uPaint: l(o.paint || '#c8102e'), uTone: l(o.tone || '#f4f1ea'), uInt: l(o.interior || '#2a2a30'), uRim: { value: l(o.rim || '#c9ccd1').value.multiplyScalar(0.62) }, uLight: l(o.light || '#ffd98a'), uHead: { value: 0 }, uTail: { value: 0 }, uBrake: { value: 0 }, uDash: { value: new THREE.Vector3() }, uNeed: { value: new THREE.Vector2(0, 0.12) }, uMir: { value: new THREE.Vector2(1, 1) } };
    const m = W.mat(VS(), FS, { lights: true, side: THREE.DoubleSide, trans: glass, dw: !glass, u: Object.assign({ uGlass: { value: glass ? 1 : 0 } }, u) }); m.userData.u = u; return m;
  };
  let shadowM = null; const shadowMat = () => shadowM || (shadowM = W.mat(`varying vec2 vQ;varying vec3 vW;void main(){vQ=uv*2.-1.;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;gl_Position.z-=.0006*gl_Position.w;}`, `varying vec2 vQ;varying vec3 vW;uniform float uFog;void main(){vec2 d=max(abs(vQ)-vec2(.45,.72),0.)/vec2(.55,.28);float a=1.-smoothstep(0.,1.,length(d));gl_FragColor=vec4(0.,0.,0.,a*.74*exp(-distance(vW,cameraPosition)*uFog));}`, { trans: true, dw: false }));

  // ---------- assembly ----------
  const cache = {}; const once = (k, f) => cache[k] || (cache[k] = f());
  C.parts = (v, lod) => once(`${v.id}|${lod ? 1 : 0}`, () => v.id === 'truck' ? truckParts(v) : makeParts(v, lod));
  // opts: {paint, wheel, rim, light, interior, lod}
  C.buildCar = function (v, opts) {
    opts = opts || {}; const lod = !!opts.lod, { geo, info } = C.parts(v, lod), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const m = C.material(opts); if (info.dash) { m.userData.u.uDash.value.set(...info.dash); m.userData.u.uMir.value.set(...info.mir); } const gm = lod ? null : C.material({ uniforms: m.userData.u }, true), mesh = (g, mt, par, cast) => { const o = new THREE.Mesh(g, mt); o.castShadow = cast !== false; o.receiveShadow = true; (par || body).add(o); return o; };
    mesh(geo.body, m); let door = null, steer = null;
    if (!lod) {
      const gl = mesh(geo.glass, gm, body, false); gl.renderOrder = 6; door = new THREE.Group(); door.position.set(info.pivot[0], 0, info.pivot[2]); body.add(door); mesh(geo.door, m, door); const dg = mesh(geo.dglass, gm, door, false); dg.renderOrder = 6;
      const col = new THREE.Group(); col.position.set(info.sw[0], info.sw[1], info.sw[2]); col.rotation.x = -info.swTilt; body.add(col); steer = new THREE.Group(); col.add(steer); mesh(geo.steer, m, steer);
    }
    const wg = once(`w|${info.R}|${v.wid}|${opts.wheel || 0}`, () => wheelGeo(info.R, v.id === 'truck' ? 0.3 : SH[v.id].tw, opts.wheel || 0)), wheels = [], tw = v.id === 'truck' ? 0.3 : SH[v.id].tw;
    for (let i = 0; i < 2; i++) for (const s of [-1, 1]) { const o = new THREE.Group(), sp = new THREE.Group(); o.position.set(s * (info.HW - tw / 2 - 0.012), info.R, info.wx[i]); const w = mesh(wg, m, sp); if (s < 0) w.rotation.y = Math.PI; o.add(sp); root.add(o); wheels.push({ o, sp, front: i === 1 }); }
    const sh = new THREE.Mesh(once(`s|${v.id}`, () => { const g = new THREE.PlaneGeometry(v.wid * 1.32, v.len * 1.14); g.rotateX(-Math.PI / 2); return g; }), shadowMat()); sh.position.y = 0.035; sh.renderOrder = 2; sh.layers.set(2); root.add(sh);
    // lamp halos and pools of light
    const gl = [], lc = W.lin(P.hex(opts.light || '#ffe2ae')); for (const p of info.lampP) gl.push(p[0], p[1], p[2] - 0.1, 1.7, 0, 0, 0, 0); for (const p of info.tailP) gl.push(p[0], p[1], p[2] + 0.12, 1.2, 0, 0, 0, 0); gl.push(0, 0.06, v.len / 2 + 1.5, 4.4, 0, 0, 0, 1); if (lod) gl.push(0, 0.06, -v.len / 2 - 6, 12, 0, 0, 0, 1);
    const glow = W.make.glows(gl, new THREE.Sphere(new THREE.Vector3(), 14)); glow.material = W.mat(W.mats.glow.vertexShader, W.mats.glow.fragmentShader, { trans: true, dw: false, blend: THREE.AdditiveBlending, side: THREE.DoubleSide, u: GLOW_U() }); glow.layers.set(0); root.add(glow);
    Object.assign(root.userData, { v, body, wheels, door, steer, mat: m, u: m.userData.u, info, glow, lc, lod, spin: 0, roll: 0, pitch: 0, susp: 0 }); return root;
  };
  C.dispose = function (o) { const s = new Set(); o.traverse(m => { if (m.material && m.material !== shadowM) s.add(m.material); if (m.geometry && m.geometry.isInstancedBufferGeometry) { m.geometry.dispose(); } if (m.userData.ownGeo) m.geometry.dispose(); }); s.forEach(m => m.dispose()); if (o.parent) o.parent.remove(o); };

  // per-frame pose: speed m/s, steer -1..1, braking, lights 0..1
  C.animateCar = function (car, dt, speed, steer, brake, lights) {
    const u = car.userData; u.spin = (u.spin + speed * dt / u.info.R) % 6.28318; const st = (u.st || 0) + (steer - (u.st || 0)) * Math.min(1, dt * 9); u.st = st;
    for (const w of u.wheels) { w.sp.rotation.x = -u.spin; if (w.front) w.o.rotation.y = -st * 0.4; } if (u.steer) u.steer.rotation.z = -st * 0.95;
    // suspension: roll out of the bend, squat and dive, a hint of road texture
    const f = Math.min(1, speed / 28), acc = dt > 0 ? P.clamp((speed - (u.ps === undefined ? speed : u.ps)) / dt, -12, 12) : 0; u.ps = speed; u.roll += (st * f * 0.032 - u.roll) * Math.min(1, dt * 5); u.pitch += (P.clamp(acc * 0.0022, -0.022, 0.014) - u.pitch) * Math.min(1, dt * 5); u.t = (u.t || 0) + dt; u.body.rotation.set(u.pitch, 0, u.roll); u.body.position.y = u.lod ? 0 : f * (Math.sin(u.t * 13.7) * 0.0016 + Math.sin(u.t * 8.3) * 0.0022);
    u.u.uNeed.value.set(Math.min(1, speed * 3.6 / 200), speed < 0.3 ? 0.12 : 0.2 + 0.62 * ((speed * 3.6 / 34) % 1) * (1 - speed / 90) + speed / 200); u.u.uHead.value = lights; u.u.uTail.value = lights; const b = u.u.uBrake; b.value += ((brake ? 1 : 0) - b.value) * Math.min(1, dt * 14);
    const a = u.glow.geometry.attributes.iC, c = a.array, h = lights * 0.95, t = lights * 0.5 + b.value * 0.7; for (let i = 0; i < 2; i++) { c[i * 4] = u.lc[0] * h; c[i * 4 + 1] = u.lc[1] * h; c[i * 4 + 2] = u.lc[2] * h; c[8 + i * 4] = t; c[9 + i * 4] = t * 0.05; c[10 + i * 4] = t * 0.05; } c[16] = t * 0.6; c[17] = c[18] = t * 0.03; if (u.lod) { c[20] = u.lc[0] * h * 0.5; c[21] = u.lc[1] * h * 0.5; c[22] = u.lc[2] * h * 0.5; } a.needsUpdate = true;
  };
  C.setDoor = (car, k) => { if (car.userData.door) car.userData.door.rotation.y = k * 0.92; };
})();
