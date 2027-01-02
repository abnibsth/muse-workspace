const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadOfficeV81() {
  const root = path.join(__dirname, '..', '..', 'web', 'js');
  const code = [
    '../Office-Activity-V6/clock.js',
    '../Office-V7/player.js',
    '../Office-V8.1/glass.js',
    'office-environment.js',
    'office-glass.js',
    'office-recreation.js',
    'office-seating.js',
    'office-map.js',
    'office-sprites.js',
    'office-behavior.js',
    'office-pet.js',
    'office-characters.js',
    'office-renderer.js',
  ].map((file) => fs.readFileSync(path.join(root, file), 'utf8')).join('\n;\n');

  const storage = new Map();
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
    performance: { now: () => 30000 },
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
        this.complete = true;
        this.naturalWidth = 768;
        this.naturalHeight = 1440;
      }
    },
    fetch: () => Promise.resolve({ ok: false }),
    fuel: () => ({ left: 85 }),
    console,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(
    `${code}\nglobalThis.__E = { Glass81, OfficeGlass, OfficeMap, OfficeSeating, OfficeBehavior, OfficeCharacters, OfficePet, OfficeSprites, OfficeRenderer };`,
    sandbox,
  );
  return sandbox.__E;
}

test('V8.1 production assets, Rust embedding, sw.js cache, and mulai.cmd exclude demo files', () => {
  const assetsRs = fs.readFileSync(path.join(__dirname, '..', 'src', 'assets.rs'), 'utf8');
  const swJs = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'sw.js'), 'utf8');
  const mulaiCmd = fs.readFileSync(path.join(__dirname, '..', '..', 'mulai.cmd'), 'utf8');

  assert.ok(assetsRs.includes('../../web/Office-V8.1/glass.js'));
  assert.ok(assetsRs.includes('../../web/js/office-glass.js'));
  assert.equal(assetsRs.includes('Office-V8.1/scene.js'), false, 'demo scene.js must NEVER be embedded');
  assert.equal(assetsRs.includes('Office-V8.1/demo/'), false, 'demo assets must NEVER be embedded');

  const expectedLayers = [
    'leaf-1', 'leaf1',
    'meeting-foot', 'meeting-north', 'meeting-south',
    'studio-foot', 'studio-north', 'studio-south',
    'focus-foot', 'focus-north', 'focus-south',
  ];
  for (const key of expectedLayers) {
    assert.ok(assetsRs.includes(`/Office-V8.1/layers/${key}.png`), `Missing Rust asset: ${key}.png`);
    assert.ok(swJs.includes(`/Office-V8.1/layers/${key}.png`), `Missing SW cache entry: ${key}.png`);
    assert.ok(fs.existsSync(path.join(__dirname, '..', '..', 'web', 'Office-V8.1', 'layers', `${key}.png`)));
  }

  assert.ok(mulaiCmd.includes('target\\crystal\\debug\\muse-workspace.exe'), 'mulai.cmd must run target/crystal build');
  assert.ok(mulaiCmd.includes('MUSE_WORKSPACE_DIR'), 'mulai.cmd must preserve MUSE_WORKSPACE_DIR=.data');
});

test('V8.1 swept collision, dynamic glass transparency stays solid, and all desks/activities route through portals', () => {
  const { OfficeGlass, OfficeMap } = loadOfficeV81();
  OfficeGlass.reset();
  const map = OfficeMap.build();

  // Closed door & glass walls must block swept diagonal movement even when glass fades visually
  const meeting = OfficeGlass.getRoom('meeting');
  const studio = OfficeGlass.getRoom('studio');
  const focus = OfficeGlass.getRoom('focus');
  assert.ok(meeting && studio && focus);

  // Diagonal fast sweep across north meeting glass wall must be blocked
  assert.equal(OfficeGlass.canMove(1, [120, 700], [180, 780], 6), false);
  // Closed door threshold must block crossing
  assert.equal(OfficeGlass.canMove(1, [224, 721], [224, 755], 6), false);
  assert.equal(OfficeGlass.canMove(1, [1166, 749], [1166, 715], 6), false);
  assert.equal(OfficeGlass.canMove(2, [1210, 357], [1210, 323], 6), false);

  // Even when an agent stands near the glass so fade/rear drops visually, glass walls remain 100% solid!
  for (let i = 0; i < 60; i++) {
    OfficeGlass.tick([{ id: 'near', floorId: 'floor-1', wx: 150, wy: 710, animState: 'idle' }], null, 1 / 60);
  }
  const st = OfficeGlass.getState();
  assert.ok(st.meeting.rear < 0.8, 'glass north layer should fade smoothly when agent stands behind it');
  assert.equal(OfficeGlass.canMove(1, [150, 710], [150, 770], 6), false, 'faded glass must remain solid');

  // Every desk (including D6..D8 in Studio & D9..D10 in Focus) & every activity must have valid portal-aware round-trip paths
  const atrium = { x: 836, y: 760 };
  for (const d of map.desks) {
    const pIn = OfficeMap.findMultiFloorPath(map, atrium, { x: d.chairX, y: d.approachWorldY }, 'floor-1', d.floorId, null, { x: d.approachCellX, y: d.approachCellY });
    assert.ok(pIn && pIn.length > 0, `Desk ${d.label} must be reachable`);
    if (d.index >= 6 && d.index <= 8) {
      assert.ok(pIn.some((w) => w.doorPortal === 'studio' && w.doorStage === 'threshold'), `Studio desk ${d.label} must route through studio door`);
    }
    if (d.index >= 9) {
      assert.ok(pIn.some((w) => w.doorPortal === 'focus' && w.doorStage === 'threshold'), `Focus desk ${d.label} must route through focus door`);
    }
  }
  for (const id of ['meeting_chair_n', 'meeting_chair_sw', 'meeting_chair_se']) {
    const act = map.activities.find((a) => a.id === id);
    const pIn = OfficeMap.findMultiFloorPath(map, atrium, { x: act.approachX, y: act.approachY }, 'floor-1', 'floor-1', null, { x: act.approachCellX, y: act.approachCellY });
    assert.ok(pIn && pIn.some((w) => w.doorPortal === 'meeting' && w.doorStage === 'threshold'), `${id} must route through meeting north door`);
    const pOut = OfficeMap.findMultiFloorPath(map, { x: act.approachX, y: act.approachY }, atrium, 'floor-1', 'floor-1');
    assert.ok(pOut && pOut.some((w) => w.doorPortal === 'meeting' && w.doorStage === 'threshold'), `${id} exit must route through meeting north door`);
  }
});

test('V8.1 full flow: Kiro & Nara enter Meeting Room through automatic door, sit on different seats, exit with priority queue, and cat respects door sensor', () => {
  const { OfficeGlass, OfficeMap, OfficeBehavior, OfficeCharacters, OfficePet } = loadOfficeV81();
  OfficeGlass.reset();
  OfficeBehavior.resetAll();
  const map = OfficeMap.build();

  const accounts = [
    { id: 'kiro', alias: 'Kiro', logged_in: true, character: { sprite_id: 'agent-01-kai' } },
    { id: 'nara', alias: 'Nara', logged_in: true, character: { sprite_id: 'agent-05-nina' } },
  ];
  const glance = { kiro: { working: false, approvals: [] }, nara: { working: false, approvals: [] } };
  OfficeCharacters.sync(accounts, map, glance, {}, new Set(), new Set());

  const kiro = OfficeCharacters.get('kiro');
  const nara = OfficeCharacters.get('nara');
  const seatN = map.activities.find((a) => a.id === 'meeting_chair_n');
  const seatSW = map.activities.find((a) => a.id === 'meeting_chair_sw');

  // Place Kiro & Nara outside Meeting Room in cafe corridor
  kiro.floorId = 'floor-1'; kiro.wx = 224; kiro.wy = 708; kiro.navX = 224; kiro.navY = 708;
  nara.floorId = 'floor-1'; nara.wx = 276; nara.wy = 708; nara.navX = 276; nara.navY = 708;

  // Route Kiro to meeting_chair_n and Nara to meeting_chair_sw
  assert.equal(OfficeBehavior.reserve('kiro', seatN.id), true);
  assert.equal(OfficeBehavior.reserve('nara', seatSW.id), true);
  kiro.seatClaim = OfficeBehavior.getSeatClaim('kiro');
  nara.seatClaim = OfficeBehavior.getSeatClaim('nara');
  kiro.idlePlan = { kind: 'object', activityType: seatN.activityType, object: seatN, seatClaim: kiro.seatClaim, durationSec: 90, cooldownSec: 30 };
  nara.idlePlan = { kind: 'object', activityType: seatSW.activityType, object: seatSW, seatClaim: nara.seatClaim, durationSec: 90, cooldownSec: 30 };
  kiro.activityTimer = 90;
  nara.activityTimer = 90;
  kiro.waypoints = OfficeMap.findMultiFloorPath(map, { x: kiro.wx, y: kiro.wy }, { x: seatN.approachX, y: seatN.approachY }, 'floor-1', 'floor-1');
  nara.waypoints = OfficeMap.findMultiFloorPath(map, { x: nara.wx, y: nara.wy }, { x: seatSW.approachX, y: seatSW.approachY }, 'floor-1', 'floor-1');
  kiro.waypointIndex = 0; nara.waypointIndex = 0;
  kiro.animState = 'walk'; nara.animState = 'walk';

  let sawDoorOpening = false;
  for (let i = 0; i < 420; i++) {
    const prevK = [kiro.wx, kiro.wy];
    const prevN = [nara.wx, nara.wy];
    OfficeCharacters.update(1 / 30, map, true, accounts, glance, {}, new Set(), new Set(), true);
    if (OfficeGlass.doorOpenPct('meeting') > 10 && OfficeGlass.doorOpenPct('meeting') < 100) sawDoorOpening = true;
    // Verify neither agent EVER crossed the north glass wall outside x=192..256!
    if ((prevK[1] < 738) !== (kiro.wy < 738)) assert.ok(Math.abs(kiro.wx - 224) <= 8, `Kiro crossed meeting wall off-gate at x=${kiro.wx}`);
    if ((prevN[1] < 738) !== (nara.wy < 738)) assert.ok(Math.abs(nara.wx - 224) <= 8, `Nara crossed meeting wall off-gate at x=${nara.wx}`);
    if (kiro.animState === 'seated_idle' && nara.animState === 'seated_idle') break;
  }

  assert.equal(sawDoorOpening, true, 'Meeting door must open smoothly');
  assert.equal(kiro.animState, 'seated_idle');
  assert.equal(nara.animState, 'seated_idle');
  assert.equal(kiro.seatTarget.furnitureId, 'meeting_chair_n');
  assert.equal(nara.seatTarget.furnitureId, 'meeting_chair_sw');

  // Verify Meeting Room V9 readiness API reports exact occupancy & seat availability
  const roomStatus = OfficeGlass.getRoomStatus('meeting', OfficeCharacters.list(), map);
  assert.equal(roomStatus.roomId, 'meeting');
  assert.equal(roomStatus.occupancy.length, 2);
  assert.deepEqual(Array.from(roomStatus.availableSeats), ['meeting_chair_se']);
  assert.equal(roomStatus.available, true);

  // Verify FIFO queue prioritizes EXIT ('out') over ENTRY ('in')
  OfficeGlass.releaseDoorPass('meeting', 'kiro');
  OfficeGlass.releaseDoorPass('meeting', 'nara');
  OfficeGlass.requestDoorPass('meeting', 'entering-agent', 'in');
  OfficeGlass.requestDoorPass('meeting', 'exiting-agent', 'out');
  const qStatus = OfficeGlass.getRoomStatus('meeting', OfficeCharacters.list(), map);
  assert.deepEqual(Array.from(qStatus.exitQueue), ['exiting-agent']);
  assert.deepEqual(Array.from(qStatus.entryQueue), ['entering-agent']);
  // Open door fully and verify exiting-agent gets first pass before entering-agent
  for (let i = 0; i < 40; i++) OfficeGlass.tick([{ id: 'exiting-agent', floorId: 'floor-1', wx: 224, wy: 748, doorIntent: 'meeting' }], null, 1 / 30);
  assert.equal(OfficeGlass.canCrossDoor('meeting', 'entering-agent', 6), false, 'Entering agent must yield to exiting agent');
  assert.equal(OfficeGlass.canCrossDoor('meeting', 'exiting-agent', 6), true, 'Exiting agent must get priority');
  OfficeGlass.releaseDoorPass('meeting', 'exiting-agent');
  OfficeGlass.releaseDoorPass('meeting', 'entering-agent');

  // Verify sensor keeps door open when an agent stands in doorway threshold, and closes once clear
  for (let i = 0; i < 90; i++) {
    OfficeGlass.tick([{ id: 'stopper', floorId: 'floor-1', wx: 224, wy: 738, doorIntent: null }], null, 1 / 30);
  }
  assert.ok(OfficeGlass.doorOpenPct('meeting') >= 95, 'Door must stay open while character stands in threshold');
  for (let i = 0; i < 120; i++) {
    OfficeGlass.tick([], null, 1 / 30);
  }
  assert.equal(OfficeGlass.doorOpenPct('meeting'), 0, 'Door must close smoothly after doorway is clear');

  // Verify Office Cat triggers door sensor & walks through meeting door without wall clipping
  const env = { motion: true, prefs: { petEnabled: true, speed: 1, petActivity: 1 } };
  OfficePet.update(0.016, map, [], env);
  OfficePet.placeAt(224, 716, 'floor-1');
  assert.equal(OfficePet.walkTo(map, { x: 224, y: 762 }, 'floor-1', 'sit'), true);
  for (let i = 0; i < 160; i++) {
    const curPet = OfficePet.getEntity();
    OfficeGlass.tick([], curPet, 1 / 30);
    OfficePet.update(1 / 30, map, [], env);
    if (OfficePet.getEntity().state !== 'walk') break;
  }
  const finalPet = OfficePet.getEntity();
  assert.ok(finalPet.wy >= 755, `Cat should cleanly pass through meeting door (ended y=${finalPet.wy})`);

  // Verify Muse work preemption while Kiro is inside Meeting Room cleanly stands up, exits through door, and reaches Desk 0!
  glance.kiro = { working: true, approvals: [] };
  for (let i = 0; i < 420 && kiro.animState !== 'working'; i++) {
    OfficeCharacters.update(1 / 30, map, true, accounts, glance, {}, new Set(), new Set(), true);
  }
  assert.equal(kiro.animState, 'working', 'Kiro must exit meeting room through door and reach workstation on Muse task');
  assert.equal(OfficeGlass.roomOfPoint(1, kiro.wx, kiro.wy), null);
});
