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
    let visible = false, active = true, manualPlay = false, manualPause = false;
    let blocked = false, failed = false, pending = false, generation = 0;
    let retried = false;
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
      label.textContent = playing ? 'Pause animation' : video.ended ? 'Replay animation' : 'Play animation';
      icon.setAttribute('d', playing ? 'M8 5v14M16 5v14' :
        video.ended ? 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5' : 'm8 5 11 7-11 7Z');
    };
    const stop = () => {
      generation++;
      pending = false;
      video.pause();
      update();
    };
    const start = () => {
      if (!video.paused || pending) return;
      const token = ++generation;
      pending = true;
      stage(true);
      if (!video.getAttribute('src')) video.src = video.dataset.motionSrc;
      video.play().then(() => {
        if (token === generation) pending = false;
        if (!allowed()) video.pause();
        update();
      }).catch(() => {
        if (token !== generation) return;
        pending = false;
        // A failed request has its own error event. Autoplay denials stay manual.
        if (video.error) return;
        blocked = true;
        stage(false, true);
        manualPlay = false;
        update();
      });
    };
    const sync = () => allowed() ? start() : stop();
    button.hidden = false;
    video.muted = true;
    video.addEventListener('play', update);
    video.addEventListener('playing', () => { started = true; });
    video.addEventListener('pause', update);
    video.addEventListener('ended', () => {
      stage(false, true);
      manualPause = true;
      manualPlay = false;
      update();
    });
    video.addEventListener('plotchange', () => {
      if (!feature.hidden && video.ended) manualPause = false;
      sync();
    });
    video.addEventListener('error', () => {
      // A failed initial request can be reported as NETWORK or SRC_NOT_SUPPORTED.
      // Try once. Leaving the page, switching drawings or pausing cancels the timer.
      if (!retried && [2, 4].includes(video.error?.code) && video.getAttribute('src')) {
        retried = true;
        stop();
        video.removeAttribute('src');
        video.load();
        const token = generation;
        pending = true;
        window.setTimeout(() => {
          if (token !== generation) return;
          pending = false;
          sync();
        }, 600);
        return;
      }
      failed = true;
      stage(false, true);
      stop();
      button.hidden = true;
      error.hidden = false;
      video.removeAttribute('src');
      video.load();
    });
    button.addEventListener('click', () => {
      if (!video.paused || pending) {
        manualPause = true;
        manualPlay = false;
      } else {
        manualPlay = true;
        entered = true;
        manualPause = blocked = false;
      }
      sync();
    });
    prepare();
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
