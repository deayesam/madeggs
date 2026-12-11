'use strict';
/* MAD EGGS bots.
 * A bot plays through exactly the same path as a human (Game.setInput + Game.action), so it moves at the same speed,
 * fires the same weapons and obeys the same rules. Difficulty only changes reaction time, aim quality and how
 * cleverly it uses dodges and abilities. */
const phys = require('../shared/physics.js');
const COS = require('../shared/cosmetics.js');
const { WEAPONS } = require('./data/weapons');

const NAMES = ['Eggbert', 'Yolko', 'Benedict', 'Omelette Joe', 'Scramblor', 'Sunny D', 'Poachy', 'Shelly', 'Hard-Boiled Hal', 'Egg Norris',
  'Quiche Me', 'Humpty', 'Eggzilla', 'Cluck Norris', 'Over Easy', 'Deviled Dan'];
const LEVELS = {
  easy:   { err: 0.30, react: 0.75, turn: 3.2, strafe: false, dodge: 0,    lead: false, abil: 2.2, sight: 560, cone: 0.40 },
  normal: { err: 0.14, react: 0.42, turn: 5.0, strafe: true,  dodge: 0.25, lead: false, abil: 1.0, sight: 700, cone: 0.24 },
  hard:   { err: 0.05, react: 0.20, turn: 8.5, strafe: true,  dodge: 0.55, lead: true,  abil: 0.3, sight: 900, cone: 0.13 }
};
const WSCORE = { pistol: 1, blades: 4, hammer: 5, bow: 6, grenade: 6, plasma: 7, scatter: 7, rifle: 8, omelette: 9 };
const IDEAL = { pistol: 260, rifle: 330, scatter: 170, plasma: 360, grenade: 340, bow: 420, hammer: 50, blades: 46, omelette: 300 };

const ri = n => Math.floor(Math.random() * n);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

function randomLook() {
  const pick = l => l[ri(l.length)].id;
  return COS.sanitizeLook({ m: pick(COS.MASKS), t: pick(COS.TOPS), b: pick(COS.BOTTOMS), s: pick(COS.SHOES), tc: ri(10), bc: ri(10), sc: ri(10), a: ri(COS.ACCENTS) });
}
// lobby-style entries for the bots (same shape as human lobby players, so Game treats them like anyone else)
function makeBots(count, level, nextId, teamCounts, tdm, taken) {
  const out = [], used = new Set(taken || []);
  for (let i = 0; i < count; i++) {
    let name = NAMES[ri(NAMES.length)], tries = 0;
    while (used.has(name) && tries++ < 30) name = NAMES[ri(NAMES.length)];
    if (used.has(name)) name += ' ' + (i + 1);
    used.add(name);
    const look = randomLook();
    let team = 0;
    if (tdm) { team = teamCounts[0] <= teamCounts[1] ? 0 : 1; teamCounts[team]++; }
    out.push({ id: nextId + i, name, char: look.a, look, team, bot: true, level: LEVELS[level] ? level : 'normal', ready: true, connected: true });
  }
  return out;
}

function initBot(p) {
  p.ai = {
    seq: 0, t: 0, aim: Math.random() * 6.28, jit: 0, jitT: 0, targetId: null, spotT: 0, lostT: 9, lastSeen: null,
    strafeDir: 1, strafeT: 0, goal: null, goalT: 0, sSign: 1, lx: p.x, ly: p.y, chkT: 0, stuckT: 0, stuckAng: 0,
    prevT: null, tvx: 0, tvy: 0, abilT: 0, hpPrev: p.hp, hurtT: 99, reloadT: 0, useT: 0, dodgeT: 0
  };
}

// walk along `ang` if the way is clear, otherwise the nearest clear direction
function steer(g, p, ai, ang) {
  const walls = g.map.walls, look = 64;
  if (phys.ray(p.x, p.y, ang, look, walls) >= look - 2) return ang;
  for (const off of [0.55, 1.1, 1.7, 2.3]) {
    for (const s of [ai.sSign, -ai.sSign]) { const a = ang + off * s; if (phys.ray(p.x, p.y, a, look, walls) >= look - 2) { ai.sSign = s; return a; } }
  }
  return ang + Math.PI;
}

function pickGoal(g, p, ai) {
  // wanted pickups first
  let best = null, bd = 1e9;
  const need = p.hp < 60;
  for (const pk of g.pickups) {
    if (!pk.alive) continue;
    const d = Math.hypot(pk.x - p.x, pk.y - p.y);
    let want = false;
    if (pk.k === 'weapon') want = (WSCORE[pk.w] || 0) > (WSCORE[p.weapon] || 0) + 0.5;
    else if (pk.k === 'health') want = need;
    else if (pk.k === 'charge') want = g.abilitiesOn && p.meter < 70;
    else want = d < 520;
    if (want && d < bd) { bd = d; best = pk; }
  }
  if (best) return { x: best.x, y: best.y, pk: best.id };
  const spots = g.map.spawns.concat(g.map.itemSpots || [], g.map.weaponSpots || []);
  const s = spots[ri(spots.length)];
  return { x: s[0], y: s[1], pk: null };
}

function think(g, p, dt) {
  const ai = p.ai, L = LEVELS[p.level] || LEVELS.normal;
  const inp = { s: ++ai.seq, mx: 0, my: 0, a: ai.aim, f: false };
  if (!p.alive || g.phase !== 'live' || g.has(p, 'ko') || g.has(p, 'timelock')) { g.setInput(p.id, inp); ai.hpPrev = p.hp; return; }
  ai.t += dt;
  if (p.hp < ai.hpPrev - 0.5) ai.hurtT = 0; else ai.hurtT += dt;
  ai.hpPrev = p.hp;
  const w = WEAPONS[p.weapon] || WEAPONS.pistol, melee = w.kind === 'melee';

  /* ---- sense ---- */
  let best = null, bd = 1e9;
  for (const o of g.enemies(p)) {
    const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
    if (d > L.sight || d >= bd || g.has(o, 'phantom')) continue;
    if (phys.ray(p.x, p.y, Math.atan2(dy, dx), d, g.map.walls) < d - 8) continue;
    best = o; bd = d;
  }
  if (best) {
    if (ai.targetId !== best.id) { ai.targetId = best.id; ai.spotT = ai.t; ai.prevT = null; }
    ai.lostT = 0; ai.lastSeen = { x: best.x, y: best.y };
    if (ai.prevT && ai.prevT.id === best.id) { const k = 0.3; ai.tvx += ((best.x - ai.prevT.x) / dt - ai.tvx) * k; ai.tvy += ((best.y - ai.prevT.y) / dt - ai.tvy) * k; }
    ai.prevT = { id: best.id, x: best.x, y: best.y };
  } else { ai.lostT += dt; ai.prevT = null; if (ai.lostT > 4) ai.lastSeen = null; }
  const target = best && (ai.t - ai.spotT) >= L.react ? best : null;

  /* ---- aim ---- */
  let want = ai.aim;
  if (target) {
    let tx = target.x, ty = target.y;
    if (L.lead && w.speed && !melee) { const tt = clamp(bd / w.speed, 0, 0.6); tx += ai.tvx * tt; ty += ai.tvy * tt; }
    want = Math.atan2(ty - p.y, tx - p.x);
  } else if (ai.lastSeen) want = Math.atan2(ai.lastSeen.y - p.y, ai.lastSeen.x - p.x);
  ai.aim += clamp(angDiff(ai.aim, want), -L.turn * dt, L.turn * dt);
  if (ai.t > ai.jitT) { ai.jit = (Math.random() * 2 - 1) * L.err; ai.jitT = ai.t + 0.25; }
  inp.a = ai.aim + (target ? ai.jit : 0);

  /* ---- fire / reload ---- */
  const range = melee ? w.range + 18 : w.range * 0.95;
  if (target && Math.abs(angDiff(ai.aim, want)) < L.cone && bd <= range && !(w.radius && bd < w.radius * 0.9 && !melee)) {
    if (!melee && p.ammo <= 0) { if (ai.reloadT <= 0) { g.action(p.id, 'reload'); ai.reloadT = 1.2; } } else inp.f = true;
  }
  ai.reloadT -= dt;
  if (!melee && !inp.f && ai.reloadT <= 0 && (p.ammo <= 0 || (!target && p.ammo < w.mag * 0.3)) && p.reloadT <= 0) { g.action(p.id, 'reload'); ai.reloadT = 1.5; }

  /* ---- move ---- */
  let heading = null, speedK = 1, stuck = false;
  if (ai.t < ai.stuckT) heading = ai.stuckAng;
  else if (target) {
    const dir = Math.atan2(target.y - p.y, target.x - p.x), ideal = IDEAL[p.weapon] || 280;
    let radial = 0;
    if (melee) radial = bd > 34 ? 1 : 0; else if (bd > ideal + 50) radial = 1; else if (bd < ideal - 60) radial = -1;
    if (p.hp < 28 && !melee) radial = -1;
    if (L.strafe && ai.t > ai.strafeT) { ai.strafeDir = Math.random() < 0.5 ? -1 : 1; ai.strafeT = ai.t + 0.7 + Math.random() * 1.1; }
    const sx = L.strafe ? ai.strafeDir * (melee ? 0.5 : 0.9) : 0;
    const vx = Math.cos(dir) * radial + Math.cos(dir + Math.PI / 2) * sx, vy = Math.sin(dir) * radial + Math.sin(dir + Math.PI / 2) * sx;
    if (Math.abs(vx) + Math.abs(vy) > 0.05) heading = Math.atan2(vy, vx);
    if (L.dodge && ai.t > ai.dodgeT) { ai.dodgeT = ai.t + 1; if (Math.random() < L.dodge * 0.5) g.action(p.id, 'jump'); }
  } else {
    // no enemy in sight: hunt the last known position, else go for pickups / roam the map
    if (ai.lastSeen && ai.lostT < 4) { const dx = ai.lastSeen.x - p.x, dy = ai.lastSeen.y - p.y; if (Math.hypot(dx, dy) > 50) heading = Math.atan2(dy, dx); }
    if (heading === null) {
      if (!ai.goal || ai.t > ai.goalT || Math.hypot(ai.goal.x - p.x, ai.goal.y - p.y) < 40) { ai.goal = pickGoal(g, p, ai); ai.goalT = ai.t + 7; }
      heading = Math.atan2(ai.goal.y - p.y, ai.goal.x - p.x);
      if (p.reloadT > 0 || p.ammo <= 0) speedK = 0.7;
    }
  }
  if (heading !== null) {
    const a = steer(g, p, ai, heading);
    inp.mx = Math.cos(a) * speedK; inp.my = Math.sin(a) * speedK;
    // hop over low cover that is in the way
    if (a !== heading || phys.ray(p.x, p.y, heading, 40, g.map.walls) < 38) { if (p.jumpCd <= 0 && Math.random() < 0.15) g.action(p.id, 'jump'); }
  }
  // stuck detection: not getting anywhere for half a second -> pick a random way out
  ai.chkT += dt;
  if (ai.chkT >= 0.5) {
    const moved = Math.hypot(p.x - ai.lx, p.y - ai.ly);
    if (heading !== null && moved < 10 && ai.t >= ai.stuckT) { stuck = true; ai.stuckAng = Math.random() * Math.PI * 2; ai.stuckT = ai.t + 0.8; ai.goal = null; if (p.jumpCd <= 0) g.action(p.id, 'jump'); }
    ai.lx = p.x; ai.ly = p.y; ai.chkT = 0;
  }
  void stuck;

  /* ---- grab a better weapon when standing on one ---- */
  ai.useT -= dt;
  if (ai.useT <= 0) {
    for (const pk of g.pickups) {
      if (pk.alive && pk.k === 'weapon' && (WSCORE[pk.w] || 0) > (WSCORE[p.weapon] || 0) && Math.hypot(pk.x - p.x, pk.y - p.y) < 50) { g.action(p.id, 'interact'); ai.useT = 1; break; }
    }
  }

  /* ---- abilities ---- */
  if (g.abilitiesOn && g.revealed && p.ability && p.meter >= 100) {
    let ok = false;
    const vis = !!target, hurt = ai.hurtT < 1.0;
    switch (p.ability) {
      case 'thunder': case 'timelock': case 'frost': case 'gravity': ok = vis && bd < 480; break;
      case 'berserk': ok = vis && bd < 360; break;
      case 'clone': case 'chaos': ok = vis; break;
      case 'phantom': case 'fortress': ok = (hurt && p.hp < 70) || (vis && p.hp < 45); break;
      case 'healing': ok = p.hp < 65; break;
      case 'portal': ok = vis && bd > 420; break;
      default: ok = false;   // phoenix is passive
    }
    if (ok) { ai.abilT += dt; if (ai.abilT >= L.abil) { g.action(p.id, 'ability'); ai.abilT = 0; } } else ai.abilT = 0;
  }
  g.setInput(p.id, inp);
}

module.exports = { makeBots, initBot, think, LEVELS, NAMES };
