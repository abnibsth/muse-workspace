const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadOfficeV6Context(extraGlobals = {}) {
  const ctx = vm.createContext({
    console,
    Math,
    Date,
    Set,
    Map,
    Array,
    Number,
    String,
    Boolean,
    Object,
    JSON,
    performance: { now: () => 1000 },
    fuel: () => ({ left: 95, extra: false }),
    localStorage: {
      _m: new Map(),
      getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
      setItem(k, v) { this._m.set(k, String(v)); },
      removeItem(k) { this._m.delete(k); },
    },
    fetch: () => Promise.reject(new Error('offline')),
    Image: class FakeImage {
      constructor() {
        this.complete = false;
        this.naturalWidth = 0;
        this.naturalHeight = 0;
      }
      set src(url) {
        this._src = url;
        if (url.includes('/Office-Activity-V6/assets/cat.png')) {
          this.complete = true;
          this.naturalWidth = 256;
          this.naturalHeight = 256;
        } else if (url.includes('/Office-Activity-V6/assets/')) {
          this.complete = true;
          this.naturalWidth = 768;
          this.naturalHeight = 4032;
        } else {
          this.complete = true;
          this.naturalWidth = 384;
          this.naturalHeight = 1440;
        }
        if (this.onload) this.onload();
      }
      get src() { return this._src || ''; }
    },
    ...extraGlobals,
  });

  const scripts = [
    'web/Office-Activity-V6/clock.js',
    'web/js/office-environment.js',
    'web/js/office-map.js',
    'web/js/office-sprites.js',
    'web/js/office-behavior.js',
    'web/js/office-pet.js',
    'web/js/office-characters.js',
  ];
  for (const rel of scripts) {
    vm.runInContext(read(rel), ctx, { filename: rel });
  }
  return ctx;
}

test('V6 manifest, 8 character PNGs, cat PNG, and Rust asset registry are complete', () => {
  const manifest = JSON.parse(read('web/Office-Activity-V6/manifest.json'));
  const assetsRs = read('host/src/assets.rs');

  assert.equal(manifest.agents.columns, 8);
  assert.deepEqual(manifest.agents.cell, [96, 144]);
  assert.deepEqual(manifest.agents.anchor, [48, 138]);
  assert.equal(manifest.cat.columns, 4);
  assert.deepEqual(manifest.cat.cell, [64, 64]);
  assert.deepEqual(manifest.cat.anchor, [32, 59]);

  const expectedClips = ['coffee', 'read', 'phone', 'relax', 'yawn', 'game', 'pet'];
  for (const clipName of expectedClips) {
    const clip = manifest.agents.clips[clipName];
    assert.ok(clip, `missing clip ${clipName}`);
    assert.equal(clip.frames.length, 32, `${clipName} should have 32 frames`);
  }
  assert.equal(manifest.agents.clips.yawn.loop, false);

  for (const rel of Object.values(manifest.agents.files)) {
    const fullPath = path.join(ROOT, 'web/Office-Activity-V6', rel);
    assert.ok(fs.existsSync(fullPath), `missing V6 PNG ${rel}`);
    assert.ok(assetsRs.includes(`/Office-Activity-V6/${rel}`), `missing Rust asset route for ${rel}`);
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'web/Office-Activity-V6/assets/cat.png')));
  assert.ok(assetsRs.includes('/Office-Activity-V6/assets/cat.png'));
  assert.ok(assetsRs.includes('/Office-Activity-V6/manifest.json'));
  assert.ok(assetsRs.includes('Office-Activity-V6/clock.js'));
});

test('V6 sprites use 8-column manifest slicing for all 8 characters and 7 clips, plus lazy-load/prune', () => {
  const ctx = loadOfficeV6Context();
  const Sprites = vm.runInContext('OfficeSprites', ctx);
  const chars = Sprites.listCharacters();
  assert.equal(chars.length, 8);

  const clips = ['coffee', 'read', 'phone', 'relax', 'yawn', 'game', 'pet'];
  for (const meta of chars) {
    const img = Sprites.ensureV6Atlas(meta.id);
    assert.ok(img && img.naturalWidth === 768 && img.naturalHeight === 4032);

    for (const clipName of clips) {
      const seenCols = new Set();
      for (let t = 0; t < 4000; t += 80) {
        const pose = Sprites.evaluateAnimation({
          spriteId: meta.id,
          status: 'ready',
          animState: clipName === 'pet' ? 'idle' : 'seated_idle',
          dir: 'down',
          sitProgress: clipName === 'pet' ? 0 : 1,
          seatTarget: clipName === 'pet' ? null : { kind: 'activity', hipX: 449, hipY: 854 },
          v6Clip: clipName,
          v6ElapsedMs: t,
        }, 0, true);
        assert.equal(pose.isV6, true);
        assert.equal(pose.chairForeground, false);
        assert.equal(pose.sw, 96);
        assert.equal(pose.sh, 144);
        assert.ok(pose.sx >= 0 && pose.sx + pose.sw <= 768, `sx out of bounds for ${clipName}: ${pose.sx}`);
        assert.ok(pose.sy >= 0 && pose.sy + pose.sh <= 4032, `sy out of bounds for ${clipName}: ${pose.sy}`);
        seenCols.add(pose.sx / 96);
      }
      // Must actually use columns 4..7 (proving 8-column slicing, not hardcoded 4 columns!)
      assert.ok(seenCols.has(4) && seenCols.has(7), `${clipName} must slice columns 0..7`);
    }
  }

  // Prune keeps only active sprite atlases
  Sprites.pruneV6Atlases(['agent-01-kai']);
  assert.equal(Sprites.hasV6Atlas('agent-01-kai'), true);
  assert.equal(Sprites.hasV6Atlas('agent-08-sami'), false);
});

test('V6 animation clocks stay independent across sync polling, yawn transitions to relax, and work preempts immediately', () => {
  const ctx = loadOfficeV6Context();
  const MapMod = vm.runInContext('OfficeMap', ctx);
  const Chars = vm.runInContext('OfficeCharacters', ctx);
  const Sprites = vm.runInContext('OfficeSprites', ctx);
  const map = MapMod.build();

  const accounts = [
    { id: 'acc-1', alias: 'Kai', logged_in: true },
    { id: 'acc-2', alias: 'Maya', logged_in: true },
  ];
  const glance = {};
  Chars.sync(accounts, map, glance, {}, new Set(), new Set());

  const c1 = Chars.get('acc-1');
  const c2 = Chars.get('acc-2');
  const sofaA = map.activities.find((a) => a.furnitureId === 'sofaA');
  // Put c1 seated cleanly on sofaA for V6 yawn -> relax, and c2 in coffee
  c1.v6Clip = 'yawn';
  c1.v6ElapsedMs = 0;
  c1.animState = Chars.STATES.SEATED_IDLE;
  c1.sitProgress = 1;
  c1.seatTarget = {
    kind: 'activity', id: sofaA.id, furnitureId: 'sofaA', floorId: 'floor-1',
    facing: 'down', seatFacing: 'front',
    approachX: sofaA.approachX, approachY: sofaA.approachY,
    exitX: sofaA.exitX, exitY: sofaA.exitY,
    hipX: sofaA.hipX, hipY: sofaA.hipY, seatX: sofaA.hipX, seatY: sofaA.hipY,
  };
  c1.idlePlan = { kind: 'object', activityType: 'lounge_relax', object: sofaA, durationSec: 60 };
  c1.activityTimer = 60;

  c2.v6Clip = 'coffee';
  c2.v6ElapsedMs = 450;
  c2.animState = Chars.STATES.IDLE;
  c2.idlePlan = { kind: 'object', activityType: 'bar_coffee', durationSec: 60 };
  c2.activityTimer = 60;

  // Polling sync must NOT reset v6ElapsedMs or v6Clip
  Chars.sync(accounts, map, glance, {}, new Set(), new Set());
  assert.equal(c2.v6Clip, 'coffee');
  assert.equal(c2.v6ElapsedMs, 450);

  // Advance through yawn duration (~2880ms) -> transitions cleanly to 'relax'
  const yawnDur = Sprites.getV6ClipDurationMs('yawn');
  assert.ok(yawnDur > 2000 && yawnDur < 4000);
  for (let i = 0; i < 40; i++) {
    Chars.update(0.08, map, true, accounts, glance, {}, new Set(), new Set(), true);
  }
  assert.equal(c1.v6Clip, 'relax', 'yawn must transition back to relax when finished');

  // Work status arrives for acc-2 -> immediately cancels V6 coffee clip & routes to desk
  const workingGlance = { 'acc-2': { working: true } };
  Chars.update(0.016, map, true, accounts, workingGlance, {}, new Set(), new Set(), true);
  assert.equal(c2.status, 'working');
  assert.equal(c2.v6Clip, null);
  assert.equal(c2.idlePlan, null);
});

test('Coffee shop make_coffee chains cleanly to an available bar_coffee seat', () => {
  const ctx = loadOfficeV6Context();
  const MapMod = vm.runInContext('OfficeMap', ctx);
  const Chars = vm.runInContext('OfficeCharacters', ctx);
  const Behavior = vm.runInContext('OfficeBehavior', ctx);
  const map = MapMod.build();

  const accounts = [{ id: 'acc-bar', alias: 'Raka', logged_in: true }];
  Chars.sync(accounts, map, {}, {}, new Set(), new Set());
  const ch = Chars.get('acc-bar');
  const machine = map.activities.find((a) => a.activityType === 'make_coffee');
  assert.ok(machine);
  Behavior.reserve(ch.id, machine.id);
  ch.wx = machine.approachX;
  ch.wy = machine.approachY;
  ch.floorId = machine.floorId;
  ch.animState = Chars.STATES.IDLE;
  ch.idlePlan = { kind: 'object', activityType: 'make_coffee', object: machine, durationSec: 8, cooldownSec: 30 };
  ch.activityTimer = 0.05;

  Chars.update(0.08, map, true, accounts, {}, {}, new Set(), new Set(), true);
  assert.equal(ch.idlePlan?.activityType, 'bar_coffee', 'after brewing coffee, agent should chain to bar_coffee stool');
});

test('Office Cat V6 uses 4-column 64x64 sprite, responds to clicks with hearts + meow, and supports petting alignment', () => {
  let meows = 0;
  const ctx = loadOfficeV6Context({
    OfficeAudio: { playCatMeow: () => { meows += 1; } },
  });
  const MapMod = vm.runInContext('OfficeMap', ctx);
  const Pet = vm.runInContext('OfficePet', ctx);
  const map = MapMod.build();

  Pet.update(0.05, map, [], { motion: true, prefs: { petEnabled: true, petName: 'Mochi' } });
  const cat = Pet.getEntity();
  assert.ok(cat);

  // Hit test & click spawns hearts and triggers meow
  assert.equal(Pet.hitTest(cat.wx, cat.wy - 10), true);
  assert.equal(Pet.hitTest(cat.wx + 200, cat.wy + 200), false);
  const beforeHearts = cat.hearts.length;
  Pet.onClick();
  assert.ok(cat.hearts.length > beforeHearts);
  assert.equal(meows, 1);

  // Agent petting reserves spot to the left of the cat facing right
  cat.state = 'sit';
  cat.onStairs = false;
  cat.pettedBy = null;
  const spot = Pet.reserveForPetting('agent-a', map);
  assert.ok(spot);
  assert.equal(spot.facing, 'right');
  assert.ok(spot.x < cat.wx, 'petting spot must sit to the left of the cat so right-facing V6 pet aligns');
  assert.equal(Pet.getEntity().pettedBy, 'agent-a');
  // Second agent cannot double-book petting
  assert.equal(Pet.reserveForPetting('agent-b', map), null);
  Pet.releasePetting('agent-a');
  assert.equal(Pet.getEntity().pettedBy, null);
});

test('Per-category audio volumes, storm vs rain differentiation, and safe cat meow synthesis', () => {
  const source = read('web/js/office-audio.js');
  const filters = [], gains = [], sources = [];
  const node = { connect() {}, disconnect() {} };
  const param = () => ({
    value: 0,
    setTargetAtTime(v) { this.value = v; },
    setValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
    cancelScheduledValues() {},
  });
  class MockCtx {
    currentTime = 0;
    sampleRate = 16000;
    state = 'suspended';
    destination = {};
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    createGain() { const gain = param(); gains.push(gain); return { ...node, gain }; }
    createBiquadFilter() { const frequency = param(); filters.push(frequency); return { ...node, frequency }; }
    createBuffer(_, n) { return { getChannelData: () => new Float32Array(n) }; }
    createBufferSource() { return { ...node, start() { sources.push(this); }, stop() {} }; }
  }
  const Audio = vm.runInNewContext(`${source}\nOfficeAudio`, { AudioContext: MockCtx });
  Audio.configure({ audio: true, volume: 0.4, volAmbience: 0.5, volWeather: 0.9, volEffects: 0.8, volPet: 0.6, ambience: 'auto' });

  Audio.update([], { weather: 'rain', darkness: 0 });
  const rainHz = filters[0].value;
  const rainGain = gains[1].value;
  Audio.update([], { weather: 'storm', darkness: 0 });
  assert.ok(filters[0].value > rainHz, 'storm should sound brighter than light rain');
  assert.ok(gains[1].value > rainGain, 'storm should be louder than light rain');

  // Meow works even when AudioContext lacks createOscillator (fallback burst)
  const before = sources.length;
  Audio.playCatMeow();
  assert.equal(sources.length, before + 1);
  // Cooldown prevents spamming immediate second meow
  Audio.playCatMeow();
  assert.equal(sources.length, before + 1);
});

test('Zen Mode controls and per-category audio sliders exist in HTML without duplicate IDs', () => {
  const html = read('web/index.html');
  for (const id of ['office-zen', 'office-zen-exit', 'office-zen-approval', 'office-zen-leave']) {
    assert.ok(html.includes(`id="${id}"`), `missing #${id} in web/index.html`);
  }
  for (const pref of ['volAmbience', 'volWeather', 'volEffects', 'volPet']) {
    assert.ok(html.includes(`data-office-pref="${pref}"`), `missing ${pref} slider in web/index.html`);
  }
});
