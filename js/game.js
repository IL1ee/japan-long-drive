// Game flow: save data, screens, input, driving physics, traffic, cameras, HUD, photo mode, garage, gallery, main loop.
(function () {
  const P = JLD.px, R = JLD.road, W = JLD.world, C = JLD.cars, H = JLD.person, A = JLD.audio, K = JLD.cine, GR = JLD.garage, MA = JLD.mapArt;
  const $ = id => document.getElementById(id), world = $('world'), mapc = $('mapc'), isTouch = matchMedia('(pointer: coarse)').matches;

  // ---------- save ----------
  const DEF = {
    settings: { master: 0.8, music: 0.6, sfx: 0.8, trip: 'medium', pix: 0, assist: true, station: 'lofi', cam: 0, auto: true },
    car: { id: 'kaze', paint: '#c8102e', wheel: 0, rim: '#c9ccd1', light: '#ffd98a', interior: '#222226' },
    stats: { km: 0, trips: 0, places: [], viewpoints: 0, photos: 0, seconds: 0 }, journey: null
  };
  let save, photos = [];
  function load() {
    try { save = JSON.parse(localStorage.getItem('jld-save')) || {}; } catch (e) { save = {}; }
    for (const k in DEF) save[k] = Object.assign(JSON.parse(JSON.stringify(DEF[k] || {})), save[k] || {});
    if (!save.journey || !JLD.DESTINATIONS.some(d => d.id === save.journey.dest)) save.journey = null;
    if (save.settings.quality === undefined) save.settings.quality = isTouch ? 1 : 2; save.settings.quality = P.clamp(+save.settings.quality || 0, 0, 3);
  }
  function store() { try { localStorage.setItem('jld-save', JSON.stringify(save)); } catch (e) {} }
  try { photos = JSON.parse(localStorage.getItem('jld-photos')) || []; } catch (e) { photos = []; }
  // if storage is full, drop the oldest photos until the new one fits
  function storePhotos() {
    for (let tries = 0; tries < 30; tries++) {
      try { localStorage.setItem('jld-photos', JSON.stringify(photos)); return true; }
      catch (e) { if (photos.length <= 1) { toast('Not enough storage to keep photos'); return false; } photos.shift(); toast('Gallery is full, so the oldest photo was removed'); }
    }
    return false;
  }
  const vehicle = id => JLD.VEHICLES.find(v => v.id === id) || JLD.VEHICLES[0];
  function unlocked(v) { const u = v.unlock, s = save.stats; return !u || (u.trips && s.trips >= u.trips) || (u.km && s.km >= u.km) || (u.places && s.places.length >= u.places); }
  const unlockText = u => u.trips ? `Finish ${u.trips} journey` : u.km ? `Drive ${u.km} km` : `Visit ${u.places} places`;

  // ---------- toast, screens, fades ----------
  let toastT = 0, mode = 'loading', busy = false, pageAsp = 1;
  function toast(msg, sec) { const t = $('toast'); t.innerHTML = msg; t.classList.add('show'); toastT = sec || 3.2; }
  function setMode(m) { if (JLD.onMode) JLD.onMode(m);
    mode = m; $('hud').hidden = m !== 'drive'; $('touch').hidden = !(m === 'drive' && isTouch); mapc.hidden = m !== 'map';
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === m)); W.back = m === 'photo' || m === 'menu' || m === 'gallery' || m === 'settings' ? 420 : 60;
    if (/^(menu|gallery|map|garage|cine)$/.test(m)) { $('toast').classList.remove('show'); toastT = 0; }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  // every change of place happens behind a short fade
  function swap(fn) { if (busy) return; busy = true; $('veil').classList.add('on'); setTimeout(() => { try { fn(); } finally { busy = false; setTimeout(() => $('veil').classList.remove('on'), 60); } }, 300); }
  const click = () => A.sfx('click');
  let fade = 1, fadeTo = 1; const dip = fn => { fadeTo = 0; dipFn = fn; }; let dipFn = null;

  // ---------- renderer ----------
  let rn, scene, cam; const S = { z: 0, px: 0, vx: 0, camLat: 0, camY: 0, speed: 0, steer: 0, hour: 12, t: 0, w: noWeather(), weather: 'clear', weatherT: 30, cruise: 0, tun: 0, lights: 0, sway: 0 };
  function noWeather() { return { rain: 0, snow: 0, petals: 0, fog: 0, cloud: 0 }; }
  function resize() { pageAsp = innerWidth / innerHeight; W.resize(innerWidth, innerHeight, +save.settings.pix || 0); }
  function setQuality(q) { save.settings.quality = R.quality = q; W.setQuality(q); resize(); if (W.track()) W.stream(S.z, true); }

  // ---------- cars and traffic ----------
  let playerCar = null, rig = null, garageDirty = false; const traffic = [];
  const TRUCK = { id: 'truck', len: 7, wid: 2.3, top: 3.0, wheel: 0.45, engine: { f: 30 } }, TRAFFIC_COLS = ['#f4f1ea', '#1b1d22', '#b9babd', '#1d4e89', '#c8102e', '#2f7d4f', '#8ec7d2', '#f2b705', '#6b6f76'];
  function buildPlayer() { const car = C.buildCar(vehicle(save.car.id), save.car), r = H.create(); car.userData.body.add(r); H.drive(r, car, 0); return [car, r]; }
  function makePlayerCar() { if (playerCar) C.dispose(playerCar); [playerCar, rig] = buildPlayer(); W.root.add(playerCar); }
  function makeTraffic(n) {
    for (const t of traffic) C.dispose(t.mesh); traffic.length = 0;
    for (let i = 0; i < n; i++) { const v = Math.random() < 0.18 ? TRUCK : JLD.VEHICLES[Math.random() * JLD.VEHICLES.length | 0], mesh = C.buildCar(v, { paint: v === TRUCK ? '#eeeeea' : TRAFFIC_COLS[Math.random() * TRAFFIC_COLS.length | 0], wheel: Math.random() * 3 | 0, lod: true }); W.root.add(mesh); traffic.push({ mesh, v, z: 0, lane: 0, x: 0, tx: 0, speed: 0, changeT: 0 }); }
  }
  // place a traffic car at z in a lane that has room (never on top of another car)
  function placeTraffic(t, z) {
    t.z = z; t.cur = undefined; const start = Math.random() * 3 | 0;
    for (let k = 0; k < 3; k++) { t.lane = (start + k) % 3; if (!traffic.some(o => o !== t && o.lane === t.lane && Math.abs(o.z - t.z) < 30)) break; if (k === 2) t.z = z + 40; }
    t.x = t.tx = R.LANES[t.lane]; t.speed = t.v === TRUCK ? 22 : 24 + t.lane * 2 + Math.random() * 6; t.changeT = 5 + Math.random() * 20;
  }
  function updateTraffic(dt) {
    const pv = vehicle(save.car.id);
    for (const t of traffic) {
      t.changeT -= dt;
      if (t.changeT < 0) { const nl = P.clamp(t.lane + (Math.random() < 0.5 ? -1 : 1), 0, 2), nx = R.LANES[nl], blocked = traffic.some(o => o !== t && Math.abs(o.tx - nx) < 1 && Math.abs(o.z - t.z) < 22) || (Math.abs(S.px - nx) < 2 && Math.abs(S.z - t.z) < 24); if (!blocked) { t.lane = nl; t.tx = nx; } t.changeT = 8 + Math.random() * 20; }
      // keep distance from the car ahead in the same lane; the player counts too
      let ahead = 999; for (const o of traffic) if (o !== t && Math.abs(o.x - t.x) < 2 && o.z > t.z) ahead = Math.min(ahead, o.z - t.z);
      if (Math.abs(S.px - t.x) < 2 && S.z > t.z) ahead = Math.min(ahead, S.z - t.z);
      const want = ahead < 9 ? Math.min(t.speed, 4) : ahead < 20 ? Math.max(6, t.speed - 7) : t.speed; t.cur = t.cur === undefined ? t.speed : t.cur + (want - t.cur) * Math.min(1, dt * (want < t.cur ? 2 : 1));
      t.z += t.cur * dt; t.x += (t.tx - t.x) * Math.min(1, dt * 0.8);
      if (t.z < S.z - 80) placeTraffic(t, S.z + 700 + Math.random() * 500); else if (t.z > S.z + 1300) placeTraffic(t, S.z - 60 - Math.random() * 20);
      // gentle bump instead of a crash
      const gap = (t.v.len + pv.len) / 2; if (Math.abs(t.z - S.z) < gap && Math.abs(t.x - S.px) < (t.v.wid + pv.wid) / 2) { if (S.z < t.z) { S.speed = Math.min(S.speed, t.cur * 0.85); S.z = t.z - gap; } else { t.cur = Math.min(t.cur, S.speed * 0.9); t.z = S.z - gap; } if (!t.bumped && !attract) { A.sfx('bump'); t.bumped = 2; } }
      if (t.bumped) t.bumped = Math.max(0, t.bumped - dt);
    }
  }

  // ---------- journeys ----------
  let track = null, dest = null, attract = false, lastBiome = '', saveT = 0, driveTime = 0, vpHint = -1, keysT = 0;
  function startDrive(d, j) {
    dest = d; attract = false; leavePlaces(); const trip = JLD.TRIP_LENGTHS.find(x => x.id === (j && j.trip || save.settings.trip)) || JLD.TRIP_LENGTHS[1];
    track = R.build(d, trip.m, d.id.length * 7919 + d.km); track.trip = trip.id; W.setTrack(track);
    S.z = j ? P.clamp(+j.z || 30, 30, track.lengthM - 60) : 30; S.px = S.camLat = R.LANES[1]; S.vx = S.steer = 0; S.speed = j ? 20 : 0; S.hour = j ? +j.hour || d.start : d.start; S.cruise = 0; S.snap = true; driveTime = j && +j.time || 0; vpHint = -1;
    pickWeather(true); makePlayerCar(); makeTraffic(isTouch ? 9 : 14); traffic.forEach((t, i) => placeTraffic(t, S.z + 60 + i * 75 + Math.random() * 40)); placeOrigin(); W.stream(S.z, true); lastBiome = '';
    save.journey = { dest: d.id, z: S.z, hour: S.hour, trip: trip.id, time: driveTime }; store(); A.setScene('drive'); A.setStation(save.settings.station);
    $('h-dest').textContent = d.name; $('h-jp').textContent = d.jp; const rt = $('h-route'); rt.querySelectorAll('s').forEach(e => e.remove()); d.route.slice(1).forEach(([, f]) => { const e = document.createElement('s'); e.style.left = f * 100 + '%'; rt.appendChild(e); });
    camMode = P.clamp(save.settings.cam | 0, 0, 2); camBlend = 1; keysT = 14; $('h-keys').classList.remove('off'); setMode('drive'); toast(`${d.name} <small>${d.km} km from Nagoya</small>`, 4);
  }
  const MENU_DEST = { id: 'menu', name: 'Mount Fuji', jp: '富士山', km: 200, start: 16.8, route: [['sakura', 0], ['coast', 0.5]] };
  function startAttract() {
    attract = true; dest = MENU_DEST; leavePlaces(); track = R.build(dest, 26000, 4242); W.setTrack(track); S.z = 460; S.px = S.camLat = R.LANES[1]; S.vx = 0; S.speed = 25; S.hour = 16.7; S.cruise = 0; S.snap = true; S.w = noWeather(); S.w.petals = 0.8; S.w.cloud = 0.15; S.weather = 'petals'; S.weatherT = 1e9; shotT = 0;
    makePlayerCar(); makeTraffic(isTouch ? 4 : 7); traffic.forEach((t, i) => placeTraffic(t, S.z + 90 + i * 110)); placeOrigin(); W.back = 420; W.stream(S.z, true); A.setScene('menu');
  }
  function leavePlaces() { if (K.active()) K.stop(); GR.put && garageOpen && (GR.put(null), GR.close()); garageOpen = false; fade = fadeTo = 1; dipFn = null; }
  const placeOrigin = () => { const f = R.frame(track, S.z, 0); W.recenter(f.x, f.z); };

  function pickWeather(now) { const seg = segAt(S.z); S.weather = R.newWeather(seg.key); S.weatherT = 55 + Math.random() * 50; if (now) { S.w = noWeather(); tickWeather(40); } }
  const WX = { rain: { rain: 1, cloud: 1 }, snow: { snow: 1, cloud: 0.7 }, petals: { petals: 1 }, fog: { fog: 1, cloud: 0.5 }, cloudy: { cloud: 1 }, clear: {} };
  function tickWeather(dt) { const t = WX[S.weather] || {}; for (const k in S.w) S.w[k] += ((t[k] || 0) - S.w[k]) * Math.min(1, dt * 0.15); }
  const segAt = z => track.segs[P.clamp(Math.floor(z / R.SEG), 0, track.segs.length - 1)];

  // ---------- input ----------
  const keys = {}, touchKeys = {};
  addEventListener('keydown', e => {
    A.start(); const k = e.key.toLowerCase(); if (!e.repeat) keys[k] = true; if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k) && (mode === 'drive' || mode === 'photo')) e.preventDefault(); if (e.repeat || busy) return;
    if (mode === 'drive') { if (k === 'escape') pause(); else if (k === 'p') enterPhoto(); else if (k === 'r') cycleRadio(); else if (k === 'v') nextCamera(); else if (k === 'c') { S.cruise = S.cruise ? 0 : Math.max(S.speed, 8); toast(S.cruise ? `Cruise control ${Math.round(S.cruise * 3.6)} km/h` : 'Cruise control off', 2); } }
    else if (k === 'escape') { if (mode === 'pause') resume(); else if (mode === 'photo') exitPhoto(); else if (mode === 'cine' && !$('c-skip').hidden) finishCine(); else if (mode === 'gallery' && !$('gal-view').hidden) $('gal-view').hidden = true; else if (mode === 'map' || mode === 'garage') swap(toMenu); else if (mode === 'settings' || mode === 'gallery') setMode('menu'); }
    else if (mode === 'photo' && (k === ' ' || k === 'enter') && e.target === document.body) takePhoto();
  });
  addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; for (const k in touchKeys) touchKeys[k] = false; }); for (const n of ['pointerdown', 'pointerup', 'touchend', 'click']) addEventListener(n, () => A.start()); // iPhones only allow sound once the finger lifts
  document.querySelectorAll('#touch button').forEach(b => { const k = b.dataset.k, off = () => { touchKeys[k] = false; b.classList.remove('on'); }; b.addEventListener('pointerdown', e => { e.preventDefault(); A.start(); if (k === 'pause') return pause(); if (k === 'cam') return nextCamera(); touchKeys[k] = true; b.classList.add('on'); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, off); });
  const input = () => ({ gas: keys.arrowup || keys.w || touchKeys.gas, brake: keys.arrowdown || keys.s || keys[' '] || touchKeys.brake, left: keys.arrowleft || keys.a || touchKeys.left, right: keys.arrowright || keys.d || touchKeys.right });

  // ---------- driving ----------
  function drive(dt) {
    const v = vehicle(save.car.id), max = v.speed / 3.6, seg = segAt(S.z); let gas = 0, brake = 0, st = 0, free = true;
    if (attract) { gas = S.speed < 24 ? 0.6 : 0; st = P.clamp((R.LANES[1] - S.px) * 0.5, -1, 1); }
    else {
      const i = input(); gas = i.gas ? 1 : 0; brake = i.brake ? 1 : 0; st = (i.right ? 1 : 0) - (i.left ? 1 : 0); free = !st; if (brake && S.cruise) S.cruise = 0; if (S.cruise && !gas) gas = S.speed < S.cruise ? 0.6 : 0;
      if (save.settings.assist && free && S.speed > 5) { let best = R.LANES[0]; for (const l of R.LANES) if (Math.abs(l - S.px) < Math.abs(best - S.px)) best = l; st = P.clamp((best - S.px) * 0.35 - S.vx * 0.05, -0.35, 0.35); }
    }
    S.steer += (st - S.steer) * Math.min(1, dt * 5.5); const off = Math.abs(S.px) > R.HALF; // the shoulder slows you a little
    if (gas) S.speed += v.accel * Math.pow(Math.max(0, 1 - S.speed / max), 0.6) * gas * dt; if (brake) S.speed -= 12 * dt; S.speed -= (0.25 + S.speed * 0.008 + (off ? 1.5 : 0)) * dt; S.speed = P.clamp(S.speed, 0, max);
    const pull = seg.curve * S.speed * S.speed * 0.045, want = S.steer * Math.min(1, S.speed / 12) * 7 - ((attract || save.settings.assist) && free ? pull * 0.12 : pull); S.vx += (want - S.vx) * Math.min(1, dt * 7); S.px += S.vx * dt;
    // guardrail: the car scrapes along it instead of leaving the road
    const rail = R.GUARD - v.wid / 2 - 0.15; if (Math.abs(S.px) > rail) { S.px = Math.sign(S.px) * rail; S.vx = 0; S.speed *= Math.max(0, 1 - 1.1 * dt); S.steer *= 0.5; if (S.t - (S.railT || -9) > 0.9 && S.speed > 4) { S.railT = S.t; A.sfx('bump'); S.shake = 0.3; } }
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt); S.z += S.speed * dt; return { gas, brake, off, seg };
  }

  // ---------- poses ----------
  const F = {}, F2 = {}, F3 = {};
  function poseCars(dt, brake) {
    const f = R.frame(track, S.z, S.px, F), slip = Math.atan2(S.vx, Math.max(9, S.speed)) * 0.9; playerCar.position.set(f.x, f.y + 0.025, f.z); playerCar.rotation.set(f.pitch, -f.h - slip, 0, 'YXZ');
    // the front wheels and the driver's hands follow the bend of the road as well as the input
    const vis = P.clamp(S.steer * 0.55 + f.seg.curve * 11, -1, 1) * Math.min(1, 0.25 + S.speed / 14); C.animateCar(playerCar, dt, S.speed, vis, brake, S.lights); H.drive(rig, playerCar, S.t); const hide = mode === 'drive' && camMode === 2; rig.userData.b.head.visible = rig.userData.b.tail.visible = !hide; playerCar.visible = true;
    for (const t of traffic) { const d = t.z - S.z; if (d > W.q.view || d < -(W.back || 60) - 20 || t.z < 10) { t.mesh.visible = false; continue; } const g = R.frame(track, t.z, t.x, F2); t.mesh.position.set(g.x, g.y + 0.025, g.z); t.mesh.rotation.set(g.pitch, -g.h - (t.tx - t.x) * 0.02, 0, 'YXZ'); C.animateCar(t.mesh, dt, t.cur || t.speed, 0, (t.cur || 0) < t.speed - 2, S.lights); t.mesh.visible = Math.hypot(g.x - camP[0], g.y + 1 - camP[1], g.z - camP[2]) > (t.v === TRUCK ? 5.2 : 3.6); }
  }

  // ---------- cameras ----------
  const CAMS = ['Cinematic', 'Close', 'Interior'], RIGS = [{ d: 6.7, u: 2.05, s: 0.85, look: 17, lu: 1.25, f0: 50, f1: 58 }, { d: 4.75, u: 1.5, s: 0.35, look: 12, lu: 1.02, f0: 54, f1: 61 }];
  let camMode = 0, camBlend = 1, camFrom = null, camNow = null, camP = [0, 0, 0], shotT = 0; const eye = new THREE.Vector3(), aim = new THREE.Vector3();
  function nextCamera() { if (dipFn) return; A.sfx('camera'); const n = (camMode + 1) % 3, go = () => { camMode = n; save.settings.cam = n; store(); }; if (n === 2 || camMode === 2) dip(go); else { camFrom = camNow; camBlend = 0; go(); } toast(CAMS[n] + ' camera', 1.6); }
  // third person: a spring arm that runs along the road itself, so it can never cut through the car or the scenery
  function chase(dt, r) {
    const v = vehicle(save.car.id), tall = Math.max(0, v.top - 1.24), k = Math.min(1, S.speed / 45), port = pageAsp < 1; S.camLat += (S.px - S.camLat) * (S.snap ? 1 : Math.min(1, dt * 3.4)); S.sway += ((S.acc || 0) - S.sway) * Math.min(1, dt * 1.6);
    const d = r.d + tall * 1.1 + (v.len - 4.4) * 0.5 + (port ? 1.2 : 0) + P.clamp(S.sway * 0.05, -0.35, 0.45), a = R.frame(track, Math.max(1, S.z - d), S.camLat + r.s * (port ? 0.3 : 1) + Math.sin(S.t * 0.11) * 0.18, F2), y = a.y + r.u + tall * 0.85; S.camY += (y - S.camY) * (S.snap ? 1 : Math.min(1, dt * 7));
    const b = R.frame(track, S.z + r.look, S.camLat * 0.8, F3), sh = (S.shake || 0) * 0.1; return { p: [a.x + Math.sin(S.t * 61) * sh, S.camY + Math.sin(S.t * 1.3) * 0.006 * k + Math.sin(S.t * 47) * sh, a.z], l: [b.x, b.y + r.lu + tall * 0.5, b.z], f: P.lerp(r.f0, r.f1, k * k) + (port ? 9 : 0) };
  }
  function interior() { // the real eye position of the seated driver, moving with the car
    const h = rig.userData.b.head.position, c = playerCar.userData.body; playerCar.updateMatrix(); c.updateMatrix(); eye.set(h.x - 0.015, h.y + 0.175, h.z - 0.09).applyMatrix4(c.matrix).applyMatrix4(playerCar.matrix); const s = S.steer * 0.05 + F.seg.curve * 4.5; aim.set(h.x + Math.sin(s) * 10 - 0.35, h.y - 0.5, h.z - Math.cos(s) * 10).applyMatrix4(c.matrix).applyMatrix4(playerCar.matrix); return { p: [eye.x, eye.y, eye.z], l: [aim.x, aim.y, aim.z], f: pageAsp < 1 ? 76 : 62 };
  }
  // the menu film: slow shots around the moving car
  const SHOTS = [u => ({ a: 0.42 + u * 0.12, d: 7.4, y: 1.7, ty: 1.25, f: 46 }), u => ({ a: 1.45 + u * 0.3, d: 6.6, y: 1.05, ty: 0.85, f: 42 }), u => ({ a: 2.62 - u * 0.15, d: 7.6, y: 1.25, ty: 0.95, f: 40 }), u => ({ a: 0.12 - u * 0.1, d: 10 + u * 2, y: 3.4 + u * 1.4, ty: 1.6, f: 50 })];
  function orbit(a, d, y, ty, f) { // around the car, always above the ground
    const g = R.frame(track, S.z, S.px, F3), h = -g.h + a, x = g.x + Math.sin(h) * d, z = g.z + Math.cos(h) * d, along = -Math.cos(a) * d, across = S.px + Math.sin(a) * d, q = segAt(S.z + along), min = Math.max(R.ground(q, across), Math.abs(across) < R.GUARD + 1 ? q.y1 : -99) + 0.28; return { p: [x, Math.max(g.y + y, min), z], l: [g.x, g.y + ty, g.z], f };
  }
  function camera(dt) {
    cam.clearViewOffset(); let v; cam.near = 0.12;
    if (mode === 'photo') { ph.yaw += (ph.y1 - ph.yaw) * Math.min(1, dt * 9); ph.pitch += (ph.p1 - ph.pitch) * Math.min(1, dt * 9); ph.d += (ph.d1 - ph.d) * Math.min(1, dt * 9); v = orbit(ph.yaw, Math.cos(ph.pitch) * ph.d, 0.75 + Math.sin(ph.pitch) * ph.d, 0.85, 42); }
    else if (attract) { const n = SHOTS.length, i = Math.floor(shotT / 13) % n, u = shotT % 13 / 13, s = SHOTS[i](u); fade = P.ss(0, 0.05, u) * P.ss(1, 0.95, u); shotT += dt; v = orbit(s.a, s.d * (pageAsp < 1 ? 1.25 : 1), s.y, s.ty, s.f); if (pageAsp > 1.1) cam.setViewOffset(1000, 1000, -170, 0, 1000, 1000); else if (pageAsp < 0.8) cam.setViewOffset(1000, 1000, 0, 230, 1000, 1000); }
    else { const ext = chase(dt, RIGS[camMode === 1 ? 1 : 0]); v = camMode === 2 ? interior() : ext; if (camMode === 2) cam.near = 0.06; if (camBlend < 1 && camFrom) { camBlend = Math.min(1, camBlend + dt / 0.9); const k = P.smooth(camBlend) ; v = { p: v.p.map((q, i) => q + (camFrom.r[i]) * (1 - k)), l: v.l.map((q, i) => q + camFrom.q[i] * (1 - k)), f: P.lerp(camFrom.f, v.f, k) }; } }
    if (camMode < 2 && mode !== 'photo' && !attract) { const o = chaseRel(v); camNow = o; }
    camP = v.p; cam.fov = Math.min(88, v.f); cam.aspect = pageAsp; cam.far = 9000; cam.position.set(v.p[0] - W.origin.x, v.p[1], v.p[2] - W.origin.z); cam.up.set(0, 1, 0); cam.lookAt(v.l[0] - W.origin.x, v.l[1], v.l[2] - W.origin.z); if (mode === 'drive' && camMode < 2) cam.rotateZ(-F.seg.curve * 0.25 * Math.min(1, S.speed / 30)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); S.snap = false;
  }
  // a camera change keeps the old view relative to the moving car and lets the difference melt away
  function chaseRel(v) { const o = RIGS[1 - camMode], keep = [S.camLat, S.camY, S.sway], n = chase(0, o); [S.camLat, S.camY, S.sway] = keep; return { r: v.p.map((q, i) => q - n.p[i]), q: v.l.map((q, i) => q - n.l[i]), f: v.f }; }

  // ---------- one picture of the road ----------
  let leaves = 0, aurora = 0;
  function drawRoad(dt) {
    const seg = segAt(S.z), look = R.look(seg.a, seg.b, seg.t), i0 = Math.floor(S.z / R.SEG); let tn = 0; for (const o of [0, 1, 2, 3]) if (segAt(S.z + o * 5).tunnel) tn += 0.25; S.tun += (tn - S.tun) * Math.min(1, dt * 3.5 + (S.snap ? 1 : 0)); const L = R.light(S.hour, look, S.w); S.L = L; if (dest.lon < 136.5) look.fuji = 0; // Fuji stands east of Nagoya, so western trips never see it
    const want = P.clamp(Math.max((L.night - 0.12) * 2.4, S.tun * 1.4, (S.w.rain - 0.35) * 1.4, (S.w.fog - 0.5) * 1.3), 0, 1); S.lights += (want - S.lights) * Math.min(1, dt * 4 + (S.snap ? 1 : 0)); poseCars(dt, S.brake); camera(dt); placeOrigin(); cam.position.set(camP[0] - W.origin.x, camP[1], camP[2] - W.origin.z); cam.updateMatrixWorld(); W.stream(S.z);
    let sea = false; for (let i = i0 - 14; i < i0 + W.q.view / 5; i += 9) { const s = track.segs[P.clamp(i, 0, track.segs.length - 1)]; if (s.seaK > 0.02 || s.lowK > 0.02) { sea = true; break; } }
    leaves += (({ mountain: 0.35, bamboo: 0.45, forest: 0.25 }[seg.key] || 0) - leaves) * Math.min(1, dt); aurora += ((seg.key === 'snow' && L.night > 0.8 && S.w.cloud < 0.4 ? 0.8 : 0) - aurora) * Math.min(1, dt * 0.3); const fx = Math.sin(F.h), fz = -Math.cos(F.h);
    W.look({ pos: { x: camP[0], y: camP[1], z: camP[2] }, focus: { x: F.x + fx * 26, y: F.y, z: F.z + fz * 26 }, hour: S.hour, L, w: S.w, look, tunnel: S.tun, sea, seaY: 0, aurora, leaves, head: { on: S.lights, p: [F.x + fx * 2, F.y + 0.68, F.z + fz * 2], d: [fx, -0.055 + Math.sin(F.pitch), fz], c: playerCar.userData.lc }, vel: [fx * S.speed, 0, fz * S.speed], snap: S.snap }, dt);
    const f = W.fin; f.uFade.value = fade; f.uDrop.value = mode === 'drive' && camMode === 2 ? S.w.rain * (1 - S.tun) : 0; W.render(cam, { plane: F.y + 0.02, mode: 1 }); return { seg, look, L };
  }

  // ---------- HUD ----------
  const pad = n => (n < 10 ? '0' : '') + n, ICON = { clear: '<path fill="#ffd27a" d="M6 4h4v1h1v1h1v4h-1v1h-1v1H6v-1H5v-1H4V6h1V5h1zM7 1h2v2H7zM7 13h2v2H7zM1 7h2v2H1zM13 7h2v2h-2zM3 3h1v1H3zM12 3h1v1h-1zM3 12h1v1H3zM12 12h1v1h-1z"/>', moon: '<path fill="#dfe6ff" d="M6 2h3v1H8v1H7v5h1v1h1v1h4v1h-2v1H6v-1H4v-1H3V6h1V4h1V3h1zM12 3h1v1h-1zM13 7h1v1h-1z"/>', cloudy: '<path fill="#e6eaf2" d="M5 4h4v1h1v1h3v1h1v1h1v3h-1v1H2v-1H1V8h1V7h1V6h1V5h1z"/>', rain: '<path fill="#d3dbe8" d="M5 2h4v1h1v1h3v1h1v3h-1v1H2V8H1V6h1V5h1V4h1V3h1z"/><path fill="#7fb8f0" d="M4 10h1v3H4zM8 11h1v3H8zM12 10h1v3h-1z"/>', snow: '<path fill="#d3dbe8" d="M5 2h4v1h1v1h3v1h1v3h-1v1H2V8H1V6h1V5h1V4h1V3h1z"/><path fill="#fff" d="M4 11h1v1H4zM7 13h1v1H7zM10 11h1v1h-1zM12 13h1v1h-1zM5 14h1v1H5z"/>', fog: '<path fill="#dfe5ea" d="M2 4h10v1H2zM4 7h11v1H4zM1 10h11v1H1zM4 13h9v1H4z"/>', petals: '<path fill="#f7a8bd" d="M7 2h2v3h3v2h2v2h-3v2h-1v3H7v-2H5v1H3v-2h1V9H2V6h3V4h2z"/><path fill="#fff" d="M7 7h2v2H7z"/>' };
  const text = (id, v) => { const e = $(id); if (e.dataset.v !== v) { e.dataset.v = v; e.textContent = v; } };
  { let s = ''; for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 - i / 10), c = Math.cos(a), n = Math.sin(a), m = i % 2 ? 86 : 83; s += `<line x1="${100 + c * m}" y1="${104 - n * m}" x2="${100 + c * 91}" y2="${104 - n * 91}"/>`; if (i % 5 === 0) s += `<text x="${100 + c * 102}" y="${107 - n * 99}">${i * 20}</text>`; } $('h-ticks').innerHTML = s; }
  function hud(info, dt) {
    const frac = Math.min(1, S.z / track.lengthM), kmh = S.speed * 3.6, left = Math.max(0, dest.km * (1 - frac)), h = ((S.hour % 24) + 24) % 24, B = JLD.BIOMES[info.seg.key], ic = S.weather === 'clear' && info.L.night > 0.6 ? 'moon' : S.weather; text('h-speed', '' + Math.round(kmh)); $('h-gauge').style.strokeDasharray = Math.min(100, kmh / 2).toFixed(1) + ' 200'; $('h-prog').style.width = $('h-dot').style.left = (frac * 100).toFixed(2) + '%'; text('h-left', left.toFixed(left < 10 ? 1 : 0) + ' km'); text('h-time', pad(h | 0) + ':' + pad((h % 1) * 60 | 0)); text('h-weather', S.tun > 0.5 ? 'Tunnel' : R.WEATHER_NAMES[S.weather]); if ($('h-wicon').dataset.v !== ic) { $('h-wicon').dataset.v = ic; $('h-wicon').innerHTML = ICON[ic] || ICON.clear; }
    text('h-road', B.name); text('h-cruise', S.cruise ? 'cruise ' + Math.round(S.cruise * 3.6) : ''); text('h-gear', S.speed < 0.3 ? 'P' : '' + A.gear()); text('h-radio', '♪ ' + station().name); if (keysT > 0 && (keysT -= dt) <= 0) $('h-keys').classList.add('off');
    if (info.seg.key !== lastBiome) { if (lastBiome) { toast(`${B.name}<small>${Math.round(left)} km to ${dest.name}</small>`, 3.4); pickWeather(); } lastBiome = info.seg.key; A.setMood(B.mood); }
  }
  const station = () => JLD.STATIONS.find(s => s.id === save.settings.station) || JLD.STATIONS[0];
  function cycleRadio() { const i = JLD.STATIONS.indexOf(station()), st = JLD.STATIONS[(i + 1) % JLD.STATIONS.length]; save.settings.station = st.id; A.setStation(st.id); store(); toast(`♪ ${st.name}<small>${st.tag}</small>`, 2); $('p-radio').textContent = 'Radio: ' + st.name; }

  // ---------- pause ----------
  function statsHTML(extra) { const s = save.stats; return [['km driven', Math.round(s.km)], ['journeys', s.trips], ['places of 10', s.places.length], ['viewpoints', s.viewpoints], ['photos', s.photos], ['minutes driven', Math.round(s.seconds / 60)]].concat(extra || []).map(([k, v]) => `<div><b>${v}</b>${k}</div>`).join(''); }
  function pause() { if (mode !== 'drive' || busy) return; click(); $('p-stats').innerHTML = statsHTML(); $('p-radio').textContent = 'Radio: ' + station().name; $('p-cam').textContent = 'Camera: ' + CAMS[camMode]; saveJourney(); setMode('pause'); }
  function resume() { click(); setMode('drive'); }
  $('p-resume').onclick = resume; $('p-photo').onclick = () => { setMode('drive'); enterPhoto(); }; $('p-radio').onclick = cycleRadio; $('p-menu').onclick = () => { click(); saveJourney(); swap(toMenu); }; $('p-cam').onclick = () => { click(); camMode = (camMode + 1) % 3; save.settings.cam = camMode; camBlend = 1; store(); $('p-cam').textContent = 'Camera: ' + CAMS[camMode]; };
  function saveJourney() { if (track && !attract && dest) { save.journey = { dest: dest.id, z: S.z, hour: S.hour, trip: track.trip, time: driveTime }; store(); } }

  // ---------- photo mode: a free camera around the stopped car ----------
  const ANGLES = [['Hero', 2.5, 0.12, 6.4], ['Low', 0.45, 0.03, 5], ['Profile', 1.57, 0.08, 6.6], ['Rear', 0.35, 0.22, 7.4], ['Crane', 0.9, 0.62, 12], ['Portrait', 1.95, 0.1, 3.6]]; const ph = { yaw: 0, pitch: 0.2, d: 7, y1: 0, p1: 0.2, d1: 7, hour: 0, wx: null, w: null, i: 0 };
  function setAngle(i) { ph.i = i; const a = ANGLES[i]; ph.y1 = a[1]; ph.p1 = a[2]; ph.d1 = a[3]; document.querySelector('[data-a=angle]').textContent = 'Angle: ' + a[0]; }
  function enterPhoto() { if (mode !== 'drive') return; click(); ph.hour = S.hour; ph.wx = S.weather; ph.w = Object.assign({}, S.w); ph.yaw = 0.2; ph.pitch = 0.2; ph.d = 7; setAngle(0); setMode('photo'); $('photo').classList.remove('clean'); if (!isTouch) toast('Drag to look around, scroll to zoom', 2.6); }
  function exitPhoto() { S.hour = ph.hour; S.weather = ph.wx; S.w = ph.w; S.snap = true; setMode('drive'); }
  const WXS = ['clear', 'petals', 'cloudy', 'rain', 'fog', 'snow'];
  document.querySelectorAll('.photo-bar button').forEach(b => b.onclick = () => { const a = b.dataset.a; click(); if (a === 'angle') setAngle((ph.i + 1) % ANGLES.length); if (a === 'in') ph.d1 = Math.max(2.8, ph.d1 / 1.18); if (a === 'out') ph.d1 = Math.min(16, ph.d1 * 1.18); if (a === 'time') S.hour += 1; if (a === 'weather') { S.weather = WXS[(WXS.indexOf(S.weather) + 1) % WXS.length]; tickWeather(40); toast(R.WEATHER_NAMES[S.weather], 1.4); } if (a === 'hide') { $('photo').classList.add('clean'); toast('Tap the picture to show the buttons again', 2); } if (a === 'shot') takePhoto(); if (a === 'exit') exitPhoto(); });
  let drag = null; const ptrs = new Map(), dragOK = e => (mode === 'photo' && !e.target.closest('.photo-bar')) || (mode === 'garage' && !e.target.closest('.panel'));
  addEventListener('pointerdown', e => { if (!dragOK(e)) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]); drag = { moved: 0, pinch: 0 }; });
  addEventListener('pointermove', e => { const p = ptrs.get(e.pointerId); if (!p || !drag) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (drag.pinch) zoom(drag.pinch / q); drag.pinch = q; return; } if (mode === 'photo') { ph.y1 -= dx * 0.006; ph.p1 = P.clamp(ph.p1 + dy * 0.005, -0.06, 1.3); } else { GR.turn += dx * 0.008; GR.tilt = P.clamp(GR.tilt + dy * 0.004, 0.02, 0.6); } });
  const endPtr = e => { if (ptrs.delete(e.pointerId) && mode === 'photo' && drag && drag.moved < 6) $('photo').classList.remove('clean'); if (!ptrs.size) drag = null; }; addEventListener('pointerup', endPtr); addEventListener('pointercancel', endPtr);
  const zoom = k => { if (mode === 'photo') ph.d1 = P.clamp(ph.d1 * k, 2.8, 16); else if (mode === 'garage') GR.zoom = P.clamp(GR.zoom * k, 0.62, 1.15); }; addEventListener('wheel', e => { if (dragOK(e)) zoom(Math.exp(e.deltaY * 0.0011)); }, { passive: true });
  function takePhoto() {
    const info = drawRoad(0.0001), w = 1280, h = Math.round(w / pageAsp), H2 = Math.min(h, 1600), [c, g] = P.canvas(Math.round(H2 * pageAsp), H2); g.imageSmoothingEnabled = false; g.drawImage(world, 0, 0, c.width, H2); g.shadowColor = '#0b0e1a'; g.shadowBlur = 6; g.fillStyle = '#fff6e6'; g.font = '20px "DotGothic16", monospace'; g.fillText(`${JLD.BIOMES[info.seg.key].name}, on the way to ${dest.name} ${dest.jp}`, 22, H2 - 22);
    photos.push(c.toDataURL('image/jpeg', 0.84)); if (photos.length > 24) photos.shift(); storePhotos(); save.stats.photos++; store(); A.sfx('shutter'); flash = 1; toast('Saved to your gallery', 2);
  }
  let flash = 0;

  // ---------- menu ----------
  function toMenu() { cineDone = false; startAttract(); setMode('menu'); const j = save.journey, s = save.stats; $('m-continue').disabled = !j; document.querySelector('#m-continue span').textContent = j ? 'Continue to ' + JLD.DESTINATIONS.find(x => x.id === j.dest).name : 'Continue journey'; $('m-stats').textContent = s.trips || s.km > 1 ? `${Math.round(s.km)} km driven, ${s.places.length} of 10 places visited` : 'Your first trip is waiting'; }
  $('m-continue').onclick = () => { click(); const j = save.journey; if (j) swap(() => startDrive(JLD.DESTINATIONS.find(x => x.id === j.dest), j)); }; $('m-new').onclick = () => { click(); swap(openMap); }; $('m-garage').onclick = () => { click(); swap(openGarage); }; $('m-settings').onclick = () => { click(); openSettings(); }; $('m-gallery').onclick = () => { click(); openGallery(); };

  // ---------- map ----------
  let mapSel = null, mw = 0, mh = 0; const freeMap = () => innerWidth < 760 ? [0, 0.02, 1, 0.42] : [0.01, 0.03, 1 - 410 / innerWidth, 0.98];
  // label offsets in px so that the crowded Fuji / Hakone / Kawaguchi names never overlap
  const PIN = { fuji: [24, 106], kawaguchi: [-74, -126], hakone: [98, 66], tokyo: [92, 16], nikko: [88, -24], kyoto: [-62, -84], osaka: [-72, 82], nara: [4, 112], hokkaido: [6, 62], hiroshima: [-34, -48] };
  function drawMap() { const n = Math.max(1, Math.round(innerHeight * Math.min(2, devicePixelRatio || 1) / 480)), dpr = Math.min(2, devicePixelRatio || 1); mw = Math.ceil(innerWidth * dpr / n); mh = Math.ceil(innerHeight * dpr / n); MA.draw(mapc, mw, mh, freeMap(), S.t, mapSel); }
  function placePins() { const k = innerWidth / mw, small = innerWidth < 760 || innerHeight < 480; for (const b of $('map-pins').children) { const d = JLD.DESTINATIONS.find(x => x.id === b.dataset.id), [x, y] = MA.xy(d.lon, d.lat), o = PIN[d.id]; b.hidden = small; const X = P.clamp(x * k + o[0], 60, innerWidth - 60), Y = y * k + o[1]; b.style.left = X + 'px'; b.style.top = Y + 'px'; if (!small) MA.leader(mapc, x, y, X / k, Y / k, d === mapSel); } }
  function openMap() {
    leavePlaces(); for (const t of traffic) C.dispose(t.mesh); traffic.length = 0; if (playerCar) playerCar.visible = false; setMode('map'); mapSel = null; const pins = $('map-pins'), list = $('map-list'); pins.innerHTML = list.innerHTML = '';
    for (const d of JLD.DESTINATIONS) for (const host of [pins, list]) { const b = document.createElement('button'); b.dataset.id = d.id; b.textContent = (save.stats.places.includes(d.id) ? '★ ' : '') + d.name; b.onclick = () => selectDest(d); host.appendChild(b); }
    $('map-go').disabled = true; $('map-name').textContent = 'Select a place'; $('map-desc').textContent = 'Ten places are waiting. Tap one on the map to see it.'; $('map-route').innerHTML = ''; const c = $('map-thumb'); c.getContext('2d').clearRect(0, 0, c.width, c.height); drawMap(); placePins(); A.setScene('menu');
  }
  const DOT = { sakura: '#f7a8bd', forest: '#5f9a6a', bamboo: '#9ccf6a', mountain: '#9aa4d8', coast: '#58b4d8', neon: '#ff5ab8', snow: '#f2f6ff', rain: '#7d93ad' };
  function selectDest(d) {
    A.sfx('select'); mapSel = d; document.querySelectorAll('#map-pins button, #map-list button').forEach(b => b.classList.toggle('sel', b.dataset.id === d.id)); $('map-name').innerHTML = `<b>${d.name}</b><em>${d.jp}</em>`; $('map-desc').innerHTML = `${d.desc} <b>${d.km} km</b> from Nagoya.`; $('map-route').innerHTML = d.route.map(([b]) => `<div><i style="background:${DOT[b]}"></i>${JLD.BIOMES[b].name}</div>`).join(''); $('map-go').disabled = false;
    setTimeout(() => { if (mapSel !== d || mode !== 'map') return; const c = $('map-thumb'), g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(K.thumb(d.id, c.width, c.height), 0, 0); }, 30);
  }
  $('map-back').onclick = () => { click(); swap(toMenu); }; $('map-go').onclick = () => { if (mapSel) { A.sfx('select'); const d = mapSel; swap(() => startDrive(d, null)); } };

  // ---------- garage ----------
  let garageOpen = false;
  function openGarage() { leavePlaces(); for (const t of traffic) C.dispose(t.mesh); traffic.length = 0; if (playerCar) { C.dispose(playerCar); playerCar = null; } setMode('garage'); garageOpen = true; GR.open(); GR.door = GR.doorTo = 0; GR.zoom = 1; GR.tilt = 0.16; $('g-door').textContent = 'Open door'; rebuildGarageCar(); renderGaragePanel(); A.setScene('menu'); }
  function rebuildGarageCar() { GR.put(C.buildCar(vehicle(save.car.id), save.car)); }
  function renderGaragePanel() {
    const v0 = vehicle(save.car.id), list = $('g-cars'); $('g-name').textContent = v0.name; $('g-type').textContent = v0.type; $('g-spec').innerHTML = [['Top speed', v0.speed / 200], ['Pickup', v0.accel / 9.5], ['Comfort', { kaze: 0.55, hoshi: 0.62, tsubame: 0.9, mame: 0.5, yama: 0.82, kujira: 0.7 }[v0.id]]].map(([k, q]) => `<span>${k}</span><s><i style="width:${q * 100}%"></i></s>`).join(''); list.innerHTML = '';
    const pick = (key, val) => { save.car[key] = val; store(); click(); rebuildGarageCar(); renderGaragePanel(); };
    for (const v of JLD.VEHICLES) { const b = document.createElement('button'), ok = unlocked(v); b.innerHTML = `<span>${v.name}<br><small>${v.type}</small></span><small>${ok ? v.speed + ' km/h' : unlockText(v.unlock)}</small>`; b.disabled = !ok; b.classList.toggle('sel', v.id === save.car.id); b.onclick = () => pick('id', v.id); list.appendChild(b); }
    const sw = (el, arr, key, label) => { el.innerHTML = ''; arr.forEach(c => { const b = document.createElement('button'); b.style.background = c; b.setAttribute('aria-label', label + ' ' + c); b.classList.toggle('sel', save.car[key] === c); b.onclick = () => pick(key, c); el.appendChild(b); }); }, chips = (el, arr, key, val) => { el.innerHTML = ''; arr.forEach((o, i) => { const b = document.createElement('button'), v = val(o, i); b.textContent = o.name || o; b.classList.toggle('sel', save.car[key] === v); b.onclick = () => pick(key, v); el.appendChild(b); }); };
    sw($('g-paint'), JLD.PAINTS, 'paint', 'Paint'); sw($('g-rims'), JLD.RIMS, 'rim', 'Rim'); chips($('g-wheels'), JLD.WHEELS, 'wheel', (o, i) => i); chips($('g-lights'), JLD.LIGHTS, 'light', o => o.c); chips($('g-interior'), JLD.INTERIORS, 'interior', o => o.c);
  }
  $('g-back').onclick = () => { click(); swap(toMenu); }; $('g-door').onclick = () => { GR.doorTo = GR.doorTo ? 0 : 1; A.sfx(GR.doorTo ? 'doorOpen' : 'door'); $('g-door').textContent = GR.doorTo ? 'Close door' : 'Open door'; };

  // ---------- settings ----------
  const QN = ['No shadows or glow. For older computers and phones.', 'Sun shadows and soft light glow.', 'Adds smooth edges, wet-road reflections and sun rays.', 'Finest pixels, longest view and denser plants. Needs a strong graphics card.'];
  function showQuality() { document.querySelectorAll('#s-quality button').forEach(b => b.classList.toggle('sel', +b.dataset.v === save.settings.quality)); $('s-qnote').textContent = QN[save.settings.quality]; }
  function openSettings() { setMode('settings'); const s = save.settings; $('s-master').value = s.master; $('s-music').value = s.music; $('s-sfx').value = s.sfx; $('s-trip').innerHTML = JLD.TRIP_LENGTHS.map(t => `<option value="${t.id}">${t.name}</option>`).join(''); $('s-trip').value = s.trip; $('s-pix').value = s.pix; $('s-assist').checked = s.assist; showQuality(); }
  function applyVolume() { Object.assign(A.state.vol, { master: save.settings.master, music: save.settings.music, sfx: save.settings.sfx }); A.applyVolume(); }
  for (const [id, key, num] of [['s-master', 'master', 1], ['s-music', 'music', 1], ['s-sfx', 'sfx', 1], ['s-trip', 'trip', 0], ['s-pix', 'pix', 1], ['s-assist', 'assist', 0]]) $(id).addEventListener('input', e => { const el = e.target; save.settings[key] = el.type === 'checkbox' ? el.checked : num ? +el.value : el.value; applyVolume(); if (key === 'pix') resize(); store(); });
  document.querySelectorAll('#s-quality button').forEach(b => b.onclick = () => { click(); save.settings.auto = false; setQuality(+b.dataset.v); store(); showQuality(); }); $('s-back').onclick = () => { click(); setMode('menu'); }; let resetArm = 0;
  $('s-reset').onclick = () => { if (Date.now() - resetArm > 4000) { resetArm = Date.now(); $('s-reset').textContent = 'Tap again to erase all'; return; } resetArm = 0; localStorage.removeItem('jld-save'); localStorage.removeItem('jld-photos'); photos = []; load(); setQuality(save.settings.quality); applyVolume(); makePlayerCar(); $('s-reset').textContent = 'Reset progress'; $('m-continue').disabled = true; document.querySelector('#m-continue span').textContent = 'Continue journey'; $('m-stats').textContent = 'Your first trip is waiting'; openSettings(); toast('Progress erased'); };

  // ---------- gallery ----------
  let galI = -1;
  function openGallery() { setMode('gallery'); $('gal-stats').innerHTML = statsHTML(); const grid = $('gal-grid'); grid.innerHTML = photos.length ? '' : '<p class="note">No photos yet. ' + (isTouch ? 'Pause while driving and choose Photo mode.' : 'Press P while driving, or choose Photo mode in the pause menu.') + '</p>'; for (let i = photos.length - 1; i >= 0; i--) { const src = photos[i], b = document.createElement('button'), im = document.createElement('img'); im.src = src; im.alt = 'Photo ' + (i + 1); b.appendChild(im); b.onclick = () => { galI = i; $('gal-img').src = src; $('gal-dl').href = src; $('gal-view').hidden = false; }; grid.appendChild(b); } }
  $('gal-close').onclick = () => { $('gal-view').hidden = true; }; $('gal-del').onclick = () => { if (galI >= 0) { photos.splice(galI, 1); storePhotos(); } $('gal-view').hidden = true; openGallery(); }; $('gal-back').onclick = () => { click(); setMode('menu'); };

  // ---------- arrival ----------
  let cineDone = false;
  function arrive() {
    const d = dest, before = JLD.VEHICLES.filter(unlocked).map(v => v.id); save.stats.trips++; if (!save.stats.places.includes(d.id)) save.stats.places.push(d.id); save.journey = null; store(); const fresh = JLD.VEHICLES.filter(v => unlocked(v) && !before.includes(v.id)), vps = track.viewpoints.filter(v => v.found).length, el = $('cine'), mins = Math.max(1, Math.round(driveTime / 60));
    swap(() => { for (const t of traffic) C.dispose(t.mesh); traffic.length = 0; cineDone = false; el.classList.remove('bars'); $('c-end').hidden = $('c-skip').hidden = true; document.querySelector('.cine-title').classList.remove('show'); $('c-jp').textContent = d.jp; $('c-name').textContent = d.name; $('c-desc').textContent = d.desc; rig.userData.b.head.visible = rig.userData.b.tail.visible = true;
      $('c-stats').innerHTML = [['km', d.km], ['minutes', mins], ['viewpoints of ' + track.viewpoints.length, vps], ['places of 10', save.stats.places.length]].map(([k, v]) => `<div><b>${v}</b>${k}</div>`).join('') + (fresh.length ? `<div class="new"><b>${fresh.map(v => v.name).join(', ')}</b>new in your garage</div>` : ''); playerCar.visible = true; setMode('cine'); K.start(d, playerCar, rig); });
  }
  function finishCine() { if (mode !== 'cine' || cineDone) return; click(); cineDone = true; $('c-end').hidden = false; $('c-skip').hidden = true; if (K.time() < 82) K.seek(82); }
  $('c-skip').onclick = finishCine; $('c-done').onclick = () => { click(); swap(toMenu); };

  // ---------- main loop ----------
  let last = performance.now(), slow = [], warm = 0;
  // first visits step the graphics down until the picture is fluid; a choice in Settings ends this
  function watchSpeed(ms) { if (!save.settings.auto || document.hidden || ms > 250 || mode === 'map') { return; } if ((warm += ms) < 2500) return; slow.push(ms); if (slow.length < 90) return; const m = slow.sort((a, b) => a - b)[45]; slow = []; if (m > 30 && save.settings.quality > 0) { warm = 0; setQuality(save.settings.quality - 1); store(); toast('Graphics set to ' + ['Low', 'Medium', 'High'][save.settings.quality] + ' for a smoother drive', 3); } }
  function frame(now) { requestAnimationFrame(frame); const ms = now - last; last = now; watchSpeed(ms); step(P.clamp(ms / 1000, 0, 0.05)); }
  function step(dt) {
    S.t += dt; if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show'); if (flash > 0) flash = Math.max(0, flash - dt * 3); W.fin.uFlashP.value = flash;
    if (dipFn || fade !== fadeTo) { fade = fadeTo > fade ? Math.min(1, fade + dt * 7) : Math.max(0, fade - dt * 7); if (dipFn && fade <= 0) { dipFn(); dipFn = null; fadeTo = 1; } }
    if (mode === 'map') { drawMap(); placePins(); A.silenceDrive(); return; }
    if (mode === 'garage') { if (!drag) GR.turn += dt * 0.12; const small = innerWidth < 760; GR.frame(dt, cam, pageAsp, small ? [0, 0.24] : [Math.min(0.2, 190 / innerWidth), 0]); A.silenceDrive(); return; }
    if (mode === 'cine') { const on = K.update(dt, cam, pageAsp), t = K.time(); K.render(cam); if (t > 1) $('cine').classList.add('bars'); if (t > 4) $('c-skip').hidden = cineDone; document.querySelector('.cine-title').classList.toggle('show', t > 54 && t < 72.5); if (!on && !cineDone) finishCine(); return; }
    if (!track || !playerCar) return; const moving = mode === 'drive' || mode === 'menu' || mode === 'settings' || mode === 'gallery'; let ctl = { gas: 0, brake: 0, off: false }; const v0 = S.speed;
    if (moving) {
      ctl = drive(dt); updateTraffic(dt); S.acc = dt > 0 ? P.clamp((S.speed - v0) / dt, -12, 9) : 0; S.hour += dt / (attract ? 500 : 75); if (!attract) { driveTime += dt; save.stats.seconds += dt; save.stats.km += S.speed * dt * dest.km / track.lengthM; if ((S.weatherT -= dt) < 0) pickWeather(); } tickWeather(dt); if (attract && S.z > track.lengthM * 0.46) startAttract();
    }
    S.brake = ctl.brake; const info = drawRoad(mode === 'pause' || mode === 'photo' ? dt : dt), B = JLD.BIOMES[info.seg.key];
    if (mode === 'drive') {
      hud(info, dt); A.update(dt, { speed: S.speed, throttle: ctl.gas ? 1 : 0, vehicle: vehicle(save.car.id), on: true, rain: S.w.rain, snow: S.w.snow, ambient: B.ambient, tunnel: S.tun > 0.4, offroad: ctl.off, inside: camMode === 2 });
      for (const vp of track.viewpoints) { const z = vp.seg * R.SEG; if (!vp.found && S.z > z - 250 && S.z < z - 200 && vpHint !== vp.seg) { vpHint = vp.seg; toast('展望台 Scenic viewpoint ahead<small>Slow below 50 km/h to stop and look</small>', 3); } if (!vp.found && Math.abs(S.z - z) < 40 && S.speed < 50 / 3.6) { vp.found = true; save.stats.viewpoints++; store(); A.sfx('chime'); toast('Viewpoint discovered ★<small>A good moment for a photo' + (isTouch ? '' : ' (P)') + '</small>', 3.5); } }
      if ((saveT += dt) > 8) { saveT = 0; saveJourney(); } if (S.z >= track.lengthM && !busy) arrive();
    } else if (moving) A.update(dt, { speed: S.speed, throttle: 0.15, vehicle: vehicle(save.car.id), on: mode === 'menu', rain: 0, snow: 0, ambient: 'birds', tunnel: false }); else A.silenceDrive();
  }
  // leaving the tab pauses the drive and silences the audio; coming back resumes the sound
  document.addEventListener('visibilitychange', () => { const ac = A.ctx && A.ctx(); if (document.hidden) { if (mode === 'drive') pause(); if (ac && ac.state === 'running') ac.suspend(); } else if (ac && ac.state !== 'running') ac.resume().catch(() => {}); last = performance.now(); warm = 0; slow = []; });

  // ---------- boot ----------
  load(); document.body.classList.toggle('touch', isTouch); R.quality = save.settings.quality; applyVolume(); addEventListener('resize', () => { if (rn) resize(); if (mode === 'map') { drawMap(); placePins(); } });
  function boot() {
    const msg = t => { $('loadmsg').textContent = t; }; if (!window.THREE) return msg('Could not load three.js. The game needs an internet connection.');
    try { rn = new THREE.WebGLRenderer({ canvas: world, powerPreference: 'high-performance' }); } catch (e) { return msg('This game needs WebGL 2. Please try a newer browser.'); }
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.12, 9000); if (!W.init(rn, scene)) return msg('This game needs WebGL 2. Please try a newer browser.'); resize(); toMenu(); last = performance.now(); requestAnimationFrame(frame); if (isTouch && innerWidth < innerHeight) toast('Turn your phone sideways for the best view', 3.5);
  }
  const font = document.fonts ? document.fonts.load('16px "DotGothic16"', '旅日本').catch(() => {}) : Promise.resolve(); Promise.race([font, new Promise(r => setTimeout(r, 1500))]).then(() => setTimeout(boot, 30));
  JLD.debug = { S, get save() { return save; }, get track() { return track; }, get mode() { return mode; }, get car() { return playerCar; }, get rig() { return rig; }, get cam() { return cam; }, step, startDrive, arrive: () => { S.z = track.lengthM - 5; }, setCam: n => { camMode = n; camBlend = 1; S.snap = true; }, toMenu, openMap, openGarage, selectDest, setQuality, enterPhoto };
})();
