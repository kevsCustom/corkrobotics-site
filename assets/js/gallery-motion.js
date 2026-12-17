/* Each animation owns its playback state; posters and links work without JavaScript. */
(() => {
  const initMotion = (feature) => {
    const video = feature.querySelector('.feeder-video');
    const button = feature.querySelector('.feeder-toggle');
    if (!video || !button) return;
    const label = button.querySelector('[data-motion-label]');
    const icon = button.querySelector('[data-motion-icon]');
    const error = feature.querySelector('.feeder-error');
    const dialog = document.querySelector('.image-dialog, .film-dialog');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = navigator.connection;
    const compact = window.matchMedia('(max-width: 760px), (max-height: 500px) and (pointer: coarse)');
    const phoneSource = video.dataset.mobileSrc;
    const playHint = feature.querySelector('.tap-play');
    let visible = false, active = true, manualPlay = false, manualPause = false;
    let blocked = false, failed = false, pending = false, generation = 0;
    let retried = false, startupTimer;
    const clearStartup = () => {
      if (startupTimer != null) window.clearTimeout(startupTimer);
      startupTimer = undefined;
    };
    const constrained = () => connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType);
    // New drawing and placement scenes must be legible before the clock starts.
    // Their static posters show the completed action, including the readable specs.
    const intro = video.dataset.intro;
    const finished = video.poster;
    let entered = !intro, started = false;
    const stage = (running, complete = false) => {
      if (!intro) return;
      feature.toggleAttribute('data-running', running);
      feature.toggleAttribute('data-complete', complete);
      if (!started || failed) video.poster = running ? intro : finished;
    };
    const prepare = () => {
      if (!started) stage('IntersectionObserver' in window && !reduced.matches && !constrained() && !blocked);
    };
    const allowed = () => visible && !feature.hidden && active && !document.hidden && !dialog?.open && !failed &&
      (manualPlay || (entered && !manualPause && !blocked && !reduced.matches && !constrained()));
    const update = () => {
      const playing = !video.paused;
      if (playHint) playHint.hidden = playing || failed || video.ended ||
        !(blocked || reduced.matches || constrained());
      feature.toggleAttribute?.('data-play-needed', !playing && !failed && !video.ended &&
        (blocked || reduced.matches || constrained()));
      label.textContent = playing ? 'Pause animation' : video.ended ? 'Replay animation' : 'Play animation';
      icon.setAttribute('d', playing ? 'M8 5v14M16 5v14' :
        video.ended ? 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5' : 'm8 5 11 7-11 7Z');
    };
    const stop = () => {
      generation++;
      clearStartup();
      pending = false;
      video.pause();
      update();
    };
    const unload = () => {
      video.removeAttribute('src');
      video.load();
    };
    const fallback = () => {
      failed = true;
      stage(false, true);
      stop();
      button.hidden = true;
      error.hidden = false;
      unload();
    };
    const offerPlay = () => {
      if (manualPlay) return fallback();
      blocked = true;
      stop();
      // Safari can keep painting the decoded first frame over a changed poster.
      started = false;
      stage(false, true);
      unload();
    };
    const start = () => {
      if (!video.paused || pending) return;
      const token = ++generation;
      pending = true;
      stage(true);
      // Choose once per load. Rotating the phone must not reset a playing reel.
      if (!video.getAttribute('src')) {
        video.src = phoneSource && compact.matches && !retried ? phoneSource : video.dataset.motionSrc;
      }
      // A stalled play promise may never reject on a weak connection.
      if (phoneSource) startupTimer = window.setTimeout(() => {
        if (token === generation && pending) offerPlay();
      }, 9000);
      video.play().then(() => {
        if (token === generation) {
          pending = false;
          clearStartup();
        }
        if (!allowed()) video.pause();
        update();
      }).catch(() => {
        if (token !== generation) return;
        clearStartup();
        pending = false;
        // Network/decoder failures have their own error event.
        if (!video.error) offerPlay();
      });
    };
    const sync = () => allowed() ? start() : stop();
    button.hidden = false;
    video.defaultMuted = video.muted = true;
    video.playsInline = true;
    video.addEventListener('play', update);
    video.addEventListener('playing', () => { started = true; clearStartup(); });
    video.addEventListener('pause', update);
    video.addEventListener('ended', () => {
      stage(false, true);
      manualPause = true;
      manualPlay = false;
      update();
    });
    video.addEventListener('plotchange', () => {
      if (feature.hidden) {
        visible = false;
        stop();
        return;
      }
      if (video.ended) manualPause = false;
      // Keep play() inside the picker's tap, before the next observer callback.
      const bounds = video.getBoundingClientRect?.();
      if (bounds) visible = bounds.height > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight;
      if (!reduced.matches && !constrained()) blocked = false;
      sync();
    });
    video.addEventListener('error', () => {
      // A failed initial request can be reported as NETWORK or SRC_NOT_SUPPORTED.
      // Try once. Leaving the page, switching drawings or pausing cancels the timer.
      if (failed) return;
      if (!retried && [2, 3, 4].includes(video.error?.code) && video.getAttribute('src')) {
        retried = true;
        stop();
        unload();
        const token = generation;
        pending = true;
        window.setTimeout(() => {
          if (token !== generation) return;
          pending = false;
          sync();
        }, 600);
        return;
      }
      fallback();
    });
    const toggle = () => {
      if (!video.paused || pending) {
        manualPause = true;
        manualPlay = false;
      } else {
        manualPlay = true;
        entered = true;
        manualPause = blocked = false;
      }
      sync();
    };
    button.addEventListener('click', toggle);
    playHint?.addEventListener('click', toggle);
    prepare();
    update();
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        const entry = entries[entries.length - 1];
        visible = entry.isIntersecting;
        if (visible && !entered) {
          const ratio = entry.intersectionRatio ?? 1;
          const fillsScreen = entry.rootBounds && entry.intersectionRect.height >= entry.rootBounds.height * .65;
          entered = ratio >= .42 || fillsScreen;
        }
        sync();
      }, {threshold: intro ? [0, .15, .25, .33, .42, .55] : [0, .25]}).observe(video);
    } else {
      visible = true;
      blocked = true; // Browsers without visibility observation use explicit play.
    }
    const preferencesChanged = () => { manualPlay = false; prepare(); sync(); };
    reduced.addEventListener('change', preferencesChanged);
    connection?.addEventListener?.('change', preferencesChanged);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', () => { active = false; stop(); });
    window.addEventListener('pageshow', () => { active = true; sync(); });
    document.querySelectorAll('[data-gallery-image], [data-film]').forEach(link => link.addEventListener('click', sync));
    dialog?.addEventListener('close', sync);
  };
  document.querySelectorAll('[data-motion-feature]').forEach(initMotion);
})();
