const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadOfficeV7Context(extraGlobals = {}) {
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
        if (url.includes('/Office-V7/tv/')) {
          this.complete = true;
          this.naturalWidth = 768;
          this.naturalHeight = 432;
        } else if (url.includes('/Office-V7/agents/')) {
          this.complete = true;
          this.naturalWidth = 768;
          this.naturalHeight = 3600;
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
    'web/Office-V7/player.js',
    'web/js/office-environment.js',
    'web/js/office-map.js',
    'web/js/office-sprites.js',
    'web/js/office-furniture.js',
    'web/js/office-behavior.js',
    'web/js/office-pet.js',
    'web/js/office-characters.js',
  ];
  for (const rel of scripts) {
    vm.runInContext(read(rel), ctx, { filename: rel });
  }
  return ctx;
}

test('V7 manifest, 16 agent PNG pages, 7 TV channel PNGs, and Rust asset registry are complete without preview files', () => {
  const manifest = JSON.parse(read('web/Office-V7/manifest.json'));
  const assetsRs = read('host/src/assets.rs');

  assert.equal(manifest.version, 7);
  assert.equal(manifest.columns, 8);
  assert.equal(manifest.framesPerPage, 200);
  assert.equal(Object.keys(manifest.files).length, 8);
  assert.equal(Object.keys(manifest.tv.files).length, 7);

  for (const pages of Object.values(manifest.files)) {
    assert.equal(pages.length, 2);
    for (const rel of pages) {
      assert.ok(fs.existsSync(path.join(ROOT, 'web/Office-V7', rel)), `missing ${rel}`);
      assert.ok(assetsRs.includes(`/Office-V7/${rel}`), `missing Rust route /Office-V7/${rel}`);
    }
  }
  for (const rel of Object.values(manifest.tv.files)) {
    assert.ok(fs.existsSync(path.join(ROOT, 'web/Office-V7', rel)), `missing ${rel}`);
    assert.ok(assetsRs.includes(`/Office-V7/${rel}`), `missing Rust route /Office-V7/${rel}`);
  }
  assert.ok(assetsRs.includes('Office-V7/player.js'));
  assert.ok(!assetsRs.includes('Office-V7/preview.html'));
  assert.ok(!assetsRs.includes('Office-V7/catalog.js'));
  assert.ok(!assetsRs.includes('Office-V7/lounge.png'));
});

test('Nara/Kiro regression: all 14 manifest seats have separate walkable approachPoint & hipAnchor and are A* reachable', () => {
  const ctx = loadOfficeV7Context();
  const OfficeMap = vm.runInContext('OfficeMap', ctx);
  const manifest = JSON.parse(read('web/Office-V7/manifest.json'));
  const map = OfficeMap.build();
  const spawn = OfficeMap.cellToWorld(41, 40, map.cell);

  for (const seat of manifest.seats) {
    const act = map.activities.find((a) => a.furnitureId === seat.name);
    assert.ok(act, `missing seat ${seat.name} in OfficeMap`);
    assert.equal(act.canSit, true, `${seat.name} must have canSit=true`);
    assert.equal(act.hipX, seat.hip[0], `${seat.name} hipX mismatch`);
    assert.equal(act.hipY, seat.hip[1], `${seat.name} hipY mismatch`);
    assert.equal(act.seatFacing, seat.facing, `${seat.name} facing mismatch`);
    assert.equal(act.floor, seat.floor, `${seat.name} floor mismatch`);
    assert.ok(
      Math.hypot(act.approachX - act.hipX, act.approachY - act.hipY) >= 12,
      `${seat.name} approachPoint must be separated from hipAnchor`,
    );
    const route = OfficeMap.findMultiFloorPath(
      map,
      spawn,
      { x: act.approachX, y: act.approachY },
      'floor-1',
      act.floorId,
      null,
      { x: act.approachCellX, y: act.approachCellY },
    );
    assert.ok(Array.isArray(route) && route.length > 0, `${seat.name} must be A* reachable from Floor 1`);
  }
});

test('TV bean bags use back-facing V7 sitBack -> watchTV/controller -> standBack and NEVER front-facing sprites', () => {
  const ctx = loadOfficeV7Context();
  const OfficeMap = vm.runInContext('OfficeMap', ctx);
  const Chars = vm.runInContext('OfficeCharacters', ctx);
  const Behavior = vm.runInContext('OfficeBehavior', ctx);
  const Sprites = vm.runInContext('OfficeSprites', ctx);
  const map = OfficeMap.build();

  const accounts = [
    { id: 'nara', alias: 'Nara', logged_in: true, character: { sprite_id: 'agent-05-nina' } },
    { id: 'kiro', alias: 'Kiro', logged_in: true, character: { sprite_id: 'agent-01-kai' } },
  ];
  Chars.sync(accounts, map, {}, {}, new Set(), new Set());

  const tvPurple = map.activities.find((a) => a.furnitureId === 'tvPurple');
  const tvGreen = map.activities.find((a) => a.furnitureId === 'tvGreen');
  assert.ok(tvPurple && tvGreen);

  // Atomic reservation: two agents competing for tvPurple
  assert.equal(Behavior.reserve('nara', tvPurple.id), true);
  assert.equal(Behavior.reserve('kiro', tvPurple.id), false);
  assert.equal(Behavior.reserve('kiro', tvGreen.id), true);

  // Place Nara right at tvPurple approach and walk 1 tick to trigger sitBack
  const nara = Chars.get('nara');
  nara.floorId = 'floor-2';
  nara.wx = tvPurple.approachX;
  nara.wy = tvPurple.approachY;
  nara.idlePlan = { kind: 'object', activityType: 'watch_tv', object: tvPurple, durationSec: 30, cooldownSec: 30 };
  nara.activityTimer = 30;
  nara.waypoints = [{ x: tvPurple.approachX, y: tvPurple.approachY, floorId: 'floor-2', onStairs: false }];
  nara.waypointIndex = 0;

  Chars.update(0.05, map, true, accounts, {}, {}, new Set(), new Set(), true);
  assert.equal(nara.seatPhase, 'ALIGN_DIRECTION');
  Chars.update(0.06, map, true, accounts, {}, {}, new Set(), new Set(), true);
  Chars.update(0.06, map, true, accounts, {}, {}, new Set(), new Set(), true);
  assert.equal(nara.animState, Chars.STATES.SITTING_DOWN);
  assert.equal(nara.v7Clip, 'sitBack');

  // Complete 750ms sitBack transition
  for (let i = 0; i < 16; i++) {
    Chars.update(0.06, map, true, accounts, {}, {}, new Set(), new Set(), true);
  }
  assert.equal(nara.animState, Chars.STATES.SEATED_IDLE);
  assert.equal(nara.wx, 1384);
  assert.equal(nara.wy, 289);
  assert.ok(['watchTV', 'recline'].includes(nara.v7Clip), `expected watchTV/recline, got ${nara.v7Clip}`);
  assert.equal(nara.v6Clip, null, 'must never use front-facing V6 on back-facing TV seat');

  const pose = Sprites.evaluateAnimation(nara, 0, true);
  assert.equal(pose.isV7, true);
  assert.equal(pose.isHipAnchored, true);

  // Work status arrives -> immediately cancels idle & transitions via standBack to exit point
  Chars.update(0.05, map, true, accounts, { nara: { working: true } }, {}, new Set(), new Set(), true);
  assert.equal(nara.animState, Chars.STATES.STANDING_UP);
  assert.equal(nara.v7Clip, 'standBack');
  for (let i = 0; i < 16; i++) {
    Chars.update(0.06, map, true, accounts, { nara: { working: true } }, {}, new Set(), new Set(), true);
  }
  assert.notEqual(nara.animState, Chars.STATES.SEATED_IDLE);
  assert.equal(Behavior.getOwner(tvPurple.id), null, 'seat reservation must be released when leaving for work');
});

test('Interactive Smart TV turns ON on first viewer, shares frame with second viewer, and turns OFF only when last viewer leaves', () => {
  const ctx = loadOfficeV7Context();
  const OfficeMap = vm.runInContext('OfficeMap', ctx);
  const Furniture = vm.runInContext('OfficeFurniture', ctx);
  const map = OfficeMap.build();
  const img = { naturalWidth: 1672, naturalHeight: 941 };
  const fakeCtx = {
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    fillRect() {}, drawImage() {},
    createRadialGradient() { return { addColorStop() {} }; },
  };
  const tvPurple = map.activities.find((a) => a.furnitureId === 'tvPurple');
  const tvGreen = map.activities.find((a) => a.furnitureId === 'tvGreen');
  const env = { prefs: { furniture: true, lighting: true }, motion: true, darkness: 0.9, minutes: 1320 };

  Furniture.tv.reset();
  // 1. Empty room -> TV OFF
  Furniture.draw(fakeCtx, map, [], new Set(), env, 1.0, img);
  assert.equal(Furniture.tv.getState().state, 'OFF');
  assert.equal(Furniture.tv.getState().channel, null);

  // 2. First viewer sits on tvPurple -> TV TURNING_ON -> WATCHING
  const v1 = { id: 'a1', animState: 'seated_idle', v7Clip: 'watchTV', seatTarget: tvPurple, idlePlan: { activityType: 'watch_tv', object: tvPurple } };
  Furniture.draw(fakeCtx, map, [v1], new Set(), env, 1.1, img);
  assert.equal(Furniture.tv.getState().state, 'TURNING_ON');
  assert.ok(Furniture.tv.WATCH_CHANNELS.includes(Furniture.tv.getState().channel));
  Furniture.draw(fakeCtx, map, [v1], new Set(), env, 1.35, img);
  Furniture.draw(fakeCtx, map, [v1], new Set(), env, 1.60, img);
  assert.equal(Furniture.tv.getState().state, 'WATCHING');
  assert.equal(Furniture.tv.getState().viewerCount, 1);

  // 3. Second viewer joins tvGreen playing console -> shared session switches to GAMING
  const v2 = { id: 'a2', animState: 'seated_idle', v7Clip: 'controller', seatTarget: tvGreen, idlePlan: { activityType: 'play_console', object: tvGreen } };
  Furniture.draw(fakeCtx, map, [v1, v2], new Set(), env, 1.75, img);
  assert.equal(Furniture.tv.getState().state, 'GAMING');
  assert.equal(Furniture.tv.getState().viewerCount, 2);
  assert.ok(Furniture.tv.GAME_CHANNELS.includes(Furniture.tv.getState().channel));

  // 4. First viewer leaves -> TV stays ON for second viewer
  Furniture.draw(fakeCtx, map, [v2], new Set(), env, 1.90, img);
  assert.equal(Furniture.tv.getState().state, 'GAMING');
  assert.equal(Furniture.tv.getState().viewerCount, 1);

  // 5. Last viewer leaves -> TURNING_OFF -> OFF
  Furniture.draw(fakeCtx, map, [], new Set(), env, 2.05, img);
  assert.equal(Furniture.tv.getState().state, 'TURNING_OFF');
  Furniture.draw(fakeCtx, map, [], new Set(), env, 2.25, img);
  Furniture.draw(fakeCtx, map, [], new Set(), env, 2.45, img);
  assert.equal(Furniture.tv.getState().state, 'OFF');
  assert.equal(Furniture.tv.getState().channel, null);
});

test('V7 lazy-loads only active agent 2-page atlases, prunes unused, and exports calibration JSON', () => {
  const ctx = loadOfficeV7Context();
  const Sprites = vm.runInContext('OfficeSprites', ctx);
  const OfficeMap = vm.runInContext('OfficeMap', ctx);

  Sprites.ensureV7Pages('agent-01-kai');
  Sprites.ensureV7Pages('agent-08-sami');
  assert.equal(Sprites.hasV7Pages('agent-01-kai'), true);
  assert.equal(Sprites.hasV7Pages('agent-08-sami'), true);
  Sprites.pruneV7Pages(['agent-01-kai']);
  assert.equal(Sprites.hasV7Pages('agent-01-kai'), true);
  assert.equal(Sprites.hasV7Pages('agent-08-sami'), false);

  const map = OfficeMap.build();
  const exported = OfficeMap.saveCalibration(map);
  assert.ok(exported.tvPurple && exported.tvGreen && exported.sofaA && exported.libraryA);
  assert.deepEqual(Array.from(exported.tvPurple.hip), [1384, 289]);
});
