// --- Virtual AI Office: V3 Character Manager, Persistence & Status FSM ---

const OfficeCharacters = (() => {
  const STORAGE_KEY = 'mw_office_v3_chars';
  const COMPLETED_DURATION_MS = 4800;

  let localCache = loadLocalCache();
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

  function getSpriteId(account) {
    const raw = account?.character?.sprite_id || localCache[account?.id];
    return OfficeSprites.normalizeSpriteId(raw, account?.id);
  }

  async function saveSpriteId(accountId, spriteId) {
    const clean = OfficeSprites.normalizeSpriteId(spriteId, accountId);
    localCache[accountId] = clean;
    writeLocalCache();

    const entity = entities.get(accountId);
    if (entity) entity.spriteId = clean;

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
    else if (seen?.working || busySet.has(acc.id)) raw = 'working';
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
      if (ch.id === excludeId) continue;
      set.add(Math.round(ch.ty) * map.cols + Math.round(ch.tx));
    }
    return set;
  }

  function deskTargetFor(map, index) {
    const desk = map.desks[index % map.desks.length];
    return {
      desk,
      x: desk.seatX,
      y: desk.seatY,
      cellX: desk.cellX,
      cellY: desk.cellY,
    };
  }

  function pickRestSpot(map, index) {
    if (!map.restSpots.length) return { x: 10, y: 21 };
    return map.restSpots[index % map.restSpots.length];
  }

  function pickWanderSpot(map, ch) {
    const taken = occupiedKeySet(map, ch.id);
    const pool = map.wanderSpots.filter((s) => !taken.has(s.y * map.cols + s.x));
    const list = pool.length ? pool : map.wanderSpots;
    if (!list.length) return { x: Math.round(ch.tx), y: Math.round(ch.ty) };
    const far = list.filter((s) => Math.abs(s.x - ch.tx) + Math.abs(s.y - ch.ty) >= 5);
    const source = far.length ? far : list;
    return source[Math.floor(Math.random() * source.length)];
  }

  /**
   * Sinkronisasi 1-ke-1 dengan daftar akun Muse aktual.
   * Tidak pernah membuat karakter akun fiktif.
   */
  function sync(accounts, map, glanceMap, unreadMap, busySet, waitingSet) {
    const now = performance.now();
    const activeIds = new Set(accounts.map((a) => a.id));

    for (const id of [...entities.keys()]) {
      if (!activeIds.has(id)) {
        entities.delete(id);
        prevStateMeta.delete(id);
        if (localCache[id]) {
          delete localCache[id];
          writeLocalCache();
        }
      }
    }

    accounts.forEach((acc, index) => {
      const status = computeStatus(acc, glanceMap, unreadMap, busySet, waitingSet, now);
      const { desk } = deskTargetFor(map, index);
      let ch = entities.get(acc.id);

      if (!ch) {
        let spawn;
        if (status === 'working' && desk) {
          spawn = { x: desk.seatX, y: desk.seatY };
        } else if (status === 'offline') {
          spawn = pickRestSpot(map, index);
        } else {
          const spot = map.spawnSpots[index % map.spawnSpots.length] || { x: 23, y: 20 };
          spawn = { x: spot.x, y: spot.y };
        }

        ch = {
          id: acc.id,
          alias: acc.alias,
          orderIndex: index,
          deskIndex: desk.index,
          spriteId: getSpriteId(acc),
          status,
          prevStatus: status,
          // Posisi halus dalam koordinat grid (float untuk interpolasi smooth)
          tx: spawn.x,
          ty: spawn.y,
          dir: 'down',
          activity: status === 'working' ? 'working' : status === 'offline' ? 'offline' : 'idle',
          path: [],
          finalPos: null,
          idleTimer: 2.2 + (index % 4) * 1.1 + Math.random() * 2.4,
          animPhase: Math.random() * 6.28,
          particles: [],
          particleTimer: 0,
          spawnAlpha: 0,
        };
        entities.set(acc.id, ch);
      } else {
        ch.alias = acc.alias;
        ch.orderIndex = index;
        ch.deskIndex = desk.index;
        if (acc.character?.sprite_id) {
          ch.spriteId = OfficeSprites.normalizeSpriteId(acc.character.sprite_id, acc.id);
        }
        if (ch.status !== status) {
          onStatusChange(ch, status, map);
        }
      }
    });
  }

  function onStatusChange(ch, nextStatus, map) {
    ch.prevStatus = ch.status;
    ch.status = nextStatus;
    ch.finalPos = null;

    if (nextStatus === 'working') {
      const target = deskTargetFor(map, ch.orderIndex);
      if (Math.hypot(ch.tx - target.x, ch.ty - target.y) < 0.25) {
        ch.tx = target.x;
        ch.ty = target.y;
        ch.path = [];
        ch.activity = 'working';
      } else {
        ch.path = OfficeMap.findPath(map, ch.tx, ch.ty, target.cellX, target.cellY, occupiedKeySet(map, ch.id));
        ch.finalPos = { x: target.x, y: target.y };
        ch.activity = ch.path.length ? 'walk' : 'working';
      }
    } else if (nextStatus === 'approval') {
      ch.path = [];
      ch.activity = 'idle';
    } else if (nextStatus === 'completed') {
      ch.path = [];
      ch.activity = 'celebrate';
      spawnCelebrationBurst(ch);
    } else if (nextStatus === 'offline') {
      const rest = pickRestSpot(map, ch.orderIndex);
      if (Math.hypot(ch.tx - rest.x, ch.ty - rest.y) < 0.25) {
        ch.tx = rest.x;
        ch.ty = rest.y;
        ch.path = [];
        ch.activity = 'offline';
      } else {
        ch.path = OfficeMap.findPath(map, ch.tx, ch.ty, rest.x, rest.y, occupiedKeySet(map, ch.id));
        ch.finalPos = { x: rest.x, y: rest.y };
        ch.activity = ch.path.length ? 'walk' : 'offline';
      }
    } else {
      ch.activity = 'idle';
      ch.idleTimer = 1.8 + Math.random() * 2.8;
    }
  }

  function spawnCelebrationBurst(ch) {
    const colors = ['#48c78e', '#f7c948', '#58b4ff', '#ffffff'];
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12 + (Math.random() - 0.5) * 0.4;
      const speed = 24 + Math.random() * 30;
      ch.particles.push({
        kind: 'sparkle',
        x: (Math.random() - 0.5) * 16,
        y: -58 + (Math.random() - 0.5) * 16,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 26,
        life: 0.9 + Math.random() * 0.65,
        maxLife: 1.5,
        color: colors[i % colors.length],
        size: 4,
      });
    }
  }

  function update(dt, map, motionEnabled, accounts, glanceMap, unreadMap, busySet, waitingSet) {
    const now = performance.now();
    for (const acc of accounts) {
      const ch = entities.get(acc.id);
      if (!ch) continue;
      const freshStatus = computeStatus(acc, glanceMap, unreadMap, busySet, waitingSet, now);
      if (freshStatus !== ch.status) {
        onStatusChange(ch, freshStatus, map);
      }
    }

    for (const ch of entities.values()) {
      ch.spawnAlpha = motionEnabled ? Math.min(1, ch.spawnAlpha + dt * 3.5) : 1;

      if (!motionEnabled) {
        if (ch.status === 'working') {
          const target = deskTargetFor(map, ch.orderIndex);
          ch.tx = target.x;
          ch.ty = target.y;
          ch.activity = 'working';
        } else if (ch.status === 'offline') {
          const rest = pickRestSpot(map, ch.orderIndex);
          ch.tx = rest.x;
          ch.ty = rest.y;
          ch.activity = 'offline';
        } else if (ch.status === 'completed') {
          ch.activity = 'celebrate';
        } else {
          ch.activity = 'idle';
        }
        ch.path = [];
        ch.particles.length = 0;
        continue;
      }

      // 1. Update partikel karakter
      for (let i = ch.particles.length - 1; i >= 0; i--) {
        const p = ch.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          ch.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'sparkle') p.vy += 45 * dt;
      }

      // 2. Smooth position interpolation mengikuti waypoint A*
      if (ch.path.length > 0) {
        const next = ch.path[0];
        const targetX = ch.path.length === 1 && ch.finalPos ? ch.finalPos.x : next.x;
        const targetY = ch.path.length === 1 && ch.finalPos ? ch.finalPos.y : next.y;
        const dx = targetX - ch.tx;
        const dy = targetY - ch.ty;
        const dist = Math.hypot(dx, dy);
        const speed = ch.status === 'working' ? 3.8 : ch.status === 'offline' ? 2.1 : 2.5;

        if (Math.abs(dx) >= Math.abs(dy)) ch.dir = dx >= 0 ? 'right' : 'left';
        else ch.dir = dy >= 0 ? 'down' : 'up';

        ch.activity = 'walk';
        if (dist <= speed * dt) {
          ch.tx = targetX;
          ch.ty = targetY;
          ch.path.shift();
        } else {
          ch.tx += (dx / dist) * speed * dt;
          ch.ty += (dy / dist) * speed * dt;
        }
      } else {
        // Sudah di titik tujuan -> jalankan perilaku sesuai status aktual
        if (ch.status === 'working') {
          const target = deskTargetFor(map, ch.orderIndex);
          if (Math.hypot(ch.tx - target.x, ch.ty - target.y) > 0.35) {
            ch.path = OfficeMap.findPath(map, ch.tx, ch.ty, target.cellX, target.cellY, occupiedKeySet(map, ch.id));
            ch.finalPos = { x: target.x, y: target.y };
          } else {
            ch.tx = target.x;
            ch.ty = target.y;
            ch.activity = 'working';
          }
        } else if (ch.status === 'approval') {
          ch.activity = 'idle';
        } else if (ch.status === 'completed') {
          ch.activity = 'celebrate';
          ch.particleTimer += dt;
          if (ch.particleTimer > 0.55) {
            ch.particleTimer = 0;
            ch.particles.push({
              kind: 'sparkle',
              x: (Math.random() - 0.5) * 32,
              y: -74,
              vx: (Math.random() - 0.5) * 18,
              vy: -30 - Math.random() * 16,
              life: 0.85,
              maxLife: 0.85,
              color: Math.random() > 0.5 ? '#48c78e' : '#f7c948',
              size: 4,
            });
          }
        } else if (ch.status === 'offline') {
          const rest = pickRestSpot(map, ch.orderIndex);
          if (Math.hypot(ch.tx - rest.x, ch.ty - rest.y) > 0.45) {
            ch.path = OfficeMap.findPath(map, ch.tx, ch.ty, rest.x, rest.y, occupiedKeySet(map, ch.id));
            ch.finalPos = { x: rest.x, y: rest.y };
          } else {
            ch.activity = 'offline';
            ch.particleTimer += dt;
            if (ch.particleTimer > 1.8) {
              ch.particleTimer = 0;
              ch.particles.push({
                kind: 'zzz',
                x: 18,
                y: -76,
                vx: 9,
                vy: -20,
                life: 1.8,
                maxLife: 1.8,
                text: Math.random() > 0.4 ? 'z' : 'Z',
              });
            }
          }
        } else {
          // Siap: bersantai sejenak lalu berjalan halus ke zona santai / ruangan lain
          ch.activity = 'idle';
          ch.idleTimer -= dt;
          if (ch.idleTimer <= 0) {
            const dest = pickWanderSpot(map, ch);
            const path = OfficeMap.findPath(map, ch.tx, ch.ty, dest.x, dest.y, occupiedKeySet(map, ch.id));
            if (path.length > 0) {
              ch.path = path;
              ch.finalPos = null;
              ch.idleTimer = 4.5 + Math.random() * 5.5;
            } else {
              ch.idleTimer = 2.5 + Math.random() * 2.5;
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
      if (ch.status === 'working' && ch.activity === 'working') {
        active.add(ch.deskIndex);
      }
    }
    return active;
  }

  return {
    sync,
    update,
    list,
    get,
    getSpriteId,
    saveSpriteId,
    activeDeskSet,
  };
})();
