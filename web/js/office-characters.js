// --- Virtual AI Office: V4 Character Manager, Two-Floor Continuous Movement, Stair Traffic & Autonomous FSM ---

const OfficeCharacters = (() => {
  const STORAGE_KEY = 'mw_office_v3_chars';
  const COMPLETED_DURATION_MS = 4800;
  const MAX_DELTA_MS = 100; // Clamp saat tab kembali fokus agar tidak teleport.
  const WALK_SPEED_READY = 62; // px/detik pada peta Landscape 1672x941
  const WALK_SPEED_WORKING = 80;
  const WALK_SPEED_OFFLINE = 54;

  const STATES = Object.freeze({
    IDLE: 'idle',
    WALK: 'walk',
    SITTING_DOWN: 'sitting_down',
    WORKING: 'working',
    SEATED_IDLE: 'seated_idle',
    STANDING_UP: 'standing_up',
    OFFLINE: 'offline',
  });

  let localCache = loadLocalCache();
  let simTimeSec = 0;
  const entities = new Map(); // accountId -> CharacterEntity
  const prevStateMeta = new Map(); // accountId -> { status, unreadRev, completedUntil }

  function loadLocalCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function writeLocalCache() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(localCache));
    } catch {
      // Abaikan bila storage penuh.
    }
  }

  function smoothstep(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  // Selaras dengan animation-helper.mjs: beralih arah hanya saat vektor gerak benar-benar berubah.
  function movementDirection(dx, dy, previous = 'down') {
    if (Math.abs(dx) + Math.abs(dy) < 0.0001) return previous;
    if (Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.001) return previous;
    return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
  }

  // Perpindahan posisi lossless sepanjang waypoint dalam satuan piksel peta asli, mendukung kecepatan tangga.
  function advanceAlongPath(position, waypoints, index, deltaMs, speed = 72, stairSpeedMultiplier = 0.65) {
    let { x, y } = position;
    let timeLeftSec = Math.max(0, Math.min(MAX_DELTA_MS, deltaMs)) / 1000;
    let i = index;
    let lastDirection = null;
    let crossedFloor = null;
    let activeOnStairs = false;
    let activeStairDir = null;

    while (i < waypoints.length && timeLeftSec > 0.00001) {
      const p = waypoints[i];
      const segOnStairs = Boolean(p.onStairs);
      const segSpeed = segOnStairs ? speed * stairSpeedMultiplier : speed;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d < 0.0001) {
        if (p.floorTransition) crossedFloor = p.floorTransition;
        i++;
        continue;
      }
      const maxDist = timeLeftSec * segSpeed;
      const step = Math.min(d, maxDist);
      lastDirection = { dx, dy };
      activeOnStairs = segOnStairs;
      activeStairDir = p.stairDir || null;
      x += (dx * step) / d;
      y += (dy * step) / d;
      timeLeftSec -= step / Math.max(1, segSpeed);
      if (step >= d - 0.0001) {
        x = p.x;
        y = p.y;
        if (p.floorTransition) crossedFloor = p.floorTransition;
        i++;
      }
    }

    const nextWp = waypoints[i] || null;
    const onStairs = i < waypoints.length ? Boolean(activeOnStairs || nextWp?.onStairs) : false;
    const stairDir = onStairs ? (activeStairDir || nextWp?.stairDir || null) : null;

    return {
      x,
      y,
      index: i,
      arrived: i >= waypoints.length,
      lastDirection,
      crossedFloor,
      onStairs,
      stairDir,
    };
  }

  function cellToWorld(cellX, cellY, map) {
    const cell = map?.cell || OfficeMap.CELL;
    return OfficeMap.cellToWorld(cellX, cellY, cell);
  }

  function syncGridFromWorld(ch, map) {
    const cell = map?.cell || OfficeMap.CELL;
    ch.tx = ch.wx / cell - 0.5;
    ch.ty = ch.wy / cell - 0.72;
  }

  function deskApproachWorld(desk, map) {
    const cell = map?.cell || OfficeMap.CELL;
    return {
      x: desk.chairX,
      y: typeof desk.approachWorldY === 'number' ? desk.approachWorldY : (desk.approachY + 0.72) * cell,
    };
  }

  function deskSeatWorld(desk) {
    const scale = OfficeSprites.DISPLAY_SCALE || 0.36;
    // Kalibrasi baseline duduk V4: bahu & tangan mengetik (y=88 pada frame 144) tepat di atas sandaran kursi.
    return {
      x: desk.chairX,
      y: desk.backY + Math.round((138 - 88) * scale),
    };
  }

  function seatDescriptorFromDesk(desk, map) {
    const approach = deskApproachWorld(desk, map);
    const seat = deskSeatWorld(desk);
    return {
      kind: 'desk',
      id: `desk_${desk.index}`,
      deskIndex: desk.index,
      floorId: desk.floorId || 'floor-1',
      facing: desk.facing || 'up',
      approachX: approach.x,
      approachY: approach.y,
      seatX: seat.x,
      seatY: seat.y,
      chairFloor: desk.chairFloor,
      backX: desk.backX,
      backY: desk.backY,
      backW: desk.backW,
      backH: desk.backH,
      chairForeground: true,
      clipSeated: true,
    };
  }

  function seatDescriptorFromActivity(obj) {
    return {
      kind: 'activity',
      id: obj.id,
      furnitureId: obj.furnitureId || obj.id,
      furnitureType: obj.furnitureType || 'chair',
      furnitureGroup: obj.furnitureGroup || null,
      floorId: obj.floorId || 'floor-1',
      facing: obj.facing || 'up',
      seatFacing: obj.seatFacing || (obj.facing === 'down' ? 'front' : obj.facing === 'left' ? 'left' : obj.facing === 'right' ? 'right' : 'back'),
      approachX: obj.approachX,
      approachY: obj.approachY,
      exitX: obj.exitX ?? obj.approachX,
      exitY: obj.exitY ?? obj.approachY,
      hipX: Number.isFinite(obj.hipX) ? obj.hipX : null,
      hipY: Number.isFinite(obj.hipY) ? obj.hipY : null,
      seatX: obj.seatX,
      seatY: obj.seatY,
      chairFloor: obj.chairFloor,
      backX: obj.backX ?? null,
      backY: obj.backY ?? null,
      backW: obj.backW ?? null,
      backH: obj.backH ?? null,
      chairForeground: Boolean(obj.chairForeground),
      clipSeated: Boolean(obj.clipSeated),
      interactionTarget: obj.interactionTarget || null,
    };
  }

  function isV7HipSeat(seat) {
    return Boolean(seat && seat.kind === 'activity' && Number.isFinite(seat.hipX) && Number.isFinite(seat.hipY) && !seat.chairForeground);
  }

  function v7TransitionForSeat(seat, standing = false) {
    const f = seat?.seatFacing || 'front';
    if (f === 'back') return { clip: standing ? 'standBack' : 'sitBack', flip: false };
    if (f === 'left') return { clip: standing ? 'standSide' : 'sitSide', flip: true };
    if (f === 'right') return { clip: standing ? 'standSide' : 'sitSide', flip: false };
    return { clip: standing ? 'standFront' : 'sitFront', flip: false };
  }

  function getSpriteId(account) {
    const raw = account?.character?.sprite_id || localCache[account?.id];
    return OfficeSprites.normalizeSpriteId(raw, account?.id);
  }

  async function saveSpriteId(accountId, spriteId) {
    const clean = OfficeSprites.normalizeSpriteId(spriteId, accountId);
    localCache[accountId] = clean;
    writeLocalCache();

    const entity = entities.get(accountId);
    if (entity) {
      entity.spriteId = clean;
      entity.clipPlayer?.setClips(OfficeSprites.getAnimations(clean));
    }

    try {
      const saved = await api('PATCH', `/accounts/${accountId}`, {
        character: { sprite_id: clean },
      });
      put(saved);
    } catch {
      // Tetap tersimpan di localStorage bila offline sementara.
    }
    return clean;
  }

  /**
   * Menentukan status visual agen dari status Muse aktual (read-only, tidak memicu tugas/pesan).
   */
  function computeStatus(acc, glanceMap, unreadMap, busySet, waitingSet, now) {
    const f = acc.logged_in ? fuel(acc.quota) : null;
    const seen = acc.logged_in ? glanceMap[acc.id] : null;
    const unreadEntry = unreadMap[acc.id];
    const meta = prevStateMeta.get(acc.id) || {
      status: null,
      unreadRev: unreadEntry?.revision || null,
      completedUntil: 0,
    };

    let raw = 'ready';
    if (seen?.approvals?.length) raw = 'approval';
    else if (seen?.working) raw = 'working';
    else if (!acc.logged_in || waitingSet.has(acc.id) || (f && f.left <= 0)) raw = 'offline';

    const finishedWorking = meta.status === 'working' && raw === 'ready';
    const gotNewReply = Boolean(
      unreadEntry?.revision && meta.unreadRev && unreadEntry.revision !== meta.unreadRev && raw === 'ready'
    );
    if (finishedWorking || gotNewReply) {
      meta.completedUntil = now + COMPLETED_DURATION_MS;
    }
    if (raw === 'working' || raw === 'approval' || raw === 'offline') {
      meta.completedUntil = 0;
    }

    meta.status = raw;
    if (unreadEntry?.revision) meta.unreadRev = unreadEntry.revision;
    prevStateMeta.set(acc.id, meta);

    if (raw === 'ready' && meta.completedUntil > now) {
      return 'completed';
    }
    return raw;
  }

  function occupiedKeySet(map, excludeId) {
    const set = new Set();
    for (const ch of entities.values()) {
      if (ch.id === excludeId || ch.onStairs) continue;
      set.add(Math.round(ch.ty) * map.cols + Math.round(ch.tx));
    }
    return set;
  }

  function assignDeskIndex(map, fallbackIndex, acc = null) {
    const pref = acc && typeof AgentProfiles !== 'undefined' ? AgentProfiles.behaviorProfile(acc.id) : null;
    if (pref && Number.isInteger(pref.deskIndex) && map.desks.some((d) => d.index === pref.deskIndex)) {
      return pref.deskIndex;
    }
    const used = new Set();
    for (const ch of entities.values()) {
      used.add(ch.deskIndex);
    }
    if (pref && (pref.floorId === 'floor-1' || pref.floorId === 'floor-2')) {
      const floorFree = map.desks.find((d) => d.floorId === pref.floorId && !used.has(d.index));
      if (floorFree) return floorFree.index;
    }
    for (const d of map.desks) {
      if (!used.has(d.index)) return d.index;
    }
    return map.desks[fallbackIndex % map.desks.length].index;
  }

  function getDesk(map, deskIndex) {
    return map.desks[deskIndex % map.desks.length] || map.desks[0];
  }

  function pickRestSpot(map, index) {
    if (!map.restSpots.length) return { x: 23, y: 37, floorId: 'floor-1' };
    return map.restSpots[index % map.restSpots.length];
  }

  function pickWanderSpot(map, ch) {
    const taken = occupiedKeySet(map, ch.id);
    const pool = map.wanderSpots.filter((s) => !taken.has(s.y * map.cols + s.x));
    const list = pool.length ? pool : map.wanderSpots;
    if (!list.length) return { x: Math.round(ch.tx), y: Math.round(ch.ty), floorId: ch.floorId || 'floor-1' };
    const far = list.filter((s) => s.floorId !== ch.floorId || Math.abs(s.x - ch.tx) + Math.abs(s.y - ch.ty) >= 6);
    const source = far.length ? far : list;
    return source[Math.floor(Math.random() * source.length)];
  }

  function setIdleClip(ch) {
    ch.clipPlayer?.setClip(`idle_${ch.dir || 'down'}`);
  }

  function setWalkClip(ch) {
    ch.clipPlayer?.setClip(`walk_${ch.dir || 'down'}`);
  }

  function setAnimState(ch, nextState) {
    if (ch.animState !== nextState) {
      ch.animState = nextState;
      ch.activity = nextState;
      ch.stateTime = 0;
    } else {
      ch.activity = nextState;
    }
  }

  function clearPath(ch) {
    ch.waypoints = [];
    ch.waypointIndex = 0;
    ch.path = [];
    ch.onStairs = false;
    ch.stairDir = null;
  }

  function setWorldWaypoints(ch, waypoints) {
    ch.waypoints = waypoints;
    ch.waypointIndex = 0;
    ch.path = waypoints;
    const first = waypoints[0];
    ch.onStairs = Boolean(first?.onStairs);
    ch.stairDir = first?.stairDir || null;
  }

  function clearV7Activity(ch) {
    ch.v7Clip = null;
    ch.pendingV7Clip = null;
    ch.pendingV7Flip = false;
    ch.v7ElapsedMs = 0;
    ch.v7Flip = false;
  }

  function startV7Clip(ch, clipName, flip = false, restart = false) {
    if (!clipName) return clearV7Activity(ch);
    if (ch.v7Clip === clipName && ch.v7Flip === Boolean(flip) && !restart) return;
    ch.v7Clip = clipName;
    ch.v7Flip = Boolean(flip);
    const clipSpec = typeof OfficeSprites !== 'undefined' ? OfficeSprites.getV7Clip?.(clipName) : null;
    const isLoop = clipSpec ? clipSpec.loop !== false : false;
    ch.v7ElapsedMs = (isLoop && !restart) ? Math.floor(Math.random() * 600) : 0;
    if (typeof OfficeSprites !== 'undefined') OfficeSprites.ensureV7Pages?.(ch.spriteId);
  }

  function clearV6Activity(ch) {
    if (ch.v6Clip === 'pet' && typeof OfficePet !== 'undefined') {
      OfficePet.releasePetting?.(ch.id);
    }
    ch.v6Clip = null;
    ch.pendingV6Clip = null;
    ch.v6ElapsedMs = 0;
    ch.v6HoldMs = 0;
    ch.v6FlipX = false;
    ch.petHeartTimer = 0;
  }

  /**
   * Memilih pose V7 directional atau V6 berdasarkan orientasi furniture aktual.
   * DILARANG memainkan pose duduk pada objek tanpa seat anchor valid (tidak boleh duduk di lantai).
   */
  function pickActivityPose(ch, obj) {
    if (ch.status !== 'ready' || !obj) return null;
    const activityType = obj.activityType;
    // 1. Aktivitas berdiri (tidak duduk di lantai!)
    if (!obj.canSit) {
      if (activityType === 'play_arcade') return { engine: 'v7', clip: 'arcade', flip: false };
      if (activityType === 'play_foosball') return { engine: 'v7', clip: 'foosball', flip: false };
      if (activityType === 'pet_cat') return { engine: 'v6', clip: 'pet' };
      return null; // V4 idle directional yang wajar
    }

    // 2. Aktivitas duduk pada furniture terkalibrasi (wajib punya hipX & hipY valid)
    if (!Number.isFinite(obj.hipX) || !Number.isFinite(obj.hipY)) return null;
    const seatFacing = obj.seatFacing || 'front';

    // Arah belakang (menghadap TV / Coffee Bar) -> WAJIB V7 back-facing!
    if (seatFacing === 'back') {
      if (obj.furnitureGroup === 'f2_tv_lounge' || activityType === 'watch_tv' || activityType === 'play_console') {
        if (activityType === 'play_console') return { engine: 'v7', clip: 'controller', flip: false };
        return { engine: 'v7', clip: Math.random() < 0.32 ? 'recline' : 'watchTV', flip: false };
      }
      if (activityType === 'bar_coffee') return { engine: 'v7', clip: 'barCoffee', flip: false };
      return null; // Kursi meeting belakang memakai pose duduk V4
    }

    // Arah samping (kursi rotan, armchair samping, bean bag game Lantai 1) -> V7 side-facing!
    if (seatFacing === 'left' || seatFacing === 'right') {
      const flip = seatFacing === 'left';
      if (ch.carryingCoffee || activityType === 'bar_coffee') return { engine: 'v7', clip: 'sipSide', flip };
      return { engine: 'v7', clip: 'loungeSide', flip };
    }

    // Arah depan (sofa Lantai 1 & 2) -> V6 read/phone/yawn/coffee/relax atau V7 loungeFront (hip-aligned!)
    const hour = new Date().getHours();
    const tiredHours = hour >= 19 || hour < 6;
    if (ch.carryingCoffee || activityType === 'bar_coffee') return { engine: 'v6', clip: 'coffee' };
    if (activityType === 'read_book') return { engine: 'v6', clip: 'read' };
    const r = Math.random();
    if (r < (tiredHours ? 0.22 : 0.12)) return { engine: 'v6', clip: 'yawn' };
    if (r < 0.50) return { engine: 'v6', clip: 'phone' };
    if (r < 0.74) return { engine: 'v7', clip: 'loungeFront', flip: false };
    return { engine: 'v6', clip: 'relax' };
  }

  function startV6Clip(ch, clipName) {
    if (!clipName) return clearV6Activity(ch);
    clearV7Activity(ch);
    if (ch.v6Clip === clipName) return; // Idempotent: jangan reset jam animasi saat polling!
    ch.v6Clip = clipName;
    const isLoop = clipName !== 'yawn';
    ch.v6ElapsedMs = isLoop ? Math.floor(Math.random() * 900) : 0;
    ch.v6HoldMs = 0;
    ch.v6FlipX = false;
    ch.petHeartTimer = 0;
    if (typeof OfficeSprites !== 'undefined') OfficeSprites.ensureV6Atlas?.(ch.spriteId);
  }

  function clearIdlePlan(ch, markCooldown = false) {
    clearV6Activity(ch);
    clearV7Activity(ch);
    ch.carryingCoffee = false;
    if (ch.idlePlan?.activityType === 'pet_cat' && typeof OfficePet !== 'undefined') {
      OfficePet.releasePetting?.(ch.id);
    }
    if (markCooldown && ch.idlePlan && typeof OfficeBehavior !== 'undefined') {
      ch.lastActivityType = ch.idlePlan.activityType;
      OfficeBehavior.markCooldown(ch.id, ch.idlePlan.activityType, simTimeSec, ch.idlePlan.cooldownSec || 26);
    }
    if (typeof OfficeBehavior !== 'undefined') {
      OfficeBehavior.release(ch.id);
    }
    ch.idlePlan = null;
    ch.activityTimer = 0;
  }

  function applySeatPosition(ch, seat, map) {
    const e = smoothstep(ch.sitProgress);
    const targetX = Number.isFinite(seat.hipX) ? seat.hipX : seat.seatX;
    const targetY = Number.isFinite(seat.hipY) ? seat.hipY : seat.seatY;
    const baseX = ch.animState === STATES.STANDING_UP ? (seat.exitX ?? seat.approachX) : seat.approachX;
    const baseY = ch.animState === STATES.STANDING_UP ? (seat.exitY ?? seat.approachY) : seat.approachY;
    ch.wx = baseX + (targetX - baseX) * e;
    ch.wy = baseY + (targetY - baseY) * e;
    if (seat.floorId) ch.floorId = seat.floorId;
    syncGridFromWorld(ch, map);
  }

  function startSittingDown(ch, seat, map) {
    clearPath(ch);
    clearV6Activity(ch);
    ch.seatTarget = seat;
    ch.dir = seat.facing || 'up';
    setAnimState(ch, STATES.SITTING_DOWN);
    if (isV7HipSeat(seat)) {
      const tr = v7TransitionForSeat(seat, false);
      startV7Clip(ch, tr.clip, tr.flip, true);
    } else {
      clearV7Activity(ch);
      ch.clipPlayer?.setClip('sit_down');
    }
    applySeatPosition(ch, seat, map);
  }

  function finishSittingDown(ch, seat, map) {
    clearPath(ch);
    ch.seatTarget = seat;
    ch.sitProgress = 1;
    ch.wx = Number.isFinite(seat.hipX) ? seat.hipX : seat.seatX;
    ch.wy = Number.isFinite(seat.hipY) ? seat.hipY : seat.seatY;
    if (seat.floorId) ch.floorId = seat.floorId;
    syncGridFromWorld(ch, map);
    ch.dir = seat.facing || 'up';
    if (seat.kind === 'desk') {
      clearV7Activity(ch);
      clearV6Activity(ch);
      setAnimState(ch, STATES.WORKING);
      ch.clipPlayer?.setClip('working');
    } else {
      setAnimState(ch, STATES.SEATED_IDLE);
      ch.clipPlayer?.setClip('working');
      ch.carryingCoffee = false;
      if (ch.status === 'ready') {
        if (ch.pendingV7Clip) {
          const clip = ch.pendingV7Clip;
          const flip = ch.pendingV7Flip;
          ch.pendingV7Clip = null;
          ch.pendingV7Flip = false;
          clearV6Activity(ch);
          startV7Clip(ch, clip, flip, false);
        } else if (ch.pendingV6Clip) {
          const clip = ch.pendingV6Clip;
          ch.pendingV6Clip = null;
          clearV7Activity(ch);
          startV6Clip(ch, clip);
        } else {
          clearV7Activity(ch);
        }
      } else {
        clearV7Activity(ch);
        clearV6Activity(ch);
      }
    }
  }

  function startStandingUp(ch, seat) {
    clearPath(ch);
    clearV6Activity(ch);
    ch.seatTarget = seat;
    ch.dir = seat.facing || 'up';
    setAnimState(ch, STATES.STANDING_UP);
    if (isV7HipSeat(seat)) {
      const tr = v7TransitionForSeat(seat, true);
      startV7Clip(ch, tr.clip, tr.flip, true);
    } else {
      clearV7Activity(ch);
      ch.clipPlayer?.setClip('stand_up');
    }
  }

  /**
   * Jika status berubah saat agen berada di tengah tangga, selesaikan jalur tangga secara aman
   * menuju landing tujuan terlebih dulu sebelum reroute — tanpa teleport atau menembus pagar.
   */
  function deferMidStairReroute(ch, map) {
    ch.pendingReroute = true;
    const currentExitFloor = ch.stairDir === 'up' ? 'floor-2' : 'floor-1';
    // Pertahankan jalur tangga yang tersisa sampai landing tujuan agar gerakan kontinu dan bebas jitter.
    const remaining = [];
    for (let i = ch.waypointIndex; i < ch.waypoints.length; i++) {
      const wp = ch.waypoints[i];
      remaining.push(wp);
      if (wp.floorTransition) break;
    }
    if (remaining.length > 0 && remaining[remaining.length - 1].floorTransition) {
      ch.waypoints = remaining;
      ch.waypointIndex = 0;
      ch.path = remaining;
    } else {
      const exitPath = OfficeMap.buildStairExitPath(map, ch.wx, ch.wy, currentExitFloor);
      setWorldWaypoints(ch, exitPath);
    }
    ch.onStairs = true;
    ch.stairDir = currentExitFloor === 'floor-2' ? 'up' : 'down';
    setAnimState(ch, STATES.WALK);
    const nextWp = ch.waypoints[ch.waypointIndex];
    if (nextWp) ch.dir = movementDirection(nextWp.x - ch.wx, nextWp.y - ch.wy, ch.dir);
    setWalkClip(ch);
  }

  function pickMeetingSeat(map, ch) {
    const seats = (map?.activities || []).filter((a) => a.activityType === 'meeting_sit');
    if (!seats.length) return null;
    const obj = seats[(ch.orderIndex || 0) % seats.length];
    return seatDescriptorFromActivity(obj);
  }

  function routeToMeeting(ch, map) {
    const seat = pickMeetingSeat(map, ch);
    if (!seat) return false;
    ch.seatTarget = seat;
    if (ch.floorId === seat.floorId && Math.hypot(ch.wx - seat.seatX, ch.wy - seat.seatY) <= 10 && ch.sitProgress > 0.5) {
      setAnimState(ch, STATES.SEATED_IDLE);
      ch.dir = seat.facing;
      return true;
    }
    if (ch.floorId === seat.floorId && Math.hypot(ch.wx - seat.approachX, ch.wy - seat.approachY) <= 10) {
      startSittingDown(ch, seat, map);
      return true;
    }
    const targetCell = OfficeMap.worldToCell(seat.approachX, seat.approachY, map.cell);
    const wp = OfficeMap.findMultiFloorPath(
      map,
      { x: ch.wx, y: ch.wy },
      { x: seat.approachX, y: seat.approachY },
      ch.floorId,
      seat.floorId,
      null,
      targetCell,
    );
    if (wp && wp.length) {
      setWorldWaypoints(ch, wp);
      setAnimState(ch, STATES.WALK);
      return true;
    }
    return false;
  }

  function routeToDesk(ch, map) {
    if (ch.onStairs) {
      clearIdlePlan(ch, false);
      deferMidStairReroute(ch, map);
      return;
    }

    const desk = getDesk(map, ch.deskIndex);
    const deskSeat = seatDescriptorFromDesk(desk, map);

    // Jika sedang duduk di kursi santai (bar stool / ruang meeting), berdiri halus dulu sebelum ke meja kerja!
    if (ch.seatTarget && ch.seatTarget.kind === 'activity' && ch.sitProgress > 0) {
      clearIdlePlan(ch, false);
      if (ch.animState !== STATES.STANDING_UP) {
        startStandingUp(ch, ch.seatTarget);
      }
      return;
    }

    clearIdlePlan(ch, false);

    // Idempotent: jika sudah duduk atau sedang proses duduk di meja kerja, jangan restart sit_down.
    if ((ch.animState === STATES.WORKING || ch.animState === STATES.SITTING_DOWN) && ch.seatTarget?.kind === 'desk') {
      ch.dir = deskSeat.facing;
      return;
    }
    if (ch.animState === STATES.STANDING_UP && ch.seatTarget?.kind === 'desk') {
      startSittingDown(ch, deskSeat, map);
      return;
    }

    if (ch.floorId === deskSeat.floorId && Math.hypot(ch.wx - deskSeat.approachX, ch.wy - deskSeat.approachY) <= 6) {
      ch.wx = deskSeat.approachX;
      ch.wy = deskSeat.approachY;
      syncGridFromWorld(ch, map);
      ch.sitProgress = 0;
      startSittingDown(ch, deskSeat, map);
      return;
    }

    const wps = OfficeMap.findMultiFloorPath(
      map,
      { x: ch.wx, y: ch.wy },
      { x: deskSeat.approachX, y: deskSeat.approachY },
      ch.floorId,
      deskSeat.floorId,
      occupiedKeySet(map, ch.id),
      { x: desk.approachCellX, y: desk.approachCellY },
    );

    if (!wps || !wps.length) {
      clearPath(ch);
      setAnimState(ch, STATES.IDLE);
      setIdleClip(ch);
      return;
    }

    ch.seatTarget = deskSeat;
    setWorldWaypoints(ch, wps);
    setAnimState(ch, STATES.WALK);
    const first = ch.waypoints[0];
    if (first) ch.dir = movementDirection(first.x - ch.wx, first.y - ch.wy, ch.dir);
    setWalkClip(ch);
  }

  function routeToRest(ch, map) {
    if (ch.onStairs) {
      clearIdlePlan(ch, false);
      deferMidStairReroute(ch, map);
      return;
    }

    clearIdlePlan(ch, false);
    const rest = pickRestSpot(map, ch.orderIndex);
    const restFloor = rest.floorId || 'floor-1';
    const restWorld = cellToWorld(rest.x, rest.y, map);
    if (ch.floorId === restFloor && Math.hypot(ch.wx - restWorld.x, ch.wy - restWorld.y) <= 8) {
      clearPath(ch);
      ch.wx = restWorld.x;
      ch.wy = restWorld.y;
      syncGridFromWorld(ch, map);
      setAnimState(ch, STATES.OFFLINE);
      setIdleClip(ch);
      return;
    }

    const wps = OfficeMap.findMultiFloorPath(
      map,
      { x: ch.wx, y: ch.wy },
      restWorld,
      ch.floorId,
      restFloor,
      occupiedKeySet(map, ch.id),
      { x: rest.x, y: rest.y },
    );
    if (wps && wps.length > 0) {
      setWorldWaypoints(ch, wps);
      setAnimState(ch, STATES.WALK);
      const first = ch.waypoints[0];
      if (first) ch.dir = movementDirection(first.x - ch.wx, first.y - ch.wy, ch.dir);
      setWalkClip(ch);
    } else {
      clearPath(ch);
      setAnimState(ch, STATES.OFFLINE);
      setIdleClip(ch);
    }
  }

  function startAutonomousActivity(ch, map, explicitPlan = null) {
    if (ch.onStairs || typeof OfficeBehavior === 'undefined') return false;
    const plan = explicitPlan || OfficeBehavior.pickNextPlan(ch, map, list(), simTimeSec);
    if (!plan) return false;

    if (plan.kind === 'stroll') {
      const dest = pickWanderSpot(map, ch);
      const destFloor = dest.floorId || OfficeMap.floorIdForY(dest.y * map.cell);
      const destWorld = cellToWorld(dest.x, dest.y, map);
      const wps = OfficeMap.findMultiFloorPath(
        map,
        { x: ch.wx, y: ch.wy },
        destWorld,
        ch.floorId,
        destFloor,
        occupiedKeySet(map, ch.id),
        { x: dest.x, y: dest.y },
      );
      if (!wps || !wps.length) {
        ch.idleTimer = 3.5 + Math.random() * 3;
        return false;
      }
      ch.idlePlan = plan;
      ch.activityTimer = plan.durationSec;
      setWorldWaypoints(ch, wps);
      setAnimState(ch, STATES.WALK);
      const first = ch.waypoints[0];
      if (first) ch.dir = movementDirection(first.x - ch.wx, first.y - ch.wy, ch.dir);
      setWalkClip(ch);
      return true;
    }

    const obj = plan.object;
    if (!obj) return false;
    const objFloor = obj.floorId || 'floor-1';

    if (ch.floorId === objFloor && Math.hypot(ch.wx - obj.approachX, ch.wy - obj.approachY) <= 8) {
      ch.idlePlan = plan;
      ch.activityTimer = plan.durationSec;
      ch.wx = obj.approachX;
      ch.wy = obj.approachY;
      syncGridFromWorld(ch, map);
      const pose = pickActivityPose(ch, obj);
      if (obj.canSit && Number.isFinite(obj.hipX) && Number.isFinite(obj.hipY)) {
        ch.sitProgress = 0;
        if (pose?.engine === 'v7') { ch.pendingV7Clip = pose.clip; ch.pendingV7Flip = Boolean(pose.flip); ch.pendingV6Clip = null; }
        else if (pose?.engine === 'v6') { ch.pendingV6Clip = pose.clip; ch.pendingV7Clip = null; }
        startSittingDown(ch, seatDescriptorFromActivity(obj), map);
      } else {
        ch.dir = obj.facing || ch.dir;
        setAnimState(ch, STATES.IDLE);
        setIdleClip(ch);
        if (pose?.engine === 'v7') startV7Clip(ch, pose.clip, Boolean(pose.flip));
        else if (pose?.engine === 'v6') startV6Clip(ch, pose.clip);
      }
      return true;
    }

    const wps = OfficeMap.findMultiFloorPath(
      map,
      { x: ch.wx, y: ch.wy },
      { x: obj.approachX, y: obj.approachY },
      ch.floorId,
      objFloor,
      occupiedKeySet(map, ch.id),
      { x: obj.approachCellX, y: obj.approachCellY },
    );
    if (!wps || !wps.length) {
      if (obj.activityType === 'pet_cat' && typeof OfficePet !== 'undefined') {
        OfficePet.releasePetting?.(ch.id);
      }
      OfficeBehavior.release(ch.id);
      ch.idleTimer = 3 + Math.random() * 3;
      return false;
    }

    ch.idlePlan = plan;
    ch.activityTimer = plan.durationSec;
    setWorldWaypoints(ch, wps);
    setAnimState(ch, STATES.WALK);
    const first = ch.waypoints[0];
    if (first) ch.dir = movementDirection(first.x - ch.wx, first.y - ch.wy, ch.dir);
    setWalkClip(ch);
    return true;
  }

  function tryChainBarCoffee(ch, map) {
    if (!map?.activities || typeof OfficeBehavior === 'undefined') return false;
    // Prioritaskan kursi coffee bar kosong; jika penuh, boleh membawa kopi ke sofa atau kursi rotan!
    const freeBar = map.activities.find((a) => a.activityType === 'bar_coffee' && !OfficeBehavior.isReserved(a.id, ch.id));
    const freeLounge = !freeBar
      ? map.activities.find((a) => a.canSit && a.allowedActivities?.includes('bar_coffee') && !OfficeBehavior.isReserved(a.id, ch.id))
      : null;
    const seatObj = freeBar || freeLounge;
    if (!seatObj) return false;
    OfficeBehavior.markCooldown(ch.id, 'make_coffee', simTimeSec, 48);
    OfficeBehavior.release(ch.id);
    if (!OfficeBehavior.reserve(ch.id, seatObj.id)) return false;
    const plan = {
      kind: 'object',
      activityType: 'bar_coffee',
      object: seatObj,
      durationSec: 28 + Math.random() * 44,
      cooldownSec: 42,
    };
    clearV6Activity(ch);
    clearV7Activity(ch);
    ch.idlePlan = null;
    ch.carryingCoffee = true;
    const ok = startAutonomousActivity(ch, map, plan);
    if (!ok) ch.carryingCoffee = false;
    return ok;
  }

  function tickV6Clip(ch, deltaMs, dt) {
    if (ch.status !== 'ready') return;
    if (ch.v7Clip) {
      ch.v7ElapsedMs = (ch.v7ElapsedMs || 0) + deltaMs;
      if (ch.v7Clip === 'wave' && typeof OfficeSprites !== 'undefined') {
        const dur = OfficeSprites.getV7ClipDurationMs?.('wave') || 1500;
        if (ch.v7ElapsedMs >= dur) clearV7Activity(ch);
      }
      return;
    }
    if (!ch.v6Clip) return;
    if (ch.v6Clip === 'pet' && typeof OfficePet !== 'undefined') {
      const cat = OfficePet.getEntity?.();
      if (!cat || cat.pettedBy !== ch.id) {
        clearIdlePlan(ch, true);
        ch.idleTimer = 3 + Math.random() * 3;
        return;
      }
      ch.petHeartTimer = (ch.petHeartTimer || 0) + dt;
      if (ch.petHeartTimer >= 2.2) {
        ch.petHeartTimer = 0;
        OfficePet.triggerHeart?.();
      }
    }
    if (ch.v6HoldMs > 0) {
      ch.v6HoldMs = Math.max(0, ch.v6HoldMs - deltaMs);
      return;
    }
    ch.v6ElapsedMs = (ch.v6ElapsedMs || 0) + deltaMs;
    if (typeof OfficeSprites === 'undefined') return;
    const dur = OfficeSprites.getV6ClipDurationMs?.(ch.v6Clip) || 0;
    if (ch.v6Clip === 'yawn' && dur > 0 && ch.v6ElapsedMs >= dur) {
      startV6Clip(ch, 'relax');
    } else if ((ch.v6Clip === 'coffee' || ch.v6Clip === 'read') && dur > 0 && ch.v6ElapsedMs >= dur) {
      ch.v6ElapsedMs = ch.v6ElapsedMs % dur;
      ch.v6HoldMs = 550 + Math.random() * 1400;
    }
  }

  /**
   * Menghitung faktor kecepatan lembut agar agen searah di tangga menjaga jarak aman tanpa jitter/deadlock.
   * Agen berlawanan arah memakai jalur berbeda (kanan naik, kiri turun) sehingga tidak saling menghalangi.
   */
  function stairTrafficFactor(ch) {
    if (!ch.onStairs || !ch.stairDir) return 1;
    let minAhead = Infinity;
    for (const other of entities.values()) {
      if (other.id === ch.id || !other.onStairs || other.stairDir !== ch.stairDir) continue;
      if (Math.abs(other.wx - ch.wx) > 26) continue;
      const ahead = ch.stairDir === 'up' ? (ch.wy - other.wy) : (other.wy - ch.wy);
      if (ahead > 0 && ahead < minAhead) {
        minAhead = ahead;
      }
    }
    if (minAhead >= 38) return 1;
    if (minAhead <= 16) return 0.25;
    return 0.25 + ((minAhead - 16) / (38 - 16)) * 0.75;
  }

  /**
   * Sinkronisasi 1-ke-1 dengan daftar akun Muse aktual.
   * Idempotent: mempertahankan posisi, lantai, tangga, arah, rute, reservasi, dan progres animasi.
   */
  function sync(accounts, map, glanceMap, unreadMap, busySet, waitingSet) {
    const now = performance.now();
    const activeIds = new Set(accounts.map((a) => a.id));

    for (const id of [...entities.keys()]) {
      if (!activeIds.has(id)) {
        entities.delete(id);
        prevStateMeta.delete(id);
        if (typeof OfficeBehavior !== 'undefined') OfficeBehavior.removeAgent(id);
        if (localCache[id]) {
          delete localCache[id];
          writeLocalCache();
        }
      }
    }

    accounts.forEach((acc, index) => {
      const status = computeStatus(acc, glanceMap, unreadMap, busySet, waitingSet, now);
      let ch = entities.get(acc.id);

      if (!ch) {
        const deskIndex = assignDeskIndex(map, index, acc);
        const desk = getDesk(map, deskIndex);
        const spriteId = getSpriteId(acc);
        let spawnWorld;
        let initialFloor = 'floor-1';
        let initialState = STATES.IDLE;
        let initialDir = 'down';
        let initialClip = 'idle_down';
        let sitProgress = 0;
        let seatTarget = null;

        if ((status === 'working' || status === 'approval') && desk) {
          seatTarget = seatDescriptorFromDesk(desk, map);
          spawnWorld = { x: seatTarget.seatX, y: seatTarget.seatY };
          initialFloor = seatTarget.floorId || 'floor-1';
          initialState = STATES.WORKING;
          initialDir = seatTarget.facing;
          initialClip = 'working';
          sitProgress = 1;
        } else if (status === 'offline') {
          const rest = pickRestSpot(map, index);
          spawnWorld = cellToWorld(rest.x, rest.y, map);
          initialFloor = rest.floorId || 'floor-1';
          initialState = STATES.OFFLINE;
        } else {
          const spot = map.spawnSpots[index % map.spawnSpots.length] || { x: 41, y: 40, floorId: 'floor-1' };
          spawnWorld = cellToWorld(spot.x, spot.y, map);
          initialFloor = spot.floorId || 'floor-1';
        }

        if (typeof OfficeSprites !== 'undefined') {
          OfficeSprites.ensureV6Atlas?.(spriteId);
          OfficeSprites.ensureV7Pages?.(spriteId);
        }
        ch = {
          id: acc.id,
          alias: acc.alias,
          orderIndex: index,
          deskIndex,
          spriteId,
          status,
          prevStatus: status,
          activeTask: (acc.logged_in ? glanceMap[acc.id]?.activeTask : null) || null,
          approvalCount: (acc.logged_in ? glanceMap[acc.id]?.approvals?.length : 0) || 0,
          floorId: initialFloor,
          onStairs: false,
          stairDir: null,
          pendingReroute: false,
          wx: spawnWorld.x,
          wy: spawnWorld.y,
          tx: 0,
          ty: 0,
          dir: initialDir,
          animState: initialState,
          activity: initialState,
          stateTime: 0,
          sitProgress,
          seatTarget,
          idlePlan: null,
          activityTimer: 0,
          v6Clip: null,
          pendingV6Clip: null,
          v6ElapsedMs: 0,
          v6HoldMs: 0,
          v6FlipX: false,
          v7Clip: null,
          pendingV7Clip: null,
          pendingV7Flip: false,
          v7ElapsedMs: 0,
          v7Flip: false,
          carryingCoffee: false,
          waveCooldown: 0,
          lastActivityType: null,
          petHeartTimer: 0,
          clipPlayer: OfficeSprites.createClipPlayer(spriteId, initialClip),
          waypoints: [],
          waypointIndex: 0,
          path: [],
          idleTimer: 1.6 + (index % 6) * 0.85 + Math.random() * 2.2,
          animPhase: Math.random() * 6.28,
          particles: [],
          particleTimer: 0,
          spawnAlpha: 0,
        };
        syncGridFromWorld(ch, map);
        entities.set(acc.id, ch);
      } else {
        ch.alias = acc.alias;
        ch.orderIndex = index;
        ch.activeTask = (acc.logged_in ? glanceMap[acc.id]?.activeTask : null) || null;
        ch.approvalCount = (acc.logged_in ? glanceMap[acc.id]?.approvals?.length : 0) || 0;
        const wasDiscussing = Boolean(ch.groupDiscussing);
        ch.groupDiscussing = Boolean(acc.logged_in && glanceMap[acc.id]?.groupDiscussing);
        ch.groupName = (acc.logged_in && glanceMap[acc.id]?.groupName) || null;
        if (ch.groupDiscussing && !wasDiscussing && !ch.onStairs) {
          clearIdlePlan(ch, false);
          routeToMeeting(ch, map);
        } else if (!ch.groupDiscussing && wasDiscussing && !ch.onStairs && (status === 'working' || status === 'approval')) {
          routeToDesk(ch, map);
        }
        if (typeof AgentProfiles !== 'undefined') {
          const pref = AgentProfiles.behaviorProfile(acc.id);
          if (Number.isInteger(pref.deskIndex) && pref.deskIndex !== ch.deskIndex && map.desks.some((d) => d.index === pref.deskIndex)) {
            ch.deskIndex = pref.deskIndex;
          }
        }
        if (acc.character?.sprite_id) {
          const nextSprite = OfficeSprites.normalizeSpriteId(acc.character.sprite_id, acc.id);
          if (nextSprite !== ch.spriteId) {
            ch.spriteId = nextSprite;
            ch.clipPlayer?.setClips(OfficeSprites.getAnimations(nextSprite));
          }
        }
        if (ch.status !== status) {
          if (ch.groupDiscussing && status === 'working') {
            ch.prevStatus = ch.status;
            ch.status = status;
          } else {
            onStatusChange(ch, status, map);
          }
        }
      }
    });
    if (typeof OfficeSprites !== 'undefined') {
      const activeSprites = [...entities.values()].map((c) => c.spriteId);
      OfficeSprites.pruneV6Atlases?.(activeSprites);
      OfficeSprites.pruneV7Pages?.(activeSprites);
    }
  }

  function onStatusChange(ch, nextStatus, map) {
    ch.prevStatus = ch.status;
    ch.status = nextStatus;

    if (nextStatus === 'working' || nextStatus === 'approval' || nextStatus === 'offline') {
      clearV6Activity(ch);
      clearV7Activity(ch);
      ch.carryingCoffee = false;
    }

    if (nextStatus === 'completed') {
      spawnCelebrationBurst(ch);
      // Tetap di meja beberapa saat setelah bekerja selesai sebelum kembali santai.
      ch.idleTimer = 6 + Math.random() * 5;
    }

    // Perubahan status cepat saat berada di tangga: selesaikan jalur tangga aman sampai landing dulu!
    if (ch.onStairs) {
      clearIdlePlan(ch, false);
      deferMidStairReroute(ch, map);
      return;
    }

    const activeSeat = ch.seatTarget || seatDescriptorFromDesk(getDesk(map, ch.deskIndex), map);
    const isSeatedAtDesk = ch.seatTarget?.kind === 'desk' && (ch.animState === STATES.WORKING || ch.animState === STATES.SITTING_DOWN || ch.sitProgress > 0);
    const isSeatedAtActivity = ch.seatTarget?.kind === 'activity' && (ch.animState === STATES.SEATED_IDLE || ch.animState === STATES.SITTING_DOWN || ch.sitProgress > 0);

    // routeToDesk juga membalik transisi berdiri jika persetujuan datang saat meninggalkan meja.
    if (nextStatus === 'working' || nextStatus === 'approval') {
      routeToDesk(ch, map);
      return;
    }

    clearIdlePlan(ch, false);

    if (isSeatedAtDesk || isSeatedAtActivity) {
      startStandingUp(ch, activeSeat);
      return;
    }

    if (nextStatus === 'completed') {
      clearPath(ch);
      setAnimState(ch, STATES.IDLE);
      setIdleClip(ch);
    } else if (nextStatus === 'offline') {
      routeToRest(ch, map);
    } else {
      clearPath(ch);
      setAnimState(ch, STATES.IDLE);
      setIdleClip(ch);
      ch.idleTimer = 2.4 + Math.random() * 3.0;
    }
  }

  function spawnCelebrationBurst(ch) {
    const colors = ['#48c78e', '#f7c948', '#58b4ff', '#ffffff'];
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.4;
      const speed = 20 + Math.random() * 24;
      ch.particles.push({
        kind: 'sparkle',
        x: (Math.random() - 0.5) * 14,
        y: -44 + (Math.random() - 0.5) * 12,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        life: 0.9 + Math.random() * 0.65,
        maxLife: 1.5,
        color: colors[i % colors.length],
        size: 3,
      });
    }
  }

  function completeStandingUp(ch, map) {
    const finishedSeat = ch.seatTarget;
    if (finishedSeat) {
      ch.wx = finishedSeat.exitX ?? finishedSeat.approachX;
      ch.wy = finishedSeat.exitY ?? finishedSeat.approachY;
      if (finishedSeat.floorId) ch.floorId = finishedSeat.floorId;
      syncGridFromWorld(ch, map);
    }
    clearV7Activity(ch);
    clearV6Activity(ch);
    ch.sitProgress = 0;
    ch.seatTarget = null;
    ch.dir = 'down';

    if (ch.status === 'working' || ch.status === 'approval') {
      routeToDesk(ch, map);
    } else if (ch.status === 'offline') {
      routeToRest(ch, map);
    } else {
      setAnimState(ch, STATES.IDLE);
      setIdleClip(ch);
      ch.idleTimer = 3.0 + Math.random() * 4.0;
    }
  }

  function resolvePendingStairReroute(ch, map) {
    ch.pendingReroute = false;
    clearPath(ch);
    if (ch.status === 'working' || ch.status === 'approval') {
      routeToDesk(ch, map);
    } else if (ch.status === 'offline') {
      routeToRest(ch, map);
    } else {
      setAnimState(ch, STATES.IDLE);
      setIdleClip(ch);
      ch.idleTimer = 2.0 + Math.random() * 3.0;
    }
  }

  function update(rawDt, map, motionEnabled, accounts, glanceMap, unreadMap, busySet, waitingSet, autonomousEnabled = true) {
    const deltaMs = Number.isFinite(rawDt) ? Math.max(0, Math.min(MAX_DELTA_MS, rawDt * 1000)) : 0;
    const dt = deltaMs / 1000;
    if (motionEnabled) simTimeSec += dt;
    const now = performance.now();

    for (const acc of accounts) {
      const ch = entities.get(acc.id);
      if (!ch) continue;
      ch.activeTask = (acc.logged_in ? glanceMap[acc.id]?.activeTask : null) || null;
      ch.approvalCount = (acc.logged_in ? glanceMap[acc.id]?.approvals?.length : 0) || 0;
      const freshStatus = computeStatus(acc, glanceMap, unreadMap, busySet, waitingSet, now);
      if (freshStatus !== ch.status) {
        onStatusChange(ch, freshStatus, map);
      }
    }

    const configuredSpeed = typeof OfficeEnvironment !== 'undefined' ? OfficeEnvironment.prefs?.speed : 1;
    const walkRate = Number.isFinite(configuredSpeed) && configuredSpeed > 0 ? configuredSpeed : 1;
    const stairSpeedMult = map?.stairs?.speedMultiplier ?? 0.65;

    for (const ch of entities.values()) {
      const desk = getDesk(map, ch.deskIndex);
      const deskSeat = seatDescriptorFromDesk(desk, map);
      ch.spawnAlpha = motionEnabled ? Math.min(1, ch.spawnAlpha + dt * 3.5) : 1;

      if (!motionEnabled) {
        clearIdlePlan(ch, false);
        ch.pendingReroute = false;
        if (ch.status === 'working' || ch.status === 'approval') {
          finishSittingDown(ch, deskSeat, map);
        } else if (ch.status === 'offline') {
          const rest = pickRestSpot(map, ch.orderIndex);
          const restWorld = cellToWorld(rest.x, rest.y, map);
          ch.sitProgress = 0;
          ch.seatTarget = null;
          ch.wx = restWorld.x;
          ch.wy = restWorld.y;
          ch.floorId = rest.floorId || 'floor-1';
          syncGridFromWorld(ch, map);
          ch.dir = 'down';
          setAnimState(ch, STATES.OFFLINE);
          setIdleClip(ch);
        } else {
          if (ch.onStairs && map.stairs) {
            // Saat animasi dimatikan di tengah tangga, letakkan di landing tujuan secara bersih.
            const exit = ch.stairDir === 'up' ? map.stairs.upperLanding : map.stairs.lowerLanding;
            ch.wx = exit.x;
            ch.wy = exit.y;
            ch.floorId = exit.floorId;
            syncGridFromWorld(ch, map);
          } else if (ch.sitProgress > 0 && ch.seatTarget) {
            ch.wx = ch.seatTarget.approachX;
            ch.wy = ch.seatTarget.approachY;
            if (ch.seatTarget.floorId) ch.floorId = ch.seatTarget.floorId;
            syncGridFromWorld(ch, map);
            ch.sitProgress = 0;
            ch.seatTarget = null;
            ch.dir = 'down';
          }
          setAnimState(ch, STATES.IDLE);
          setIdleClip(ch);
        }
        clearPath(ch);
        ch.particles.length = 0;
        continue;
      }

      // Jika autonomous idle behavior dimatikan, hentikan aktivitas santai secara natural tanpa memengaruhi tugas Muse.
      if (!autonomousEnabled && ch.status === 'ready') {
        if (ch.idlePlan) {
          const wasSeatedAtActivity = ch.seatTarget?.kind === 'activity' && ch.sitProgress > 0;
          clearIdlePlan(ch, false);
          if (ch.onStairs) {
            deferMidStairReroute(ch, map);
          } else if (wasSeatedAtActivity && ch.animState !== STATES.STANDING_UP) {
            startStandingUp(ch, ch.seatTarget);
          } else if (ch.animState === STATES.WALK) {
            clearPath(ch);
            setAnimState(ch, STATES.IDLE);
            setIdleClip(ch);
          }
        }
      }

      ch.stateTime += dt;

      // 1. Update partikel non-sprite (sparkle selesai / zZz offline)
      for (let i = ch.particles.length - 1; i >= 0; i--) {
        const p = ch.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          ch.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'sparkle') p.vy += 38 * dt;
      }

      // 2. Transisi Sitting Down (V7 sitBack/sitSide/sitFront atau V4 sit_down + interpolasi approach -> hip)
      if (ch.animState === STATES.SITTING_DOWN) {
        const seat = ch.seatTarget || deskSeat;
        ch.dir = seat.facing || 'up';
        if (isV7HipSeat(seat) && ch.v7Clip) {
          const sitDuration = (typeof OfficeSprites !== 'undefined' ? OfficeSprites.getV7ClipDurationMs?.(ch.v7Clip) : 750) / 1000;
          ch.v7ElapsedMs = (ch.v7ElapsedMs || 0) + deltaMs;
          ch.sitProgress = Math.min(1, ch.sitProgress + dt / Math.max(0.2, sitDuration));
          applySeatPosition(ch, seat, map);
          if (ch.sitProgress >= 1 && ch.v7ElapsedMs >= sitDuration * 1000 - 10) {
            finishSittingDown(ch, seat, map);
          }
        } else {
          const sitDuration = OfficeSprites.getClipDurationSec(ch.spriteId, 'sit_down');
          ch.clipPlayer?.setClip('sit_down');
          const clipState = ch.clipPlayer?.tick(deltaMs);
          ch.sitProgress = Math.min(1, ch.sitProgress + dt / sitDuration);
          applySeatPosition(ch, seat, map);
          if (ch.sitProgress >= 1 && (!clipState || clipState.done)) {
            finishSittingDown(ch, seat, map);
          }
        }
        continue;
      }

      // 3. Transisi Standing Up (V7 standBack/standSide/standFront atau V4 stand_up + interpolasi hip -> exit)
      if (ch.animState === STATES.STANDING_UP) {
        const seat = ch.seatTarget || deskSeat;
        ch.dir = seat.facing || 'up';
        if (isV7HipSeat(seat) && ch.v7Clip) {
          const standDuration = (typeof OfficeSprites !== 'undefined' ? OfficeSprites.getV7ClipDurationMs?.(ch.v7Clip) : 750) / 1000;
          ch.v7ElapsedMs = (ch.v7ElapsedMs || 0) + deltaMs;
          ch.sitProgress = Math.max(0, ch.sitProgress - dt / Math.max(0.2, standDuration));
          applySeatPosition(ch, seat, map);
          if (ch.sitProgress <= 0 && ch.v7ElapsedMs >= standDuration * 1000 - 10) {
            completeStandingUp(ch, map);
          }
        } else {
          const standDuration = OfficeSprites.getClipDurationSec(ch.spriteId, 'stand_up');
          ch.clipPlayer?.setClip('stand_up');
          const clipState = ch.clipPlayer?.tick(deltaMs);
          ch.sitProgress = Math.max(0, ch.sitProgress - dt / standDuration);
          applySeatPosition(ch, seat, map);
          if (ch.sitProgress <= 0 && (!clipState || clipState.done)) {
            completeStandingUp(ch, map);
          }
        }
        continue;
      }

      // 4. Sedang bekerja (atau menunggu persetujuan di meja kerja)
      if (ch.animState === STATES.WORKING) {
        const seat = ch.seatTarget?.kind === 'desk' ? ch.seatTarget : deskSeat;
        ch.seatTarget = seat;
        ch.dir = seat.facing || 'up';
        ch.sitProgress = 1;
        ch.wx = seat.seatX;
        ch.wy = seat.seatY;
        ch.floorId = seat.floorId || ch.floorId;
        syncGridFromWorld(ch, map);
        ch.clipPlayer?.setClip('working');
        if (ch.status === 'working') {
          ch.clipPlayer?.tick(deltaMs);
        }
        continue;
      }

      // 5. Duduk santai mandiri (bean bag TV, sofa, armchair, kursi rotan, bar stool, kursi meeting)
      if (ch.animState === STATES.SEATED_IDLE) {
        const seat = ch.seatTarget;
        if (!seat || ch.status !== 'ready') {
          clearV6Activity(ch);
          clearV7Activity(ch);
          startStandingUp(ch, seat || deskSeat);
          continue;
        }
        ch.dir = seat.facing || 'up';
        ch.sitProgress = 1;
        ch.wx = Number.isFinite(seat.hipX) ? seat.hipX : seat.seatX;
        ch.wy = Number.isFinite(seat.hipY) ? seat.hipY : seat.seatY;
        ch.floorId = seat.floorId || ch.floorId;
        syncGridFromWorld(ch, map);
        tickV6Clip(ch, deltaMs, dt);
        ch.activityTimer -= dt;
        if (ch.activityTimer <= 0) {
          clearIdlePlan(ch, true);
          startStandingUp(ch, seat);
        }
        continue;
      }

      // 6. Berjalan kontinu sepanjang waypoint (termasuk naik/turun tangga dua lantai)
      if (ch.waypointIndex < ch.waypoints.length) {
        const baseSpeed = ch.status === 'working' || ch.status === 'approval'
          ? WALK_SPEED_WORKING
          : ch.status === 'offline'
            ? WALK_SPEED_OFFLINE
            : WALK_SPEED_READY;
        const speed = baseSpeed * walkRate * stairTrafficFactor(ch);
        const step = advanceAlongPath(
          { x: ch.wx, y: ch.wy },
          ch.waypoints,
          ch.waypointIndex,
          deltaMs,
          speed,
          stairSpeedMult,
        );
        const moved = Math.hypot(step.x - ch.wx, step.y - ch.wy) > 0.001;
        ch.wx = step.x;
        ch.wy = step.y;
        ch.waypointIndex = step.index;
        ch.onStairs = step.onStairs;
        ch.stairDir = step.stairDir;
        if (step.crossedFloor) {
          ch.floorId = step.crossedFloor;
        }
        syncGridFromWorld(ch, map);

        if (step.lastDirection) {
          ch.dir = movementDirection(step.lastDirection.dx, step.lastDirection.dy, ch.dir);
        }

        // Jika tadi terjadi perubahan status di tengah tangga dan sekarang sudah tiba di landing aman -> reroute!
        if (ch.pendingReroute && !ch.onStairs && (step.crossedFloor || step.arrived)) {
          resolvePendingStairReroute(ch, map);
          continue;
        }

        if (step.arrived) {
          clearPath(ch);
          if (ch.v7Clip === 'carryCup') clearV7Activity(ch);
          if (ch.groupDiscussing && ch.seatTarget?.kind === 'activity') {
            startSittingDown(ch, ch.seatTarget, map);
          } else if (ch.status === 'working' || ch.status === 'approval') {
            if (ch.floorId === deskSeat.floorId && Math.hypot(ch.wx - deskSeat.approachX, ch.wy - deskSeat.approachY) <= 10) {
              startSittingDown(ch, deskSeat, map);
            } else {
              routeToDesk(ch, map);
            }
          } else if (ch.status === 'offline') {
            setAnimState(ch, STATES.OFFLINE);
            setIdleClip(ch);
          } else if (ch.status === 'ready' && ch.idlePlan?.object) {
            const obj = ch.idlePlan.object;
            ch.activityStartedAtMs = Date.now();
            if (typeof AgentStatus !== 'undefined') {
              AgentStatus.logOfficeSim(ch.id, ch.alias, obj.label || 'Aktivitas kantor', obj.zoneLabel || '');
            }
            const pose = pickActivityPose(ch, obj);
            if (obj.canSit && Number.isFinite(obj.hipX) && Number.isFinite(obj.hipY)) {
              ch.sitProgress = 0;
              if (pose?.engine === 'v7') { ch.pendingV7Clip = pose.clip; ch.pendingV7Flip = Boolean(pose.flip); ch.pendingV6Clip = null; }
              else if (pose?.engine === 'v6') { ch.pendingV6Clip = pose.clip; ch.pendingV7Clip = null; }
              startSittingDown(ch, seatDescriptorFromActivity(obj), map);
            } else {
              ch.dir = obj.facing || ch.dir;
              setAnimState(ch, STATES.IDLE);
              setIdleClip(ch);
              if (pose?.engine === 'v7') startV7Clip(ch, pose.clip, Boolean(pose.flip));
              else if (pose?.engine === 'v6') startV6Clip(ch, pose.clip);
            }
          } else {
            setAnimState(ch, STATES.IDLE);
            setIdleClip(ch);
          }
        } else if (moved) {
          setAnimState(ch, STATES.WALK);
          // Pakai V7 carryCup saat membawa kopi secara horizontal, beralih ke V4 untuk arah vertikal/tangga.
          if (ch.carryingCoffee && !ch.onStairs && (ch.dir === 'left' || ch.dir === 'right')) {
            startV7Clip(ch, 'carryCup', ch.dir === 'left');
            ch.v7ElapsedMs = (ch.v7ElapsedMs || 0) + deltaMs * walkRate;
          } else {
            if (ch.v7Clip === 'carryCup') clearV7Activity(ch);
            setWalkClip(ch);
            // Skala ritme animasi kaki sedikit lebih tenang saat melangkah di anak tangga.
            ch.clipPlayer?.tick(deltaMs * walkRate * (ch.onStairs ? 0.85 : 1));
          }
          // Sesekali lambaikan tangan (V7 wave) saat berpapasan santai di lantai yang sama
          ch.waveCooldown = Math.max(0, (ch.waveCooldown || 0) - dt);
          if (ch.status === 'ready' && !ch.onStairs && !ch.carryingCoffee && ch.waveCooldown <= 0 && !ch.v7Clip) {
            for (const other of entities.values()) {
              if (other.id === ch.id || other.status !== 'ready' || other.onStairs || other.floorId !== ch.floorId) continue;
              if (other.animState === STATES.WALK && (other.waveCooldown || 0) <= 0 && Math.hypot(other.wx - ch.wx, other.wy - ch.wy) < 48) {
                if (Math.random() < 0.08) {
                  ch.waveCooldown = 45;
                  other.waveCooldown = 45;
                  startV7Clip(ch, 'wave', other.wx < ch.wx, true);
                  break;
                }
              }
            }
          }
        }
        continue;
      }

      // 7. Diam / menjalankan durasi aktivitas sesuai status aktual
      if (ch.groupDiscussing) {
        ch.retryDeskTimer = (ch.retryDeskTimer || 0) - dt;
        if (ch.retryDeskTimer <= 0 && ch.animState !== STATES.SEATED_IDLE && ch.animState !== STATES.SITTING_DOWN && ch.animState !== STATES.WALK) {
          ch.retryDeskTimer = 2.0;
          routeToMeeting(ch, map);
        }
        continue;
      }
      if (ch.status === 'working' || ch.status === 'approval') {
        ch.retryDeskTimer = (ch.retryDeskTimer || 0) - dt;
        if (ch.retryDeskTimer <= 0 && ch.animState !== STATES.WORKING && ch.animState !== STATES.SITTING_DOWN && ch.animState !== STATES.STANDING_UP) {
          ch.retryDeskTimer = 2.0;
          routeToDesk(ch, map);
        }
        continue;
      } else if (ch.status === 'completed') {
        setAnimState(ch, STATES.IDLE);
        setIdleClip(ch);
        ch.particleTimer += dt;
        if (ch.particleTimer > 0.55) {
          ch.particleTimer = 0;
          ch.particles.push({
            kind: 'sparkle',
            x: (Math.random() - 0.5) * 24,
            y: -52,
            vx: (Math.random() - 0.5) * 14,
            vy: -24 - Math.random() * 14,
            life: 0.85,
            maxLife: 0.85,
            color: Math.random() > 0.5 ? '#48c78e' : '#f7c948',
            size: 3,
          });
        }
      } else if (ch.status === 'offline') {
        const rest = pickRestSpot(map, ch.orderIndex);
        const restFloor = rest.floorId || 'floor-1';
        const restWorld = cellToWorld(rest.x, rest.y, map);
        if (ch.floorId !== restFloor || Math.hypot(ch.wx - restWorld.x, ch.wy - restWorld.y) > 14) {
          routeToRest(ch, map);
        } else {
          setAnimState(ch, STATES.OFFLINE);
          setIdleClip(ch);
          ch.particleTimer += dt;
          if (ch.particleTimer > 1.8) {
            ch.particleTimer = 0;
            ch.particles.push({
              kind: 'zzz',
              x: 12,
              y: -52,
              vx: 7,
              vy: -16,
              life: 1.8,
              maxLife: 1.8,
              text: Math.random() > 0.4 ? 'z' : 'Z',
            });
          }
        }
      } else {
        setAnimState(ch, STATES.IDLE);
        setIdleClip(ch);
        tickV6Clip(ch, deltaMs, dt);

        if (!autonomousEnabled) continue;

        if (ch.idlePlan) {
          ch.activityTimer -= dt;
          if (ch.activityTimer <= 0) {
            if (ch.idlePlan.activityType === 'make_coffee' && tryChainBarCoffee(ch, map)) {
              continue;
            }
            clearIdlePlan(ch, true);
            ch.idleTimer = 3.5 + Math.random() * 4.5;
          }
        } else {
          ch.idleTimer -= dt;
          if (ch.idleTimer <= 0) {
            if (!startAutonomousActivity(ch, map)) {
              ch.idleTimer = 4.0 + Math.random() * 4.0;
            }
          }
        }
      }
    }
  }

  function list() {
    return [...entities.values()];
  }

  function get(id) {
    return entities.get(id) || null;
  }

  function activeDeskSet() {
    const active = new Set();
    for (const ch of entities.values()) {
      if (ch.status === 'working' && ch.animState === STATES.WORKING && ch.seatTarget?.kind === 'desk') {
        active.add(ch.deskIndex);
      }
    }
    return active;
  }

  function describeActivity(ch, map) {
    if (typeof OfficeBehavior !== 'undefined') {
      return OfficeBehavior.describeActivity(ch, map, list());
    }
    return { text: ch.status === 'working' ? 'Sedang bekerja' : 'Siap', zone: OfficeMap.floorName(ch.floorId || 'floor-1'), mode: 'idle' };
  }

  return {
    STATES,
    movementDirection,
    advanceAlongPath,
    deskApproachWorld,
    deskSeatWorld,
    describeActivity,
    sync,
    update,
    list,
    get,
    getSpriteId,
    saveSpriteId,
    activeDeskSet,
  };
})();
