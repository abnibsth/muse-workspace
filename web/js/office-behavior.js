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
        make_coffee: 2.1, bar_coffee: 2.2, socialize: 1.5, stroll: 1.1,
        lounge_relax: 1.1, read_book: 1.0, meeting_sit: 0.9,
        greenhouse_relax: 1.4, balcony_relax: 1.3,
        play_arcade: 0.7, play_foosball: 0.8, play_console: 0.9, beanbag_relax: 0.8,
      },
    },
    {
      id: 'gamer',
      label: 'Santai & Game',
      weights: {
        play_arcade: 2.2, play_foosball: 2.2, play_console: 2.4, beanbag_relax: 1.8,
        socialize: 1.3, bar_coffee: 1.0, make_coffee: 0.9, stroll: 1.0,
        lounge_relax: 1.0, greenhouse_relax: 1.0, balcony_relax: 1.0,
        read_book: 0.7, meeting_sit: 0.8,
      },
    },
    {
      id: 'reader',
      label: 'Tenang & Fokus',
      weights: {
        read_book: 2.4, lounge_relax: 2.0, greenhouse_relax: 2.1, balcony_relax: 1.9,
        meeting_sit: 1.5, make_coffee: 1.3, bar_coffee: 1.1, beanbag_relax: 1.0,
        stroll: 0.9, socialize: 0.8, play_arcade: 0.6, play_foosball: 0.6, play_console: 0.7,
      },
    },
    {
      id: 'social',
      label: 'Kolaboratif',
      weights: {
        socialize: 2.4, meeting_sit: 2.0, bar_coffee: 1.6, play_foosball: 1.5,
        greenhouse_relax: 1.5, balcony_relax: 1.4, play_console: 1.3,
        stroll: 1.3, make_coffee: 1.2, lounge_relax: 1.0, beanbag_relax: 0.9,
        read_book: 0.8, play_arcade: 0.8,
      },
    },
  ];

  // Sistem reservasi O(1) mencegah beberapa karakter memakai kursi atau objek yang sama bersamaan.
  const objectOwner = new Map(); // objectId -> agentId
  const agentObject = new Map(); // agentId -> objectId
  const cooldowns = new Map(); // agentId -> Map(activityType -> readyAtSec)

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
  const morning = { make_coffee: 3, bar_coffee: 2.5, stroll: 2, greenhouse_relax: 1.6 };
  const midday = { socialize: 2, meeting_sit: 2, lounge_relax: 1.6, read_book: 1.5, bar_coffee: 1.4 };
  const afternoon = { balcony_relax: 3, greenhouse_relax: 2, stroll: 2, make_coffee: 1.5, play_foosball: 1.5 };
  const evening = { play_arcade: 2.5, play_console: 2.5, play_foosball: 2, socialize: 1.5, lounge_relax: 2 };
  const night = { read_book: 3, lounge_relax: 2.5, beanbag_relax: 2.5, make_coffee: 0.4, bar_coffee: 0.4, socialize: 0.5 };

  function routineWeights(hour) {
    if (hour < 5 || hour >= 22) return night;
    if (hour < 11) return morning;
    if (hour < 15) return midday;
    if (hour < 18) return afternoon;
    return evening;
  }

  function isReserved(objectId, excludeAgentId = null) {
    const owner = objectOwner.get(objectId);
    return Boolean(owner && owner !== excludeAgentId);
  }

  function getOwner(objectId) {
    return objectOwner.get(objectId) || null;
  }

  function getReservation(agentId) {
    return agentObject.get(agentId) || null;
  }

  function reserve(agentId, objectId) {
    if (!agentId || !objectId) return false;
    const currentOwner = objectOwner.get(objectId);
    if (currentOwner && currentOwner !== agentId) return false;
    const prevObj = agentObject.get(agentId);
    if (prevObj && prevObj !== objectId) {
      objectOwner.delete(prevObj);
    }
    objectOwner.set(objectId, agentId);
    agentObject.set(agentId, objectId);
    return true;
  }

  function release(agentId) {
    const objId = agentObject.get(agentId);
    if (objId) {
      if (objectOwner.get(objId) === agentId) objectOwner.delete(objId);
      agentObject.delete(agentId);
    }
    return objId || null;
  }

  function removeAgent(agentId) {
    release(agentId);
    cooldowns.delete(agentId);
  }

  function resetAll() {
    objectOwner.clear();
    agentObject.clear();
    cooldowns.clear();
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
    const personality = getPersonality(ch.id);
    const routine = routineWeights(new Date().getHours());
    // Variasi stabil per aktivitas, juga bagi dua agen dengan profil yang sama.
    function weightFor(type) {
      const preference = 0.8 + (hashId(ch.id + ':' + type) % 41) / 100;
      return (personality.weights[type] ?? 1) * (routine[type] ?? 1) * preference;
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
            durationSec: randomRange(chosen.durationRange[0], chosen.durationRange[1], rng),
            cooldownSec: chosen.cooldownSec || 28,
            partnerId: getOwner(chosen.pairId),
          };
        }
      }
    }

    // 2. Kumpulkan seluruh kandidat objek yang bebas reservasi & tidak sedang cooldown.
    const candidates = [];
    for (const act of activities) {
      if (isReserved(act.id, ch.id)) continue;
      if (isOnCooldown(ch.id, act.activityType, nowSec)) continue;
      if (act.activityType === 'socialize') {
        // Jangan mengobrol sendirian jika tidak ada agen siap lain di kantor.
        if (readyPeers.length === 0) continue;
        // Untuk memulai percakapan baru, pastikan pasangannya juga masih kosong.
        if (act.pairId && isReserved(act.pairId, ch.id)) continue;
      }
      const weight = weightFor(act.activityType);
      candidates.push({ kind: 'object', object: act, weight });
    }

    // 3. Tambahkan opsi berjalan santai mengelilingi kantor (dengan jeda menikmati suasana).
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

    if (picked.kind === 'stroll') {
      release(ch.id);
      return {
        kind: 'stroll',
        activityType: 'stroll',
        object: null,
        label: 'Berjalan santai',
        zoneLabel: 'Keliling Kantor',
        durationSec: randomRange(6, 11, rng),
        cooldownSec: 18,
      };
    }

    const obj = picked.object;
    if (!reserve(ch.id, obj.id)) return null;
    return {
      kind: 'object',
      activityType: obj.activityType,
      object: obj,
      durationSec: randomRange(obj.durationRange[0], obj.durationRange[1], rng),
      cooldownSec: obj.cooldownSec || 28,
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
    isReserved,
    getOwner,
    getReservation,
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
