const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const web = path.join(__dirname, '../../web');
const read = file => fs.readFileSync(path.join(web, file), 'utf8');

test('embedded desktop and web bundle has all referenced modules, no duplicate IDs or syntax errors', () => {
  const assets = fs.readFileSync(path.join(__dirname, '../src/assets.rs'), 'utf8');
  const js = [...assets.matchAll(/include_str!\("\.\.\/\.\.\/web\/(js\/[^"\n]+)"\)/g)].map(m => read(m[1])).join('');
  new vm.Script(js);
  const html = read('index.html');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of [
    'office-canvas', 'office-follow', 'office-focus', 'office-clock', 'office-stat-approval-wrap',
    'office-command-bar', 'command-input', 'office-activity-panel', 'notif-btn', 'notif-popover',
  ]) assert.ok(ids.includes(id), `missing id ${id}`);
  for (const name of ['Environment', 'Lighting', 'Furniture', 'Audio', 'Controls', 'Pet']) {
    assert.ok(js.includes(`const Office${name} =`), `missing Office${name}`);
  }
  for (const globalName of ['AgentProfiles', 'AgentStatus', 'CommandBar', 'WorkspaceTasks']) {
    assert.ok(js.includes(`const ${globalName} =`), `missing ${globalName}`);
  }
});

test('one animation loop; resume resamples time and manual pan cancels follow without polling resets', async () => {
  const noop = () => {};
  const nodes = new Map(), events = {}, frames = new Map(), timers = new Map();
  let id = 0, pauses = 0, fitted = 0, following = null, synced = 0, renders = 0;
  const eventTarget = { addEventListener(key, fn) { events[key] = fn; } };
  const $ = name => {
    if (!nodes.has(name)) nodes.set(name, { ...eventTarget, replaceChildren: noop, classList:{ add:noop, remove:noop, toggle:noop }, setPointerCapture:noop });
    return nodes.get(name);
  };
  const document = { ...eventTarget, documentElement:{dataset:{}}, body:{dataset:{tab:'beranda',screen:'siap'}}, visibilityState:'visible' };
  const renderer = { resize:noop, render(){ renders++; }, getZoom:()=>1, getFitZoom:()=>1, fitCamera(){ fitted++; },
    following:()=>following, follow(value){ following=value; }, panBy:noop };
  const scope = {
    window:eventTarget, document, $, performance, localStorage:{ getItem:noop }, state:{ accounts:[] },
    icon:noop, busy:new Set(), waitingLogin:new Set(), glance:{}, unreadAccounts:{},
    OfficeAudio:{suspend(){ pauses++; },configure:noop}, OfficeControls:{init:noop,refresh:noop},
    OfficeEnvironment:{prefs:{quality:'balanced',autonomous:true},subscribe:noop,sync(){ synced++; }},
    OfficeCharacters:{sync:noop, list:()=>[],update:noop}, OfficeMap:{build:()=>({})},
    OfficeSprites:{initAssets:noop,onAssetLoad:noop}, OfficeRenderer:{create:()=>renderer},
    requestAnimationFrame(fn){ frames.set(++id,fn);return id; }, cancelAnimationFrame:key=>frames.delete(key),
    setTimeout(fn){ timers.set(++id,fn);return id; },clearTimeout:key=>timers.delete(key),
  };
  const controller = vm.runInNewContext(read('js/office.js')+'\nVirtualOffice',scope);
  controller.init(); controller.init(); controller.syncData();
  assert.equal(frames.size,1); assert.equal(timers.size,1); assert.equal(fitted,1);
  following = 'demo';
  events.pointerdown({button:0,clientX:1,clientY:0}); events.pointermove({clientX:16,clientY:4});
  assert.equal(following,null);
  document.hidden=true; document.visibilityState='hidden'; events.visibilitychange();
  assert.equal(frames.size,0); assert.equal(timers.size,0); assert.ok(pauses);
  document.hidden=false; document.visibilityState='visible'; events.resume(); events.focus();
  assert.equal(frames.size,1); assert.equal(timers.size,1); assert.ok(synced>=3);
  document.documentElement.dataset.motion='off'; controller.onPrefsChange();
  assert.equal(frames.size,0); assert.ok(renders>0);
  assert.equal(fitted,1);
  renderer.hitTestApproval = () => null;
  renderer.hitTest = () => ({id:'demo'});
  scope.OfficeCharacters.get = () => null;
  events.pointerup({});
  for (const timeStamp of [100, 320]) {
    const e = {button:0, clientX:50, clientY:100, timeStamp};
    events.pointerdown(e); events.pointerup(e);
  }
  assert.equal(following,'demo');
  following = null;
  events.click({detail:2,clientX:50,clientY:100});
  assert.equal(following,'demo');
  const stage = $('office-stage');
  let expanded = false;
  stage.showPopover = () => { expanded=true; };
  stage.hidePopover = () => { expanded=false; };
  stage.removeAttribute = noop;
  await $('office-fullscreen').onclick();
  assert.ok(expanded);
  await $('office-fullscreen').onclick();
  assert.ok(!expanded);
});
