const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = ['office-map', 'office-sprites', 'office-behavior', 'office-characters', 'office-renderer']
  .map(name => readFileSync(join(__dirname, '../../web/js', `${name}.js`), 'utf8')).join('\n');
const v4Manifest = JSON.parse(
  readFileSync(join(__dirname, '../../web/Office-Casual-Animation-V4/manifest.json'), 'utf8')
);

class TestImage {
  complete = true;
  naturalWidth = 384;
  naturalHeight = 576;
  set src(url) { this.url = url; queueMicrotask(() => this.onload && this.onload()); }
}

function createEnv(accounts, glance = {}) {
  const ctx = vm.runInNewContext(
    `${source}\n;({ OfficeMap, OfficeSprites, OfficeBehavior, OfficeCharacters, OfficeRenderer })`,
    {
      performance,
      fuel: () => null,
      window: { devicePixelRatio: 1 },
      document: { documentElement: { style: { colorScheme: 'light' } } },
      Image: TestImage,
    },
  );
  ctx.OfficeSprites.setManifest(v4Manifest);
  const map = ctx.OfficeMap.build();
  const args = [glance, {}, new Set(), new Set()];
  ctx.OfficeCharacters.sync(accounts, map, ...args);
  return {
    ...ctx,
    map,
    accounts,
    glance,
    args,
    tick: (dt = 1 / 60, autonomous = true, motion = true) =>
      ctx.OfficeCharacters.update(dt, map, motion, accounts, ...args, autonomous),
  };
}

test('all autonomous activity types across Floor 1 and Floor 2 are reachable via multi-floor A* without walking through furniture', () => {
  const env = createEnv([{ id: 'a1', alias: 'Alpha', logged_in: true }]);
  const start = env.map.spawnSpots[0];
  const startWorld = env.OfficeMap.cellToWorld(start.x, start.y, env.map.cell);
  const types = new Set();
  const floors = new Set();

  for (const act of env.map.activities) {
    types.add(act.activityType);
    floors.add(act.floorId);
    assert.equal(env.OfficeMap.isWalkable(env.map, act.approachCellX, act.approachCellY), true, `approach walkable: ${act.id}`);
    const path = env.OfficeMap.findMultiFloorPath(
      env.map,
      startWorld,
      { x: act.approachX, y: act.approachY },
      'floor-1',
      act.floorId,
      null,
      { x: act.approachCellX, y: act.approachCellY },
    );
    assert.ok(path && path.length > 0, `reachable via multi-floor path: ${act.id}`);
    const end = path[path.length - 1];
    assert.equal(Math.round(end.x), Math.round(act.approachX), `reachable X: ${act.id}`);
    assert.equal(Math.round(end.y), Math.round(act.approachY), `reachable Y: ${act.id}`);
  }

  assert.ok(floors.has('floor-1') && floors.has('floor-2'), 'activities must span both floors');
  for (const expected of [
    'make_coffee', 'bar_coffee', 'lounge_relax', 'read_book',
    'beanbag_relax', 'play_arcade', 'play_foosball', 'meeting_sit', 'socialize',
    'balcony_relax', 'greenhouse_relax', 'play_console',
  ]) {
    assert.ok(types.has(expected), `missing activity type ${expected}`);
  }
});

test('reservation system prevents double booking and enforces per-agent cooldowns', () => {
  const accounts = Array.from({ length: 12 }, (_, i) => ({ id: `acc-${i}`, alias: `Agen ${i}`, logged_in: true }));
  const env = createEnv(accounts);

  // Reserve objects for every agent and ensure zero duplicates
  const seen = new Set();
  for (const acc of accounts) {
    const ch = env.OfficeCharacters.get(acc.id);
    const plan = env.OfficeBehavior.pickNextPlan(ch, env.map, env.OfficeCharacters.list(), 0);
    assert.ok(plan);
    if (plan.object) {
      assert.equal(seen.has(plan.object.id), false, `duplicate reservation ${plan.object.id}`);
      seen.add(plan.object.id);
      assert.equal(env.OfficeBehavior.getOwner(plan.object.id), acc.id);
    }
  }

  // Attempting to steal an occupied object fails
  const firstObj = [...seen][0];
  assert.equal(env.OfficeBehavior.reserve('intruder', firstObj), false);

  // Cooldown blocks repeating the same activity immediately
  env.OfficeBehavior.markCooldown('acc-0', 'play_arcade', 10, 30);
  assert.equal(env.OfficeBehavior.isOnCooldown('acc-0', 'play_arcade', 25), true);
  assert.equal(env.OfficeBehavior.isOnCooldown('acc-0', 'play_arcade', 45), false);
});

test('lone agent never picks socialize; two ready agents can pair and display partner tooltip', () => {
  const solo = createEnv([{ id: 'only', alias: 'Solo', logged_in: true }]);
  const chSolo = solo.OfficeCharacters.get('only');
  for (let i = 0; i < 40; i++) {
    solo.OfficeBehavior.release('only');
    const plan = solo.OfficeBehavior.pickNextPlan(chSolo, solo.map, solo.OfficeCharacters.list(), i * 100);
    assert.notEqual(plan?.activityType, 'socialize', 'solo agent must not socialize alone');
  }

  // Two agents paired at social_atrium
  const duo = createEnv([
    { id: 'u1', alias: 'Kai', logged_in: true },
    { id: 'u2', alias: 'Maya', logged_in: true },
  ]);
  const a = duo.OfficeCharacters.get('u1');
  const b = duo.OfficeCharacters.get('u2');
  const slotA = duo.map.activities.find((x) => x.id === 'social_atrium_a');
  const slotB = duo.map.activities.find((x) => x.id === 'social_atrium_b');
  duo.OfficeBehavior.reserve('u1', slotA.id);
  a.idlePlan = { kind: 'object', activityType: 'socialize', object: slotA, durationSec: 12 };
  a.animState = 'idle';

  // Partner b should prioritize joining slotB when socialize is available
  const planB = duo.OfficeBehavior.pickNextPlan(b, duo.map, duo.OfficeCharacters.list(), 0);
  assert.equal(planB.activityType, 'socialize');
  assert.equal(planB.object.id, slotB.id);
  b.idlePlan = planB;
  b.animState = 'idle';

  const infoA = duo.OfficeCharacters.describeActivity(a, duo.map);
  assert.equal(infoA.text, 'Mengobrol dengan Maya');
});

test('Muse task cleanly interrupts seated idle activity (bar stool / meeting chair) via stand_up -> walk -> sit_down -> working', () => {
  const env = createEnv([{ id: 'a1', alias: 'msview', logged_in: true }]);
  const ch = env.OfficeCharacters.get('a1');
  const stool = env.map.activities.find((x) => x.id === 'bar_stool_1');

  // Seat agent on bar_stool_1 via autonomous behavior
  env.OfficeBehavior.reserve('a1', stool.id);
  ch.idlePlan = { kind: 'object', activityType: 'bar_coffee', object: stool, durationSec: 15, cooldownSec: 30 };
  ch.seatTarget = {
    kind: 'activity', id: stool.id, facing: 'up',
    approachX: stool.approachX, approachY: stool.approachY,
    seatX: stool.seatX, seatY: stool.seatY,
    chairFloor: stool.chairFloor, chairForeground: false, clipSeated: false,
  };
  ch.wx = stool.seatX;
  ch.wy = stool.seatY;
  ch.sitProgress = 1;
  ch.animState = 'seated_idle';
  assert.equal(env.OfficeCharacters.describeActivity(ch, env.map).text, 'Minum kopi di bar');
  // Calm seated pose (frame 14), NOT frantic typing frame 15!
  assert.equal(env.OfficeSprites.evaluateAnimation(ch, 0.5, true).frame, 14);

  // Real Muse task arrives -> must stand up smoothly (STAND_UP -> EXIT_FURNITURE -> RELEASE_SEAT), walk to desk, sit down, and work!
  env.glance.a1 = { working: true };
  env.tick(1 / 60);
  assert.equal(ch.animState, 'standing_up', 'must play stand_up instead of teleporting');

  let sawWalk = false;
  let sawSitAtDesk = false;
  for (let i = 0; i < 800 && ch.animState !== 'working'; i++) {
    env.tick(1 / 60);
    if (ch.animState === 'walk') {
      assert.equal(env.OfficeBehavior.getReservation('a1'), null, 'bar stool reservation released upon exit');
      sawWalk = true;
    }
    if (ch.animState === 'sitting_down' && ch.seatTarget?.kind === 'desk') sawSitAtDesk = true;
  }
  assert.equal(sawWalk, true, 'must walk from coffee bar to workstation');
  assert.equal(sawSitAtDesk, true, 'must play sit_down at workstation');
  assert.equal(ch.animState, 'working');
  assert.equal(ch.seatTarget.kind, 'desk');
  assert.equal(env.OfficeCharacters.activeDeskSet().has(ch.deskIndex), true);
});

test('disabling autonomous idle behavior smoothly stops idle activities without affecting real Muse working tasks', () => {
  const env = createEnv([
    { id: 'idle1', alias: 'Santai', logged_in: true },
    { id: 'work1', alias: 'Kerja', logged_in: true },
  ]);
  const chIdle = env.OfficeCharacters.get('idle1');
  const chair = env.map.activities.find((x) => x.id === 'meeting_chair_sw');
  env.OfficeBehavior.reserve('idle1', chair.id);
  chIdle.idlePlan = { kind: 'object', activityType: 'meeting_sit', object: chair, durationSec: 15 };
  chIdle.seatTarget = {
    kind: 'activity', id: chair.id, facing: 'up',
    approachX: chair.approachX, approachY: chair.approachY,
    seatX: chair.seatX, seatY: chair.seatY,
    backX: chair.backX, backY: chair.backY, backW: chair.backW, backH: chair.backH,
    chairFloor: chair.chairFloor, chairForeground: true, clipSeated: true,
  };
  chIdle.wx = chair.seatX;
  chIdle.wy = chair.seatY;
  chIdle.sitProgress = 1;
  chIdle.animState = 'seated_idle';

  // Turn OFF autonomous idle while triggering real working task on work1
  env.glance.work1 = { working: true };
  for (let i = 0; i < 60; i++) env.tick(1 / 60, false);

  assert.equal(env.OfficeBehavior.getReservation('idle1'), null);
  assert.equal(chIdle.animState, 'idle');
  assert.equal(chIdle.sitProgress, 0);
  // Stays idle even after long wait when autonomous is disabled
  for (let i = 0; i < 400; i++) env.tick(1 / 60, false);
  assert.equal(chIdle.animState, 'idle');
  assert.equal(chIdle.idlePlan, null);

  // Meanwhile real Muse worker work1 still walks to desk and works!
  const chWork = env.OfficeCharacters.get('work1');
  for (let i = 0; i < 500 && chWork.animState !== 'working'; i++) env.tick(1 / 60, false);
  assert.equal(chWork.animState, 'working');
});

test('selected character renders activity tooltip on canvas; 20 concurrent accounts stay fast without double-booking', async () => {
  const accounts = Array.from({ length: 20 }, (_, i) => ({
    id: `m-${i}`,
    alias: `Muse-${i}`,
    logged_in: true,
  }));
  const env = createEnv(accounts);
  await env.OfficeSprites.initAssets();

  // Trigger a mix of working and autonomous idle across 20 accounts
  env.glance['m-0'] = { working: true };
  env.glance['m-1'] = { working: true };

  const t0 = performance.now();
  for (let f = 0; f < 300; f++) {
    env.tick(1 / 30, true);
  }
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 1000, `20-agent 300-frame simulation should stay lightweight (took ${elapsed.toFixed(1)}ms)`);

  // Verify no duplicate reservations across all 20 accounts
  const owners = new Map();
  for (const ch of env.OfficeCharacters.list()) {
    const res = env.OfficeBehavior.getReservation(ch.id);
    if (res) {
      assert.equal(owners.has(res), false, `duplicate reservation ${res}`);
      owners.set(res, ch.id);
    }
  }

  // Verify tooltip renders when an agent is clicked (selectedId)
  const target = env.OfficeCharacters.get('m-2');
  const arcade = env.map.activities.find((a) => a.id === 'arcade_cabinet');
  // The random simulation may have ended mid-staircase, which overrides the arcade tooltip.
  target.onStairs = false;
  target.v7Clip = null;
  target.v6Clip = null;
  target.idlePlan = { kind: 'object', activityType: 'play_arcade', object: arcade, durationSec: 12 };
  target.animState = 'idle';

  const drawnTexts = [];
  const ctx = new Proxy({
    measureText: () => ({ width: 50 }),
    fillText: (text) => drawnTexts.push(text),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (obj, key) => obj[key] || (() => {}) });
  const office = env.OfficeRenderer.create({
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 1600, height: 1100 }),
    getContext: () => ctx,
  });
  office.render(env.map, env.OfficeCharacters.list(), { motionEnabled: true, selectedId: 'm-2' });
  assert.ok(drawnTexts.includes('Bermain arcade'), `expected clicked tooltip 'Bermain arcade', got ${drawnTexts}`);
});
