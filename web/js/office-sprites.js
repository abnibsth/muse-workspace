// --- Virtual AI Office: V3 Asset Loader, Manifest Registry & Animation Controller ---
// Menggunakan aset original peta kantor (/office-map.jpg) dan karakter V3 (/Office-Casual-Characters-V3/).

const OfficeSprites = (() => {
  const MAP_URL = '/office-map.jpg';
  const PACK_BASE = '/Office-Casual-Characters-V3';
  const MANIFEST_URL = `${PACK_BASE}/manifest.json`;

  // Fallback sinkron persis mengikuti manifest.json V3 agar UI tidak kosong saat manifest masih dimuat.
  const DEFAULT_MANIFEST = {
    version: 3,
    style: 'Office smart casual retro pixel art',
    assetType: 'static front-facing portraits',
    animationFrames: false,
    origin: [0.5, 0.958],
    characters: [
      { id: 'agent-01-kai', name: 'Kai', suggestedRole: 'Developer', master: 'characters/master/agent-01-kai.png', runtime: 'characters/runtime/agent-01-kai.png', frameWidth: 96, frameHeight: 144 },
      { id: 'agent-02-maya', name: 'Maya', suggestedRole: 'Researcher', master: 'characters/master/agent-02-maya.png', runtime: 'characters/runtime/agent-02-maya.png', frameWidth: 96, frameHeight: 144 },
      { id: 'agent-03-raka', name: 'Raka', suggestedRole: 'Creative Director', master: 'characters/master/agent-03-raka.png', runtime: 'characters/runtime/agent-03-raka.png', frameWidth: 96, frameHeight: 144 },
      { id: 'agent-04-mira', name: 'Mira', suggestedRole: 'Designer', master: 'characters/master/agent-04-mira.png', runtime: 'characters/runtime/agent-04-mira.png', frameWidth: 96, frameHeight: 144 },
      { id: 'agent-05-nina', name: 'Nina', suggestedRole: 'Content Creator', master: 'characters/master/agent-05-nina.png', runtime: 'characters/runtime/agent-05-nina.png', frameWidth: 96, frameHeight: 144 },
      { id: 'agent-06-arman', name: 'Arman', suggestedRole: 'Project Manager', master: 'characters/master/agent-06-arman.png', runtime: 'characters/runtime/agent-06-arman.png', frameWidth: 96, frameHeight: 144 },
      { id: 'agent-07-luna', name: 'Luna', suggestedRole: 'Operations', master: 'characters/master/agent-07-luna.png', runtime: 'characters/runtime/agent-07-luna.png', frameWidth: 96, frameHeight: 144 },
      { id: 'agent-08-sami', name: 'Sami', suggestedRole: 'Analyst', master: 'characters/master/agent-08-sami.png', runtime: 'characters/runtime/agent-08-sami.png', frameWidth: 96, frameHeight: 144 },
    ],
  };

  let manifest = DEFAULT_MANIFEST;
  let mapImage = null;
  let mapReady = false;
  const runtimeImages = new Map(); // id -> HTMLImageElement
  const listeners = new Set();

  function notifyReady() {
    for (const fn of listeners) {
      try { fn(); } catch {}
    }
  }

  function onAssetLoad(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function resolvePackPath(rel) {
    if (!rel) return '';
    if (rel.startsWith('/') || rel.startsWith('http') || rel.startsWith('file:')) return rel;
    return `${PACK_BASE}/${rel.replace(/^\.?\//, '')}`;
  }

  function loadImage(url, onDone) {
    if (typeof Image === 'undefined') return null;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => onDone(img, true);
    img.onerror = () => onDone(img, false);
    img.src = url;
    return img;
  }

  function preloadRuntimeSprites() {
    for (const entry of manifest.characters) {
      if (runtimeImages.has(entry.id)) continue;
      const url = resolvePackPath(entry.runtime);
      const img = loadImage(url, (_, ok) => {
        if (ok) notifyReady();
      });
      if (img) runtimeImages.set(entry.id, img);
    }
  }

  async function initAssets() {
    if (!mapImage) {
      mapImage = loadImage(MAP_URL, (_, ok) => {
        mapReady = ok;
        if (ok) notifyReady();
      });
    }
    preloadRuntimeSprites();

    if (typeof fetch === 'function') {
      try {
        const res = await fetch(MANIFEST_URL);
        if (res.ok) {
          const parsed = await res.json();
          if (Array.isArray(parsed?.characters) && parsed.characters.length) {
            manifest = {
              ...DEFAULT_MANIFEST,
              ...parsed,
              origin: Array.isArray(parsed.origin) && parsed.origin.length === 2 ? parsed.origin : DEFAULT_MANIFEST.origin,
            };
            preloadRuntimeSprites();
            notifyReady();
          }
        }
      } catch {
        // Tetap gunakan DEFAULT_MANIFEST bila offline atau dibuka dari file preview.
      }
    }
  }

  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function listCharacters() {
    return manifest.characters;
  }

  function getCharacterMeta(spriteId) {
    return manifest.characters.find((c) => c.id === spriteId) || manifest.characters[0];
  }

  function defaultSpriteId(accountId) {
    const list = manifest.characters;
    return list[hashStr(String(accountId || 'muse')) % list.length].id;
  }

  function normalizeSpriteId(spriteId, accountId) {
    if (spriteId && manifest.characters.some((c) => c.id === spriteId)) return spriteId;
    return defaultSpriteId(accountId);
  }

  function getRuntimeUrl(spriteId) {
    return resolvePackPath(getCharacterMeta(spriteId).runtime);
  }

  function getMasterUrl(spriteId) {
    return resolvePackPath(getCharacterMeta(spriteId).master);
  }

  function getRuntimeImage(spriteId) {
    const meta = getCharacterMeta(spriteId);
    const img = runtimeImages.get(meta.id);
    if (!img) {
      preloadRuntimeSprites();
      return null;
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  function getMapImage() {
    return mapImage && mapReady && mapImage.naturalWidth > 0 ? mapImage : null;
  }

  function getOrigin() {
    return manifest.origin || [0.5, 0.958];
  }

  /**
   * Animation Controller yang siap untuk spritesheet masa depan.
   * - Bila manifest.animationFrames === true dan definisi `animations` tersedia,
   *   controller otomatis memilih frame (sx, sy, sw, sh) sesuai state & arah karakter.
   * - Untuk aset V3 saat ini (pose depan statis, animationFrames === false),
   *   controller menggunakan idle breathing halus, walking bob, dan bounce perayaan
   *   tanpa mengklaim adanya animasi berjalan 4 arah.
   */
  function evaluateAnimation(ch, clock, motionEnabled) {
    const meta = getCharacterMeta(ch.spriteId);
    const fw = meta.frameWidth || 96;
    const fh = meta.frameHeight || 144;
    const hasFrames = Boolean(manifest.animationFrames && meta.animations);

    let sx = 0;
    let sy = 0;
    let sw = fw;
    let sh = fh;
    let offsetY = 0;
    let scaleX = 1;
    let scaleY = 1;
    let rotation = 0;
    let shadowScale = 1;

    if (hasFrames) {
      const stateKey = ch.activity === 'walk'
        ? `walk_${ch.dir || 'down'}`
        : ch.activity === 'working'
          ? 'working'
          : ch.activity === 'celebrate'
            ? 'celebrate'
            : ch.activity === 'offline'
              ? 'offline'
              : 'idle';
      const anim = meta.animations[stateKey] || meta.animations.idle || { row: 0, frames: 1, fps: 4 };
      const frame = motionEnabled ? Math.floor(clock * (anim.fps || 6)) % Math.max(1, anim.frames || 1) : 0;
      sx = frame * fw;
      sy = (anim.row || 0) * fh;
      return { sx, sy, sw, sh, offsetY, scaleX, scaleY, rotation, shadowScale };
    }

    if (!motionEnabled) {
      return { sx, sy, sw, sh, offsetY, scaleX, scaleY, rotation, shadowScale };
    }

    const phase = clock + ch.animPhase;
    if (ch.activity === 'walk') {
      // Subtle walking bob & langkah ringan (pose depan statis V3)
      const stride = Math.sin(phase * 8.2);
      const hop = Math.abs(stride);
      offsetY = -hop * 4.5;
      rotation = stride * 0.028;
      scaleY = 1 + (hop - 0.5) * 0.022;
      scaleX = 1 - (hop - 0.5) * 0.012;
      shadowScale = 1 - hop * 0.14;
    } else if (ch.activity === 'celebrate') {
      // Loncatan keberhasilan sementara
      const jump = Math.abs(Math.sin(phase * 6.8));
      offsetY = -jump * 8.5;
      scaleY = 1 + jump * 0.04;
      scaleX = 1 - jump * 0.02;
      shadowScale = 1 - jump * 0.22;
    } else if (ch.activity === 'working') {
      // Ritme fokus halus saat bekerja di workstation
      const pulse = Math.sin(phase * 4.6);
      scaleY = 1 + pulse * 0.016;
      scaleX = 1 - pulse * 0.008;
      offsetY = pulse > 0.6 ? -1 : 0;
    } else if (ch.activity === 'offline') {
      // Napas istirahat sangat pelan
      const rest = Math.sin(phase * 1.4);
      scaleY = 1 + rest * 0.01;
      scaleX = 1 - rest * 0.005;
    } else {
      // Idle breathing halus (jangkar di kaki tetap menapak lantai)
      const breath = Math.sin(phase * 2.3);
      scaleY = 1 + breath * 0.015;
      scaleX = 1 - breath * 0.007;
    }

    return { sx, sy, sw, sh, offsetY, scaleX, scaleY, rotation, shadowScale };
  }

  return {
    MAP_URL,
    MANIFEST_URL,
    initAssets,
    onAssetLoad,
    listCharacters,
    getCharacterMeta,
    defaultSpriteId,
    normalizeSpriteId,
    getRuntimeUrl,
    getMasterUrl,
    getRuntimeImage,
    getMapImage,
    getOrigin,
    evaluateAnimation,
  };
})();
