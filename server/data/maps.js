'use strict';
// Add a map = add an entry to MAPS. Rects are written for one quadrant and mirrored for fairness.
const W_ = (x, y, w, h) => ({ x, y, w, h, t: 'wall' });
const L_ = (x, y, w, h) => ({ x, y, w, h, t: 'low' });

function mirrorRects(W, H, rects) {
  const out = [], seen = new Set();
  const add = r => {
    const k = [r.x, r.y, r.w, r.h, r.t].join(',');
    if (!seen.has(k)) { seen.add(k); out.push(r); }
  };
  for (const r of rects) {
    add(r);
    add({ ...r, x: W - r.x - r.w });
    add({ ...r, y: H - r.y - r.h });
    add({ ...r, x: W - r.x - r.w, y: H - r.y - r.h });
  }
  return out;
}
function mirrorPts(W, H, pts) {
  const out = [], seen = new Set();
  const add = p => { const k = p.join(','); if (!seen.has(k)) { seen.add(k); out.push(p); } };
  for (const [x, y] of pts) { add([x, y]); add([W - x, y]); add([x, H - y]); add([W - x, H - y]); }
  return out;
}

const MAPS = {};

// ---------- EGG FACTORY ----------
(function () {
  const W = 1400, H = 900;
  const base = [
    // NW bunker with two doorways
    W_(120, 100, 260, 24), W_(120, 100, 24, 200), W_(120, 276, 100, 24), W_(290, 276, 90, 24),
    W_(356, 100, 24, 70), W_(356, 230, 24, 70),
    // L-shaped corridor wall
    W_(520, 180, 24, 200), W_(520, 180, 160, 24),
    // jumpable cover
    L_(400, 380, 60, 30), L_(640, 380, 50, 50), L_(250, 520, 70, 30)
  ];
  MAPS.factory = {
    id: 'factory', name: 'Egg Factory', W, H,
    walls: mirrorRects(W, H, base),
    spawns: [[60, 60], [1340, 60], [60, 840], [1340, 840], [700, 50], [700, 850], [50, 450], [1350, 450]],
    weaponSpots: mirrorPts(W, H, [[250, 190]]).concat([[700, 450], [700, 110], [700, 790]]),
    itemSpots: mirrorPts(W, H, [[450, 300], [280, 380]]).concat([[700, 330], [700, 570]]),
    decor: {
      pads: [{ x: 700, y: 450, r: 95, c: '#a45cff' }, { x: 700, y: 110, r: 40, c: '#ffcb2f' }, { x: 700, y: 790, r: 40, c: '#38e07b' }],
      neon: [{ x1: 40, y1: 40, x2: 1360, y2: 40, c: '#a45cff' }, { x1: 40, y1: 860, x2: 1360, y2: 860, c: '#3b9dff' },
             { x1: 40, y1: 40, x2: 40, y2: 860, c: '#38e07b' }, { x1: 1360, y1: 40, x2: 1360, y2: 860, c: '#ffcb2f' }],
      graffiti: [
        { x: 700, y: 640, text: 'CRACK IT', s: 54, rot: -0.04, c: '#ffcb2f' },
        { x: 260, y: 440, text: 'MAD EGGS', s: 40, rot: -0.12, c: '#a45cff' },
        { x: 1140, y: 470, text: 'NO REFUNDS', s: 34, rot: 0.1, c: '#38e07b' },
        { x: 700, y: 250, text: 'SUNNY SIDE UP', s: 30, rot: 0.02, c: '#3b9dff' },
        { x: 190, y: 740, text: 'OMELETTE ZONE', s: 28, rot: 0.06, c: '#ff6bd6' }
      ],
      logos: [{ x: 700, y: 450, r: 60 }, { x: 200, y: 200, r: 34 }, { x: 1200, y: 700, r: 34 }]
    }
  };
})();

// ---------- NEON ALLEY ----------
(function () {
  const W = 1500, H = 760;
  const base = [
    W_(160, 150, 260, 24), W_(160, 150, 24, 140),
    W_(520, 90, 24, 150), W_(520, 330, 130, 24),
    L_(600, 200, 60, 30), L_(340, 420, 70, 30), L_(250, 300, 50, 50)
  ];
  const walls = mirrorRects(W, H, base);
  walls.push(W_(690, 340, 120, 80)); // central block
  MAPS.alley = {
    id: 'alley', name: 'Neon Alley', W, H, walls,
    spawns: [[70, 70], [1430, 70], [70, 690], [1430, 690], [750, 60], [750, 700], [60, 380], [1440, 380]],
    weaponSpots: mirrorPts(W, H, [[250, 230]]).concat([[750, 250], [750, 510]]),
    itemSpots: mirrorPts(W, H, [[450, 380], [600, 120], [380, 230]]),
    decor: {
      pads: [{ x: 750, y: 380, r: 120, c: '#3b9dff' }],
      neon: [{ x1: 40, y1: 40, x2: 1460, y2: 40, c: '#ff6bd6' }, { x1: 40, y1: 720, x2: 1460, y2: 720, c: '#38e07b' },
             { x1: 40, y1: 40, x2: 40, y2: 720, c: '#ffcb2f' }, { x1: 1460, y1: 40, x2: 1460, y2: 720, c: '#a45cff' }],
      graffiti: [
        { x: 750, y: 600, text: 'ALLEY OOP', s: 52, rot: -0.03, c: '#3b9dff' },
        { x: 300, y: 560, text: 'LAWRENCE WAS HERE', s: 26, rot: 0.08, c: '#3b9dff' },
        { x: 1200, y: 200, text: 'BULALA WAS LOUDER', s: 26, rot: -0.08, c: '#a45cff' },
        { x: 750, y: 170, text: 'EGG-CELLENT', s: 34, rot: 0.03, c: '#ffcb2f' }
      ],
      logos: [{ x: 750, y: 380, r: 50 }, { x: 150, y: 600, r: 30 }, { x: 1350, y: 160, r: 30 }]
    }
  };
})();

// ---------- EGG YARD (outdoor: open sky, abandoned cars, ruined buildings, perimeter fence) ----------
// Extra fields on a rect: c = colour, m = material ('brick' | 'concrete' | 'plaster' | 'crate'), car = vehicle kind ('car' | 'bus')
(function () {
  const W = 1600, H = 1000;
  const wall = (x, y, w, h, c, m) => ({ x, y, w, h, t: 'wall', c, m });
  const crate = (x, y, w, h) => ({ x, y, w, h, t: 'low', c: '#a9793f', m: 'crate' });
  const car = (x, y, w, h, c) => ({ x, y, w, h, t: 'low', c, car: 'car' });
  const BRICK = '#9c4a3a', CONC = '#8d8a84', PLASTER = '#d8c79a';
  const base = [
    // ruined house (door south, window gap east)
    wall(140, 110, 250, 22, BRICK, 'brick'), wall(140, 110, 22, 180, BRICK, 'brick'),
    wall(368, 110, 22, 60, BRICK, 'brick'), wall(368, 232, 22, 58, BRICK, 'brick'),
    wall(140, 268, 90, 22, BRICK, 'brick'), wall(312, 268, 78, 22, BRICK, 'brick'),
    // collapsed garage corner
    wall(560, 170, 22, 170, CONC, 'concrete'), wall(560, 170, 160, 22, CONC, 'concrete'),
    wall(440, 60, 100, 22, CONC, 'concrete'),
    // abandoned school bus on the road (solid, too tall to jump)
    { x: 330, y: 440, w: 190, h: 52, t: 'wall', c: '#e0a020', car: 'bus' },
    // rusting cars (jumpable cover) and crates
    car(150, 395, 50, 100, '#b3322d'), car(600, 395, 104, 48, '#3f8f4a'), car(640, 270, 48, 92, '#2f6fb5'), car(250, 330, 90, 46, '#d9b21f'),
    crate(440, 200, 40, 40), crate(445, 255, 40, 40)
  ];
  const walls = mirrorRects(W, H, base);
  // gas-station kiosk in the middle (door gaps on north and south) + canopy posts
  const kiosk = [
    wall(730, 440, 44, 20, PLASTER, 'plaster'), wall(826, 440, 44, 20, PLASTER, 'plaster'),
    wall(730, 540, 44, 20, PLASTER, 'plaster'), wall(826, 540, 44, 20, PLASTER, 'plaster'),
    wall(730, 440, 20, 120, PLASTER, 'plaster'), wall(850, 440, 20, 120, PLASTER, 'plaster'),
    wall(676, 372, 26, 26, CONC, 'concrete'), wall(898, 372, 26, 26, CONC, 'concrete'),
    wall(676, 602, 26, 26, CONC, 'concrete'), wall(898, 602, 26, 26, CONC, 'concrete')
  ];
  kiosk.forEach(r => walls.push(r));
  MAPS.yard = {
    id: 'yard', name: 'Egg Yard', W, H, walls,
    spawns: [[70, 70], [1530, 70], [70, 930], [1530, 930], [800, 60], [800, 940], [60, 500], [1540, 500]],
    weaponSpots: mirrorPts(W, H, [[265, 200]]).concat([[800, 500], [640, 500], [960, 500], [800, 170], [800, 830]]),
    itemSpots: mirrorPts(W, H, [[450, 330], [100, 250], [620, 110]]).concat([[800, 330], [800, 670]]),
    decor: {
      theme: 'outdoor', fence: true,
      canopy: { x: 676, y: 372, w: 248, h: 256, z: 112 }, // gas-station roof over the four concrete posts
      roads: [{ x: 0, y: 440, w: W, h: 120 }],
      paths: [{ x1: 800, y1: 0, x2: 800, y2: 440, w: 90 }, { x1: 800, y1: 560, x2: 800, y2: H, w: 90 }],
      pads: [], neon: [],
      graffiti: [
        { x: 800, y: 700, text: 'EGG YARD', s: 54, rot: 0, c: '#ffcb2f' },
        { x: 300, y: 740, text: 'NO PARKING', s: 26, rot: -0.05, c: '#ffffff' },
        { x: 1300, y: 260, text: 'NO PARKING', s: 26, rot: 0.05, c: '#ffffff' }
      ],
      logos: [{ x: 560, y: 500, r: 34 }, { x: 1040, y: 500, r: 34 }]
    }
  };
})();

// ---------- DOWNTOWN DISTRICT (city: big open streets, enterable shops, towers, parks, EggDonalds in the middle) ----------
// Extra rect fields: h3 = 3D height, solid = tower block, m = material ('brick' | 'plaster' | 'concrete' | 'trunk' | 'post' | ...), car = 'car' | 'bus'
(function () {
  const W = 3200, H = 2000, RW = 150, T = 18, DW = 64;
  const COLX = [0, 670, 1340, 2010, 2680], ROWY = [0, 717, 1433], BW = 520, BH = [567, 566, 567];
  const walls = [], shells = [];
  let seed = 20261212; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wall = (x, y, w, h, c, m, h3, extra) => walls.push(Object.assign({ x, y, w, h, t: 'wall', c, m, h3 }, extra || {}));
  const low = (x, y, w, h, c, m, h3) => walls.push({ x, y, w, h, t: 'low', c, m, h3 });
  const car = (x, y, w, h, c) => walls.push({ x, y, w, h, t: 'low', c, car: 'car' });
  const bus = (x, y, w, h, c) => walls.push({ x, y, w, h, t: 'wall', c, car: 'bus' });
  const crate = (x, y, w, h) => low(x, y, w, h, '#a9793f', 'crate', 26);
  // an open building: four walls with door gaps. doors = [['s', 0.5], ['e', 0.3]] (side, fraction along that side)
  function shell(x, y, w, h, c, m, h3, doors, loot) {
    const gaps = { n: [], s: [], w: [], e: [] };
    (doors || []).forEach(d => gaps[d[0]].push(d[1]));
    const side = (key, len, put) => {
      const g = gaps[key].map(f => f * len).sort((a, b) => a - b); let at = 0;
      g.forEach(cn => { if (cn - DW / 2 - at > 6) put(at, cn - DW / 2 - at); at = cn + DW / 2; });
      if (len - at > 6) put(at, len - at);
    };
    side('n', w, (a, l) => wall(x + a, y, l, T, c, m, h3)); side('s', w, (a, l) => wall(x + a, y + h - T, l, T, c, m, h3));
    side('w', h, (a, l) => wall(x, y + a, T, l, c, m, h3)); side('e', h, (a, l) => wall(x + w - T, y + a, T, l, c, m, h3));
    shells.push({ x: x + w / 2, y: y + h / 2, w, h, loot: !!loot });
  }
  const tower = (x, y, w, h, c, h3) => wall(x, y, w, h, c, 'brick', h3, { solid: true });
  const BRICK = '#b5523f', BRICK2 = '#9c4a3a', PL1 = '#f2e3b8', PL2 = '#cfe6ee', PL3 = '#f0c9c9', PL4 = '#d5ead0', CONC = '#a8a6a0', RED = '#d6342a';
  const kinds = [['build', 'tower', 'park', 'build', 'tower'], ['plaza', 'build', 'food', 'gas', 'build'], ['park', 'tower', 'build', 'plaza', 'build']];
  const blocks = [], signs = [], trees = [], lamps = [];
  const sign = (text, x, y, w, h, z, face, bg, fg, extra) => signs.push(Object.assign({ text, x, y, w, h, z, face, bg, fg }, extra || {}));
  const billboard = (text, t2, cx, y, face, bg, fg, w) => {
    w = w || 190; wall(cx - w / 2 - 4, y - 7, 14, 14, '#555b66', 'post', 150); wall(cx + w / 2 - 10, y - 7, 14, 14, '#555b66', 'post', 150);
    sign(text, cx, y, w, 66, 112, face, bg, fg, { t2, both: true, frame: true });
  };
  const TPL = ['A', 'B', 'C'];
  kinds.forEach((row, r) => row.forEach((k, c) => {
    const bx = COLX[c], by = ROWY[r], bh = BH[r], idx = r * 5 + c;
    blocks.push({ x: bx, y: by, w: BW, h: bh, k });
    const pal = [[BRICK, PL1, PL2], [PL3, BRICK2, PL4], [PL2, PL1, BRICK]][idx % 3];
    if (k === 'build') {
      const t = TPL[(c + r) % 3];
      if (t === 'A') {
        shell(bx + 50, by + 60, 200, 160, pal[0], 'brick', 96, [['s', 0.5], ['e', 0.5]], true);
        shell(bx + 300, by + 60, 170, 230, pal[1], 'plaster', 84, [['w', 0.5], ['s', 0.5]]);
        shell(bx + 70, by + 320, 240, 170, pal[2], 'plaster', 78, [['n', 0.5], ['e', 0.5]], true);
        shell(bx + 380, by + 380, 90, 90, CONC, 'concrete', 60, [['w', 0.5]]);
        crate(bx + 340, by + 330, 34, 34);
      } else if (t === 'B') {
        shell(bx + 30, by + 40, 460, 130, pal[0], 'brick', 100, [['s', 0.22], ['s', 0.78]], true);
        shell(bx + 40, by + 330, 200, 180, pal[1], 'plaster', 80, [['n', 0.5], ['e', 0.5]]);
        shell(bx + 300, by + 310, 180, 200, pal[2], 'plaster', 88, [['w', 0.5], ['n', 0.5]], true);
        crate(bx + 250, by + 240, 40, 40);
      } else {
        shell(bx + 40, by + 50, 440, 220, pal[0], 'concrete', 90, [['s', 0.2], ['s', 0.8], ['e', 0.5]], true);
        wall(bx + 170, by + 70, T, 110, pal[0], 'concrete', 90);
        shell(bx + 60, by + 350, 160, 150, pal[1], 'plaster', 74, [['n', 0.5]]);
        shell(bx + 300, by + 340, 170, 160, pal[2], 'brick', 82, [['w', 0.5], ['n', 0.5]], true);
      }
      car(bx + 70, by + 4, 92, 46, ['#d9b21f', '#2f6fb5', '#b3322d'][idx % 3]);
      car(bx + BW - 140, by + bh - 52, 92, 46, ['#3f8f4a', '#e8e8e8', '#d9772b'][idx % 3]);
    } else if (k === 'tower') {
      tower(bx + 70, by + 70, 210, 210, idx % 2 ? BRICK : BRICK2, [380, 340, 360, 330][idx % 4]);
      shell(bx + 310, by + 90, 170, 130, pal[1], 'plaster', 78, [['w', 0.5], ['s', 0.5]], true);
      shell(bx + 80, by + 350, 200, 150, pal[2], 'plaster', 70, [['n', 0.5], ['e', 0.5]]);
      crate(bx + 340, by + 330, 36, 36); crate(bx + 380, by + 360, 36, 36);
      car(bx + BW - 140, by + bh - 54, 92, 46, '#2f6fb5');
    } else if (k === 'park') {
      for (let i = 0; i < 6; i++) low(bx + 90 + (i % 3) * 140, by + 120 + Math.floor(i / 3) * 280, 56, 16, '#8b5a2b', 'bench', 20);
      shell(bx + 200, by + bh / 2 - 55, 120, 110, '#e8e0cf', 'plaster', 66, [['n', 0.5], ['s', 0.5], ['e', 0.5], ['w', 0.5]], true);   // pavilion
      low(bx + 60, by + 60, 40, 40, '#6a9f3d', 'planter', 22); low(bx + BW - 100, by + bh - 100, 40, 40, '#6a9f3d', 'planter', 22);
    } else if (k === 'plaza') {
      low(bx + BW / 2 - 55, by + bh / 2 - 55, 110, 110, '#bfc4cc', 'fountain', 30);
      [[70, 70], [BW - 110, 70], [70, bh - 110], [BW - 110, bh - 110]].forEach(p => low(bx + p[0], by + p[1], 40, 40, '#6a9f3d', 'planter', 22));
      wall(bx + 60, by + bh / 2 - 22, 56, 44, '#f0c9c9', 'plaster', 70);           // vendor kiosk
      wall(bx + BW - 116, by + bh / 2 - 22, 56, 44, '#cfe6ee', 'plaster', 70);
      shells.push({ x: bx + BW / 2, y: by + bh / 2 + 130, w: 40, h: 40, loot: true });
    } else if (k === 'gas') {
      const cx = bx + 130, cy = by + 150;                                        // canopy over four posts
      [[cx, cy], [cx + 234, cy], [cx, cy + 224], [cx + 234, cy + 224]].forEach(p => wall(p[0], p[1], 26, 26, CONC, 'concrete', 112));
      [[cx + 60, cy + 60], [cx + 150, cy + 60], [cx + 60, cy + 150], [cx + 150, cy + 150]].forEach(p => low(p[0], p[1], 16, 34, RED, 'pump', 34));
      shell(bx + 330, by + 60, 140, 110, '#f2e3b8', 'plaster', 74, [['s', 0.5], ['w', 0.5]], true);
      bus(bx + 40, by + bh - 100, 190, 52, '#e0a020'); car(bx + 300, by + bh - 80, 92, 46, '#b3322d');
      shells.push({ x: cx + 130, y: cy + 112, w: 40, h: 40, loot: true });
    } else if (k === 'food') {
      shell(bx + 50, by + 143, 420, 280, '#f2e3b8', 'plaster', 100, [['n', 0.5], ['s', 0.5], ['e', 0.5], ['w', 0.5]], true);  // EggDonalds, centre of the map
      low(bx + 160, by + 270, 200, 30, '#d6342a', 'counter', 30);
      [[90, 190], [90, 350], [380, 190], [380, 350]].forEach(p => low(bx + p[0], by + p[1], 36, 36, '#f4efe2', 'booth', 26));
      car(bx + 40, by + 40, 92, 46, '#3f8f4a'); car(bx + 190, by + 40, 92, 46, '#d9b21f'); car(bx + 340, by + 40, 92, 46, '#2f6fb5');
      car(bx + 40, by + bh - 86, 92, 46, '#b3322d'); car(bx + 340, by + bh - 86, 92, 46, '#e8e8e8');
    }
  }));
  // ---- street furniture + signs ----
  const CX = i => COLX[i], RY = i => ROWY[i];
  // shop signs (awnings on a few)
  sign('CANDY', CX(0) + 150, RY(0) + 40 + 130, 150, 34, 56, 's', '#ff3f93', '#ffffff', { awning: true });
  sign('EGG BANK', CX(1) + 540, RY(0) + 40 + 130, 150, 34, 56, 's', '#1f4d8f', '#ffd24d');
  sign('OMELETTE DINER', CX(3) + 150, RY(0) + 40 + 130, 170, 34, 56, 's', '#d6342a', '#ffffff', { awning: true });
  sign('BAR', CX(0) + 150, RY(1) + 60 + 160, 100, 30, 52, 's', '#6a2fb5', '#ffe14d');
  sign('YOLK FM', CX(1) + 130, RY(1) + 60, 100, 28, 50, 'n', '#111111', '#3dff7a');
  sign('EGG-PRESS DELIVERY', CX(4) + 150, RY(1) + 60 + 160, 190, 30, 52, 's', '#2e7d32', '#ffffff');
  sign('GAS', CX(3) + 330 + 70, RY(1) + 60 + 110, 80, 28, 52, 's', '#d6342a', '#ffffff');
  sign('PIZZA PLANET', CX(2) + 150, RY(2) + 40 + 130, 170, 34, 56, 's', '#ff8a3d', '#ffffff', { awning: true });
  // EggDonalds: sign on the building, tall pylon billboard in the lot, golden egg on the roof
  sign('EGGDONALDS', 1600, 860, 230, 64, 76, 'n', '#d6342a', '#ffcb2f', { t2: 'OVER 1 BILLION CRACKED', frame: true });
  sign('DRIVE-THRU', 1810, 1000, 110, 30, 60, 'e', '#2b2f3a', '#ffcb2f');
  billboard('EGGDONALDS', 'I\u2019M LOVIN\u2019 IT', 1600, 747, 's', '#d6342a', '#ffcb2f', 210);
  // billboards on posts (readable from both sides)
  billboard('AYE SAM', 'THE GOLDEN EGG', 1265 - 90, 560, 's', '#1b1030', '#ffcb2f', 200);
  billboard('CRAZYSAM FIREWORKS', 'NOTHING EXPLODES BY ACCIDENT*', 1935 + 100, 1290, 'n', '#143d1f', '#3dff7a', 230);
  billboard('ZOOM ZOOM', 'CHAOS RACE: COMING SOON', 595 - 130, 700, 's', '#1a1a2e', '#ffe14d', 210);
  billboard('BULALAMAN\u2019S BAT SHOP', 'SMASH SHELLS DAILY', 2605 + 120, 700, 's', '#2b1450', '#c06bff', 230);
  billboard('LAWRENCE & CO', 'PLANS \u2022 PLOTS \u2022 PROFITS', 595 - 120, 1440, 'n', '#10284a', '#7fc4ff', 220);
  billboard('MAD EGGS', 'CRACK THE COMPETITION', 2605 - 110, 1440, 'n', '#0b0912', '#ffcb2f', 220);
  // ---- trees: lawns and parks, some of them solid trunks that give cover ----
  const inWall = (x, y, m) => walls.some(w => x > w.x - m && x < w.x + w.w + m && y > w.y - m && y < w.y + w.h + m);
  blocks.forEach(b => {
    if (b.k === 'plaza' || b.k === 'food' || b.k === 'gas') return;
    const n = b.k === 'park' ? 20 : 8;
    for (let i = 0, tries = 0; i < n && tries < 400; tries++) {
      const x = b.x + 34 + rnd() * (b.w - 68), y = b.y + 34 + rnd() * (b.h - 68);
      if (inWall(x, y, 30) || trees.some(t => Math.hypot(t[0] - x, t[1] - y) < 56)) continue;
      const s = 0.9 + rnd() * 0.5, solid = b.k === 'park' && rnd() < 0.55;
      trees.push([Math.round(x), Math.round(y), +s.toFixed(2), Math.floor(rnd() * 6)]);
      if (solid) wall(Math.round(x) - 6, Math.round(y) - 6, 12, 12, '#6b4a2b', 'trunk', 22);
      i++;
    }
  });
  // street lamps at every intersection corner
  COLX.slice(0, 4).forEach((cx, i) => ROWY.slice(0, 2).forEach((ry, j) => {
    const vx = COLX[i] + BW + RW / 2, hy = ROWY[j] + BH[j] + RW / 2;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(d => lamps.push([vx + d[0] * (RW / 2 + 6), hy + d[1] * (RW / 2 + 6)]));
  }));
  // ---- spawns, weapons, pickups ----
  const spawns = [[330, 642], [2870, 642], [330, 1358], [2870, 1358], [1600, 642], [1600, 1358], [595, 1000], [2605, 1000]];
  const weaponSpots = shells.filter(s => s.loot).map(s => [Math.round(s.x), Math.round(s.y)]);
  weaponSpots.push([1265, 1000], [1935, 1000]);
  const itemSpots = [
    [330, 300], [1000, 642], [1935, 642], [2870, 300], [330, 1700], [1000, 1358], [1935, 1358], [2870, 1700], [1265, 300], [1935, 300], [1265, 1700], [1935, 1700],
    [595, 450], [595, 1550], [2605, 450], [2605, 1550], [930, 1000], [2270, 1000], [1600, 560], [1600, 1440], [440, 1120], [2760, 1000]
  ];
  const vroads = [595, 1265, 1935, 2605].map(cx => ({ x: cx - RW / 2, y: 0, w: RW, h: H, v: true }));
  const hroads = [642, 1358].map(cy => ({ x: 0, y: cy - RW / 2, w: W, h: RW }));
  MAPS.downtown = {
    id: 'downtown', name: 'Downtown District', W, H, walls, spawns, weaponSpots, itemSpots,
    decor: {
      theme: 'city', fence: true, floorK: 0.8,
      roads: vroads.concat(hroads), blocks, signs, trees, lamps,
      canopy: { x: COLX[3] + 130, y: ROWY[1] + 150, w: 260, h: 250, z: 112 },
      landmark: { x: 1600, y: 1000, z: 100 },
      graffiti: [
        { x: 1000, y: 650, text: 'MAIN ST', s: 34, rot: 0, c: '#ffffff' }, { x: 2300, y: 1366, text: 'YOLK AVE', s: 34, rot: 0, c: '#ffffff' },
        { x: 600, y: 1000, text: 'OMELETTE RD', s: 30, rot: Math.PI / 2, c: '#ffffff' }, { x: 2600, y: 1000, text: 'SHELL ST', s: 30, rot: -Math.PI / 2, c: '#ffffff' },
        { x: 1600, y: 642, text: 'SLOW: EGGS CROSSING', s: 28, rot: 0, c: '#ffcb2f' }
      ]
    }
  };
})();

const MAP_LIST = Object.values(MAPS).map(m => ({ id: m.id, name: m.name }));
module.exports = { MAPS, MAP_LIST };
