const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadOfficeV72() {
  const root = path.join(__dirname, '..', '..', 'web', 'js');
  const code = [
    'office-recreation.js',
    'office-seating.js',
    'office-map.js',
    'office-sprites.js',
    'office-behavior.js',
    'office-characters.js',
  ].map((file) => fs.readFileSync(path.join(root, file), 'utf8')).join('\n;\n');

  const sandbox = {
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Infinity,
    NaN,
    isFinite,
    performance: { now: () => 10000 },
    localStorage: {
      _m: new Map(),
      getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
      setItem(k, v) { this._m.set(k, String(v)); },
      removeItem(k) { this._m.delete(k); },
    },
    window: { addEventListener() {} },
    Image: class { constructor() { this.complete = false; this.naturalWidth = 0; } },
    fetch: () => Promise.resolve({ ok: false }),
    fuel: () => 80,
    console,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    `${code}\nglobalThis.__exports = { OfficeRecreation, OfficeSeating, OfficeMap, OfficeSprites, OfficeBehavior, OfficeCharacters };`,
    sandbox,
  );
  return sandbox.__exports;
}

test('OfficeSeating matches seating.mjs contract: 4 garden cushions, 5th returns null, arrived & pose guards', () => {
  const { OfficeSeating } = loadOfficeV72();
  assert.equal(OfficeSeating.cushions.length, 4);
  assert.deepEqual(
    Array.from(OfficeSeating.cushions, (c) => c.name),
    ['gardenNW', 'gardenNE', 'gardenSW', 'gardenSE'],
  );

  // Duplicate IDs must throw
  assert.throws(() => OfficeSeating.createSeating([
    { name: 'dup', floor: 2, approach: [0, 0], hip: [1, 1], facing: 'right', zone: 'garden' },
    { name: 'dup', floor: 2, approach: [0, 0], hip: [2, 2], facing: 'left', zone: 'garden' },
  ]), /Duplicate seat ID/);

  const seating = OfficeSeating.createSeating(OfficeSeating.cushions);
  const ranked = ['gardenNW', 'gardenNE', 'gardenSW', 'gardenSE'];

  const claims = ['a', 'b', 'c', 'd'].map((id) => seating.reserve(id, ranked, () => true));
  assert.ok(claims.every((c) => c && c.id && c.name));
  assert.equal(new Set(claims.map((c) => c.name)).size, 4);

  // 5th agent must get null (never sit on floor!)
  assert.equal(seating.reserve('e', ranked, () => true), null);

  // Release one -> 5th can claim it
  seating.release(claims[0]);
  const eClaim = seating.reserve('e', ranked, () => true);
  assert.equal(eClaim.name, 'gardenNW');

  const nwSlot = OfficeSeating.cushions.find((c) => c.name === 'gardenNW');
  const neSlot = OfficeSeating.cushions.find((c) => c.name === 'gardenNE');

  // arrived() and pose() must reject far away / wrong floor / non-ready / released claims
  const atApproach = {
    id: 'e',
    floor: 2,
    ready: true,
    x: nwSlot.approach[0],
    y: nwSlot.approach[1],
  };
  assert.equal(seating.arrived(eClaim, { ...atApproach, x: 100 }), false);
  assert.equal(seating.arrived(eClaim, { ...atApproach, floor: 1 }), false);
  assert.equal(seating.arrived(eClaim, { ...atApproach, ready: false }), false);
  assert.equal(seating.arrived(eClaim, atApproach), true);

  // pose() requires BOTH beginSit(claim, agent) confirmation AND phase === 'seated' (Seat-Debug seating.mjs contract)
  assert.equal(seating.pose(eClaim, { ...atApproach, phase: 'seated' }), null, 'pose must reject before beginSit');
  assert.equal(seating.beginSit(eClaim, { ...atApproach, x: 100 }), false, 'beginSit must reject far away');
  assert.equal(seating.beginSit(eClaim, atApproach), true);
  assert.equal(seating.pose(eClaim, { ...atApproach, phase: 'walking' }), null);
  const p = seating.pose(eClaim, { ...atApproach, phase: 'seated' });
  assert.equal(p.key, 'loungeSide');
  assert.equal(p.flip, false);
  assert.equal(p.x, 762);
  assert.equal(p.y, 246);
  // Moving navigation position away from approach must immediately invalidate pose()
  assert.equal(seating.pose(eClaim, { ...atApproach, phase: 'seated', x: atApproach.x + 20 }), null);

  // Right-side cushions must flip horizontally (facing left toward flower table)
  const neClaim = claims[1];
  const neAtApproach = { id: 'b', floor: 2, ready: true, x: neSlot.approach[0], y: neSlot.approach[1] };
  assert.equal(seating.beginSit(neClaim, neAtApproach), true);
  const pNe = seating.pose(neClaim, { ...neAtApproach, phase: 'seated' });
  assert.equal(pNe.key, 'loungeSide');
  assert.equal(pNe.flip, true);
  assert.equal(pNe.x, 906);
  assert.equal(pNe.y, 246);

  // Forged plain-object claim must be rejected
  const forged = { ...eClaim };
  assert.equal(seating.arrived(forged, atApproach), false);
  assert.equal(seating.pose(forged, { ...atApproach, phase: 'seated' }), null);
});

test('OfficeMap registers all 26 calibrated leisure seats across Floor 1 & Floor 2 separate from 11 workstations', () => {
  const { OfficeMap, OfficeRecreation } = loadOfficeV72();
  const map = OfficeMap.build();

  assert.equal(map.desks.length, 11);
  assert.equal(map.seats.length, 26);

  const seatNames = new Set(map.seats.map((s) => s.name));
  assert.equal(seatNames.size, 26, 'All seat IDs must be unique');

  const expectedFloor1 = [
    'cafeLeft', 'cafeRight',
    'bar1', 'bar2', 'bar3',
    'sofaA', 'sofaB', 'lowerChair', 'loungeOttoman',
    'meeting_chair_n', 'meeting_chair_sw', 'meeting_chair_se',
    'gameOrange', 'gameGreen',
  ];
  const expectedFloor2 = [
    'libraryA', 'libraryB', 'libraryChairLeft', 'libraryChairRight',
    'teaLeft', 'teaRight',
    'gardenNW', 'gardenNE', 'gardenSW', 'gardenSE',
    'tvPurple', 'tvGreen',
  ];

  for (const name of [...expectedFloor1, ...expectedFloor2]) {
    assert.ok(seatNames.has(name), `Missing calibrated seat: ${name}`);
  }

  // Verify garden cushions are exact seating.mjs hip coordinates and separate from teaLeft/teaRight
  const byName = new Map(map.seats.map((s) => [s.name, s]));
  assert.deepEqual(Array.from(byName.get('gardenNW').hip), [762, 246]);
  assert.deepEqual(Array.from(byName.get('gardenNE').hip), [906, 246]);
  assert.deepEqual(Array.from(byName.get('gardenSW').hip), [759, 292]);
  assert.deepEqual(Array.from(byName.get('gardenSE').hip), [913, 292]);
  assert.equal(byName.get('gardenNW').facing, 'right');
  assert.equal(byName.get('gardenNE').facing, 'left');
  assert.equal(byName.get('gardenSW').facing, 'right');
  assert.equal(byName.get('gardenSE').facing, 'left');
  assert.notEqual(byName.get('teaLeft').hip[0], byName.get('gardenNW').hip[0]);

  // Every single seat must have separated approach vs hip, no Floor 1 footprint collision, and valid multi-floor A* path
  const startF1 = { x: 840, y: 748 };
  for (const seat of map.seats) {
    const dist = Math.hypot(seat.approach[0] - seat.hip[0], seat.approach[1] - seat.hip[1]);
    assert.ok(dist >= 12, `Seat ${seat.name} approach too close to hip (${dist.toFixed(1)}px)`);
    if (seat.floor === 1) {
      assert.equal(
        OfficeRecreation.blocked(1, seat.approach[0], seat.approach[1], 4),
        false,
        `Floor 1 seat ${seat.name} approach collides with furniture footprint`,
      );
    }
    const path = OfficeMap.findMultiFloorPath(
      map,
      startF1,
      { x: seat.approach[0], y: seat.approach[1] },
      'floor-1',
      seat.floorId,
      null,
      OfficeMap.worldToCell(seat.approach[0], seat.approach[1], map.cell),
    );
    assert.ok(path && path.length > 0, `Seat ${seat.name} is unreachable via A*`);
  }
});

test('ABSOLUTE NO-FLOOR-SITTING GUARD: evaluateAnimation never renders V7, V6, or V4 seated poses without valid seatTarget & live claim', () => {
  const { OfficeMap, OfficeSeating, OfficeSprites } = loadOfficeV72();
  const map = OfficeMap.build();
  const mgr = OfficeSeating.getManager(map);

  const baseChar = {
    id: 'agent-guard',
    spriteId: 'sprite_01',
    status: 'ready',
    animState: 'seated_idle',
    dir: 'down',
    wx: 800,
    wy: 320,
    floorId: 'floor-2',
    seatTarget: null,
    seatClaim: null,
    v7Clip: null,
    v7ElapsedMs: 0,
    v7Flip: false,
    v6Clip: null,
    v6ElapsedMs: 0,
    clipPlayer: OfficeSprites.createClipPlayer('sprite_01', 'working'),
  };

  // 1. V7 seated clips without seatTarget/seatClaim must fall back to standing V4 idle (NEVER seated!)
  for (const clip of ['loungeSide', 'loungeFront', 'watchTV', 'recline', 'controller', 'barCoffee', 'sipSide', 'sitSide', 'sitFront', 'sitBack']) {
    const res = OfficeSprites.evaluateAnimation({ ...baseChar, v7Clip: clip }, 0, true);
    assert.equal(Boolean(res.isV7), false, `V7 seated clip ${clip} must be blocked without valid seat`);
    assert.equal(res.clipName, 'idle_down');
  }

  // 2. V6 seated clips without seatTarget/seatClaim must fall back to standing V4 idle
  for (const clip of ['coffee', 'read', 'phone', 'relax', 'yawn']) {
    const res = OfficeSprites.evaluateAnimation({ ...baseChar, v6Clip: clip }, 0, true);
    assert.equal(Boolean(res.isV6), false, `V6 seated clip ${clip} must be blocked without valid seat`);
    assert.equal(res.clipName, 'idle_down');
  }

  // 3. V4 SEATED_IDLE without seatTarget must NOT render seated working clip
  const resV4 = OfficeSprites.evaluateAnimation({ ...baseChar }, 0, true);
  assert.equal(resV4.clipName, 'idle_down');

  // 4. Stale / forged seatClaim (or released claim) must STILL block seated rendering
  const validClaim = mgr.reserve('agent-guard', ['gardenNW'], () => true);
  const validSeatTarget = {
    kind: 'activity',
    furnitureId: 'gardenNW',
    floorId: 'floor-2',
    hipX: 762,
    hipY: 246,
    seatX: 762,
    seatY: 246,
    approachX: 724,
    approachY: 239,
    facing: 'right',
    seatFacing: 'right',
  };
  const forgedClaim = { ...validClaim };
  const forgedRes = OfficeSprites.evaluateAnimation(
    { ...baseChar, seatTarget: validSeatTarget, seatClaim: forgedClaim, v7Clip: 'loungeSide' },
    0,
    true,
  );
  assert.equal(Boolean(forgedRes.isV7), false, 'Forged/deserialized seatClaim must be rejected');

  mgr.release(validClaim);
  const releasedRes = OfficeSprites.evaluateAnimation(
    { ...baseChar, seatTarget: validSeatTarget, seatClaim: validClaim, v7Clip: 'loungeSide' },
    0,
    true,
  );
  assert.equal(Boolean(releasedRes.isV7), false, 'Released seatClaim must be rejected');
});

test('All 26 seats full -> extra ready agent NEVER sits on floor (picks standing activity or stays standing IDLE)', () => {
  const { OfficeMap, OfficeBehavior, OfficeSeating } = loadOfficeV72();
  const map = OfficeMap.build();
  OfficeBehavior.resetAll();
  OfficeBehavior.syncSeatIndex(map);
  const mgr = OfficeSeating.getManager(map);

  // Occupy every single one of the 26 leisure seats
  const seatedActivities = map.activities.filter((a) => a.canSit);
  assert.equal(seatedActivities.length, 26);
  seatedActivities.forEach((act, idx) => {
    const ok = OfficeBehavior.reserve(`occupant-${idx}`, act.id);
    assert.equal(ok, true, `Failed to occupy ${act.id}`);
  });

  // Extra agent tries 40 consecutive plans
  const extraAgent = {
    id: 'extra-agent',
    alias: 'Mira',
    status: 'ready',
    floorId: 'floor-2',
    wx: 840,
    wy: 320,
    lastActivityType: null,
  };
  for (let i = 0; i < 40; i++) {
    const plan = OfficeBehavior.pickNextPlan(extraAgent, map, [extraAgent], 100 + i * 2);
    if (plan && plan.object) {
      assert.equal(plan.object.canSit, false, `Full seats must NEVER pick seated object ${plan.object.id}`);
    }
    assert.equal(mgr.getClaim('extra-agent'), null, 'Extra agent must not obtain any seat claim when full');
    OfficeBehavior.release('extra-agent');
  }
});

test('Recent furniture rotation deprioritizes recently used seats and work preemption releases seatClaim cleanly', () => {
  const { OfficeMap, OfficeBehavior, OfficeSeating, OfficeCharacters } = loadOfficeV72();
  const map = OfficeMap.build();
  OfficeBehavior.resetAll();
  OfficeBehavior.syncSeatIndex(map);

  OfficeBehavior.recordRecentSeat('nara', 'gardenNW');
  OfficeBehavior.recordRecentSeat('nara', 'sofaA');
  assert.deepEqual(Array.from(OfficeBehavior.getRecentSeats('nara')), ['sofaA', 'gardenNW']);

  // Verify work preemption releases seatClaim without canceling approval state
  const accounts = [{ id: 'nara', alias: 'nara', logged_in: true }];
  const glance = { nara: { activeTask: null, approvals: [] } };
  OfficeCharacters.sync(accounts, map, glance, {}, new Set(), new Set());
  const ch = OfficeCharacters.get('nara');
  assert.ok(ch);

  // Reserve a garden cushion for Nara and place her seated
  const ok = OfficeBehavior.reserve('nara', 'f2_garden_nw');
  assert.equal(ok, true);
  ch.seatClaim = OfficeBehavior.getSeatClaim('nara');
  assert.ok(ch.seatClaim);
  const act = map.activities.find((a) => a.id === 'f2_garden_nw');
  ch.idlePlan = { kind: 'object', activityType: act.activityType, object: act, seatClaim: ch.seatClaim, durationSec: 40, cooldownSec: 30 };
  ch.seatTarget = {
    kind: 'activity',
    furnitureId: 'gardenNW',
    floorId: 'floor-2',
    hipX: 762,
    hipY: 246,
    seatX: 762,
    seatY: 246,
    approachX: 726,
    approachY: 248,
    exitX: 726,
    exitY: 248,
    facing: 'right',
    seatFacing: 'right',
  };
  ch.animState = OfficeCharacters.STATES.SEATED_IDLE;
  ch.sitProgress = 1;
  ch.wx = 762;
  ch.wy = 246;
  ch.floorId = 'floor-2';

  // Now real Muse approval arrives -> must preempt idle, stand up (STAND_UP -> EXIT_FURNITURE -> RELEASE_SEAT), release seatClaim, and preserve approvalCount!
  const approvalGlance = { nara: { activeTask: null, approvals: [{ id: 'req-1' }] } };
  OfficeCharacters.update(0.05, map, true, accounts, approvalGlance, {}, new Set(), new Set(['nara']), true);
  assert.equal(ch.status, 'approval');
  assert.equal(ch.approvalCount, 1);
  assert.equal(ch.animState, OfficeCharacters.STATES.STANDING_UP);
  for (let i = 0; i < 20 && ch.animState === OfficeCharacters.STATES.STANDING_UP; i++) {
    OfficeCharacters.update(0.06, map, true, accounts, approvalGlance, {}, new Set(), new Set(['nara']), true);
  }
  assert.equal(ch.seatClaim, null);
  assert.equal(OfficeSeating.getManager(map).getOwner('gardenNW'), null);
});

function loadFullOfficeRuntime(opts = {}) {
  const root = path.join(__dirname, '..', '..', 'web', 'js');
  const code = [
    '../Office-Activity-V6/clock.js',
    '../Office-V7/player.js',
    'office-environment.js',
    'office-recreation.js',
    'office-seating.js',
    'office-map.js',
    'office-sprites.js',
    'office-behavior.js',
    'office-characters.js',
    'office-renderer.js',
  ].map((file) => fs.readFileSync(path.join(root, file), 'utf8')).join('\n;\n');

  const storage = new Map(Object.entries(opts.storage || {}));
  const imagesComplete = opts.imagesComplete !== false;

  const sandbox = {
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    JSON,
    Infinity,
    NaN,
    isFinite,
    performance: { now: () => 20000 },
    localStorage: {
      getItem(k) { return storage.has(k) ? storage.get(k) : null; },
      setItem(k, v) { storage.set(k, String(v)); },
      removeItem(k) { storage.delete(k); },
    },
    window: {
      devicePixelRatio: 1,
      addEventListener() {},
      matchMedia: () => ({ matches: false, addEventListener() {} }),
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    document: { documentElement: { style: {}, dataset: {} }, body: { dataset: {} } },
    Image: class {
      constructor() {
        this.complete = imagesComplete;
        this.naturalWidth = imagesComplete ? 768 : 0;
        this.naturalHeight = imagesComplete ? 1440 : 0;
      }
    },
    fetch: () => Promise.resolve({ ok: false }),
    fuel: () => ({ left: 85 }),
    console,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    `${code}\nglobalThis.__exports = { OfficeEnvironment, OfficeRecreation, OfficeSeating, OfficeMap, OfficeSprites, OfficeBehavior, OfficeCharacters, OfficeRenderer, OfficeV7, __storage: localStorage };`,
    sandbox,
  );
  return sandbox.__exports;
}

test('100+ accelerated autonomous idle cycles across both floors: ZERO floor-sitting incidents & strict TV V7 back-facing enforcement', () => {
  const { OfficeMap, OfficeSeating, OfficeBehavior, OfficeCharacters, OfficeSprites } = loadFullOfficeRuntime();
  const map = OfficeMap.build();
  OfficeBehavior.resetAll();
  const accounts = [
    { id: 'kiro', alias: 'Kiro', logged_in: true, character: { sprite_id: 'agent-01-kai' } },
    { id: 'nara', alias: 'Nara', logged_in: true, character: { sprite_id: 'agent-05-nina' } },
    { id: 'maya', alias: 'Maya', logged_in: true, character: { sprite_id: 'agent-02-maya' } },
    { id: 'raka', alias: 'Raka', logged_in: true, character: { sprite_id: 'agent-03-raka' } },
    { id: 'mira', alias: 'Mira', logged_in: true, character: { sprite_id: 'agent-04-mira' } },
    { id: 'arman', alias: 'Arman', logged_in: true, character: { sprite_id: 'agent-06-arman' } },
  ];
  const glance = Object.fromEntries(accounts.map((a) => [a.id, { working: false, approvals: [] }]));
  OfficeCharacters.sync(accounts, map, glance, {}, new Set(), new Set());

  let seatedCycles = 0;
  let tvVisits = 0;
  let floorViolations = 0;
  const visitedSeats = new Set();
  const prevStates = new Map();

  // Run enough ticks to guarantee >= 110 full autonomous seated cycles across both floors
  for (let tick = 0; tick < 36000 && seatedCycles < 115; tick++) {
    // Accelerate activity timer slightly once seated so cycles rotate quickly while keeping realistic walking & transitions
    for (const ch of OfficeCharacters.list()) {
      if (ch.animState === OfficeCharacters.STATES.SEATED_IDLE && ch.activityTimer > 4) {
        ch.activityTimer = 4;
      }
    }
    OfficeCharacters.update(0.1, map, true, accounts, glance, {}, new Set(), new Set(), true);

    for (const ch of OfficeCharacters.list()) {
      const prev = prevStates.get(ch.id);
      if (prev !== 'seated_idle' && ch.animState === 'seated_idle') {
        seatedCycles++;
        const fid = ch.seatTarget?.furnitureId;
        if (fid) visitedSeats.add(fid);
        if (fid === 'tvPurple' || fid === 'tvGreen') tvVisits++;
      }
      prevStates.set(ch.id, ch.animState);

      const pose = OfficeSprites.evaluateAnimation(ch, tick * 0.1, true);
      const isSeatedDraw = Boolean(
        pose.seated
        || (pose.isV7 && OfficeSeating.isSeatedClip(pose.v7Clip, 'v7'))
        || (pose.isV6 && OfficeSeating.isSeatedClip(ch.v6Clip, 'v6')),
      );

      if (isSeatedDraw && ch.seatTarget?.kind !== 'desk') {
        const v = OfficeSeating.validateSeatedRender(ch, {
          renderX: ch.renderX ?? ch.wx,
          renderY: ch.renderY ?? ch.wy,
          engine: pose.isV7 ? 'v7' : pose.isV6 ? 'v6' : 'v4',
          clipName: pose.isV7 ? pose.v7Clip : pose.isV6 ? ch.v6Clip : pose.clipName,
        });
        if (!v.ok) floorViolations++;
        if (ch.animState === 'seated_idle') {
          assert.equal(ch.seatPhase, OfficeSeating.SEAT_PHASES.SEATED_ACTIVITY);
          const dist = Math.hypot((ch.renderX ?? ch.wx) - ch.seatTarget.hipX, (ch.renderY ?? ch.wy) - ch.seatTarget.hipY);
          assert.ok(dist <= 1.5, `Agent ${ch.id} seated off-hip by ${dist.toFixed(2)}px at ${ch.seatTarget.furnitureId}`);
          // Navigation position MUST stay separated at safe walkable floor point
          assert.equal(ch.navX, ch.seatTarget.exitX ?? ch.seatTarget.approachX);
          assert.equal(ch.navY, ch.seatTarget.exitY ?? ch.seatTarget.approachY);
          // TV bean bags MUST NEVER render V6 front-facing clips
          if (ch.seatTarget.furnitureId === 'tvPurple' || ch.seatTarget.furnitureId === 'tvGreen') {
            assert.equal(pose.isV6, undefined);
            assert.equal(pose.isV7, true);
            assert.ok(OfficeSeating.TV_ALLOWED_V7_CLIPS.has(pose.v7Clip), `Invalid TV clip: ${pose.v7Clip}`);
          }
        }
      }
    }
  }

  assert.ok(seatedCycles >= 100, `Expected >= 100 seated cycles, got ${seatedCycles}`);
  assert.equal(floorViolations, 0, 'Must have ZERO floor-sitting violations across 100+ cycles');
  assert.ok(visitedSeats.size >= 14, `Expected broad seat variety across both floors, visited ${visitedSeats.size}`);
  assert.ok(tvVisits >= 1, `Expected TV bean bag visits in 100+ cycles, got ${tvVisits}`);
});

test('Edge cases: stale localStorage calibration discarded, TV race single owner, sprite failure standing fallback, zoom invariance & renderer draw gate', () => {
  // 1. Stale pre-V7.2 localStorage calibration trying to drag tvPurple onto the floor MUST be discarded!
  const corruptedStorage = {
    mw_office_v7_seats_v1: JSON.stringify({
      tvPurple: { hipX: 1344, hipY: 360, approachX: 1344, approachY: 360 },
    }),
  };
  const rt = loadFullOfficeRuntime({ storage: corruptedStorage });
  const map = rt.OfficeMap.build();
  const tvPurple = map.activities.find((a) => a.furnitureId === 'tvPurple');
  assert.equal(tvPurple.hipX, 1384, 'Corrupted pre-V7.2 tvPurple hipX must be rejected');
  assert.equal(tvPurple.hipY, 289, 'Corrupted pre-V7.2 tvPurple hipY must be rejected');

  // 2. Two characters racing for tvPurple -> strictly single owner
  const mgr = rt.OfficeSeating.getManager(map);
  const c1 = mgr.reserve('nara', ['tvPurple'], () => true);
  const c2 = mgr.reserve('kiro', ['tvPurple'], () => true);
  assert.ok(c1 && c1.name === 'tvPurple');
  assert.equal(c2, null);
  assert.equal(mgr.beginSit(c1, { id: 'nara', floor: 2, ready: true, x: tvPurple.approachX, y: tvPurple.approachY }), true);

  // 3. Zoom 94%, 107%, 150%, 180% must NEVER alter world render/hip/nav positions
  const accounts = [{ id: 'nara', alias: 'Nara', logged_in: true, character: { sprite_id: 'agent-05-nina' } }];
  rt.OfficeCharacters.sync(accounts, map, { nara: { working: false, approvals: [] } }, {}, new Set(), new Set());
  const nara = rt.OfficeCharacters.get('nara');
  nara.floorId = 'floor-2';
  nara.seatClaim = c1;
  nara.seatTarget = {
    kind: 'activity',
    id: tvPurple.id,
    furnitureId: 'tvPurple',
    floorId: 'floor-2',
    facing: 'up',
    seatFacing: 'back',
    approachX: tvPurple.approachX,
    approachY: tvPurple.approachY,
    exitX: tvPurple.exitX,
    exitY: tvPurple.exitY,
    hipX: 1384,
    hipY: 289,
    seatX: 1384,
    seatY: 289,
    chairForeground: false,
    clipSeated: false,
  };
  nara.seatPhase = rt.OfficeSeating.SEAT_PHASES.SEATED_ACTIVITY;
  nara.animState = rt.OfficeCharacters.STATES.SEATED_IDLE;
  nara.sitProgress = 1;
  nara.navX = tvPurple.approachX;
  nara.navY = tvPurple.approachY;
  nara.renderX = 1384;
  nara.renderY = 289;
  nara.wx = 1384;
  nara.wy = 289;
  nara.v7Clip = 'watchTV';

  const v7Calls = [];
  const origDraw = rt.OfficeV7.draw;
  rt.OfficeV7.draw = (ctx, m, pages, key, elapsed, x, y, scale, flip) => {
    v7Calls.push({ key, x, y });
    return origDraw(ctx, m, pages, key, elapsed, x, y, scale, flip);
  };
  const dummyCtx = new Proxy({
    measureText: () => ({ width: 40 }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (o, k) => o[k] || (() => {}) });
  const renderer = rt.OfficeRenderer.create({
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 1440, height: 900 }),
    getContext: () => dummyCtx,
  });

  for (const zoom of [0.94, 1.07, 1.5, 1.8]) {
    renderer.setZoom(zoom, map);
    renderer.render(map, [nara], { motionEnabled: true, debugSeating: true });
    assert.equal(nara.renderX, 1384);
    assert.equal(nara.renderY, 289);
    assert.equal(nara.navX, tvPurple.approachX);
    assert.equal(nara.navY, tvPurple.approachY);
    const lastDraw = v7Calls[v7Calls.length - 1];
    assert.equal(lastDraw.key, 'watchTV');
    assert.equal(lastDraw.x, 1384);
    assert.equal(lastDraw.y, 289);
  }

  // 4. Final renderer draw gate: if Nara's claim is revoked, renderer MUST refuse to draw watchTV!
  const beforeRevoke = v7Calls.length;
  mgr.release(c1);
  renderer.render(map, [nara], { motionEnabled: true });
  assert.equal(v7Calls.length, beforeRevoke, 'Renderer must refuse to draw V7 watchTV after claim release');

  // 5. Sprite load failure (imagesComplete = false) -> NEVER render seated V7/V6, always standing V4!
  const brokenRt = loadFullOfficeRuntime({ imagesComplete: false });
  const brokenMap = brokenRt.OfficeMap.build();
  const brokenMgr = brokenRt.OfficeSeating.getManager(brokenMap);
  const bc = brokenMgr.reserve('nara', ['tvPurple'], () => true);
  const failedPose = brokenRt.OfficeSprites.evaluateAnimation({
    id: 'nara',
    spriteId: 'agent-05-nina',
    status: 'ready',
    animState: 'seated_idle',
    seatPhase: 'SEATED_ACTIVITY',
    dir: 'up',
    floorId: 'floor-2',
    sitProgress: 1,
    seatClaim: bc,
    seatTarget: nara.seatTarget,
    v7Clip: 'watchTV',
    v7ElapsedMs: 100,
    v6Clip: 'relax',
  }, 0, true);
  assert.equal(Boolean(failedPose.isV7), false);
  assert.equal(Boolean(failedPose.isV6), false);
  assert.equal(failedPose.seated, false);
  assert.equal(failedPose.clipName, 'idle_up');
});

test('Seat-Debug corridor reproduction: forced V6 read/relax/phone/coffee/yawn/game in corridor NEVER draws seated sprite; verified sofa read & corridor standing socialize work cleanly', () => {
  const rt = loadFullOfficeRuntime();
  const map = rt.OfficeMap.build();
  const mgr = rt.OfficeSeating.getManager(map);

  // Verify V6 manifest version typo was fixed (version === 6)
  const v6Manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'Office-Activity-V6', 'manifest.json'), 'utf8'));
  assert.equal(v6Manifest.version, 6);

  const accounts = [
    { id: 'nara', alias: 'Nara', logged_in: true, character: { sprite_id: 'agent-05-nina' } },
    { id: 'kiro', alias: 'Kiro', logged_in: true, character: { sprite_id: 'agent-01-kai' } },
  ];
  rt.OfficeCharacters.sync(accounts, map, {
    nara: { working: false, approvals: [] },
    kiro: { working: false, approvals: [] },
  }, {}, new Set(), new Set());

  const nara = rt.OfficeCharacters.get('nara');
  const kiro = rt.OfficeCharacters.get('kiro');

  // Force Nara reading & Kiro relaxing right in the lower-left corridor [330, 834] & [365, 834] WITHOUT any seat claim!
  const drawLog = [];
  const dummyCtx = new Proxy({
    measureText: () => ({ width: 40 }),
    createRadialGradient: () => ({ addColorStop() {} }),
    drawImage: (img, sx, sy, sw, sh, dx, dy, dw, dh) => {
      if (sw === 96 && sh === 144) {
        drawLog.push({ src: img?.src || '', sx, sy, sw, sh, dx, dy, dw, dh });
      }
    },
  }, { get: (o, k) => o[k] || (() => {}) });
  const renderer = rt.OfficeRenderer.create({
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 1440, height: 900 }),
    getContext: () => dummyCtx,
  });

  for (const [naraClip, kiroClip] of [['read', 'relax'], ['phone', 'coffee'], ['yawn', 'game']]) {
    drawLog.length = 0;
    nara.floorId = 'floor-1'; nara.wx = 330; nara.wy = 834; nara.navX = 330; nara.navY = 834; nara.renderX = 330; nara.renderY = 834;
    nara.seatTarget = null; nara.seatClaim = null; nara.animState = 'idle'; nara.seatPhase = 'IDLE_STANDING';
    nara.v6Clip = naraClip; nara.v6ElapsedMs = 300;
    kiro.floorId = 'floor-1'; kiro.wx = 365; kiro.wy = 834; kiro.navX = 365; kiro.navY = 834; kiro.renderX = 365; kiro.renderY = 834;
    kiro.seatTarget = null; kiro.seatClaim = null; kiro.animState = 'seated_idle'; kiro.sitProgress = 1; kiro.seatPhase = 'SEATED_ACTIVITY';
    kiro.v6Clip = kiroClip; kiro.v6ElapsedMs = 300;

    renderer.render(map, [nara, kiro], { motionEnabled: true });
    const v6Draws = drawLog.filter((d) => d.src.includes('Office-Activity-V6'));
    assert.equal(v6Draws.length, 0, `Corridor forced ${naraClip}/${kiroClip} must NEVER draw V6 seated sprite`);
    assert.ok(drawLog.length >= 2, 'Both agents must still draw standing V4 spritesheet');
  }

  // Verified sofaA read WITH claim + beginSit MUST draw V6 read cleanly using per-avatar hip offset (108 for Nina)
  const sofaA = map.activities.find((a) => a.furnitureId === 'sofaA');
  const claim = mgr.reserve('nara', ['sofaA'], () => true);
  assert.ok(claim);
  assert.equal(mgr.beginSit(claim, { id: 'nara', floor: 1, ready: true, x: sofaA.approachX, y: sofaA.approachY }), true);
  nara.floorId = 'floor-1';
  nara.seatClaim = claim;
  nara.seatTarget = {
    kind: 'activity', id: sofaA.id, furnitureId: 'sofaA', floorId: 'floor-1',
    facing: 'down', seatFacing: 'front',
    approachX: sofaA.approachX, approachY: sofaA.approachY,
    exitX: sofaA.exitX, exitY: sofaA.exitY,
    hipX: sofaA.hipX, hipY: sofaA.hipY, seatX: sofaA.hipX, seatY: sofaA.hipY,
    chairForeground: false, clipSeated: false,
  };
  nara.navX = sofaA.approachX; nara.navY = sofaA.approachY;
  nara.renderX = sofaA.hipX; nara.renderY = sofaA.hipY;
  nara.wx = sofaA.hipX; nara.wy = sofaA.hipY;
  nara.animState = 'seated_idle'; nara.sitProgress = 1; nara.seatPhase = 'SEATED_ACTIVITY';
  nara.v6Clip = 'read'; nara.v6ElapsedMs = 400; nara.v7Clip = null;

  drawLog.length = 0;
  renderer.render(map, [nara], { motionEnabled: true });
  const sofaV6 = drawLog.filter((d) => d.src.includes('Office-Activity-V6'));
  assert.equal(sofaV6.length, 1, 'Verified sofaA read with beginSit MUST draw V6 read');
  assert.equal(rt.OfficeSeating.getV6HipOffset('agent-05-nina', 'read'), 108);

  // V6 pet clip (standing/crouching next to cat) must NOT be blocked
  nara.seatTarget = null; nara.seatClaim = null; nara.animState = 'idle'; nara.sitProgress = 0;
  nara.seatPhase = 'IDLE_STANDING'; nara.v6Clip = 'pet';
  const petPose = rt.OfficeSprites.evaluateAnimation(nara, 0, true);
  assert.equal(petPose.isV6, true);
  assert.equal(petPose.clipName, 'v6_pet');

  // End-to-end sofaA read_book transition must preserve pendingV6Clip through sitFront and end in v6_read (NOT V4 working!)
  mgr.release(claim);
  rt.OfficeBehavior.release('kiro');
  assert.equal(rt.OfficeBehavior.reserve('kiro', sofaA.id), true);
  kiro.seatClaim = rt.OfficeBehavior.getSeatClaim('kiro');
  kiro.floorId = 'floor-1'; kiro.wx = sofaA.approachX; kiro.wy = sofaA.approachY;
  kiro.navX = sofaA.approachX; kiro.navY = sofaA.approachY;
  kiro.idlePlan = { kind: 'object', activityType: 'read_book', object: sofaA, seatClaim: kiro.seatClaim, durationSec: 60 };
  kiro.activityTimer = 60;
  kiro.waypoints = [{ x: sofaA.approachX, y: sofaA.approachY, floorId: 'floor-1', onStairs: false }];
  kiro.waypointIndex = 0; kiro.animState = 'walk';
  for (let i = 0; i < 30; i++) {
    rt.OfficeCharacters.update(0.06, map, true, accounts, { nara: { working: false, approvals: [] }, kiro: { working: false, approvals: [] } }, {}, new Set(), new Set(), true);
  }
  const sofaEndPose = rt.OfficeSprites.evaluateAnimation(kiro, 0, true);
  assert.equal(kiro.animState, 'seated_idle');
  assert.equal(sofaEndPose.isV6, true, 'sofaA read_book must finish in V6 read, never V4 working');
  assert.equal(sofaEndPose.clipName, 'v6_read');
});
