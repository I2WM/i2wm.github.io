// FujinSplat project page: the work (mosaic + reveal on one clock), findings, the method step by step,
// every method at the same novel view, results, publication dialogs, and the page's scroll motion.
(function () {
  "use strict";
  document.documentElement.classList.add("js");
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = v => Math.max(0, Math.min(100, v));
  const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");
  const once = (el, fn, opts) => {
    const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); fn(); } }, opts || { threshold: 0.5 });
    io.observe(el);
  };

  // ---------------------------------------------------------------- drag / keyboard reveal, with a one-time sweep hint
  function bindReveal(stage, onSplit, names) {
    const divider = $(".comparison-divider", stage), handle = $(".comparison-handle", stage);
    let split = 50, touched = false, anim = 0;
    const set = v => {
      split = clamp(v);
      divider.style.left = split + "%";
      stage.classList.toggle("hide-left", split < 14);
      stage.classList.toggle("hide-right", split > 86);
      const w = stage.clientWidth, x = w * split / 100, edge = 24;
      handle.style.marginLeft = (x < edge ? edge - x : x > w - edge ? w - edge - x : 0).toFixed(1) + "px";
      handle.setAttribute("aria-valuenow", String(Math.round(split)));
      handle.setAttribute("aria-valuetext", Math.round(split) + " percent " + names()[0] + ", " + (100 - Math.round(split)) + " percent " + names()[1]);
      onSplit(split);
    };
    const stop = () => { touched = true; if (anim) { cancelAnimationFrame(anim); anim = 0; } };
    const toPointer = e => { const r = stage.getBoundingClientRect(); set((e.clientX - r.left) / r.width * 100); };
    let touch = null;
    stage.addEventListener("pointerdown", e => {
      if (!e.isPrimary || e.button !== 0) { return; }
      stop();
      if (e.pointerType === "touch") { touch = { x: e.clientX, y: e.clientY, id: e.pointerId }; return; }
      stage.setPointerCapture(e.pointerId);
      handle.focus({ preventScroll: true });
      toPointer(e);
    });
    stage.addEventListener("pointermove", e => {
      if (touch && e.pointerId === touch.id) {
        const dx = Math.abs(e.clientX - touch.x), dy = Math.abs(e.clientY - touch.y);
        if (dx > 8 && dx > dy) { stage.setPointerCapture(e.pointerId); touch = null; toPointer(e); }
        else if (dy > 8) { touch = null; }
        return;
      }
      if (stage.hasPointerCapture(e.pointerId)) { toPointer(e); }
    });
    stage.addEventListener("pointercancel", () => { touch = null; });
    const up = e => { if (stage.hasPointerCapture(e.pointerId)) { stage.releasePointerCapture(e.pointerId); } };
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    handle.addEventListener("keydown", e => {
      const step = e.shiftKey ? 10 : 1;
      const next = { ArrowLeft: split - step, ArrowDown: split - step, ArrowRight: split + step, ArrowUp: split + step,
        PageDown: split - 10, PageUp: split + 10, Home: 0, End: 100 }[e.key];
      if (next !== undefined) { e.preventDefault(); stop(); set(next); }
    });
    // the first time the stage is well in view, the divider travels once across and back, to show it can be dragged
    const hint = () => {
      if (touched || REDUCED.matches) { return; }
      const keys = [[0, 50], [0.32, 26], [0.72, 74], [1, 50]], dur = 1100;
      let t0 = null;
      const ease = x => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
      const tick = now => {
        if (touched) { return; }
        if (t0 === null) { t0 = now; }
        const u = Math.min(1, (now - t0) / dur);
        let k = 1;
        while (k < keys.length - 1 && u > keys[k][0]) { k++; }
        const a = keys[k - 1], b = keys[k], f = ease((u - a[0]) / (b[0] - a[0]));
        set(a[1] + (b[1] - a[1]) * f);
        anim = u < 1 ? requestAnimationFrame(tick) : 0;
      };
      anim = requestAnimationFrame(tick);
    };
    set(50);
    return { get: () => split, hint };
  }

  // ---------------------------------------------------------------- 01 the work
  // The right-hand video is the master clock; the mosaic follows it on the same 12-second loop.
  // Each frame of the right-hand video holds both renderings side by side; one decoded frame is
  // frozen and both halves are drawn from it, so the two sides can never drift apart.
  function initShowcase() {
    const wrap = $("[data-showcase]");
    if (!wrap) { return; }
    const stage = $(".showcase-main", wrap), media = $(".showcase-decoder", wrap), mosaic = $(".showcase-mosaic", wrap);
    const canvas = $(".showcase-canvas", wrap), poster = $(".showcase-poster", wrap), loop = $(".loop-line", wrap);
    const btn = $("[data-toggle]", wrap), status = $(".comparison-video-status", wrap), label = $("span", btn);
    const W = canvas.width, H = canvas.height, DUR = 12;
    const snap = document.createElement("canvas");
    snap.width = 2 * W; snap.height = H;
    const sctx = snap.getContext("2d"), ctx = canvas.getContext("2d");
    let split = 50, intent = "auto", visible = false, ready = false, frameCb = null, suspended = false, loaded = false;

    const paint = () => {
      ctx.drawImage(snap, W, 0, W, H, 0, 0, W, H);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W * split / 100, H); ctx.clip();
      ctx.drawImage(snap, 0, 0, W, H, 0, 0, W, H);
      ctx.restore();
      stage.classList.add("has-frame");
    };
    const fromPoster = () => { if (!ready && poster.naturalWidth) { sctx.drawImage(poster, 0, 0, 2 * W, H); paint(); } };
    if (poster.complete) { fromPoster(); } else { poster.addEventListener("load", fromPoster); }
    const capture = () => {
      if (media.readyState < 2 || media.seeking) { return; }
      sctx.drawImage(media, 0, 0, 2 * W, H);
      paint();
      if (loop && media.duration) { loop.style.setProperty("--loop", (media.currentTime / media.duration).toFixed(4)); }
    };
    const cancelFrames = () => {
      if (frameCb === null) { return; }
      if (media.cancelVideoFrameCallback) { media.cancelVideoFrameCallback(frameCb); } else { cancelAnimationFrame(frameCb); }
      frameCb = null;
    };
    const scheduleFrames = () => {
      cancelFrames();
      if (media.paused) { return; }
      const tick = () => { capture(); scheduleFrames(); };
      frameCb = media.requestVideoFrameCallback ? media.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    };
    const drift = () => {
      let d = mosaic.currentTime - media.currentTime;
      if (d > DUR / 2) { d -= DUR; }
      if (d < -DUR / 2) { d += DUR; }
      return d;
    };
    const setButton = playing => {
      btn.classList.toggle("is-playing", playing);
      label.textContent = playing ? "Pause" : "Play";
      btn.setAttribute("aria-label", playing ? "Pause the videos" : "Play the videos");
    };
    const pauseAll = () => { media.pause(); mosaic.pause(); cancelFrames(); };
    const playAll = async () => {
      if (media.readyState < 1 || !visible || document.hidden || suspended || intent === "pause" || (REDUCED.matches && intent === "auto")) { return; }
      try {
        if (mosaic.readyState >= 1) {
          if (Math.abs(drift()) > 0.12) { mosaic.currentTime = media.currentTime; }
          await mosaic.play();
        }
        if (suspended) { pauseAll(); return; }
        await media.play();
        if (suspended) { pauseAll(); }
      } catch (e) {
        if (e.name === "AbortError") { return; }
        intent = "pause";
        status.hidden = false;
        status.textContent = "Automatic playback was blocked. Press Play to start.";
      }
    };
    const load = () => {
      if (loaded) { return; }
      loaded = true;
      mosaic.preload = media.preload = "auto";
      mosaic.src = mosaic.dataset.src;
      media.src = media.dataset.src;
    };

    btn.addEventListener("click", () => {
      if (!ready) { return; }
      if (media.paused) { intent = "play"; status.hidden = true; playAll(); }
      else { intent = "pause"; pauseAll(); }
    });
    media.addEventListener("loadedmetadata", () => {
      if (media.videoWidth !== 2 * W || media.videoHeight !== H) { intent = "pause"; media.pause(); status.hidden = false; status.textContent = "The video does not match this comparison."; return; }
      ready = true; btn.disabled = false; playAll();
    });
    media.addEventListener("loadeddata", () => { ready = true; btn.disabled = false; capture(); playAll(); });
    media.addEventListener("canplay", playAll);
    media.addEventListener("play", () => { setButton(true); scheduleFrames(); });
    media.addEventListener("pause", () => { setButton(false); cancelFrames(); capture(); });
    media.addEventListener("seeked", capture);
    media.addEventListener("error", () => { ready = false; btn.disabled = true; status.hidden = false; status.textContent = "Video unavailable."; });
    media.addEventListener("timeupdate", () => {
      if (mosaic.readyState < 2 || mosaic.seeking) { return; }
      // both loops share one duration, so drift is measured on the circle: the wrap at the loop point is not drift
      if (Math.abs(drift()) > 0.12) { mosaic.currentTime = media.currentTime; }
      // the browser may pause the heavier mosaic by itself; keep it on the master clock
      if (!suspended && !media.paused && mosaic.paused) { mosaic.play().catch(() => {}); }
    });
    mosaic.addEventListener("loadeddata", () => { if (!media.paused) { playAll(); } });
    mosaic.addEventListener("pause", () => { if (!suspended && !media.paused && intent !== "pause") { mosaic.play().catch(() => {}); } });

    new IntersectionObserver(es => { if (es[0].isIntersecting) { load(); } }, { rootMargin: "200px 0px" }).observe(wrap);
    new IntersectionObserver(es => {
      const e = es[0];
      visible = e.isIntersecting && e.intersectionRatio > 0.05;
      if (!visible) { pauseAll(); } else { playAll(); }
    }, { threshold: [0, 0.05, 0.15] }).observe(stage);
    document.addEventListener("visibilitychange", () => { if (document.hidden) { pauseAll(); } else { playAll(); } });
    document.addEventListener("filmplaying", e => { suspended = Boolean(e.detail); if (suspended) { pauseAll(); } else { playAll(); } });
    if (REDUCED.addEventListener) { REDUCED.addEventListener("change", e => { if (e.matches) { intent = "pause"; pauseAll(); } }); }
    const rv = bindReveal(stage, v => { split = v; if (stage.classList.contains("has-frame")) { paint(); } }, () => ["3DGS", "FujinSplat"]);
    once(stage, () => setTimeout(rv.hint, 200), { threshold: 0.6 });
  }

  // ---------------------------------------------------------------- 02 findings: three figures drawn from the measurements
  // RATIO: the share of light to remove, the light ratio and the optical thickness of the eight rooms (medians); across
  // the rooms the Spearman correlation is 0.90 with the light ratio and 0.19 with the thickness.
  // I: the residual hazy - clean of 3,000 unclipped pixels of one paired view of Futaba, white-balanced camera RAW, as
  // points in camera RGB (int16 triplets / 20000 in base64; scaled by the 99.5th percentile of |along|), and its
  // leading color direction.
  const RESIDUAL3 = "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";
  const U1 = [0.5094, 0.5685, 0.6459];
  const ALONG = [-0.913, 0.286];   // 1st and 99th percentile along it
  // Share to remove q, light ratio, optical thickness and room (index into RATIO) of the 168 paired views.
  const RATIO_VIEWS = [[0.5101,1.1164,1.5513,0],[0.5093,1.1226,1.5683,0],[0.5154,1.2021,1.3604,0],[0.5214,1.156,1.3582,0],[0.5328,1.176,1.4179,0],[0.5045,1.1119,1.0528,0],[0.4861,1.0541,1.0905,0],[0.4728,0.9767,1.1162,0],[0.5979,1.6311,0.8527,0],[0.5911,1.6152,0.8296,0],[0.5819,1.4716,0.9128,0],[0.4541,1.0064,1.0747,0],[0.4504,1.0137,1.0285,0],[0.4523,1.0278,1.0534,0],[0.4545,1.0473,1.0029,0],[0.4587,1.0459,1.069,0],[0.4711,1.0727,1.1136,0],[0.3368,0.5525,1.6285,1],[0.3371,0.526,1.6164,1],[0.3314,0.5109,1.6247,1],[0.3276,0.5081,1.6422,1],[0.3235,0.4921,1.7281,1],[0.3071,0.4783,1.7745,1],[0.2928,0.4651,1.7951,1],[0.2756,0.4618,1.8043,1],[0.265,0.4694,1.7748,1],[0.2588,0.4782,1.7621,1],[0.2491,0.4802,1.6407,1],[0.2398,0.461,1.6748,1],[0.2341,0.4725,1.664,1],[0.2287,0.4719,1.5749,1],[0.2223,0.4955,1.5562,1],[0.2167,0.5201,1.5782,1],[0.2133,0.5422,1.5138,1],[0.2286,0.563,1.4886,1],[0.2315,0.5789,1.4585,1],[0.2374,0.599,1.4453,1],[0.2357,0.6174,1.4764,1],[0.2404,0.6328,1.4259,1],[0.2384,0.6458,1.4218,1],[0.857,3.3391,1.3704,2],[0.8575,3.5265,1.3032,2],[0.8568,3.1516,1.3082,2],[0.8543,3.0354,1.3834,2],[0.8455,2.8229,1.384,2],[0.8385,2.6172,1.4362,2],[0.8333,2.6574,1.4896,2],[0.8324,2.5239,1.4393,2],[0.8277,2.4907,1.4828,2],[0.8243,2.5161,1.4586,2],[0.8228,2.4123,1.5266,2],[0.8154,2.2161,1.5087,2],[0.7992,1.99,1.5427,2],[0.7891,1.8772,1.5444,2],[0.7775,1.8434,1.4767,2],[0.7667,1.6877,1.4707,2],[0.7557,1.5791,1.4991,2],[0.7359,1.4291,1.4744,2],[0.718,1.314,1.3924,2],[0.7007,1.1277,1.4167,2],[0.6671,0.9712,1.3909,2],[0.6561,0.9556,1.3778,2],[0.2719,0.6203,0.9176,3],[0.2504,0.5743,0.9279,3],[0.2251,0.5463,0.9416,3],[0.2055,0.5263,0.9752,3],[0.2043,0.5202,0.9658,3],[0.1963,0.5141,1.0076,3],[0.2018,0.5202,1.0496,3],[0.1781,0.5059,1.0805,3],[0.1372,0.47,1.1006,3],[0.0841,0.4581,1.0593,3],[0.0345,0.4328,1.122,3],[0.1121,0.4017,1.3843,4],[0.1472,0.4152,1.3032,4],[0.1395,0.4405,1.3212,4],[0.1417,0.4476,1.2894,4],[0.1514,0.447,1.3551,4],[0.1643,0.4439,1.2504,4],[0.1736,0.4278,1.3288,4],[0.1213,0.3887,1.3558,4],[0.3065,0.5276,1.1097,4],[0.433,0.6706,0.8957,4],[0.2862,0.5039,1.146,4],[0.2774,0.4871,1.135,4],[0.2308,0.4506,1.2302,4],[0.3854,0.571,0.9736,4],[0.3457,0.5309,1.0522,4],[0.3744,0.5639,0.968,4],[0.2823,0.513,1.0935,4],[0.2573,0.4769,1.107,4],[0.255,0.4606,1.0936,4],[0.2656,0.488,1.0666,4],[0.2549,0.4629,1.0632,4],[0.3835,0.611,2.0191,5],[0.3763,0.6042,1.9694,5],[0.3563,0.5785,2.0295,5],[0.3492,0.5696,2.051,5],[0.3295,0.5381,2.0292,5],[0.3119,0.5383,1.8773,5],[0.2969,0.5292,1.9134,5],[0.2763,0.5091,1.8815,5],[0.2717,0.5035,1.8784,5],[0.2739,0.5053,1.8652,5],[0.2684,0.5108,1.8597,5],[0.2708,0.5185,1.7649,5],[0.2776,0.5257,1.7999,5],[0.2856,0.5412,1.7667,5],[0.2917,0.5505,1.7951,5],[0.3048,0.5714,1.7431,5],[0.2956,0.5748,1.7702,5],[0.2975,0.5876,1.7179,5],[0.3034,0.6145,1.7439,5],[0.3133,0.6812,1.7086,5],[0.3227,0.7092,1.6692,5],[0.3271,0.726,1.7912,5],[0.3228,0.7313,1.7261,5],[0.3202,0.7337,1.7234,5],[0.3256,0.7517,1.628,5],[0.6271,1.3174,1.6172,6],[0.628,1.3244,1.538,6],[0.6241,1.3709,1.4657,6],[0.6234,1.4289,1.4204,6],[0.6227,1.3252,1.4156,6],[0.6317,1.3538,1.4369,6],[0.6391,1.4089,1.4318,6],[0.6923,1.6907,1.2978,6],[0.659,1.4375,1.4768,6],[0.6775,1.4578,1.4507,6],[0.6982,1.516,1.4371,6],[0.7023,1.5832,1.4053,6],[0.6917,1.387,1.4431,6],[0.6708,1.2358,1.5092,6],[0.625,1.0556,1.6098,6],[0.6148,0.9838,1.6303,6],[0.6048,0.993,1.5523,6],[0.5961,1.0469,1.543,6],[0.5902,1.0116,1.5369,6],[0.5839,1.0716,1.513,6],[0.5775,1.0638,1.5196,6],[0.5747,1.0754,1.4254,6],[0.5733,1.092,1.4555,6],[0.5695,1.0364,1.4878,6],[0.5567,0.9722,1.4538,6],[0.5471,0.9376,1.4521,6],[0.5595,1.2752,1.0529,7],[0.6046,1.4947,0.9016,7],[0.5273,1.1275,1.0969,7],[0.4912,1.0395,1.1202,7],[0.4856,1.045,1.0942,7],[0.4702,0.9921,1.1388,7],[0.4695,0.9922,1.0911,7],[0.46,0.9629,1.0875,7],[0.4625,0.9712,1.0382,7],[0.4072,0.8815,1.1117,7],[0.3747,0.8248,1.1458,7],[0.342,0.7788,1.1957,7],[0.2944,0.7009,1.2944,7],[0.2782,0.6668,1.2795,7],[0.2932,0.6478,1.2933,7],[0.2875,0.6496,1.2286,7],[0.2859,0.6456,1.1494,7],[0.2745,0.6307,1.191,7],[0.2651,0.6061,1.1801,7],[0.2363,0.5521,1.2624,7],[0.2192,0.5202,1.3057,7],[0.2,0.4854,1.4726,7],[0.1927,0.5078,1.3165,7]];
  const RATIO = [
    { room: "Akikaze", q: 0.504, lr: 1.112, tau: 1.075 },
    { room: "Futaba", q: 0.240, lr: 0.508, tau: 1.625 },
    { room: "Hinoki", q: 0.819, lr: 2.314, tau: 1.449 },
    { room: "Koharu", q: 0.202, lr: 0.520, tau: 1.008 },
    { room: "Midori", q: 0.255, lr: 0.463, tau: 1.135 },
    { room: "Natsume", q: 0.305, lr: 0.571, tau: 1.795 },
    { room: "Shirohana", q: 0.624, lr: 1.277, tau: 1.461 },
    { room: "Tsubaki", q: 0.342, lr: 0.779, tau: 1.149 }
  ];
  function svgEl(name, attrs, text) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", name);
    Object.keys(attrs || {}).forEach(k => n.setAttribute(k, attrs[k]));
    if (text !== undefined) { n.textContent = text; }
    return n;
  }
  const easeOut = u => 1 - Math.pow(1 - u, 3);
  const easeInOut = u => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  // When the three findings sit in one row they start one after another, from left to right.
  const lag = fig => (window.matchMedia("(min-width: 1201px)").matches ? 0.22 * Math.max(0, $$(".finding").indexOf(fig.closest(".finding"))) : 0);

  // I: the residual of every pixel of one view, as points in camera RGB. They grow out along the one direction they
  // share, then the view turns slowly (drag to turn it): from every side the points stay on one line.
  function drawResidual(fig) {
    const canvas = $("canvas", fig), ctx = canvas.getContext("2d");
    const raw = atob(RESIDUAL3), n = raw.length / 6, P = new Float32Array(3 * n), order = new Float32Array(n);
    for (let i = 0; i < 3 * n; i++) {
      const v = raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8);
      P[i] = (v > 32767 ? v - 65536 : v) / 20000;
    }
    const along = i => P[3 * i] * U1[0] + P[3 * i + 1] * U1[1] + P[3 * i + 2] * U1[2];
    Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(along(a)) - Math.abs(along(b))).forEach((i, r) => { order[i] = r / n; });
    const mid = (ALONG[0] + ALONG[1]) / 2, span = ALONG[1] - ALONG[0], C = U1.map(u => u * mid);
    const AXIS = 0.42 * span, SPIN = (2 * Math.PI) / 40;   // axes through the origin; one slow turn in 40 s
    let W = 0, H = 0, dpr = 1, k = 1, yaw = -0.75, pitch = 0.38, vel = REDUCED.matches ? 0 : SPIN;
    let grow = REDUCED.matches ? 1 : 0, growT = 0, started = REDUCED.matches, onScreen = false, raf = 0, last = 0;
    let dragging = false, lastX = 0, lastY = 0, lastT = 0;
    const size = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1); W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
      k = Math.min(W * 0.6, H * 0.74) / span;
    };
    // turn about the B axis, then look down at it a little; returns screen x, y and depth (-1 near .. 1 far)
    const out = [0, 0, 0], SX = new Float32Array(n), SY = new Float32Array(n), BAND = new Uint8Array(n);
    let cs = 1, sn = 0, cp = 1, sp = 0;
    const project = (x, y, z) => {
      const cx = x - C[0], cy = y - C[1], cz = z - C[2];
      const x1 = cx * cs - cy * sn, y1 = cx * sn + cy * cs, depth = y1 * cp - cz * sp, up = y1 * sp + cz * cp;
      const f = 1 / (1 + 0.22 * depth / span);
      out[0] = W / 2 + x1 * k * f; out[1] = H * 0.54 - up * k * f; out[2] = Math.max(-1, Math.min(1, depth / (0.5 * span)));
      return out;
    };
    const ALPHA = [0.42, 0.3, 0.2, 0.13];   // near to far; dense parts settle on the gold instead of burning white
    const draw = () => {
      cs = Math.cos(yaw); sn = Math.sin(yaw); cp = Math.cos(pitch); sp = Math.sin(pitch);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      // the camera's R, G, B axes through the origin
      ctx.lineWidth = 1; ctx.font = "11px Inter, Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ["R", "G", "B"].forEach((name, a) => {
        const e = [0, 0, 0]; e[a] = AXIS;
        const p0 = project(-e[0], -e[1], -e[2]).slice(), p1 = project(e[0], e[1], e[2]).slice();
        ctx.strokeStyle = "rgba(231, 224, 211, 0.16)";
        ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
        const lx = project(e[0] * 1.12, e[1] * 1.12, e[2] * 1.12);
        ctx.fillStyle = "rgba(141, 143, 132, " + (0.9 - 0.3 * lx[2]).toFixed(2) + ")";
        ctx.fillText(name, lx[0], lx[1]);
      });
      for (let i = 0; i < n; i++) {
        const p = project(P[3 * i], P[3 * i + 1], P[3 * i + 2]);
        SX[i] = p[0]; SY[i] = p[1]; BAND[i] = Math.min(3, Math.floor((p[2] + 1) * 2));
      }
      for (let b = 3; b >= 0; b--) {
        ctx.fillStyle = "rgba(222, 195, 147, " + ALPHA[b] + ")";
        for (let i = 0; i < n; i++) {
          if (BAND[i] === b && order[i] <= grow) { ctx.fillRect(SX[i] - 0.75, SY[i] - 0.75, 1.5, 1.5); }
        }
      }
    };
    const frame = now => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      if (started && grow < 1) { growT += dt; grow = easeOut(Math.min(1, growT / 1.5)); }
      if (!dragging) {
        vel += ((REDUCED.matches ? 0 : SPIN) - vel) * Math.min(1, dt * 1.2);   // a flick slows back to the slow turn
        yaw += vel * dt;
      }
      draw();
      const moving = dragging || grow < 1 || Math.abs(vel) > 1e-4;
      if (onScreen && !document.hidden && moving) { raf = requestAnimationFrame(frame); } else { last = 0; }
    };
    const kick = () => { if (!raf) { raf = requestAnimationFrame(frame); } };
    size(); draw();
    window.addEventListener("resize", () => { size(); draw(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { kick(); } });
    new IntersectionObserver(es => { onScreen = es[0].isIntersecting; if (onScreen) { kick(); } }).observe(fig);
    once(fig, () => setTimeout(() => { started = true; kick(); }, (0.1 + lag(fig)) * 1000), { threshold: 0.45 });
    // drag to turn it (and tilt a little); vertical swipes still scroll the page on touch screens
    canvas.addEventListener("pointerdown", e => {
      dragging = true; lastX = e.clientX; lastY = e.clientY; lastT = performance.now(); vel = 0;
      canvas.setPointerCapture(e.pointerId); fig.classList.add("is-dragging"); kick();
    });
    canvas.addEventListener("pointermove", e => {
      if (!dragging) { return; }
      const now = performance.now(), dx = e.clientX - lastX, dy = e.clientY - lastY, dt = Math.max(0.008, (now - lastT) / 1000);
      yaw += dx * 0.012; pitch = Math.max(0.02, Math.min(1.2, pitch + dy * 0.008));
      vel = 0.6 * vel + 0.4 * (dx * 0.012 / dt);
      lastX = e.clientX; lastY = e.clientY; lastT = now;
    });
    const end = () => { if (dragging) { dragging = false; fig.classList.remove("is-dragging"); vel = Math.max(-6, Math.min(6, vel)); kick(); } };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
  }

  // II: the measured veil glows out from the light sources. An alpha threshold on the glow falls from the brightest
  // light to the faintest, so the veil appears first where the light is. Click to take it away and bring it back.
  function initVeil() {
    const fig = $("[data-veil]");
    if (!fig) { return; }
    const fn = $("feFuncA", fig), tag = $(".media-tag", fig), EDGE = 0.24, OFF = 1.05, ON = -0.3;
    let th = OFF, from = OFF, to = OFF, t0 = 0, dur = 1, raf = 0, shown = false;
    const apply = () => { fn.setAttribute("slope", (1 / EDGE).toFixed(3)); fn.setAttribute("intercept", (-th / EDGE).toFixed(3)); };
    const tick = now => {
      const u = Math.min(1, (now - t0) / (dur * 1000));
      th = from + (to - from) * easeInOut(u);
      apply();
      raf = u < 1 ? requestAnimationFrame(tick) : 0;
    };
    const go = (show, seconds) => {
      shown = show;
      fig.setAttribute("aria-pressed", String(show));
      tag.textContent = show ? "The measured veil" : "Clean capture";
      from = th; to = show ? ON : OFF; dur = seconds;
      if (REDUCED.matches) { th = to; apply(); return; }
      t0 = performance.now();
      if (!raf) { raf = requestAnimationFrame(tick); }
    };
    apply();
    let auto = true;
    const toggle = () => { auto = false; go(!shown, shown ? 0.9 : 1.8); };
    fig.addEventListener("click", toggle);
    fig.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    once(fig, () => setTimeout(() => { if (auto) { go(true, 2.4); } }, (0.2 + lag(fig)) * 1000), { threshold: 0.5 });
  }

  // III: the share of light to remove against the light ratio, or the optical thickness. On arrival the views rise
  // from the axis from left to right, the eight rooms follow and the trend line is drawn; the toggle moves the rooms
  // one after another.
  function drawRatio(fig) {
    const svg = $("svg", fig), W = 360, H = 240, L = 50, R = 18, T = 40, B = 40;
    const yq = q => T + (1 - q / 0.9) * (H - T - B);
    const AX = {
      lr: { lo: Math.log(0.33), hi: Math.log(4), f: Math.log, ticks: [0.5, 1, 2], name: "light ratio", rho: "0.90" },
      tau: { lo: 0.75, hi: 2.15, f: v => v, ticks: [1, 1.5, 2], name: "optical thickness of the smoke", rho: "0.19" }
    };
    const x = (mode, v) => L + (AX[mode].f(v) - AX[mode].lo) / (AX[mode].hi - AX[mode].lo) * (W - L - R);
    [0, 0.25, 0.5, 0.75].forEach(q => {
      svg.appendChild(svgEl("line", { class: "ch-grid", x1: L, x2: W - R, y1: yq(q), y2: yq(q) }));
      svg.appendChild(svgEl("text", { class: "ch-tick", x: L - 6, y: yq(q), "text-anchor": "end", "dominant-baseline": "central" }, String(q)));
    });
    svg.appendChild(svgEl("text", { class: "ch-axis-title", x: 11, y: (T + H - B) / 2, "text-anchor": "middle", transform: "rotate(-90 11 " + (T + H - B) / 2 + ")" }, "share of light to remove"));
    const ticks = {};
    Object.keys(AX).forEach(mode => {
      const g = svgEl("g", { class: "ch-ticks" });
      AX[mode].ticks.forEach(t => g.appendChild(svgEl("text", { class: "ch-tick", x: x(mode, t), y: H - B + 15, "text-anchor": "middle" }, String(t))));
      svg.appendChild(g);
      ticks[mode] = g;
    });
    const axisName = svgEl("text", { class: "ch-axis-title", x: (L + W - R) / 2, y: H - 8, "text-anchor": "middle" }, "");
    const rho = svgEl("text", { class: "ch-label ch-rho", x: L, y: 24 }, "");
    svg.appendChild(axisName); svg.appendChild(rho);
    // least-squares line of the share against log light ratio, a guide for the eye, drawn in from the left
    const n = RATIO.length, lx = RATIO.map(r => Math.log(r.lr)), mx = lx.reduce((a, b) => a + b) / n, my = RATIO.reduce((a, r) => a + r.q, 0) / n;
    const b = lx.reduce((a, v, i) => a + (v - mx) * (RATIO[i].q - my), 0) / lx.reduce((a, v) => a + (v - mx) * (v - mx), 0), a0 = my - b * mx;
    const clip = svgEl("clipPath", { id: "ratio-fit-clip" }), clipRect = svgEl("rect", { x: L, y: 0, width: 0, height: H });
    clip.appendChild(clipRect); svg.appendChild(clip);
    const fit = svgEl("line", { class: "ch-line ch-fit", x1: x("lr", 0.42), x2: x("lr", 2.5), y1: yq(a0 + b * Math.log(0.42)), y2: yq(a0 + b * Math.log(2.5)), "clip-path": "url(#ratio-fit-clip)" });
    svg.appendChild(fit);
    const rankOf = (list, key) => {
      const r = new Array(list.length);
      list.map((_, i) => i).sort((i, j) => key(list[i]) - key(list[j])).forEach((i, kk) => { r[i] = kk / Math.max(1, list.length - 1); });
      return r;
    };
    const views = RATIO_VIEWS.map(v => ({ r: { q: v[0], lr: v[1], tau: v[2] }, room: v[3] }));
    const vRank = rankOf(views, o => o.r.lr);
    views.forEach((o, i) => { o.g = svgEl("circle", { class: "ch-view", cx: 0, cy: 0, r: 1.8 }); o.rank = vRank[i]; svg.appendChild(o.g); });
    const rooms = RATIO.map((r, i) => ({ r, room: i }));
    const rRank = rankOf(rooms, o => o.r.lr);
    rooms.forEach((o, i) => {
      o.g = svgEl("g", { class: "ch-pt" });
      o.g.appendChild(svgEl("title", {}, o.r.room + ": share " + o.r.q.toFixed(2) + ", light ratio " + o.r.lr.toFixed(2) + ", optical thickness " + o.r.tau.toFixed(2)));
      o.dot = svgEl("circle", { class: "ch-roomdot", cx: 0, cy: 0, r: 5 });
      o.g.appendChild(o.dot); o.rank = rRank[i]; svg.appendChild(o.g);
    });
    const buttons = $$(".ratio-toggle button", fig);
    const at = (m, o, onAxis) => "translate(" + x(m, m === "lr" ? o.r.lr : o.r.tau).toFixed(1) + "px," + (onAxis ? yq(0) : yq(o.r.q)).toFixed(1) + "px)";
    let mode = "lr";
    const set = (m, motion) => {
      mode = m;
      views.concat(rooms).forEach(o => {
        if (motion) { o.g.style.transition = "transform 0.9s cubic-bezier(.65, 0, .35, 1) " + (0.04 * o.room).toFixed(2) + "s, opacity 0.4s ease"; }
        o.g.style.transform = at(m, o, false);
      });
      fig.classList.toggle("on-tau", m === "tau");
      Object.keys(ticks).forEach(kk => { ticks[kk].style.opacity = kk === m ? "1" : "0"; });
      axisName.textContent = AX[m].name;
      rho.textContent = (svg.clientWidth >= 380 ? "Spearman ρ = " : "ρ = ") + AX[m].rho;   // the short form leaves room for the toggle on phones
      buttons.forEach(btn => btn.setAttribute("aria-pressed", String(btn.dataset.axis === m)));
    };
    // before arrival: every view waits on the axis, out of sight
    views.forEach(o => { o.g.style.transform = at("lr", o, true); });
    rooms.forEach(o => { o.g.style.transform = at("lr", o, false); });
    set("lr", false);
    views.forEach(o => { o.g.style.transform = REDUCED.matches ? at("lr", o, false) : at("lr", o, true); });
    let arrived = REDUCED.matches;
    if (REDUCED.matches) { clipRect.setAttribute("width", W); fig.classList.add("is-drawn"); }
    buttons.forEach(btn => btn.addEventListener("click", () => { if (!arrived) { return; } set(btn.dataset.axis, !REDUCED.matches); }));
    once(fig, () => {
      if (REDUCED.matches) { return; }
      setTimeout(() => {
        // rise from the axis, from left to right
        views.forEach(o => {
          o.g.style.transition = "transform 0.75s cubic-bezier(.16, 1, .3, 1) " + (0.05 + 0.85 * o.rank).toFixed(2) + "s, opacity 0.5s ease " + (0.05 + 0.85 * o.rank).toFixed(2) + "s";
          o.g.style.transform = at(mode, o, false);
        });
        rooms.forEach(o => { o.dot.style.transitionDelay = (0.45 + 0.85 * o.rank).toFixed(2) + "s"; });
        fig.classList.add("is-drawn");
        // then the trend line, from the left
        const t0 = performance.now() + 700, full = W;
        const grow = now => {
          const u = Math.max(0, Math.min(1, (now - t0) / 1000));
          clipRect.setAttribute("width", (L + (full - L) * easeOut(u)).toFixed(1));
          if (u < 1) { requestAnimationFrame(grow); } else { arrived = true; }
        };
        requestAnimationFrame(grow);
        setTimeout(() => { arrived = true; }, 1900);
      }, lag(fig) * 1000);
    }, { threshold: 0.45 });
  }
  function initFindings() {
    const residual = $('[data-chart="residual"]'), ratio = $('[data-chart="ratio"]');
    if (residual) { drawResidual(residual); }
    if (ratio) { drawRatio(ratio); }
  }

  // ---------------------------------------------------------------- 03 the method: the pipeline step by step on one pinned stage
  // Boxes on the overview figure (2200 x 700), in percent: left, top, width, height. The walk goes through the figure
  // from left to right: simulation, smoke removal, reconstruction.
  const MAP = [
    [[1.4, 9.4, 24.4, 34.9]],
    [[1.1, 47.1, 25.0, 49.3]],
    [[28.2, 16.4, 9.7, 24.3]],
    [[32.4, 49.3, 27.6, 47.3]],
    [[40.8, 8.9, 27.7, 20.9]],
    [[40.8, 30.6, 27.7, 20.9], [72.6, 16.7, 10.9, 26.4]],
    [[64.5, 54.3, 35.3, 44.6], [84.8, 1.1, 15.0, 53.1]]
  ];
  const TOP = [0, 1, 2, 3, 4, 5, 6];   // the picture on top at each step; the ones below stay in place under it
  function initWalk() {
    const walk = $("[data-walk]");
    if (!walk) { return; }
    const pin = $(".walk-pin", walk), items = $$(".walk-item", walk), layers = $$(".walk-layer", walk);
    const boxes = $$(".walk-box", walk), sharps = $$(".map-sharp", walk);
    const video = $(".walk-layer video", walk);
    const N = items.length, wide = window.matchMedia("(min-width: 901px) and (min-height: 621px)");
    let active = -1, t1 = 0, t2 = 0, onScreen = false;
    new IntersectionObserver(es => {
      onScreen = es[0].isIntersecting;
      if (!onScreen && !video.paused) { video.pause(); }
      else if (onScreen && active === N - 1 && !REDUCED.matches) { if (!video.getAttribute("src")) { video.src = video.dataset.src; } video.play().catch(() => {}); }
    }).observe(walk);
    document.addEventListener("visibilitychange", () => { if (document.hidden && !video.paused) { video.pause(); } });
    // The pictures sit in layers that are clipped away until their turn, so a lazy picture would start loading only
    // when its wipe begins and pop in after it. Load and decode them before the walk comes on screen, and let a layer
    // wipe in only once its picture can be shown.
    const pics = layers.map(l => $("img", l)), decoded = [];
    const load = i => {
      if (!decoded[i]) {
        const img = pics[i];
        if (!img.getAttribute("src") && img.dataset.src) { img.src = img.dataset.src; }
        decoded[i] = (img.decode ? img.decode() : Promise.resolve()).catch(() => null);
      }
      return decoded[i];
    };
    const loadAll = () => { if (wide.matches) { pics.forEach((img, i) => { if (img) { load(i); } }); } };
    new IntersectionObserver(es => { if (es[0].isIntersecting) { loadAll(); } }, { rootMargin: "150% 0px" }).observe(walk);
    // and anyway once the page has settled (about 650 KB in all)
    const idle = () => setTimeout(loadAll, 1500);
    if (document.readyState === "complete") { idle(); } else { window.addEventListener("load", idle, { once: true }); }
    const heads = items.map(it => $(".walk-head", it));
    const syncHeads = () => heads.forEach(h => { h.tabIndex = wide.matches ? 0 : -1; });
    syncHeads();
    if (wide.addEventListener) { wide.addEventListener("change", syncHeads); }

    const placeBox = (box, r) => {
      if (!r) { box.style.opacity = "0"; return; }
      box.style.opacity = "1";
      box.style.left = r[0] + "%"; box.style.top = r[1] + "%"; box.style.width = r[2] + "%"; box.style.height = r[3] + "%";
    };
    const clipTo = (img, r) => {
      img.style.clipPath = r ? "inset(" + r[1] + "% " + (100 - r[0] - r[2]) + "% " + (100 - r[1] - r[3]) + "% " + r[0] + "%)" : "inset(0 100% 100% 0)";
    };
    // the focused part blurs out, the box glides to the next part, and once it has settled the part inside comes into focus
    const focus = k => {
      clearTimeout(t1); clearTimeout(t2);
      sharps.forEach(sh => sh.classList.remove("is-sharp"));
      placeBox(boxes[0], MAP[k][0]);
      placeBox(boxes[1], MAP[k][1]);
      const settle = REDUCED.matches ? 0 : 360;
      t1 = setTimeout(() => sharps.forEach((sh, i) => clipTo(sh, MAP[k][i])), REDUCED.matches ? 0 : 110);
      t2 = setTimeout(() => sharps.forEach((sh, i) => { if (MAP[k][i]) { sh.classList.add("is-sharp"); } }), settle);
    };
    const setStep = k => {
      if (k === active) { return; }
      active = k;
      items.forEach((it, i) => it.classList.toggle("is-active", i === k));
      layers.forEach((l, i) => {
        const on = i <= TOP[k];
        if (!on || !pics[i]) { l.classList.toggle("is-on", on); return; }
        if (!l.classList.contains("is-on")) { load(i).then(() => { if (i <= TOP[active]) { l.classList.add("is-on"); } }); }
      });
      focus(k);
      if (k === N - 1 && !REDUCED.matches && onScreen && !document.hidden) {
        if (!video.getAttribute("src")) { video.src = video.dataset.src; }
        video.play().catch(() => {});
      } else if (!video.paused) { video.pause(); }
    };
    // the stage stays pinned while the page scrolls through the walk; the scroll position picks the step
    const span = () => {
      const top = parseFloat(getComputedStyle(pin).top) || 0;
      return { top, total: Math.max(1, walk.offsetHeight - pin.offsetHeight) };
    };
    const update = () => {
      if (!wide.matches) { return; }
      const g = span(), p = Math.max(0, Math.min(1, (g.top - walk.getBoundingClientRect().top) / g.total));
      const k = Math.min(N - 1, Math.floor(p * N));
      setStep(k);
      items[k].style.setProperty("--step", Math.max(0, Math.min(1, p * N - k)).toFixed(3));
    };
    let queued = false;
    window.addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; update(); }); } }, { passive: true });
    window.addEventListener("resize", update);
    // pointing at a step shows where it sits in the pipeline; leaving returns to the current step
    items.forEach((it, k) => {
      const head = $(".walk-head", it);
      head.addEventListener("pointerenter", () => { if (wide.matches && k !== active) { focus(k); } });
      head.addEventListener("pointerleave", () => { if (wide.matches && active >= 0) { focus(active); } });
    });
    items.forEach((it, k) => $(".walk-head", it).addEventListener("click", () => {
      if (!wide.matches) { return; }
      const g = span();
      const y = walk.getBoundingClientRect().top + window.scrollY - g.top + (k + 0.5) / N * g.total;
      window.scrollTo({ top: y, behavior: REDUCED.matches ? "auto" : "smooth" });
    }));
    setStep(0);
    update();
    // small screens: the pictures sit inside the steps; the fly-through plays when it is on screen
    const inline = $("video.walk-inline", walk);
    if (inline) {
      new IntersectionObserver(es => {
        if (es[0].isIntersecting) { if (!inline.getAttribute("src")) { inline.src = inline.dataset.src; } if (!REDUCED.matches) { inline.play().catch(() => {}); } }
        else { inline.pause(); }
      }, { threshold: 0.4 }).observe(inline);
    }
  }

  // ---------------------------------------------------------------- 04 every method at the same novel view
  const ROOMS = {
    Akikaze: ["0026", "0027", "0028", "0029"], Futaba: ["0024", "0025", "0026", "0027"], Hinoki: ["0023", "0024", "0025", "0026"],
    Koharu: ["0026", "0027", "0028", "0029"], Midori: ["0027", "0028", "0029", "0030"], Natsume: ["0026", "0027", "0028", "0029"],
    Shirohana: ["0027", "0028", "0029", "0030"], Tsubaki: ["0024", "0025", "0026", "0027"]
  };
  const METHODS = [
    { key: "hazy3dgs", name: "3DGS on the hazy RAW", short: "3DGS on the hazy RAW", group: "Without smoke removal" },
    { key: "convir", name: "ConvIR + 3DGS", short: "ConvIR", group: "2D restoration + 3DGS" },
    { key: "mbtaylor", name: "MB-TaylorFormer + 3DGS", short: "MB-TaylorFormer", group: "2D restoration + 3DGS" },
    { key: "moceir", name: "MoCE-IR + 3DGS", short: "MoCE-IR", group: "2D restoration + 3DGS" },
    { key: "psd", name: "PSD + 3DGS", short: "PSD", group: "2D restoration + 3DGS" },
    { key: "watersplatting", name: "WaterSplatting", short: "WaterSplatting", group: "Physics-based 3D" },
    { key: "seasplat", name: "SeaSplat", short: "SeaSplat", group: "Physics-based 3D" },
    { key: "seathru", name: "SeaThru-NeRF", short: "SeaThru-NeRF", group: "Physics-based 3D" },
    { key: "i2nerf", name: "I²-NeRF", short: "I²-NeRF", group: "Physics-based 3D" },
    { key: "clean", name: "Clean capture", short: "Clean capture", group: "Reference" }
  ];
  function initViews() {
    const wrap = $("[data-views]");
    if (!wrap) { return; }
    const tabs = $(".comparison-tabs", wrap), stage = $(".comparison-stage", wrap);
    const after = $(".comparison-after", stage), before = $(".comparison-before", stage), leftLabel = $("[data-left-label]", stage);
    const chipBox = $(".view-chips", wrap), list = $(".method-list", wrap), ref = $("[data-ref]", wrap);
    const CLEAN = METHODS.findIndex(m => m.key === "clean");
    const names = Object.keys(ROOMS);
    let room = "Koharu", view = 0, method = 0, split = 50, token = 0;
    const src = (r, v, key) => "static/images/views/" + r + "_" + v + "_" + key + ".webp";
    const clip = () => { before.style.clipPath = "inset(0 " + (100 - split) + "% 0 0)"; };
    const media = (cls, text) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = cls;
      const img = document.createElement("img"); img.alt = ""; img.decoding = "async"; img.loading = "lazy";
      const s = document.createElement("span"); s.textContent = text;
      b.appendChild(img); b.appendChild(s);
      return b;
    };
    const chips = [0, 1, 2, 3].map(k => {
      const b = media("chip", "");
      b.addEventListener("click", () => { view = k; show(); });
      chipBox.appendChild(b);
      return b;
    });
    let group = null;
    const rows = METHODS.map((m, k) => {
      if (m.group !== group) {
        group = m.group;
        const h = document.createElement("p"); h.className = "method-group"; h.textContent = group;
        list.appendChild(h);
      }
      const b = media("method-row", m.short);
      b.addEventListener("click", () => { method = k; show(); });
      b.addEventListener("pointerenter", () => preview(k));
      b.addEventListener("pointerleave", () => preview(method));
      list.appendChild(b);
      return b;
    });
    // a preview swaps only the left picture and its tag; the chosen method comes back on leaving
    function preview(k) {
      const v = ROOMS[room][view];
      before.src = src(room, v, METHODS[k].key);
      leftLabel.textContent = METHODS[k].name;
    }
    if (ref) {
      ref.addEventListener("click", () => { method = CLEAN; show(); });
      ref.addEventListener("pointerenter", () => preview(CLEAN));
      ref.addEventListener("pointerleave", () => preview(method));
    }
    function show() {
      const v = ROOMS[room][view], m = METHODS[method], my = ++token;
      chips.forEach((b, k) => {
        const vv = ROOMS[room][k];
        $("img", b).src = src(room, vv, "ours");
        $("span", b).textContent = "View " + (k + 1);
        b.setAttribute("aria-pressed", String(k === view));
        b.setAttribute("aria-label", "Novel view " + (k + 1) + ", camera " + vv);
      });
      if (ref) { $("img", ref).src = src(room, v, "clean"); ref.setAttribute("aria-pressed", String(method === CLEAN)); }
      rows.forEach((b, k) => {
        $("img", b).src = src(room, v, METHODS[k].key);
        b.setAttribute("aria-pressed", String(k === method));
      });
      stage.classList.add("is-loading");
      const a = new Image(), o = new Image();
      a.src = src(room, v, m.key); o.src = src(room, v, "ours");
      Promise.all([a.decode(), o.decode()]).then(() => {
        if (my !== token) { return; }
        stage.style.aspectRatio = o.naturalWidth + " / " + o.naturalHeight;
        before.src = a.src; after.src = o.src;
        before.alt = room + ", novel view " + v + ": " + m.name + ".";
        after.alt = room + ", novel view " + v + ": FujinSplat.";
        leftLabel.textContent = m.name;
        stage.classList.remove("is-loading");
      }).catch(() => stage.classList.remove("is-loading"));
    }
    function select(r, focus) {
      room = r; view = 0;
      $$("button", tabs).forEach(b => { const on = b.textContent === r; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) { b.focus(); } });
      show();
    }
    names.forEach((r, k) => {
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("role", "tab"); b.setAttribute("aria-controls", "views-panel");
      b.textContent = r;
      b.addEventListener("click", () => select(r));
      b.addEventListener("keydown", e => {
        const last = names.length - 1;
        const next = { ArrowRight: (k + 1) % (last + 1), ArrowLeft: (k + last) % (last + 1), Home: 0, End: last }[e.key];
        if (next !== undefined) { e.preventDefault(); select(names[next], true); }
      });
      tabs.appendChild(b);
    });
    const rv = bindReveal(stage, v => { split = v; clip(); }, () => [METHODS[method].name, "FujinSplat"]);
    select(room);
    once(stage, () => setTimeout(rv.hint, 200), { threshold: 0.6 });
  }

  // ---------------------------------------------------------------- 04 numbers
  // Every value is copied from Table 1 and Table 2 of the paper.
  const TABLE1 = [
    { name: "WaterSplatting", family: "Physics-based 3D", psnr: 9.30, ssim: 0.426, lpips: 0.715 },
    { name: "SeaSplat", family: "Physics-based 3D", psnr: 9.28, ssim: 0.446, lpips: 0.760 },
    { name: "SeaThru-NeRF", family: "Physics-based 3D", psnr: 9.02, ssim: 0.548, lpips: 0.651 },
    { name: "I²-NeRF", family: "Physics-based 3D", psnr: 7.07, ssim: 0.204, lpips: 0.578 },
    { name: "PSD + 3DGS", family: "2D restoration + 3DGS", psnr: 13.66, ssim: 0.605, lpips: 0.404 },
    { name: "PromptIR + 3DGS", family: "2D restoration + 3DGS", psnr: 14.06, ssim: 0.587, lpips: 0.406 },
    { name: "MoCE-IR + 3DGS", family: "2D restoration + 3DGS", psnr: 14.70, ssim: 0.588, lpips: 0.417 },
    { name: "MB-TaylorFormer + 3DGS", family: "2D restoration + 3DGS", psnr: 15.37, ssim: 0.605, lpips: 0.421 },
    { name: "ConvIR + 3DGS", family: "2D restoration + 3DGS", psnr: 16.08, ssim: 0.697, lpips: 0.296 },
    { name: "FujinSplat", family: "RAW domain", psnr: 18.88, ssim: 0.759, lpips: 0.268, ours: true }
  ];
  const TABLE2 = [
    // the generative prior as in the paper's Table 2: the model's logo and its version
    { name: "GenSmoke-GS", prior: { logo: "openai.svg", alt: "GPT", version: "1.5" }, psnr: 20.67, ssim: 0.754, lpips: 0.290 },
    { name: "Smoke-GS", prior: { logo: "nanobanana.png", alt: "Nano Banana", version: "Pro" }, psnr: 18.82, ssim: 0.690, lpips: 0.358 },
    { name: "Dehaze-then-Splat", prior: { logo: "nanobanana.png", alt: "Nano Banana", version: "Pro" }, psnr: 18.98, ssim: 0.597, lpips: 0.342 },
    { name: "MSDG", prior: { text: "Difix3D+" }, psnr: 17.79, ssim: 0.684, lpips: 0.327 },
    { name: "FujinSplat", prior: { none: true }, psnr: 18.60, ssim: 0.755, lpips: 0.273, ours: true }
  ];
  const SVGNS = "http://www.w3.org/2000/svg";
  function el(name, attrs, text) {
    const n = document.createElementNS(SVGNS, name);
    Object.keys(attrs || {}).forEach(k => n.setAttribute(k, attrs[k]));
    if (text !== undefined) { n.textContent = text; }
    return n;
  }
  function drawChart(svg, narrow) {
    while (svg.firstChild) { svg.removeChild(svg.firstChild); }
    const rows = TABLE1.slice().sort((a, b) => b.psnr - a.psnr), MAX = 21, BAR = narrow ? 14 : 20;
    // wide: names left of the bars; narrow: names above the bars
    // wide: drawn at the width it is shown, one unit per pixel, so the text keeps its size in any column
    const shown = Math.round(svg.parentNode.getBoundingClientRect().width) || 760;
    const ROW = narrow ? 46 : 42, LEFT = narrow ? 0 : 196, RIGHT = narrow ? 52 : 70, TOP = 14, WIDTH = narrow ? 360 : Math.max(440, shown);
    const PLOT = WIDTH - LEFT - RIGHT, HEIGHT = TOP + rows.length * ROW + 34;
    const x = v => LEFT + PLOT * v / MAX;
    svg.setAttribute("viewBox", "0 0 " + WIDTH + " " + HEIGHT);
    svg.setAttribute("aria-label", "Bar chart of the average novel-view PSNR of ten methods on RealX3D. FujinSplat leads at 18.88 dB; the next best, ConvIR with 3DGS, reaches 16.08 dB.");
    [0, 5, 10, 15, 20].forEach(t => {
      svg.appendChild(el("line", { class: "chart-grid", x1: x(t), x2: x(t), y1: TOP, y2: TOP + rows.length * ROW }));
      svg.appendChild(el("text", { class: "chart-tick", x: x(t), y: TOP + rows.length * ROW + 20, "text-anchor": "middle" }, String(t)));
    });
    svg.appendChild(el("line", { class: "chart-axis", x1: LEFT, x2: LEFT, y1: TOP, y2: TOP + rows.length * ROW }));
    const yOf = i => TOP + i * ROW + (narrow ? ROW - BAR - 6 : (ROW - BAR) / 2);
    rows.forEach((m, i) => {
      const g = el("g", { class: m.ours ? "chart-row chart-row-ours" : "chart-row" });
      const y = yOf(i);
      g.appendChild(el("title", {}, m.name + " — " + m.psnr.toFixed(2) + " dB (" + m.family + ")"));
      g.appendChild(el("rect", { class: "chart-hit", x: 0, y: TOP + i * ROW, width: WIDTH, height: ROW }));
      if (narrow) { g.appendChild(el("text", { class: "chart-label", x: 0, y: y - 7 }, m.name)); }
      else { g.appendChild(el("text", { class: "chart-label", x: LEFT - 12, y: y + BAR / 2, "text-anchor": "end", "dominant-baseline": "central" }, m.name)); }
      const w = x(m.psnr) - LEFT, r = Math.min(4, w / 2);
      const bar = el("path", { class: "chart-bar", d: "M" + LEFT + "," + y + " h" + (w - r) + " a" + r + "," + r + " 0 0 1 " + r + "," + r + " v" + (BAR - 2 * r) + " a" + r + "," + r + " 0 0 1 " + (-r) + "," + r + " h" + (-(w - r)) + " z" });
      bar.style.transitionDelay = (0.03 * i).toFixed(2) + "s";
      g.appendChild(bar);
      // on narrow screens the gap mark takes the place of the strongest baseline's value (the table lists it)
      const cls = m.ours || (narrow && i !== 1) ? "chart-value" : "chart-value chart-value-hover";
      const val = el("text", { class: cls, x: x(m.psnr) + 9, y: y + BAR / 2, "dominant-baseline": "central" }, m.psnr.toFixed(2));
      g.appendChild(val);
      svg.appendChild(g);
    });
    // the gap to the strongest non-generative baseline, as written in the abstract: 18.88 - 16.08 = 2.80 dB
    const best = rows[1], yb = yOf(1) + BAR / 2;
    svg.appendChild(el("path", { class: "chart-gap", d: "M" + x(best.psnr) + "," + yb + " H" + x(rows[0].psnr) + " M" + x(rows[0].psnr) + "," + (yb - 5) + " V" + (yb + 5) }));
    svg.appendChild(el("text", { class: "chart-gap-label", x: x(rows[0].psnr) + 9, y: yb, "dominant-baseline": "central" }, "+2.80 dB"));
  }
  function fillTable(tbody, rows) {
    rows.forEach(m => {
      const tr = document.createElement("tr");
      if (m.ours) { tr.className = "is-ours"; }
      const th = document.createElement("th");
      th.scope = "row"; th.textContent = m.name;
      tr.appendChild(th);
      const cell = document.createElement("td");
      const p = m.prior;
      if (!p) { cell.textContent = m.family; }
      else if (p.none) {
        cell.innerHTML = '<span class="prior-none" title="FujinSplat uses no generative model">None</span>';
      } else if (p.logo) {
        cell.innerHTML = '<span class="prior-model"><img src="static/images/logos/' + p.logo + '" alt="' + p.alt + '" width="16" height="16">&#8209;' + p.version + "</span>";
      } else { cell.textContent = p.text; }
      tr.appendChild(cell);
      [m.psnr.toFixed(2), m.ssim.toFixed(3), m.lpips.toFixed(3)].forEach(t => {
        const td = document.createElement("td"); td.textContent = t; tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }
  function initResults() {
    const svg = $("#psnr-chart");
    if (svg) {
      const q = window.matchMedia("(max-width: 700px)");
      let drawnAt = -1;
      const draw = () => { drawnAt = Math.round(svg.parentNode.getBoundingClientRect().width); drawChart(svg, q.matches); };
      draw();
      if (q.addEventListener) { q.addEventListener("change", draw); }
      // redraw when its column changes width (the height follows from the drawing, so it cannot loop)
      if (window.ResizeObserver) {
        new ResizeObserver(() => { if (!q.matches && Math.abs(Math.round(svg.parentNode.getBoundingClientRect().width) - drawnAt) > 1) { draw(); } }).observe(svg.parentNode);
      }
    }
    const t1 = $("#table-main tbody"), t2 = $("#table-hybrid tbody");
    if (t1) { fillTable(t1, TABLE1); }
    if (t2) { fillTable(t2, TABLE2); }
  }

  // ---------------------------------------------------------------- dialogs: citation and figure
  function initDialogs() {
    const cite = $("#cite-modal"), image = $("#image-modal");
    const open = d => { if (d && typeof d.showModal === "function") { d.showModal(); } };
    const copy = $("#copy-bib"), copyLabel = $("span", copy);
    const resetCopy = () => { copyLabel.textContent = "Copy BibTeX"; };
    $$("dialog").forEach(d => {
      $$("[data-close]", d).forEach(b => b.addEventListener("click", () => d.close()));
      let down = null;
      d.addEventListener("pointerdown", e => { down = e.target; });
      d.addEventListener("click", e => { if (e.target === d && down === d) { d.close(); } down = null; });   // the backdrop only
    });
    $$("[data-cite]").forEach(b => b.addEventListener("click", () => { $("#copy-status").textContent = ""; resetCopy(); open(cite); }));
    $$("[data-enlarge]").forEach(b => b.addEventListener("click", () => {
      const img = $("img", image);
      img.src = b.dataset.enlarge;
      img.alt = b.dataset.title;
      $("#image-title").textContent = b.dataset.title;
      open(image);
    }));
    copy.addEventListener("click", () => {
      const text = $("#bib-text").textContent;
      const done = () => { copyLabel.textContent = "Copied to clipboard"; $("#copy-status").textContent = "Citation copied to clipboard."; setTimeout(resetCopy, 1600); };
      const fallback = () => {          // select the text and use the older copy command; the selection stays if that fails too
        const sel = window.getSelection(), range = document.createRange();
        range.selectNodeContents($("#bib-text")); sel.removeAllRanges(); sel.addRange(range);
        try { if (document.execCommand("copy")) { sel.removeAllRanges(); done(); } } catch (e) { /* the text stays selected */ }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, fallback); }
      else { fallback(); }
    });
  }

  // ---------------------------------------------------------------- scroll: reveal once, progress line, current section
  function initScroll() {
    const items = $$(".reveal");
    if (REDUCED.matches || !("IntersectionObserver" in window)) { items.forEach(el => el.classList.add("is-in")); }
    else {
      const io = new IntersectionObserver(es => es.forEach(e => {
        if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
      }), { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
      items.forEach(el => io.observe(el));
    }
    const header = $("#site-header"), bar = $(".header-progress");
    const progress = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar) { bar.style.setProperty("--progress", max > 0 ? (window.scrollY / max).toFixed(4) : "0"); }
    };
    window.addEventListener("scroll", progress, { passive: true });
    window.addEventListener("resize", progress);
    progress();
    const links = $$('.nav a[href^="#"]');
    const byId = {};
    links.forEach(a => { byId[a.getAttribute("href").slice(1)] = a; });
    const spy = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { links.forEach(a => a.classList.toggle("is-active", a === byId[e.target.id])); }
    }), { rootMargin: "-40% 0px -55% 0px" });
    Object.keys(byId).forEach(id => { const s = document.getElementById(id); if (s) { spy.observe(s); } });
    // above the first section, nothing is current
    new IntersectionObserver(es => { if (es[0].isIntersecting) { links.forEach(a => a.classList.remove("is-active")); } }, { rootMargin: "-40% 0px -55% 0px" })
      .observe($(".hero"));
    if (header) { header.classList.toggle("has-progress", Boolean(bar)); }
  }

  function initAbstract() {
    const sec = $("#abstract"), btn = $(".abstract-more");
    if (!sec || !btn) { return; }
    btn.addEventListener("click", () => {
      const open = sec.classList.toggle("is-open");
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = open ? "Show less" : "Read the whole abstract";
    });
  }

  function start() { initScroll(); initShowcase(); initFindings(); initVeil(); initWalk(); initViews(); initResults(); initDialogs(); initAbstract(); }
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", start); } else { start(); }
})();
