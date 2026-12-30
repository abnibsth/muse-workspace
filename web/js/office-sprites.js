// --- Virtual AI Office: V4 Articulated Spritesheet Loader, ClipPlayer & Manifest Registry ---
// Menggunakan peta kantor landscape dua lantai (/Virtual-AI-Office-Landscape/office-landscape.png)
// dengan fallback portrait Duplex (/Virtual-AI-Office-Duplex/office-duplex.png) dan /office-map.jpg.

const OfficeSprites = (() => {
  const MAP_URL = '/Virtual-AI-Office-Landscape/office-landscape.png';
  const FALLBACK_MAP_URL = '/Virtual-AI-Office-Duplex/office-duplex.png';
  const LEGACY_FALLBACK_MAP_URL = '/office-map.jpg';
  const PACK_BASE = '/Office-Casual-Animation-V4';
  const MANIFEST_URL = `${PACK_BASE}/manifest.json`;
  const DISPLAY_SCALE = 0.36;

  const STATES = Object.freeze({
    IDLE: 'idle',
    WALK: 'walk',
    SITTING_DOWN: 'sitting_down',
    WORKING: 'working',
    SEATED_IDLE: 'seated_idle',
    STANDING_UP: 'standing_up',
    OFFLINE: 'offline',
  });

  const DIRECTIONS = Object.freeze(['down', 'up', 'left', 'right']);

  const DEFAULT_ANIMATIONS = {
    idle_down: { frames: [1], fps: 1, loop: false, flipX: false },
    idle_right: { frames: [5], fps: 1, loop: false, flipX: false },
    idle_left: { frames: [5], fps: 1, loop: false, flipX: true },
    idle_up: { frames: [12], fps: 1, loop: false, flipX: false },
    walk_down: { frames: [0, 1, 2, 3], fps: 8, loop: true, flipX: false },
    walk_right: { frames: [4, 5, 6, 7], fps: 8, loop: true, flipX: false },
    walk_left: { frames: [4, 5, 6, 7], fps: 8, loop: true, flipX: true },
    walk_up: { frames: [8, 9, 10, 11], fps: 8, loop: true, flipX: false },
    sit_down: { frames: [12, 13, 14], fps: 5, loop: false, flipX: false },
    working: { frames: [14, 15], fps: 4, loop: true, flipX: false },
    stand_up: { frames: [14, 13, 12], fps: 5, loop: false, flipX: false },
  };

  // Fallback sinkron persis mengikuti Office-Casual-Animation-V4/manifest.json.
  const DEFAULT_MANIFEST = {
    version: 4,
    assetType: 'generated articulated pixel-character sprite sheets',
    frameWidth: 96,
    frameHeight: 144,
    columns: 4,
    rows: 4,
    origin: [0.5, 138 / 144],
    recommendedDisplayScale: 0.55,
    animations: DEFAULT_ANIMATIONS,
    characters: [
      { id: 'agent-01-kai', name: 'kai', suggestedRole: 'Developer', spritesheet: 'assets/characters/agent-01-kai/spritesheet.png', portrait: 'assets/characters/agent-01-kai/portrait.png', animations: DEFAULT_ANIMATIONS },
      { id: 'agent-02-maya', name: 'maya', suggestedRole: 'Researcher', spritesheet: 'assets/characters/agent-02-maya/spritesheet.png', portrait: 'assets/characters/agent-02-maya/portrait.png', animations: DEFAULT_ANIMATIONS },
      { id: 'agent-03-raka', name: 'raka', suggestedRole: 'Creative Director', spritesheet: 'assets/characters/agent-03-raka/spritesheet.png', portrait: 'assets/characters/agent-03-raka/portrait.png', animations: DEFAULT_ANIMATIONS },
      { id: 'agent-04-mira', name: 'mira', suggestedRole: 'Designer', spritesheet: 'assets/characters/agent-04-mira/spritesheet.png', portrait: 'assets/characters/agent-04-mira/portrait.png', animations: DEFAULT_ANIMATIONS },
      { id: 'agent-05-nina', name: 'nina', suggestedRole: 'Content Creator', spritesheet: 'assets/characters/agent-05-nina/spritesheet.png', portrait: 'assets/characters/agent-05-nina/portrait.png', animations: DEFAULT_ANIMATIONS },
      { id: 'agent-06-arman', name: 'arman', suggestedRole: 'Project Manager', spritesheet: 'assets/characters/agent-06-arman/spritesheet.png', portrait: 'assets/characters/agent-06-arman/portrait.png', animations: DEFAULT_ANIMATIONS },
      { id: 'agent-07-luna', name: 'luna', suggestedRole: 'Operations', spritesheet: 'assets/characters/agent-07-luna/spritesheet.png', portrait: 'assets/characters/agent-07-luna/portrait.png', animations: DEFAULT_ANIMATIONS },
      { id: 'agent-08-sami', name: 'sami', suggestedRole: 'Analyst', spritesheet: 'assets/characters/agent-08-sami/spritesheet.png', portrait: 'assets/characters/agent-08-sami/portrait.png', animations: DEFAULT_ANIMATIONS },
    ],
  };

  /**
   * Pure idempotent ClipPlayer (selaras dengan Office-Casual-Animation-V4/animation-helper.mjs).
   * Memanggil setClip() dengan nama klip yang sama tidak mereset elapsed time.
   */
  class ClipPlayer {
    constructor(clips, initial = 'idle_down') {
      this.clips = clips;
      this.name = initial;
      this.elapsed = 0;
      this.setClip(initial, true);
    }

    setClips(clips) {
      if (clips && typeof clips === 'object') this.clips = clips;
    }

    setClip(name, restart = false) {
      if (!this.clips?.[name]) return false;
      if (name === this.name && !restart) return false;
      this.name = name;
      this.elapsed = 0;
      return true;
    }

    tick(deltaMs) {
      if (!Number.isFinite(deltaMs) || deltaMs < 0) return this.current();
      this.elapsed += Math.min(100, deltaMs);
      return this.current();
    }

    current() {
      const c = this.clips?.[this.name] || DEFAULT_ANIMATIONS.idle_down;
      const frames = Array.isArray(c.frames) && c.frames.length ? c.frames : [1];
      const length = frames.length;
      const fps = c.fps || 1;
      const raw = Math.floor((this.elapsed * fps) / 1000);
      const i = c.loop ? raw % length : Math.min(length - 1, raw);
      return {
        name: this.name,
        frame: frames[i],
        frameSlot: i,
        flipX: Boolean(c.flipX),
        done: !c.loop && raw >= length,
      };
    }
  }

  let manifest = DEFAULT_MANIFEST;
  let mapImage = null;
  let mapReady = false;
  let fallbackStep = 0;
  const sheetImages = new Map(); // id -> HTMLImageElement (spritesheet.png)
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

  function preloadSpritesheets() {
    for (const entry of manifest.characters) {
      if (sheetImages.has(entry.id)) continue;
      const url = resolvePackPath(entry.spritesheet || entry.runtime);
      const img = loadImage(url, (_, ok) => {
        if (ok) notifyReady();
      });
      if (img) sheetImages.set(entry.id, img);
    }
  }

  async function initAssets() {
    if (!mapImage) {
      const chain = [MAP_URL, FALLBACK_MAP_URL, LEGACY_FALLBACK_MAP_URL];
      const tryNext = (idx) => {
        if (idx >= chain.length) return;
        fallbackStep = idx;
        mapImage = loadImage(chain[idx], (_, ok) => {
          if (ok) {
            mapReady = true;
            notifyReady();
          } else {
            tryNext(idx + 1);
          }
        });
      };
      tryNext(0);
    }
    preloadSpritesheets();

    if (typeof fetch === 'function') {
      try {
        const res = await fetch(MANIFEST_URL);
        if (res.ok) {
          const parsed = await res.json();
          if (Array.isArray(parsed?.characters) && parsed.characters.length) {
            setManifest(parsed);
          }
        }
      } catch {
        // Tetap gunakan DEFAULT_MANIFEST bila offline atau dibuka dari file preview.
      }
    }
  }

  function setManifest(nextManifest) {
    if (!Array.isArray(nextManifest?.characters) || !nextManifest.characters.length) return;
    manifest = {
      ...DEFAULT_MANIFEST,
      ...nextManifest,
      animations: nextManifest.animations || DEFAULT_ANIMATIONS,
      origin: Array.isArray(nextManifest.origin) && nextManifest.origin.length === 2
        ? nextManifest.origin
        : DEFAULT_MANIFEST.origin,
    };
    sheetImages.clear();
    preloadSpritesheets();
    notifyReady();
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

  function getAnimations(spriteId) {
    const meta = spriteId ? getCharacterMeta(spriteId) : null;
    return meta?.animations || manifest.animations || DEFAULT_ANIMATIONS;
  }

  function createClipPlayer(spriteId, initial = 'idle_down') {
    return new ClipPlayer(getAnimations(spriteId), initial);
  }

  function getClipDurationSec(spriteId, clipName) {
    const clip = getAnimations(spriteId)?.[clipName];
    if (!clip || !Array.isArray(clip.frames) || !clip.frames.length) return 0.6;
    return clip.frames.length / Math.max(1, clip.fps || 5);
  }

  function defaultSpriteId(accountId) {
    const list = manifest.characters;
    return list[hashStr(String(accountId || 'muse')) % list.length].id;
  }

  function normalizeSpriteId(spriteId, accountId) {
    if (spriteId && manifest.characters.some((c) => c.id === spriteId)) return spriteId;
    return defaultSpriteId(accountId);
  }

  function getSpritesheetUrl(spriteId) {
    const meta = getCharacterMeta(spriteId);
    return resolvePackPath(meta.spritesheet || meta.runtime);
  }

  // portrait.png khusus untuk pemilih karakter & panel profil (bukan sprite berjalan di scene).
  function getPortraitUrl(spriteId) {
    const meta = getCharacterMeta(spriteId);
    return resolvePackPath(meta.portrait || meta.master || meta.runtime);
  }

  function getSpritesheetImage(spriteId) {
    const meta = getCharacterMeta(spriteId);
    const img = sheetImages.get(meta.id);
    if (!img) {
      preloadSpritesheets();
      return null;
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  function getMapImage() {
    return mapImage && mapReady && mapImage.naturalWidth > 0 ? mapImage : null;
  }

  function getOrigin() {
    return manifest.origin || [0.5, 138 / 144];
  }

  function getFrameSpec() {
    return {
      frameWidth: manifest.frameWidth || 96,
      frameHeight: manifest.frameHeight || 144,
      columns: manifest.columns || 4,
      rows: manifest.rows || 4,
    };
  }

  /**
   * Mengevaluasi frame spritesheet V4 aktual untuk karakter.
   * Tidak ada bouncing, translateY, rotasi, atau stretching sebagai pengganti langkah/duduk.
   */
  function evaluateAnimation(ch, _clock, motionEnabled) {
    const meta = getCharacterMeta(ch.spriteId);
    const { frameWidth: fw, frameHeight: fh, columns: cols } = getFrameSpec();
    const animations = getAnimations(meta.id);
    const state = ch.animState || STATES.IDLE;
    const dir = DIRECTIONS.includes(ch.dir) ? ch.dir : 'down';
    const sitProgress = Math.max(0, Math.min(1, ch.sitProgress || 0));
    const seated = state === STATES.WORKING || state === STATES.SEATED_IDLE || sitProgress > 0;

    let clipInfo;
    if (ch.clipPlayer) {
      ch.clipPlayer.setClips(animations);
      clipInfo = ch.clipPlayer.current();
    } else {
      const fallbackName = state === STATES.WALK ? `walk_${dir}`
        : state === STATES.SITTING_DOWN ? 'sit_down'
        : state === STATES.WORKING || state === STATES.SEATED_IDLE ? 'working'
        : state === STATES.STANDING_UP ? 'stand_up'
        : `idle_${dir}`;
      const clip = animations[fallbackName] || DEFAULT_ANIMATIONS.idle_down;
      clipInfo = {
        name: fallbackName,
        frame: clip.frames[0],
        frameSlot: 0,
        flipX: Boolean(clip.flipX),
        done: !clip.loop,
      };
    }

    let frame = clipInfo.frame;
    let flipX = clipInfo.flipX;

    // Saat duduk santai (bar stool / meja meeting) atau menunggu persetujuan di meja, tahan pose duduk tenang (frame 14).
    if (state === STATES.SEATED_IDLE || (ch.status === 'approval' && state === STATES.WORKING)) {
      const workingFrames = animations.working?.frames || [14, 15];
      frame = workingFrames[0];
      flipX = false;
    } else if (!motionEnabled) {
      if (state === STATES.WORKING || state === STATES.SEATED_IDLE || state === STATES.SITTING_DOWN) {
        const workingFrames = animations.working?.frames || [14, 15];
        frame = workingFrames[0];
        flipX = false;
      } else {
        const idleClip = animations[`idle_${dir}`] || DEFAULT_ANIMATIONS.idle_down;
        frame = idleClip.frames[0];
        flipX = Boolean(idleClip.flipX);
      }
    }

    const sx = (frame % cols) * fw;
    const sy = Math.floor(frame / cols) * fh;

    return {
      image: getSpritesheetImage(meta.id),
      sx,
      sy,
      sw: fw,
      sh: fh,
      offsetX: 0,
      offsetY: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      flipX,
      shadowScale: 1,
      state,
      dir,
      clipName: clipInfo.name,
      frame,
      done: clipInfo.done,
      seated,
      sitProgress,
      chairForeground: sitProgress > 0.2,
      hasDirectionalSprite: true,
      hasSeatedSprite: true,
      frameWidth: fw,
      frameHeight: fh,
    };
  }

  return {
    MAP_URL,
    FALLBACK_MAP_URL,
    LEGACY_FALLBACK_MAP_URL,
    PACK_BASE,
    MANIFEST_URL,
    DISPLAY_SCALE,
    STATES,
    DIRECTIONS,
    ClipPlayer,
    initAssets,
    setManifest,
    onAssetLoad,
    listCharacters,
    getCharacterMeta,
    getAnimations,
    createClipPlayer,
    getClipDurationSec,
    defaultSpriteId,
    normalizeSpriteId,
    getSpritesheetUrl,
    getPortraitUrl,
    getRuntimeUrl: getPortraitUrl,
    getMasterUrl: getPortraitUrl,
    getSpritesheetImage,
    getRuntimeImage: getSpritesheetImage,
    getMapImage,
    getOrigin,
    getFrameSpec,
    evaluateAnimation,
  };
})();
