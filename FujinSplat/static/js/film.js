// The film plays by itself, muted (browsers allow no more), once it is on screen; "Sound on" unmutes it. It pauses when
// it leaves the screen and resumes when it returns, unless the viewer paused it. With reduced motion or a data saver,
// the cover's Play button starts it instead. The cover returns at the end.
(function () {
  "use strict";
  const stage = document.querySelector("[data-film]");
  if (!stage) { return; }
  const video = stage.querySelector("video");
  const cover = stage.querySelector("[data-play]");
  const sound = stage.querySelector("[data-sound]");
  const error = document.querySelector(".film-error");
  const announce = on => document.dispatchEvent(new CustomEvent("filmplaying", { detail: on }));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const saver = Boolean(navigator.connection && navigator.connection.saveData);
  const auto = () => !reduced.matches && !saver;
  let viewerPaused = false, ended = false, pausing = false;

  const load = () => {
    if (!video.getAttribute("src") || video.error) { video.preload = "auto"; video.src = video.dataset.src; }
  };
  const syncSound = () => { sound.hidden = !(cover.hidden && video.muted); };
  function showCover(focus) {
    announce(false);
    video.controls = false;
    video.removeAttribute("src");
    video.load();
    cover.hidden = false;
    stage.classList.remove("is-auto");
    syncSound();
    if (focus) { cover.focus({ preventScroll: true }); }
  }
  function play() {
    load();
    error.hidden = true;
    const p = video.play();
    if (p && p.catch) {
      p.catch(e => {
        if (e.name === "AbortError") { return; }
        if (e.name === "NotAllowedError") {
          if (!video.muted) { video.muted = true; play(); return; }   // sound refused without a click: carry on muted
          stage.classList.remove("is-auto");                          // playing refused (e.g. low-power mode): the Play button
          return;
        }
        showCover(); error.hidden = false;
      });
    }
  }

  cover.addEventListener("click", () => {
    viewerPaused = false; ended = false;
    video.muted = false;
    play();
    video.focus({ preventScroll: true });
  });
  sound.addEventListener("click", () => {
    video.muted = false;
    if (video.paused) { viewerPaused = false; play(); }
    video.focus({ preventScroll: true });
  });
  video.addEventListener("volumechange", syncSound);
  video.addEventListener("playing", () => { cover.hidden = true; video.controls = true; syncSound(); });
  video.addEventListener("play", () => { viewerPaused = false; announce(true); });
  video.addEventListener("pause", () => {
    announce(false);
    if (pausing) { pausing = false; } else if (!video.ended) { viewerPaused = true; }
  });
  video.addEventListener("ended", () => { ended = true; showCover(stage.contains(document.activeElement)); });
  video.addEventListener("error", () => { if (video.getAttribute("src")) { error.hidden = false; stage.classList.remove("is-auto"); } });

  if (auto()) {
    stage.classList.add("is-auto");
    video.muted = true; video.defaultMuted = true;
    // Start fetching once any of it is on screen (the file begins with its index, so playing starts after the first bytes).
    new IntersectionObserver((es, io) => { if (es[0].isIntersecting) { load(); io.disconnect(); } }, { rootMargin: "-1px 0px -1px 0px" }).observe(stage);
  }
  // Play when half of it is on screen; pause when it leaves, unless it plays full screen or picture in picture.
  new IntersectionObserver(es => {
    const e = es[es.length - 1], r = e.isIntersecting ? e.intersectionRatio : 0;
    const inPage = !document.fullscreenElement && !document.pictureInPictureElement && !video.webkitDisplayingFullscreen;
    if (r >= 0.5) {
      if (auto() && !viewerPaused && !ended && video.paused) { play(); }
    } else if (r < 0.05 && inPage && !video.paused) {
      pausing = true; video.pause();
    }
  }, { rootMargin: "-64px 0px 0px 0px", threshold: [0, 0.05, 0.5] }).observe(stage);
})();
