// Header, menu and the hero's slow motion: the artwork drifts, procedural smoke flows across it.
// The smoke is decoration drawn by a shader; it never touches research images.
(function () {
  "use strict";
  const header = document.getElementById("site-header");
  const hero = document.querySelector(".hero");
  if (!header || !hero) { return; }

  // ---------------------------------------------------------------- header and menu
  const menuBtn = header.querySelector(".menu-btn");
  const nav = document.getElementById("site-nav");
  const solid = () => header.classList.toggle("is-solid", window.scrollY > 32 || header.classList.contains("is-open"));
  const setMenu = open => {
    header.classList.toggle("is-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Close the menu" : "Open the menu");
    solid();
  };
  window.addEventListener("scroll", solid, { passive: true });
  menuBtn.addEventListener("click", () => setMenu(!header.classList.contains("is-open")));
  nav.addEventListener("click", e => { if (e.target.closest("a")) { setMenu(false); } });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && header.classList.contains("is-open")) { setMenu(false); menuBtn.focus(); } });
  solid();

  // ---------------------------------------------------------------- smoke
  const VERTEX = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;
  const NOISE = `
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), w.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), w.x), w.y);
}
float fbm(vec2 p) {
  float value = 0.0, amplitude = 0.5;
  mat2 turn = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    value += amplitude * noise(p);
    p = turn * p * 2.03 + vec2(8.2, 1.7);
    amplitude *= 0.5;
  }
  return value;
}`;
  const FRAGMENT = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_mobile;
${NOISE}
void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  float aspect = u_resolution.x / u_resolution.y;
  float t = u_time + 17.0;
  // Advection plus evolving domain warps: the wisps change shape as they drift.
  vec2 p = vec2(uv.x * aspect * 2.8, uv.y * 3.6);
  p += vec2(t * 0.075, -t * 0.035);
  vec2 q = vec2(fbm(p + vec2(0, t * 0.015)), fbm(p + vec2(4.7, 2.8) - t * 0.012));
  vec2 r = vec2(fbm(p + 2.8 * q + vec2(1.2, 5.6) + t * 0.016), fbm(p + 2.8 * q + vec2(6.3, 1.7) - t * 0.013));
  float cloud = fbm(p + 3.0 * r + 0.7 * q);
  float filament = fbm(p * 1.9 + 4.2 * r);
  float density = smoothstep(0.30, 0.76, cloud);
  float detail = smoothstep(0.43, 0.75, filament);
  float bandY = 0.74 + 0.05 * sin(uv.x * 5.0 + t * 0.11);
  float lowBand = exp(-pow((uv.y - bandY) / 0.20, 2.0));
  float side = smoothstep(0.62, 0.98, uv.x);
  float upper = exp(-pow((uv.y - 0.15) / 0.13, 2.0)) * smoothstep(0.42, 0.85, uv.x);
  float placement = clamp(lowBand * 0.95 + side * 0.40 + upper * 0.22, 0.0, 1.0);
  // Leave the reading column and the face clear; the mobile composition is top-heavy.
  float quietLeft = mix(0.08, 1.0, smoothstep(0.28, 0.65, uv.x));
  vec2 face = (uv - vec2(mix(0.79, 0.73, u_mobile), 0.34)) / vec2(0.18, 0.27);
  float faceClear = 1.0 - 0.94 * exp(-dot(face, face) * 2.0);
  float fade = smoothstep(0.0, 0.08, uv.y) * (1.0 - smoothstep(mix(0.78, 0.68, u_mobile), 1.0, uv.y));
  float edge = smoothstep(0.0, 0.055, uv.x) * (1.0 - smoothstep(0.94, 1.0, uv.x));
  float alpha = (density * 0.34 + detail * 0.12) * placement * quietLeft * faceClear * fade * edge;
  vec3 color = mix(vec3(0.35, 0.37, 0.35), vec3(0.70, 0.66, 0.56), cloud);
  gl_FragColor = vec4(color * alpha, alpha);
}`;

  function createSmoke(canvas) {
    let gl = null;
    try { gl = canvas.getContext("webgl", { alpha: true, depth: false, antialias: false, premultipliedAlpha: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: true }); } catch (e) { gl = null; }   // no smoke on software rendering
    const none = { setRunning() {}, paintAt() {} };
    if (!gl) { return none; }
    let program = null, buffer = null, uRes = null, uTime = null, uMobile = null;
    let active = false, lost = false, raf = 0, previous = 0, elapsed = 0;
    const compile = (type, source) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, source); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { gl.deleteShader(sh); throw new Error("smoke shader"); }
      return sh;
    };
    const paint = () => {
      if (!program || lost) { return; }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uMobile, canvas.clientWidth <= 700 ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    const resize = () => {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
      const scale = Math.min(0.65, 960 / w, 600 / h);
      const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      paint();
    };
    const init = () => {
      try {
        program = gl.createProgram();
        gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { throw new Error("smoke program"); }
        gl.useProgram(program);
        buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const pos = gl.getAttribLocation(program, "a_position");
        gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
        uRes = gl.getUniformLocation(program, "u_resolution");
        uTime = gl.getUniformLocation(program, "u_time");
        uMobile = gl.getUniformLocation(program, "u_mobile");
        resize();
        return true;
      } catch (e) { program = null; return false; }
    };
    const tick = now => {
      raf = 0;
      if (!active || lost || !program) { return; }
      if (!previous) { previous = now; }
      if (now - previous >= 1000 / 24) {               // 24 frames per second is plenty for drifting smoke
        elapsed += Math.min(100, now - previous) / 1000;
        previous = now;
        paint();
      }
      raf = requestAnimationFrame(tick);
    };
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); lost = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } program = buffer = null; });
    canvas.addEventListener("webglcontextrestored", () => { lost = false; if (init() && active) { previous = 0; raf = requestAnimationFrame(tick); } });
    if (!init()) { return none; }
    new ResizeObserver(resize).observe(canvas);
    return {
      setRunning(on) {
        active = on;
        if (on && !raf && program && !lost) { previous = 0; raf = requestAnimationFrame(tick); }
        if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
      },
      paintAt(t) { elapsed = t; paint(); }
    };
  }

  // ---------------------------------------------------------------- when the hero moves
  const CAPTURE = /[?&]capture\b/.test(window.location.search);   // still frames for checking the page
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const smoke = createSmoke(hero.querySelector(".hero-smoke"));
  let inView = true, filmPlaying = false;
  const sync = () => {
    const run = !CAPTURE && inView && !document.hidden && !reduced.matches && !filmPlaying;
    hero.classList.toggle("motion-running", run);
    smoke.setRunning(run);
    if (!run) { hero.style.setProperty("--pointer-x", "0px"); hero.style.setProperty("--pointer-y", "0px"); }
  };
  new IntersectionObserver(es => { inView = es[0].isIntersecting; sync(); }).observe(hero);
  document.addEventListener("visibilitychange", sync);
  if (reduced.addEventListener) { reduced.addEventListener("change", sync); }
  document.addEventListener("filmplaying", e => { filmPlaying = Boolean(e.detail); sync(); });
  if (window.matchMedia("(pointer: fine)").matches) {
    window.addEventListener("pointermove", e => {
      if (!hero.classList.contains("motion-running")) { return; }
      hero.style.setProperty("--pointer-x", ((e.clientX / window.innerWidth - 0.5) * 8).toFixed(2) + "px");
      hero.style.setProperty("--pointer-y", ((e.clientY / window.innerHeight - 0.5) * 4).toFixed(2) + "px");
    }, { passive: true });
  }
  if (CAPTURE) {
    const img = hero.querySelector(".hero-art img");
    window.__heroAt = t => { smoke.paintAt(t); img.style.animationDelay = (-t).toFixed(3) + "s"; };
  }
  sync();

  // ---------------------------------------------------------------- the opening gust
  // Once per visit (the script in <head> decides): the hero opens without its title; a gust of smoke comes in from the
  // right, where Fujin stands, rolls across the picture and thins away, and the title is there behind it. Only the hero
  // takes part; a scroll, click or key ends it at once.
  const GUST_FRAGMENT = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_front;
uniform float u_shift;
uniform float u_amount;
${NOISE}
void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  float aspect = u_resolution.x / u_resolution.y;
  float t = u_time;
  // the smoke's own coordinates travel with the gust (the upper part a little faster), so the billows ride along
  float shear = 1.0 + 0.2 * (0.55 - uv.y);
  vec2 p = vec2((uv.x + u_shift * shear) * aspect * 1.7, uv.y * 3.1);   // stretched along the wind
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.12)), fbm(p + vec2(4.7, 2.8) - t * 0.09));
  vec2 r = vec2(fbm(p + 2.6 * q + vec2(1.2, 5.6) + t * 0.14), fbm(p + 2.6 * q + vec2(6.3, 1.7) - t * 0.11));
  float cloud = fbm(p + 3.0 * r + 0.7 * q);
  float filament = fbm(p * 1.9 + 4.0 * r);
  // the gust: a billowing front, then a body that frays into wisps behind it
  float lean = (fbm(vec2(uv.y * 2.2 / min(aspect, 1.0) + 3.1, t * 0.4)) - 0.5) * 0.5;   // the front bulges and lags along its height
  float x = uv.x + (cloud - 0.5) * 0.34 + (r.x - 0.5) * 0.14 + lean;
  float s = x - u_front;
  float body = smoothstep(-0.06, 0.26, s) * pow(1.0 - smoothstep(0.25, 1.6, s), 2.0);
  // the whole height of the hero, a little fuller low in the room
  float rows = smoothstep(-0.04, 0.16, uv.y) * (0.82 + 0.18 * smoothstep(0.1, 0.55, uv.y));
  // the same smoke as the hero's own, only more of it: soft billows and fine wisps
  float dens = smoothstep(0.12, 0.8, cloud) * 0.72 + smoothstep(0.4, 0.76, filament) * 0.28;
  float alpha = clamp(dens * body * rows * u_amount * 1.3, 0.0, 0.88);
  vec3 col = mix(vec3(0.33, 0.34, 0.32), vec3(0.70, 0.66, 0.56), cloud);
  gl_FragColor = vec4(col * alpha, alpha);
}`;
  function runIntro() {
    const root = document.documentElement;
    if (!root.classList.contains("intro")) { return; }
    const FRAMES = /[?&]intro=frames\b/.test(window.location.search);   // still frames for checking the gust
    const showTitle = () => root.classList.remove("intro");
    if (!FRAMES && (window.scrollY > 8 || performance.now() > 2500)) { showTitle(); return; }   // not at the top, or too late
    try { sessionStorage.setItem("fujinsplat-intro", "1"); } catch (e) { /* storage blocked: it plays again next visit */ }
    const canvas = document.createElement("canvas");
    canvas.className = FRAMES ? "hero-gust is-frame" : "hero-gust";
    canvas.setAttribute("aria-hidden", "true");
    let gl = null, program = null;
    try { gl = canvas.getContext("webgl", { alpha: true, depth: false, antialias: false, premultipliedAlpha: true, failIfMajorPerformanceCaveat: !FRAMES }); } catch (e) { gl = null; }
    if (gl) {
      try {
        const shader = (type, src) => {
          const sh = gl.createShader(type);
          gl.shaderSource(sh, src); gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { throw new Error("gust shader"); }
          return sh;
        };
        program = gl.createProgram();
        gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
        gl.attachShader(program, shader(gl.FRAGMENT_SHADER, GUST_FRAGMENT));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { throw new Error("gust program"); }
      } catch (e) { program = null; }
    }
    if (!program) { showTitle(); return; }                // no WebGL: the hero as it is
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    const U = name => gl.getUniformLocation(program, name);
    const uRes = U("u_resolution"), uTime = U("u_time"), uFront = U("u_front"), uShift = U("u_shift"), uAmount = U("u_amount");
    const fit = () => {
      const w = Math.max(1, hero.clientWidth), h = Math.max(1, hero.clientHeight), k = Math.min(0.6, 1100 / w, 700 / h);
      const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    };
    // The front (hero widths from the left) comes in from past the right side fast and slows as the gust spreads; the
    // billows ride along at nine tenths of its speed; the smoke thins away over the second half. The title comes up
    // under the thickest of it, TITLE seconds in.
    const DUR = 3.4, TITLE = 1.0;
    const clamp01 = v => Math.max(0, Math.min(1, v));
    const easeOut = u => 1 - Math.pow(1 - clamp01(u), 2);
    const smooth = u => { const v = clamp01(u); return v * v * (3 - 2 * v); };
    const paint = sec => {
      const front = 1.12 - 2.1 * easeOut(sec / DUR);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, sec);
      gl.uniform1f(uFront, front);
      gl.uniform1f(uShift, (1.12 - front) * 0.9);   // the billows ride along
      gl.uniform1f(uAmount, 1 - smooth((sec - 1.5) / (DUR - 1.5)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    fit();
    paint(0);
    hero.appendChild(canvas);
    if (FRAMES) {
      const copy = [hero.querySelector(".hero-copy"), hero.querySelector(".hero-bottom")];
      window.__introAt = sec => {
        paint(sec);
        copy.forEach(el => { el.style.transition = "none"; el.style.animation = "none"; el.style.opacity = String(clamp01((sec - TITLE) / 0.9)); });
      };
      return;
    }
    let done = false, raf = 0, deadline = 0, startedAt = 0, titled = false;
    const listeners = [];
    const leave = quick => {
      if (done) { return; }
      done = true;
      clearTimeout(deadline);
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      listeners.forEach(([k, f]) => window.removeEventListener(k, f));
      showTitle();
      const drop = () => { canvas.remove(); const ext = gl.getExtension("WEBGL_lose_context"); if (ext) { ext.loseContext(); } };
      if (quick) { canvas.classList.add("is-leaving"); setTimeout(drop, 320); } else { drop(); }
    };
    // Clean up even when the renderer stops advancing frames.
    deadline = setTimeout(() => leave(false), 5000);
    canvas.addEventListener("webglcontextlost", () => leave(false), { once: true });
    const tick = now => {
      raf = 0;
      if (done) { return; }
      const sec = Math.max(0, (now - startedAt) / 1000);
      if (sec >= DUR) { leave(false); return; }
      try { paint(sec); } catch (e) { leave(false); return; }
      if (!titled && sec >= TITLE) { titled = true; showTitle(); }
      raf = requestAnimationFrame(tick);
    };
    // Start once the picture and fonts are ready, with a bounded wait.
    const img = hero.querySelector(".hero-art img");
    Promise.race([
      Promise.all([img && img.decode ? img.decode().catch(() => null) : null,
        document.fonts ? Promise.all(["400 1em Cinzel", "400 1em Inter"].map(f => document.fonts.load(f))).catch(() => null) : null]),
      new Promise(r => setTimeout(r, 1200))
    ]).then(() => {
      if (done) { return; }
      startedAt = performance.now();
      raf = requestAnimationFrame(tick);
    });
    const skip = () => leave(true);
    const onScroll = () => { if (window.scrollY > 8) { skip(); } };
    [["wheel", skip], ["touchstart", skip], ["keydown", skip], ["pointerdown", skip], ["scroll", onScroll], ["resize", fit]].forEach(([k, f]) => {
      window.addEventListener(k, f, { passive: true });
      listeners.push([k, f]);
    });
  }
  try { runIntro(); } catch (e) { document.documentElement.classList.remove("intro"); }
})();
