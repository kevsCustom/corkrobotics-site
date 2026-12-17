import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, stat} from 'node:fs/promises';
import vm from 'node:vm';

const load = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const html = await load('index.html');
const scripts = await Promise.all(['gallery-motion', 'showcase'].map(name => load('assets/js/' + name + '.js')));
const flush = () => new Promise(resolve => setImmediate(resolve));
const how = await load('how-it-works.html');
const business = await load('uses/business-customization.html');

test('the only hero animation is an inline loop and the launch action is always available', () => {
  const hero = html.match(/<section class="opening"[^]*?<\/section>/)[0];
  assert.equal(hero.match(/<video /g).length, 1);
  assert.match(hero, /muted loop playsinline/);
  assert.match(hero, /studio-loop\.mp4/);
  assert.match(hero, /href="\/launch#signup"/);
  assert.doesNotMatch(hero, /data-film|plot-picker|hello|fullscreen|\scontrols\b/);
});

test('the illustration, fold and spec animations are separate visible scenes', () => {
  assert.doesNotMatch(html, /plot-picker|plot-hello|data-picture|data-detail|class="steps"/);
  const figures = [...html.matchAll(/<figure [^>]*data-motion-feature[^>]*>[^]*?<\/figure>/g)];
  assert.equal(figures.length, 4);
  for (const [i, id] of ['studio-loop','pacific','fold','grip-specs'].entries()) {
    const [figure] = figures[i];
    assert.doesNotMatch(figure, /<figure [^>]*hidden|<video [^>]*hidden/);
    assert.ok(figure.includes('id="reel-' + id + '"'));
    assert.ok(figure.includes('aria-controls="reel-' + id + '"'));
    assert.ok(figure.includes('class="feeder-error"'));
  }
});

test('both workflow guides lead with a visual batch example and a complete poster', () => {
  for (const page of [how, business]) {
    const start = page.match(/<section class="guide-hero[^]*?<\/section>/)[0];
    assert.match(start, /packaging\.mp4/);
    assert.match(start, /poster="[^"]*packaging\.webp"/);
    assert.match(start, /data-intro="[^"]*packaging-start\.webp"/);
    assert.match(page, /gallery-motion\.js/);
    assert.doesNotMatch(page, /Imagine preparing|Example request/);
  }
});

test('professional fields are visible in the last section with no disclosure to open', () => {
  const section = html.slice(html.indexOf('<section class="applications"'), html.indexOf('</main>'));
  assert.match(section, /id="uses"/);
  assert.doesNotMatch(section, /<details|<p>|<button/);
  assert.equal(section.match(/<section/g).length, 1);
  assert.equal(section.match(/href="\/uses\//g).length, 3);
  for (const field of ['Packaging design','Illustration','Robotics education']) assert.ok(section.includes(field));
});

function setup(reduced = false) {
  const node = (extra = {}) => Object.assign(new EventTarget(), {
    setAttribute(key, value) { this[key] = value; },
    getAttribute(key) { return this[key]; },
    emit(type) { this.dispatchEvent(new Event(type)); }
  }, extra);
  const players = ['studio-loop', 'pacific', 'fold', 'grip-specs'].map((id, i) => {
    const label = node(), icon = node();
    const pause = node({querySelector: s => s === '[data-motion-label]' ? label : icon});
    const video = node({
      paused:true, loop:i === 0, poster:id + '.webp',
      dataset:{motionSrc:id + '.mp4', mobileSrc:id + '-mobile.mp4'},
      async play() { this.paused = this.ended = false; this.emit('play'); this.emit('playing'); },
      pause() { this.paused = true; this.emit('pause'); }
    });
    const stage = node({hidden:false, querySelector:s => ({
      '.feeder-video':video, '.feeder-toggle':pause, '.feeder-error':{}
    })[s]});
    return {id,stage,video,pause,label};
  });
  const classes = new Set();
  const tray = node({classList:{add: c => classes.add(c), remove: (...items) => items.forEach(c => classes.delete(c))}});
  const replay = node({hidden:true});
  const document = node({
    querySelector: s => ({'.feed-tray':tray, '.feed-replay':replay})[s],
    querySelectorAll: s => s === '[data-motion-feature]' ? players.map(p => p.stage) : s.includes('.feed-tray') ? [tray] : [],
    getElementById: () => null
  });
  class IntersectionObserver {
    constructor(callback) { this.callback = callback; }
    observe(target) { target.seen = (isIntersecting,intersectionRatio) => this.callback([{isIntersecting,intersectionRatio,target}]); }
    unobserve(target) { delete target.seen; }
  }
  const window = node({innerHeight: 800, IntersectionObserver, setTimeout, clearTimeout, matchMedia: () => node({matches:reduced})});
  for (const src of scripts) vm.runInNewContext(src, {document,window,IntersectionObserver,Event,navigator:{}});
  return {players,tray,classes,replay};
}

test('scroll starts each scene without a tap, loading only visible video', async () => {
  for (const {id, video, pause, label} of setup().players) {
    assert.equal(video.src, undefined);
    assert.equal(pause.hidden, true);
    video.seen(true, .08);
    if (!video.loop) assert.equal(video.src, undefined);
    video.seen(true, .64);
    if (!video.loop) assert.equal(video.src, undefined);
    video.seen(true, .75);
    await flush();
    assert.equal(video.src, id + '.mp4');
    assert.equal(video.paused, false);
    assert.equal(label.textContent, 'Pause animation');
    video.seen(false, 0);
    assert.equal(video.paused, true);
  }
});

test('reduced motion keeps the poster and invitation visible and offers playback', async () => {
  const {players:[, illustration], classes} = setup(true);
  assert.equal(classes.size, 0);
  illustration.video.seen(true, 1);
  assert.equal(illustration.video.src, undefined);
  assert.equal(illustration.pause.hidden, false);
  illustration.pause.emit('click');
  await flush();
  assert.equal(illustration.video.paused, false);
});

test('the signup invitation feeds once', () => {
  const {classes,tray} = setup();
  assert.deepEqual([...classes], ['waiting']);
  tray.seen(true);
  assert.deepEqual([...classes], ['in-view']);
  assert.equal(tray.seen, undefined);
});

test('tabbing to the sheet reveals the link immediately, with replay available on demand', () => {
  const {tray, classes, replay} = setup();
  tray.seen(true,.23);
  assert.deepEqual([...classes], ['waiting']);
  assert.equal(replay.hidden, true);
  tray.emit('focusin');
  assert.equal(classes.size, 0);
  assert.equal(replay.hidden, false);
  assert.equal(tray.seen, undefined);
  replay.emit('click');
  assert.deepEqual([...classes], ['in-view']);
});

test('Sky Blue is selected on load and the two scroll scenes have a static alternative', async () => {
  assert.match(html, /class="finish-photo" src="[^"]*cork-v1-sky-blue.webp"/);
  assert.match(html, /value="sky-blue" checked/);
  assert.match(html, /data-comparison-name>Sky Blue</);
  assert.match(html, /id="invitation"[^]*href="\/launch#signup"/);
  const scenes = [...html.matchAll(/<video [^>]+data-intro="[^"]+"[^>]+>/g)];
  assert.equal(scenes.length, 2);
  for (const [video] of scenes) {
    assert.doesNotMatch(video, /\s(?:loop|autoplay|src=)/);
    for (const [,key] of video.matchAll(/(?:poster|data-intro|data-motion-src)="([^"]+)"/g)) {
      assert.ok((await stat(new URL('..' + key, import.meta.url))).size > 0);
    }
  }
});

test('the carried sheet, finished poster and native reader all describe Cork V1', async () => {
  const scene = html.match(/<figure class="placing-scene"[^]*?<\/figure>/)[0];
  assert.match(scene, /grip-specs\.mp4/);
  assert.match(scene, /grip-specs\.webp/);
  assert.match(scene, /2\+ hours of continuous use per charge/);
  assert.match(scene, /short drawing sessions[^<]*can last a full workday/);
  assert.doesNotMatch(html, /battery life target/i);
  assert.match(scene, /class="spec-open" popovertarget="read-specs"/);
  assert.match(scene, /id="read-specs" popover="auto"/);
  assert.match(scene, /popovertarget="read-specs" popovertargetaction="hide"/);
  assert.deepEqual([...scene.matchAll(/<li><strong>(.*?)<\/strong>(.*?)<\/li>/g)].map(m => m.slice(1)), [
    ['2+ hours', 'Continuous use'], ['Closed-loop', 'Motion control'], ['Active', 'Pressure control']
  ]);
  assert.doesNotMatch(html, /led-picture-frame|sketch-link|grip-note|From sketch/);
  const style = await load('assets/css/showcase.css');
  assert.ok(style.includes('.placing-scene:not([data-running]) .spec-open'));
  assert.ok(style.includes('.placing-scene[data-complete] .landing-proof'));
});

test('large product headings stay inside the page and film, away from the consent notice', async () => {
  const css = await load('assets/css/showcase.css');
  assert.doesNotMatch(css, /\.v1-home\s+h[23]\s*\{/);
  assert.equal(css.match(/\.v1-home :where\(main, \.film-dialog\) h2 \{/g)?.length, 2);
});

test('every scene has a smaller on-demand mobile encode and a poster', async () => {
  const scenes = [...(html + how + business).matchAll(/<video [^>]+data-mobile-src="([^"]+)"[^>]*>/g)];
  assert.equal(scenes.length, 6);
  for (const [tag, url] of scenes) {
    const poster = tag.match(/poster="([^"]+)"/)[1];
    assert.ok((await stat(new URL('..' + poster, import.meta.url))).size > 0);
    const source = tag.match(/data-motion-src="([^"]+)"/)[1];
    assert.equal(url.split('?')[0], source.split('?')[0].replace('.mp4', '-mobile.mp4'));
    assert.match(tag, /muted.*playsinline preload="none"/);
    assert.doesNotMatch(tag, /\ssrc=/);
    const phone = await stat(new URL('..' + url, import.meta.url));
    const desktop = await stat(new URL('..' + source, import.meta.url));
    assert.ok(phone.size > 0 && phone.size < desktop.size / 2);
  }
});
