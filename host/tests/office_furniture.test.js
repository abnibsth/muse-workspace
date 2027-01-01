const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = ['office-map', 'office-furniture']
  .map(name => readFileSync(join(__dirname, '../../web/js', `${name}.js`), 'utf8')).join('\n');
const { map, draw } = vm.runInNewContext(`${source}\n;({map: OfficeMap.build(), draw: OfficeFurniture.draw})`);
const image = { naturalWidth: 1672, naturalHeight: 941 };

function render({ prefs = {}, motion = true, clock = 2, agents = [], active = [], img = image, darkness = 1 } = {}) {
  const marks = [], lights = [];
  let depth = 0;
  const ctx = {
    save() { depth++; }, restore() { depth--; },
    fillRect(x, y, w, h) {
      assert.ok([x, y, w, h].every(Number.isFinite));
      marks.push([x, y, w, h, this.fillStyle.stops ?? this.fillStyle, this.globalAlpha]);
    },
    createRadialGradient(x, y, r, cx, cy, radius) {
      const light = { x, y, radius, stops: [] };
      lights.push(light);
      return { stops: light.stops, addColorStop(i, color) { light.stops.push([i, color]); } };
    },
  };
  draw(ctx, map, agents, new Set(active), { prefs, motion, darkness }, clock, img);
  assert.equal(depth, 0);
  return { marks, lights };
}

function activity(activityType, animState = 'idle') {
  const object = map.activities.find(a => a.activityType === activityType);
  assert.ok(object);
  return { animState, idlePlan: { object, activityType, durationSec: 10 }, activityTimer: 5 };
}

test('furniture respects the switch, missing images and portrait fallback', () => {
  for (const opts of [{ prefs: { furniture: false } }, { img: null }, { img: { naturalWidth: 941, naturalHeight: 1672 } }]) {
    assert.deepEqual(render(opts), { marks: [], lights: [] });
  }
});

test('all eleven active monitors emit local light; empty desks dim without halos', () => {
  const idle = render();
  const busy = render({ active: map.desks.map(d => d.index) });
  for (const desk of map.desks) {
    const near = ({ x, y }) => Math.abs(x - desk.chairX) < 12 && Math.abs(y - desk.backY + 28) < 12;
    assert.ok(!idle.lights.some(near));
    assert.ok(busy.lights.some(near));
    assert.ok(idle.marks.some(([x, y, w, h]) => w >= 30 && h >= 15 && near({ x: x + w / 2, y: y + h / 2 })));
  }
});

test('reduced motion freezes all decoration; normal frames evolve', () => {
  const agents = [activity('make_coffee'), activity('play_arcade'), activity('play_console', 'seated_idle')];
  const settings = { agents, active: [1], motion: false };
  assert.deepEqual(render(settings), render({ ...settings, clock: 22 }));
  assert.notDeepEqual(render().marks, render({ clock: 3 }).marks);
});

test('reserved activities affect their own appliances only after arrival', () => {
  const idle = render();
  for (const [type, x1, x2, y1, y2] of [['make_coffee', 120, 310, 525, 605], ['play_arcade', 1500, 1560, 735, 795], ['play_console', 1388, 1518, 135, 192]]) {
    const area = ({ marks }) => marks.filter(([x, y]) => x >= x1 && x <= x2 && y >= y1 && y <= y2);
    assert.deepEqual(area(render({ agents: [activity(type, 'walk')] })), area(idle));
    assert.notDeepEqual(area(render({ agents: [activity(type, type === 'play_console' ? 'seated_idle' : 'idle')] })), area(idle));
  }
});

test('coffee transitions from warm-up to extraction to a filled cup', () => {
  const ch = activity('make_coffee');
  function machine(secondsLeft) {
    ch.activityTimer = secondsLeft;
    return render({ agents: [ch] }).marks.filter(([x, y]) => x >= 130 && x < 180 && y >= 582 && y < 595);
  }
  const before = machine(10), during = machine(5), after = machine(1);
  assert.equal(during.length, before.length + 1);
  assert.equal(after.length, before.length);
  assert.notDeepEqual(before, after);
});

test('plant details move without lighting and low quality reduces drawing work', () => {
  const foliage = ({ marks }) => marks.filter(([x, y]) => x > 600 && x < 1060 && y < 160);
  const prefs = { lighting: false };
  const day = render({ prefs, active: [0] });
  assert.equal(day.lights.length, 0);
  assert.notDeepEqual(foliage(day), foliage(render({ prefs, clock: 4 })));
  assert.ok(foliage(render({ prefs: { ...prefs, quality: 'low' } })).length < foliage(day).length);
});
