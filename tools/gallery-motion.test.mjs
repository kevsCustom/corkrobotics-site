import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source = await readFile(new URL('../assets/js/gallery-motion.js', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
function events(target = {}) {
  const handlers = new Map();
  target.addEventListener = (name, fn) => { if (!handlers.has(name)) handlers.set(name, []); handlers.get(name).push(fn); };
  target.emit = name => handlers.get(name)?.forEach(fn => fn());
  return target;
}
function page({reduced = false, saveData = false, reject = false, delayed = false, scene = false, count = 1, mobile = false, observe = true} = {}) {
  const dialog = events({open:false}), imageLink = events();
  const preference = events({matches:reduced}), connection = events({saveData});
  const players = Array.from({length:count}, (_, index) => {
    let finish;
    const label = {}, icon = {setAttribute() {}}, error = {hidden:true};
    const video = events({paused:true, dataset:{motionSrc:`/film-${index}.mp4`}, plays:0});
    if (mobile) video.dataset.mobileSrc = '/phone.mp4';
    if (scene) {
      video.dataset.intro = '/before.webp';
      video.poster = '/after.webp';
    }
    video.getAttribute = () => video.src || null;
    video.removeAttribute = () => { delete video.src; };
    video.load = () => { video.error = null; };
    video.pause = () => { video.paused = true; video.emit('pause'); };
    video.play = () => {
      video.plays++;
      if (reject === true || (reject === "once" && video.plays === 1)) return Promise.reject(new Error('autoplay blocked'));
      const played = () => { video.ended = video.paused = false; video.emit('play'); video.emit('playing'); };
      if (delayed) return new Promise(resolve => { finish = () => { played(); resolve(); }; });
      played(); return Promise.resolve();
    };
    const button = events({hidden:true,querySelector:s=>s==='[data-motion-label]'?label:icon});
    const feature = {querySelector:s=>({'.feeder-video':video,'.feeder-toggle':button,'.feeder-error':error})[s]};
    feature.toggleAttribute = (key, enabled) => feature[key] = enabled;
    return {video,button,label,error,feature,finish:()=>finish()};
  });
  const document = events({hidden:false,querySelector:()=>dialog,querySelectorAll:s=>s==='[data-motion-feature]'?players.map(p=>p.feature):[imageLink]});
  class IntersectionObserver {
    constructor(fn) { this.fn=fn; }
    observe(video) { players.find(p=>p.video===video).visible=(value, intersectionRatio, bounds)=>this.fn([{isIntersecting:value, intersectionRatio,...bounds}]); }
  }
  const timers = new Map();
  let id = 0;
  const window = events({matchMedia:q=> q.includes('width') ? {matches:mobile} : preference, IntersectionObserver,
    setTimeout(fn) {timers.set(++id, fn); return id;}, clearTimeout(id){timers.delete(id);} });
  if (!observe) delete window.IntersectionObserver;
  vm.runInNewContext(source,{window,document,navigator:{connection},IntersectionObserver});
  return {...players[0],players,dialog,imageLink,document,window,preference,connection,timers};
}
test('animation loads only on screen and pauses offscreen or behind an image or film dialog',async()=>{
  const p=page();assert.equal(p.video.src,undefined);
  p.visible(true);await flush();assert.equal(p.video.paused,false);
  p.visible(false);assert.equal(p.video.paused,true);
  p.visible(true);await flush();p.dialog.open=true;p.imageLink.emit('click');assert.equal(p.video.paused,true);
  p.dialog.open=false;p.dialog.emit('close');await flush();assert.equal(p.video.paused,false);
  p.document.hidden=true;p.document.emit('visibilitychange');assert.equal(p.video.paused,true);
});
test('reduced motion and data saving keep the poster; explicit play remains available',async()=>{
  for(const options of [{reduced:true},{saveData:true}]) {
    const p=page(options);p.visible(true);await flush();assert.equal(p.video.src,undefined);
    p.button.emit('click');await flush();assert.equal(p.video.paused,false);assert.equal(p.label.textContent,'Pause animation');
    p.preference.matches=true;p.preference.emit('change');assert.equal(p.video.paused,true);
  }
});
test('manual pause persists across scrolling and page restoration',async()=>{
  const p=page();p.visible(true);await flush();p.button.emit('click');assert.equal(p.video.paused,true);
  p.visible(false);p.visible(true);p.window.emit('pagehide');p.window.emit('pageshow');await flush();
  assert.equal(p.video.plays,1);assert.equal(p.label.textContent,'Play animation');
  p.button.emit('click');await flush();assert.equal(p.video.paused,false);
});
test('blocked autoplay is not retried while scrolling',async()=>{
  const p=page({reject:true});p.visible(true);await flush();p.visible(false);p.visible(true);await flush();
  assert.equal(p.video.plays,1);assert.equal(p.label.textContent,'Play animation');assert.equal(p.button.hidden,false);
});
test('late play completion cannot restart a hidden or manually paused animation',async()=>{
  for(const cancel of [p=>p.window.emit('pagehide'),p=>p.button.emit('click'),p=>{p.preference.matches=true;p.preference.emit('change');}]) {
    const p=page({delayed:true});p.visible(true);cancel(p);p.finish();await flush();assert.equal(p.video.paused,true);
  }
});
test('failed media retains the poster and offers the direct video fallback',async()=>{
  const p=page();p.visible(true);await flush();p.video.emit('error');p.visible(false);p.visible(true);
  assert.equal(p.error.hidden,false);assert.equal(p.button.hidden,true);assert.equal(p.video.src,undefined);assert.equal(p.video.paused,true);
});

test('two animations keep playback, manual pause and errors independent', async () => {
  const p=page({count:2}); const [gripper,feeder]=p.players;
  gripper.visible(true);await flush();
  assert.equal(gripper.video.paused,false);assert.equal(feeder.video.src,undefined);
  gripper.button.emit('click');feeder.visible(true);await flush();
  assert.equal(gripper.video.paused,true);assert.equal(feeder.video.paused,false);
  gripper.video.emit('error');assert.equal(feeder.error.hidden,true);assert.equal(feeder.video.paused,false);
  p.dialog.open=true;p.imageLink.emit('click');assert.equal(feeder.video.paused,true);
  p.dialog.open=false;p.dialog.emit('close');await flush();assert.equal(feeder.video.paused,false);
  assert.equal(gripper.video.paused,true);
});

test('the gripper waits for a clear view, lands once and leaves the spec sheet in place until replay', async () => {
  const p = page({scene:true});
  assert.equal(p.video.poster, '/before.webp');
  p.visible(true, .2);
  assert.equal(p.video.plays, 0);
  p.visible(true, .74);
  await flush();
  assert.equal(p.video.plays, 1);
  assert.equal(p.feature['data-running'], true);
  p.video.ended = p.video.paused = true;
  p.video.emit('ended');
  p.visible(false, 0);
  p.visible(true, 1);
  assert.equal(p.feature['data-running'], false);
  assert.equal(p.feature['data-complete'], true);
  assert.equal(p.video.plays, 1);
  p.button.emit('click');
  await flush();
  assert.equal(p.feature['data-complete'], false);
  assert.equal(p.video.plays, 2);
});

test('a reduced, blocked or failed scene leaves the finished poster and spec sheet available', async () => {
  for (const opts of [{reduced:true}, {saveData:true}, {reject:true}, {}]) {
    const p = page({scene:true,...opts});
    p.visible(true, 1);
    await flush();
    if (!Object.keys(opts).length) p.video.emit('error');
    assert.equal(p.video.poster, '/after.webp');
    assert.equal(p.feature['data-running'], false);
    if (opts.saveData || opts.reduced) assert.equal(p.video.plays, 0);
  }
});

test('a failed media request gets one retry, then the finished poster and direct link', async () => {
  for (const code of [2,4]) {
    const p = page({scene:true});
    const timers = [];
    p.window.setTimeout = callback => timers.push(callback);
    p.visible(true, 1);
    await flush();
    p.video.error = {code};
    p.video.emit('error');
    assert.equal(p.video.plays,1);
    assert.equal(timers.length,1);
    assert.equal(p.error.hidden,true);
    timers.shift()();
    await flush();
    assert.equal(p.video.plays,2);
    assert.equal(p.video.src,'/film-0.mp4');
    p.video.error = {code};
    p.video.emit('error');
    assert.equal(timers.length,0);
    assert.equal(p.error.hidden,false);
    assert.equal(p.video.poster,'/after.webp');
    assert.equal(p.feature['data-running'],false);
  }
});

test('a pending media retry stays stopped while offscreen or manually paused', async () => {
  for (const pause of [true,false]) {
    const p=page({scene:true});
    let retry;
    p.window.setTimeout = callback => { retry = callback; };
    p.visible(true,1);
    await flush();
    p.video.error = {code:2};
    p.video.emit('error');
    if (pause) p.button.emit('click');
    p.visible(false,0);
    retry();
    await flush();
    assert.equal(p.video.plays,1);
    p.visible(true,1);
    await flush();
    assert.equal(p.video.plays,pause ? 1 : 2);
  }
});

test('phone video stays inline and silent, with one-tap recovery when autoplay is blocked',async()=>{
  const p = page({mobile:true,reject:"once"});
  p.visible(true);
  assert.equal(p.video.src, '/phone.mp4');
  assert.equal(p.video.playsInline,true);
  assert.equal(p.video.defaultMuted && p.video.muted,true);
  await flush();
  assert.equal(p.button.hidden,false);
  assert.equal(p.video.src,undefined);
  p.button.emit('click');
  await flush();
  assert.equal(p.video.paused,false);
  assert.equal(p.label.textContent,'Pause animation');
  assert.equal(p.timers.size,0);
});

test('a hung mobile request reveals the finished sheet, and a cancelled timer cannot interrupt playback', async()=>{
  const p = page({scene:true,mobile:true,delayed:true});
  p.visible(true,1);
  const [late] = p.timers.values();
  p.visible(false,0);
  assert.equal(p.timers.size,0);
  p.visible(true,1);
  late();
  assert.equal(p.feature['data-running'],true);
  const [expire] = p.timers.values();
  expire();
  assert.equal(p.button.hidden,false);
  assert.equal(p.video.poster,'/after.webp');
  assert.equal(p.feature['data-complete'],true);
  p.finish();await flush();
  assert.equal(p.video.paused,true);
  p.button.emit('click');p.finish();await flush();
  assert.equal(p.video.paused,false);
});

test('rejected manual playback retains a usable direct link and poster', async()=>{
  const p=page({scene:true,mobile:true,reject:true,reduced:true});
  p.visible(true,1);
  assert.equal(p.video.src,undefined);
  assert.equal(p.button.hidden,false);
  p.button.emit('click');await flush();
  assert.equal(p.error.hidden,false);
  assert.equal(p.video.poster,'/after.webp');
  assert.equal(p.button.hidden,true);
});

test('a mobile media error switches to the original encode only once', async()=>{
  const p=page({scene:true,mobile:true});
  p.visible(true,1);await flush();
  assert.equal(p.video.src,'/phone.mp4');
  p.video.error={code:3}; p.video.emit('error');
  const [retry] = p.timers.values();
  retry();await flush();
  assert.equal(p.video.src,'/film-0.mp4');
  assert.equal(p.video.plays,2);
});

test('a landscape phone can start an animation taller than the viewport', async () => {
  const p = page({scene:true, mobile:true});
  p.visible(true, .4, {rootBounds:{height:360}, intersectionRect:{height:185}});
  assert.equal(p.video.src, undefined);
  p.visible(true, .5, {rootBounds:{height:360}, intersectionRect:{height:248}});
  await flush();
  assert.equal(p.video.src, '/phone.mp4');
  assert.equal(p.video.paused, false);
});

test('the optional play button is available without visibility observation', async () => {
  const p = page({scene:true, observe:false});
  assert.equal(p.video.poster, '/after.webp');
  assert.equal(p.button.hidden, false);
  p.button.emit('click');
  await flush();
  assert.equal(p.video.paused, false);
});
