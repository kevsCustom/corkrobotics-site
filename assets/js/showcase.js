/* Select a plot without preloading the other videos. Each has a usable poster. */
(() => {
  const picker = document.querySelector('.plot-picker');
  const options = [...picker.querySelectorAll('button')];
  const select = choice => {
    // Pause the old video before starting the selected one in the same tap.
    for (const option of [...options.filter(o => o !== choice), choice]) {
      const shown = option === choice;
      const stage = document.getElementById(option.getAttribute('aria-controls'));
      const reel = stage.querySelector('video');
      if (shown && !reel.poster) reel.poster = reel.dataset.poster;
      if (stage.hidden === shown) {
        stage.hidden = !shown;
        // Cancel any pending play before the next visibility observation.
        reel.dispatchEvent(new Event('plotchange'));
      }
      option.setAttribute('aria-pressed', String(shown));
    }
  };
  options.forEach(option => option.addEventListener('click', () => select(option)));
  picker.hidden = false;

  // Keep one launch action in the opening view on phones.
  const heroAction = document.querySelector('.opening .action');
  const masthead = document.querySelector('.masthead');
  if (masthead && heroAction && 'IntersectionObserver' in window) {
    const header = new IntersectionObserver(([entry]) => {
      masthead.classList.toggle('show-launch', entry.boundingClientRect.bottom <= 60);
    }, {rootMargin: '-60px 0px 0px 0px'});
    header.observe(heroAction);
  }

  const details = [...document.querySelectorAll('.steps details')];
  const images = document.querySelectorAll('[data-detail]');
  for (const step of details) {
    step.addEventListener('toggle', () => {
      if (!step.open) return;
      for (const other of details) if (other !== step) other.open = false;
      for (const image of images) image.hidden = image.dataset.detail !== step.dataset.picture;
    });
  }

  // Echo the opening plot on the sheet coming through the rollers.
  const drawing = document.getElementById('rosette');
  if (drawing) {
    for (let i = 0; i < 87; i++) {
      const petal = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      const angle = 360 * i / 87;
      const scale = 1 + .13 * Math.sin(10 * Math.PI * i / 87);
      petal.setAttribute('href', '#petal');
      petal.setAttribute('transform', `translate(220 200) rotate(${angle}) scale(${scale}) translate(-220 -200)`);
      drawing.append(petal);
    }
  }

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const tray = document.querySelector('.feed-tray');
  const replay = document.querySelector('.feed-replay');
  if (!('IntersectionObserver' in window) || reduce.matches) return;
  const dispense = () => {
    tray.classList.remove('waiting');
    if (!reduce.matches) tray.classList.add('in-view');
    if (replay) replay.hidden = reduce.matches;
  };
  const reveal = new IntersectionObserver(entries => {
    for (const {isIntersecting, target, intersectionRatio = 1} of entries) {
      if (!isIntersecting) continue;
      if (target === tray) {
        if (intersectionRatio < .32) continue;
        dispense();
      } else if (!reduce.matches) target.classList.add('in-view');
      reveal.unobserve(target);
    }
  }, {threshold: [0,.32]});
  tray?.classList.add('waiting');
  document.querySelectorAll('.mechanism, .finish-stage, .feed-tray').forEach(el => reveal.observe(el));
  // A keyboard visitor can go directly to the invitation without a moving target.
  tray?.addEventListener?.('focusin', () => {
    reveal.unobserve(tray);
    tray.classList.remove('waiting', 'in-view');
    if (replay) replay.hidden = reduce.matches;
  });
  replay?.addEventListener('click', () => {
    tray.classList.remove('in-view');
    void tray.offsetWidth;
    dispense();
  });
  reduce.addEventListener('change', () => {
    if (reduce.matches) {
      reveal.disconnect();
      tray?.classList.remove('waiting', 'in-view');
      if (replay) replay.hidden = true;
    } else if (replay) replay.hidden = false;
  });
})();
