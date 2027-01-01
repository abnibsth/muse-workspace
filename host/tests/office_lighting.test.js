const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const source = readFileSync(join(__dirname, '../../web/js/office-lighting.js'), 'utf8');
const map = { pixelW: 1672, pixelH: 941 };
const image = { naturalWidth: 1672, naturalHeight: 941 };
const day = { prefs: {}, motion: true, sun: 1, lamps: 0, darkness: 0, warmth: 0,
  minutes: 720, phase: 'daylight', weather: 'clear', sky: [125, 208, 255] };

function setup(pixels) {
  const globals = {};
  const lighting = vm.runInNewContext(`${source}\nOfficeLighting`, globals);
  if (pixels) globals.Path2D = class {
    rows = [];
    rect(...bounds) { this.rows.push(bounds); }
  };
  const calls = [];
  const context = () => {
    const ctx = pixels ? { getImageData: () => ({ data: pixels }) } : {};
    for (const method of ['drawImage','save','restore','beginPath','moveTo','lineTo','fill','rect',
      'clip','fillRect','translate','scale','createRadialGradient','createLinearGradient']) {
      ctx[method] = (...args) => {
        calls.push([method, ...args]);
        if (method.includes('Gradient')) return { addColorStop() {} };
      };
    }
    return ctx;
  };
  return { lighting, calls, ctx: context(), enableCanvas() {
    globals.document = { createElement: () => ({ getContext: context }) };
  } };
}

test('loads without a DOM and draws the original in isolated contexts and on fallback maps', () => {
  const { lighting, ctx, calls, enableCanvas } = setup();
  assert.equal(lighting.draw(ctx, image, map, day, 0), image);
  enableCanvas();
  const portrait = { naturalWidth: 900, naturalHeight: 1600 };
  assert.equal(lighting.draw(ctx, portrait, map, day, 0), portrait);
  assert.deepEqual(calls, [image, portrait].map(img => ['drawImage', img, 0, 0, 1672, 941]));
});

test('glass covers both floors and greenhouse but excludes mullions, stairs and lounge TV', () => {
  const { windows } = setup().lighting;
  const glass = (x, y) => windows.some(p => x >= p.x && x < p.x+p.w && y >= p.y && y < p.y+p.h);
  for (const point of [[81,20],[835,109],[1510,50],[440,510],[1060,496]]) assert.ok(glass(...point));
  for (const point of [[121,20],[835,485],[1420,160],[380,500],[1050,55]]) assert.ok(!glass(...point));
});

test('static lighting reuses foreground source across clock ticks; new light and image invalidate', () => {
  const { lighting, ctx, calls, enableCanvas } = setup();
  enableCanvas();
  const first = lighting.draw(ctx, image, map, day, 1);
  assert.notEqual(first, image);
  assert.ok(calls.some(c => c[0] === 'drawImage' && c[1] === image && c.length === 10));
  calls.length = 0;
  assert.equal(lighting.draw(ctx, image, map, day, 2), first);
  assert.equal(calls.filter(c => c[0] === 'drawImage' && c[1] === image).length, 0);
  const night = { ...day, darkness: 1, lamps: 1, sun: 0, phase: 'night' };
  lighting.draw(ctx, image, map, night, 3);
  assert.ok(calls.some(c => c[0] === 'createRadialGradient'));
  const next = { ...image };
  lighting.draw(ctx, next, map, night, 4);
  assert.ok(calls.some(c => c[1] === next));
});

test('rain moves only inside clipped panes, respects still mode and window preference', () => {
  const { lighting, ctx, calls, enableCanvas } = setup();
  enableCanvas();
  const frame = (motion, clock, windows = true) => {
    calls.length = 0;
    lighting.draw(ctx, image, map, { ...day, weather: 'rain', motion, prefs: { windows } }, clock);
    return calls.slice();
  };
  frame(true, 0);
  const a = frame(true, 1);
  assert.ok(a.findIndex(c => c[0] === 'clip') > 0);
  assert.ok(a.findIndex(c => c[0] === 'fillRect') > a.findIndex(c => c[0] === 'clip'));
  assert.notDeepEqual(a, frame(true, 2));
  frame(false, 3);
  assert.deepEqual(frame(false, 4), frame(false, 5));
  frame(true, 6, false);
  assert.equal(frame(true, 7, false).length, 1);
});

test('source-derived glass mask excludes foreground foliage and is reused for weather', () => {
  const data = new Uint8ClampedArray(1672*941*4);
  data.set([150,250,250,255, 90,156,40,255, 128,239,175,255], 4*(20*1672+80));
  const { lighting, ctx, calls, enableCanvas } = setup(data);
  enableCanvas();
  lighting.draw(ctx, image, map, day, 1);
  const masks = calls.filter(c => c[0] === 'clip').map(c => c[1]);
  assert.equal(masks.length, 2);
  assert.equal(masks[0], masks[1]);
  assert.deepEqual(masks[0].rows, [[80,20,1,1],[82,20,1,1]]);
});

test('warm pools stay still; shadow and lighting preferences are independent', () => {
  const { lighting, ctx, calls, enableCanvas } = setup();
  enableCanvas();
  const frame = (lightingOn, shadows, clock) => {
    calls.length = 0;
    lighting.draw(ctx, image, map, { ...day, sun: 0, darkness: 1, lamps: 1,
      prefs: { windows: false, lighting: lightingOn, shadows } }, clock);
    return calls.filter(c => c[0] === 'translate').map(c => c.slice(1).join(','));
  };
  const pools = frame(true,false,0);
  assert.ok(pools.includes('604,832'));
  assert.ok(pools.includes('481,850'));
  assert.deepEqual(frame(true,false,10), []);
  const shade = frame(false,true,20);
  assert.ok(shade.includes('423,636'));
  assert.ok(!shade.includes('604,832'));
  assert.deepEqual(frame(false,false,30), []);
  assert.equal(calls[0][1], image);
});
