const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadV71Context(opts = {}) {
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
        if (opts.failV7 && url.includes('/Office-V7/agents/')) {
          this.complete = true;
          this.naturalWidth = 0;
          this.naturalHeight = 0;
          if (this.onerror) this.onerror();
          return;
        }
        this.complete = true;
        if (url.includes('/Office-V7/agents/')) {
          this.naturalWidth = this.width = 768;
          this.naturalHeight = this.height = 3600;
        } else if (url.includes('/Office-Activity-V6/assets/')) {
          this.naturalWidth = this.width = 768;
          this.naturalHeight = this.height = 4032;
        } else {
          this.naturalWidth = this.width = 384;
          this.naturalHeight = this.height = 1440;
        }
        if (this.onload) this.onload();
      }
      get src() { return this._src || ''; }
    },
  });

  const scripts = [
    'web/Office-Activity-V6/clock.js',
    'web/Office-V7/player.js',
    'web/js/office-environment.js',
    'web/js/office-sprites.js',
    'web/js/office-recreation.js',
    'web/js/office-map.js',
    'web/js/office-behavior.js',
    'web/js/office-pet.js',
    'web/js/office-characters.js',
  ];
  for (const rel of scripts) {
    vm.runInContext(read(rel), ctx, { filename: rel });
  }
  return ctx;
}

test('V7.1 OfficeRecreation parity: footprints block display shelf on Floor 1 only, never Floor 2, and validate arcade approach', () => {
  const ctx = loadV71Context();
  const Rec = vm.runInContext('OfficeRecreation', ctx);
  assert.equal(Rec.blocked(1, 1333, 818), true, 'display shelf must be blocked on Floor 1');
  assert.equal(Rec.blocked(2, 1333, 818), false, 'Floor 2 must never be blocked by Floor 1 footprints');
  assert.equal(Rec.safeSegment(1, [1320, 780], [1320, 830]), false, 'crossing display shelf must be rejected');
  assert.ok(Rec.approach(4), 'default r=4 arcade approach must succeed');
  assert.equal(Rec.approach(6), null, 'r=6 must reject narrow arcade lane');
  assert.equal(Rec.approach(4, () => true), null, 'other() collision callback must reject approach');
  assert.ok(Rec.exitPath(4), 'reverse exit path must succeed');
});

test('V7.1 Floor 1 navigation: zero spawn/wander/rest spots inside footprints and every activity avoids display shelf', () => {
  const ctx = loadV71Context();
  const Rec = vm.runInContext('OfficeRecreation', ctx);
  const OfficeMap = vm.runInContext('OfficeMap', ctx);
  const map = OfficeMap.build();

  for (const spot of [...map.spawnSpots, ...map.restSpots, ...map.wanderSpots]) {
    if (spot.floorId !== 'floor-1') continue;
    const w = OfficeMap.cellToWorld(spot.x, spot.y, map.cell);
    assert.equal(Rec.blocked(1, w.x, w.y, 4), false, `spot (${spot.x},${spot.y}) world [${w.x},${w.y}] fell inside footprint!`);
  }

  const start = OfficeMap.cellToWorld(41, 40, map.cell);
  for (const act of map.activities) {
    const path = OfficeMap.findMultiFloorPath(
      map,
      start,
      { x: act.approachX, y: act.approachY },
      'floor-1',
      act.floorId,
      null,
      { x: act.approachCellX, y: act.approachCellY },
    );
    assert.ok(Array.isArray(path) && path.length > 0, `activity ${act.id} must have a valid safe path`);
    if (act.floorId === 'floor-1') {
      let prev = [start.x, start.y];
      for (const wp of path) {
        assert.equal(Rec.safeSegment(1, prev, [wp.x, wp.y], 4), true, `segment to ${act.id} crossed Floor 1 footprint!`);
        prev = [wp.x, wp.y];
      }
    }
  }
});

test('V7.1 Arcade regression: Kiro stands facing UP at [1527,835] using V7 arcade (never V6 seated game), single owner, reverse exit on work', () => {
  const ctx = loadV71Context();
  const OfficeMap = vm.runInContext('OfficeMap', ctx);
  const Chars = vm.runInContext('OfficeCharacters', ctx);
  const Sprites = vm.runInContext('OfficeSprites', ctx);
  const Behavior = vm.runInContext('OfficeBehavior', ctx);
  const Rec = vm.runInContext('OfficeRecreation', ctx);
  const map = OfficeMap.build();

  const accounts = [
    { id: 'kiro', alias: 'Kiro', logged_in: true, character: { sprite_id: 'agent-01-kai' } },
    { id: 'nara', alias: 'Nara', logged_in: true, character: { sprite_id: 'agent-05-nina' } },
  ];
  Chars.sync(accounts, map, {}, {}, new Set(), new Set());

  const kiro = Chars.get('kiro');
  const arcadeAct = map.activities.find((a) => a.id === 'arcade_cabinet');
  assert.equal(arcadeAct.canSit, false, 'arcade machine must NEVER be a seat');
  assert.equal(Behavior.reserve('kiro', arcadeAct.id), true);
  assert.equal(Behavior.reserve('nara', arcadeAct.id), false, 'two agents cannot share one arcade cabinet');

  // Arrive at exact arcade feet [1527, 835]
  kiro.floorId = 'floor-1';
  kiro.wx = Rec.arcade.feet[0];
  kiro.wy = Rec.arcade.feet[1];
  kiro.dir = 'up';
  kiro.animState = Chars.STATES.IDLE;
  kiro.idlePlan = { kind: 'object', activityType: 'play_arcade', object: arcadeAct, durationSec: 30 };
  kiro.activityTimer = 30;
  kiro.v7Clip = 'arcade';
  kiro.v6Clip = 'game'; // Even if stale V6 clip were present, V7 arcade must win & V6 seated must never render!

  const pose = Sprites.evaluateAnimation(kiro, 0, true);
  assert.equal(pose.isV7, true);
  assert.equal(pose.v7Clip, 'arcade');
  assert.equal(pose.isHipAnchored, false, 'arcade uses foot anchor [48,138], not hip anchor');
  assert.equal(pose.v7Scale, 0.51);
  assert.ok(pose.frame >= 224 && pose.frame < 256, `arcade frame ${pose.frame} must be in 224..255`);

  // Work arrives -> Kiro leaves arcade via reverse exit path toward entry [1606,824] before desk path
  Chars.update(0.05, map, true, accounts, { kiro: { working: true } }, {}, new Set(), new Set(), true);
  assert.equal(kiro.status, 'working');
  assert.equal(kiro.v7Clip, null);
  assert.equal(kiro.animState, Chars.STATES.WALK);
  assert.equal(kiro.waypoints[0].x, 1545, 'must exit arcade via reverse lane first, never walk through bean bags');
});

test('V7.1 Arcade asset failure never falls back to sitting on the floor (V4 idle_up standing only)', () => {
  const ctx = loadV71Context({ failV7: true });
  const OfficeMap = vm.runInContext('OfficeMap', ctx);
  const Chars = vm.runInContext('OfficeCharacters', ctx);
  const Sprites = vm.runInContext('OfficeSprites', ctx);
  const map = OfficeMap.build();

  const accounts = [{ id: 'kiro', alias: 'Kiro', logged_in: true, character: { sprite_id: 'agent-01-kai' } }];
  Chars.sync(accounts, map, {}, {}, new Set(), new Set());
  const kiro = Chars.get('kiro');
  kiro.wx = 1527;
  kiro.wy = 835;
  kiro.animState = Chars.STATES.IDLE;
  kiro.v7Clip = 'arcade';
  kiro.v6Clip = 'game';

  const pose = Sprites.evaluateAnimation(kiro, 0, true);
  assert.equal(Boolean(pose.isV6), false, 'failed V7 arcade must NEVER fall back to V6 seated game');
  assert.equal(pose.seated, false);
  assert.equal(pose.dir, 'up');
});

test('V7.1 Stuck-on-reload recovery moves Nara out of display shelf onto safe Floor 1 floor', () => {
  const ctx = loadV71Context();
  const OfficeMap = vm.runInContext('OfficeMap', ctx);
  const Chars = vm.runInContext('OfficeCharacters', ctx);
  const Rec = vm.runInContext('OfficeRecreation', ctx);
  const map = OfficeMap.build();

  const accounts = [{ id: 'nara', alias: 'Nara', logged_in: true, character: { sprite_id: 'agent-05-nina' } }];
  Chars.sync(accounts, map, {}, {}, new Set(), new Set());
  const nara = Chars.get('nara');
  // Simulate stale reload position inside the display shelf [1254..1414, 797..821]
  nara.floorId = 'floor-1';
  nara.wx = 1333;
  nara.wy = 818;
  nara.sitProgress = 0;
  nara.seatTarget = null;
  assert.equal(Rec.blocked(1, nara.wx, nara.wy, 4), true);

  Chars.update(0.05, map, true, accounts, {}, {}, new Set(), new Set(), true);
  assert.equal(Rec.blocked(1, nara.wx, nara.wy, 4), false, 'Nara must be recovered out of display shelf');
  assert.equal(nara.floorId, 'floor-1', 'recovery must stay on the same floor');
});
