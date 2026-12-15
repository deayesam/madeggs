'use strict';
/* MAD EGGS - 3D third-person view (visual layer only).
 * The server stays authoritative and 2D (x,y). World (x,y) maps to Three.js (x, 0, z=y).
 * Loaded after the main inline script, so it can use its globals: G, S, CH, PH, TEAM, RARITY, cv, cx, $, clamp, held, stickMove, angDiff.
 * If Three.js or WebGL is unavailable the game silently falls back to the classic 2D view.
 */
const V3 = (function () {
  let R = null, scene = null, cam = null, GEO = null, mapId = null;
  let ents = {}, pks = {}, fxm = new Map(), projPool = [], wellPool = [], dying = [], corpses = [], pool = [], lastT = 0, trailN = 0;
  const WALL_H = 120, LOW_H = 26, CAM_BACK = 118, CAM_SIDE = 30, CAM_H = 56;
  const ITEM_COL = { health: '#ff4d5e', shield: '#9ad0ff', speed: '#ffcb2f', damage: '#ff8a3d', charge: '#c06bff', mystery: '#fff7e0' };
  const camState = { t: 1 };

  function supported() {
    try {
      if (!window.THREE) return false;
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
    } catch (e) { return false; }
  }

  function makeGeo() {
    const T = THREE;
    return {
      leg: new T.BoxGeometry(7, 14, 8),
      torso: new T.CylinderGeometry(11, 12.5, 20, 12),
      band: new T.CylinderGeometry(12.8, 12.8, 3.2, 12),
      plate: new T.BoxGeometry(3, 11, 15),
      neck: new T.CylinderGeometry(7, 9, 6, 10),
      head: new T.SphereGeometry(1, 18, 14),
      eye: new T.BoxGeometry(2.6, 3.2, 5.4),
      pad: new T.SphereGeometry(5, 8, 6),
      pack: new T.BoxGeometry(6, 14, 13),
      gun: new T.BoxGeometry(24, 4.6, 4.6),
      barrel: new T.BoxGeometry(7, 3, 3),
      arm: new T.BoxGeometry(12, 5, 5),
      shadow: new T.CircleGeometry(16, 20),
      shield: new T.SphereGeometry(30, 16, 12),
      ice: new T.BoxGeometry(40, 58, 40),
      ring: new T.RingGeometry(21, 25, 28),
      bullet: new T.BoxGeometry(18, 3, 3),
      arrow: new T.BoxGeometry(36, 2.6, 2.6),
      ball: new T.SphereGeometry(1, 10, 8),
      octa: new T.OctahedronGeometry(8),
      pbox: new T.BoxGeometry(20, 6, 7),
      pring: new T.RingGeometry(12, 16, 24),
      unitRing: new T.RingGeometry(0.88, 1, 40),
      disc: new T.CircleGeometry(1, 36),
      bolt: new T.CylinderGeometry(5, 9, 520, 8)
    };
  }

  function init(canvas, G0) {
    const T = THREE;
    if (!GEO) GEO = makeGeo();
    if (!R) {
      R = new T.WebGLRenderer({ canvas: canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
      R.setClearColor(0x05030a, 1);
      cam = new T.PerspectiveCamera(64, 1.7, 4, 6000);
    }
    buildScene(G0);
    resize(innerWidth, innerHeight, Math.min(window.devicePixelRatio || 1, 2));
  }

  function disposeObj(o) {
    o.traverse(function (n) {
      if (n.geometry && n.geometry.userData && n.geometry.userData.own) n.geometry.dispose();
      if (n.material) { (Array.isArray(n.material) ? n.material : [n.material]).forEach(function (m) { if (m.map) m.map.dispose(); m.dispose(); }); }
    });
  }

  function clear() {
    if (!scene) return;
    while (scene.children.length) { const c = scene.children[0]; scene.remove(c); disposeObj(c); }
    ents = {}; pks = {}; fxm = new Map(); projPool = []; wellPool = []; dying = []; corpses = []; pool = []; lastT = 0;
  }

  function buildScene(G0) {
    const T = THREE, map = G0.map, W = map.W, H = map.H;
    clear();
    scene = scene || new T.Scene();
    if (map.decor && map.decor.theme === 'city') return buildCity(G0);
    if (map.decor && map.decor.theme === 'outdoor') return buildOutdoor(G0);
    scene.background = new T.Color(0x05030a);
    scene.fog = new T.Fog(0x0b0716, 520, 1700);
    scene.add(new T.AmbientLight(0x8a78b8, 0.95));
    const sun = new T.DirectionalLight(0xfff0dd, 0.85); sun.position.set(W * 0.3, 900, H * 0.1); scene.add(sun);
    scene.add(new T.HemisphereLight(0x9d7bff, 0x1a0f2a, 0.35));

    // floor from the pre-rendered 2D floor (graffiti, pads, neon already baked in)
    const tex = new T.CanvasTexture(G0.floor);
    tex.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy());
    const floor = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshLambertMaterial({ map: tex }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, H / 2);
    scene.add(floor);
    const ground = new T.Mesh(new T.PlaneGeometry(W * 4, H * 4), new T.MeshBasicMaterial({ color: 0x07040e }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, -1, H / 2);
    scene.add(ground);

    const accents = [0xa45cff, 0xffcb2f, 0x38e07b, 0x3b9dff];
    const addBox = function (x, y, w, h, hgt, color, edge) {
      const m = new T.Mesh(new T.BoxGeometry(w, hgt, h), new T.MeshLambertMaterial({ color: color }));
      m.position.set(x + w / 2, hgt / 2, y + h / 2); scene.add(m);
      const e = new T.LineSegments(new T.EdgesGeometry(m.geometry), new T.LineBasicMaterial({ color: edge }));
      e.position.copy(m.position); scene.add(e);
      return m;
    };
    map.walls.forEach(function (w) {
      if (w.t === 'low') addBox(w.x, w.y, w.w, w.h, LOW_H, 0x3a2f55, 0xffcb2f);
      else addBox(w.x, w.y, w.w, w.h, WALL_H, 0x251c3a, accents[(Math.floor(w.x / 200) + Math.floor(w.y / 200)) % 4]);
    });
    // arena boundary so the camera never sees the void
    const B = 60, bc = 0x1a1230, be = 0xa45cff;
    addBox(-B, -B, W + B * 2, B, 170, bc, be); addBox(-B, H, W + B * 2, B, 170, bc, be);
    addBox(-B, 0, B, H, 170, bc, be); addBox(W, 0, B, H, 170, bc, be);
  }

  function resize(cw, ch, dpr) {
    if (!R) return;
    R.setPixelRatio(Math.min(dpr || 1, 1.5));
    R.setSize(cw, ch, false);
    cam.aspect = cw / ch;
    cam.fov = ch > cw ? 76 : 62;
    cam.updateProjectionMatrix();
  }

  /* ---------- customisable egg: masks, tops, bottoms, shoes (see shared/cosmetics.js) ---------- */
  function lookSig(look, name) { return JSON.stringify(look) + '|' + String(name || '').trim().charAt(0).toUpperCase(); }

  function letterTexture(ch, hex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    x.clearRect(0, 0, 128, 128); x.fillStyle = hex; x.font = '900 104px Rubik, Impact, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(ch, 64, 70);
    return new THREE.CanvasTexture(c);
  }

  function makeEgg(look, name) {
    const T = THREE, M = MECOS, PI2 = Math.PI / 2;
    look = M.sanitizeLook(look);
    const g = new T.Group(), mats = [], root = new T.Group(); g.add(root);
    const accHex = new T.Color(CH[look.a].color).getHex();
    const gm = function (i) { return new T.Color(M.GARMENT[i]).getHex(); };
    const mk = function (hex, em) { const m = new T.MeshLambertMaterial({ color: hex, emissive: em == null ? 0x000000 : em, transparent: true, opacity: 1 }); mats.push(m); return m; };
    const mkB = function (hex, op) { const m = new T.MeshBasicMaterial({ color: hex, transparent: true, opacity: op }); m.userData.base = op; mats.push(m); return m; };
    const SHELL = 0xe9e4d6, BLACK = 0x15111f, WHITE = 0xffffff;
    const trim = mk(accHex, accHex), dark = mk(BLACK), shell = mk(SHELL), metal = mk(0xc9ccd6);
    const topC = gm(look.tc), botC = gm(look.bc), shoC = gm(look.sc);
    let cur = root;
    const add = function (geo, mat, x, y, z, rx, ry, rz, parent) {
      const m = new T.Mesh(geo, mat); m.position.set(x, y, z);
      if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
      (parent || cur).add(m); return m;
    };

    /* legs + bottoms + shoes (hip pivots so they can swing) */
    const legs = [];
    [-5, 5].forEach(function (z) {
      const lg = new T.Group(); lg.position.set(0, 14, z); root.add(lg); legs.push(lg);
      const bm = mk(botC);
      if (look.b === 'shorts') { add(gbox(7.8, 8, 8.8), bm, 0, -4, 0, 0, 0, 0, lg); add(gbox(5.2, 7, 5.6), shell, 0, -10.5, 0, 0, 0, 0, lg); }
      else {
        add(gbox(7, 14, 8), bm, 0, -7, 0, 0, 0, 0, lg);
        if (look.b === 'cargo') add(gbox(5, 5, 1.5), trim, 0, -5, z < 0 ? -4.6 : 4.6, 0, 0, 0, lg);
      }
      const sy = -11.6;
      if (look.s === 'boots') {
        add(gbox(12, 5, 9.4), mk(shoC), 2, sy, 0, 0, 0, 0, lg); add(gbox(7.6, 5.5, 8.6), mk(shoC), -0.2, sy + 3.2, 0, 0, 0, 0, lg);
        add(gbox(12.2, 1.3, 9.6), trim, 2, sy + 1.4, 0, 0, 0, 0, lg);
      } else if (look.s === 'sneakers') {
        add(gbox(12.6, 1.6, 9.8), mk(WHITE), 2, sy - 1.2, 0, 0, 0, 0, lg); add(gbox(11, 3.6, 8.8), mk(shoC), 1.6, sy + 0.8, 0, 0, 0, 0, lg);
        add(gbox(3.5, 2.8, 9), trim, 7.4, sy + 0.4, 0, 0, 0, 0, lg);
      } else if (look.s === 'match') {
        add(gbox(12, 5, 9.4), mk(topC), 2, sy, 0, 0, 0, 0, lg); add(gbox(7.6, 5.5, 8.6), mk(topC), -0.2, sy + 3.2, 0, 0, 0, 0, lg);
        add(gbox(12.2, 1.1, 9.6), mk(WHITE), 2, sy + 0.4, 0, 0, 0, 0, lg); add(gbox(12.2, 1.1, 9.6), trim, 2, sy + 2.2, 0, 0, 0, 0, lg);
      } else add(gbox(10.5, 3, 8.2), shell, 1.6, sy + 0.6, 0, 0, 0, 0, lg);
    });

    /* torso + tops (inside torsoG so the ragdoll can tumble it) */
    const torsoG = new T.Group(); torsoG.position.set(0, 24, 0); root.add(torsoG);
    const torsoIn = new T.Group(); torsoIn.position.set(0, -24, 0); torsoG.add(torsoIn);
    const headG = new T.Group(); headG.position.set(0, 46, 0); root.add(headG);
    const headIn = new T.Group(); headIn.position.set(0, -46, 0); headG.add(headIn);
    cur = torsoIn;
    const top = look.t, topMat = mk(topC);
    const torsoMat = top === 'armor' ? dark : topMat;
    const torso = add(gcyl(11, 12.5, 20, 12), torsoMat, 0, 24, 0);
    add(gcyl(7, 9, 6, 10), top === 'hoodie' ? topMat : dark, 0, 35, 0);
    const sleeveMat = (top === 'vest' || top === 'tshirt') ? shell : (top === 'tactical' || top === 'armor') ? dark : topMat;
    const arms = [];
    [-11.5, 11.5].forEach(function (z) {
      const ag = new T.Group(); ag.position.set(0, 31, z); root.add(ag); arms.push(ag);
      add(gbox(12, 5, 5), sleeveMat, 5, -3, 0, 0, 0, 0, ag);
      if (top === 'hoodie' || top === 'vest') add(gbox(2.6, 5.4, 5.4), trim, 10.6, -3, 0, 0, 0, 0, ag);
    });
    if (top === 'tactical') {
      add(gcyl(12.8, 12.8, 3.2, 12), trim, 0, 28, 0); add(gbox(2, 10, 14), trim, 11.6, 24, 0); add(gbox(6, 14, 13), dark, -11, 25, 0);
      [-12, 12].forEach(function (z) { add(gsph(5), dark, 0, 31, z); });
    } else if (top === 'hoodie') {
      const hood = add(gsph(1), topMat, -5, 38, 0); hood.scale.set(7, 8, 9);
      add(gtor(7.5, 1.8, 6.2832), topMat, 0, 35.5, 0, PI2, 0, 0);
      add(gcyl(12.9, 12.9, 2.6, 12), trim, 0, 16, 0);
      const L = String(name || '').trim().charAt(0).toUpperCase() || 'A';
      const lm = new T.MeshBasicMaterial({ map: letterTexture(L, CH[look.a].color), transparent: true }); lm.userData.base = 1; mats.push(lm);
      const plane = new T.Mesh(new T.PlaneGeometry(10, 10), lm); plane.geometry.userData.own = true;
      plane.position.set(-12.8, 25, 0); plane.rotation.y = -PI2; cur.add(plane);
    } else if (top === 'jacket') {
      add(gbox(1.6, 17, 9), mk(0xe8d9b0), 11.7, 23.5, 0);
      [-5.6, 5.6].forEach(function (z) { add(gbox(2, 9, 3.4), topMat, 11.5, 29, z, 0, 0, z < 0 ? 0.2 : -0.2); });
      add(gcyl(12.9, 12.9, 2.2, 12), mk(0x5a1a1a), 0, 15.5, 0);
    } else if (top === 'vest') {
      const wh = mk(WHITE);
      [29.5, 24.5].forEach(function (y, i) {
        const w = i ? 8 : 10;
        add(gbox(1.6, 2.6, w), wh, 11.7, y, -w * 0.4, 0.6, 0, 0); add(gbox(1.6, 2.6, w), wh, 11.7, y, w * 0.4, -0.6, 0, 0);
      });
      [18.5, 16].forEach(function (y) { add(gbox(1.8, 1.4, 13), trim, 11.8, y, 0); });
      const pad = add(gsph(1), dark, 0, 32, 12.5); pad.scale.set(7, 5.5, 7.5);
      add(gcyl(12.9, 12.9, 2.4, 12), trim, 0, 15.6, 0);
    } else if (top === 'armor') {
      [-12.5, 12.5].forEach(function (z) { const p = add(gsph(1), metal, 0, 32, z); p.scale.set(7, 5.5, 7.5); });
      add(gbox(2.4, 13, 15), mk(0x4a4562), 11.8, 25, 0); add(gcyl(12.9, 12.9, 2.4, 12), trim, 0, 15.6, 0);
    } else add(gtor(7.2, 1.2, 6.2832), topMat, 0, 35, 0, PI2, 0, 0);

    /* head + masks (inside headG) */
    cur = headIn;
    const headCol = { skull: 0xf3f0e6, webhero: 0xc62828, monkey: 0x8a4b22, clown: 0xf8f8f8 }[look.m] || SHELL;
    const head = add(gsph(1), mk(headCol), 0, 46, 0); head.scale.set(12, 15, 12);
    let headMesh = head;
    const onHead = function (z, y) { const v = 1 - (z / 12) * (z / 12) - ((y - 46) / 15) * ((y - 46) / 15); return v > 0.02 ? 12 * Math.sqrt(v) : null; };
    // place a piece on the face surface: pivot yawed to the surface normal, piece tilted by rx/rz inside it
    const fb = function (geo, mat, z, y, lift, rx, rz) {
      const x = onHead(z, y); if (x == null) return null;
      const pv = new T.Group(); pv.position.set(x, y, z); pv.rotation.y = -Math.atan2(z, x); cur.add(pv);
      const m = new T.Mesh(geo, mat); m.position.x = lift == null ? 0.4 : lift; if (rx || rz) m.rotation.set(rx || 0, 0, rz || 0); pv.add(m); return m;
    };
    const lines = function (pts, hex) {
      const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); lg.userData.own = true;
      cur.add(new T.LineSegments(lg, new T.LineBasicMaterial({ color: hex })));
    };
    const slit = function (mat, zs, y, rxv) { zs.forEach(function (z) { fb(gbox(2.4, 1.8, 6), mat, z, y, 0.8, z < 0 ? rxv : -rxv); }); };
    const seriousMask = function () {
      [-8, -4, 0, 4, 8].forEach(function (z) { fb(gbox(2.4, 9.5, 4.6), dark, z, 40, 0.8); });
      const beak = fb(gcone(3.2, 8, 4), metal, 0, 41, 3.5, 0, -PI2);
      void beak;
      [-4.6, 4.6].forEach(function (z) { fb(gbox(1.2, 1.8, 5.6), trim, z, 48.6, 0.8, z < 0 ? 0.3 : -0.3); fb(gbox(1.6, 1.2, 7), dark, z, 51.4, 0.9, z < 0 ? -0.28 : 0.28); });
    };
    switch (look.m) {
      case 'scary': {
        const red = mk(0xff2a2a, 0xff2a2a), mouth = mk(0x100008), tooth = mk(WHITE);
        slit(red, [-5, 5], 49, 0.5);
        for (let z = -8; z <= 8; z += 2) fb(gbox(1, 4.4, 2.2), mouth, z, 38.5, 0.5);
        for (let i = 0; i < 7; i++) { const z = -7.5 + i * 2.5; fb(gbox(1.4, 1.7, 1.4), tooth, z, i % 2 ? 40.6 : 36.6, 0.9); }
        break;
      }
      case 'funny': {
        const w = mk(WHITE), b = mk(0x0a0a14), sm = mk(0x2a1a1a);
        [-5.2, 5.2].forEach(function (z) { fb(gsph(3.6), w, z, 49, 1.6); fb(gsph(1.6), b, z * 0.75, 48.2, 4.9); });
        fb(gsph(2.4), mk(0xff9a8a), 0, 44.5, 1.6);
        for (let z = -7; z <= 7; z += 2) fb(gbox(0.9, 1.1, 2.4), sm, z, 38.5 + 0.09 * z * z, 0.2);
        fb(gbox(0.9, 3, 2.4), w, -1.2, 36.6, 0.6); fb(gbox(0.9, 3, 2.4), w, 1.2, 36.6, 0.6);
        break;
      }
      case 'clown': {
        const red = mk(0xe02020), blue = mk(0x2a6bff, 0x102a66);
        fb(gsph(3.4), red, 0, 44, 2);
        [-5.4, 5.4].forEach(function (z) { fb(gbox(0.9, 4, 4), blue, z, 49, 0.3, 0.785); });
        for (let z = -7.5; z <= 7.5; z += 1.9) fb(gbox(1, 1.6, 2.2), red, z, 38.5 + 0.1 * z * z, 0.3);
        [[-2, 56, -9, 0xff7a1a], [-2, 56, 9, 0xff7a1a], [-3, 50, -12.4, 0x35d070], [-3, 50, 12.4, 0x35d070]].forEach(function (h) { const s = add(gsph(5), mk(h[3], h[3] & 0x3f3f3f), h[0], h[1], h[2]); s.scale.set(1, 1, 1); });
        add(gtor(8.5, 2, 6.2832), mk(0xff5ee1), 0, 36.5, 0, PI2, 0, 0);
        break;
      }
      case 'serious': { slit(trim, [], 0, 0); seriousMask(); break; }
      case 'webhero': {
        const w = mk(WHITE, 0x888888), out = mk(0x0a0a10), pts = [];
        const pt = function (a, r) { const z = Math.cos(a) * r * 10, y = 46 + Math.sin(a) * r * 13, x = onHead(z, y); return x == null ? null : [x + 0.25, y, z]; };
        for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.2, p0 = pt(a, 0.12), p1 = pt(a, 0.98); if (p0 && p1) pts.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]); }
        [0.4, 0.7, 0.95].forEach(function (r) { for (let k = 0; k < 16; k++) { const p0 = pt(k * Math.PI / 8, r), p1 = pt((k + 1) * Math.PI / 8, r); if (p0 && p1) pts.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]); } });
        lines(pts, 0x0a0a10);
        [-5.6, 5.6].forEach(function (z) { const rx = z < 0 ? 0.55 : -0.55; fb(gbox(1.0, 6.2, 8.2), out, z, 48.5, 0.5, rx); fb(gbox(1.4, 5.2, 7), w, z, 48.5, 0.7, rx); });
        break;
      }
      case 'skull': {
        const blk = mk(0x0a0a10), tooth = mk(0xfffdf0), glow = mk(accHex, accHex);
        [-5, 5].forEach(function (z) { fb(gbox(1.6, 5, 5), blk, z, 48.4, 0.5); fb(gsph(1.2), glow, z, 48.2, 1); });
        fb(gbox(1.2, 2.6, 2), blk, 0, 43.6, 0.5);
        [-6, -3, 0, 3, 6].forEach(function (z) { fb(gbox(1.4, 3.4, 3), tooth, z, 37.8, 0.3); });
        [-4.5, -1.5, 1.5, 4.5].forEach(function (z) { fb(gbox(1.6, 3.6, 0.4), blk, z, 37.8, 0.4); });
        break;
      }
      case 'shadow': {
        head.visible = false;
        const hood = add(gbox(23, 31, 21), mk(BLACK), 0, 45, 0); headMesh = hood;
        add(gbox(19, 5, 20), dark, -1, 61.5, 0, 0, 0, 0.06);
        const ye = mk(0xffd21f, 0xffb800), re = mk(0xff2a2a, 0xff1a1a), we = mk(WHITE, 0xaaaaaa);
        add(gbox(1.4, 3.8, 4.6), ye, 11.9, 47, 5.2); add(gbox(1.4, 3.8, 1.2), we, 11.9, 47, 8.0);
        add(gbox(1.4, 3.8, 4.6), ye, 11.9, 47, -5.4);
        add(gbox(1.4, 2.4, 2.4), re, 11.9, 51.2, -6.2); add(gbox(1.4, 2.4, 2.4), re, 11.9, 43, -6.2); add(gbox(1.4, 3, 2.4), re, 11.9, 47, -9.4);
        break;
      }
      case 'monkey': {
        const pale = mk(0xf0d8d2), navy = mk(0x0a0e2a), brown = mk(0x5c2f12), cream = mk(0xe8d9b0), patch = mk(0xb36a2e);
        [-5.3, 5.3].forEach(function (z) { fb(gsph(4.3), pale, z, 48.6, 1.2); fb(gsph(1.9), navy, z * 0.8, 48, 4.8); add(gsph(3.6), brown, 0, 47, z < 0 ? -12.6 : 12.6); });
        fb(gsph(2.2), brown, 0, 44.5, 1.4);
        const mz = fb(gsph(1), cream, 0, 40.2, 0.4); if (mz) mz.scale.set(3, 4, 7);
        for (let i = 0; i < 12; i++) { const z = ((i * 37) % 17) - 8, y = 40 + ((i * 53) % 20); fb(gbox(0.8, 2.6, 2.6), patch, z, y, 0.2); }
        break;
      }
      case 'spiky': {
        seriousMask();
        const hair = mk(0xb04dff, 0x5a1fa0);
        for (let i = 0; i < 9; i++) {
          const a = i / 9 * Math.PI * 2, tall = i === 0 ? 1.4 : 1, d = new T.Vector3(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize();
          const s = add(gcone(3.4, 16 * tall, 5), hair, Math.cos(a) * 5.5 + d.x * 8 * tall, 56.5 + d.y * 8 * tall, Math.sin(a) * 5.5 + d.z * 8 * tall);
          s.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d);
        }
        break;
      }
      default: { // cracked classic
        slit(trim, [], 0, 0);
        [-5.4, 5.4].forEach(function (z, i) { add(gbox(2.6, 3.2, 5.4), trim, 10.4, 48, z, i ? -0.38 : 0.38, 0, 0); });
        const pts = []; let prev = null;
        for (let i = 0; i <= 8; i++) { const z = -8 + i * 2, y = i % 2 ? 38.5 : 41.5, x = onHead(z, y); if (x == null) continue; const p = [x * 1.015, y, z]; if (prev) pts.push(prev[0], prev[1], prev[2], p[0], p[1], p[2]); prev = p; }
        [[-3, 56, 4, 51], [3, 55, 7, 50], [6, 52, -2, 45]].forEach(function (c) { const x1 = onHead(c[0], c[1]), x2 = onHead(c[2], c[3]); if (x1 != null && x2 != null) pts.push(x1, c[1], c[0], x2, c[3], c[2]); });
        lines(pts, 0x14101a);
      }
    }

    cur = root;
    /* weapon mount */
    const gun = new T.Group(); gun.position.set(13, 25, 11); root.add(gun);
    /* ground bits */
    const shadow = new T.Mesh(GEO.shadow, mkB(0x000000, 0.35)); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.6; g.add(shadow);
    const ringMat = mkB(0xffffff, 0.8);
    const ring = new T.Mesh(GEO.ring, ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 1.2; ring.visible = false; g.add(ring);
    const shield = new T.Mesh(GEO.shield, mkB(0x9ad0ff, 0.22)); shield.position.y = 26; shield.visible = false; g.add(shield);
    const ice = new T.Mesh(GEO.ice, mkB(0xaee8ff, 0.45)); ice.position.y = 29; ice.visible = false; g.add(ice);
    return { g: g, root: root, legs: legs, mats: mats, head: headMesh, torso: torso, ring: ring, ringMat: ringMat, shield: shield, ice: ice,
      sig: lookSig(look, name), last: null, lastT: 0, phase: 0, lift: 0, flash: 0, alpha: 1, gun: gun, wid: null,
      arms: arms, recoil: 0, flinch: 0, sq: 0, slash: 0, wasAir: false, born: 0, dying: 0, torsoG: torsoG, headG: headG, rag: null,
      restT: [torsoG, headG, arms[0], arms[1], legs[0], legs[1]].map(function (o) { return { o: o, p: o.position.clone(), q: o.quaternion.clone() }; }) };
  }

  /* ---------- weapon models (every weapon has its own silhouette + accent colour) ---------- */
  const GC = {};
  function gbox(w, h, d) { const k = 'b' + w + '_' + h + '_' + d; return GC[k] || (GC[k] = new THREE.BoxGeometry(w, h, d)); }
  function gcyl(rt, rb, h, sg) { const k = 'c' + rt + '_' + rb + '_' + h + '_' + sg; return GC[k] || (GC[k] = new THREE.CylinderGeometry(rt, rb, h, sg || 10)); }
  function gsph(r) { const k = 's' + r; return GC[k] || (GC[k] = new THREE.SphereGeometry(r, 12, 10)); }
  function gcone(r, h, sg) { const k = 'k' + r + '_' + h + '_' + sg; return GC[k] || (GC[k] = new THREE.ConeGeometry(r, h, sg || 6)); }
  function gtor(r, t, arc) { const k = 't' + r + '_' + t + '_' + arc; return GC[k] || (GC[k] = new THREE.TorusGeometry(r, t, 6, 22, arc)); }
  const WCOL = { pistol: 0xffe36b, rifle: 0x3dff7a, scatter: 0xff9f43, plasma: 0xff5ee1, hammer: 0x3da5ff, blades: 0x7ff0ff, bow: 0x7fffd4, grenade: 0xffd24d, omelette: 0xffcf33 };

  function makeWeapon(id) {
    const T = THREE, g = new T.Group(), col = WCOL[id] || 0xffffff, PI2 = Math.PI / 2;
    const dark = function () { return new T.MeshLambertMaterial({ color: 0x1a1626 }); };
    const metal = function () { return new T.MeshLambertMaterial({ color: 0x4a4562 }); };
    const glow = function (c) { const v = c == null ? col : c; return new T.MeshLambertMaterial({ color: v, emissive: v }); };
    const add = function (geo, mat, x, y, z, rx, ry, rz) {
      const m = new T.Mesh(geo, mat); m.position.set(x, y, z);
      if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
      g.add(m); return m;
    };
    switch (id) {
      case 'none': break;
      case 'rifle':
        add(gbox(28, 5, 4.6), metal(), 4, 0, 0); add(gbox(10, 7, 4), dark(), -14, -1.5, 0); add(gbox(12, 6, 5), dark(), 14, 0, 0);
        add(gcyl(1.5, 1.5, 14, 8), dark(), 23, 1, 0, 0, 0, PI2); add(gbox(5, 11, 4), dark(), 3, -7.5, 0, 0, 0, 0.15);
        add(gcyl(2.1, 2.1, 10, 10), dark(), 5, 5.5, 0, 0, 0, PI2); add(gcyl(2, 2, 0.8, 10), glow(), 10.4, 5.5, 0, 0, 0, PI2);
        add(gbox(12, 1, 4.8), glow(), 9, 2.8, 0); break;
      case 'scatter':
        add(gcyl(2.7, 2.7, 22, 10), metal(), 7, 1.5, -3, 0, 0, PI2); add(gcyl(2.7, 2.7, 22, 10), metal(), 7, 1.5, 3, 0, 0, PI2);
        add(gcyl(3, 3, 1.6, 10), glow(), 18.5, 1.5, -3, 0, 0, PI2); add(gcyl(3, 3, 1.6, 10), glow(), 18.5, 1.5, 3, 0, 0, PI2);
        add(gbox(10, 8, 6), dark(), -8, -2, 0, 0, 0, -0.15); add(gbox(8, 4.5, 9), glow(), 6, -2.8, 0); add(gbox(4, 4, 9), dark(), 0, 1, 0); break;
      case 'plasma':
        add(gcyl(5, 5, 26, 12), metal(), 3, 2, 0, 0, 0, PI2); add(gcyl(6, 6, 4, 12), dark(), -10, 2, 0, 0, 0, PI2);
        add(gtor(5.8, 1, 6.2832), glow(), -2, 2, 0, 0, PI2, 0); add(gtor(5.8, 1, 6.2832), glow(), 8, 2, 0, 0, PI2, 0);
        add(gsph(7), glow(), 19, 2, 0); add(gbox(5, 9, 4), dark(), -4, -6, 0); break;
      case 'hammer':
        add(gcyl(1.8, 1.8, 38, 8), new T.MeshLambertMaterial({ color: 0x4a3426 }), 0, 0, 0, 0, 0, PI2);
        add(gbox(12, 15, 11), metal(), 19, 0, 0); add(gbox(10, 10, 1.2), glow(), 19, 0, 5.7); add(gbox(10, 10, 1.2), glow(), 19, 0, -5.7);
        add(gbox(2, 4, 2), glow(), 19, 9.5, 0); add(gbox(2, 4, 2), glow(), 19, -9.5, 0); add(gbox(8, 2.6, 2.6), glow(), -12, 0, 0); break;
      case 'blades':
        [-6, 6].forEach(function (z, i) {
          const sp = i ? 0.14 : -0.14;
          add(gbox(26, 1.4, 5), new T.MeshLambertMaterial({ color: 0xcfe9ff, emissive: 0x335a66 }), 7, 0, z, 0, sp, 0);
          add(gbox(26, 0.6, 1), glow(), 7, 0.9, z, 0, sp, 0); add(gbox(7, 3, 3), dark(), -9, 0, z, 0, sp, 0); add(gbox(2, 4, 7), glow(), -5, 0, z, 0, sp, 0);
        }); break;
      case 'bow':
        add(gtor(15, 1.5, Math.PI), new T.MeshLambertMaterial({ color: 0x234d46, emissive: col, emissiveIntensity: 0.4 }), -4, 0, 0, 0, 0, -PI2);
        add(gbox(0.6, 30, 0.6), glow(), -4, 0, 0); add(gbox(26, 1, 1), new T.MeshLambertMaterial({ color: 0xeeeeee }), 5, 0, 0);
        add(gbox(4, 2.4, 2.4), glow(), 18.5, 0, 0); add(gbox(3, 8, 4), dark(), 11, 0, 0); break;
      case 'grenade':
        add(gcyl(4.2, 4.2, 22, 12), metal(), 5, 1, 0, 0, 0, PI2); add(gcyl(5.4, 5.4, 3, 12), glow(), 16.5, 1, 0, 0, 0, PI2);
        add(gcyl(6.5, 6.5, 8, 12), dark(), -1, -1, 0, 0, 0, PI2); add(gcyl(6.8, 6.8, 1.2, 12), glow(), -3.5, -1, 0, 0, 0, PI2); add(gcyl(6.8, 6.8, 1.2, 12), glow(), 1.5, -1, 0, 0, 0, PI2);
        add(gbox(5, 9, 4), dark(), -6, -7, 0); add(gbox(3, 3, 2), glow(), 9, 6, 0); break;
      case 'omelette': {
        const body = add(gsph(1), new T.MeshLambertMaterial({ color: 0xf0ead8, emissive: 0x5a4a10 }), 2, 0, 0); body.scale.set(14, 9.5, 9.5);
        [-3.6, 0, 3.6].forEach(function (z) { add(gcyl(1.8, 1.8, 12, 8), glow(), 16, 0, z, 0, 0, PI2); });
        add(gsph(3.4), glow(), 0, 9, 0); add(gbox(5, 8, 4), dark(), -6, -8, 0); add(gbox(8, 0.8, 0.8), dark(), 3, 4, 7.6, 0, 0, 0.5); break;
      }
      default: // pistol
        add(gbox(18, 5.5, 4.6), metal(), 3, 0, 0); add(gbox(5, 10, 4), dark(), -3, -6.5, 0, 0, 0, -0.2);
        add(gbox(4, 3, 3.2), glow(), 12.5, 0.6, 0); add(gbox(10, 1.2, 4.8), glow(), 2, 3.2, 0);
    }
    return g;
  }

  function setWeapon(e, id) {
    while (e.gun.children.length) { const c = e.gun.children[0]; e.gun.remove(c); disposeObj(c); }
    e.gun.add(makeWeapon(id || 'pistol')); e.wid = id;
  }

  /* ---------- menu / outfit previews: a slowly turning egg on the home screen ---------- */
  const previews = []; let pvLoop = 0;
  function preview(canvas, getSpec) {
    if (!supported() || !canvas) return false;
    try {
      const T = THREE; if (!GEO) GEO = makeGeo();
      const r = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
      r.setClearColor(0x000000, 0);
      const sc = new T.Scene(), cm = new T.PerspectiveCamera(32, 1, 1, 600);
      sc.add(new T.AmbientLight(0x9a88c8, 1.0));
      const d = new T.DirectionalLight(0xffffff, 0.9); d.position.set(60, 120, 100); sc.add(d);
      sc.add(new T.HemisphereLight(0xa45cff, 0x1a0f2a, 0.5));
      const glow = new T.Mesh(new T.CircleGeometry(36, 32), new T.MeshBasicMaterial({ color: 0xa45cff, transparent: true, opacity: 0.3 }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.2; sc.add(glow);
      previews.push({ canvas: canvas, r: r, sc: sc, cm: cm, getSpec: getSpec, egg: null, sig: '', w: 0, h: 0 });
      if (!pvLoop) pvLoop = requestAnimationFrame(pvTick);
      return true;
    } catch (e) { return false; }
  }
  function pvTick(now) {
    pvLoop = requestAnimationFrame(pvTick);
    for (let i = previews.length - 1; i >= 0; i--) {
      const p = previews[i];
      if (p.canvas.isConnected === false) { try { p.r.dispose(); } catch (x) { /* ok */ } previews.splice(i, 1); continue; }
    }
    for (let i = 0; i < previews.length; i++) {
      const p = previews[i], w = p.canvas.clientWidth, h = p.canvas.clientHeight;
      if (!w || !h) continue; // screen not visible
      if (w !== p.w || h !== p.h) {
        p.w = w; p.h = h; p.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        p.r.setSize(w, h, false); p.cm.aspect = w / h; p.cm.updateProjectionMatrix();
      }
      const spec = p.getSpec(), sg = lookSig(spec.look, spec.name);
      if (sg !== p.sig) {
        if (p.egg) { p.sc.remove(p.egg.g); disposeObj(p.egg.g); }
        p.egg = makeEgg(spec.look, spec.name); setWeapon(p.egg, 'pistol'); p.sc.add(p.egg.g); p.sig = sg;
      }
      const t = now / 1000;
      p.egg.g.rotation.y = spec.spin ? -Math.PI / 2 + t * 0.9 : -Math.PI / 2 + 0.45 + Math.sin(t * 0.9) * 0.5;
      if (spec.pose === 'win') {
        if (p.egg.wid !== 'none') setWeapon(p.egg, 'none');
        const hop = Math.abs(Math.sin(t * 5)), st = Math.sin(t * 5 + 1.2) * 0.12;
        p.egg.root.position.y = hop * 14; p.egg.root.scale.set(1 - st * 0.5, 1 + st, 1 - st * 0.5);
        p.egg.arms[0].rotation.z = 2.5 + Math.sin(t * 9) * 0.35; p.egg.arms[1].rotation.z = 2.5 - Math.sin(t * 9) * 0.35;
        p.egg.legs[0].rotation.z = 0.4 * Math.sin(t * 5); p.egg.legs[1].rotation.z = -0.4 * Math.sin(t * 5);
        p.egg.g.rotation.y = -Math.PI / 2 + Math.sin(t * 1.6) * 0.6;
      } else {
        p.egg.root.position.y = Math.abs(Math.sin(t * 1.8)) * 2;
        const br = 1 + Math.sin(t * 2.2) * 0.014; p.egg.root.scale.set(1, br, 1);
        const sw = Math.sin(t * 1.8) * 0.15; p.egg.legs[0].rotation.z = sw; p.egg.legs[1].rotation.z = -sw;
        p.egg.arms[0].rotation.z = -sw * 1.2;
      }
      p.cm.position.set(0, 50, 150); p.cm.lookAt(0, 30, 0);
      p.r.render(p.sc, p.cm);
    }
  }

  /* ---------- particles + event reactions (muzzle flashes, sparks, shell bursts, explosions, ability sparkles) ---------- */
  function emit(x, y, z, col, vx, vy, vz, life, size, grav) {
    let p = null;
    for (let i = 0; i < pool.length; i++) if (!pool[i].on) { p = pool[i]; break; }
    if (!p) {
      if (pool.length >= 260) return;
      const m = new THREE.Mesh(gbox(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }));
      scene.add(m); p = { m: m, on: false }; pool.push(p);
    }
    p.on = true; p.t = 0; p.life = life; p.vx = vx; p.vy = vy; p.vz = vz; p.g = grav || 0; p.s = size;
    p.m.visible = true; p.m.position.set(x, y, z); p.m.material.color.set(col); p.m.scale.set(size, size, size);
  }
  function burst(x, y, z, col, n, spd, life, size, grav) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832, up = Math.random() * 1.6 - 0.3, sp = spd * (0.35 + Math.random() * 0.65);
      emit(x, y, z, col, Math.cos(a) * sp, up * sp * 0.8, Math.sin(a) * sp, life * (0.6 + Math.random() * 0.4), size * (0.7 + Math.random() * 0.6), grav);
    }
  }
  function stepParts(dt) {
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i]; if (!p.on) continue;
      p.t += dt;
      if (p.t >= p.life) { p.on = false; p.m.visible = false; continue; }
      p.vy -= p.g * dt;
      const m = p.m;
      m.position.x += p.vx * dt; m.position.y += p.vy * dt; m.position.z += p.vz * dt;
      if (m.position.y < 1) { m.position.y = 1; p.vy *= -0.3; p.vx *= 0.7; p.vz *= 0.7; }
      const k = 1 - p.t / p.life, sc = p.s * (0.35 + 0.65 * k);
      m.material.opacity = Math.min(1, k * 1.8); m.scale.set(sc, sc, sc);
    }
  }
  function entPos(G0, id) {
    const o = (G0.others || []).find(function (q) { return q.i === id && !q.clone; });
    return o ? { x: o.x, y: o.y, a: o.isMe ? G0.aim : o.a } : null;
  }
  const WFX = { pistol: 0xffe36b, rifle: 0x9bff9b, scatter: 0xffb36b, plasma: 0xff5ee1, bow: 0x7fffd4, grenade: 0xffd24d, omelette: 0xffffff };
  function on(e, G0, now) {
    if (!scene || !G0 || !G0.use3d) return;
    const ent = function (id) { return ents['p' + id]; };
    switch (e.k) {
      case 'shot': {
        const p = entPos(G0, e.i); if (!p) break;
        const en = ent(e.i); if (en) en.recoil = 1;
        const c = WFX[e.w] || 0xffe36b, fx = Math.cos(p.a), fz = Math.sin(p.a), mx = p.x + fx * 30, mz = p.y + fz * 30;
        emit(mx, 26, mz, c, fx * 40, 0, fz * 40, 0.07, 8, 0); emit(mx, 26, mz, 0xffffff, fx * 20, 0, fz * 20, 0.05, 5, 0);
        for (let i = 0; i < 3; i++) emit(mx, 26, mz, c, fx * 220 + (Math.random() - 0.5) * 120, (Math.random() - 0.3) * 80, fz * 220 + (Math.random() - 0.5) * 120, 0.12, 2, 0);
        break;
      }
      case 'swing': {
        const en = ent(e.i); if (en) en.slash = 1;
        for (let i = 0; i < 8; i++) { const a = e.a + (i / 7 - 0.5) * 1.4; emit(e.x + Math.cos(a) * e.r * 0.8, 24, e.y + Math.sin(a) * e.r * 0.8, 0xffffff, Math.cos(a) * 60, 20, Math.sin(a) * 60, 0.18, 3, 0); }
        break;
      }
      case 'hit': {
        const en = ent(e.id); if (en) en.flinch = 1;
        burst(e.x, 26, e.y, 0xffe36b, 6, 130, 0.3, 2.2, 260); burst(e.x, 26, e.y, 0xf3e9d2, 5, 150, 0.45, 2.8, 340);
        break;
      }
      case 'kill': {
        burst(e.x, 28, e.y, 0xf3e9d2, 22, 230, 0.95, 3.6, 440); burst(e.x, 28, e.y, 0xffcb2f, 10, 160, 0.8, 3, 380);
        const en = ent(e.v); if (en) { try { ragStart(en, { kind: 'death', dx: e.dx, dy: e.dy, km: e.km, now: now }, G0); } catch (x) { en.rag = null; } }
        break;
      }
      case 'knock': {
        const en = ent(e.id); if (en) { try { ragStart(en, { kind: 'ko', dx: e.dx, dy: e.dy, m: e.m, now: now }, G0); } catch (x) { en.rag = null; } }
        burst(e.x, 4, e.y, 0xd8d0c0, 10, 120, 0.5, 3.5, -10);
        break;
      }
      case 'boom': {
        const r = e.r || 80;
        burst(e.x, 18, e.y, 0xffa030, 26, r * 2.2, 0.5, 4, 0); burst(e.x, 12, e.y, 0x332a22, 10, 200, 0.7, 3, 500);
        for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28, d = Math.random() * r * 0.6; emit(e.x + Math.cos(a) * d, 14, e.y + Math.sin(a) * d, 0x6a6a72, 0, 40 + Math.random() * 40, 0, 0.9, 9, -30); }
        break;
      }
      case 'thunder': burst(e.x, 40, e.y, 0xfff7a0, 26, 280, 0.5, 3, 200); for (let i = 0; i < 8; i++) emit(e.x, 20 + i * 38, e.y, 0xffffff, 0, 0, 0, 0.25, 9, 0); break;
      case 'fx': {
        const a = G0.abil && G0.abil[e.a], col = a ? a.color : '#ffffff';
        if (e.a === 'heal') burst(e.x, 6, e.y, 0x5dffa0, 18, 70, 0.9, 3, -120);
        else if (e.a === 'frost' || e.a === 'timelock') burst(e.x, 24, e.y, 0xbdefff, 18, 150, 0.8, 3, 200);
        else burst(e.x, 24, e.y, col, 16, 160, 0.7, 3, -40);
        break;
      }
      case 'jump': { const en = ent(e.id); if (en) en.sq = 0.22; burst(e.x, 2, e.y, 0xd8d0c0, 6, 60, 0.4, 3, -20); break; }
      case 'respawn': burst(e.x, 6, e.y, 0x38e07b, 18, 140, 0.7, 3, -60); break;
      case 'poof': burst(e.x, 24, e.y, 0xaab0ff, 10, 100, 0.4, 3, 0); break;
      case 'phoenix': burst(e.x, 10, e.y, 0xff8a3d, 34, 200, 0.9, 4, -120); burst(e.x, 10, e.y, 0xffd24d, 14, 160, 0.8, 3, -90); break;
    }
  }

  function easeOutBack(t) { const c = t - 1; return 1 + 2.70158 * c * c * c + 1.70158 * c * c; }


  /* ---------- ragdoll: a Verlet skeleton (11 joints + distance constraints) that drives the egg's own parts.
   * The server stays authoritative for where a knocked-down egg is (x,y); the ragdoll adds height, tumbling and floppy limbs on top.
   * Eliminated eggs become free ragdoll corpses. Plain numbers only, so it can be unit-tested without a GPU. */
  const RGP = [[0, 46, 0], [0, 31, -11.5], [0, 31, 11.5], [0, 14, -5], [0, 14, 5], [7, 24, 0], [-7, 24, 0], [12, 28, -11.5], [12, 28, 11.5], [0, 0, -5], [0, 0, 5]];
  const RGR = [9, 5, 5, 5, 5, 6, 6, 3, 3, 3.5, 3.5];
  const RGC = [[1, 2, 1], [3, 4, 1], [1, 3, 1], [2, 4, 1], [1, 4, 1], [2, 3, 1], [5, 1, 1], [5, 2, 1], [5, 3, 1], [5, 4, 1], [6, 1, 1], [6, 2, 1], [6, 3, 1], [6, 4, 1], [5, 6, 1],
    [0, 1, 0.6], [0, 2, 0.6], [0, 5, 0.5], [0, 6, 0.5], [1, 7, 1], [2, 8, 1], [3, 9, 1], [4, 10, 1]];
  const RG_G = 900, RG_H = 1 / 60;
  const vsub = function (a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; };
  const vlen = function (a) { return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z); };
  const vnorm = function (a) { const l = vlen(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
  const vcross = function (a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; };
  const vmid = function (a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }; };
  function qBasis(f, u, r) { // quaternion of the rotation whose columns are f (x), u (y), r (z)
    const m11 = f.x, m21 = f.y, m31 = f.z, m12 = u.x, m22 = u.y, m32 = u.z, m13 = r.x, m23 = r.y, m33 = r.z, tr = m11 + m22 + m33;
    let x, y, z, w, sq;
    if (tr > 0) { sq = 0.5 / Math.sqrt(tr + 1); w = 0.25 / sq; x = (m32 - m23) * sq; y = (m13 - m31) * sq; z = (m21 - m12) * sq; }
    else if (m11 > m22 && m11 > m33) { sq = 2 * Math.sqrt(1 + m11 - m22 - m33); w = (m32 - m23) / sq; x = 0.25 * sq; y = (m12 + m21) / sq; z = (m13 + m31) / sq; }
    else if (m22 > m33) { sq = 2 * Math.sqrt(1 + m22 - m11 - m33); w = (m13 - m31) / sq; x = (m12 + m21) / sq; y = 0.25 * sq; z = (m23 + m32) / sq; }
    else { sq = 2 * Math.sqrt(1 + m33 - m11 - m22); w = (m21 - m12) / sq; x = (m13 + m31) / sq; y = (m23 + m32) / sq; z = 0.25 * sq; }
    return { x: x, y: y, z: z, w: w };
  }
  function qUnit(a, b) { // shortest rotation taking unit vector a to unit vector b
    const d = a.x * b.x + a.y * b.y + a.z * b.z;
    if (d < -0.99999) { const ax = Math.abs(a.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 }, c = vnorm(vcross(a, ax)); return { x: c.x, y: c.y, z: c.z, w: 0 }; }
    const c = vcross(a, b), l = Math.sqrt(c.x * c.x + c.y * c.y + c.z * c.z + (1 + d) * (1 + d)) || 1;
    return { x: c.x / l, y: c.y / l, z: c.z / l, w: (1 + d) / l };
  }
  function qMul(a, b) { return { x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z }; }
  // the egg's outer group only ever yaws, so world<->local is simple trig
  function toWorld(g, x, y, z) { const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y); return { x: g.position.x + x * c + z * s, y: y, z: g.position.z - x * s + z * c }; }
  function toLocal(g, v) { const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), dx = v.x - g.position.x, dz = v.z - g.position.z; return { x: dx * c - dz * s, y: v.y, z: dx * s + dz * c }; }

  function ragStart(e, spec, G0) {
    if (e.rag) { // already tumbling (knocked down, then eliminated): just add the impulse and mark it a corpse
      if (spec.kind === 'death') { e.rag.death = true; e.rag.kind = 'death'; ragKick(e.rag, spec); }
      return;
    }
    const g = e.g, lift = e.root.position.y, P = [], Q = [];
    for (let i = 0; i < RGP.length; i++) { const w = toWorld(g, RGP[i][0], RGP[i][1] + lift, RGP[i][2]); P.push(w); Q.push({ x: w.x, y: w.y, z: w.z }); }
    const L = RGC.map(function (c) { return vlen(vsub(P[c[0]], P[c[1]])); });
    e.rag = { p: P, q: Q, len: L, kind: spec.kind, death: spec.kind === 'death', t0: spec.now || 0, age: 0, yaw: g.rotation.y, getup: 0, map: G0.map };
    e.root.position.set(0, 0, 0); e.root.rotation.set(0, 0, 0); e.root.scale.set(1, 1, 1); e.gun.visible = false;
    ragKick(e.rag, spec);
  }
  function ragKick(r, spec) {
    // a rigid push plus a spin about the centre of mass (so the joints are not torn apart on the first frame)
    const death = spec.kind === 'death', m = death ? (spec.km || 200) : (spec.m || 300), dx = spec.dx || 0, dz = spec.dy || 0, n = r.p.length;
    const cm = { x: 0, y: 0, z: 0 }; r.p.forEach(function (p) { cm.x += p.x / n; cm.y += p.y / n; cm.z += p.z / n; });
    const hs = death ? m * 0.85 : m * 0.1, up = death ? 170 + m * 0.35 : 150 + Math.min(m, 700) * 0.45;
    const ax = dz, az = -dx, al = Math.hypot(ax, az) || 1, wm = (death ? 4 + m * 0.006 : 2 + Math.min(m, 700) * 0.008) * (0.8 + Math.random() * 0.4);
    const w = { x: ax / al * wm, y: 0, z: az / al * wm }; // tumble backwards, away from the hit
    for (let i = 0; i < n; i++) {
      const rx = r.p[i].x - cm.x, ry = r.p[i].y - cm.y, rz = r.p[i].z - cm.z;
      const vx = dx * hs + (w.y * rz - w.z * ry) + (Math.random() - 0.5) * 16, vy = up + (w.z * rx - w.x * rz) + Math.random() * 16, vz = dz * hs + (w.x * ry - w.y * rx) + (Math.random() - 0.5) * 16;
      r.q[i].x -= vx * RG_H; r.q[i].y -= vy * RG_H; r.q[i].z -= vz * RG_H;
    }
  }
  function ragStep(r, dt, pin) {
    const map = r.map, W = map.W, H = map.H, P = r.p, Q = r.q;
    r.age += dt;
    // only the walls near this body matter
    const hm0 = vmid(P[3], P[4]), near = [];
    for (let k = 0; k < map.walls.length; k++) {
      const w = map.walls[k];
      if (hm0.x > w.x - 190 && hm0.x < w.x + w.w + 190 && hm0.z > w.y - 190 && hm0.z < w.y + w.h + 190) near.push(w);
    }
    const steps = Math.max(1, Math.min(3, Math.round(dt / RG_H)));
    for (let st = 0; st < steps; st++) {
      for (let i = 0; i < P.length; i++) {
        const p = P[i], q = Q[i], vx = (p.x - q.x) * 0.996, vy = (p.y - q.y) * 0.996, vz = (p.z - q.z) * 0.996;
        q.x = p.x; q.y = p.y; q.z = p.z; p.x += vx; p.y += vy - RG_G * RG_H * RG_H; p.z += vz;
      }
      if (pin) { // follow the server-authoritative position, keep height + tumbling free
        const hm = vmid(P[3], P[4]), ox = (pin.x - hm.x) * 0.35, oz = (pin.z - hm.z) * 0.35;
        for (let i = 0; i < P.length; i++) { P[i].x += ox; P[i].z += oz; Q[i].x += ox; Q[i].z += oz; }
      }
      for (let it = 0; it < 8; it++) {
        for (let c = 0; c < RGC.length; c++) {
          const a = P[RGC[c][0]], b = P[RGC[c][1]], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.0001;
          const f = (d - r.len[c]) / d * 0.5 * RGC[c][2];
          a.x += dx * f; a.y += dy * f; a.z += dz * f; b.x -= dx * f; b.y -= dy * f; b.z -= dz * f;
        }
        for (let i = 0; i < P.length; i++) {
          const p = P[i], q = Q[i], rd = RGR[i];
          if (p.y < rd) { p.y = rd; q.x += (p.x - q.x) * 0.22; q.z += (p.z - q.z) * 0.22; }
          if (p.x < rd) p.x = rd; else if (p.x > W - rd) p.x = W - rd;
          if (p.z < rd) p.z = rd; else if (p.z > H - rd) p.z = H - rd;
          for (let k = 0; k < near.length; k++) { // walls and cover: push out along the shallowest axis, a little at a time
            const w = near[k], top = w.t === 'low' ? 26 : 140;
            if (p.y > top + rd || p.x < w.x - rd || p.x > w.x + w.w + rd || p.z < w.y - rd || p.z > w.y + w.h + rd) continue;
            const l = p.x - (w.x - rd), r2 = (w.x + w.w + rd) - p.x, t2 = p.z - (w.y - rd), b2 = (w.y + w.h + rd) - p.z, m = Math.min(l, r2, t2, b2), pm = Math.min(m, 6);
            if (m === l) p.x -= pm; else if (m === r2) p.x += pm; else if (m === t2) p.z -= pm; else p.z += pm;
          }
        }
      }
    }
  }
  // push the skeleton onto the egg's own meshes (positions/rotations in the egg group's local frame)
  function ragApply(e) {
    const r = e.rag, P = r.p, g = e.g, c = Math.cos(g.rotation.y / 2), s = Math.sin(g.rotation.y / 2), inv = { x: 0, y: -s, z: 0, w: c };
    const place = function (obj, v, q) { const l = toLocal(g, v), lq = qMul(inv, q); obj.position.set(l.x, l.y, l.z); obj.quaternion.set(lq.x, lq.y, lq.z, lq.w); };
    const shM = vmid(P[1], P[2]), hipM = vmid(P[3], P[4]), up = vnorm(vsub(shM, hipM));
    const right = vnorm(vcross(vnorm(vsub(P[5], P[6])), up)), fwd = vnorm(vcross(up, right));
    place(e.torsoG, { x: hipM.x + up.x * 10, y: hipM.y + up.y * 10, z: hipM.z + up.z * 10 }, qBasis(fwd, up, right));
    const uh = vnorm(vsub(P[0], shM)), fh = vnorm(vcross(uh, right)), rh = vnorm(vcross(fh, uh));
    place(e.headG, P[0], qBasis(fh, uh, rh));
    const rest = vnorm({ x: 12, y: -3, z: 0 });
    for (let k = 0; k < 2; k++) {
      place(e.arms[k], P[1 + k], qUnit(rest, vnorm(vsub(P[7 + k], P[1 + k]))));
      place(e.legs[k], P[3 + k], qUnit({ x: 0, y: -1, z: 0 }, vnorm(vsub(P[9 + k], P[3 + k]))));
    }
  }
  function ragEnd(e) {
    e.restT.forEach(function (t) { t.o.position.copy(t.p); t.o.quaternion.copy(t.q); });
    e.gun.visible = true; e.rag = null;
  }
  // called once per frame per egg while it is ragdolled
  function ragUpdate(e, o, dt, now, G0) {
    const r = e.rag, st = o.st || [], ko = st.indexOf('ko') >= 0;
    e.g.rotation.y = r.yaw;
    e.root.position.set(0, 0, 0); e.root.rotation.set(0, 0, 0); e.root.scale.set(1, 1, 1);
    if (!r.death) {
      if (!ko && !r.getup) r.getup = now;
      if (r.age > 2.6 && !r.getup) r.getup = now;
    }
    if (r.getup) { // stand back up: blend every joint to the rest pose over ~0.45s, then hand control back to the normal rig
      const t = (now - r.getup) / 1000, k = 1 - Math.exp(-dt * 10);
      e.g.rotation.y = r.yaw + (-o.a - r.yaw) * Math.min(1, t * 3);
      for (let i = 0; i < r.p.length; i++) {
        const w = toWorld(e.g, RGP[i][0], RGP[i][1], RGP[i][2]);
        r.p[i].x += (w.x - r.p[i].x) * k; r.p[i].y += (w.y - r.p[i].y) * k; r.p[i].z += (w.z - r.p[i].z) * k;
        r.q[i].x = r.p[i].x; r.q[i].y = r.p[i].y; r.q[i].z = r.p[i].z;
      }
      ragApply(e);
      if (t > 0.5) ragEnd(e);
      return;
    }
    ragStep(r, dt, r.death ? null : { x: o.x, z: o.y });
    ragApply(e);
  }
  function stepCorpses(dt, now) {
    for (let i = corpses.length - 1; i >= 0; i--) {
      const e = corpses[i], r = e.rag;
      if (r.age > 5.2) { scene.remove(e.g); disposeObj(e.g); corpses.splice(i, 1); continue; }
      ragStep(r, dt, null); ragApply(e);
      const al = r.age < 4 ? 1 : 1 - (r.age - 4) / 1.2;
      e.mats.forEach(function (m) { m.opacity = (m.userData.base === undefined ? 1 : m.userData.base) * al; });
    }
  }

  /* ---------- outdoor map (Egg Yard): sky, grass, buildings, cars, fence ---------- */
  const TEX = {};
  function canvasTex(key, w, h, draw) {
    if (!TEX[key]) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; TEX[key] = t;
    }
    return TEX[key];
  }
  // pattern textures are light/neutral and get multiplied by the wall colour
  function patternTex(kind) {
    if (kind === 'brick') return canvasTex('brick', 64, 48, function (x) {
      x.fillStyle = '#8f8f8f'; x.fillRect(0, 0, 64, 48);
      for (let r = 0; r < 6; r++) for (let i = -1; i < 3; i++) { const g = 215 + ((r * 7 + i * 13) % 5) * 8; x.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')'; x.fillRect(i * 32 + (r % 2) * 16 + 1, r * 8 + 1, 30, 6); }
    });
    if (kind === 'wood') return canvasTex('wood', 64, 64, function (x) {
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#9a9a9a';
      for (let i = 0; i < 4; i++) x.fillRect(0, i * 16, 64, 2);
      x.fillRect(0, 0, 4, 64); x.fillRect(60, 0, 4, 64); x.fillStyle = '#5a5a5a'; [6, 58].forEach(function (px) { [4, 36].forEach(function (py) { x.fillRect(px, py, 2, 2); }); });
    });
    if (kind === 'plaster') return canvasTex('plaster', 64, 64, function (x) {
      x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(120,110,90,0.08)'; x.beginPath(); x.ellipse((i * 29) % 64, (i * 47) % 64, 6 + (i % 5), 4 + (i % 3), 0, 0, 6.3); x.fill(); }
    });
    return canvasTex('concrete', 64, 64, function (x) {
      x.fillStyle = '#e6e6e6'; x.fillRect(0, 0, 64, 64);
      for (let i = 0; i < 160; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.18)'; x.fillRect((i * 37) % 64, (i * 53) % 64, 2, 2); }
      x.strokeStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.moveTo(0, 32); x.lineTo(64, 32); x.stroke();
    });
  }
  function wallMats(w, hgt) {
    const T = THREE, kind = w.m === 'brick' ? 'brick' : w.m === 'plaster' ? 'plaster' : w.m === 'crate' ? 'wood' : 'concrete';
    const t = patternTex(kind).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(Math.max(1, Math.round(Math.max(w.w, w.h) / (kind === 'wood' ? 24 : 64))), Math.max(1, Math.round(hgt / (kind === 'wood' ? 24 : 48))));
    const col = new T.Color(w.c || '#8d8a84');
    const side = new T.MeshLambertMaterial({ color: col, map: t }), top = new T.MeshLambertMaterial({ color: col.clone().multiplyScalar(0.7) });
    return [side, side, top, top, side, side];
  }
  function chainTexture() {
    return canvasTex('chain', 28, 28, function (x) {
      x.clearRect(0, 0, 28, 28); x.strokeStyle = '#c4cbd3'; x.lineWidth = 1.6; x.beginPath();
      x.moveTo(0, 14); x.lineTo(14, 0); x.lineTo(28, 14); x.lineTo(14, 28); x.lineTo(0, 14); x.stroke();
    });
  }

  function skyDome(W, H) {
    const T = THREE, R0 = 4500, geo = new T.SphereGeometry(R0, 24, 14), pos = geo.attributes.position, cols = [];
    const top = new T.Color(0x3f86d6), mid = new T.Color(0x8fc3ee), hor = new T.Color(0xd8e8f2);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / R0, c = new T.Color();
      if (y > 0) c.copy(hor).lerp(mid, Math.min(1, y * 3)).lerp(top, Math.max(0, (y - 0.25) / 0.75)); else c.copy(hor);
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); geo.userData.own = true;
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }));
    m.position.set(W / 2, 0, H / 2); return m;
  }

  function addCar(w) {
    const T = THREE, long = w.w >= w.h, L = long ? w.w : w.h, Wd = long ? w.h : w.w, PI2 = Math.PI / 2;
    const g = new T.Group(); g.position.set(w.x + w.w / 2, 0, w.y + w.h / 2); if (!long) g.rotation.y = PI2;
    const add = function (geo, mat, x, y, z, rx, ry, rz) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0); g.add(m); return m; };
    const body = new T.MeshLambertMaterial({ color: new T.Color(w.c || '#b3322d') }), glass = new T.MeshLambertMaterial({ color: 0x1f2b38, emissive: 0x0a1219 });
    const black = new T.MeshLambertMaterial({ color: 0x111111 }), rust = new T.MeshLambertMaterial({ color: 0x6b3a22 });
    add(gbox(L, 13, Wd), body, 0, 8, 0);
    add(gbox(L * 0.5, 11, Wd * 0.9), glass, -L * 0.06, 19.5, 0);
    add(gbox(L * 0.46, 1.8, Wd * 0.84), body, -L * 0.06, 25.4, 0);
    add(gbox(L * 0.18, 0.6, Wd * 0.5), rust, L * 0.33, 14.9, 0); add(gbox(L * 0.16, 0.6, Wd * 0.45), rust, -L * 0.36, 14.9, 0);
    [-1, 1].forEach(function (sx) { [-1, 1].forEach(function (sz) { add(gcyl(5.5, 5.5, 4.4, 10), black, sx * L * 0.3, 5.5, sz * (Wd / 2 - 1), PI2, 0, 0); }); });
    [-1, 1].forEach(function (sz) { add(gbox(1, 3, Wd * 0.18), new T.MeshLambertMaterial({ color: 0xfff1b0, emissive: 0x555030 }), L / 2 + 0.4, 9, sz * Wd * 0.28); add(gbox(1, 3, Wd * 0.14), new T.MeshLambertMaterial({ color: 0xa01010, emissive: 0x300505 }), -L / 2 - 0.4, 9, sz * Wd * 0.3); });
    add(gbox(1.4, 3.2, Wd), black, L / 2 + 0.6, 4.5, 0); add(gbox(1.4, 3.2, Wd), black, -L / 2 - 0.6, 4.5, 0);
    scene.add(g);
  }
  function busLabel() {
    return canvasTex('buslabel', 256, 40, function (x) { x.fillStyle = '#e0a020'; x.fillRect(0, 0, 256, 40); x.fillStyle = '#17131f'; x.font = '900 26px Impact, Arial Black, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('EGG YARD SCHOOL BUS', 128, 22); });
  }
  function addBus(w) {
    const T = THREE, long = w.w >= w.h, L = long ? w.w : w.h, Wd = long ? w.h : w.w, PI2 = Math.PI / 2;
    const g = new T.Group(); g.position.set(w.x + w.w / 2, 0, w.y + w.h / 2); if (!long) g.rotation.y = PI2;
    const add = function (geo, mat, x, y, z, rx, ry, rz) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0); g.add(m); return m; };
    const body = new T.MeshLambertMaterial({ color: new T.Color(w.c || '#e0a020') }), glass = new T.MeshLambertMaterial({ color: 0x1f2b38, emissive: 0x0a1219 }), black = new T.MeshLambertMaterial({ color: 0x111111 });
    add(gbox(L, 36, Wd), body, 0, 24, 0); add(gbox(L + 0.4, 5, Wd + 0.4), black, 0, 14, 0); add(gbox(L - 6, 2, Wd - 6), new T.MeshLambertMaterial({ color: new T.Color(w.c || '#e0a020').multiplyScalar(0.8) }), 0, 42.5, 0);
    for (let s = -L / 2 + 22; s < L / 2 - 26; s += 20) [-1, 1].forEach(function (sz) { add(gbox(14, 11, 1.2), glass, s, 31, sz * (Wd / 2 + 0.3)); });
    add(gbox(1.2, 17, Wd * 0.8), glass, L / 2 + 0.3, 31, 0);
    [-1, 1].forEach(function (sz) { const lm = new T.MeshLambertMaterial({ map: busLabel().clone() }); lm.map.needsUpdate = true; const pl = new T.Mesh(new T.PlaneGeometry(L * 0.5, 7.5), lm); pl.geometry.userData.own = true; pl.position.set(-L * 0.05, 21, sz * (Wd / 2 + 0.45)); if (sz < 0) pl.rotation.y = Math.PI; g.add(pl); });
    [-0.34, 0, 0.34].forEach(function (f) { [-1, 1].forEach(function (sz) { add(gcyl(7, 7, 5, 12), black, f * L, 7, sz * (Wd / 2 - 1), PI2, 0, 0); }); });
    scene.add(g);
  }
  function addCrate(w) {
    const T = THREE, hgt = 26, m = new T.Mesh(gbox(w.w, hgt, w.h), wallMats(w, hgt)); m.position.set(w.x + w.w / 2, hgt / 2, w.y + w.h / 2); scene.add(m);
    const e = new T.LineSegments(new T.EdgesGeometry(gbox(w.w, hgt, w.h)), new T.LineBasicMaterial({ color: 0x3a2410 })); e.geometry.userData.own = true; e.position.copy(m.position); scene.add(e);
  }
  function addBuildingWall(w, canopyZ) {
    const T = THREE;
    let hgt = w.m === 'brick' ? 128 : w.m === 'plaster' ? 84 : 104;
    if (w.w <= 30 && w.h <= 30 && canopyZ) hgt = canopyZ; else hgt *= 0.92 + ((Math.floor(w.x * 7 + w.y * 13) % 17) / 17) * 0.16;
    const m = new T.Mesh(gbox(w.w, hgt, w.h), wallMats(w, hgt)); m.position.set(w.x + w.w / 2, hgt / 2, w.y + w.h / 2); scene.add(m);
    const e = new T.LineSegments(new T.EdgesGeometry(gbox(w.w, hgt, w.h)), new T.LineBasicMaterial({ color: 0x2a2018 })); e.geometry.userData.own = true; e.position.copy(m.position); scene.add(e);
    const long = w.w >= w.h, len = long ? w.w : w.h, th = long ? w.h : w.w;
    if ((w.m === 'brick' || w.m === 'plaster') && len >= 80 && th <= 30 && hgt >= 70) {
      const n = Math.floor((len - 24) / 60), glass = new T.MeshLambertMaterial({ color: 0x1b2733, emissive: 0x0a1219 }), frame = new T.MeshLambertMaterial({ color: 0xe9e2d0 });
      for (let i = 0; i < n; i++) {
        const along = 12 + (len - n * 60) / 2 + i * 60 + 30;
        [-1, 1].forEach(function (side) {
          const px = long ? w.x + along : w.x + (side < 0 ? -0.5 : w.w + 0.5), pz = long ? w.y + (side < 0 ? -0.5 : w.h + 0.5) : w.y + along, y = hgt * 0.6;
          const fr = new T.Mesh(long ? gbox(28, 34, 1.2) : gbox(1.2, 34, 28), frame); fr.position.set(px, y, pz); scene.add(fr);
          const gl = new T.Mesh(long ? gbox(22, 28, 1.8) : gbox(1.8, 28, 22), glass); gl.position.set(px + (long ? 0 : (side < 0 ? -0.3 : 0.3)), y, pz + (long ? (side < 0 ? -0.3 : 0.3) : 0)); scene.add(gl);
        });
      }
    }
  }
  function addFence(W, H) {
    const T = THREE, post = new T.MeshLambertMaterial({ color: 0x4b525c });
    const ct = chainTexture(), posts = inst(gbox(3.6, 54, 3.6), post, 600);
    [[0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]].forEach(function (sd) {
      const x0 = sd[0], z0 = sd[1], x1 = sd[2], z1 = sd[3], L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, alongX = Math.abs(ux) > 0.5;
      for (let s = 0; s <= L + 0.1; s += 60) posts.add(x0 + ux * s, 27, z0 + uz * s, 1, 1, 1, 0, 0, 0);
      [52, 28, 4].forEach(function (y) { const r = new T.Mesh(alongX ? gbox(L, 1.6, 1.6) : gbox(1.6, 1.6, L), post); r.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); scene.add(r); });
      const t = ct.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(L / 14, 46 / 14);
      const pl = new T.Mesh(new T.PlaneGeometry(L, 46), new T.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.3, side: T.DoubleSide }));
      pl.geometry.userData.own = true; pl.position.set((x0 + x1) / 2, 27, (z0 + z1) / 2); if (!alongX) pl.rotation.y = Math.PI / 2; scene.add(pl);
    });
    posts.done();
  }

  function addSky(W, H) {
    const T = THREE;
    scene.add(skyDome(W, H));
    const sunDisc = new T.Mesh(gsph(90), new T.MeshBasicMaterial({ color: 0xfff6c8, fog: false })); sunDisc.position.set(W / 2 + 2600, 2100, H / 2 - 3300); scene.add(sunDisc);
    // clouds
    for (let i = 0; i < 9; i++) {
      const cm = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, fog: false }), cg = new T.Group();
      for (let k = 0; k < 4; k++) { const s = new T.Mesh(gsph(1), cm); s.scale.set(120 + k * 18, 38 + (k % 2) * 12, 80); s.position.set(k * 95 - 140, (k % 2) * 12, (k % 3) * 30); cg.add(s); }
      cg.position.set(W / 2 + Math.cos(i * 2.4) * (1800 + (i % 3) * 600), 800 + (i % 4) * 130, H / 2 + Math.sin(i * 2.4) * (1800 + (i % 2) * 700)); scene.add(cg);
    }
    // distant skyline
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2 + (i % 3) * 0.05, r = 2200 + (i * 97) % 400, bw = 140 + (i * 53) % 120, bh = 160 + (i * 131) % 360;
      const b = new T.Mesh(gbox(bw, bh, 120 + (i * 29) % 80), new T.MeshLambertMaterial({ color: i % 2 ? 0x9aa8ba : 0x8e9fb3 }));
      b.position.set(W / 2 + Math.cos(a) * r, bh / 2, H / 2 + Math.sin(a) * r); b.rotation.y = -a; scene.add(b);
    }
  }
  function addCanopy(decor) {
    const T = THREE;
    if (decor.canopy) {
      const cn = decor.canopy, slab = new T.Mesh(gbox(cn.w + 16, 5, cn.h + 16), new T.MeshLambertMaterial({ color: 0xc0392b }));
      slab.position.set(cn.x + cn.w / 2, cn.z + 2, cn.y + cn.h / 2); scene.add(slab);
      const band = new T.Mesh(gbox(cn.w + 18, 1.8, cn.h + 18), new T.MeshLambertMaterial({ color: 0xffffff })); band.position.set(cn.x + cn.w / 2, cn.z - 1.4, cn.y + cn.h / 2); scene.add(band);
      [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].forEach(function (f) { const l = new T.Mesh(gbox(14, 1, 14), new T.MeshBasicMaterial({ color: 0xfff6c2 })); l.position.set(cn.x + cn.w * f[0], cn.z - 2.6, cn.y + cn.h * f[1]); scene.add(l); });
    }
  }

  /* ---------- city map (Downtown District): merged geometry + instancing so a big map stays light on phones ---------- */
  function inst(geo, mat, max) {
    const T = THREE, mesh = new T.InstancedMesh(geo, mat, max), d = new T.Object3D(), col = new T.Color();
    let n = 0; mesh.frustumCulled = false;
    return {
      add: function (x, y, z, sx, sy, sz, rx, ry, rz, hex) {
        if (n >= max) return;
        d.position.set(x, y, z); d.rotation.set(rx || 0, ry || 0, rz || 0); d.scale.set(sx, sy, sz); d.updateMatrix();
        mesh.setMatrixAt(n, d.matrix); if (hex != null) mesh.setColorAt(n, col.set(hex)); n++;
      },
      done: function () { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; if (n) scene.add(mesh); }
    };
  }
  function cityTex(kind) {
    return canvasTex('city-' + kind, 64, 64, function (x) {
      const win = function (wx, wy, ww, wh, lit) {
        x.fillStyle = '#f7f7f7'; x.fillRect(wx - 3, wy - 3, ww + 6, wh + 6); x.fillStyle = lit ? '#ffe9a0' : '#2b3d57'; x.fillRect(wx, wy, ww, wh);
        x.fillStyle = 'rgba(255,255,255,0.28)'; x.fillRect(wx, wy, ww, 3); x.fillStyle = '#e2e2e2'; x.fillRect(wx - 4, wy + wh + 3, ww + 8, 3);
      };
      if (kind === 'brick') {
        x.fillStyle = '#8f8f8f'; x.fillRect(0, 0, 64, 64);
        for (let r = 0; r < 8; r++) for (let i = -1; i < 3; i++) { const g = 215 + ((r * 7 + i * 13) % 5) * 8; x.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')'; x.fillRect(i * 32 + (r % 2) * 16 + 1, r * 8 + 1, 30, 6); }
        win(20, 16, 24, 30, false);
      } else if (kind === 'plaster') {
        x.fillStyle = '#f5f1e8'; x.fillRect(0, 0, 64, 64);
        for (let i = 0; i < 30; i++) { x.fillStyle = 'rgba(120,110,90,0.07)'; x.beginPath(); x.ellipse((i * 29) % 64, (i * 47) % 64, 6 + (i % 5), 4 + (i % 3), 0, 0, 6.3); x.fill(); }
        win(20, 16, 24, 30, false);
      } else if (kind === 'concrete') {
        x.fillStyle = '#e6e6e6'; x.fillRect(0, 0, 64, 64);
        for (let i = 0; i < 140; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.16)'; x.fillRect((i * 37) % 64, (i * 53) % 64, 2, 2); }
        win(22, 22, 20, 20, false);
      } else { // tower
        x.fillStyle = '#ececec'; x.fillRect(0, 0, 64, 64);
        [[8, 8], [36, 8], [8, 36], [36, 36]].forEach(function (p, i) { win(p[0], p[1], 20, 18, i === 1 || i === 2); });
      }
    });
  }
  function signTex(s) {
    const key = 'sign|' + s.text + '|' + s.bg + '|' + s.fg + '|' + (s.t2 || '') + '|' + Math.round(s.h / s.w * 100);
    if (TEX[key]) return TEX[key];
    const cw = 512, ch = Math.max(64, Math.round(cw * s.h / s.w)), c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const x = c.getContext('2d');
    x.fillStyle = s.bg; x.fillRect(0, 0, cw, ch); x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 6; x.strokeRect(6, 6, cw - 12, ch - 12);
    x.fillStyle = s.fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    const fit = function (txt, maxH, maxW) { let px = maxH; x.font = '900 ' + px + 'px Bungee, Impact, Arial Black, sans-serif'; while (px > 10 && x.measureText(txt).width > maxW) { px -= 2; x.font = '900 ' + px + 'px Bungee, Impact, Arial Black, sans-serif'; } };
    if (s.t2) { fit(s.text, ch * 0.5, cw * 0.9); x.fillText(s.text, cw / 2, ch * 0.4); fit(s.t2, ch * 0.2, cw * 0.86); x.globalAlpha = 0.9; x.fillText(s.t2, cw / 2, ch * 0.8); x.globalAlpha = 1; }
    else { fit(s.text, ch * 0.62, cw * 0.9); x.fillText(s.text, cw / 2, ch * 0.52); }
    const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; TEX[key] = t; return t;
  }
  function awningTex() {
    return canvasTex('awning', 32, 8, function (x) { x.fillStyle = '#d6342a'; x.fillRect(0, 0, 32, 8); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 8, 8); x.fillRect(16, 0, 8, 8); });
  }
  function addSign(s) {
    const T = THREE, g = new T.Group(), rot = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[s.face] || 0;
    g.position.set(s.x, s.z + s.h / 2, s.y); g.rotation.y = rot;
    const mat = new T.MeshBasicMaterial({ map: signTex(s) }), off = s.frame ? 4.6 : 0.8;
    const front = new T.Mesh(new T.PlaneGeometry(s.w, s.h), mat); front.geometry.userData.own = true; front.position.z = off; g.add(front);
    if (s.both) { const back = new T.Mesh(new T.PlaneGeometry(s.w, s.h), mat); back.geometry.userData.own = true; back.position.z = -off; back.rotation.y = Math.PI; g.add(back); }
    if (s.frame) { const slab = new T.Mesh(gbox(s.w + 8, s.h + 8, 8), new T.MeshLambertMaterial({ color: 0x2b2f3a })); g.add(slab); }
    if (s.awning) {
      const t = awningTex().clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(Math.max(1, (s.w + 10) / 16), 1);
      const aw = new T.Mesh(gbox(s.w + 10, 2.5, 26), new T.MeshLambertMaterial({ map: t })); aw.position.set(0, s.h / 2 + 4, 13); aw.rotation.x = 0.38; g.add(aw);
    }
    scene.add(g);
  }

  function buildCity(G0) {
    const T = THREE, map = G0.map, W = map.W, H = map.H, decor = map.decor, PI2 = Math.PI / 2;
    scene.background = new T.Color(0xd8e8f2);
    scene.fog = new T.Fog(0xd8e8f2, 1800, 4200);
    scene.add(new T.AmbientLight(0xffffff, 0.72));
    const sun = new T.DirectionalLight(0xfff0d0, 1.0); sun.position.set(W / 2 + 1400, 1100, H / 2 - 900); scene.add(sun);
    scene.add(new T.HemisphereLight(0xbfe0ff, 0x7a8a4a, 0.4));
    addSky(W, H);
    const tex = new T.CanvasTexture(G0.floor); tex.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy());
    const floor = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshLambertMaterial({ map: tex })); floor.geometry.userData.own = true;
    floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, H / 2); scene.add(floor);
    const outer = new T.Mesh(new T.PlaneGeometry(W * 6, H * 6), new T.MeshLambertMaterial({ color: 0x86b04a })); outer.geometry.userData.own = true;
    outer.rotation.x = -Math.PI / 2; outer.position.set(W / 2, -1, H / 2); scene.add(outer);

    // ---- every wall rect becomes part of one merged mesh per material (a handful of draw calls instead of hundreds) ----
    const buckets = {};
    const bucket = function (key, mk) { return buckets[key] || (buckets[key] = { pos: [], nor: [], uv: [], idx: [], mk: mk }); };
    const shade = function (hex, k) { return new T.Color(hex).multiplyScalar(k).getHex(); };
    const flat = function (hex) { return bucket('flat|' + hex, function () { return new T.MeshLambertMaterial({ color: hex }); }); };
    const textured = function (kind, hex) { return bucket('tex|' + kind + '|' + hex, function () { return new T.MeshLambertMaterial({ color: hex, map: cityTex(kind) }); }); };
    function quad(B, cx, cy, cz, v, n, uv) {
      const o = B.pos.length / 3;
      for (let i = 0; i < 4; i++) { B.pos.push(cx + v[i][0], cy + v[i][1], cz + v[i][2]); B.nor.push(n[0], n[1], n[2]); B.uv.push(uv[i][0], uv[i][1]); }
      B.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    function box(sideB, topB, cx, cy, cz, w, h, d, ruw, rud, rv) {
      const hx = w / 2, hy = h / 2, hz = d / 2;
      quad(sideB, cx, cy, cz, [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]], [1, 0, 0], [[0, 0], [rud, 0], [rud, rv], [0, rv]]);
      quad(sideB, cx, cy, cz, [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]], [-1, 0, 0], [[0, 0], [rud, 0], [rud, rv], [0, rv]]);
      quad(sideB, cx, cy, cz, [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]], [0, 0, 1], [[0, 0], [ruw, 0], [ruw, rv], [0, rv]]);
      quad(sideB, cx, cy, cz, [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]], [0, 0, -1], [[0, 0], [ruw, 0], [ruw, rv], [0, rv]]);
      quad(topB, cx, cy, cz, [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
    const wheels = inst(gcyl(5.5, 5.5, 4.4, 10), new T.MeshLambertMaterial({ color: 0x111111 }), 400);
    const wheelsBus = inst(gcyl(7, 7, 5, 12), new T.MeshLambertMaterial({ color: 0x111111 }), 40);
    function car(w, isBus) {
      const long = w.w >= w.h, L = long ? w.w : w.h, Wd = long ? w.h : w.w, cx = w.x + w.w / 2, cz = w.y + w.h / 2;
      const col = new T.Color(w.c || '#b3322d').getHex(), glass = flat(0x1f2b38), body = flat(col), roof = flat(shade(col, 0.8));
      const bx = function (B, ox, y, len, hh, wid) { box(B, B, cx + (long ? ox : 0), y, cz + (long ? 0 : ox), long ? len : wid, hh, long ? wid : len, 1, 1, 1); };
      const wh = isBus ? wheelsBus : wheels;
      if (isBus) {
        bx(body, 0, 24, L, 36, Wd); bx(flat(0x111111), 0, 14, L + 0.4, 5, Wd + 0.4); bx(roof, 0, 42.5, L - 6, 2, Wd - 6);
        for (let s = -L / 2 + 22; s < L / 2 - 26; s += 20) [-1, 1].forEach(function (sz) { box(glass, glass, cx + (long ? s : sz * (Wd / 2 + 0.3)), 31, cz + (long ? sz * (Wd / 2 + 0.3) : s), long ? 14 : 1.2, 11, long ? 1.2 : 14, 1, 1, 1); });
        bx(glass, L / 2 + 0.3, 31, 1.2, 17, Wd * 0.8);
        [-0.34, 0, 0.34].forEach(function (f) { [-1, 1].forEach(function (sz) { wh.add(cx + (long ? f * L : sz * (Wd / 2 - 1)), 7, cz + (long ? sz * (Wd / 2 - 1) : f * L), 1, 1, 1, long ? PI2 : 0, 0, long ? 0 : PI2); }); });
      } else {
        bx(body, 0, 8, L, 13, Wd); bx(glass, -L * 0.06, 19.5, L * 0.5, 11, Wd * 0.9); bx(roof, -L * 0.06, 25.4, L * 0.46, 1.8, Wd * 0.84);
        [-1, 1].forEach(function (sx) { [-1, 1].forEach(function (sz) { wh.add(cx + (long ? sx * L * 0.3 : sz * (Wd / 2 - 1)), 5.5, cz + (long ? sz * (Wd / 2 - 1) : sx * L * 0.3), 1, 1, 1, long ? PI2 : 0, 0, long ? 0 : PI2); }); });
      }
    }
    map.walls.forEach(function (w) {
      if (w.m === 'trunk') return;                       // the tree mesh is drawn from decor.trees
      if (w.car) return car(w, w.car === 'bus');
      const hgt = w.h3 || 60, cx = w.x + w.w / 2, cz = w.y + w.h / 2, cy = hgt / 2, c = new T.Color(w.c || '#bbbbbb').getHex();
      const ruw = Math.max(1, Math.round(w.w / 56)), rud = Math.max(1, Math.round(w.h / 56)), rv = Math.max(1, Math.round(hgt / 44));
      if (w.m === 'brick' || w.m === 'plaster' || w.m === 'concrete') {
        const kind = w.solid ? 'tower' : w.m;
        box(textured(kind, c), flat(shade(c, 0.7)), cx, cy, cz, w.w, hgt, w.h, ruw, rud, rv);
      } else {
        const top = w.m === 'fountain' ? flat(0x6fc3ea) : flat(w.m === 'bench' || w.m === 'planter' ? shade(c, 1.1) : c);
        box(flat(c), top, cx, cy, cz, w.w, hgt, w.h, 1, 1, 1);
      }
    });
    Object.keys(buckets).forEach(function (k) {
      const B = buckets[k]; if (!B.pos.length) return;
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(B.pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(B.nor, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(B.uv, 2));
      geo.setIndex(B.idx); geo.userData.own = true; scene.add(new T.Mesh(geo, B.mk()));
    });
    wheels.done(); wheelsBus.done();

    // ---- signs and billboards ----
    (decor.signs || []).forEach(addSign);
    // ---- trees (instanced) and street lamps ----
    const trunks = inst(gcyl(2.6, 3.4, 18, 6), new T.MeshLambertMaterial({ color: 0x6b4a2b }), 400);
    const crowns = inst(new T.IcosahedronGeometry(1, 0), new T.MeshLambertMaterial({ color: 0xffffff }), 400);
    const TC = [0x58b030, 0x79c93b, 0xe8a22a, 0x2fbf8f, 0x4fa83a, 0xd9772b];
    (decor.trees || []).forEach(function (t) { const s = t[2] || 1; trunks.add(t[0], 9 * s, t[1], s, s, s, 0, 0, 0); crowns.add(t[0], 30 * s, t[1], 17 * s, 15 * s, 17 * s, 0, (t[0] * 7) % 3, 0, TC[t[3] % TC.length]); });
    trunks.done(); crowns.done();
    const poles = inst(gcyl(1.8, 2.2, 70, 6), new T.MeshLambertMaterial({ color: 0x3a3f4a }), 200), heads = inst(gbox(12, 4, 8), new T.MeshLambertMaterial({ color: 0xfff1b0, emissive: 0x9a8a40 }), 200);
    (decor.lamps || []).forEach(function (l) { poles.add(l[0], 35, l[1], 1, 1, 1, 0, 0, 0); heads.add(l[0], 72, l[1], 1, 1, 1, 0, 0, 0); });
    poles.done(); heads.done();
    // ---- gas-station roof, fence, EggDonalds landmark ----
    addCanopy(decor);
    if (decor.fence) addFence(W, H);
    if (decor.landmark) {
      const lm = decor.landmark, pole = new T.Mesh(gcyl(4.5, 5.5, 46, 8), new T.MeshLambertMaterial({ color: 0x8a8f9a })); pole.position.set(lm.x, lm.z + 23, lm.y); scene.add(pole);
      const egg = new T.Mesh(gsph(1), new T.MeshLambertMaterial({ color: 0xffcb2f, emissive: 0x8a6a00 })); egg.scale.set(34, 46, 34); egg.position.set(lm.x, lm.z + 70, lm.y); scene.add(egg);
      const crack = new T.Mesh(gbox(70, 3, 3), new T.MeshLambertMaterial({ color: 0x5a3a00 })); crack.position.set(lm.x, lm.z + 70, lm.y); scene.add(crack);
    }
  }

  function buildOutdoor(G0) {
    const T = THREE, map = G0.map, W = map.W, H = map.H, decor = map.decor;
    scene.background = new T.Color(0xd8e8f2);
    scene.fog = new T.Fog(0xd8e8f2, 1500, 3600);
    scene.add(new T.AmbientLight(0xffffff, 0.62));
    const sun = new T.DirectionalLight(0xfff0d0, 0.95); sun.position.set(W / 2 + 1200, 1000, H / 2 - 900); scene.add(sun);
    scene.add(new T.HemisphereLight(0xbfe0ff, 0x6b5b3a, 0.35));
    addSky(W, H);
    // ground: textured play area + dusty field beyond the fence
    const tex = new T.CanvasTexture(G0.floor); tex.anisotropy = Math.min(4, R.capabilities.getMaxAnisotropy());
    const floor = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshLambertMaterial({ map: tex })); floor.geometry.userData.own = true;
    floor.rotation.x = -Math.PI / 2; floor.position.set(W / 2, 0, H / 2); scene.add(floor);
    const outer = new T.Mesh(new T.PlaneGeometry(W * 8, H * 8), new T.MeshLambertMaterial({ color: 0x7f8f4c })); outer.geometry.userData.own = true;
    outer.rotation.x = -Math.PI / 2; outer.position.set(W / 2, -1, H / 2); scene.add(outer);
    // buildings, cars, crates
    const canopyZ = decor.canopy ? decor.canopy.z : 0;
    map.walls.forEach(function (w) { if (w.car === 'bus') addBus(w); else if (w.car) addCar(w); else if (w.m === 'crate') addCrate(w); else addBuildingWall(w, canopyZ); });
    addCanopy(decor);
    if (decor.fence) addFence(W, H);
    // trees beyond the fence
    const greens = [0x2f6b35, 0x3b7d3c, 0x356b2c], trunk = new T.MeshLambertMaterial({ color: 0x5a3a22 });
    for (let i = 0; i < 28; i++) {
      const sd = i % 4, t = ((i * 0.137) % 1), off = 70 + (i * 53) % 150;
      const x = sd === 2 ? -off : sd === 3 ? W + off : t * W * 1.1 - W * 0.05, z = sd === 0 ? -off : sd === 1 ? H + off : t * H;
      const g = new T.Group(); g.position.set(x, 0, z);
      const tm = new T.Mesh(gcyl(3, 4, 26, 6), trunk); tm.position.y = 13; g.add(tm);
      const f1 = new T.Mesh(gcone(17, 36, 7), new T.MeshLambertMaterial({ color: greens[i % 3] })); f1.position.y = 44; g.add(f1);
      const f2 = new T.Mesh(gcone(13, 30, 7), new T.MeshLambertMaterial({ color: greens[(i + 1) % 3] })); f2.position.y = 62; g.add(f2);
      scene.add(g);
    }
  }

  /* ---------- helpers ---------- */
  function blocked(map, x, y) {
    const w = map.walls;
    for (let i = 0; i < w.length; i++) {
      const b = w[i]; if (b.t === 'low') continue;
      if (x >= b.x - 8 && x <= b.x + b.w + 8 && y >= b.y - 8 && y <= b.y + b.h + 8) return true;
    }
    return false;
  }

  function project(x, h, y, cw, ch) {
    const v = new THREE.Vector3(x, h, y).project(cam);
    if (v.z > 1 || v.z < -1) return null;
    return { x: (v.x * 0.5 + 0.5) * cw, y: (-v.y * 0.5 + 0.5) * ch };
  }

  /* ---------- per-frame ---------- */
  function render(G0, now, mx, my, others, cw, ch) {
    if (!R) return;
    const T = THREE, map = G0.map, yaw = G0.aim, fx = Math.cos(yaw), fy = Math.sin(yaw), rx = -fy, ry = fx;

    // camera: behind + over the right shoulder, pulled in by walls
    const dx = -fx * CAM_BACK + rx * CAM_SIDE, dy = -fy * CAM_BACK + ry * CAM_SIDE;
    let t = 1;
    for (let s = 0.06; s <= 1.0001; s += 0.06) { if (blocked(map, mx + dx * s, my + dy * s)) { t = Math.max(0.1, s - 0.12); break; } }
    camState.t = t < camState.t ? t : camState.t + (t - camState.t) * 0.25;
    cam.position.set(mx + dx * camState.t, CAM_H, my + dy * camState.t);
    cam.lookAt(mx + fx * 430, 24, my + fy * 430);
    cam.updateMatrixWorld();

    // eggs
    const seen = {};
    for (let i = 0; i < others.length; i++) {
      const o = others[i];
      if (!o.clone && !o.al) continue;
      const key = (o.clone ? 'c' : 'p') + o.i, pl = G0.players[o.i];
      const owner = o.clone ? G0.players[o.o] : pl, lk = (owner && owner.look) || MECOS.DEFAULT_LOOK, nm = owner ? owner.name : '';
      const sig = lookSig(lk, nm);
      let e = ents[key];
      if (!e || e.sig !== sig) {
        if (e) { scene.remove(e.g); disposeObj(e.g); }
        e = ents[key] = makeEgg(lk, nm); scene.add(e.g);
      }
      seen[key] = 1;
      const wid = o.clone ? 'pistol' : (o.w || 'pistol'); if (e.wid !== wid) setWeapon(e, wid);
      const ang = o.isMe ? G0.aim : o.a;
      e.g.visible = true;
      e.g.position.set(o.x, 0, o.y); e.g.rotation.y = -ang;
      const dt = e.lastT ? Math.min(0.1, (now - e.lastT) / 1000) : 0.016; e.lastT = now;
      const sp = e.last ? Math.hypot(o.x - e.last.x, o.y - e.last.y) / Math.max(dt, 0.001) : 0;
      e.phase += Math.min(sp, 320) * dt * 0.075;
      const sw = sp > 12 ? Math.sin(e.phase) * 0.7 : 0;
      e.legs[0].rotation.z = sw; e.legs[1].rotation.z = -sw;
      // arms: left arm pumps against the legs; right arm holds the weapon (recoil kick / melee slash)
      e.recoil = Math.max(0, e.recoil - dt * 9); e.flinch = Math.max(0, e.flinch - dt * 5); e.slash = Math.max(0, e.slash - dt * 6);
      e.arms[0].rotation.z = -sw * 1.1;
      e.arms[1].rotation.z = -0.14 * e.recoil - 1.5 * e.slash + (sp > 12 ? sw * 0.15 : 0);
      e.gun.position.x = 13 - 4.5 * e.recoil; e.gun.rotation.z = -0.14 * e.recoil - 1.5 * e.slash;
      // hop, squash and stretch, flinch, breathing, pop-in
      const airNow = !!o.air; if (airNow && !e.wasAir) e.sq = 0.22; if (!airNow && e.wasAir) e.sq = -0.28; e.wasAir = airNow;
      e.sq += (0 - e.sq) * Math.min(1, dt * 11);
      e.lift += ((o.air ? 22 : 0) - e.lift) * 0.35;
      e.root.position.y = e.lift + (sp > 12 ? Math.abs(Math.sin(e.phase)) * 1.4 : 0);
      if (!e.born) e.born = now;
      const age = (now - e.born) / 1000, pop = age < 0.4 ? Math.max(0.01, easeOutBack(age / 0.4)) : 1, br = sp <= 12 ? Math.sin(now / 260 + o.i) * 0.014 : 0;
      e.root.scale.set(pop * (1 - e.sq * 0.5), pop * (1 + e.sq + br), pop * (1 - e.sq * 0.5));
      e.root.rotation.z = -0.3 * e.flinch;
      if (e.last && o.h < e.last.h) e.flash = now + 130;
      e.head.material.emissive.setHex(now < e.flash ? 0xff7777 : 0x000000);
      e.last = { x: o.x, y: o.y, h: o.h };
      const st = o.st || []; let alpha = 1;
      if (st.indexOf('phantom') >= 0) alpha = 0.3;
      if (st.indexOf('inv') >= 0 && Math.floor(now / 100) % 2) alpha = 0.45;
      if (st.indexOf('dc') >= 0) alpha = 0.35;
      e.mats.forEach(function (m) { m.opacity = (m.userData.base === undefined ? 1 : m.userData.base) * alpha; });
      e.alpha = alpha;
      e.shield.visible = o.s > 0;
      e.ice.visible = st.indexOf('fr') >= 0;
      // ground ring: team colour, or aura/ability colour
      let rc = null;
      if (G0.mode === 'tdm' && !o.clone && pl) rc = TEAM[pl.team].c;
      if (st.indexOf('au') >= 0) rc = '#38e07b'; else if (st.indexOf('bk') >= 0) rc = '#ff3c3c'; else if (st.indexOf('pf') >= 0) rc = '#ff8a3d'; else if (st.indexOf('db') >= 0) rc = '#ffcb2f';
      e.ring.visible = !!rc; if (rc) e.ringMat.color.set(rc);
      if (e.rag) { try { ragUpdate(e, o, dt, now, G0); } catch (x) { ragEnd(e); } }
    }
    for (const k in ents) {
      if (seen[k]) continue;
      const e = ents[k];
      if (e.rag && e.rag.death) corpses.push(e);
      else if (k.charAt(0) === 'p' && e.g.visible) { e.dying = now; dying.push(e); } else { scene.remove(e.g); disposeObj(e.g); }
      delete ents[k];
    }
    for (let i = dying.length - 1; i >= 0; i--) {
      const e = dying[i], t = (now - e.dying) / 1000;
      if (t > 0.8) { scene.remove(e.g); disposeObj(e.g); dying.splice(i, 1); continue; }
      e.root.rotation.z = -Math.min(1, t * 3.2) * 1.5; e.root.position.y = 0; e.root.scale.set(1, 1, 1);
      const al = t < 0.5 ? 1 : 1 - (t - 0.5) / 0.3;
      e.mats.forEach(function (m) { m.opacity = (m.userData.base === undefined ? 1 : m.userData.base) * al; });
    }

    // pickups
    const pseen = {};
    for (let i = 0; i < G0.pickups.length; i++) {
      const pk = G0.pickups[i];
      if (!pk[4]) continue;
      const id = pk[0], sig = pk[3] + ':' + pk[5];
      let p = pks[id];
      if (p && p.sig !== sig) { scene.remove(p.g); disposeObj(p.g); p = null; }
      if (!p) {
        const kind = pk[3], col = kind === 'weapon' ? (RARITY[(G0.wp[pk[5]] || {}).rarity] || '#ffffff') : (ITEM_COL[kind] || '#ffffff');
        const g = new T.Group();
        const body = kind === 'weapon'
          ? (function () { const w = makeWeapon(pk[5]); w.scale.set(1.9, 1.9, 1.9); return w; })()
          : kind === 'mystery'
            ? (function () { const m = new T.Mesh(GEO.ball, new T.MeshLambertMaterial({ color: 0xfff7e0, emissive: 0x6b4fb0 })); m.scale.set(8, 11, 8); return m; })()
            : new T.Mesh(GEO.octa, new T.MeshLambertMaterial({ color: col, emissive: new T.Color(col).multiplyScalar(0.7) }));
        body.position.y = 22; g.add(body);
        if (kind === 'weapon') { const beam = new T.Mesh(gcyl(2.4, 2.4, 120, 8), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.2, depthWrite: false })); beam.position.y = 60; g.add(beam); }
        const rg = new T.Mesh(GEO.pring, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.65, side: T.DoubleSide }));
        rg.rotation.x = -Math.PI / 2; rg.position.y = 1.4; g.add(rg);
        g.position.set(pk[1], 0, pk[2]); scene.add(g);
        p = pks[id] = { g: g, body: body, sig: sig };
      }
      pseen[id] = 1;
      p.body.position.y = 22 + Math.sin(now / 280 + id) * 3;
      p.body.rotation.y = now / 600;
    }
    for (const k in pks) { if (!pseen[k]) { scene.remove(pks[k].g); disposeObj(pks[k].g); delete pks[k]; } }

    // projectiles
    const prs = G0.last.pr, dtp = Math.min(0.05, (now - G0.last.at) / 1000);
    for (let i = 0; i < prs.length; i++) {
      const q = prs[i];
      let m = projPool[i];
      if (!m) { m = projPool[i] = new T.Mesh(GEO.bullet, new T.MeshBasicMaterial({ color: 0xffffff })); scene.add(m); }
      m.visible = true;
      const kind = q[4], col = CH[q[5]] ? CH[q[5]].color : '#ffffff';
      m.position.set(q[0] + q[2] * dtp, 22, q[1] + q[3] * dtp);
      m.rotation.set(0, -Math.atan2(q[3], q[2]), 0);
      m.scale.set(1, 1, 1);
      if (kind === 'arrow') { m.geometry = GEO.arrow; m.material.color.set(col); }
      else if (kind === 'plasma') { m.geometry = GEO.ball; m.scale.set(8, 8, 8); m.material.color.set('#d58bff'); }
      else if (kind === 'grenade') { m.geometry = GEO.ball; m.scale.set(6, 6, 6); m.material.color.set(Math.floor(now / 90) % 2 ? '#ff4d5e' : '#2a2a38'); }
      else if (kind === 'egg') { m.geometry = GEO.ball; m.scale.set(9, 11, 9); m.rotation.z = now / 120; m.material.color.set('#fff7e0'); }
      else { m.geometry = GEO.bullet; m.material.color.set(col); }
      if ((trailN++ & 1) === 0 && kind !== 'grenade') emit(m.position.x, 22, m.position.z, kind === 'plasma' ? 0xd58bff : kind === 'egg' ? 0xfff7e0 : col, 0, 0, 0, 0.16, kind === 'plasma' ? 5 : 2.6, 0);
    }
    for (let i = prs.length; i < projPool.length; i++) projPool[i].visible = false;

    // gravity wells
    const wl = G0.last.wl || [];
    for (let i = 0; i < wl.length; i++) {
      let w = wellPool[i];
      if (!w) {
        w = wellPool[i] = [];
        for (let k = 0; k < 3; k++) {
          const m = new T.Mesh(GEO.unitRing, new T.MeshBasicMaterial({ color: 0xc06bff, transparent: true, opacity: 0.6, side: T.DoubleSide }));
          m.rotation.x = -Math.PI / 2; m.position.y = 3; scene.add(m); w.push(m);
        }
      }
      for (let k = 0; k < 3; k++) {
        const ph = ((now / 400) + k / 3) % 1, m = w[k];
        m.visible = true; m.position.x = wl[i][0]; m.position.z = wl[i][1];
        m.scale.set(ph * wl[i][2], ph * wl[i][2], 1); m.material.opacity = 0.65 - ph * 0.5;
      }
    }
    for (let i = wl.length; i < wellPool.length; i++) wellPool[i].forEach(function (m) { m.visible = false; });

    // effects (G.fx entries are filtered by the main loop; we mirror them)
    const alive = new Set(G0.fx);
    fxm.forEach(function (m, f) { if (!alive.has(f)) { scene.remove(m); disposeObj(m); fxm.delete(f); } });
    for (let i = 0; i < G0.fx.length; i++) {
      const f = G0.fx[i], p = Math.min(1, (now - f.t) / f.d);
      let m = fxm.get(f);
      if (!m) {
        const col = f.c || '#ffffff';
        if (f.k === 'ring') { m = new T.Mesh(GEO.unitRing, new T.MeshBasicMaterial({ color: col, transparent: true, side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set(f.x, 2, f.y); }
        else if (f.k === 'boom') { m = new T.Mesh(GEO.ball, new T.MeshBasicMaterial({ color: col, transparent: true })); m.position.set(f.x, 22, f.y); }
        else if (f.k === 'warn') { m = new T.Mesh(GEO.disc, new T.MeshBasicMaterial({ color: 0xffe94d, transparent: true, side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set(f.x, 2, f.y); }
        else if (f.k === 'bolt') { m = new T.Mesh(GEO.bolt, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true })); m.position.set(f.x, 260, f.y); }
        else if (f.k === 'swing') { m = new T.Group(); const s = new T.Mesh(new T.CircleGeometry(f.r + 14, 14, -0.8, 1.6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: T.DoubleSide })); s.rotation.x = -Math.PI / 2; m.add(s); m.position.set(f.x, 20, f.y); m.rotation.y = -f.a; }
        else { m = new T.Mesh(GEO.ball, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true })); m.position.set(f.x, 24, f.y); }
        scene.add(m); fxm.set(f, m);
      }
      if (f.k === 'ring') { const s = f.r * (0.2 + p * 0.8); m.scale.set(s, s, 1); m.material.opacity = 1 - p; }
      else if (f.k === 'boom') { const s = f.r * (0.4 + p * 0.6); m.scale.set(s, s, s); m.material.opacity = (1 - p) * 0.65; }
      else if (f.k === 'warn') { m.scale.set(f.r, f.r, 1); m.material.opacity = 0.12 + 0.18 * Math.abs(Math.sin(now / 60)); }
      else if (f.k === 'bolt') { m.material.opacity = 1 - p; }
      else if (f.k === 'swing') { m.children[0].material.opacity = 0.55 * (1 - p); }
      else { const s = 6 * (1 - p); m.scale.set(s, s, s); m.material.opacity = 1 - p; }
    }

    const pdt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016; lastT = now; stepParts(pdt); stepCorpses(pdt, now);
    R.render(scene, cam);
  }

  /* ---------- look controls (swipe on the right side = turn the camera) ---------- */
  let looking = false;
  function bindLook() {
    if (looking) return; looking = true;
    const zone = $('#zone-aim'); let pid = null, lx = 0;
    zone.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.btn-g') || pid !== null) return;
      pid = e.pointerId; lx = e.clientX;
    });
    zone.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pid || !G || !G.use3d) return;
      G.aim += (e.clientX - lx) * 0.0078 * (S.set.sens || 1); lx = e.clientX;
    });
    const end = function (e) { if (e.pointerId === pid) pid = null; };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    // desktop: click to capture the mouse, move to turn
    cv.addEventListener('mousedown', function () { if (G && G.use3d && cv.requestPointerLock && document.pointerLockElement !== cv) { try { cv.requestPointerLock(); } catch (x) { /* ok */ } } });
    document.addEventListener('mousemove', function (e) {
      if (G && G.use3d && document.pointerLockElement === cv) G.aim += e.movementX * 0.0032 * (S.set.sens || 1);
    });
  }

  return { supported: supported, init: init, clear: clear, resize: resize, render: render, project: project, bindLook: bindLook, preview: preview, on: on,
    _rag: { start: ragStart, step: ragStep, apply: ragApply, update: ragUpdate, P: RGP, R: RGR, C: RGC } };
})();

/* Movement is camera-relative in 3D: stick up = walk where the camera faces. */
function readInput3d() {
  let sx = 0, sy = 0;
  if (stickMove && stickMove.on) { sx = stickMove.x; sy = stickMove.y; } else { sx = held.kx; sy = held.ky; }
  const yaw = G.aim, c = Math.cos(yaw), s = Math.sin(yaw);
  const mx = c * -sy - s * sx, my = s * -sy + c * sx;
  let aim = yaw, fire = held.fire || held.mdown;
  const me = G.pred, live = G.last && G.last.ph === 'live' && G.me && G.me.al;
  let best = null, bd = 0.3, bDist = 0;
  if (G.others) {
    for (const o of G.others) {
      if (o.isMe || o.clone || !o.al) continue;
      if (G.mode === 'tdm' && G.players[o.i] && G.players[G.you] && G.players[o.i].team === G.players[G.you].team) continue;
      const dx = o.x - me.x, dy = o.y - me.y, dist = Math.hypot(dx, dy);
      if (dist > 620) continue;
      const a = Math.atan2(dy, dx), d = Math.abs(angDiff(yaw, a));
      if (d < bd && PH.ray(me.x, me.y, a, dist, G.map.walls) >= dist - 6) { bd = d; best = a; bDist = dist; }
    }
  }
  G.xhairOn = !!(best != null && bd < 0.08);
  if (live && best != null) {
    if (S.set.autofire && bd < 0.07) fire = true;
    if (fire && S.set.assist) aim = yaw + angDiff(yaw, best) * 0.6;
  }
  void bDist;
  return { mx: mx, my: my, a: +aim.toFixed(3), f: fire };
}

/* Called from the main frame() loop when 3D is active. Draws the 2D overlay (tags, damage numbers, crosshair). */
function frame3d(now, mx, my, others, me) {
  const dpr = cv.dpr, cw = cv.width / dpr, ch = cv.height / dpr;
  if (!G.yawInit && G.last) {
    const mp = G.last.p.find(function (p) { return p.i === G.you; });
    G.aim = mp ? mp.a : 0; G.yawInit = true;
  }
  G.fx = G.fx.filter(function (f) { return now - f.t < f.d; });
  V3.render(G, now, mx, my, others, cw, ch);
  cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, cw, ch);
  cx.textAlign = 'center'; cx.lineJoin = 'round';

  // name tags + health bars (teammates and enemies)
  for (const o of others) {
    if (o.clone || !o.al || o.isMe) continue;
    const pr = V3.project(o.x, 66, o.y, cw, ch); if (!pr) continue;
    const dist = Math.hypot(o.x - mx, o.y - my), k = clamp(1.25 - dist / 900, 0.7, 1.15);
    const pl = G.players[o.i], ci = pl ? pl.char : 0;
    cx.font = `700 ${Math.round(12 * k)}px Rubik, sans-serif`; cx.lineWidth = 3; cx.strokeStyle = '#000';
    cx.fillStyle = G.mode === 'tdm' && pl ? TEAM[pl.team].c : CH[ci].color;
    cx.strokeText(pl ? pl.name : '', pr.x, pr.y - 12 * k); cx.fillText(pl ? pl.name : '', pr.x, pr.y - 12 * k);
    const bw = 40 * k, hp = clamp(o.h / 100, 0, 1);
    cx.fillStyle = '#000'; cx.fillRect(pr.x - bw / 2 - 1, pr.y - 8 * k, bw + 2, 7 * k);
    cx.fillStyle = hp > 0.35 ? '#38e07b' : '#ff4d5e'; cx.fillRect(pr.x - bw / 2, pr.y - 7 * k, bw * hp, 5 * k);
  }
  // pickup names when close
  for (const pk of G.pickups) {
    if (!pk[4] || pk[3] !== 'weapon' || Math.hypot(pk[1] - mx, pk[2] - my) > 120) continue;
    const pr = V3.project(pk[1], 40, pk[2], cw, ch); if (!pr) continue;
    const col = RARITY[(G.wp[pk[5]] || {}).rarity] || '#fff', nm = (G.wp[pk[5]] || {}).name || '';
    cx.font = '700 13px Rubik, sans-serif'; cx.lineWidth = 3; cx.strokeStyle = '#000'; cx.fillStyle = col;
    cx.strokeText(nm, pr.x, pr.y); cx.fillText(nm, pr.x, pr.y);
    cx.font = '600 10px Rubik, sans-serif'; cx.fillStyle = '#fff'; cx.strokeText('tap USE', pr.x, pr.y + 13); cx.fillText('tap USE', pr.x, pr.y + 13);
  }
  // damage numbers
  G.floats = G.floats.filter(function (f) { return now - f.t < 800; });
  for (const f of G.floats) {
    const p = (now - f.t) / 800, pr = V3.project(f.x, 56 + p * 30, f.y, cw, ch); if (!pr) continue;
    cx.globalAlpha = 1 - p * p; cx.font = `800 ${f.big ? 22 : 15}px Rubik, sans-serif`; cx.lineWidth = 3; cx.strokeStyle = '#000'; cx.fillStyle = f.c;
    cx.strokeText(f.txt, pr.x, pr.y); cx.fillText(f.txt, pr.x, pr.y); cx.globalAlpha = 1;
  }
  // crosshair at screen centre (the camera looks exactly along the aim direction)
  if (me.al && G.last.ph === 'live') {
    const ax = cw / 2, ay = ch / 2, empty = me.am === 0 && G.wp[me.w].kind !== 'melee';
    cx.strokeStyle = empty ? '#ff4d5e' : G.xhairOn ? '#ffcb2f' : '#ffffff'; cx.lineWidth = 2; cx.globalAlpha = 0.9;
    cx.beginPath(); cx.arc(ax, ay, G.xhairOn ? 7 : 9, 0, 6.3);
    cx.moveTo(ax - 16, ay); cx.lineTo(ax - 7, ay); cx.moveTo(ax + 7, ay); cx.lineTo(ax + 16, ay);
    cx.moveTo(ax, ay - 16); cx.lineTo(ax, ay - 7); cx.moveTo(ax, ay + 7); cx.lineTo(ax, ay + 16); cx.stroke(); cx.globalAlpha = 1;
  }
}
