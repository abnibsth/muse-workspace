// --- Virtual AI Office: Autonomous Agent Behavior Engine, Personalities, Cooldowns & Reservation System ---
// Aktivitas mandiri murni simulasi visual saat akun berstatus Siap (ready);
// tidak pernah mengirim prompt, memakai kuota, atau mengubah status asli Muse.

const OfficeBehavior = (() => {
  // Profil kepribadian deterministik per ID akun agar agen tersebar alami di seluruh kantor.
  const PERSONALITIES = [
    {
      id: 'coffee_lover',
      label: 'Penikmat Kopi',
      weights: {
        make_coffee: 2.2, bar_coffee: 2.3, socialize: 1.5, stroll: 1.0,
        lounge_relax: 1.2, read_book: 1.1, meeting_sit: 0.9,
        greenhouse_relax: 1.4, balcony_relax: 1.4, watch_tv: 1.1,
        play_arcade: 0.7, play_foosball: 0.8, play_console: 0.9, beanbag_relax: 0.9,
      },
    },
    {
      id: 'gamer',
      label: 'Santai & Game',
      weights: {
        play_arcade: 2.3, play_foosball: 2.2, play_console: 2.5, watch_tv: 2.0, beanbag_relax: 1.8,
        socialize: 1.3, bar_coffee: 1.1, make_coffee: 1.0, stroll: 0.9,
        lounge_relax: 1.0, greenhouse_relax: 0.9, balcony_relax: 1.0,
        read_book: 0.7, meeting_sit: 0.7,
      },
    },
    {
      id: 'reader',
      label: 'Tenang & Fokus',
      weights: {
        read_book: 2.6, lounge_relax: 2.1, watch_tv: 1.8, greenhouse_relax: 2.0, balcony_relax: 1.9,
        meeting_sit: 1.3, make_coffee: 1.3, bar_coffee: 1.2, beanbag_relax: 1.1,
        stroll: 0.8, socialize: 0.8, play_arcade: 0.6, play_foosball: 0.6, play_console: 0.7,
      },
    },
    {
      id: 'social',
      label: 'Kolaboratif',
      weights: {
        socialize: 2.3, meeting_sit: 1.8, bar_coffee: 1.8, play_foosball: 1.7,
        watch_tv: 1.7, greenhouse_relax: 1.4, balcony_relax: 1.5, play_console: 1.5,
        stroll: 1.1, make_coffee: 1.3, lounge_relax: 1.2, beanbag_relax: 1.0,
        read_book: 0.9, play_arcade: 0.9,
      },
    },
  ];

  // Sistem reservasi terpadu O(1): semua kursi (canSit) didelegasikan ke OfficeSeating sebagai satu-satunya
  // sumber kebenaran; objek non-kursi (arcade, foosball, coffee machine, socialize, tanaman) memakai map lokal.
  const objectOwner = new Map(); // non-seat objectId -> agentId (dan fallback bila OfficeSeating tidak dimuat)
  const agentObject = new Map(); // agentId -> objectId
  const cooldowns = new Map(); // agentId -> Map(activityType -> readyAtSec)
  const recentSeatsByAgent = new Map(); // agentId -> [seatId terbaru di indeks 0, ...]
  const globalRecentSeats = []; // [seatId terbaru di indeks 0, ...]
  const activityToSeatId = new Map(); // activity.id -> seatId (furnitureId)
  const seatIdToActivity = new Map(); // seatId -> activity.id
  let activeMapRef = null;

  function syncSeatIndex(map) {
    if (!map) return;
    activeMapRef = map;
    activityToSeatId.clear();
    seatIdToActivity.clear();
    for (const act of map.activities || []) {
      if (act && act.canSit && act.furnitureId) {
        activityToSeatId.set(act.id, act.furnitureId);
        if (!seatIdToActivity.has(act.furnitureId)) seatIdToActivity.set(act.furnitureId, act.id);
      }
    }
    if (typeof OfficeSeating !== 'undefined' && map.seats?.length) {
      OfficeSeating.getManager(map);
    }
  }

  function seatingMgr(map = activeMapRef) {
    if (typeof OfficeSeating === 'undefined') return null;
    if (map?.seats?.length) return OfficeSeating.getManager(map);
    return OfficeSeating.getManager?.() || null;
  }

  function recordRecentSeat(agentId, seatId) {
    if (!seatId) return;
    if (agentId) {
      const list = recentSeatsByAgent.get(agentId) || [];
      const next = [seatId, ...list.filter((id) => id !== seatId)].slice(0, 8);
      recentSeatsByAgent.set(agentId, next);
    }
    const idx = globalRecentSeats.indexOf(seatId);
    if (idx !== -1) globalRecentSeats.splice(idx, 1);
    globalRecentSeats.unshift(seatId);
    if (globalRecentSeats.length > 14) globalRecentSeats.length = 14;
  }

  function getRecentSeats(agentId) {
    return [...(recentSeatsByAgent.get(agentId) || [])];
  }

  function seatRecencyFactor(agentId, seatId) {
    if (!seatId) return 1;
    const mine = recentSeatsByAgent.get(agentId) || [];
    const myIdx = mine.indexOf(seatId);
    let factor = 1.35; // Bonus variasi untuk kursi yang belum pernah / lama tidak dipakai.
    if (myIdx === 0) factor = 0.12;
    else if (myIdx === 1) factor = 0.28;
    else if (myIdx >= 2 && myIdx <= 4) factor = 0.55;
    else if (myIdx > 4) factor = 0.8;
    const gIdx = globalRecentSeats.indexOf(seatId);
    if (gIdx === 0) factor *= 0.65;
    else if (gIdx > 0 && gIdx <= 3) factor *= 0.82;
    return factor;
  }

  function canReachSeat(ch, map, seatObj) {
    if (!ch || !map || !seatObj) return false;
    if (typeof OfficeMap === 'undefined' || typeof OfficeMap.findMultiFloorPath !== 'function') return true;
    if (!Number.isFinite(ch.wx) || !Number.isFinite(ch.wy)) return true;
    const targetFloor = seatObj.floorId || 'floor-1';
    if (ch.floorId === targetFloor && Math.hypot(ch.wx - seatObj.approachX, ch.wy - seatObj.approachY) <= 10) {
      return true;
    }
    const path = OfficeMap.findMultiFloorPath(
      map,
      { x: ch.wx, y: ch.wy },
      { x: seatObj.approachX, y: seatObj.approachY },
      ch.floorId || 'floor-1',
      targetFloor,
      null,
      { x: seatObj.approachCellX, y: seatObj.approachCellY },
    );
    return Boolean(path && path.length > 0);
  }

  function hashId(str) {
    let h = 2166136261;
    const s = String(str || 'muse');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function getPersonality(agentId) {
    return PERSONALITIES[hashId(agentId) % PERSONALITIES.length];
  }

  // Baca jam lokal saat memilih rencana baru, bukan waktu pratinjau cahaya.
  const morning = { make_coffee: 3, bar_coffee: 2.5, read_book: 1.8, greenhouse_relax: 1.8, balcony_relax: 1.6, stroll: 1.4 };
  const midday = { socialize: 2, meeting_sit: 1.8, lounge_relax: 1.8, read_book: 1.5, bar_coffee: 1.5, balcony_relax: 1.4 };
  const afternoon = { play_console: 2.4, play_arcade: 2.1, play_foosball: 2.0, bar_coffee: 1.7, make_coffee: 1.6, balcony_relax: 1.8 };
  const evening = { watch_tv: 2.8, play_console: 2.4, read_book: 2.1, lounge_relax: 2.2, beanbag_relax: 1.8, socialize: 1.4 };
  const lateNight = { watch_tv: 2.5, read_book: 3.0, lounge_relax: 2.6, beanbag_relax: 2.2, stroll: 0.35, make_coffee: 0.3, bar_coffee: 0.4, socialize: 0.4 };

  function routineWeights(hour) {
    if (hour < 5 || hour >= 23) return lateNight;
    if (hour < 11) return morning;
    if (hour < 15) return midday;
    if (hour < 18) return afternoon;
    return evening;
  }

  function isReserved(objectId, excludeAgentId = null) {
    const seatId = activityToSeatId.get(objectId) || (seatIdToActivity.has(objectId) ? objectId : null);
    const mgr = seatingMgr();
    if (seatId && mgr) {
      const seatOwner = mgr.getOwner?.(seatId) || null;
      if (seatOwner && seatOwner !== excludeAgentId) return true;
    }
    const owner = objectOwner.get(objectId);
    return Boolean(owner && owner !== excludeAgentId);
  }

  function getOwner(objectId) {
    const seatId = activityToSeatId.get(objectId) || (seatIdToActivity.has(objectId) ? objectId : null);
    const mgr = seatingMgr();
    if (seatId && mgr) {
      const seatOwner = mgr.getOwner?.(seatId);
      if (seatOwner) return seatOwner;
    }
    return objectOwner.get(objectId) || null;
  }

  function getReservation(agentId) {
    const objId = agentObject.get(agentId);
    if (objId) return objId;
    const mgr = seatingMgr();
    const claim = mgr?.getClaim?.(agentId);
    if (claim) return seatIdToActivity.get(claim.name) || claim.name;
    return null;
  }

  function getSeatClaim(agentId) {
    return seatingMgr()?.getClaim?.(agentId) || null;
  }

  function reserve(agentId, objectId, canReach = null) {
    if (!agentId || !objectId) return false;
    const seatId = activityToSeatId.get(objectId) || (seatIdToActivity.has(objectId) ? objectId : null);
    const mgr = seatingMgr();
    if (seatId && mgr) {
      const currentSeatOwner = mgr.getOwner?.(seatId);
      if (currentSeatOwner && currentSeatOwner !== agentId) return false;
      const prevObj = agentObject.get(agentId);
      if (prevObj && prevObj !== objectId && objectOwner.get(prevObj) === agentId) {
        objectOwner.delete(prevObj);
      }
      if (currentSeatOwner === agentId) {
        objectOwner.set(objectId, agentId);
        agentObject.set(agentId, objectId);
        return true;
      }
      mgr.releaseByAgent?.(agentId);
      const claim = mgr.reserve(agentId, [seatId], canReach || (() => true));
      if (!claim) return false;
      objectOwner.set(objectId, agentId);
      agentObject.set(agentId, objectId);
      return true;
    }
    const currentOwner = objectOwner.get(objectId);
    if (currentOwner && currentOwner !== agentId) return false;
    const prevObj = agentObject.get(agentId);
    if (prevObj && prevObj !== objectId) {
      objectOwner.delete(prevObj);
    }
    mgr?.releaseByAgent?.(agentId);
    objectOwner.set(objectId, agentId);
    agentObject.set(agentId, objectId);
    return true;
  }

  function release(agentId) {
    const mgr = seatingMgr();
    const prevClaim = mgr?.getClaim?.(agentId) || null;
    if (prevClaim) mgr.release(prevClaim);
    const objId = agentObject.get(agentId);
    if (objId) {
      if (objectOwner.get(objId) === agentId) objectOwner.delete(objId);
      agentObject.delete(agentId);
    }
    return objId || (prevClaim ? (seatIdToActivity.get(prevClaim.name) || prevClaim.name) : null);
  }

  function removeAgent(agentId) {
    release(agentId);
    cooldowns.delete(agentId);
    recentSeatsByAgent.delete(agentId);
  }

  function resetAll() {
    seatingMgr()?.reset?.();
    objectOwner.clear();
    agentObject.clear();
    cooldowns.clear();
    recentSeatsByAgent.clear();
    globalRecentSeats.length = 0;
  }

  function markCooldown(agentId, activityType, nowSec, durationSec = 26) {
    if (!agentId || !activityType) return;
    let map = cooldowns.get(agentId);
    if (!map) {
      map = new Map();
      cooldowns.set(agentId, map);
    }
    map.set(activityType, nowSec + durationSec);
  }

  function isOnCooldown(agentId, activityType, nowSec) {
    const map = cooldowns.get(agentId);
    if (!map) return false;
    return (map.get(activityType) || 0) > nowSec;
  }

  function randomRange(min, max, rng = Math.random) {
    return min + rng() * Math.max(0, max - min);
  }

  function findActivityById(map, objectId) {
    return map?.activities?.find((a) => a.id === objectId) || null;
  }

  /**
   * Memilih rencana aktivitas mandiri berikutnya berdasarkan kepribadian, cooldown,
   * ketersediaan objek tak ter-reservasi, dan peluang sosialisasi dengan agen siap lainnya.
   */
  function pickNextPlan(ch, map, allCharacters, nowSec, rng = Math.random) {
    if (ch.status !== 'ready') return null;
    syncSeatIndex(map);
    const customProfile = typeof AgentProfiles !== 'undefined' ? AgentProfiles.behaviorProfile(ch.id) : null;
    if (customProfile && customProfile.autonomous === false) return null;
    const personality = getPersonality(ch.id);
    const routine = routineWeights(new Date().getHours());
    const durationMul = customProfile?.idleDuration || 1;
    const walkFreq = customProfile?.walkFrequency || 1;
    // Variasi stabil per aktivitas, juga bagi dua agen dengan profil yang sama.
    function weightFor(type) {
      const preference = 0.8 + (hashId(ch.id + ':' + type) % 41) / 100;
      const baseW = customProfile?.weights?.[type] ?? (personality.weights[type] ?? 1);
      const strollFactor = type === 'stroll' ? walkFreq : 1;
      return baseW * (routine[type] ?? 1) * preference * strollFactor;
    }
    const readyPeers = allCharacters.filter((other) => other.id !== ch.id && other.status === 'ready');
    const activities = map.activities || [];

    // 1. Jika ada rekan siap yang sudah menunggu di titik sosialisasi berpasangan, prioritaskan bergabung.
    if (readyPeers.length > 0 && !isOnCooldown(ch.id, 'socialize', nowSec)) {
      const openPartnerSlots = activities.filter((a) => {
        if (a.activityType !== 'socialize' || !a.pairId) return false;
        if (isReserved(a.id, ch.id)) return false;
        const partnerOwner = getOwner(a.pairId);
        return Boolean(partnerOwner && partnerOwner !== ch.id && readyPeers.some((p) => p.id === partnerOwner));
      });
      if (openPartnerSlots.length > 0) {
        const chosen = openPartnerSlots[Math.floor(rng() * openPartnerSlots.length)];
        if (reserve(ch.id, chosen.id)) {
          return {
            kind: 'object',
            activityType: chosen.activityType,
            object: chosen,
            durationSec: randomRange(chosen.durationRange[0], chosen.durationRange[1], rng) * durationMul,
            cooldownSec: chosen.cooldownSec || 28,
            partnerId: getOwner(chosen.pairId),
          };
        }
      }
    }

    // 2. Kumpulkan seluruh kandidat objek yang bebas reservasi & tidak sedang cooldown.
    // Beri bonus sosial moderat ketika ada rekan siap di grup furniture yang sama (nonton TV bareng,
    // ngopi bareng, sofa bareng, foosball berdua) tanpa memaksa semua agen selalu bersama.
    const occupiedGroups = new Set();
    for (const act of activities) {
      if (!act.furnitureGroup) continue;
      const owner = getOwner(act.id);
      if (owner && owner !== ch.id && readyPeers.some((p) => p.id === owner)) {
        occupiedGroups.add(act.furnitureGroup);
      }
    }

    const candidates = [];
    for (const act of activities) {
      if (isReserved(act.id, ch.id)) continue;
      if (isOnCooldown(ch.id, act.activityType, nowSec)) continue;
      // Guard V7.2: kursi wajib memiliki hip terkalibrasi dan jalur tempuh yang benar-benar bisa dijangkau.
      if (act.canSit) {
        if (!Number.isFinite(act.hipX) || !Number.isFinite(act.hipY)) continue;
        if (!canReachSeat(ch, map, act)) continue;
      }
      if (act.activityType === 'socialize') {
        // Jangan mengobrol sendirian jika tidak ada agen siap lain di kantor.
        if (readyPeers.length === 0) continue;
        // Untuk memulai percakapan baru, pastikan pasangannya juga masih kosong.
        if (act.pairId && isReserved(act.pairId, ch.id)) continue;
      }
      let weight = weightFor(act.activityType);
      if (ch.lastActivityType && ch.lastActivityType === act.activityType) weight *= 0.25;
      if (act.canSit && act.furnitureId) {
        weight *= seatRecencyFactor(ch.id, act.furnitureId);
        // Preferensi lembut pada lantai sekarang agar tidak terlalu sering naik-turun tangga tanpa mengunci lantai.
        if (ch.floorId && act.floorId) {
          weight *= (act.floorId === ch.floorId ? 1.12 : 0.94);
        }
      }
      if (act.furnitureGroup && occupiedGroups.has(act.furnitureGroup)) weight *= 1.85;
      candidates.push({ kind: 'object', object: act, weight });
    }

    // 3. Opsi berinteraksi / mengelus kucing kantor V6 bila kucing sedang siap & tidak sedang dielus
    if (typeof OfficePet !== 'undefined' && OfficePet.canBePetted?.() && !isOnCooldown(ch.id, 'pet_cat', nowSec)) {
      candidates.push({
        kind: 'pet_cat',
        weight: weightFor('lounge_relax') * 0.65,
      });
    }

    // 4. Tambahkan opsi berjalan santai mengelilingi kantor (dengan jeda menikmati suasana).
    if (!isOnCooldown(ch.id, 'stroll', nowSec) && map.wanderSpots?.length) {
      candidates.push({
        kind: 'stroll',
        weight: weightFor('stroll'),
      });
    }

    // Biarkan FSM menunggu alih-alih melewati cooldown jalan santai.
    if (!candidates.length) return null;

    const totalWeight = candidates.reduce((sum, c) => sum + c.weight, 0);
    let roll = rng() * totalWeight;
    let picked = candidates[candidates.length - 1];
    for (const c of candidates) {
      roll -= c.weight;
      if (roll <= 0) {
        picked = c;
        break;
      }
    }

    if (picked.kind === 'pet_cat') {
      release(ch.id);
      const spot = typeof OfficePet !== 'undefined' ? OfficePet.reserveForPetting?.(ch.id, map) : null;
      if (!spot) return null;
      return {
        kind: 'pet_cat',
        activityType: 'pet_cat',
        object: {
          id: 'office_cat_pet',
          floorId: spot.floorId,
          activityType: 'pet_cat',
          label: 'Mengelus kucing kantor',
          zoneLabel: spot.floorId === 'floor-2' ? 'Taman · Lt. 2' : 'Kantor · Lt. 1',
          facing: 'right',
          approachCellX: spot.cellX,
          approachCellY: spot.cellY,
          approachX: spot.x,
          approachY: spot.y,
          canSit: false,
        },
        durationSec: randomRange(16, 26, rng) * durationMul,
        cooldownSec: 55,
      };
    }

    if (picked.kind === 'stroll') {
      release(ch.id);
      return {
        kind: 'stroll',
        activityType: 'stroll',
        object: null,
        label: 'Berjalan santai',
        zoneLabel: 'Keliling Kantor',
        durationSec: randomRange(12, 22, rng) * durationMul,
        cooldownSec: Math.max(12, Math.round(24 / walkFreq)),
      };
    }

    const obj = picked.object;
    const reachCheck = obj.canSit ? () => canReachSeat(ch, map, obj) : null;
    if (!reserve(ch.id, obj.id, reachCheck)) return null;
    const seatClaim = obj.canSit ? getSeatClaim(ch.id) : null;
    // Durasi aktivitas santai V6 bervariasi alami antara 20–120 detik (diskalakan durasi preferensi).
    const baseMin = Math.max(20, obj.durationRange[0] * 2);
    const baseMax = Math.min(120, Math.max(baseMin + 15, obj.durationRange[1] * 4));
    const durationSec = obj.activityType === 'make_coffee'
      ? randomRange(6, 10, rng)
      : Math.min(120, randomRange(baseMin, baseMax, rng) * durationMul);
    return {
      kind: 'object',
      activityType: obj.activityType,
      object: obj,
      seatClaim,
      durationSec,
      cooldownSec: obj.cooldownSec || 34,
      partnerId: obj.pairId ? getOwner(obj.pairId) : null,
    };
  }

  /**
   * Menghasilkan teks tooltip aktivitas karakter yang akurat & informatif.
   */
  function describeActivity(ch, map, allCharacters = []) {
    const floorLbl = typeof OfficeMap !== 'undefined' ? OfficeMap.floorName(ch.floorId || 'floor-1') : 'Lantai 1';

    if (ch.status === 'approval') {
      const atDesk = ch.seatTarget?.kind === 'desk' && ch.sitProgress > 0;
      const zone = atDesk ? (map?.desks?.[ch.deskIndex]?.label || 'Meja Kerja') : floorLbl;
      return { text: 'Menunggu persetujuan', zone: ch.onStairs ? 'Tangga' : zone, mode: 'muse' };
    }
    if (ch.onStairs) {
      const goingUp = ch.stairDir === 'up';
      if (ch.groupDiscussing) {
      return {
        text: ch.groupName ? `Diskusi tim · ${ch.groupName}` : 'Diskusi tim di ruang meeting',
        zone: ch.onStairs ? 'Tangga' : 'Ruang Meeting · Lt. 1',
        mode: 'muse',
      };
    }

    if (ch.status === 'working') {
        const desk = map?.desks?.[ch.deskIndex];
        const deskName = desk?.label || 'Meja Kerja';
        return {
          text: goingUp ? `Naik tangga menuju ${deskName}` : `Turun tangga menuju ${deskName}`,
          zone: 'Tangga',
          mode: 'muse',
        };
      }
      return {
        text: goingUp ? 'Naik tangga ke Lantai 2' : 'Turun tangga ke Lantai 1',
        zone: 'Tangga',
        mode: ch.status === 'ready' ? 'autonomous' : 'muse',
      };
    }

    if (ch.groupDiscussing) {
      return {
        text: ch.groupName ? `Diskusi tim · ${ch.groupName}` : 'Diskusi tim di ruang meeting',
        zone: ch.onStairs ? 'Tangga' : 'Ruang Meeting · Lt. 1',
        mode: 'muse',
      };
    }

    if (ch.status === 'working') {
      const desk = map?.desks?.[ch.deskIndex];
      const deskName = desk?.label || 'Meja Kerja';
      const taskText = ch.activeTask ? `Bekerja · ${ch.activeTask}` : 'Sedang bekerja';
      if (ch.animState === 'walk') return { text: `Menuju ${deskName}`, zone: deskName, mode: 'muse' };
      if (ch.animState === 'sitting_down') return { text: `Duduk di ${deskName}`, zone: deskName, mode: 'muse' };
      return { text: taskText, zone: deskName, mode: 'muse' };
    }
    if (ch.status === 'completed') {
      return { text: 'Baru selesai bertugas', zone: floorLbl, mode: 'muse' };
    }
    if (ch.status === 'offline') {
      return { text: 'Beristirahat (Offline)', zone: `Area Istirahat · ${floorLbl}`, mode: 'muse' };
    }

    const plan = ch.idlePlan;
    if (!plan) {
      return { text: 'Siap · Santai di kantor', zone: floorLbl, mode: 'idle' };
    }

    if (plan.activityType === 'socialize' && plan.object) {
      const partnerId = plan.object.pairId ? getOwner(plan.object.pairId) : null;
      const partner = partnerId ? allCharacters.find((o) => o.id === partnerId) : null;
      if (ch.animState === 'walk') {
        return { text: `Menuju ${plan.object.zoneLabel}`, zone: plan.object.zoneLabel, mode: 'autonomous' };
      }
      if (partner) {
        return { text: `Mengobrol dengan ${partner.alias}`, zone: plan.object.zoneLabel, mode: 'autonomous' };
      }
      return { text: plan.object.label || 'Bersosialisasi', zone: plan.object.zoneLabel, mode: 'autonomous' };
    }

    if (ch.v7Clip === 'watchTV' || ch.v7Clip === 'recline') {
      return { text: 'Menonton TV di bean bag', zone: plan?.object?.zoneLabel || 'Lounge Media · Lt. 2', mode: 'autonomous' };
    }
    if (ch.v7Clip === 'controller') {
      return { text: 'Bermain game di TV', zone: plan?.object?.zoneLabel || 'Lounge Media · Lt. 2', mode: 'autonomous' };
    }
    if (ch.v7Clip === 'barCoffee' || ch.v7Clip === 'sipSide') {
      return { text: 'Menikmati kopi', zone: plan?.object?.zoneLabel || floorLbl, mode: 'autonomous' };
    }
    if (ch.v7Clip === 'carryCup') {
      return { text: 'Membawa kopi menuju tempat duduk', zone: floorLbl, mode: 'autonomous' };
    }
    if (ch.v7Clip === 'arcade') {
      return { text: 'Bermain arcade', zone: 'Area Game · Lt. 1', mode: 'autonomous' };
    }
    if (ch.v7Clip === 'foosball') {
      return { text: 'Bermain foosball', zone: 'Area Game · Lt. 1', mode: 'autonomous' };
    }
    if (ch.v7Clip === 'wave') {
      return { text: 'Menyapa rekan kantor', zone: floorLbl, mode: 'autonomous' };
    }
    if (ch.v6Clip === 'pet') {
      return { text: 'Mengelus kucing kantor', zone: floorLbl, mode: 'autonomous' };
    }
    if (ch.v6Clip === 'yawn') {
      return { text: 'Menguap sejenak', zone: plan?.object?.zoneLabel || floorLbl, mode: 'autonomous' };
    }
    if (ch.v6Clip === 'phone') {
      return { text: 'Mengecek smartphone', zone: plan?.object?.zoneLabel || floorLbl, mode: 'autonomous' };
    }

    if (plan.object) {
      if (ch.animState === 'walk') {
        return { text: `Menuju ${plan.object.zoneLabel}`, zone: plan.object.zoneLabel, mode: 'autonomous' };
      }
      if (ch.animState === 'sitting_down') {
        return { text: `Duduk · ${plan.object.label}`, zone: plan.object.zoneLabel, mode: 'autonomous' };
      }
      if (ch.animState === 'standing_up') {
        return { text: `Berdiri dari ${plan.object.zoneLabel}`, zone: plan.object.zoneLabel, mode: 'autonomous' };
      }
      return { text: plan.object.label, zone: plan.object.zoneLabel, mode: 'autonomous' };
    }

    if (plan.activityType === 'stroll') {
      return {
        text: ch.animState === 'walk' ? 'Berjalan santai mengelilingi kantor' : 'Menikmati suasana kantor',
        zone: floorLbl,
        mode: 'autonomous',
      };
    }

    return { text: 'Siap · Santai di kantor', zone: floorLbl, mode: 'idle' };
  }

  function listMissingPoses(map) {
    const missing = new Map();
    for (const act of map?.activities || []) {
      if (act.missingPose && !missing.has(act.missingPose)) {
        missing.set(act.missingPose, act.label);
      }
    }
    return [...missing.entries()].map(([pose, example]) => ({ pose, example }));
  }

  return {
    PERSONALITIES,
    getPersonality,
    syncSeatIndex,
    recordRecentSeat,
    getRecentSeats,
    isReserved,
    getOwner,
    getReservation,
    getSeatClaim,
    reserve,
    release,
    removeAgent,
    resetAll,
    markCooldown,
    isOnCooldown,
    findActivityById,
    pickNextPlan,
    describeActivity,
    listMissingPoses,
  };
})();
