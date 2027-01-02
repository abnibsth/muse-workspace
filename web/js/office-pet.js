// --- Advanced Office Cat V6: 4-Column V6 Atlas, Safe Two-Floor Pathfinding, Click Hearts & Agent Petting ---

const OfficePet = (() => {
  const COATS = {
    ginger: { main: '#e28a46', shade: '#b55d24', belly: '#fbe2c2', ear: '#f4a8a8', eye: '#1f2937' },
    tuxedo: { main: '#2a2e38', shade: '#14171f', belly: '#f4f6f9', ear: '#d99aa5', eye: '#84cc16' },
    cream:  { main: '#ead7b7', shade: '#bfa57f', belly: '#fff8ec', ear: '#f2b8b8', eye: '#3b82f6' },
    ash:    { main: '#8e96a4', shade: '#5d6575', belly: '#e2e6ed', ear: '#e5a3b0', eye: '#f59e0b' },
  };

  let externalSheet = null;
  const spriteCache = new Map();

  const pet = {
    active: false,
    wx: 836,
    wy: 740,
    floorId: 'floor-1',
    dir: 'right',
    state: 'sit', // walk | sit | sleep | play
    stateTimer: 6,
    clipElapsedMs: 0,
    waypoints: [],
    waypointIndex: 0,
    onStairs: false,
    doorIntent: null,
    followTargetId: null,
    pettedBy: null, // agentId currently petting the cat
    hearts: [], // { x, y, vx, vy, life, maxLife }
    ballPhase: 0,
  };

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  // Fallback prosedural 32x32 hanya dipakai bila cat.png V6 belum selesai didekode.
  function buildProceduralSheet(coatKey) {
    if (spriteCache.has(coatKey)) return spriteCache.get(coatKey);
    if (typeof document === 'undefined' || !document.createElement) return null;
    const c = COATS[coatKey] || COATS.ginger;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    for (let s = 0; s < 4; s++) {
      const ox = s * 32;
      px(ctx, ox + 9, 17, 14, 7, c.main);
      px(ctx, ox + 18, 11, 9, 8, c.main);
      px(ctx, ox + 11, 24, 3, 4, c.shade);
      px(ctx, ox + 18, 24, 3, 4, c.belly);
    }
    spriteCache.set(coatKey, canvas);
    return canvas;
  }

  function spawnHeart(count = 1) {
    for (let i = 0; i < count; i++) {
      pet.hearts.push({
        x: (Math.random() - 0.5) * 14,
        y: -30 - Math.random() * 8,
        vx: (Math.random() - 0.5) * 8,
        vy: -18 - Math.random() * 10,
        life: 1.35 + Math.random() * 0.45,
        maxLife: 1.8,
      });
    }
    if (pet.hearts.length > 16) pet.hearts.splice(0, pet.hearts.length - 16);
  }

  function drawPixelHeart(ctx, cx, cy, alpha) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const x = Math.round(cx - 3);
    const y = Math.round(cy - 3);
    px(ctx, x + 1, y, 2, 1, '#ff6b8b');
    px(ctx, x + 4, y, 2, 1, '#ff6b8b');
    px(ctx, x, y + 1, 7, 2, '#ff6b8b');
    px(ctx, x + 1, y + 3, 5, 1, '#f43f5e');
    px(ctx, x + 2, y + 4, 3, 1, '#f43f5e');
    px(ctx, x + 3, y + 5, 1, 1, '#e11d48');
    px(ctx, x + 1, y + 1, 1, 1, '#ffd1dc');
    ctx.restore();
  }

  function setState(nextState) {
    if (pet.state !== nextState) {
      pet.state = nextState;
      pet.clipElapsedMs = 0;
    }
  }

  function pickNextTarget(map, characters) {
    if (!map) return null;
    const roll = Math.random();
    // 1. Sesekali ikuti atau duduk di dekat agen (workstation atau santai)
    const candidates = (characters || []).filter((c) => !c.onStairs && (c.status === 'ready' || c.status === 'working'));
    if (roll < 0.34 && candidates.length) {
      const target = candidates[Math.floor(Math.random() * candidates.length)];
      const cell = OfficeMap.worldToCell(target.wx, target.wy, map.cell);
      const near = OfficeMap.nearestWalkable(map, cell.x + (Math.random() < 0.5 ? 2 : -2), cell.y + 1, target.floorId);
      pet.followTargetId = target.id;
      return { cell: { ...near, floorId: target.floorId }, endState: Math.random() < 0.35 ? 'play' : 'sit', duration: 10 + Math.random() * 14 };
    }
    pet.followTargetId = null;
    // 2. Tidur di dekat sofa atau taman indoor lantai 1 / 2
    if (roll < 0.68 && map.restSpots?.length) {
      const spot = map.restSpots[Math.floor(Math.random() * map.restSpots.length)];
      return { cell: { x: spot.x, y: spot.y, floorId: spot.floorId }, endState: 'sleep', duration: 18 + Math.random() * 24 };
    }
    // 3. Jelajah atau bermain di area terbuka
    if (map.wanderSpots?.length) {
      const spot = map.wanderSpots[Math.floor(Math.random() * map.wanderSpots.length)];
      return { cell: { x: spot.x, y: spot.y, floorId: spot.floorId }, endState: Math.random() < 0.45 ? 'play' : 'sit', duration: 9 + Math.random() * 12 };
    }
    return null;
  }

  function canBePetted() {
    return pet.active && !pet.onStairs && !pet.pettedBy && pet.state !== 'walk';
  }

  /**
   * Reservasi kucing untuk dielus agen. Pose pet V6 menghadap kanan, sehingga agen
   * berdiri tepat di sisi kiri kucing agar tangan menyentuh kepala kucing secara presisi.
   */
  function reserveForPetting(agentId, map) {
    if (!canBePetted() && pet.pettedBy !== agentId) return null;
    pet.pettedBy = agentId;
    pet.waypoints = [];
    pet.waypointIndex = 0;
    pet.onStairs = false;
    setState('sit');
    pet.dir = 'left';
    pet.stateTimer = 28;
    const targetX = Math.max(48, pet.wx - 22);
    const targetY = pet.wy + 2;
    const cell = map ? OfficeMap.worldToCell(targetX, targetY, map.cell) : { x: 40, y: 36 };
    const safe = map ? OfficeMap.nearestWalkable(map, cell.x, cell.y, pet.floorId) : cell;
    return {
      x: targetX,
      y: targetY,
      cellX: safe.x,
      cellY: safe.y,
      floorId: pet.floorId,
      facing: 'right',
    };
  }

  function releasePetting(agentId) {
    if (!agentId || pet.pettedBy === agentId) {
      pet.pettedBy = null;
      pet.stateTimer = Math.min(pet.stateTimer, 5);
    }
  }

  function hitTest(wx, wy) {
    if (!pet.active) return false;
    return Math.abs(wx - pet.wx) <= 22 && wy >= pet.wy - 36 && wy <= pet.wy + 10;
  }

  function onClick() {
    if (!pet.active) return false;
    pet.waypoints = [];
    pet.waypointIndex = 0;
    pet.onStairs = false;
    setState(pet.state === 'sleep' ? 'sit' : 'play');
    pet.stateTimer = 8;
    spawnHeart(3);
    if (typeof OfficeAudio !== 'undefined') OfficeAudio.playCatMeow?.();
    return true;
  }

  function update(dt, map, characters, env) {
    const prefs = env?.prefs || (typeof OfficeEnvironment !== 'undefined' ? OfficeEnvironment.prefs : null);
    if (!prefs?.petEnabled || !map) {
      pet.active = false;
      pet.pettedBy = null;
      return;
    }
    pet.active = true;
    if (typeof OfficeSprites !== 'undefined') OfficeSprites.ensureV6CatAtlas?.();

    const motion = Boolean(env?.motion ?? true);
    if (dt > 0) {
      for (let i = pet.hearts.length - 1; i >= 0; i--) {
        const h = pet.hearts[i];
        h.life -= dt;
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        if (h.life <= 0) pet.hearts.splice(i, 1);
      }
    }
    if (!motion || dt <= 0) return;

    const deltaMs = Math.min(100, dt * 1000);
    pet.clipElapsedMs += deltaMs;
    pet.ballPhase += dt * 4.2;

    if (pet.pettedBy) {
      // Tetap duduk tenang saat sedang dielus agen; lepaskan jika agen tidak lagi ada/ready.
      const owner = (characters || []).find((c) => c.id === pet.pettedBy);
      if (!owner || owner.status !== 'ready') {
        pet.pettedBy = null;
      } else {
        setState('sit');
        return;
      }
    }

    const activityMul = Math.max(0.4, Math.min(2, Number(prefs.petActivity) || 1));

    if (pet.state === 'walk' && pet.waypoints.length) {
      const useGlass = typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.();
      const speed = 42 * (Number(prefs.speed) || 1) * (0.8 + activityMul * 0.2);
      let timeLeft = Math.min(0.1, dt);
      let waitingDoor = false;
      while (pet.waypointIndex < pet.waypoints.length && timeLeft > 0.0001) {
        const wp = pet.waypoints[pet.waypointIndex];
        const nextWp = pet.waypoints[pet.waypointIndex + 1];
        if (useGlass && !pet.onStairs) {
          const dwp = wp?.doorPortal ? wp : (nextWp?.doorPortal && Math.hypot(nextWp.x - pet.wx, nextWp.y - pet.wy) < 50 ? nextWp : null);
          if (dwp) {
            pet.doorIntent = dwp.doorPortal;
            OfficeGlass.requestDoorPass(dwp.doorPortal, '__office_pet__', dwp.doorDir || 'in');
          } else if (pet.doorIntent && !OfficeGlass.isInDoorThreshold(pet.doorIntent, pet.floorId, pet.wx, pet.wy, OfficeGlass.PET_RADIUS)) {
            OfficeGlass.releaseDoorPass(pet.doorIntent, '__office_pet__');
            pet.doorIntent = null;
          }
          if (wp?.doorPortal && wp.doorStage === 'threshold' && !OfficeGlass.canCrossDoor(wp.doorPortal, '__office_pet__', OfficeGlass.PET_RADIUS)) {
            waitingDoor = true;
            break;
          }
        }
        const segSpeed = wp.onStairs ? speed * 0.68 : speed;
        const dx = wp.x - pet.wx;
        const dy = wp.y - pet.wy;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.5) {
          pet.wx = wp.x;
          pet.wy = wp.y;
          if (wp.floorTransition) pet.floorId = wp.floorTransition;
          if (useGlass && wp.doorPortal && wp.doorStage === 'clear') {
            OfficeGlass.releaseDoorPass(wp.doorPortal, '__office_pet__');
            if (pet.doorIntent === wp.doorPortal) pet.doorIntent = null;
          }
          pet.waypointIndex++;
          continue;
        }
        const step = Math.min(dist, segSpeed * timeLeft);
        const nx = pet.wx + (dx * step) / dist;
        const ny = pet.wy + (dy * step) / dist;
        if (useGlass && !pet.onStairs && !wp.onStairs && !OfficeGlass.canMove(pet.floorId, [pet.wx, pet.wy], [nx, ny], OfficeGlass.PET_RADIUS)) {
          if (wp?.doorPortal || nextWp?.doorPortal) {
            pet.doorIntent = wp?.doorPortal || nextWp?.doorPortal;
            waitingDoor = true;
            break;
          }
          // Jangan pernah menembus kaca!
          pet.waypoints = [];
          pet.waypointIndex = 0;
          setState('sit');
          pet.stateTimer = 4;
          return;
        }
        pet.wx = nx;
        pet.wy = ny;
        pet.onStairs = Boolean(wp.onStairs);
        if (Math.abs(dx) > 0.2) pet.dir = dx < 0 ? 'left' : 'right';
        timeLeft -= step / Math.max(1, segSpeed);
        if (step >= dist - 0.5) {
          pet.wx = wp.x;
          pet.wy = wp.y;
          if (wp.floorTransition) pet.floorId = wp.floorTransition;
          if (useGlass && wp.doorPortal && wp.doorStage === 'clear') {
            OfficeGlass.releaseDoorPass(wp.doorPortal, '__office_pet__');
            if (pet.doorIntent === wp.doorPortal) pet.doorIntent = null;
          }
          pet.waypointIndex++;
        }
      }
      if (waitingDoor) {
        // Duduk tenang sambil menunggu pintu kaca terbuka (bukan animasi jalan di tempat).
        pet.clipElapsedMs = 0;
        return;
      }
      if (pet.waypointIndex >= pet.waypoints.length) {
        if (pet.doorIntent && useGlass) {
          OfficeGlass.releaseDoorPass(pet.doorIntent, '__office_pet__');
          pet.doorIntent = null;
        }
        pet.waypoints = [];
        pet.waypointIndex = 0;
        pet.onStairs = false;
        setState(pet.nextEndState || 'sit');
        pet.stateTimer = (pet.nextDuration || 12) / activityMul;
      }
      return;
    }

    pet.stateTimer -= dt;
    if (pet.stateTimer <= 0) {
      const plan = pickNextTarget(map, characters);
      if (plan && typeof OfficeMap !== 'undefined' && typeof OfficeMap.findMultiFloorPath === 'function') {
        const goalWorld = OfficeMap.cellToWorld(plan.cell.x, plan.cell.y, map.cell);
        const path = OfficeMap.findMultiFloorPath(
          map,
          { x: pet.wx, y: pet.wy },
          goalWorld,
          pet.floorId,
          plan.cell.floorId || OfficeMap.floorIdForY(goalWorld.y),
          null,
          plan.cell,
        );
        if (path && path.length > 0) {
          pet.waypoints = path;
          pet.waypointIndex = 0;
          setState('walk');
          pet.nextEndState = plan.endState;
          pet.nextDuration = plan.duration;
          return;
        }
      }
      setState(pet.state === 'sleep' ? 'sit' : pet.state === 'sit' ? 'play' : 'sleep');
      pet.stateTimer = 10 / activityMul;
    }
  }

  function draw(ctx, env) {
    if (!pet.active) return;
    const prefs = env?.prefs || (typeof OfficeEnvironment !== 'undefined' ? OfficeEnvironment.prefs : {});
    const v6Img = externalSheet || (typeof OfficeSprites !== 'undefined' ? OfficeSprites.getV6CatAtlas?.() : null);
    const scaleFactor = Math.max(0.75, Math.min(1.5, (prefs.scale || 1.3) / 1.3));
    const flipX = pet.dir === 'left';

    ctx.save();
    // Contact shadow halus
    if (prefs.shadows !== false) {
      ctx.fillStyle = 'rgba(18, 22, 34, 0.26)';
      ctx.beginPath();
      ctx.ellipse(pet.wx, pet.wy + 1, 13 * scaleFactor, 4.6 * scaleFactor, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (v6Img) {
      // Atlas V6 resmi: 64x64, 4 kolom, anchor [32, 59], skala ~120% proporsional
      const spec = OfficeSprites.getV6CatSpec();
      const clipName = spec.clips[pet.state] ? pet.state : 'sit';
      const clip = spec.clips[clipName];
      const frame = OfficeSprites.selectV6Frame(clip, env?.motion === false ? 0 : pet.clipElapsedMs);
      const [cw, ch] = spec.cell || [64, 64];
      const [ax, ay] = spec.anchor || [32, 59];
      const cols = spec.columns || 4;
      const sx = (frame % cols) * cw;
      const sy = Math.floor(frame / cols) * ch;
      const drawScale = 0.78 * scaleFactor; // ~50px tinggi, ~120% lebih besar & jelas
      const dw = Math.round(cw * drawScale);
      const dh = Math.round(ch * drawScale);

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (env?.darkness > 0 && prefs.lighting !== false && 'filter' in ctx) {
        ctx.filter = `brightness(${(1 - 0.1 * env.darkness).toFixed(3)})`;
      }
      ctx.translate(Math.round(pet.wx), Math.round(pet.wy));
      if (flipX) ctx.scale(-1, 1);
      ctx.drawImage(v6Img, sx, sy, cw, ch, Math.round(-ax * drawScale), Math.round(-ay * drawScale), dw, dh);
      ctx.restore();
    } else {
      const sheet = buildProceduralSheet(prefs.petColor || 'ginger');
      if (sheet) {
        const dw = 38 * scaleFactor;
        const dh = 38 * scaleFactor;
        ctx.save();
        ctx.translate(Math.round(pet.wx), Math.round(pet.wy));
        if (flipX) ctx.scale(-1, 1);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sheet, 0, 0, 32, 32, -dw / 2, -dh + 4, dw, dh);
        ctx.restore();
      }
    }

    // Bola benang kecil terpisah saat bermain (clip 'play')
    if (pet.state === 'play') {
      const side = flipX ? -1 : 1;
      const bx = pet.wx + side * (16 + Math.sin(pet.ballPhase) * 4) * scaleFactor;
      const by = pet.wy - 2 - Math.abs(Math.cos(pet.ballPhase)) * 3;
      px(ctx, bx - 2, by - 2, 5, 5, '#e86a92');
      px(ctx, bx - 1, by - 2, 2, 2, '#ffc2d4');
    }

    // Partikel hati pixel art saat diklik atau dielus agen
    for (const h of pet.hearts) {
      drawPixelHeart(ctx, pet.wx + h.x, pet.wy + h.y, h.life / h.maxLife);
    }

    ctx.restore();
  }

  function placeAt(wx, wy, floorId = 'floor-1') {
    pet.wx = wx;
    pet.wy = wy;
    pet.floorId = floorId;
    pet.waypoints = [];
    pet.waypointIndex = 0;
    pet.onStairs = false;
    pet.doorIntent = null;
  }

  function walkTo(map, goalWorld, goalFloorId = 'floor-1', endState = 'sit', duration = 12) {
    if (!map || typeof OfficeMap === 'undefined') return false;
    const path = OfficeMap.findMultiFloorPath(
      map,
      { x: pet.wx, y: pet.wy },
      goalWorld,
      pet.floorId,
      goalFloorId,
    );
    if (!path || !path.length) return false;
    pet.waypoints = path;
    pet.waypointIndex = 0;
    pet.onStairs = false;
    setState('walk');
    pet.nextEndState = endState;
    pet.nextDuration = duration;
    return true;
  }

  return {
    COATS,
    update,
    draw,
    hitTest,
    onClick,
    canBePetted,
    reserveForPetting,
    releasePetting,
    placeAt,
    walkTo,
    triggerHeart: () => spawnHeart(1),
    getEntity: () => (pet.active ? { ...pet } : null),
    buildProceduralSheet,
    setExternalSheet: (img) => { externalSheet = img; },
  };
})();
