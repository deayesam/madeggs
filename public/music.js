'use strict';
/* MAD EGGS background music: a menu theme plus one battle track per game mode.
 * Tracks crossfade into each other, loop with an overlapping crossfade, pause when the app is hidden,
 * and start on the first tap (browsers block autoplay). Needs the globals S (settings) and G (match) from index.html. */
const Music = (function () {
  const SRC = { menu: ['/audio/menu.mp3', '/audio/Menu.mp3'], ffa: ['/audio/ffa.mp3', '/audio/FFA.mp3'], tdm: ['/audio/tdm.mp3', '/audio/TDM.mp3'] };
  const XF = 3.5, TICK = 100;
  let layers = [], cur = null, blocked = false, hidden = false;   // blocked: autoplay was refused

  function level(key) {
    const s = S.set || {};
    if (s.music === false) return 0;
    return (key === 'menu' ? 0.6 : 0.15) * (typeof s.musicVol === 'number' ? s.musicVol : 1);
  }
  function start(L) { try { const p = L.el.play(); if (p && p.catch) p.catch(function () { blocked = true; }); } catch (e) { blocked = true; } }
  function spawn(key, fadeS) {
    const src = SRC[key]; if (!src) return null;
    const L = { key: key, el: new Audio(), v: 0, t: 1, fadeS: fadeS || 1.6, next: false, i: 0, dead: false };
    L.el.preload = 'auto'; L.el.volume = 0;
    const load = function () { L.el.src = src[L.i]; start(L); };
    L.el.addEventListener('error', function () { if (L.i + 1 < src.length) { L.i++; load(); } else L.dead = true; });
    L.el.addEventListener('ended', function () { if (L.t === 1 && !L.next) { L.el.currentTime = 0; start(L); } });   // safety net if the crossfade was missed
    load(); layers.push(L); return L;
  }
  function wanted() {
    if (S.screen === 'game' && typeof G !== 'undefined' && G) return S.set.battleMusic === false ? null : (G.mode === 'tdm' ? 'tdm' : 'ffa');   // null = no match music
    return 'menu';
  }
  function setTrack(key) {
    if (key === cur) return;
    cur = key;
    layers.forEach(function (L) { L.t = 0; L.fadeS = 1.2; });
    if (!hidden && key) spawn(key);
  }
  function sync() { setTrack(wanted()); }

  function tick() {
    const dt = TICK / 1000;
    for (let i = 0; i < layers.length; i++) {
      const L = layers[i], step = dt / L.fadeS;
      L.v += Math.max(-step, Math.min(step, L.t - L.v));
      L.el.volume = Math.max(0, Math.min(1, L.v * level(L.key)));
      const d = L.el.duration;
      if (L.t === 1 && !L.next && isFinite(d) && d > XF * 2 && L.el.currentTime > d - XF) { L.next = true; L.t = 0; L.fadeS = XF; spawn(L.key, XF); }
    }
    layers = layers.filter(function (L) {
      if (L.dead || (L.t === 0 && L.v <= 0.001)) { try { L.el.pause(); L.el.removeAttribute('src'); } catch (e) { /* ok */ } return false; }
      return true;
    });
  }
  function unlock() {   // any tap: start every track that should be playing but is still paused (autoplay was blocked)
    if (!layers.length && cur) { const k = cur; cur = null; setTrack(k); return; }
    if (!hidden) layers.forEach(function (L) { if (L.el.paused && L.t > 0) start(L); });
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(function (ev) { document.addEventListener(ev, unlock, { passive: true }); });
  document.addEventListener('visibilitychange', function () {
    hidden = document.hidden;
    if (hidden) layers.forEach(function (L) { try { L.el.pause(); } catch (e) { /* ok */ } });
    else if (cur) { if (!layers.length) { const k = cur; cur = null; setTrack(k); } else layers.forEach(start); }
  });
  setInterval(tick, TICK);
  sync();
  return { sync: sync, _tick: tick, _layers: function () { return layers; }, _setHidden: function (h) { hidden = h; } };
})();
