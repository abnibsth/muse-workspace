// --- Virtual AI Office V7.2: Authoritative Seating Claim, beginSit Confirmation & Strict No-Floor-Sitting Guard ---
// Diselaraskan 1-ke-1 dengan web/Seat-Debug/seating.mjs & web/Office-V7.2/seating.mjs pada peta office-landscape.png (1672 x 941).

const OfficeSeating = (() => {
  const BUILD_VERSION = 'v7.2-rc3';

  // State machine baku untuk siklus duduk (wajib berurutan, tidak boleh melompat langsung dari jalan ke duduk).
  const SEAT_PHASES = Object.freeze({
    IDLE_STANDING: 'IDLE_STANDING',
    SELECT_FURNITURE: 'SELECT_FURNITURE',
    RESERVE_SEAT: 'RESERVE_SEAT',
    WALK_TO_APPROACH: 'WALK_TO_APPROACH',
    ALIGN_DIRECTION: 'ALIGN_DIRECTION',
    SIT_DOWN: 'SIT_DOWN',
    SEATED_ACTIVITY: 'SEATED_ACTIVITY',
    STAND_UP: 'STAND_UP',
    EXIT_FURNITURE: 'EXIT_FURNITURE',
    RELEASE_SEAT: 'RELEASE_SEAT',
  });

  // Empat bantalan taman bunga Lantai 2 (berbeda dari teaLeft/teaRight dekat perpustakaan).
  const cushions = Object.freeze([
    ['gardenNW', 762, 246, 'right', 724, 239],
    ['gardenNE', 906, 246, 'left', 944, 239],
    ['gardenSW', 759, 292, 'right', 753, 327],
    ['gardenSE', 913, 292, 'left', 919, 327],
  ].map(([name, x, y, facing, u, v]) => Object.freeze({
    name,
    floor: 2,
    hip: Object.freeze([x, y]),
    facing,
    approach: Object.freeze([u, v]),
    zone: 'garden',
  })));

  // Kumpulan klip duduk yang DILARANG keras diputar tanpa tempat duduk (seat/claim + beginSit) yang sah.
  const SEATED_V7_CLIPS = new Set([
    'sitBack', 'standBack', 'watchTV', 'recline', 'controller', 'barCoffee',
    'sitSide', 'standSide', 'loungeSide', 'sipSide',
    'sitFront', 'standFront', 'loungeFront',
  ]);
  const SEATED_V6_CLIPS = new Set(['coffee', 'read', 'phone', 'relax', 'yawn', 'game']);
  const SEATED_V4_CLIPS = new Set(['sit_down', 'stand_up', 'working']);
  const TV_SEAT_IDS = new Set(['tvPurple', 'tvGreen']);
  const TV_ALLOWED_V7_CLIPS = new Set(['sitBack', 'standBack', 'watchTV', 'recline', 'controller']);
  const TV_ALLOWED_ACTIVITIES = new Set(['watch_tv', 'play_console']);

  // Offset panggul (px dari atas sel 96x144) per avatar V6 hasil pengukuran langsung piksel PNG terhadap V7 loungeFront (anchor y=108).
  // V6 memiliki anchor kaki [48,138]; jangkar kaki TIDAK boleh dipakai langsung sebagai panggul duduk!
  const V6_HIP_OFFSET = Object.freeze({
    'agent-01-kai': Object.freeze({ default: 109, read: 109, relax: 109, coffee: 109, phone: 109, yawn: 109 }),
    'agent-02-maya': Object.freeze({ default: 109, read: 109, relax: 109, coffee: 109, phone: 109, yawn: 109 }),
    'agent-03-raka': Object.freeze({ default: 109, read: 109, relax: 109, coffee: 109, phone: 109, yawn: 109 }),
    'agent-04-mira': Object.freeze({ default: 109, read: 109, relax: 109, coffee: 109, phone: 109, yawn: 109 }),
    'agent-05-nina': Object.freeze({ default: 108, read: 108, relax: 109, coffee: 108, phone: 108, yawn: 108 }),
    'agent-06-arman': Object.freeze({ default: 109, read: 109, relax: 109, coffee: 109, phone: 109, yawn: 109 }),
    'agent-07-luna': Object.freeze({ default: 109, read: 109, relax: 109, coffee: 109, phone: 109, yawn: 109 }),
    'agent-08-sami': Object.freeze({ default: 109, read: 109, relax: 109, coffee: 109, phone: 109, yawn: 109 }),
  });

  function getV6HipOffset(spriteId, clipName = 'default') {
    const entry = V6_HIP_OFFSET[spriteId];
    if (!entry) return 109;
    return entry[clipName] ?? entry.default ?? 109;
  }

  function createSeating(slots = cushions) {
    const seats = new Map(slots.map((s) => [s.name, s]));
    if (seats.size !== slots.length) throw new Error('Duplicate seat ID');
    const claims = new Map(); // seatName -> frozen { id, name }
    const confirmed = new WeakSet(); // claim yang sudah melalui beginSit(c, a) saat benar-benar tiba di approach

    function arrived(c, a) {
      if (!c || claims.get(c.name) !== c || c.id !== a.id || !a.ready) return false;
      const s = seats.get(c.name);
      if (!s) return false;
      return a.floor === s.floor && Math.hypot(a.x - s.approach[0], a.y - s.approach[1]) <= 2.5;
    }

    function beginSit(c, a) {
      if (!arrived(c, a)) return false;
      confirmed.add(c);
      return true;
    }

    function isConfirmed(c) {
      return Boolean(c && claims.get(c.name) === c && confirmed.has(c));
    }

    function reserve(id, ranked, canReach) {
      if (!id) return null;
      for (const claim of claims.values()) {
        if (claim.id === id) return claim;
      }
      for (const name of ranked) {
        const s = seats.get(name);
        if (!s || claims.has(name) || !s.approach || canReach(s) !== true) continue;
        const claim = Object.freeze({ id, name });
        claims.set(name, claim);
        return claim;
      }
      return null;
    }

    function release(c) {
      if (c && claims.get(c.name) === c) {
        confirmed.delete(c);
        claims.delete(c.name);
      }
    }

    function releaseByAgent(agentId) {
      if (!agentId) return null;
      for (const [name, claim] of claims.entries()) {
        if (claim.id === agentId) {
          confirmed.delete(claim);
          claims.delete(name);
          return name;
        }
      }
      return null;
    }

    function getClaim(agentId) {
      if (!agentId) return null;
      for (const claim of claims.values()) {
        if (claim.id === agentId) return claim;
      }
      return null;
    }

    function getOwner(seatName) {
      return claims.get(seatName)?.id || null;
    }

    function getSeat(seatName) {
      return seats.get(seatName) || null;
    }

    function hasSeat(seatName) {
      return seats.has(seatName);
    }

    function listSeats() {
      return [...seats.values()];
    }

    function reset() {
      claims.clear();
    }

    function pose(c, agent) {
      if (!c || claims.get(c.name) !== c || agent.id !== c.id || !agent.ready) return null;
      const s = seats.get(c.name);
      if (!s || !confirmed.has(c) || !arrived(c, agent) || s.floor !== agent.floor || agent.phase !== 'seated') return null;
      const key = { left: 'loungeSide', right: 'loungeSide', front: 'loungeFront', back: 'recline' }[s.facing];
      return key ? { key, x: s.hip[0], y: s.hip[1], flip: s.facing === 'left' } : null;
    }

    return {
      reserve,
      release,
      releaseByAgent,
      getClaim,
      getOwner,
      getSeat,
      hasSeat,
      listSeats,
      reset,
      beginSit,
      isConfirmed,
      pose,
      arrived,
    };
  }

  let activeManager = null;

  function initFromMap(map) {
    if (!map?.seats?.length) return activeManager;
    const prevClaims = activeManager
      ? activeManager.listSeats()
        .map((s) => {
          const id = activeManager.getOwner(s.name);
          return id ? { seat: s.name, id, wasConfirmed: activeManager.isConfirmed(activeManager.getClaim(id)) } : null;
        })
        .filter(Boolean)
      : [];
    const next = createSeating(map.seats);
    for (const item of prevClaims) {
      const claim = next.reserve(item.id, [item.seat], () => true);
      if (claim && item.wasConfirmed) {
        const slot = next.getSeat(item.seat);
        if (slot) next.beginSit(claim, { id: item.id, floor: slot.floor, ready: true, x: slot.approach[0], y: slot.approach[1] });
      }
    }
    activeManager = next;
    return activeManager;
  }

  function getManager(map = null) {
    if (!activeManager && map?.seats?.length) return initFromMap(map);
    return activeManager;
  }

  function isSeatedClip(clipName, engine = 'v7') {
    if (!clipName) return false;
    if (engine === 'v6') return SEATED_V6_CLIPS.has(clipName);
    if (engine === 'v4') return SEATED_V4_CLIPS.has(clipName);
    return SEATED_V7_CLIPS.has(clipName);
  }

  /**
   * Validasi ketat 8 syarat duduk yang dipakai bersama oleh FSM karakter, evaluator sprite,
   * DAN tahap renderer terakhir sebelum menggambar frame duduk V4/V5/V6/V7 ke canvas.
   */
  function validateSeatedRender(ch, opts = {}) {
    if (!ch) return { ok: false, reason: 'missing_agent' };
    const seat = ch.seatTarget;
    if (!seat) return { ok: false, reason: 'missing_seat_target' };

    // Workstation meja kerja memakai aturan khusus meja kerja (bukan kursi santai).
    if (seat.kind === 'desk') {
      const validDeskState = ch.animState === 'working' || ch.animState === 'sitting_down' || ch.animState === 'standing_up';
      if (!validDeskState) return { ok: false, reason: 'invalid_desk_state' };
      if (ch.onStairs) return { ok: false, reason: 'on_stairs' };
      return { ok: true, kind: 'desk', seatId: seat.id || `desk_${ch.deskIndex}` };
    }

    if (seat.kind !== 'activity') return { ok: false, reason: 'unknown_seat_kind' };

    const seatId = seat.furnitureId || seat.id;
    if (!seatId) return { ok: false, reason: 'missing_seat_id' };

    // 1 & 2. Seat ID valid dan furniture terdaftar dengan hipAnchor valid.
    const mgr = opts.manager || activeManager;
    const slot = mgr ? mgr.getSeat?.(seatId) : null;
    if (mgr && !slot) return { ok: false, reason: 'unregistered_seat' };

    const hipX = slot ? slot.hip[0] : seat.hipX;
    const hipY = slot ? slot.hip[1] : seat.hipY;
    if (!Number.isFinite(hipX) || !Number.isFinite(hipY)) {
      return { ok: false, reason: 'invalid_hip_anchor' };
    }

    // 3. Reservasi dimiliki karakter ini (klaim hidup, identik, & sudah dikonfirmasi beginSit).
    const seatFloorId = seat.floorId || (slot?.floor === 2 ? 'floor-2' : 'floor-1');
    const seatFloorNum = seatFloorId === 'floor-2' ? 2 : 1;
    if (mgr) {
      if (!ch.seatClaim || mgr.getClaim(ch.id) !== ch.seatClaim || ch.seatClaim.name !== seatId) {
        return { ok: false, reason: 'invalid_reservation_claim' };
      }
      if (!mgr.isConfirmed(ch.seatClaim)) {
        return { ok: false, reason: 'sit_not_confirmed_via_beginSit' };
      }
      // Pertahankan posisi navigasi (navX, navY) di approach saat duduk (seating.mjs invariant).
      const navX = Number.isFinite(ch.navX) ? ch.navX : seat.approachX;
      const navY = Number.isFinite(ch.navY) ? ch.navY : seat.approachY;
      const readyForCheck = ch.animState === 'standing_up' ? true : (ch.status === 'ready' || Boolean(ch.groupDiscussing));
      if (!mgr.arrived(ch.seatClaim, { id: ch.id, floor: seatFloorNum, ready: readyForCheck, x: navX, y: navY })) {
        return { ok: false, reason: 'nav_not_at_approach' };
      }
    }

    // 4. Lantai karakter sesuai dengan lantai furniture.
    if (ch.floorId && ch.floorId !== seatFloorId) {
      return { ok: false, reason: 'floor_mismatch' };
    }

    // 5. Perjalanan sudah selesai (tidak sedang berjalan atau di tangga).
    const waypointsPending = Array.isArray(ch.waypoints) && typeof ch.waypointIndex === 'number' && ch.waypointIndex < ch.waypoints.length;
    if (ch.onStairs || ch.animState === 'walk' || waypointsPending) {
      return { ok: false, reason: 'walk_incomplete' };
    }

    // 6. State transisi duduk / duduk aktif / berdiri sah.
    const state = ch.animState;
    const isTransition = state === 'sitting_down' || state === 'standing_up';
    const isSeatedActive = state === 'seated_idle';
    if (!isTransition && !isSeatedActive) {
      return { ok: false, reason: 'not_in_seated_state' };
    }
    if (isSeatedActive && (ch.sitProgress || 0) < 0.999) {
      return { ok: false, reason: 'sit_transition_incomplete' };
    }
    if (isSeatedActive && ch.seatPhase && ch.seatPhase !== SEAT_PHASES.SEATED_ACTIVITY) {
      return { ok: false, reason: 'seat_phase_mismatch' };
    }

    // 7. Render position terkunci tepat pada hipAnchor saat SEATED_ACTIVITY.
    if (isSeatedActive && Number.isFinite(opts.renderX) && Number.isFinite(opts.renderY)) {
      const dist = Math.hypot(opts.renderX - hipX, opts.renderY - hipY);
      if (dist > 2.0) {
        return { ok: false, reason: 'render_off_hip_anchor', dist };
      }
    }

    // 8. Aktivitas & klip cocok dengan furniture — area TV WAJIB V7 back-facing (tidak boleh V6 depan!).
    const clipEngine = opts.engine || (ch.v7Clip ? 'v7' : ch.v6Clip ? 'v6' : 'v4');
    const clipName = opts.clipName || ch.v7Clip || ch.v6Clip || null;
    if (TV_SEAT_IDS.has(seatId)) {
      if (clipEngine !== 'v7' || !clipName || !TV_ALLOWED_V7_CLIPS.has(clipName)) {
        return { ok: false, reason: 'tv_requires_v7_back_clip' };
      }
      const actType = ch.idlePlan?.activityType;
      if (actType && !TV_ALLOWED_ACTIVITIES.has(actType)) {
        return { ok: false, reason: 'tv_activity_mismatch' };
      }
    }

    return {
      ok: true,
      kind: 'activity',
      seatId,
      hipX,
      hipY,
      floorId: seatFloorId,
    };
  }

  return {
    BUILD_VERSION,
    SEAT_PHASES,
    SEATED_V7_CLIPS,
    SEATED_V6_CLIPS,
    SEATED_V4_CLIPS,
    TV_SEAT_IDS,
    TV_ALLOWED_V7_CLIPS,
    V6_HIP_OFFSET,
    getV6HipOffset,
    cushions,
    createSeating,
    initFromMap,
    getManager,
    isSeatedClip,
    validateSeatedRender,
  };
})();
