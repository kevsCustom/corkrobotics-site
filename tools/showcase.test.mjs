import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, stat} from 'node:fs/promises';
import vm from 'node:vm';

const load = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const html = await load('index.html');
const scripts = await Promise.all(['gallery-motion', 'showcase'].map(name => load('assets/js/' + name + '.js')));
const flush = () => new Promise(resolve => setImmediate(resolve));

test('each plot has a real poster, a deferred source and a matching selector', async () => {
  const plots = [...html.matchAll(/<figure class="plot" id="([^"]+)"([^>]*)>\s*<video ([^>]+)>/g)];
  assert.equal(plots.length, 3);
  for (const [i, [,id, attrs, video]] of plots.entries()) {
    assert.equal(attrs.includes('hidden'), i !== 0);
    assert.ok(html.includes('aria-pressed="' + String(i === 0) + '" aria-controls="' + id + '"'));
    assert.match(video, /muted.*playsinline preload="none"/);
    assert.doesNotMatch(video, /\ssrc=/);
    const poster = video.match(/\s(data-)?poster="([^"]+)"/);
    assert.equal(Boolean(poster[1]), i !== 0);
    for (const path of [poster[2], video.match(/data-motion-src="([^"]+)"/)[1]]) {
      assert.ok((await stat(new URL('..' + path, import.meta.url))).size > 0);
    }
  }
});

function setup(reduced = false) {
  const node = (extra = {}) => Object.assign(new EventTarget(), {
    setAttribute(key, value) { this[key] = value; },
    getAttribute(key) { return this[key]; },
    emit(type) { this.dispatchEvent(new Event(type)); }
  }, extra);
  const players = ['bloom', 'hello', 'pacific'].map((id, i) => {
    const label = node(), icon = node();
    const pause = node({querySelector: s => s === '[data-motion-label]' ? label : icon});
    const video = node({
      paused:true, poster:i ? '' : 'bloom.webp', dataset:{motionSrc:id + '.mp4', poster:id + '.webp'},
      async play() { this.paused = this.ended = false; this.emit('play'); },
      pause() { this.paused = true; this.emit('pause'); }
    });
    const button = node({'aria-controls':id});
    const stage = node({hidden:i !== 0, querySelector: s => ({
      '.feeder-video':video, video, '.feeder-toggle':pause, '.feeder-error':{}
    })[s]});
    return {id,stage,video,button,pause,label};
  });
  const picker = node({hidden:true, querySelectorAll: () => players.map(p => p.button)});
  const steps = ['pressure','scan','preview','feedback'].map((picture,i) => node({open:i===0,dataset:{picture}}));
  const images = steps.map(s => ({dataset:{detail:s.dataset.picture}}));
  const classes = new Set();
  const tray = node({classList:{add: c => classes.add(c), remove: (...items) => items.forEach(c => classes.delete(c))}});
  const replay = node({hidden:true});
  const document = node({
    querySelector: s => ({'.plot-picker':picker, '.feed-tray':tray, '.feed-replay':replay})[s],
    querySelectorAll: s => ({
      '[data-motion-feature]':players.map(p => p.stage), '.steps details':steps, '[data-detail]':images
    })[s] ?? (s.includes('.feed-tray') ? [tray] : []),
    getElementById: id => players.find(p => p.id === id)?.stage
  });
  class IntersectionObserver {
    constructor(callback) { this.callback = callback; }
    observe(target) { target.seen = (isIntersecting,intersectionRatio) => this.callback([{isIntersecting,intersectionRatio,target}]); }
    unobserve(target) { delete target.seen; }
  }
  const window = node({innerHeight: 800, IntersectionObserver, matchMedia: () => node({matches:reduced})});
  for (const src of scripts) vm.runInNewContext(src, {document,window,IntersectionObserver,Event,navigator:{}});
  return {players,picker,steps,images,tray,classes,replay};
}

test('switching pauses the previous reel immediately and leaves unused media unloaded', async () => {
  const {players:[a,b,c],picker} = setup();
  assert.equal(picker.hidden, false);
  a.video.seen(true);
  b.button.emit('click');
  assert.equal(a.video.paused, true);
  assert.equal(a.stage.hidden, true);
  assert.equal(b.video.poster, 'hello.webp');
  assert.equal(b.button['aria-pressed'], 'true');
  b.video.seen(true);
  await flush();
  assert.equal(b.video.paused, false);
  assert.equal(c.video.src, undefined);
  assert.equal(c.video.poster, '');
  a.video.seen(true);
  await flush();
  assert.equal(a.video.paused, true);
});

test('a completed drawing can be replayed and a manual pause survives a switch', async () => {
  const {players:[a,b]} = setup();
  b.button.emit('click');
  b.video.seen(true);
  await flush();
  b.video.paused = b.video.ended = true;
  b.video.emit('ended');
  assert.equal(b.label.textContent, 'Replay animation');
  b.pause.emit('click');
  await flush();
  assert.equal(b.video.paused, false);
  b.pause.emit('click');
  a.button.emit('click');
  b.button.emit('click');
  b.video.seen(true);
  await flush();
  assert.equal(b.video.paused, true);
});

test('reduced motion keeps the sheet visible and lets visitors start the chosen plot explicitly', async () => {
  const {players:[,,c], classes} = setup(true);
  assert.equal(classes.size, 0);
  c.button.emit('click');
  c.video.seen(true);
  assert.equal(c.video.src, undefined);
  c.pause.emit('click');
  await flush();
  assert.equal(c.video.src, 'pacific.mp4');
  assert.equal(c.video.paused, false);
});

test('step artwork follows the open detail and the signup invitation feeds once', () => {
  const {steps,images,classes,tray} = setup();
  steps[2].open = true;
  steps[2].emit('toggle');
  assert.deepEqual(steps.map(s => s.open), [false,false,true,false]);
  assert.deepEqual(images.filter(i => !i.hidden).map(i => i.dataset.detail), ['preview']);
  tray.seen(false);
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

test('the five homepage scenes have compact, on-demand mobile encodes and a tap fallback', async () => {
  const scenes = [...html.matchAll(/<video [^>]+data-mobile-src="([^"]+)"[^>]*>/g)];
  assert.equal(scenes.length, 5);
  for (const [tag, url] of scenes) {
    const source = tag.match(/data-motion-src="([^"]+)"/)[1];
    assert.equal(url.split('?')[0], source.split('?')[0].replace('.mp4', '-mobile.mp4'));
    assert.match(tag, /muted.*playsinline preload="none"/);
    assert.doesNotMatch(tag, /\ssrc=/);
    const phone = await stat(new URL('..' + url, import.meta.url));
    const desktop = await stat(new URL('..' + source, import.meta.url));
    assert.ok(phone.size > 0 && phone.size < desktop.size / 2);
  }
  assert.equal(html.match(/class="tap-play" hidden/g)?.length, 3);
});

test('selecting a drawing starts it during the tap even before its intersection update', async () => {
  const {players:[first, second]} = setup();
  first.video.seen(true);
  second.video.getBoundingClientRect = () => ({top:10,bottom:300,height:290});
  second.button.emit('click');
  assert.equal(first.video.paused, true);
  assert.equal(second.video.paused, false);
});
