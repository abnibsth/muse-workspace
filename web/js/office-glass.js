// --- Virtual AI Office V8.1: Glass Partitions, Automatic Sliding Doors, Queue & Meeting Room V9 Infrastructure ---
// Memakai satu sumber kebenaran Glass81.rooms (koordinat peta asli 1672 x 941) dari web/Office-V8.1/glass.js.

const OfficeGlass = (() => {
  const BUILD_VERSION = 'v8.1';
  const LAYER_BASE = '/Office-V8.1/layers';
  const DOOR_HALF_W = 32;
  const WALL_HALF_T = 4;
  const AGENT_RADIUS = 6;
  const PET_RADIUS = 5;

  const LAYER_KEYS = [
    'leaf-1',
    'leaf1',
    'meeting-foot', 'meeting-north', 'meeting-south',
    'studio-foot', 'studio-north', 'studio-south',
    'focus-foot', 'focus-north', 'focus-south',
  ];

  let state = null;
  let openState = null;
  const images = {};
  const listeners = new Set();
  // Antrean FIFO dua arah per pintu ruangan; agen yang keluar ('out') selalu diprioritaskan di depan yang masuk ('in').
  const queues = new Map(); // roomId -> [{ id, dir: 'out'|'in', ts }]
  const activeCrossers = new Map(); // roomId -> { id, dir, sinceMs } | null

  function hasEngine() {
    return typeof Glass81 !== 'undefined' && Array.isArray(Glass81.rooms);
  }

  function ensureInit() {
    if (!hasEngine()) return null;
    if (!state) {
      state = Glass81.init();
      openState = Glass81.init();
      for (const r of Glass81.rooms) {
        openState[r.id].p = 1;
        queues.set(r.id, []);
        activeCrossers.set(r.id, null);
      }
    }
    return state;
  }

  function reset() {
    if (!hasEngine()) return;
    state = Glass81.init();
    openState = Glass81.init();
    for (const r of Glass81.rooms) {
      openState[r.id].p = 1;
      queues.set(r.id, []);
      activeCrossers.set(r.id, null);
    }
  }

  function notifyReady() {
    for (const fn of listeners) {
      try { fn(); } catch { /* abaikan */ }
    }
  }

  function onAssetLoad(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function preloadLayers() {
    if (typeof Image === 'undefined') return;
    for (const key of LAYER_KEYS) {
      if (images[key]) continue;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => notifyReady();
      img.onerror = () => {};
      img.src = `${LAYER_BASE}/${key}.png`;
      images[key] = img;
    }
  }

  function assetsReady() {
    return LAYER_KEYS.every((k) => images[k] && images[k].complete && images[k].naturalWidth > 0);
  }

  function rooms() {
    return hasEngine() ? Glass81.rooms : [];
  }

  function getRoom(roomId) {
    return rooms().find((r) => r.id === roomId) || null;
  }

  function floorNum(floorId) {
    return floorId === 'floor-2' || floorId === 2 ? 2 : 1;
  }

  /**
   * Mengembalikan ID ruangan apabila titik (x, y) berada di dalam interior ruangan kaca.
   */
  function roomOfPoint(floor, x, y, margin = 0) {
    const f = floorNum(floor);
    for (const r of rooms()) {
      if (r.floor !== f) continue;
      if (x > r.x + margin && x < r.x + r.w - margin && y > r.y + margin && y < r.y + r.h - margin) {
        return r.id;
      }
    }
    return null;
  }

  /**
   * Mengembalikan urutan 3 titik portal [outer, threshold, inner] untuk masuk/keluar:
   * - Pintu utara ('n', meeting): masuk 0->1->2, keluar 2->1->0
   * - Pintu selatan ('s', studio/focus): masuk 2->1->0, keluar 0->1->2
   */
  function portalSequence(roomId, entering) {
    const r = getRoom(roomId);
    if (!r) return null;
    const [p0, p1, p2] = r.portal;
    const inOrder = r.side === 'n' ? [p0, p1, p2] : [p2, p1, p0];
    return entering ? inOrder : [...inOrder].reverse();
  }

  /**
   * Mengecek apakah titik (x, y) sedang berada di zona ambang pintu ruangan tertentu.
   */
  function isInDoorThreshold(roomId, floor, x, y, radius = AGENT_RADIUS) {
    const r = getRoom(roomId);
    if (!r || floorNum(floor) !== r.floor) return false;
    return Math.abs(x - r.gate) <= DOOR_HALF_W + radius + 4
      && Math.abs(y - r.base) <= Math.max(14, radius + WALL_HALF_T + 5);
  }

  function activeThresholdRoom(floor, x, y, radius = AGENT_RADIUS) {
    for (const r of rooms()) {
      if (isInDoorThreshold(r.id, floor, x, y, radius)) return r.id;
    }
    return null;
  }

  // --- Antrean Pintu FIFO Dua Arah (Prioritas Agen Keluar) ---
  function requestDoorPass(roomId, actorId, direction = 'in') {
    ensureInit();
    const q = queues.get(roomId);
    if (!q || !actorId) return;
    const existing = q.find((e) => e.id === actorId);
    if (existing) {
      existing.dir = direction;
      return;
    }
    q.push({ id: actorId, dir: direction === 'out' ? 'out' : 'in', ts: Date.now() });
    // Prioritaskan 'out' di depan 'in' sambil mempertahankan urutan FIFO dalam arah yang sama.
    q.sort((a, b) => {
      if (a.dir !== b.dir) return a.dir === 'out' ? -1 : 1;
      return a.ts - b.ts;
    });
  }

  function releaseDoorPass(roomId, actorId) {
    if (!actorId) return;
    const targets = roomId ? [roomId] : [...queues.keys()];
    for (const rid of targets) {
      const q = queues.get(rid);
      if (q) {
        const idx = q.findIndex((e) => e.id === actorId);
        if (idx !== -1) q.splice(idx, 1);
      }
      const cur = activeCrossers.get(rid);
      if (cur && cur.id === actorId) {
        activeCrossers.set(rid, null);
      }
    }
  }

  function requiredGap(radius = AGENT_RADIUS) {
    return Math.max(29, radius + 2);
  }

  function doorGap(roomId) {
    const st = ensureInit();
    if (!st || !st[roomId]) return DOOR_HALF_W;
    return Glass81.gap(st[roomId]);
  }

  function doorOpenPct(roomId) {
    return Math.round((doorGap(roomId) / DOOR_HALF_W) * 100);
  }

  /**
   * Memastikan agen boleh melintasi pintu:
   * 1. Bukaan pintu cukup lebar (gap >= max(29, radius + 2)).
   * 2. Agen memegang giliran terdepan di antrean (atau sudah berada di ambang pintu menyelesaikan lintasan).
   */
  function canCrossDoor(roomId, actorId, radius = AGENT_RADIUS) {
    const st = ensureInit();
    if (!st || !st[roomId]) return true;
    if (Glass81.gap(st[roomId]) < requiredGap(radius)) return false;

    const cur = activeCrossers.get(roomId);
    if (cur && cur.id === actorId) return true;
    if (cur && cur.id !== actorId) return false;

    const q = queues.get(roomId) || [];
    if (q.length === 0 || q[0].id === actorId) {
      const dir = q[0]?.dir || 'in';
      activeCrossers.set(roomId, { id: actorId, dir, sinceMs: Date.now() });
      return true;
    }
    return false;
  }

  /**
   * Panggil sekali per tick simulasi dengan seluruh penghuni (agen + kucing).
   * Menggunakan substep otomatis saat delta frame besar agar transisi & sensor tetap presisi.
   */
  function tick(characters, pet, dtSeconds) {
    const st = ensureInit();
    if (!st) return;
    const total = Math.max(0, Math.min(0.25, Number(dtSeconds) || 0));
    if (total <= 0) return;

    const occupants = [];
    const aliveIds = new Set();
    for (const ch of characters || []) {
      if (!ch || ch.onStairs) continue;
      aliveIds.add(ch.id);
      const x = Number.isFinite(ch.navX) && (ch.animState === 'seated_idle' || ch.animState === 'working')
        ? (ch.renderX ?? ch.wx)
        : ch.wx;
      const y = Number.isFinite(ch.navY) && (ch.animState === 'seated_idle' || ch.animState === 'working')
        ? (ch.renderY ?? ch.wy)
        : ch.wy;
      occupants.push({
        id: ch.id,
        floor: floorNum(ch.floorId),
        x,
        y,
        radius: AGENT_RADIUS,
        door: ch.doorIntent || null,
      });
    }
    if (pet && pet.active && !pet.onStairs) {
      aliveIds.add('__office_pet__');
      occupants.push({
        id: '__office_pet__',
        floor: floorNum(pet.floorId),
        x: pet.wx,
        y: pet.wy,
        radius: PET_RADIUS,
        door: pet.doorIntent || null,
      });
    }

    // Bersihkan antrean / crosser yang sudah hilang atau sudah jauh melewati ambang pintu.
    for (const r of rooms()) {
      const q = queues.get(r.id);
      if (q) {
        for (let i = q.length - 1; i >= 0; i--) {
          if (!aliveIds.has(q[i].id)) q.splice(i, 1);
        }
      }
      const cur = activeCrossers.get(r.id);
      if (cur) {
        const occ = occupants.find((o) => o.id === cur.id);
        const nearDoor = occ && occ.floor === r.floor
          && Math.abs(occ.x - r.gate) <= DOOR_HALF_W + 24
          && Math.abs(occ.y - r.base) <= 28;
        if (!occ || (!nearDoor && occ.door !== r.id)) {
          activeCrossers.set(r.id, null);
        }
      }
    }

    const steps = Math.max(1, Math.ceil(total / 0.04));
    const subDt = total / steps;
    for (let i = 0; i < steps; i++) {
      Glass81.tick(st, occupants, subDt);
    }
  }

  /**
   * Swept collision nyata terhadap seluruh sekat kaca dan daun pintu pada state saat ini.
   */
  function canMove(floor, from, to, radius = AGENT_RADIUS) {
    const st = ensureInit();
    if (!st) return true;
    return Glass81.canMove(st, floorNum(floor), from, to, radius);
  }

  /**
   * Collision terhadap sekat statis saja (seolah seluruh pintu terbuka), dipakai pathfinder untuk merencanakan rute melalui portal.
   */
  function canMoveStatic(floor, from, to, radius = AGENT_RADIUS) {
    ensureInit();
    if (!openState) return true;
    return Glass81.canMove(openState, floorNum(floor), from, to, radius);
  }

  function wallBoxes(roomId = null) {
    const st = ensureInit();
    if (!st) return [];
    const target = roomId ? rooms().filter((r) => r.id === roomId) : rooms();
    const out = [];
    for (const r of target) {
      for (const b of Glass81.boxes(r, st)) out.push({ roomId: r.id, floor: r.floor, box: b });
    }
    return out;
  }

  // --- Persiapan Struktur Live Team Meeting V9 ---
  function getRoomStatus(roomId, characters = [], map = null) {
    const r = getRoom(roomId);
    const st = ensureInit();
    if (!r || !st) return null;
    const s = st[r.id];
    const occupants = (characters || [])
      .filter((ch) => !ch.onStairs && roomOfPoint(ch.floorId, ch.wx, ch.wy) === r.id)
      .map((ch) => ch.id);

    const seatObjs = (map?.activities || []).filter(
      (a) => a.canSit && roomOfPoint(a.floorId, a.hipX, a.hipY) === r.id,
    );
    const mgr = typeof OfficeSeating !== 'undefined' ? OfficeSeating.getManager?.(map) : null;
    const reservedSeats = [];
    const availableSeats = [];
    for (const a of seatObjs) {
      const sid = a.furnitureId || a.id;
      const owner = mgr?.getOwner?.(sid) || (typeof OfficeBehavior !== 'undefined' ? OfficeBehavior.getOwner?.(a.id) : null);
      if (owner) reservedSeats.push({ seatId: sid, activityId: a.id, owner });
      else availableSeats.push(sid);
    }

    const q = queues.get(r.id) || [];
    const entryQueue = q.filter((e) => e.dir === 'in').map((e) => e.id);
    const exitQueue = q.filter((e) => e.dir === 'out').map((e) => e.id);
    const g = Glass81.gap(s);

    return {
      roomId: r.id,
      label: r.label,
      floor: r.floor,
      floorId: r.floor === 2 ? 'floor-2' : 'floor-1',
      doorState: {
        openPct: Math.round((g / DOOR_HALF_W) * 100),
        gap: Math.round(g * 10) / 10,
        p: Math.round(s.p * 1000) / 1000,
        isOpen: g >= requiredGap(AGENT_RADIUS),
        opening: s.wait > 0 && s.p < 0.99,
        closing: s.wait <= 0 && s.p > 0.01,
        activeCrosser: activeCrossers.get(r.id)?.id || null,
      },
      occupancy: occupants,
      availableSeats,
      reservedSeats,
      entryQueue,
      exitQueue,
      available: availableSeats.length > 0,
    };
  }

  function listRoomStatuses(characters = [], map = null) {
    return rooms().map((r) => getRoomStatus(r.id, characters, map)).filter(Boolean);
  }

  // --- Rendering Per-Ruang + Refleksi Cahaya Waktu Nyata ---
  function paintRoomShadow(ctx, room) {
    const st = ensureInit();
    if (!st || !room) return;
    const img = images[`${room.id}-foot`];
    if (!img || !img.complete || img.naturalWidth <= 0) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, room.x - 12, room.y - 60);
    ctx.restore();
  }

  function paintAllShadows(ctx) {
    for (const r of rooms()) paintRoomShadow(ctx, r);
  }

  function paintRoomLayer(ctx, room, layer, env = null) {
    const st = ensureInit();
    if (!st || !room || (layer !== 'north' && layer !== 'south')) return;
    const img = images[`${room.id}-${layer}`];
    if (!img || !img.complete || img.naturalWidth <= 0) return;
    const s = st[room.id];
    const d = Glass81.gap(s);
    const isDoorSide = (layer === 'north') === (room.side === 'n');
    const alpha = layer === 'north' ? s.rear : s.fade;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = alpha;

    // 1. Daun pintu geser dua arah meluncur di rel
    if (isDoorSide) {
      for (const j of [-1, 1]) {
        const leaf = images[`leaf${j}`];
        if (leaf && leaf.complete && leaf.naturalWidth > 0) {
          ctx.drawImage(leaf, Math.round(room.gate + (j < 0 ? -DOOR_HALF_W : 0) + j * d), room.base - 47);
        }
      }
    }

    // 2. Kusen, kaca, tiang sudut & planter bawaan layer
    ctx.drawImage(img, room.x - 12, room.y - 60);

    // 3. Pantulan cahaya halus kaca mengikuti fase waktu lokal (tanpa glow berlebihan)
    if (env && env.prefs?.lighting !== false) {
      const z = layer === 'north' ? room.y : room.y + room.h;
      const warmth = env.warmth || 0;
      const darkness = env.darkness || 0;
      let sheenColor = null;
      if (warmth > 0.25) {
        sheenColor = `rgba(255, 224, 178, ${(0.07 * warmth).toFixed(3)})`;
      } else if (darkness > 0.35) {
        sheenColor = `rgba(176, 214, 245, ${(0.055 * darkness).toFixed(3)})`;
      } else {
        sheenColor = 'rgba(255, 255, 255, 0.045)';
      }
      if (sheenColor) {
        ctx.fillStyle = sheenColor;
        if (isDoorSide) {
          const leftW = Math.max(0, room.gate - DOOR_HALF_W - room.x - 6);
          const rightX = room.gate + DOOR_HALF_W + 3;
          const rightW = Math.max(0, room.x + room.w - rightX - 3);
          if (leftW > 0) ctx.fillRect(room.x + 3, z - 41, leftW, 14);
          if (rightW > 0) ctx.fillRect(rightX, z - 41, rightW, 14);
        } else {
          ctx.fillRect(room.x + 3, z - 41, Math.max(0, room.w - 6), 14);
        }
      }
    }

    // 4. Indikator LED sensor pintu yang halus
    if (isDoorSide) {
      ctx.fillStyle = s.p > 0.98 ? '#57edbe' : '#ffcb75';
      ctx.fillRect(room.gate - 2, room.base - 46, 5, 2);
    }

    ctx.restore();
  }

  // --- Debug Overlay V8.1 (Collision, Trigger Area, Bukaan %, Antrean, Radius, Jalur) ---
  function drawDebug(ctx, map, characters = [], pet = null) {
    const st = ensureInit();
    if (!st) return;
    ctx.save();
    for (const r of rooms()) {
      const s = st[r.id];
      const pct = Math.round((Glass81.gap(s) / DOOR_HALF_W) * 100);
      const status = getRoomStatus(r.id, characters, map);

      // 1. Trigger & sensor zone pintu
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(r.gate - 52, r.base - 45, 104, 90);
      ctx.fillRect(r.gate - 44, r.base - 15, 88, 30);
      ctx.setLineDash([]);

      // 2. Collision boxes aktif (tembok + daun pintu saat ini)
      ctx.fillStyle = 'rgba(244, 63, 94, 0.42)';
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.95)';
      ctx.lineWidth = 1.2;
      for (const [x0, y0, x1, y1] of Glass81.boxes(r, st)) {
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      }

      // 3. Portal waypoints (3 titik lintasan pintu)
      ctx.fillStyle = '#34d399';
      for (const [px, py] of r.portal) {
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4. Label status ruangan (bukaan %, occupancy, antrean)
      const qTotal = (status?.entryQueue.length || 0) + (status?.exitQueue.length || 0);
      const badge = `${r.label} ${pct}% · Occ:${status?.occupancy.length || 0} · Q:${qTotal}`;
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Consolas, monospace';
      const tw = ctx.measureText(badge).width + 10;
      ctx.fillStyle = 'rgba(10, 12, 18, 0.88)';
      ctx.fillRect(r.gate - tw / 2, r.base - 64, tw, 15);
      ctx.fillStyle = pct >= 90 ? '#6ee7b7' : '#fde68a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, r.gate, r.base - 56.5);
    }

    // 5. Jalur navigasi aktif & radius collision kaki setiap agen + kucing
    for (const ch of characters || []) {
      const fx = ch.navX ?? ch.wx;
      const fy = ch.navY ?? ch.wy;
      ctx.strokeStyle = ch.doorIntent ? '#fbbf24' : '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(fx, fy, AGENT_RADIUS, 0, Math.PI * 2);
      ctx.stroke();

      if (Array.isArray(ch.waypoints) && ch.waypointIndex < ch.waypoints.length) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ch.wx, ch.wy);
        for (let i = ch.waypointIndex; i < ch.waypoints.length; i++) {
          ctx.lineTo(ch.waypoints[i].x, ch.waypoints[i].y);
        }
        ctx.stroke();
      }
    }
    if (pet && pet.active) {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pet.wx, pet.wy, PET_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  return {
    BUILD_VERSION,
    AGENT_RADIUS,
    PET_RADIUS,
    DOOR_HALF_W,
    LAYER_KEYS,
    hasEngine,
    ensureInit,
    reset,
    preloadLayers,
    assetsReady,
    onAssetLoad,
    rooms,
    getRoom,
    roomOfPoint,
    portalSequence,
    isInDoorThreshold,
    activeThresholdRoom,
    requestDoorPass,
    releaseDoorPass,
    canCrossDoor,
    requiredGap,
    doorGap,
    doorOpenPct,
    tick,
    canMove,
    canMoveStatic,
    wallBoxes,
    getRoomStatus,
    listRoomStatuses,
    paintAllShadows,
    paintRoomShadow,
    paintRoomLayer,
    drawDebug,
    getState: () => ensureInit(),
  };
})();
