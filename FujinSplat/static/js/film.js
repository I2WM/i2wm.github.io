// Keep the cover local and connect to YouTube when the viewer chooses Play.
(function () {
  "use strict";
  const stage = document.querySelector("[data-film]");
  if (!stage || !["http:", "https:"].includes(location.protocol)) { return; }

  const cover = stage.querySelector("[data-play]");
  const error = document.querySelector(".film-error");
  const announce = playing => document.dispatchEvent(new CustomEvent("filmplaying", { detail: playing }));
  let frame, player, controls, pausedOffscreen = false, visibleFraction = 1;

  function loadControls() {
    if (window.YT && window.YT.Player) { return Promise.resolve(window.YT); }
    if (!controls) {
      controls = new Promise((resolve, reject) => {
        window.onYouTubeIframeAPIReady = () => resolve(window.YT);
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.addEventListener("error", reject, { once: true });
        document.head.append(script);
      });
    }
    return controls;
  }

  function showCover(failed) {
    const focusCover = stage.contains(document.activeElement);
    const finished = player;
    const embedded = frame;
    player = frame = null;
    pausedOffscreen = false;
    if (finished) { finished.destroy(); }
    else if (embedded) { embedded.remove(); }
    stage.classList.remove("is-embedded");
    cover.hidden = false;
    error.hidden = !failed;
    announce(false);
    if (focusCover) { cover.focus({ preventScroll: true }); }
  }

  function updatePlayback() {
    if (!player || typeof player.getPlayerState !== "function" || document.fullscreenElement) { return; }
    const state = player.getPlayerState();
    if (visibleFraction < 0.05 && state === window.YT.PlayerState.PLAYING) {
      pausedOffscreen = true;
      player.pauseVideo();
    } else if (visibleFraction >= 0.5 && pausedOffscreen && state === window.YT.PlayerState.PAUSED) {
      pausedOffscreen = false;
      player.playVideo();
    }
  }

  cover.addEventListener("click", event => {
    if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) { return; }
    event.preventDefault();
    if (frame) { return; }

    const embed = new URL("/embed" + new URL(cover.href).pathname, "https://www.youtube.com");
    embed.searchParams.set("autoplay", "1");
    embed.searchParams.set("playsinline", "1");
    embed.searchParams.set("enablejsapi", "1");
    embed.searchParams.set("origin", location.origin);
    const iframe = document.createElement("iframe");
    iframe.className = "film-video";
    iframe.title = "The FujinSplat video, narrated, with subtitles";
    iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.src = embed.href;
    frame = iframe;
    error.hidden = true;
    cover.hidden = true;
    stage.classList.add("is-embedded");
    stage.append(iframe);
    iframe.focus({ preventScroll: true });
    loadControls().then(YT => {
      if (frame !== iframe) { return; }
      player = new YT.Player(iframe, {
        events: {
          onStateChange(event) {
            const state = event.data;
            if (state === YT.PlayerState.ENDED) { showCover(false); return; }
            announce(state === YT.PlayerState.PLAYING || state === YT.PlayerState.BUFFERING);
            updatePlayback();
          },
          onError() { showCover(true); }
        }
      });
    }).catch(() => announce(false));
  });

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      visibleFraction = entries[entries.length - 1].intersectionRatio;
      updatePlayback();
    }, { rootMargin: "-64px 0px 0px 0px", threshold: [0, 0.05, 0.5] }).observe(stage);
  }
})();
