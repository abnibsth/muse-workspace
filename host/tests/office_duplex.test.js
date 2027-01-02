const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = ['office-map', 'office-sprites', 'office-behavior', 'office-characters', 'office-renderer']
  .map((name) => readFileSync(join(__dirname, '../../web/js', `${name}.js`), 'utf8')).join('\n');
const v4Manifest = JSON.parse(
  readFileSync(join(__dirname, '../../web/Office-Casual-Animation-V4/manifest.json'), 'utf8')
);

class TestImage {
  complete = true;
  naturalWidth = 1672;
  naturalHeight = 941;
  set src(url) {
    this.url = url;
    queueMicrotask(() => {
      if (TestImage.failPrimary && url.includes('office-landscape.png')) {
        this.onerror && this.onerror();
      } else {
        this.onload && this.onload();
      }
    });
  }
}
TestImage.failPrimary = false;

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

test('single scene fits both floors simultaneously on widescreen viewport and falls back to portrait duplex map if landscape errors', async () => {
  const env = createEnv([{ id: 'a1', alias: 'msview', logged_in: true }]);
  assert.equal(env.map.pixelW, 1672);
  assert.equal(env.map.pixelH, 941);
  assert.equal(env.map.floors.length, 2);

  // Fit on a standard 1280x720 viewport: widescreen 16:9 fills desktop width while keeping both floors visible!
  const ctx = new Proxy({
    measureText: () => ({ width: 40 }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (obj, key) => obj[key] || (() => {}) });
  const office = env.OfficeRenderer.create({
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 1280, height: 720 }),
    getContext: () => ctx,
  });
  office.resize();
  office.fitCamera(env.map, true);
  assert.ok(office.getZoom() * env.map.pixelH <= 720, 'full two-floor height must fit inside 720px viewport');
  assert.ok(office.getZoom() * env.map.pixelW <= 1280, 'full two-floor width must fit inside 1280px viewport');
  assert.ok(office.getZoom() * env.map.pixelW >= 1200, 'landscape map should maximize widescreen desktop width');

  // Verify fallback to /Virtual-AI-Office-Duplex/office-duplex.png when primary landscape asset fails
  TestImage.failPrimary = true;
  try {
    await env.OfficeSprites.initAssets();
    await new Promise((r) => setTimeout(r, 10));
    const img = env.OfficeSprites.getMapImage();
    assert.ok(img, 'fallback map image should load');
    assert.equal(img.url, '/Virtual-AI-Office-Duplex/office-duplex.png');
  } finally {
    TestImage.failPrimary = false;
  }
});

test('continuous round-trip staircase traversal floor-1 -> floor-2 -> floor-1 without teleport, bounce, or railing collision', () => {
  const env = createEnv([{ id: 'a1', alias: 'Climber', logged_in: true }]);
  const ch = env.OfficeCharacters.get('a1');
  assert.equal(ch.floorId, 'floor-1');

  // Send climber to Floor 2 library reading spot
  const f2Lib = env.map.activities.find((a) => a.id === 'f2_library_read');
  const upPath = env.OfficeMap.findMultiFloorPath(
    env.map,
    { x: ch.wx, y: ch.wy },
    { x: f2Lib.approachX, y: f2Lib.approachY },
    'floor-1',
    'floor-2',
    null,
    { x: f2Lib.approachCellX, y: f2Lib.approachCellY },
  );
  ch.idlePlan = { kind: 'object', activityType: f2Lib.activityType, object: f2Lib, durationSec: 20 };
  ch.activityTimer = 20;
  ch.waypoints = upPath;
  ch.waypointIndex = 0;
  ch.animState = 'walk';

  let sawOnStairsUp = false;
  let maxJump = 0;
  let stairSpeedChecked = false;
  for (let i = 0; i < 1500 && !(ch.floorId === 'floor-2' && ch.animState === 'idle'); i++) {
    const px = ch.wx;
    const py = ch.wy;
    env.tick(1 / 60, true);
    const stepDist = Math.hypot(ch.wx - px, ch.wy - py);
    maxJump = Math.max(maxJump, stepDist);
    const pose = env.OfficeSprites.evaluateAnimation(ch, i / 60, true);
    assert.equal(pose.offsetY, 0, 'no artificial bounce while walking or climbing stairs');
    if (ch.onStairs) {
      sawOnStairsUp = true;
      assert.equal(ch.stairDir, 'up');
      assert.equal(ch.dir, 'up');
      assert.ok(
        ch.wx >= env.map.stairs.innerMinX + 10 && ch.wx <= env.map.stairs.innerMaxX - 10,
        `agent x=${ch.wx} must remain cleanly inside staircase railings`,
      );
      if (stepDist > 0.01) {
        // Stair speed = 64 * 0.65 / 60 ~= 0.693 px/frame (strictly slower than flat walk 64/60 = 1.067)
        assert.ok(stepDist < 0.85, `stair step ${stepDist} must be slower than flat walking speed`);
        stairSpeedChecked = true;
      }
    }
  }
  assert.equal(sawOnStairsUp, true, 'must traverse stairs to reach Floor 2');
  assert.equal(stairSpeedChecked, true, 'must slow down on stairs');
  assert.equal(ch.floorId, 'floor-2');
  assert.ok(maxJump < 3, `no teleportation allowed (max step ${maxJump})`);

  // Trigger real Muse task while idle on Floor 2 -> must descend stairs smoothly to Floor 1 desk and work!
  env.glance.a1 = { working: true };
  let sawOnStairsDown = false;
  for (let i = 0; i < 1800 && ch.animState !== 'working'; i++) {
    const px = ch.wx;
    const py = ch.wy;
    env.tick(1 / 60, true);
    const stepDist = Math.hypot(ch.wx - px, ch.wy - py);
    assert.ok(stepDist < 3, `no teleportation on descent (step=${stepDist})`);
    if (ch.onStairs) {
      sawOnStairsDown = true;
      assert.equal(ch.stairDir, 'down');
      assert.equal(ch.dir, 'down');
      assert.ok(
        ch.wx >= env.map.stairs.innerMinX + 10 && ch.wx <= env.map.stairs.innerMaxX - 10,
        'descent must stay inside staircase railings',
      );
    }
  }
  assert.equal(sawOnStairsDown, true, 'must descend stairs to return to Floor 1 desk');
  assert.equal(ch.floorId, 'floor-1');
  assert.equal(ch.animState, 'working');
});

test('rapid status change mid-staircase finishes safely to landing before rerouting without resetting position or clipping railings', () => {
  const env = createEnv([{ id: 'a1', alias: 'MidStair', logged_in: true }]);
  const ch = env.OfficeCharacters.get('a1');
  const f2Tea = env.map.activities.find((a) => a.id === 'f2_garden_nw' || (a.floorId === 'floor-2' && a.activityType === 'greenhouse_relax'));

  // Start walking up to Floor 2
  ch.idlePlan = { kind: 'object', activityType: f2Tea.activityType, object: f2Tea, durationSec: 20 };
  ch.activityTimer = 20;
  ch.waypoints = env.OfficeMap.findMultiFloorPath(
    env.map,
    { x: ch.wx, y: ch.wy },
    { x: f2Tea.approachX, y: f2Tea.approachY },
    'floor-1',
    'floor-2',
    null,
    { x: f2Tea.approachCellX, y: f2Tea.approachCellY },
  );
  ch.waypointIndex = 0;
  ch.animState = 'walk';

  // Advance until character is midway up the stairs (y ~ 560)
  for (let i = 0; i < 1200 && !(ch.onStairs && ch.wy < 590); i++) {
    env.tick(1 / 60, true);
  }
  assert.equal(ch.onStairs, true);
  const midX = ch.wx;
  const midY = ch.wy;

  // Rapid status flips mid-staircase: working -> approval -> working
  env.glance.a1 = { working: true };
  env.tick(1 / 60, true);
  assert.ok(Math.hypot(ch.wx - midX, ch.wy - midY) < 3, 'status flip mid-stairs must NOT reset position');
  assert.equal(ch.onStairs, true, 'must stay inside safe stair corridor until landing');

  env.glance.a1 = { approvals: [{ title: 'Konfirmasi' }] };
  env.tick(1 / 60, true);
  assert.equal(ch.onStairs, true);

  env.glance.a1 = { working: true };
  for (let i = 0; i < 2000 && ch.animState !== 'working'; i++) {
    const px = ch.wx;
    const py = ch.wy;
    env.tick(1 / 60, true);
    assert.ok(Math.hypot(ch.wx - px, ch.wy - py) < 3, 'no jump during mid-stair reroute');
    if (ch.wy > 424 && ch.wy < 515) {
      assert.ok(
        ch.wx >= env.map.stairs.innerMinX && ch.wx <= env.map.stairs.innerMaxX,
        `must never cut sideways through staircase railings (x=${ch.wx}, y=${ch.wy})`,
      );
    }
  }
  assert.equal(ch.animState, 'working');
  assert.equal(ch.floorId, 'floor-1');
});

test('multi-agent bidirectional staircase traffic passes cleanly in separate lanes without jitter or deadlock, with railing foreground occlusion', async () => {
  const accounts = [
    { id: 'up1', alias: 'Naik 1', logged_in: true },
    { id: 'up2', alias: 'Naik 2', logged_in: true },
    { id: 'dn1', alias: 'Turun 1', logged_in: true },
    { id: 'dn2', alias: 'Turun 2', logged_in: true },
  ];
  const env = createEnv(accounts);
  await env.OfficeSprites.initAssets();

  // Place up1 & up2 at lower landing heading to Floor 2, and dn1 & dn2 at upper landing heading to Floor 1
  const up1 = env.OfficeCharacters.get('up1');
  const up2 = env.OfficeCharacters.get('up2');
  const dn1 = env.OfficeCharacters.get('dn1');
  const dn2 = env.OfficeCharacters.get('dn2');

  const f2Spots = [
    env.map.activities.find((a) => a.id === 'f2_library_read'),
    env.map.activities.find((a) => a.id === 'f2_media_gaming'),
  ];
  const f1Spots = [
    env.map.activities.find((a) => a.id === 'arcade_cabinet'),
    env.map.activities.find((a) => a.id === 'coffee_station_right'),
  ];

  const assignMove = (ch, fromFloor, startX, startY, target) => {
    ch.floorId = fromFloor;
    ch.wx = startX;
    ch.wy = startY;
    ch.idlePlan = { kind: 'object', activityType: target.activityType, object: target, durationSec: 20 };
    ch.activityTimer = 20;
    ch.waypoints = env.OfficeMap.findMultiFloorPath(
      env.map,
      { x: startX, y: startY },
      { x: target.approachX, y: target.approachY },
      fromFloor,
      target.floorId,
      null,
      { x: target.approachCellX, y: target.approachCellY },
    );
    ch.waypointIndex = 0;
    ch.animState = 'walk';
  };

  assignMove(up1, 'floor-1', 866, 706, f2Spots[0]);
  assignMove(up2, 'floor-1', 866, 710, f2Spots[1]);
  assignMove(dn1, 'floor-2', 806, 420, f1Spots[0]);
  assignMove(dn2, 'floor-2', 806, 416, f1Spots[1]);

  let sawSimultaneousCross = false;
  let sawRailingDraw = false;
  const drawCalls = [];
  const ctx = new Proxy({
    drawImage: (img, ...args) => drawCalls.push({ url: img.url, args }),
    measureText: () => ({ width: 35 }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (obj, key) => obj[key] || (() => {}) });
  const office = env.OfficeRenderer.create({
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 1200, height: 900 }),
    getContext: () => ctx,
  });

  for (let i = 0; i < 1600; i++) {
    env.tick(1 / 60, true);
    if (up1.onStairs && dn1.onStairs) {
      sawSimultaneousCross = true;
      // Ascending & descending agents use distinct lanes (right vs left), no head-on overlap!
      assert.ok(Math.abs(up1.wx - dn1.wx) >= 40, `opposite stair traffic must stay separated (up=${up1.wx}, down=${dn1.wx})`);
      if (!sawRailingDraw) {
        drawCalls.length = 0;
        office.render(env.map, env.OfficeCharacters.list(), { motionEnabled: true });
        sawRailingDraw = drawCalls.some((c) => c.url === '/Virtual-AI-Office-Landscape/office-landscape.png' && c.args[0] === 728);
      }
    }
    if (up1.floorId === 'floor-2' && up2.floorId === 'floor-2' && dn1.floorId === 'floor-1' && dn2.floorId === 'floor-1') {
      break;
    }
  }

  assert.equal(sawSimultaneousCross, true, 'expected simultaneous ascending and descending stair traffic');
  assert.equal(sawRailingDraw, true, 'expected staircase railing foreground occlusion while on stairs');
  assert.equal(up1.floorId, 'floor-2');
  assert.equal(up2.floorId, 'floor-2');
  assert.equal(dn1.floorId, 'floor-1');
  assert.equal(dn2.floorId, 'floor-1');
});
