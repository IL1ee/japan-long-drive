// The driver. The rig is always a child of the car, and every pose is written in car coordinates, so the
// driver can never drift away from the seat. A pose is a small set of targets (hips, torso, hands, feet, head);
// arms and legs are solved with two-bone IK. Feet stay planted while the body moves over them.
// The whole arrival (seated -> door -> out -> close door -> walk -> gaze) is one pure function of time,
// so there is nothing to blend, teleport or fight over.
(function () {
  const P = JLD.px, C = JLD.cars, H = JLD.person = {};
  const V3 = THREE.Vector3, Q4 = THREE.Quaternion, S = C.spec;
  const D = { thigh: 0.42, shin: 0.42, ankle: 0.075, spine: 0.44, neck: 0.5, sh: 0.168, hip: 0.085, up: 0.275, fore: 0.25 };
  H.D = D; const STAND = D.ankle + D.thigh + D.shin - 0.012;

  // ---------- body parts, each in its own frame (limbs hang along -y, the face looks to -z) ----------
  let parts = null;
  function build() {
    const M = { jk: S('#2f4a7c', 0.04), jk2: S('#24395f', 0.04), rib: S('#1c2b48', 0), tee: S('#f3efe6', 0), pants: S('#4b4640', 0), pants2: S('#3a3631', 0), skin: S('#f3c7a4', 0.03), blush: S('#ea9f86', 0), hair: S('#2a1a18', 0.16), hair2: S('#43291f', 0.2), eye: S('#1a1214', 0.6), white: S('#ffffff', 0.1), scarf: S('#d3322c', 0), scarf2: S('#a8211f', 0), shoe: S('#f2efe8', 0.08), sole: S('#d8d2c4', 0), zip: S('#c8ccd2', 0.6, 0.6) }, G = C.Geo, o = {};
    const loft = (g, rows, mat, c, n) => { n = n || 14; g.grid(rows.map(([y, w, d, z]) => { const r = []; for (let j = 0; j <= n; j++) { const a = j / n * 6.2832, e = 0.85, sg = v => Math.sign(v) * Math.pow(Math.abs(v), e); r.push([sg(Math.sin(a)) * w, y, sg(Math.cos(a)) * d + (z || 0)]); } return r; }), typeof mat === 'function' ? mat : () => mat, c); return g; };
    { const g = o.pelvis = new G(); loft(g, [[-0.1, 0.05, 0.05], [-0.09, 0.13, 0.1], [0, 0.152, 0.112], [0.09, 0.142, 0.1], [0.1, 0.05, 0.05]], M.pants, [0, 0, 0]); g.box(0, 0.07, -0.1, 0.05, 0.035, 0.012, M.zip); }
    { const g = o.torso = new G(); loft(g, [[-0.03, 0.05, 0.04], [-0.03, 0.158, 0.118], [0.03, 0.166, 0.124], [0.04, 0.172, 0.13], [0.14, 0.162, 0.122], [0.28, 0.172, 0.122], [0.38, 0.182, 0.115], [0.44, 0.165, 0.1], [0.485, 0.1, 0.078], [0.5, 0.05, 0.05]], i => i < 3 ? M.rib : i > 6 ? M.jk2 : M.jk, [0, 0.22, 0]);
      g.box(0, 0.2, -0.127, 0.012, 0.42, 0.012, M.zip); for (const s of [-1, 1]) { g.box(s * 0.095, 0.1, -0.12, 0.075, 0.014, 0.012, M.rib, 0.12); g.blob(s * 0.165, 0.41, 0, 0.12, 0.12, 0.14, M.jk2, { e: 0.8 }); } g.blob(0, 0.44, 0.09, 0.26, 0.17, 0.12, M.jk2, { e: 0.8 }); g.blob(0, 0.5, -0.045, 0.1, 0.08, 0.06, M.tee, { e: 0.8 });
      g.lathe([0, 0.505, 0], 'y', [[-0.035, 0.07], [-0.03, 0.105], [0.01, 0.112], [0.045, 0.098], [0.05, 0.065]], 14, (i, j) => (i + j) % 3 ? M.scarf : M.scarf2); g.blob(0.05, 0.47, -0.1, 0.07, 0.09, 0.05, M.scarf, { e: 0.7 }); }
    { const g = o.tail = new G(); for (let i = 0; i < 5; i++) g.blob(0, -0.05 - i * 0.075, 0.01 * i, 0.085 - i * 0.004, 0.09, 0.022, i % 2 ? M.scarf2 : M.scarf, { e: 0.4, i: 5, j: 8 }); }
    { const g = o.head = new G(), y = 0.165; g.lathe([0, 0.05, 0.005], 'y', [[-0.07, 0.045], [0.05, 0.045]], 10, M.skin); g.blob(0, y, 0, 0.19, 0.235, 0.205, M.skin, { e: 0.86, i: 12, j: 16, shape: (a, b, c) => { const k = b < 0 ? 1 - Math.pow(-b / 0.118, 2) * 0.3 : 1; return [a * k, b, c * (b < 0 ? 0.94 : 1) - (b < 0 ? 0.004 : 0)]; } }); g.blob(0, y - 0.022, -0.103, 0.022, 0.028, 0.024, M.skin, { e: 1, i: 5, j: 7 });
      for (const s of [-1, 1]) { g.blob(s * 0.04, y + 0.004, -0.094, 0.034, 0.04, 0.016, M.white, { e: 1, i: 6, j: 8 }); g.blob(s * 0.039, y + 0.003, -0.1, 0.022, 0.035, 0.012, M.eye, { e: 1, i: 6, j: 8 }); g.blob(s * 0.035, y + 0.013, -0.106, 0.007, 0.009, 0.004, M.white, { i: 3, j: 5 }); g.box(s * 0.041, y + 0.043, -0.1, 0.038, 0.008, 0.01, M.hair); g.box(s * 0.041, y + 0.026, -0.1, 0.038, 0.006, 0.012, M.eye); g.blob(s * 0.058, y - 0.03, -0.083, 0.026, 0.014, 0.012, M.blush, { e: 1, i: 4, j: 6 }); g.blob(s * 0.096, y - 0.004, 0.005, 0.02, 0.045, 0.03, M.skin, { e: 1, i: 5, j: 7 }); } g.box(0, y - 0.058, -0.092, 0.03, 0.006, 0.01, S('#b4574c', 0));
      g.blob(0, y + 0.032, 0.018, 0.222, 0.222, 0.225, M.hair, { e: 0.92, i: 12, j: 18, shape: (a, b, c) => [a, b, c < -0.06 && b < 0.045 ? -0.06 : c] }); // hair cap, open at the face
      for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.1; g.blob(Math.sin(a) * 0.098, y + 0.066 - Math.abs(i - 3) * 0.0035, -Math.cos(a) * 0.1 + 0.002, 0.036, 0.078, 0.03, i % 3 ? M.hair : M.hair2, { e: 0.8, i: 5, j: 7, roll: a * 0.22 + 0.12 }); } for (const s of [-1, 1]) g.blob(s * 0.1, y - 0.015, -0.022, 0.03, 0.15, 0.06, M.hair, { e: 0.8, i: 6, j: 8 });
      for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.7; g.blob(Math.sin(a) * 0.098, y - 0.062, Math.cos(a) * 0.1 + 0.016, 0.05, 0.13, 0.05, i % 2 ? M.hair : M.hair2, { e: 0.8, i: 6, j: 7, tilt: -0.1 }); } g.blob(0.012, y + 0.15, 0.03, 0.03, 0.07, 0.03, M.hair, { e: 0.9, i: 5, j: 6, roll: 0.5 }); }
    o.upper = loft(new G(), [[0.03, 0.02, 0.02], [0.02, 0.055, 0.058], [-0.06, 0.06, 0.062], [-0.2, 0.051, 0.054], [-0.285, 0.046, 0.05], [-0.3, 0.02, 0.02]], M.jk, [0, -0.13, 0], 10);
    o.fore = loft(new G(), [[0.03, 0.02, 0.02], [0.02, 0.048, 0.052], [-0.08, 0.05, 0.052], [-0.2, 0.041, 0.043], [-0.205, 0.036, 0.038], [-0.24, 0.036, 0.038], [-0.245, 0.01, 0.01]], i => i > 3 ? M.rib : M.jk, [0, -0.12, 0], 10);
    { const g = o.hand = new G(); g.blob(0, -0.045, 0, 0.044, 0.08, 0.072, M.skin, { e: 0.7, i: 6, j: 10 }); for (let i = 0; i < 4; i++) { const z = -0.026 + i * 0.0175; g.tube([[0, -0.075, z], [-0.004, -0.1, z], [-0.018, -0.114, z], [-0.034, -0.112, z]], 0.0092, M.skin, 6); } g.tube([[-0.006, -0.03, -0.034], [-0.018, -0.058, -0.048], [-0.032, -0.074, -0.044]], 0.0108, M.skin, 6); }
    o.thigh = loft(new G(), [[0.05, 0.02, 0.02], [0.04, 0.076, 0.08], [-0.06, 0.082, 0.086], [-0.25, 0.066, 0.07], [-0.43, 0.056, 0.06], [-0.45, 0.02, 0.02]], M.pants, [0, -0.2, 0], 12);
    o.shin = loft(new G(), [[0.04, 0.02, 0.02], [0.02, 0.056, 0.06], [-0.1, 0.06, 0.066, 0.008], [-0.3, 0.05, 0.054], [-0.355, 0.05, 0.054], [-0.36, 0.056, 0.06], [-0.4, 0.056, 0.06], [-0.41, 0.02, 0.02]], i => i > 4 ? M.pants2 : M.pants, [0, -0.2, 0], 12);
    { const g = o.foot = new G(); g.blob(0, -0.058, -0.052, 0.098, 0.034, 0.275, M.sole, { e: 0.5, i: 6, j: 14 }); g.blob(0, -0.022, -0.055, 0.09, 0.068, 0.25, M.shoe, { e: 0.6, i: 8, j: 14, shape: (a, b, c) => [a, b * (c < 0 ? 1 - Math.min(1, -c / 0.125) * 0.45 : 1) - (c < 0 ? -c * 0.08 : 0), c] }); g.blob(0, 0.02, 0.025, 0.078, 0.06, 0.085, M.shoe, { e: 0.7 }); for (let i = 0; i < 3; i++) g.box(0, 0.01 - i * 0.008, -0.035 - i * 0.026, 0.05, 0.007, 0.01, M.scarf); g.box(0, -0.02, 0.07, 0.04, 0.045, 0.008, M.scarf); }
    parts = {}; for (const k in o) parts[k] = o[k].build();
  }

  H.create = function () {
    if (!parts) build(); const g = new THREE.Group(), m = C.material({}); g.userData.mat = m; const b = {};
    const add = (n, k) => { const o = new THREE.Mesh(parts[k], m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; g.add(o); b[n] = o; };
    add('pelvis', 'pelvis'); add('torso', 'torso'); add('head', 'head'); add('tail', 'tail'); for (const s of ['L', 'R']) { add('up' + s, 'upper'); add('fo' + s, 'fore'); add('ha' + s, 'hand'); add('th' + s, 'thigh'); add('sn' + s, 'shin'); add('ft' + s, 'foot'); } b.haL.scale.x = 1; b.haR.scale.x = -1;
    b.tail2 = null; g.userData.b = b; g.userData.wind = 0; return g;
  };

  // ---------- solving ----------
  const t1 = new V3(), t2 = new V3(), t3 = new V3(), X = new V3(), Y = new V3(), Z = new V3(), M4 = new THREE.Matrix4(), qT = new Q4(), qP = new Q4(), E = new THREE.Euler();
  function limb(o, a, b, pole) { Y.subVectors(a, b).normalize(); X.crossVectors(Y, pole); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Z.crossVectors(X, Y); M4.makeBasis(X, Y, Z); o.quaternion.setFromRotationMatrix(M4); o.position.copy(a); }
  // two-bone IK: returns the middle joint; the target is clamped to the reach of the limb
  function ik(a, target, l1, l2, pole, mid) { t1.subVectors(target, a); let d = t1.length(); const max = (l1 + l2) * 0.9995; H.miss = Math.max(H.miss || 0, d - max); if (d > max) { target.copy(a).addScaledVector(t1, max / d); d = max; } d = Math.max(d, 0.06); t1.normalize(); const k = P.clamp((l1 * l1 + d * d - l2 * l2) / (2 * d), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)); t2.copy(pole).addScaledVector(t1, -pole.dot(t1)); if (t2.lengthSq() < 1e-6) t2.set(0, 0, 1); t2.normalize(); return mid.copy(a).addScaledVector(t1, k).addScaledVector(t2, h); }
  const A = new V3(), Bv = new V3(), Tg = new V3(), pole = new V3(), yq = new Q4(), UP = new V3(0, 1, 0);
  // p: {hip,yaw,lean,roll, hy,hp (head), hL,hR (wrists), fL,fR (ankles), ayL,ayR (foot yaw), apL,apR (foot pitch), kn (0 seated..1 standing), el (elbow spread), tw (torso twist)}
  H.pose = function (rig, p, t) {
    const b = rig.userData.b; H.miss = 0; yq.setFromAxisAngle(UP, p.yaw);
    E.set(p.lean, p.yaw + (p.tw || 0), p.roll || 0, 'YXZ'); qT.setFromEuler(E); E.set(p.lean * 0.55, p.yaw, (p.roll || 0) * 0.5, 'YXZ'); qP.setFromEuler(E);
    const hip = A.set(...p.hip); b.pelvis.position.copy(hip); b.pelvis.quaternion.copy(qP); b.torso.position.copy(hip); b.torso.quaternion.copy(qT); const br = 1 + Math.sin(t * 1.7) * 0.006; b.torso.scale.set(br, 1, 1 + (br - 1) * 2);
    b.head.position.set(0, D.neck, 0).applyQuaternion(qT).add(hip); E.set(p.hp || 0, p.yaw + (p.hy || 0), (p.roll || 0) * 0.4 + (p.hr || 0), 'YXZ'); b.head.quaternion.setFromEuler(E);
    b.tail.position.set(0.055, 0.45, -0.115).applyQuaternion(qT).add(hip); const w = rig.userData.wind; E.set(p.lean * 0.4 - 0.06 + w * (0.5 + 0.35 * Math.sin(t * 3.1)), p.yaw, w * (0.25 + 0.3 * Math.sin(t * 2.3 + 1)), 'YXZ'); b.tail.quaternion.setFromEuler(E);
    for (const s of ['L', 'R']) {
      const e = s === 'L' ? -1 : 1; Bv.set(e * D.hip, -0.01, 0).applyQuaternion(qP).add(hip); Tg.set(...p['f' + s]); pole.set(e * 0.12 * (1 - p.kn), 1 - p.kn, -0.35 - p.kn).applyQuaternion(yq); ik(Bv, Tg, D.thigh, D.shin, pole, t3); limb(b['th' + s], Bv, t3, pole); limb(b['sn' + s], t3, Tg, pole); b['ft' + s].position.copy(Tg); E.set(p['ap' + s] || 0, p['ay' + s], 0, 'YXZ'); b['ft' + s].quaternion.setFromEuler(E);
      Bv.set(e * D.sh, D.spine - 0.03, 0).applyQuaternion(qT).add(hip); Tg.set(...p['h' + s]); pole.set(e * (0.35 + (p.el || 0)), -1, 0.55).applyQuaternion(yq); ik(Bv, Tg, D.up, D.fore, pole, t3); limb(b['up' + s], Bv, t3, pole); limb(b['fo' + s], t3, Tg, pole); b['ha' + s].position.copy(Tg); b['ha' + s].quaternion.copy(b['fo' + s].quaternion);
    }
  };
  const mixP = (a, b, t) => { const o = {}; for (const k in b) o[k] = a[k] === undefined ? b[k] : Array.isArray(b[k]) ? P.mix(a[k], b[k], t) : P.lerp(a[k], b[k], t); return o; };

  // ---------- driving ----------
  // wrist positions on the steering wheel; hands follow the rim and are re-gripped inside +-50 degrees
  H.grip = function (i, st, side) { const a = side * 1.18 + P.clamp(st * 0.95, -0.85, 0.85), r = i.swR, y = Math.cos(a) * r, z = 0.012, c = Math.cos(-i.swTilt), s = Math.sin(-i.swTilt); return [i.sw[0] + Math.sin(a) * r + side * 0.004, i.sw[1] + y * c - z * s - 0.035, i.sw[2] + y * s + z * c + 0.088]; };
  H.seated = function (i, st, look) { const [x, y, z] = i.seat, dy = y - i.floor - 0.12, f = Math.sqrt(Math.max(0.2, 0.62 - dy * dy)); return { hip: [x, y, z], yaw: 0, lean: i.rec * 0.86, roll: -st * 0.03, tw: 0, hy: (look || 0) - st * 0.22, hp: -0.03, hr: 0, hL: H.grip(i, st, -1), hR: H.grip(i, st, 1), fL: [x - 0.15, i.floor + 0.1, z - f + 0.03], fR: [x + 0.09, i.floor + 0.11, z - f], ayL: 0, ayR: 0, apL: 0.55, apR: 0.5, kn: 0, el: 0.35 }; };
  H.drive = (rig, car, t) => { const u = car.userData; rig.userData.wind = 0; H.pose(rig, H.seated(u.info, u.st || 0, Math.sin(t * 0.21) * 0.12 + Math.sin(t * 0.13 + 2) * 0.1), t); };

  // ---------- standing helpers: position on the ground + facing ----------
  const side = (x, z, yaw, l, f) => [x + Math.cos(yaw) * l - Math.sin(yaw) * (f || 0), z - Math.sin(yaw) * l - Math.cos(yaw) * (f || 0)];
  function stand(x, z, yaw, t, o) { o = o || {}; const y = STAND - 0.006 + Math.sin(t * 1.7) * 0.0025, sw = Math.sin(t * 0.6) * 0.012, p = { hip: [x + Math.cos(yaw) * sw, y, z - Math.sin(yaw) * sw], yaw, lean: -0.02, roll: sw, tw: 0, hy: 0, hp: 0, hr: 0, kn: 1, el: 0.1, ayL: yaw, ayR: yaw, apL: 0, apR: 0 }; for (const s of ['L', 'R']) { const e = s === 'L' ? -1 : 1, f = side(x, z, yaw, e * 0.1, 0), h = side(p.hip[0], p.hip[2], yaw, e * 0.225, 0.045); p['f' + s] = [f[0], D.ankle, f[1]]; p['h' + s] = [h[0], y - 0.1, h[1]]; } return Object.assign(p, o); }

  // ---------- arrival: one function of time ----------
  // walk: list of [x,z] points in car space; look: yaw at the end; gesture: what to do there
  H.arrival = function (car, walk, look, gesture) {
    const i = car.userData.info, [sx, sy, sz] = i.seat, X0 = i.sideX, ank = D.ankle, tip = k => { const a = k * 0.92, len = i.doorLen - 0.02; return [i.pivot[0] + Math.sin(a) * len, Math.max(0.72, Math.min(1.02, i.belt - 0.02)), i.pivot[2] + Math.cos(a) * len]; }, out = -Math.PI / 2, high = Math.max(0, sy - 0.5);
    const door = t => t < 1 ? 0 : t < 2.1 ? P.ss(1, 2.1, t) : t < 5.5 ? 1 : 1 - P.smooth(P.clamp((t - 5.5) / 2.15, 0, 1));
    // where the driver stands right after getting out, and beside the closed door
    const A0 = [X0 + 0.36, sz + 0.02], A1 = [X0 + 0.52, i.pivot[2] + i.doorLen + 0.3];
    const K = [];
    K.push([0, H.seated(i, 0, 0)]);
    K.push([0.85, Object.assign(H.seated(i, 0, -0.45), { hR: [X0 - 0.2, Math.min(i.belt - 0.12, sy + 0.4), sz - 0.34] })]);
    K.push([1.95, Object.assign(H.seated(i, 0, -0.7), { yaw: -0.16, hR: [X0 + 0.14, Math.min(i.belt - 0.12, sy + 0.42), sz - 0.3], hip: [sx + 0.03, sy + 0.01, sz], lean: i.rec * 0.5 })]);
    const outR = [A0[0] - 0.02, ank, sz + 0.12], outL = [A0[0], ank, sz - 0.1];
    K.push([2.9, { hip: [sx + 0.1, sy + 0.015, sz - 0.02], yaw: -0.85, lean: 0.02, roll: 0, tw: 0, hy: -0.3, hp: -0.12, hr: 0, hL: [i.sw[0] + 0.02, i.sw[1] + 0.1, i.sw[2] + 0.12], hR: [X0 - 0.06, sy + 0.02 + high * 0.2, sz + 0.24], fR: outR, fL: [sx + 0.0, i.floor + 0.12, sz - 0.52], ayR: -1.35, ayL: -0.5, apR: 0, apL: 0.2, kn: 0.15, el: 0.3 }]);
    K.push([3.75, { hip: [Math.max(sx + 0.2, X0 - 0.34), sy + 0.02, sz], yaw: out + 0.05, lean: -0.32, roll: 0, tw: 0, hy: 0, hp: -0.12, hr: 0, hL: [X0 - 0.04, sy + 0.12 + high * 0.2, sz - 0.32], hR: [X0 - 0.06, sy + 0.04 + high * 0.2, sz + 0.27], fR: outR, fL: outL, ayR: out, ayL: out, apR: 0, apL: 0, kn: 0.35, el: 0.3 }]);
    K.push([4.45, { hip: [X0 - 0.02, Math.max(sy + 0.2, 0.62), sz + 0.01], yaw: out, lean: -0.78, roll: 0, tw: 0, hy: 0, hp: -0.28, hr: 0, hL: [X0 + 0.24, sy + 0.32, sz - 0.2], hR: [X0 + 0.06, sy + 0.2, sz + 0.26], fR: outR, fL: outL, ayR: out, ayL: out, apR: 0, apL: 0, kn: 0.8, el: 0.2 }]);
    K.push([5.3, stand(A0[0], A0[1], out, 5.3, { fR: outR, fL: outL, hy: 0.25, hp: -0.1 })]);
    const key = t => { let k = 0; while (k < K.length - 2 && t > K[k + 1][0]) k++; const a = K[k], b = K[k + 1], u = P.clamp((t - a[0]) / (b[0] - a[0]), 0, 1); const p = mixP(a[1], b[1], P.smooth(u)); // swinging feet clear the sill
      if (k === 2) { p.fR[1] += Math.sin(u * Math.PI) * (0.1 + Math.max(0, i.floor + 0.08 - 0.2)); } if (k === 3) { p.fL[1] += Math.sin(u * Math.PI) * (0.12 + Math.max(0, i.floor - 0.2)); } return p; };
    // stepping back around the open door: planted feet, one step at a time
    const w0 = A1, pts = [w0].concat(walk), h0 = Math.atan2(-(pts[1][0] - pts[0][0]), -(pts[1][1] - pts[0][1])), CL = 5.3, WK = 8.35, yawB = -0.5;
    const F0 = side(w0[0], w0[1], h0, -0.1, 0), F1 = side(w0[0], w0[1], h0, 0.1, 0), mid = [P.lerp(A0[0], A1[0], 0.55), P.lerp(A0[1], A1[1], 0.5)], m0 = side(mid[0], mid[1], -1.1, -0.1), m1 = side(mid[0], mid[1], -1.1, 0.1), b0 = side(A1[0], A1[1], yawB, -0.1), b1 = side(A1[0], A1[1], yawB, 0.1);
    const steps = [['R', 5.45, 5.85, m1, -1.2], ['L', 5.85, 6.25, m0, -1.0], ['R', 6.25, 6.65, b1, yawB], ['L', 6.65, 7.05, b0, yawB], ['R', 7.55, 7.93, F1, h0], ['L', 7.93, 8.3, F0, h0]];
    const feet = (t, p) => { const cur = { L: [outL[0], outL[2], out], R: [outR[0], outR[2], out] }; p.fL = [outL[0], ank, outL[2]]; p.fR = [outR[0], ank, outR[2]]; p.ayL = p.ayR = out; for (const [s, a, b, q, y] of steps) { if (t < a) continue; const u = P.smooth(P.clamp((t - a) / (b - a), 0, 1)), c = cur[s]; p['f' + s] = [P.lerp(c[0], q[0], u), ank + Math.sin(P.clamp((t - a) / (b - a), 0, 1) * Math.PI) * 0.07, P.lerp(c[1], q[1], u)]; p['ay' + s] = P.lerp(c[2], y, u); if (t >= b) cur[s] = [q[0], q[1], y]; } };
    // path for the walk to the view, rounded at the corners
    const line = []; for (let k = 0; k < pts.length - 1; k++) for (let n = 0; n < 24; n++) line.push([P.lerp(pts[k][0], pts[k + 1][0], n / 24), P.lerp(pts[k][1], pts[k + 1][1], n / 24)]); line.push(pts[pts.length - 1]); for (let r = 0; r < 26; r++) for (let k = 1; k < line.length - 1; k++) { line[k] = [(line[k - 1][0] + line[k][0] * 2 + line[k + 1][0]) / 4, (line[k - 1][1] + line[k][1] * 2 + line[k + 1][1]) / 4]; }
    const len = [0]; for (let k = 1; k < line.length; k++) len.push(len[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1])); const DD = len[len.length - 1];
    const at = s => { s = P.clamp(s, 0, DD); let k = 1; while (k < len.length - 1 && len[k] < s) k++; const u = (s - len[k - 1]) / ((len[k] - len[k - 1]) || 1), a = line[k - 1], b = line[k], c = line[Math.min(line.length - 1, k + 1)], d = line[Math.max(0, k - 2)]; let y = Math.atan2(-(c[0] - d[0]), -(c[1] - d[1])); const turn = P.ss(DD - 0.9, DD, s); return [P.lerp(a[0], b[0], u), P.lerp(a[1], b[1], u), y + (((look - y + 9.4248) % 6.2832) - 3.1416) * turn]; };
    const v = 1.18, ramp = 0.8, T = DD / v + ramp, END = WK + T, dist = t => { t = P.clamp(t, 0, T); const a = v / ramp; if (t < ramp) return a * t * t / 2; if (t > T - ramp) { const q = T - t; return DD - a * q * q / 2; } return v * (t - ramp / 2); }, L = 0.62;
    const lift = (s, f) => { const u = (s + 0.6 * L - f * L) / (2 * L), j = Math.floor(u), k = u - j, p0 = (2 * j + f) * L, p1 = p0 + 2 * L; return k < 0.6 ? [p0, 0, 0] : [P.lerp(p0, p1, P.smooth((k - 0.6) / 0.4)), Math.sin((k - 0.6) / 0.4 * Math.PI), p0]; };
    const steptimes = steps.map(s => s[2]); for (let s = 0; s < DD; s += L) { let t = 0; while (dist(t) < s && t < T) t += 0.02; steptimes.push(WK + t); }

    const fn = function (t) {
      let p; const q = { door: door(t), phase: 'seated' };
      if (t < CL) { p = key(Math.max(0, t)); q.phase = t < 0.85 ? 'seated' : t < 2.1 ? 'door' : t < 4.45 ? 'legs out' : 'standing up'; if (t > 1.05 && t < 1.95) { const h = tip(q.door), u = P.ss(1.05, 1.25, t) * (1 - P.ss(1.3, 1.6, t)); p.hR = P.mix(p.hR, [P.lerp(i.pivot[0], h[0], 0.5) - 0.06, h[1] - 0.06, P.lerp(i.pivot[2], h[2], 0.66)], u); } }
      else if (t < WK) { // hold the door edge, walk it shut, then turn towards the view
        const u = P.ss(5.5, 7.05, t), x = P.lerp(A0[0], A1[0], u) + Math.sin(u * Math.PI) * 0.06, z = P.lerp(A0[1], A1[1], u); let y = P.lerp(out, yawB, P.ss(5.6, 6.9, t)); y = P.lerp(y, h0, P.ss(7.6, 8.3, t)); p = stand(x, z, y, t); feet(t, p); p.hip[1] -= 0.012 + 0.01 * Math.abs(Math.sin((t - 5.45) / 0.4 * Math.PI)) * (t < 7.05 ? 1 : 0); const e = tip(q.door), g = P.ss(5.5, 6.05, t) * (1 - P.ss(7.6, 8.3, t)); p.hL = P.mix(p.hL, [e[0] + 0.03, e[1] + 0.03, e[2] + 0.07], g); p.lean -= 0.1 * g; p.hy = 0.35 * g * (1 - P.ss(7, 7.6, t)); p.hp = -0.18 * g; q.phase = t < 7.65 ? 'closing door' : 'turning'; }
      else if (t < END) { const s = dist(t - WK), a = at(s), sp = P.clamp(Math.min(t - WK, END - t) / ramp, 0, 1), ph = s / L * Math.PI; p = stand(a[0], a[1], a[2], t); p.hip[1] -= sp * (0.022 - 0.016 * Math.cos(ph * 2 + 0.6)); p.lean = -0.02 - 0.045 * sp; p.tw = Math.sin(ph) * 0.09 * sp; p.roll = Math.cos(ph) * 0.02 * sp;
        for (const [k, f] of [['L', 0], ['R', 1]]) { const e = k === 'L' ? -1 : 1; let [ps, up, from] = lift(s + 1.6 * L * P.ss(T - 1.15, T - 0.1, t - WK), f); up *= P.clamp((P.clamp(from + 2 * L, 0, DD) - P.clamp(from, 0, DD)) / L, 0, 1); const near = P.clamp(ps, 0, DD), c = at(near), q2 = side(c[0], c[1], c[2], e * 0.1); p['f' + k] = [q2[0], ank + up * 0.08, q2[1]]; p['ay' + k] = c[2]; p['ap' + k] = up ? (ps - from > L ? 0.3 : -0.45) * up : 0; const sw = Math.cos(ph + (f ? 0 : Math.PI) + 0.4) * 0.17 * sp, h = side(p.hip[0], p.hip[2], a[2], e * 0.23, 0.05 + sw); p['h' + k] = [h[0], p.hip[1] - 0.1 + Math.abs(sw) * 0.22 + Math.max(0, sw) * 0.15, h[1]]; }
        q.phase = 'walking'; q.speed = sp; }
      else { const a = at(DD), g = P.ss(END + 0.6, END + 2.2, t); p = stand(a[0], a[1], look, t); const fw = (f, l, y) => { const c = side(a[0], a[1], look, l, f); return [c[0], y, c[1]]; }; p.hy = Math.sin(t * 0.19) * 0.22 * g; p.hp = 0.07 * g; q.phase = 'gazing';
        if (gesture === 'rail') { p.hL = P.mix(p.hL, fw(0.45, -0.27, 1.125), g); p.hR = P.mix(p.hR, fw(0.45, 0.27, 1.125), g); p.lean = P.lerp(p.lean, -0.13, g); }
        else if (gesture === 'shade') { const k = g * (1 - P.ss(END + 16, END + 18, t)); p.hR = P.mix(p.hR, fw(0.13, 0.1, STAND + 0.7), k); p.el = P.lerp(p.el, 1.4, k); }
        else if (gesture === 'pray') { const k = P.ss(END + 3, END + 4.4, t) * (1 - P.ss(END + 15, END + 17, t)); p.hL = P.mix(p.hL, fw(0.24, -0.02, STAND + 0.34), k); p.hR = P.mix(p.hR, fw(0.24, 0.02, STAND + 0.34), k); p.el = P.lerp(p.el, 0.7, k); const bow = P.ss(END + 5, END + 7, t) * (1 - P.ss(END + 9.5, END + 11.5, t)); p.lean -= bow * 0.42; p.hp -= bow * 0.3; p.hip[0] += Math.sin(look) * bow * 0.05; p.hip[2] += Math.cos(look) * bow * 0.05; }
        else if (gesture === 'photo') { const k = P.ss(END + 4, END + 5.4, t) * (1 - P.ss(END + 14, END + 16, t)); p.hL = P.mix(p.hL, fw(0.3, -0.07, STAND + 0.56), k); p.hR = P.mix(p.hR, fw(0.3, 0.07, STAND + 0.56), k); p.el = P.lerp(p.el, 0.7, k); q.phone = k; }
        else if (gesture === 'stretch') { const k = P.ss(END + 2, END + 3.6, t) * (1 - P.ss(END + 6, END + 8, t)); p.hL = P.mix(p.hL, fw(0.02, -0.16, STAND + 0.93), k); p.hR = P.mix(p.hR, fw(0.02, 0.16, STAND + 0.93), k); p.lean += 0.08 * k; p.hp += 0.2 * k; p.el = P.lerp(p.el, 0.9, k); } }
      q.pose = p; q.pos = [p.hip[0], p.hip[2]]; return q;
    };
    fn.end = END; fn.walkStart = WK; fn.steps = steptimes; fn.final = at(DD); fn.doorShut = 7.65; fn.doorOpen = 1; return fn;
  };
  // put a rig into the state of the arrival at time t (t < 0: seated and driving)
  H.play = function (rig, car, fn, t, clock) { const s = fn(t); C.setDoor(car, s.door); rig.userData.wind = s.phase === 'gazing' || s.phase === 'walking' ? 0.5 : 0.1; H.pose(rig, s.pose, clock === undefined ? t : clock); if (s.pose.hip[1] !== undefined) rig.userData.state = s.phase; return s; };
})();
