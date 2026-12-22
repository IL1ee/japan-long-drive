// Game data: biomes, destinations, vehicles, radio. Everything here is plain data.
window.JLD = window.JLD || {};

JLD.HOME = { name: 'Nagoya', lon: 136.91, lat: 35.18 };

// Colours are [r,g,b]. Each biome is a full look: palette, roadside, weather, sound, music mood.
JLD.BIOMES = {
  sakura: {
    name: 'Cherry Blossom Highway', road: 'Tomei Expressway',
    sky: [[120, 170, 230], [250, 205, 200]], far: [150, 140, 190], mid: [110, 140, 120], near: [70, 120, 80],
    grass: [[120, 170, 90], [110, 160, 85]], rumble: [[230, 230, 235], [200, 60, 70]],
    roadc: [[92, 92, 100], [88, 88, 96]], lane: [240, 240, 240], fog: [250, 215, 215], fogD: 0.35,
    sprites: { sakura: 6, house: 1.2, lantern: 0.8, vending: 0.4, pine: 1, pole: 1.2, shop: 0.3, shrineGate: 0.15 },
    weather: ['clear', 'clear', 'petals', 'petals', 'cloudy'], ambient: 'birds', mood: 0, fuji: true, layer: 'hills'
  },
  forest: {
    name: 'Misty Forest', road: 'Chuo Expressway',
    sky: [[150, 165, 170], [200, 205, 200]], far: [120, 135, 135], mid: [70, 95, 85], near: [40, 70, 55],
    grass: [[60, 100, 60], [55, 92, 56]], rumble: [[220, 220, 220], [70, 80, 75]],
    roadc: [[78, 82, 84], [74, 78, 80]], lane: [225, 225, 215], fog: [190, 200, 195], fogD: 1.0,
    sprites: { cedar: 7, pine: 2, lantern: 0.4, shrineGate: 0.25, rock: 0.5 },
    weather: ['fog', 'fog', 'cloudy', 'rain'], ambient: 'birds', mood: 2, layer: 'forest'
  },
  bamboo: {
    name: 'Bamboo Forest', road: 'Meishin Expressway',
    sky: [[130, 195, 220], [225, 240, 205]], far: [120, 160, 140], mid: [80, 140, 80], near: [60, 120, 60],
    grass: [[110, 160, 70], [100, 150, 64]], rumble: [[235, 235, 225], [60, 130, 70]],
    roadc: [[90, 92, 88], [86, 88, 84]], lane: [245, 240, 220], fog: [215, 235, 205], fogD: 0.5,
    sprites: { bamboo: 9, lantern: 0.6, house: 0.4, pole: 0.4 },
    weather: ['clear', 'clear', 'cloudy'], ambient: 'birds', mood: 1, layer: 'forest'
  },
  mountain: {
    name: 'Mountain Highway', road: 'Chuo Expressway',
    sky: [[80, 140, 220], [190, 215, 240]], far: [160, 170, 200], mid: [90, 110, 120], near: [60, 85, 80],
    grass: [[100, 130, 80], [92, 122, 74]], rumble: [[240, 240, 240], [210, 70, 60]],
    roadc: [[86, 86, 92], [82, 82, 88]], lane: [245, 245, 245], fog: [200, 215, 235], fogD: 0.45,
    sprites: { pine: 4, cedar: 2, rock: 1.5, snowPine: 0.6 },
    weather: ['clear', 'cloudy', 'clear', 'snow'], ambient: 'wind', mood: 2, fuji: true, layer: 'peaks', tunnels: true
  },
  coast: {
    name: 'Coastal Highway', road: 'Shin-Tomei Expressway',
    sky: [[70, 150, 230], [255, 200, 150]], far: [130, 150, 190], mid: [40, 110, 170], near: [230, 210, 160],
    grass: [[220, 205, 150], [210, 195, 142]], rumble: [[245, 245, 245], [40, 120, 200]],
    roadc: [[95, 95, 102], [90, 90, 98]], lane: [250, 250, 250], fog: [250, 215, 190], fogD: 0.4,
    sprites: { palmPine: 3, house: 1.5, lighthouse: 0.2, boat: 0.8, vending: 0.4, pole: 1, shop: 0.4 },
    weather: ['clear', 'clear', 'cloudy'], ambient: 'waves', mood: 1, layer: 'ocean', bridges: true
  },
  neon: {
    name: 'Neon Tokyo', road: 'Shuto Expressway',
    sky: [[20, 20, 60], [120, 60, 120]], far: [40, 40, 80], mid: [30, 30, 60], near: [25, 25, 45],
    grass: [[60, 60, 70], [56, 56, 66]], rumble: [[230, 230, 230], [240, 60, 140]],
    roadc: [[62, 62, 72], [58, 58, 68]], lane: [255, 240, 200], fog: [80, 50, 110], fogD: 0.5,
    sprites: { neonTower: 6, apartment: 2, shop: 2, billboard: 1.5, lamp: 2.5, vending: 1, pole: 1.2 },
    weather: ['clear', 'rain', 'cloudy'], ambient: 'city', mood: 3, layer: 'city', night: true
  },
  snow: {
    name: 'Snowy Hokkaido', road: 'Do-o Expressway',
    sky: [[150, 175, 210], [225, 230, 240]], far: [200, 210, 230], mid: [170, 185, 210], near: [230, 235, 245],
    grass: [[240, 244, 250], [228, 234, 244]], rumble: [[250, 250, 250], [200, 60, 60]],
    roadc: [[100, 104, 112], [96, 100, 108]], lane: [250, 250, 200], fog: [225, 232, 242], fogD: 0.8,
    sprites: { snowPine: 7, farmhouse: 0.6, lamp: 0.8, pole: 0.6 },
    weather: ['snow', 'snow', 'cloudy'], ambient: 'wind', mood: 4, layer: 'peaks'
  },
  rain: {
    name: 'Rainy Japan', road: 'Sanyo Expressway',
    sky: [[80, 90, 105], [130, 140, 150]], far: [90, 100, 110], mid: [65, 78, 80], near: [45, 60, 58],
    grass: [[60, 90, 65], [56, 84, 60]], rumble: [[200, 200, 205], [150, 60, 60]],
    roadc: [[55, 58, 66], [52, 55, 63]], lane: [220, 220, 210], fog: [120, 130, 140], fogD: 0.9,
    sprites: { cedar: 2.5, house: 2, shop: 1.6, apartment: 0.8, lamp: 1.6, vending: 0.7, pole: 2 },
    weather: ['rain', 'rain', 'rain'], ambient: 'rain', mood: 2, layer: 'hills', wet: true
  }
};

// Ten destinations. Distances are approximate road kilometres from Nagoya.
JLD.DESTINATIONS = [
  { id: 'fuji', name: 'Mount Fuji', jp: '富士山', lon: 138.73, lat: 35.36, km: 210, start: 6.5,
    desc: 'Japan\u2019s sacred peak, snow-capped above lakes and cherry trees. It turns pink as the sun goes down.',
    route: [['sakura', 0], ['coast', 0.35], ['mountain', 0.65]], via: [[137.7, 34.75], [138.4, 35.05]] },
  { id: 'kyoto', name: 'Kyoto', jp: '京都', lon: 135.77, lat: 35.01, km: 135, start: 15.5,
    desc: 'Old capital of temples, pagodas and maple-lined lanes, glowing at golden hour.',
    route: [['sakura', 0], ['bamboo', 0.45]], via: [[136.3, 35.3]] },
  { id: 'tokyo', name: 'Tokyo', jp: '東京', lon: 139.69, lat: 35.69, km: 345, start: 16.5,
    desc: 'A sea of neon, elevated expressways and a skyline that never sleeps.',
    route: [['coast', 0], ['rain', 0.4], ['neon', 0.75]], via: [[137.7, 34.75], [138.9, 35.1]] },
  { id: 'osaka', name: 'Osaka', jp: '大阪', lon: 135.50, lat: 34.69, km: 185, start: 14,
    desc: 'Castle walls in blossom, a lantern-lit moat and a city glowing behind it.',
    route: [['sakura', 0], ['rain', 0.4], ['neon', 0.75]], via: [[136.3, 35.3], [135.8, 34.9]] },
  { id: 'hakone', name: 'Hakone', jp: '箱根', lon: 139.02, lat: 35.23, km: 260, start: 9,
    desc: 'Hot springs, misty forest and a red torii gate standing in Lake Ashi.',
    route: [['coast', 0], ['forest', 0.45], ['mountain', 0.75]], via: [[137.7, 34.75], [138.6, 35.05]] },
  { id: 'kawaguchi', name: 'Lake Kawaguchi', jp: '河口湖', lon: 138.76, lat: 35.51, km: 250, start: 7,
    desc: 'Mount Fuji mirrored in still water, framed by red maples along the shore.',
    route: [['sakura', 0], ['mountain', 0.3], ['forest', 0.6], ['sakura', 0.85]], via: [[137.9, 35.4], [138.5, 35.6]] },
  { id: 'nara', name: 'Nara', jp: '奈良', lon: 135.80, lat: 34.69, km: 150, start: 10,
    desc: 'Gentle deer wander between great wooden temples and stone lanterns.',
    route: [['bamboo', 0], ['sakura', 0.4], ['forest', 0.75]], via: [[136.3, 34.8]] },
  { id: 'nikko', name: 'Nikko', jp: '日光', lon: 139.60, lat: 36.75, km: 470, start: 13,
    desc: 'Vermilion shrines and a sacred bridge deep in an ancient cedar forest.',
    route: [['sakura', 0], ['neon', 0.3], ['forest', 0.55], ['mountain', 0.8]], via: [[138.2, 35.9], [139.7, 35.9]] },
  { id: 'hokkaido', name: 'Hokkaido', jp: '北海道', lon: 141.35, lat: 43.06, km: 1340, start: 12,
    desc: 'The snowy north: silent white fields, frozen pines and a starry winter night.',
    route: [['mountain', 0], ['forest', 0.25], ['coast', 0.5], ['snow', 0.72]],
    via: [[138.2, 35.9], [139.9, 37.4], [140.9, 38.3], [140.7, 40.8], [140.7, 41.8]] },
  { id: 'hiroshima', name: 'Hiroshima', jp: '広島', lon: 132.46, lat: 34.39, km: 480, start: 13.5,
    desc: 'The floating torii of Miyajima rises from the sea as the sun sets.',
    route: [['sakura', 0], ['coast', 0.3], ['rain', 0.55], ['coast', 0.8]], via: [[135.5, 34.7], [134.0, 34.7]] }
];

// Six original vehicles (no real brands). Body profiles are side views in metres: [x from rear, height].
JLD.VEHICLES = [
  { id: 'kaze', name: 'Kaze GT', type: 'Sports coupe', unlock: null, len: 4.4, wid: 1.82, top: 1.24, wheel: 0.34,
    body: [[0, 0.32], [0, 0.72], [0.15, 0.8], [1.1, 0.82], [3.0, 0.78], [4.3, 0.62], [4.4, 0.5], [4.4, 0.3]],
    cabin: [[0.6, 0.8], [1.5, 1.22], [2.55, 1.24], [3.25, 0.8]], spoiler: true, engine: { f: 52, wave: 'sawtooth', top: 7.5 },
    speed: 190, accel: 9 },
  { id: 'hoshi', name: 'Hoshi 72', type: 'Classic coupe', unlock: { trips: 1 }, len: 4.3, wid: 1.66, top: 1.32, wheel: 0.31,
    body: [[0, 0.34], [0, 0.78], [1.0, 0.8], [3.0, 0.8], [4.25, 0.74], [4.3, 0.36]],
    cabin: [[0.9, 0.8], [1.55, 1.3], [2.6, 1.32], [3.15, 0.8]], chrome: true, engine: { f: 44, wave: 'square', top: 6 },
    speed: 165, accel: 6.5 },
  { id: 'tsubame', name: 'Tsubame Sedan', type: 'Modern sedan', unlock: null, len: 4.7, wid: 1.82, top: 1.45, wheel: 0.33,
    body: [[0, 0.36], [0, 0.88], [0.6, 0.95], [3.3, 0.92], [4.6, 0.72], [4.7, 0.4]],
    cabin: [[0.5, 0.94], [1.3, 1.43], [3.0, 1.45], [3.75, 0.92]], engine: { f: 40, wave: 'sawtooth', top: 6.5 },
    speed: 175, accel: 7 },
  { id: 'mame', name: 'Mame Kei', type: 'Kei car', unlock: null, len: 3.4, wid: 1.48, top: 1.68, wheel: 0.28,
    body: [[0, 0.3], [0, 0.9], [2.8, 0.9], [3.35, 0.78], [3.4, 0.32]],
    cabin: [[0.05, 0.9], [0.2, 1.66], [2.4, 1.68], [2.95, 0.9]], engine: { f: 62, wave: 'square', top: 8.5 },
    speed: 140, accel: 5.5 },
  { id: 'yama', name: 'Yama 4x4', type: 'SUV', unlock: { km: 300 }, len: 4.6, wid: 1.9, top: 1.82, wheel: 0.4,
    body: [[0, 0.5], [0, 1.1], [3.6, 1.08], [4.55, 0.96], [4.6, 0.5]],
    cabin: [[0.1, 1.08], [0.3, 1.78], [3.0, 1.82], [3.65, 1.08]], roofRack: true, engine: { f: 36, wave: 'sawtooth', top: 5.5 },
    speed: 165, accel: 6 },
  { id: 'kujira', name: 'Kujira Van', type: 'Classic van', unlock: { places: 3 }, len: 4.5, wid: 1.72, top: 1.98, wheel: 0.32,
    body: [[0, 0.36], [0, 1.0], [4.3, 1.0], [4.5, 0.85], [4.5, 0.38]],
    cabin: [[0.05, 1.0], [0.1, 1.96], [3.9, 1.98], [4.4, 1.02]], twoTone: true, chrome: true, engine: { f: 34, wave: 'square', top: 5 },
    speed: 135, accel: 4.8 }
];

JLD.PAINTS = ['#c8102e', '#f4f1ea', '#1b1d22', '#1d4e89', '#2f7d4f', '#f2b705', '#ff7a3d', '#8ec7d2', '#6b4c9a', '#b9babd'];
JLD.WHEELS = ['Spoke', 'Mesh', 'Deep dish'];
JLD.RIMS = ['#c9ccd1', '#2a2a2e', '#c8a24a'];
JLD.LIGHTS = [{ name: 'Warm', c: '#ffd98a' }, { name: 'White', c: '#f2f6ff' }, { name: 'Ice', c: '#a9d8ff' }];
JLD.INTERIORS = [{ name: 'Black', c: '#222226' }, { name: 'Tan', c: '#b98c5f' }, { name: 'Red', c: '#8e2430' }];

JLD.STATIONS = [
  { id: 'lofi', name: 'FM Sakura', tag: 'lo-fi highway' },
  { id: 'citypop', name: 'City Pop 84.7', tag: 'evening city pop' },
  { id: 'koto', name: 'Koto Breeze', tag: 'strings & wind' },
  { id: 'night', name: 'Night Drive', tag: 'slow synth' },
  { id: 'off', name: 'Radio off', tag: 'just the road' }
];

JLD.TRIP_LENGTHS = [
  { id: 'short', name: 'Short (about 5 min)', m: 9000 },
  { id: 'medium', name: 'Medium (about 12 min)', m: 21000 },
  { id: 'long', name: 'Long (about 25 min)', m: 42000 }
];

// The 3D look of each biome (colours 0-255). gr = ground, gt = ground tile, r0..r3 = distant range heights:
// [near wooded hills, middle hills, snowy alps, city skyline]; fuji = size of Mount Fuji on the horizon.
JLD.LOOK = {
  sakura:   { gr: [122, 164, 82], gr2: [92, 138, 70], skyT: [96, 128, 206], skyM: [214, 178, 214], skyH: [255, 206, 204], skyK: 0.55, fog: 0.00062, mist: 0.1, r0: 0.75, r1: 1, r2: 0.45, r3: 0, fuji: 0.8, city: 0, snow: 0, petal: 1, hill: [92, 132, 92], sat: 1.08, hi: [255, 226, 224], sh: [70, 52, 110], wind: 1 },
  forest:   { gr: [74, 108, 58], gr2: [52, 84, 50], skyT: [104, 146, 158], skyM: [168, 194, 190], skyH: [216, 226, 210], skyK: 0.7, fog: 0.0024, mist: 1, r0: 1.35, r1: 1.3, r2: 0, r3: 0, fuji: 0, city: 0, snow: 0, petal: 0, hill: [58, 98, 82], sat: 0.96, hi: [236, 246, 214], sh: [24, 62, 70], wind: 0.6 },
  bamboo:   { gr: [116, 154, 64], gr2: [88, 128, 54], skyT: [96, 166, 176], skyM: [178, 216, 178], skyH: [238, 244, 196], skyK: 0.6, fog: 0.0013, mist: 0.45, r0: 1, r1: 1, r2: 0, r3: 0, fuji: 0, city: 0, snow: 0, petal: 0, hill: [92, 140, 78], sat: 1.06, hi: [244, 255, 196], sh: [22, 74, 58], wind: 1.2 },
  mountain: { gr: [106, 134, 76], gr2: [84, 112, 68], skyT: [48, 104, 202], skyM: [138, 180, 230], skyH: [224, 226, 236], skyK: 0.35, fog: 0.0005, mist: 0.35, r0: 1, r1: 1.4, r2: 1.5, r3: 0, fuji: 1.35, city: 0, snow: 0, petal: 0, hill: [80, 112, 108], sat: 1.04, hi: [255, 236, 214], sh: [40, 58, 112], wind: 0.8 },
  coast:    { gr: [146, 160, 92], gr2: [204, 188, 138], skyT: [44, 126, 212], skyM: [132, 198, 232], skyH: [255, 226, 196], skyK: 0.5, fog: 0.00045, mist: 0, r0: 0.35, r1: 0.55, r2: 0.2, r3: 0, fuji: 0.75, city: 0, snow: 0, petal: 0, hill: [84, 124, 122], sat: 1.1, hi: [255, 232, 204], sh: [26, 74, 120], wind: 1.1 },
  neon:     { gr: [112, 112, 122], gr2: [92, 92, 104], skyT: [70, 104, 168], skyM: [160, 158, 194], skyH: [226, 186, 194], skyK: 0.4, fog: 0.0013, mist: 0.1, r0: 0, r1: 0, r2: 0, r3: 1.3, fuji: 0, city: 1, snow: 0, petal: 0, hill: [80, 80, 110], sat: 1.12, hi: [255, 210, 236], sh: [40, 22, 92], wind: 0.4 },
  snow:     { gr: [236, 243, 252], gr2: [206, 220, 242], skyT: [92, 134, 196], skyM: [176, 202, 232], skyH: [234, 238, 246], skyK: 0.6, fog: 0.0013, mist: 0.3, r0: 0.7, r1: 1, r2: 1.45, r3: 0, fuji: 0, city: 0, snow: 1, petal: 0, hill: [142, 166, 200], sat: 0.98, hi: [236, 244, 255], sh: [40, 70, 134], wind: 0.6 },
  rain:     { gr: [76, 112, 66], gr2: [60, 92, 60], skyT: [74, 92, 116], skyM: [124, 142, 160], skyH: [172, 184, 190], skyK: 0.8, fog: 0.0023, mist: 0.8, r0: 1.1, r1: 1.1, r2: 0, r3: 0.35, fuji: 0, city: 0.25, snow: 0, petal: 0, hill: [66, 92, 94], sat: 0.95, hi: [214, 232, 244], sh: [28, 50, 84], wind: 0.8 }
};