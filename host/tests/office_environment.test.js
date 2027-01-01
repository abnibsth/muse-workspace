const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
function load(store = new Map()) {
  const source = fs.readFileSync(path.join(__dirname, '../../web/js/office-environment.js'), 'utf8');
  return vm.runInNewContext(`${source}\nOfficeEnvironment`, {localStorage: {getItem: k => store.get(k), setItem: (k,v) => store.set(k,v)}});
}
const local = (minute) => new Date(2027, 0, 1, 0, minute);
test('local phase boundaries, midnight and continuous optical values', () => {
  const env = load();
  for (const [minute,phase] of [[0,'Night'],[300,'Sunrise'],[420,'Morning'],[660,'Daylight'],[900,'Afternoon'],[1020,'Golden Hour'],[1110,'Evening'],[1320,'Night']]) {
    env.sync(local(minute-1));
    const before = env.frame(true);
    env.sync(local(minute));
    const after = env.frame(true);
    assert.equal(after.phase,phase);
    for (const key of ['sun','lamps','warmth','darkness']) assert.ok(Math.abs(after[key]-before[key]) < .03, key);
    assert.ok(after.sky.every((v,i) => Math.abs(v-before.sky[i]) < 5));
  }
});
test('wake and timezone jumps reread local wall time, UI theme independent', () => {
  const env = load();
  env.sync(local(120)); assert.equal(env.frame(true).darkness,1);
  env.sync(local(780)); assert.equal(env.frame(true).darkness,0);
  env.sync({getHours:()=>17,getMinutes:()=>30,getSeconds:()=>0,getTime:()=>0});
  assert.equal(env.frame(false).phase,'Golden Hour');
  assert.equal(env.frame(false).motion,false);
});
test('validated preferences persist and custom preview never alters OS time', () => {
  const store = new Map([['mw_office_autonomous','off']]);
  const env = load(store);
  assert.equal(env.prefs.audio,false); assert.equal(env.prefs.autonomous,false);
  env.set({custom:'06:00',time:'custom',weather:'storm',scale:1.4,volume:50,theme:'dark'});
  const next = load(store); next.sync(local(765));
  assert.equal(next.frame(true).phase,'Sunrise'); assert.equal(next.frame(true).weather,'storm');
  assert.equal(next.prefs.scale,1.4); assert.ok(next.prefs.volume<=1); assert.equal(next.prefs.theme,undefined);
  next.set({custom:'25:90',weather:'bogus'}); assert.equal(next.prefs.custom,'06:00');
  next.set({time:'auto',animation:false}); next.sync(local(765));
  assert.equal(next.frame(true).phase,'Daylight'); assert.equal(next.frame(true).motion,false);
});
