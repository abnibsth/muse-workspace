const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../../web/js/office-renderer.js'), 'utf8');

function scene() {
  const map = { cell: 32, pixelW: 1600, pixelH: 1000, desks: [] };
  const ch = { id: 'a', alias: 'Avery', wx: 800, wy: 600, spawnAlpha: 1, particles: [] };
  const env = { prefs: { scale: 1.3 }, darkness: 0 };
  const calls = [];
  const filters = [];
  const ctx = new Proxy({
    filter: 'none',
    save() { filters.push(this.filter); },
    restore() { this.filter = filters.pop(); },
    drawImage(...args) { calls.push(['drawImage', ...args]); calls.push(['filter', this.filter]); },
    measureText: text => ({ width: text.length * 7 }),
  }, {
    get: (obj, key) => obj[key] ?? ((...args) => calls.push([key, ...args])),
  });
  const renderer = vm.runInNewContext(`${source}\nOfficeRenderer`, {
    window: { devicePixelRatio: 2 }, document: { documentElement: { style: { colorScheme: 'light' } } },
    OfficeEnvironment: { frame: motion => ({ ...env, motion }) },
    OfficeLighting: { draw: (...args) => { calls.push(['lighting', ...args]); return 'lit'; } },
    OfficeFurniture: { draw: (...args) => calls.push(['furniture', ...args]) },
    OfficeCharacters: { activeDeskSet: () => new Set() },
    OfficeSprites: {
      getMapImage: () => 'map', getOrigin: () => [0.5, 138 / 144],
      getFrameSpec: () => ({ frameWidth: 96, frameHeight: 144 }),
      evaluateAnimation: () => ({ image: 'actor', sx: 0, sy: 0, sw: 96, sh: 144 }),
    },
  }).create({ getContext: () => ctx, getBoundingClientRect: () => ({ left: 5, top: 10, width: 800, height: 500 }) });
  function render(opts = {}, people = [ch]) {
    calls.length = 0;
    renderer.render(map, people, { motionEnabled: false, ...opts });
    return calls.find(([what]) => what === 'translate').slice(1);
  }
  render();
  return { renderer, ch, map, env, calls, render };
}

test('follow eases across floors, honors reduced motion and stops on request', () => {
  const { renderer, ch, render } = scene();
  assert.equal(renderer.following(), null);
  const start = renderer.getZoom();
  renderer.follow(ch.id);
  render({ motionEnabled: true });
  assert.ok(renderer.getZoom() > start);
  const first = renderer.getZoom();
  const [, lower] = render();
  assert.ok(renderer.getZoom() > first);
  Object.assign(ch, { floorId: 'floor-2', wy: 320 });
  const [, moving] = render({ motionEnabled: true });
  const [, upper] = render();
  assert.ok(lower < moving && moving < upper);
  assert.equal(renderer.following(), ch.id);
  renderer.follow(null);
  ch.wy = 800;
  assert.equal(render()[1], upper);
  assert.equal(renderer.following(), null);
});

test('focus is one shot and fit restores overview', () => {
  const { renderer, ch, map, render } = scene();
  renderer.focus(ch.id);
  const position = render();
  assert.ok(renderer.getZoom() > renderer.getFitZoom());
  ch.wx += 200;
  assert.deepEqual(render(), position);
  assert.equal(renderer.following(), null);
  renderer.fitCamera(map);
  assert.equal(renderer.getZoom(), renderer.getFitZoom());
});

test('scale keeps feet pinned and hitboxes aligned; names and shadows toggle separately', () => {
  const { renderer, ch, map, env, calls, render } = scene();
  renderer.setZoom(1, map);
  env.prefs.names = false;
  env.prefs.shadows = false;
  for (const scale of [0.7, 1.8]) {
    env.prefs.scale = scale;
    const [x, y] = render();
    const top = calls.filter(([key]) => key === 'translate')[1][2];
    const height = calls.find(([key, img]) => key === 'drawImage' && img === 'actor').at(-1);
    assert.equal(height, Math.round(144 * 0.36 * scale));
    assert.ok(Math.abs(top + height * 138 / 144 - ch.wy) <= 0.5);
    assert.equal(renderer.hitTest(x + ch.wx + 5, y + ch.wy - 65 + 10, [ch], map), scale > 1 ? ch : null);
    assert.ok(!calls.some(([key]) => key === 'ellipse' || key === 'fillText'));
  }
  ch.status = 'approval';
  render({ selectedId: ch.id });
  assert.ok(renderer.getApprovalAnchor(ch.id));
  assert.ok(calls.some(([key]) => key === 'ellipse'));
});

test('decluttering gives selection priority and hit-tests the full visible nameplate', () => {
  const { renderer, ch, map, calls, render } = scene();
  const other = { ...ch, id: 'b', alias: 'Beverly Longname' };
  render({ selectedId: other.id }, [ch, other]);
  const labels = calls.filter(([key]) => key === 'fillText');
  assert.deepEqual(labels.map(call => call[1]), [other.alias]);
  const [, , x, y] = labels[0];
  assert.equal(renderer.hitTest(x + 100 + 5, y + 10, [ch, other], map), other);
});

test('lighting and furniture precede actors; rail occlusion uses the lit map', () => {
  const { ch, map, calls, render } = scene();
  ch.onStairs = true;
  map.stairs = { foregroundLayers: [{ id: 'rail', sortY: 900, x: 1, y: 1, w: 8, h: 8 }] };
  render();
  assert.deepEqual(calls.filter(([key]) => ['lighting', 'furniture', 'drawImage'].includes(key))
    .map(([key, img]) => key === 'drawImage' ? img : key), ['lighting', 'furniture', 'actor', 'lit']);
});

test('night tint stays on the actor and respects the lighting setting', () => {
  const { ch, map, env, calls, render } = scene();
  ch.onStairs = true;
  map.stairs = { foregroundLayers: [{ id: 'rail', sortY: 900, x: 1, y: 1, w: 8, h: 8 }] };
  env.darkness = 1;
  render();
  const filters = () => calls.filter(([key]) => key === 'filter').map(call => call[1]);
  assert.match(filters()[0], /brightness\(0\./);
  assert.equal(filters()[1], 'none');
  env.prefs.lighting = false;
  render();
  assert.deepEqual(filters(), ['none', 'none']);
});

test('follow keeps manual zoom and releases a removed character', () => {
  const { renderer, ch, map, render } = scene();
  renderer.follow(ch.id);
  render();
  renderer.setZoom(1.7, map);
  render();
  assert.equal(renderer.getZoom(), 1.7);
  render({}, []);
  assert.equal(renderer.following(), null);
});
