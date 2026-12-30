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

function fixture(glance = {}, motion = true, extraAccounts = []) {
  const { OfficeMap, OfficeCharacters: characters, OfficeSprites: sprites, OfficeRenderer: renderer } = vm.runInNewContext(
    `${source}\n;({ OfficeMap, OfficeCharacters, OfficeSprites, OfficeRenderer })`,
    {
      performance,
      fuel: () => null,
      window: { devicePixelRatio: 1 },
      document: { documentElement: { style: { colorScheme: 'light' } } },
      Image: TestImage,
    },
  );
  sprites.setManifest(v4Manifest);
  const map = OfficeMap.build();
  const accounts = [{ id: 'a', alias: 'msview', logged_in: true }, ...extraAccounts];
  const args = [glance, {}, new Set(), new Set()];
  characters.sync(accounts, map, ...args);
  const ch = characters.get('a');
  return {
    ch, map, renderer, sprites, characters, accounts, args,
    tick: (dt = 1 / 60) => characters.update(dt, map, motion, accounts, ...args),
    pose: (clock = 0, target = ch) => sprites.evaluateAnimation(target, clock, motion),
  };
}

test('V4 4-directional walking uses real frame indices, flips only left horizontally, and stops on directional idle', () => {
  const f = fixture();
  const { ch } = f;
  const dirs = [
    { dx: 0, dy: 80, dir: 'down', walkFrames: [0, 1, 2, 3], idleFrame: 1, flipX: false },
    { dx: 80, dy: 0, dir: 'right', walkFrames: [4, 5, 6, 7], idleFrame: 5, flipX: false },
    { dx: -80, dy: 0, dir: 'left', walkFrames: [4, 5, 6, 7], idleFrame: 5, flipX: true },
    { dx: 0, dy: -80, dir: 'up', walkFrames: [8, 9, 10, 11], idleFrame: 12, flipX: false },
  ];

  for (const d of dirs) {
    ch.wx = 700;
    ch.wy = 600;
    ch.waypoints = [{ x: 700 + d.dx, y: 600 + d.dy }];
    ch.waypointIndex = 0;
    const seen = new Set();
    for (let i = 0; i < 45 && ch.waypointIndex < ch.waypoints.length; i++) {
      f.tick(1 / 60);
      const pose = f.pose();
      assert.equal(ch.dir, d.dir);
      assert.equal(pose.flipX, d.flipX);
      assert.equal(pose.offsetY, 0);
      assert.equal(pose.rotation, 0);
      assert.equal(pose.scaleX, 1);
      assert.equal(pose.scaleY, 1);
      if (ch.animState === 'walk') seen.add(pose.frame);
    }
    for (const fr of d.walkFrames) {
      assert.ok(seen.has(fr), `expected walk_${d.dir} to advance through frame ${fr}, got ${[...seen]}`);
    }
    // Arrive and verify directional idle stop
    for (let i = 0; i < 60 && ch.animState === 'walk'; i++) f.tick(1 / 60);
    const idlePose = f.pose();
    assert.equal(ch.animState, 'idle');
    assert.equal(idlePose.frame, d.idleFrame);
    assert.equal(idlePose.flipX, d.flipX);
  }
});

test('working lifecycle: walk -> sit_down (12,13,14 once) -> working (14,15 loop) -> approval stays seated -> stand_up (14,13,12) -> idle', () => {
  const glance = {};
  const f = fixture(glance);
  const desk = f.map.desks[0];

  glance.a = { working: true };
  f.tick(1 / 60);
  assert.equal(f.ch.animState, 'walk');

  // Walk to chair approach and sit down once
  const sitFrames = [];
  for (let i = 0; i < 600 && f.ch.animState !== 'working'; i++) {
    f.tick(1 / 60);
    if (f.ch.animState === 'sitting_down') {
      assert.equal(f.ch.dir, 'up');
      const fr = f.pose().frame;
      if (sitFrames[sitFrames.length - 1] !== fr) sitFrames.push(fr);
    }
  }
  assert.deepEqual(sitFrames, [12, 13, 14]);
  assert.equal(f.ch.animState, 'working');
  assert.equal(f.ch.dir, 'up');
  assert.equal(f.ch.sitProgress, 1);
  assert.equal(f.characters.activeDeskSet().has(desk.index), true);

  // Working loop alternates back-facing typing frames 14 and 15 at 4 fps
  const workFrames = new Set();
  for (let i = 0; i < 35; i++) {
    f.tick(1 / 60);
    workFrames.add(f.pose().frame);
  }
  assert.equal(workFrames.has(14) && workFrames.has(15), true);

  // Refreshing same working status must be idempotent (never restart sit_down or elapsed time)
  const elapsedBeforeSync = f.ch.clipPlayer.elapsed;
  f.characters.sync(f.accounts, f.map, ...f.args);
  assert.equal(f.ch.animState, 'working');
  assert.equal(f.ch.clipPlayer.elapsed, elapsedBeforeSync);

  // Approval while working keeps character seated at desk without forcing stand_up
  glance.a = { approvals: [{ title: 'Izinkan?' }] };
  f.tick(1 / 60);
  assert.equal(f.ch.status, 'approval');
  assert.equal(f.ch.animState, 'working');
  assert.equal(f.ch.sitProgress, 1);
  assert.equal(f.pose().frame, 14);

  // Resuming working from seated approval is idempotent (no sit_down replay)
  glance.a = { working: true };
  f.tick(1 / 60);
  assert.equal(f.ch.animState, 'working');
  assert.equal(f.ch.sitProgress, 1);

  // Leaving working plays stand_up (14 -> 13 -> 12) once and returns cleanly to approach
  glance.a = {};
  const standFrames = [];
  for (let i = 0; i < 90 && f.ch.animState !== 'idle'; i++) {
    f.tick(1 / 60);
    if (f.ch.animState === 'standing_up') {
      const fr = f.pose().frame;
      if (standFrames[standFrames.length - 1] !== fr) standFrames.push(fr);
    }
  }
  assert.deepEqual(standFrames, [14, 13, 12]);
  assert.equal(f.ch.animState, 'idle');
  assert.equal(f.ch.sitProgress, 0);
  const approach = f.characters.deskApproachWorld(desk, f.map);
  assert.equal(Math.round(f.ch.wx), Math.round(approach.x));
  assert.equal(Math.round(f.ch.wy), Math.round(approach.y));
});

test('polling/syncing updated or reordered accounts preserves world position and animation progress', () => {
  const glance = {};
  const f = fixture(glance, true, [{ id: 'b', alias: 'Beta', logged_in: true }]);
  glance.a = { working: true };
  for (let i = 0; i < 30; i++) f.tick(1 / 60);

  const snap = {
    wx: f.ch.wx,
    wy: f.ch.wy,
    dir: f.ch.dir,
    animState: f.ch.animState,
    deskIndex: f.ch.deskIndex,
    elapsed: f.ch.clipPlayer.elapsed,
  };
  assert.equal(snap.animState, 'walk');

  const reordered = [
    { id: 'b', alias: 'Beta 2', logged_in: true, quota: { plan_used_percent: 12 } },
    { id: 'a', alias: 'msview-renamed', logged_in: true, quota: { plan_used_percent: 25 } },
  ];
  f.characters.sync(reordered, f.map, ...f.args);
  assert.equal(f.ch.alias, 'msview-renamed');
  assert.equal(f.ch.wx, snap.wx);
  assert.equal(f.ch.wy, snap.wy);
  assert.equal(f.ch.dir, snap.dir);
  assert.equal(f.ch.animState, snap.animState);
  assert.equal(f.ch.deskIndex, snap.deskIndex);
  assert.equal(f.ch.clipPlayer.elapsed, snap.elapsed);
});

test('all 8 character variants and all 11 duplex workstations (9 Floor 1 + 2 Floor 2 via stairs) route, sit facing back, and clamp tab-refocus dt spikes', () => {
  const f0 = fixture();
  assert.equal(f0.map.desks.length, 11);
  const extra = [];
  for (const desk of f0.map.desks) {
    if (desk.index) {
      const spriteId = v4Manifest.characters[desk.index % v4Manifest.characters.length].id;
      extra.push({ id: `a${desk.index}`, alias: `Akun ${desk.index}`, logged_in: true, character: { sprite_id: spriteId } });
    }
  }
  const f = fixture({}, true, extra);
  const [glance] = f.args;
  for (const account of f.accounts) glance[account.id] = { working: true };

  // Simulate a huge tab-inactive spike first (must clamp to <=100ms, never teleport!)
  const startWx = f.ch.wx;
  f.tick(10);
  assert.ok(Math.hypot(f.ch.wx - startWx, 0) < 20, 'tab inactive spike must not teleport');

  for (let i = 0; i < 1800 && f.characters.activeDeskSet().size !== f.map.desks.length; i++) {
    f.tick(1 / 60);
  }
  assert.equal(f.characters.activeDeskSet().size, f.map.desks.length);
  f.accounts.forEach(({ id }, index) => {
    const ch = f.characters.get(id);
    const desk = f.map.desks[index];
    const seat = f.characters.deskSeatWorld(desk);
    assert.equal(ch.animState, 'working');
    assert.equal(ch.floorId, desk.floorId);
    assert.equal(ch.dir, 'up');
    assert.equal(ch.wx, seat.x);
    assert.equal(ch.wy, seat.y);
    assert.ok([14, 15].includes(f.pose(0, ch).frame));
  });
});

test('renderer draws V4 spritesheet frames, keeps chair foreground layer in depth order, and supports portrait picker URL', async () => {
  const f = fixture({ a: { working: true } }, false, [{ id: 'walker', alias: 'Walker', logged_in: true }]);
  await f.sprites.initAssets();
  assert.match(f.sprites.getPortraitUrl('agent-01-kai'), /Office-Casual-Animation-V4\/assets\/characters\/agent-01-kai\/portrait\.png$/);
  assert.match(f.sprites.getSpritesheetUrl('agent-01-kai'), /Office-Casual-Animation-V4\/assets\/characters\/agent-01-kai\/spritesheet\.png$/);

  const desk = f.map.desks[0];
  const walker = f.characters.get('walker');
  const approach = f.characters.deskApproachWorld(desk, f.map);
  walker.wx = approach.x;
  walker.wy = approach.y;
  walker.sitProgress = 0;
  walker.animState = 'idle';

  const drawOrder = [];
  const labels = [];
  const ctx = new Proxy({
    drawImage: (image, ...args) => drawOrder.push({ url: image.url, args }),
    measureText: () => ({ width: 30 }),
    fillText: (label, x, y) => labels.push([label, x, y]),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (obj, key) => obj[key] || (() => {}) });
  const rect = { top: 0, left: 0, width: 1600, height: 1100 };
  const office = f.renderer.create({ getBoundingClientRect: () => rect, getContext: () => ctx });
  office.render(f.map, [f.ch, walker], { motionEnabled: false });

  // Order: 0 base landscape map, 1 seated V4 spritesheet (frame 14 -> col 2, row 3), 2 chair backrest foreground, 3 aisle walker
  assert.equal(drawOrder.length, 4);
  assert.equal(drawOrder[0].url, '/Virtual-AI-Office-Landscape/office-landscape.png');
  assert.match(drawOrder[1].url, /Office-Casual-Animation-V4\/assets\/characters\/.*\/spritesheet\.png$/);
  assert.equal(drawOrder[1].args[0], 2 * 96);
  assert.equal(drawOrder[1].args[1], 3 * 144);
  assert.equal(drawOrder[2].url, '/Virtual-AI-Office-Landscape/office-landscape.png');
  assert.equal(drawOrder[2].args[0], desk.backX);
  assert.equal(drawOrder[2].args[1], desk.backY);
  assert.match(drawOrder[3].url, /Office-Casual-Animation-V4\/assets\/characters\/.*\/spritesheet\.png$/);
  assert.ok(labels.some(([label]) => label === 'Bekerja...'));
  assert.ok(labels.some(([label]) => label === 'Lantai 1'));
  assert.ok(labels.some(([label]) => label === 'Lantai 2'));

  const [agentLabel] = labels.filter(([text]) => text === 'msview');
  assert.equal(office.hitTest(agentLabel[1], agentLabel[2] + 24, [f.ch], f.map), f.ch);
});
