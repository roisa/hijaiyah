/* Baby Mo Hijaiyah — sound.
   Arabic: recorded clip (audio/huruf, the same Google voice as the Baby Mo app) → phone's Arabic voice.
   Qur'an verses: murottal file audio/quran/SSSAAA.mp3 (tools/fetch-murottal.sh) → on the web only, the
   everyayah.com stream → phone voice as the very last resort.
   Mo's lines: a recorded clip (audio/lines, window.HJ_LINES, made by tools/voice/gen.py or a real-voice
   recording) → the phone's Indonesian / English voice (can be switched off by the parent).
   Effects are synthesised with WebAudio, so there are no extra files. */
(function () {
  var A = {}, cur = null, seqToken = 0;
  var ctx = null;
  function ac() {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; } }
    if (ctx && ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
  A.unlock = function () { ac(); };
  A.ac = function () { return ac(); };          // the race music / engine use the same audio context

  function norm(t) { return String(t || "").normalize("NFC").replace(/ـ/g, "").replace(/\s+/g, " ").trim(); }
  function clipFor(t) {
    t = norm(t);
    var m = window.HIJ_VOICE, m2 = window.HJ_VOICE_EXTRA;
    if (m && m[t]) return "audio/huruf/" + m[t];
    if (m2 && m2[t]) return "audio/extra/" + m2[t];
    return null;
  }
  A.hasClip = function (t) { return !!clipFor(t); };
  A.clipUrl = function (t) { return clipFor(t); };

  /* ---------- sounds that play without a tap (the race calls a letter as an arch comes) ----------
     Phones block <audio> that starts without a tap, so these clips are decoded once and played through the
     (already unlocked) Web Audio context: instant, never blocked, never queued behind Mo's talking. */
  function buf(t) {
    t = norm(t); var u = clipFor(t), c = ac(); if (!u || !c) return Promise.reject();
    return ubuf(u);                                  // one shared cache with the clips below (no clip decoded twice)
  }
  A.preload = function (list) { (list || []).forEach(function (t) { buf(t).catch(function () {}); }); };
  var nowSrc = null;
  A.sayNow = function (au) {
    A.stop(); if (nowSrc) { try { nowSrc.stop(); } catch (e) {} nowSrc = null; }
    var t = Array.isArray(au) ? au[0] : au, c = ac();
    return buf(t).then(function (b) {
      return new Promise(function (res) { var s = c.createBufferSource(), g = c.createGain(); g.gain.value = 1.15; s.buffer = b; s.connect(g); g.connect(c.destination); s.onended = res; s.start(); nowSrc = s; setTimeout(res, b.duration * 1000 + 300); });
    }).catch(function () { return A.say(au); });
  };

  var voices = [];
  function loadVoices() { try { voices = speechSynthesis.getVoices() || []; } catch (e) {} }
  if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
  function voiceFor(lang) {
    var v = voices.filter(function (x) { return x.lang && x.lang.toLowerCase().indexOf(lang) === 0; });
    // prefer good local voices (Majed / Maged on Apple, Google on Android)
    v.sort(function (a, b) { return (b.localService ? 1 : 0) - (a.localService ? 1 : 0); });
    return v[0] || null;
  }
  function tts(text, lang, rate) {
    return new Promise(function (res) {
      if (!window.speechSynthesis) return setTimeout(res, 400);
      try {
        var u = new SpeechSynthesisUtterance(text);
        u.lang = lang === "ar" ? "ar-SA" : lang === "en" ? "en-US" : "id-ID";
        var v = voiceFor(lang === "ar" ? "ar" : lang); if (v) u.voice = v;
        u.rate = rate || (lang === "ar" ? 0.75 : 1.0); u.pitch = lang === "ar" ? 1 : 1.15;
        var done = false, fin = function () { if (!done) { done = true; res(); } };
        u.onend = fin; u.onerror = fin;
        setTimeout(fin, 1500 + text.length * 220);
        speechSynthesis.speak(u);
      } catch (e) { res(); }
    });
  }
  /* Every clip plays through Web Audio once the first tap has unlocked it. iOS blocks an <audio> element that
     starts from a timer (a level intro, "Great!", the race start), and the old fallback then read the line with the
     phone's own voice — on iPhone a woman's voice (Damayanti / Samantha). Web Audio has no such limit. */
  // decoded clips are big (about 190 KB a second), so only the 60 most recently used stay in memory
  var ubufs = {}, uorder = [], UMAX = 60;
  function ubuf(url) {
    var at = uorder.indexOf(url); if (at >= 0) uorder.splice(at, 1); uorder.push(url);
    while (uorder.length > UMAX) delete ubufs[uorder.shift()];
    if (!ubufs[url]) {
      ubufs[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error("audio"); return r.arrayBuffer(); })
        .then(function (ab) { return new Promise(function (res, rej) { ctx.decodeAudioData(ab, res, rej); }); });
      ubufs[url].catch(function () { delete ubufs[url]; });
    }
    return ubufs[url];
  }
  function playUrl(url, rate) {
    var c = ctx;
    if (c && c.state === "running" && window.fetch) {
      var tok = seqToken;                     // A.stop() bumps seqToken: a clip stopped while loading must not start later
      return ubuf(url).then(function (b) {
        if (tok !== seqToken) return;
        return new Promise(function (res) {
          var src = c.createBufferSource(), done = false, fin = function () { if (!done) { done = true; res(); } };
          src.buffer = b; src.playbackRate.value = rate || 1; src.connect(c.destination); src.onended = fin;
          cur = { pause: function () { try { src.stop(); } catch (e) {} fin(); } };
          src.start(); setTimeout(fin, b.duration / (rate || 1) * 1000 + 600);
        });
      }, function () { return htmlPlay(url, rate); });
    }
    return htmlPlay(url, rate);
  }
  function htmlPlay(url, rate) {
    return new Promise(function (res, rej) {
      var a = new Audio(url), done = false, fin = function () { if (!done) { done = true; res(); } };
      cur = { pause: function () { try { a.pause(); } catch (e) {} fin(); } };
      setTimeout(fin, 12000);                 // never hang (a stalled or paused clip)
      a.addEventListener("loadedmetadata", function () { if (isFinite(a.duration)) setTimeout(res, (a.duration / (rate || 1)) * 1000 + 800); });   // never hang on a lost "ended"
      a.playbackRate = rate || 1;
      a.onended = fin;
      a.onerror = function () { if (!done) { done = true; rej(new Error("audio")); } };
      var p = a.play(); if (p && p.catch) p.catch(rej);
    });
  }
  A.stop = function () {
    talkP = null;
    if (lineEnd) { var le = lineEnd; lineEnd = null; le(); }
    seqToken++;
    if (cur) { try { cur.pause(); } catch (e) {} cur = null; }
    if (nowSrc) { try { nowSrc.stop(); } catch (e) {} nowSrc = null; }
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {}
  };

  // say one Arabic text
  function noQ() { if (A.onNoAyah) A.onNoAyah(); return Promise.resolve(); }
  // a Qur'an word or phrase plays the real recitation of the ayah it comes from (never a computer voice)
  function playAyah(sNum, aNum) {
    var f = A.ayahFile(sNum, aNum), local = "audio/quran/" + f, cdn = "https://everyayah.com/data/" + A.reciter + "/" + f;
    var allowCdn = !window.HJ_APP_BUILD && (HJ.store ? HJ.store.get().settings.cdn !== false : true);
    return playUrl(local).catch(function () { return allowCdn ? playUrl(cdn).catch(noQ) : noQ(); });
  }
  A.qref = function (t) { var r = HJ.QTEXT && HJ.QTEXT[norm(t)]; return Array.isArray(r) ? r : null; };
  function sayOne(t) {
    var c = clipFor(t);
    // Qur'an words are never read by the phone's computer voice: no recorded clip → silence (and the one-time "no audio" note)
    var isQ = HJ.QTEXT && HJ.QTEXT[norm(t)];
    if (c) return playUrl(c).catch(function () { return isQ ? noQ() : false; });      // never the phone voice when Mo's clip exists
    if (isQ) { var ref = A.qref(t), su = ref && HJ.surah && HJ.surah(ref[0]); return su ? playAyah(su.number, ref[1]) : noQ(); }
    return tts(t, "ar");
  }

  // au: "text" | ["text", …] (read one by one, onEach(i) for highlighting)
  // an instruction Mo is speaking finishes first, then the Arabic sound plays (so a pre-reader hears both)
  var talkP = null;
  A.say = function (au, onEach, gap) {
    if (talkP) { var tp = talkP, tok = seqToken; return tp.then(function () { if (tok !== seqToken) return false; if (talkP === tp) talkP = null; return A.say(au, onEach, gap); }); }
    A.stop();
    var my = ++seqToken;
    var list = Array.isArray(au) ? au : [au];
    var i = 0;
    return new Promise(function (res) {
      function next() {
        if (my !== seqToken) return res(false);
        if (i >= list.length) { onEach && onEach(-1); return res(true); }
        onEach && onEach(i);
        sayOne(list[i]).then(function () { i++; setTimeout(next, list.length > 1 ? (gap || 260) : 0); });
      }
      next();
    });
  };

  // Murottal for one ayah
  A.reciter = "Husary_128kbps";
  A.ayahFile = function (sNum, aNum) { return ("00" + sNum).slice(-3) + ("00" + aNum).slice(-3) + ".mp3"; };
  A.ayah = function (sNum, aNum, text) {
    A.stop();
    var f = A.ayahFile(sNum, aNum), my = ++seqToken;
    var local = "audio/quran/" + f, cdn = "https://everyayah.com/data/" + A.reciter + "/" + f;
    var allowCdn = !window.HJ_APP_BUILD && (HJ.store ? HJ.store.get().settings.cdn !== false : true);
    // never a computer voice for the Qur'an: with no recording, a parent reads it (talaqqi) — the caller shows a note
    function none() { if (my === seqToken && A.onNoAyah) A.onNoAyah(); return false; }
    return playUrl(local).catch(function () {
      if (my !== seqToken) return;
      if (allowCdn) return playUrl(cdn).catch(none);
      return none();
    });
  };

  // Mo talks (Indonesian / English): the recorded line when there is one, else the phone's voice.
  // Key = lang + "|" + normalised spoken text (same rules as tools/voice/voicekey.js; tools/voice/test-keys.js checks).
  var EMO = /\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uD83E[\uDC00-\uDEFF]|\uDB40[\uDC20-\uDC7F]|[\u2190-\u21FF\u2300-\u23FF\u25A0-\u25FF\u2600-\u27BF\u2B00-\u2BFF\uFE00-\uFE0F\u200D\u20E3\u00A9\u00AE\u2122\u2139\u3030\u303D\u3297\u3299]/g;
  var EDGE = "\\s.,!?;:\u2026\u060C\u061B\u061F\u06D4\u3002'\"()\\[\\]\\-\u2014\u2022\u00B7*~_";
  var LEAD = new RegExp("^[" + EDGE + "]+"), TRAIL = new RegExp("[" + EDGE + "]+$");
  function spoken(text) { return String(text).replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, "").replace(/[ء-يً-ْ]+/g, "").trim(); }
  function lnorm(t) {
    var s = String(t == null ? "" : t);
    try { s = s.normalize("NFC"); } catch (e) {}
    return s.replace(EMO, "").replace(/[\u2018\u2019\u02BC`\u00B4]/g, "'").replace(/[\u201C\u201D\u201E\u00AB\u00BB]/g, '"').replace(/[\u2012\u2013\u2015]/g, "\u2014")
      .replace(/\s+/g, " ").replace(/ ([,.!?;:\u2026])/g, "$1").replace(/\s*\u2014\s*/g, " \u2014 ")
      .replace(/([.!?\u2026\u061F])[.!?\u2026\u061F]+/g, "$1").trim().replace(/\u0640/g, "").replace(LEAD, "").replace(TRAIL, "").toLowerCase();
  }
  A.lineText = spoken;
  A.lineKey = function (text, lang) { return (lang || "id") + "|" + lnorm(spoken(text)); };
  function lineFor(text, lang) { var m = window.HJ_LINES, f = m && m[A.lineKey(text, lang)]; return f ? "audio/lines/" + f : null; }
  var lineEnd = null;
  /* A line with no clip of its own (it has the child's name in it, or it is two lines joined) is spoken sentence by
     sentence with the clips that exist: "Assalamu'alaikum, Azka! Sebelum tidur…" = the "Assalamu'alaikum!" clip, then
     the "Sebelum tidur…" clip (the name stays in the speech bubble). Only when every part has a clip; otherwise null
     and the phone's voice reads the whole line as before. */
  function partClips(text, lang) {
    var ps = String(text).match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g); if (!ps) return null;
    var out = [];
    for (var i = 0; i < ps.length; i++) {
      var x = ps[i].trim(); if (!x) continue;
      var f = lineFor(x, lang) || lineFor(x.replace(/,\s*[^,.!?…]+([.!?…]+)$/, "$1"), lang);   // "Salam, <name>!" → "Salam!"
      if (!f) return null;
      out.push({ f: f, t: spoken(x) });
    }
    return out.length > 1 || (out.length === 1 && out[0].t !== spoken(text)) ? out : null;
  }
  function playLine(url, t) {          // resolves when the clip ends or A.stop() cuts it (like a cancelled TTS)
    return new Promise(function (res, rej) {
      var done = false, end = function (e) { if (done) return; done = true; if (lineEnd === fin) lineEnd = null; e ? rej(e) : res(); }, fin = function () { end(); };
      lineEnd = fin; setTimeout(fin, 4000 + t.length * 220);
      playUrl(url).then(fin, function (e) { end(e || new Error("audio")); });
    });
  }
  A.talk = function (text, lang) {
    if (HJ.store && HJ.store.get().settings.moVoice === false) return Promise.resolve();
    if (!text) return Promise.resolve();
    A.stop();
    lang = lang || "id";
    // a line with the child's name ("Assalamu'alaikum, Azka! …") plays the clip made without the name
    var t = spoken(text), c = lineFor(text, lang) || lineFor(String(text).replace(/,\s*[^,.!?…]+([.!?…])/, "$1"), lang), my = seqToken, parts = c ? null : partClips(text, lang);
    var p = c ? playLine(c, t).catch(function () {})
      : parts ? parts.reduce(function (q, pc) { return q.then(function () { if (my === seqToken) return playLine(pc.f, pc.t); }); }, Promise.resolve()).catch(function () {})
      : tts(t, lang, 1.02);
    talkP = p; p.then(function () { if (talkP === p) talkP = null; });
    return p;
  };

  /* ---------- effects ---------- */
  function tone(f, d, type, vol, when, slide) {
    var c = ac(); if (!c) return;
    if (HJ.store && HJ.store.get().settings.sfx === false) return;
    var t = c.currentTime + (when || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type || "sine"; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.18, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + d + 0.02);
  }
  A.fx = {
    tap: function () { tone(660, 0.07, "triangle", 0.12); },
    good: function () { tone(784, 0.12, "triangle", 0.2); tone(1175, 0.18, "triangle", 0.18, 0.09); },
    bad: function () { tone(240, 0.22, "sawtooth", 0.07, 0, 150); },
    pop: function () { tone(500, 0.08, "square", 0.08, 0, 1200); tone(900, 0.06, "sine", 0.12, 0.03); },
    coin: function () { tone(988, 0.08, "square", 0.08); tone(1319, 0.2, "square", 0.08, 0.07); },
    step: function () { tone(330, 0.05, "triangle", 0.1); },
    whoosh: function () { tone(300, 0.25, "sine", 0.08, 0, 900); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.22, "triangle", 0.18, i * 0.12); }); tone(1319, 0.5, "triangle", 0.16, 0.5); },
    star: function (i) { tone(880 + i * 220, 0.2, "triangle", 0.18); },
    combo: function (n) { var b = 523 + Math.min(n, 12) * 30; [0, 4, 7, 12].forEach(function (s, i) { tone(b * Math.pow(2, s / 12), 0.16, "triangle", 0.15, i * 0.07); }); },
    unlock: function () { tone(392, 0.12, "square", 0.07); tone(784, 0.1, "triangle", 0.16, 0.1); [1047, 1319, 1568].forEach(function (f, i) { tone(f, 0.25, "triangle", 0.14, 0.22 + i * 0.09); }); },
    note: function (i) { var sc = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760]; tone(sc[i % sc.length], 0.11, "sine", 0.1); },
    sparkle: function () { tone(1568, 0.08, "sine", 0.08); tone(2093, 0.1, "sine", 0.06, 0.05); },
    lose: function () { [440, 392, 330].forEach(function (f, i) { tone(f, 0.25, "triangle", 0.14, i * 0.18); }); }
  };

  /* ---------- record yourself (stays on the device, never uploaded) ---------- */
  var rec = null, chunks = [], stream = null;
  A.canRecord = function () { return !!(navigator.mediaDevices && window.MediaRecorder); };
  A.recStart = function () {
    A.stop();
    return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      stream = s; chunks = [];
      rec = new MediaRecorder(s);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.start();
    });
  };
  A.recStop = function () {
    return new Promise(function (res) {
      if (!rec) return res(null);
      rec.onstop = function () {
        var blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        stream && stream.getTracks().forEach(function (t) { t.stop(); });
        rec = null; res(URL.createObjectURL(blob));
      };
      rec.stop();
    });
  };
  A.playUrl = function (u) { A.stop(); return playUrl(u).catch(function () {}); };

  window.HJ = window.HJ || {}; HJ.audio = A;
})();
