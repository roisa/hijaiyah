/* Baby Mo Hijaiyah — keep the iPad cool (the same fixes as the Baby Mo app, Dec 2026).
   1. Rest: after 20 s with no touch, every looping decoration pauses (any touch brings it back).
   2. Still pictures: Safari repaints a whole <svg> for every looping animation INSIDE it, so in big pictures
      (the world backgrounds, the home hero) the loops play for 8 s when the picture appears, then stop on a pretty
      frame. HJ.cool.liven(el, ms) lets a picture move again for a moment (a right answer makes the ground cheer).
   3. Quiet sound chip: a Web Audio context is suspended 4 s after its last sound and resumed by the next one.
   Loaded first, before anything makes an audio context. */
(function () {
  "use strict";
  var HJ = window.HJ = window.HJ || {};
  var d = document.documentElement;

  /* ---- 1. rest ---- */
  var last = Date.now(), IDLE = 20000;
  var st = document.createElement("style");
  st.textContent = "html.hj-rest *,html.hj-rest *::before,html.hj-rest *::after{animation-play-state:paused!important}";
  (document.head || d).appendChild(st);
  function resting() { return d.classList.contains("hj-rest"); }
  function wake() { last = Date.now(); if (resting()) d.classList.remove("hj-rest"); }
  ["pointerdown", "pointermove", "touchstart", "keydown", "wheel", "scroll"].forEach(function (e) {
    window.addEventListener(e, wake, { passive: true, capture: true });
  });
  setInterval(function () { if (!resting() && Date.now() - last > IDLE) d.classList.add("hj-rest"); }, 2000);

  /* ---- 2. still pictures ---- */
  var BIG = 0.12, GRACE = 8000, seen = new WeakMap(), t = 0;
  function topSvg(el) { var s = el.ownerSVGElement; while (s && s.ownerSVGElement) s = s.ownerSVGElement; return s; }
  function loops(root) {
    if (!document.getAnimations) return [];
    return document.getAnimations().filter(function (a) {
      try {
        var el = a.effect && a.effect.target;
        return el && el instanceof SVGElement && el.tagName.toLowerCase() !== "svg" && a.effect.getTiming().iterations === Infinity && (!root || root.contains(el));
      } catch (e) { return false; }
    });
  }
  function scan() {
    clearTimeout(t); t = 0;
    var now = Date.now(), vp = Math.max(1, innerWidth * innerHeight), area = new Map(), due = Infinity;
    loops().forEach(function (a) {
      if (a.playState !== "running") return;
      var s = topSvg(a.effect.target); if (!s || s.hasAttribute("data-move")) return;
      if (!area.has(s)) { var r = s.getBoundingClientRect(); area.set(s, r.width * r.height / vp); }
      if (area.get(s) < BIG) return;                       // small pictures keep moving
      var t0 = seen.get(a); if (t0 == null) { seen.set(a, t0 = now); }
      if (now - t0 >= GRACE) { try { a.pause(); } catch (e) {} } else due = Math.min(due, t0 + GRACE);
    });
    if (due < Infinity) t = setTimeout(scan, due - now + 60);
  }
  function soon(ms) { if (!t) t = setTimeout(scan, ms || 700); }
  addEventListener("load", function () { soon(300); });
  ["click", "touchend"].forEach(function (e) { addEventListener(e, function () { soon(900); }, { passive: true, capture: true }); });
  setInterval(function () { soon(1); }, 5000);
  function liven(root, ms) {
    if (!root) return; var now = Date.now();
    loops(root).forEach(function (a) { seen.set(a, now - GRACE + (ms || 4000)); if (a.playState === "paused") { try { a.play(); } catch (e) {} } });
    clearTimeout(t); t = 0; soon((ms || 4000) + 60);
  }

  /* ---- 3. quiet sound chip ---- */
  (function () {
    var P = window.AudioScheduledSourceNode && AudioScheduledSourceNode.prototype;
    if (!P || !P.start || P.start.__hj) return;
    var start = P.start, QUIET = 4000;
    function later(c) {
      clearTimeout(c.__hjT);
      c.__hjT = setTimeout(function () { if (c.__hjN > 0 || c.state !== "running") return; try { c.suspend(); } catch (e) {} }, QUIET);
    }
    P.start = function () {
      var c = this.context, me = this;
      try {
        if (c && c.suspend && !(window.OfflineAudioContext && c instanceof OfflineAudioContext)) {
          c.__hjN = (c.__hjN || 0) + 1; clearTimeout(c.__hjT);
          if (c.state === "suspended") { try { c.resume(); } catch (e) {} }
          var done = false;
          me.addEventListener("ended", function () { if (done) return; done = true; c.__hjN = Math.max(0, c.__hjN - 1); if (!c.__hjN) later(c); });
        }
      } catch (e) {}
      return start.apply(this, arguments);
    };
    P.start.__hj = 1;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { try {
      var Q = class extends AC { constructor(o) { super(o); later(this); } };
      window.AudioContext = Q; if (window.webkitAudioContext) window.webkitAudioContext = Q;
    } catch (e) {} }
    if (AC && AC.prototype.resume) {
      var resume = AC.prototype.resume;
      AC.prototype.resume = function () { var p = resume.apply(this, arguments); if (!(this.__hjN > 0)) later(this); return p; };
    }
  })();

  HJ.cool = { liven: liven, scan: scan, resting: resting, wake: wake };
})();
