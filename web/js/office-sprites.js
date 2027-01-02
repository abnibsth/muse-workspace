// --- Virtual AI Office: V4 Articulated Spritesheet Loader, ClipPlayer & Manifest Registry ---
// Menggunakan peta kantor landscape dua lantai (/Virtual-AI-Office-Landscape/office-landscape.png)
// dengan fallback portrait Duplex (/Virtual-AI-Office-Duplex/office-duplex.png) dan /office-map.jpg.

const OfficeSprites = (() => {
  const MAP_URL = '/Virtual-AI-Office-Landscape/office-landscape.png';
  const FALLBACK_MAP_URL = '/Virtual-AI-Office-Duplex/office-duplex.png';
  const LEGACY_FALLBACK_MAP_URL = '/office-map.jpg';
  const PACK_BASE = '/Office-Casual-Animation-V4';
  const MANIFEST_URL = `${PACK_BASE}/manifest.json`;
  const V6_BASE = '/Office-Activity-V6';
  const V6_MANIFEST_URL = `${V6_BASE}/manifest.json`;
  const V7_BASE = '/Office-V7';
  const V7_MANIFEST_URL = `${V7_BASE}/manifest.json`;
  const DISPLAY_SCALE = 0.36;

  // Fallback identik dengan web/Office-V7/manifest.json (16 halaman directional + 7 channel TV).
  const DEFAULT_V7_MANIFEST = {
    version: 7,
    cell: [96, 144],
    columns: 8,
    framesPerPage: 200,
    files: {
      'agent-01-kai': ['agents/agent-01-kai-0.png', 'agents/agent-01-kai-1.png'],
      'agent-02-maya': ['agents/agent-02-maya-0.png', 'agents/agent-02-maya-1.png'],
      'agent-03-raka': ['agents/agent-03-raka-0.png', 'agents/agent-03-raka-1.png'],
      'agent-04-mira': ['agents/agent-04-mira-0.png', 'agents/agent-04-mira-1.png'],
      'agent-05-nina': ['agents/agent-05-nina-0.png', 'agents/agent-05-nina-1.png'],
      'agent-06-arman': ['agents/agent-06-arman-0.png', 'agents/agent-06-arman-1.png'],
      'agent-07-luna': ['agents/agent-07-luna-0.png', 'agents/agent-07-luna-1.png'],
      'agent-08-sami': ['agents/agent-08-sami-0.png', 'agents/agent-08-sami-1.png'],
    },
    clips: {
      sitBack: { start: 0, count: 18, fps: 24, loop: false, anchor: [48, 108] },
      watchTV: { start: 24, count: 32, fps: 10, loop: true, anchor: [48, 108] },
      recline: { start: 56, count: 32, fps: 10, loop: true, anchor: [48, 108] },
      controller: { start: 88, count: 32, fps: 16, loop: true, anchor: [48, 108] },
      sitSide: { start: 120, count: 18, fps: 24, loop: false, anchor: [48, 108] },
      loungeSide: { start: 144, count: 32, fps: 10, loop: true, anchor: [48, 108] },
      sipSide: { start: 176, count: 32, fps: 12, loop: true, anchor: [48, 108] },
      carryCup: { start: 208, count: 16, fps: 16, loop: true, anchor: [48, 138] },
      arcade: { start: 224, count: 32, fps: 16, loop: true, anchor: [48, 138] },
      foosball: { start: 256, count: 32, fps: 16, loop: true, anchor: [48, 138] },
      barCoffee: { start: 288, count: 32, fps: 12, loop: true, anchor: [48, 108] },
      wave: { start: 320, count: 24, fps: 16, loop: false, anchor: [48, 138] },
      sitFront: { start: 344, count: 18, fps: 24, loop: false, anchor: [48, 108] },
      loungeFront: { start: 368, count: 32, fps: 10, loop: true, anchor: [48, 108] },
      standBack: { start: 0, count: 18, fps: 24, loop: false, anchor: [48, 108], reverse: true },
      standSide: { start: 120, count: 18, fps: 24, loop: false, anchor: [48, 108], reverse: true },
      standFront: { start: 344, count: 18, fps: 24, loop: false, anchor: [48, 108], reverse: true },
    },
    tv: {
      cell: [128, 54],
      columns: 6,
      frames: 48,
      fps: 12,
      files: {
        nature: 'tv/nature.png',
        aquarium: 'tv/aquarium.png',
        racing: 'tv/racing.png',
        football: 'tv/football.png',
        cartoon: 'tv/cartoon.png',
        night: 'tv/night.png',
        retro: 'tv/retro.png',
      },
      rect: [1390, 138, 126, 53],
    },
    seats: [
      { name: 'tvPurple', hip: [1384, 289], floor: 2, facing: 'back' },
      { name: 'tvGreen', hip: [1546, 289], floor: 2, facing: 'back' },
      { name: 'libraryA', hip: [211, 249], floor: 2, facing: 'front' },
      { name: 'libraryB', hip: [287, 249], floor: 2, facing: 'front' },
      { name: 'teaLeft', hip: [468, 258], floor: 2, facing: 'right' },
      { name: 'teaRight', hip: [565, 258], floor: 2, facing: 'left' },
      { name: 'bar1', hip: [201, 654], floor: 1, facing: 'back' },
      { name: 'bar2', hip: [243, 654], floor: 1, facing: 'back' },
      { name: 'bar3', hip: [284, 654], floor: 1, facing: 'back' },
      { name: 'sofaA', hip: [449, 854], floor: 1, facing: 'front' },
      { name: 'sofaB', hip: [525, 854], floor: 1, facing: 'front' },
      { name: 'lowerChair', hip: [618, 876], floor: 1, facing: 'left' },
      { name: 'gameOrange', hip: [1444, 849], floor: 1, facing: 'right' },
      { name: 'gameGreen', hip: [1547, 878], floor: 1, facing: 'left' },
    ],
  };

  function makeV6Range(start, count, ms, loop = true) {
    return {
      frames: Array.from({ length: count }, (_, i) => start + i),
      durationsMs: Array.from({ length: count }, () => ms),
      loop,
    };
  }

  // Fallback identik dengan web/Office-Activity-V6/manifest.json (agen 8 kolom 32 frame, kucing 4 kolom 16 frame).
  const DEFAULT_V6_MANIFEST = {
    version: 6,
    agents: {
      cell: [96, 144],
      columns: 8,
      anchor: [48, 138],
      files: {
        'agent-01-kai': 'assets/agent-01-kai.png',
        'agent-02-maya': 'assets/agent-02-maya.png',
        'agent-03-raka': 'assets/agent-03-raka.png',
        'agent-04-mira': 'assets/agent-04-mira.png',
        'agent-05-nina': 'assets/agent-05-nina.png',
        'agent-06-arman': 'assets/agent-06-arman.png',
        'agent-07-luna': 'assets/agent-07-luna.png',
        'agent-08-sami': 'assets/agent-08-sami.png',
      },
      clips: {
        coffee: makeV6Range(0, 32, 92, true),
        read: makeV6Range(32, 32, 95, true),
        phone: makeV6Range(64, 32, 72, true),
        relax: makeV6Range(96, 32, 114, true),
        yawn: makeV6Range(128, 32, 90, false),
        game: makeV6Range(160, 32, 65, true),
        pet: makeV6Range(192, 32, 93, true),
      },
    },
    cat: {
      cell: [64, 64],
      columns: 4,
      anchor: [32, 59],
      files: { cat: 'assets/cat.png' },
      clips: {
        walk: { frames: [0, 1, 2, 3], durationsMs: [130, 130, 130, 130], loop: true },
        sit: { frames: [4, 5, 6, 7], durationsMs: [650, 350, 350, 650], loop: true },
        sleep: { frames: [8, 9, 10, 11], durationsMs: [850, 850, 850, 850], loop: true },
        play: { frames: [12, 13, 14, 15], durationsMs: [500, 230, 210, 330], loop: true },
      },
    },
  };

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
  let v6Manifest = DEFAULT_V6_MANIFEST;
  let v7Manifest = DEFAULT_V7_MANIFEST;
  let mapImage = null;
  let mapReady = false;
  let fallbackStep = 0;
  const sheetImages = new Map(); // id -> HTMLImageElement (V4 spritesheet.png)
  const v6SheetImages = new Map(); // id -> HTMLImageElement (V6 lazy-loaded atlas)
  const v7AgentPages = new Map(); // id -> [img0, img1] (V7 lazy-loaded 2-page atlas)
  const v7TvImages = new Map(); // channel -> HTMLImageElement (V7 lazy-loaded TV atlas)
  let v6CatImage = null;
  const listeners = new Set();

  function resolveV7Path(rel) {
    if (!rel) return '';
    if (rel.startsWith('/') || rel.startsWith('http') || rel.startsWith('file:')) return rel;
    return `${V7_BASE}/${rel.replace(/^\.?\//, '')}`;
  }

  function ensureV7Pages(spriteId) {
    const meta = getCharacterMeta(spriteId);
    const id = meta?.id;
    if (!id) return null;
    if (v7AgentPages.has(id)) return v7AgentPages.get(id);
    const rels = v7Manifest?.files?.[id];
    if (!Array.isArray(rels) || rels.length < 2) return null;
    const pages = rels.map((rel) => loadImage(resolveV7Path(rel), (_, ok) => {
      if (ok) notifyReady();
    }));
    if (pages.every(Boolean)) {
      v7AgentPages.set(id, pages);
      return pages;
    }
    return null;
  }

  function hasV7Pages(spriteId) {
    const meta = getCharacterMeta(spriteId);
    return Boolean(meta?.id && v7AgentPages.has(meta.id));
  }

  function getV7Pages(spriteId) {
    const pages = ensureV7Pages(spriteId);
    if (!pages || pages.length < 2) return null;
    return pages.every((img) => img && img.complete && img.naturalWidth > 0) ? pages : null;
  }

  function pruneV7Pages(activeSpriteIds) {
    const keep = new Set(activeSpriteIds || []);
    for (const id of [...v7AgentPages.keys()]) {
      if (!keep.has(id)) v7AgentPages.delete(id);
    }
  }

  function ensureV7TvAtlas(channel) {
    const rel = v7Manifest?.tv?.files?.[channel];
    if (!rel) return null;
    if (v7TvImages.has(channel)) return v7TvImages.get(channel);
    const img = loadImage(resolveV7Path(rel), (_, ok) => {
      if (ok) notifyReady();
    });
    if (img) v7TvImages.set(channel, img);
    return img;
  }

  function getV7TvAtlas(channel) {
    if (!channel) return null;
    const img = ensureV7TvAtlas(channel);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  function getV7ClipDurationMs(clipName) {
    const clip = v7Manifest?.clips?.[clipName];
    if (!clip || !clip.count || !clip.fps) return 750;
    return (clip.count * 1000) / clip.fps;
  }

  function setV7Manifest(next) {
    if (!next?.clips || !next?.files) return;
    v7Manifest = next;
    notifyReady();
  }

  function resolveV6Path(rel) {
    if (!rel) return '';
    if (rel.startsWith('/') || rel.startsWith('http') || rel.startsWith('file:')) return rel;
    return `${V6_BASE}/${rel.replace(/^\.?\//, '')}`;
  }

  function ensureV6Atlas(spriteId) {
    const meta = getCharacterMeta(spriteId);
    const id = meta?.id;
    if (!id) return null;
    if (v6SheetImages.has(id)) return v6SheetImages.get(id);
    const rel = v6Manifest?.agents?.files?.[id];
    if (!rel) return null;
    const img = loadImage(resolveV6Path(rel), (_, ok) => {
      if (ok) notifyReady();
    });
    if (img) v6SheetImages.set(id, img);
    return img;
  }

  function getV6AtlasImage(spriteId) {
    const img = ensureV6Atlas(spriteId);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  function hasV6Atlas(spriteId) {
    const meta = getCharacterMeta(spriteId);
    return Boolean(meta?.id && v6SheetImages.has(meta.id));
  }

  function pruneV6Atlases(activeSpriteIds) {
    const keep = new Set(activeSpriteIds || []);
    for (const id of [...v6SheetImages.keys()]) {
      if (!keep.has(id)) v6SheetImages.delete(id);
    }
  }

  function ensureV6CatAtlas() {
    if (v6CatImage) return v6CatImage;
    const rel = v6Manifest?.cat?.files?.cat || 'assets/cat.png';
    v6CatImage = loadImage(resolveV6Path(rel), (_, ok) => {
      if (ok) notifyReady();
    });
    return v6CatImage;
  }

  function getV6CatAtlas() {
    const img = ensureV6CatAtlas();
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }

  function selectV6Frame(clip, elapsedMs) {
    if (!clip || !Array.isArray(clip.frames) || !clip.frames.length) return 0;
    if (typeof officeV5Frame === 'function') return officeV5Frame(clip, elapsedMs);
    const span = clip.durationsMs.reduce((sum, v) => sum + v, 0) || 1;
    let t = Math.max(0, elapsedMs);
    if (clip.loop) t %= span;
    for (let i = 0; i < clip.frames.length; i++) {
      if (t < clip.durationsMs[i]) return clip.frames[i];
      t -= clip.durationsMs[i];
    }
    return clip.frames[clip.frames.length - 1];
  }

  function getV6ClipDurationMs(activity) {
    const clip = v6Manifest?.agents?.clips?.[activity];
    if (!clip || !Array.isArray(clip.durationsMs)) return 2800;
    return clip.durationsMs.reduce((sum, v) => sum + v, 0);
  }

  function setV6Manifest(next) {
    if (!next?.agents?.clips || !next?.cat?.clips) return;
    v6Manifest = next;
    notifyReady();
  }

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
      try {
        const resV6 = await fetch(V6_MANIFEST_URL);
        if (resV6.ok) {
          const parsedV6 = await resV6.json();
          if (parsedV6?.agents?.clips && parsedV6?.cat?.clips) {
            setV6Manifest(parsedV6);
          }
        }
      } catch {
        // Gunakan DEFAULT_V6_MANIFEST bila offline.
      }
      try {
        const resV7 = await fetch(V7_MANIFEST_URL);
        if (resV7.ok) {
          const parsedV7 = await resV7.json();
          if (parsedV7?.clips && parsedV7?.files) {
            setV7Manifest(parsedV7);
          }
        }
      } catch {
        // Gunakan DEFAULT_V7_MANIFEST bila offline.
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
    const hasValidDeskSeat = Boolean(ch.seatTarget && ch.seatTarget.kind === 'desk');
    const seatingMgr = typeof OfficeSeating !== 'undefined' ? OfficeSeating.getManager?.() : null;
    const hasValidActivitySeat = Boolean(
      ch.seatTarget
      && ch.seatTarget.kind === 'activity'
      && (seatingMgr
        ? (Number.isFinite(ch.seatTarget.hipX) && Number.isFinite(ch.seatTarget.hipY))
        : (Number.isFinite(ch.seatTarget.hipX ?? ch.seatTarget.seatX) && Number.isFinite(ch.seatTarget.hipY ?? ch.seatTarget.seatY)))
    );
    const claimValid = !seatingMgr
      || Boolean(ch.seatClaim && seatingMgr.getClaim(ch.id) === ch.seatClaim);

    // Aktivitas & transisi directional V7 (2 halaman per agen, anchor hip [48,108] atau foot [48,138]).
    const v7Name = (ch.v7Clip && v7Manifest?.clips?.[ch.v7Clip]) ? ch.v7Clip : null;
    if (v7Name) {
      const v7IsSeated = typeof OfficeSeating !== 'undefined'
        ? OfficeSeating.isSeatedClip(v7Name, 'v7')
        : (v7Manifest.clips[v7Name]?.anchor?.[1] === 108);
      // ATURAN MUTLAK V7.2: Validasi 8-syarat sebelum merender pose duduk V7!
      const v7Check = v7IsSeated && seatingMgr && typeof OfficeSeating.validateSeatedRender === 'function'
        ? OfficeSeating.validateSeatedRender(ch, { manager: seatingMgr, engine: 'v7', clipName: v7Name })
        : { ok: !v7IsSeated || (hasValidActivitySeat && claimValid && (state === STATES.SEATED_IDLE || state === STATES.SITTING_DOWN || state === STATES.STANDING_UP)) };
      const v7SeatPermitted = !v7IsSeated || v7Check.ok;
      const v7Pages = v7SeatPermitted ? getV7Pages(meta.id) : null;
      // Guard ketat untuk V7 arcade: wajib berdiri di [1527,835], pemilik sah, status Siap, & page 1 siap.
      // Jika gagal/belum siap, JANGAN jatuh ke V6 duduk — pakai berdiri menghadap atas V4!
      let arcadeChecked = null;
      if (v7Name === 'arcade' && typeof OfficeRecreation !== 'undefined') {
        const owner = typeof OfficeBehavior !== 'undefined' ? OfficeBehavior.getOwner?.('arcade_cabinet') : ch.id;
        arcadeChecked = OfficeRecreation.arcadePose({
          floor: ch.floorId === 'floor-2' ? 2 : 1,
          x: ch.wx,
          y: ch.wy,
          owner: owner || ch.id,
          agentId: ch.id,
          ready: ch.status === 'ready',
          pages: v7Pages,
          manifest: v7Manifest,
          activity: 'arcade',
        });
      }
      const allowV7 = v7Name === 'arcade'
        ? Boolean(v7Pages && (typeof OfficeRecreation === 'undefined' || arcadeChecked))
        : Boolean(v7Pages);
      if (allowV7) {
        const clip = v7Manifest.clips[v7Name];
        const elapsed = motionEnabled ? Math.max(0, ch.v7ElapsedMs || 0) : 0;
        const tick = Math.floor((elapsed * clip.fps) / 1000);
        const i = clip.loop ? tick % clip.count : Math.min(clip.count - 1, tick);
        const index = clip.start + (clip.reverse ? clip.count - 1 - i : i);
        const fpp = v7Manifest.framesPerPage || 200;
        const colsV7 = v7Manifest.columns || 8;
        const [vw, vh] = v7Manifest.cell || [96, 144];
        const local = index % fpp;
        const anchor = clip.anchor || [48, 138];
        return {
          image: v7Pages[Math.floor(index / fpp)],
          v7Pages,
          v7Clip: v7Name,
          v7ElapsedMs: elapsed,
          v7Anchor: anchor,
          v7Scale: arcadeChecked?.scale || null,
          sx: (local % colsV7) * vw,
          sy: Math.floor(local / colsV7) * vh,
          sw: vw,
          sh: vh,
          offsetX: 0,
          offsetY: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          flipX: Boolean(ch.v7Flip),
          shadowScale: 1,
          state,
          dir,
          clipName: `v7_${v7Name}`,
          frame: index,
          done: !clip.loop && tick >= clip.count,
          seated,
          sitProgress,
          chairForeground: false,
          hasDirectionalSprite: true,
          hasSeatedSprite: true,
          frameWidth: vw,
          frameHeight: vh,
          isV7: true,
          assetVersion: 'V7',
          isHipAnchored: anchor[1] === 108,
        };
      }
      // Saat halaman V7 sedang didekode atau pose ditolak, JANGAN jatuh ke V6 duduk — wajib berdiri V4!
      const fallbackDir = v7Name === 'arcade' ? 'up' : dir;
      const idleClip = animations[`idle_${fallbackDir}`] || DEFAULT_ANIMATIONS.idle_up;
      const f = idleClip.frames[0];
      return {
        image: getSpritesheetImage(meta.id),
        sx: (f % cols) * fw,
        sy: Math.floor(f / cols) * fh,
        sw: fw,
        sh: fh,
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        flipX: Boolean(idleClip.flipX),
        shadowScale: 1,
        state,
        dir: fallbackDir,
        clipName: `idle_${fallbackDir}`,
        frame: f,
        done: true,
        seated: false,
        sitProgress: 0,
        chairForeground: false,
        hasDirectionalSprite: true,
        hasSeatedSprite: true,
        frameWidth: fw,
        frameHeight: fh,
        assetVersion: 'V4',
      };
    }

    // Aktivitas santai V6 (8 kolom, 32 frame per klip).
    // ATURAN MUTLAK V7.2: Pose duduk V6 HANYA boleh pada kursi non-TV yang sah (dilarang di tvPurple/tvGreen)!
    const v6SeatCheck = ch.v6Clip && ch.v6Clip !== 'pet' && seatingMgr && typeof OfficeSeating.validateSeatedRender === 'function'
      ? OfficeSeating.validateSeatedRender(ch, { manager: seatingMgr, engine: 'v6', clipName: ch.v6Clip })
      : { ok: state === STATES.SEATED_IDLE && hasValidActivitySeat && claimValid };
    const v6AllowedHere = ch.v6Clip === 'pet'
      ? state === STATES.IDLE
      : Boolean(v6SeatCheck.ok);
    const v6Name = (ch.status === 'ready' && !ch.v7Clip && ch.v6Clip && v6AllowedHere)
      ? ch.v6Clip
      : null;
    const v6Spec = v6Name ? v6Manifest?.agents : null;
    const v6Clip = v6Spec?.clips?.[v6Name] || null;
    if (v6Clip) {
      const v6Img = getV6AtlasImage(meta.id);
      if (v6Img) {
        const [vw, vh] = v6Spec.cell || [96, 144];
        const vCols = v6Spec.columns || 8;
        const elapsed = motionEnabled ? Math.max(0, ch.v6ElapsedMs || 0) : 0;
        const frame = selectV6Frame(v6Clip, elapsed);
        const totalMs = getV6ClipDurationMs(v6Name);
        const done = !v6Clip.loop && elapsed >= totalMs;
        return {
          image: v6Img,
          sx: (frame % vCols) * vw,
          sy: Math.floor(frame / vCols) * vh,
          sw: vw,
          sh: vh,
          offsetX: 0,
          offsetY: 0,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
          flipX: Boolean(ch.v6FlipX),
          shadowScale: 1,
          state,
          dir,
          clipName: `v6_${v6Name}`,
          frame,
          done,
          seated,
          sitProgress,
          chairForeground: false, // Pose V6 duduk menghadap kamera/samping agar tubuh & properti tidak terpotong sandaran belakang
          hasDirectionalSprite: true,
          hasSeatedSprite: true,
          frameWidth: vw,
          frameHeight: vh,
          isV6: true,
          assetVersion: 'V6',
        };
      }
    }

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
    let resolvedClipName = clipInfo.name;
    let resolvedSeated = seated;

    // ATURAN MUTLAK V7.2: Jangan merender pose duduk V4 (SEATED_IDLE / SITTING_DOWN / STANDING_UP) tanpa kursi & klaim valid!
    const v4SeatCheck = !hasValidDeskSeat && seatingMgr && typeof OfficeSeating.validateSeatedRender === 'function'
      ? OfficeSeating.validateSeatedRender(ch, { manager: seatingMgr, engine: 'v4', clipName: clipInfo.name })
      : { ok: hasValidDeskSeat || (hasValidActivitySeat && claimValid) };
    const v4SeatedInvalid = (state === STATES.SEATED_IDLE || state === STATES.SITTING_DOWN || state === STATES.STANDING_UP)
      && !hasValidDeskSeat
      && !v4SeatCheck.ok;
    if (v4SeatedInvalid) {
      const idleClip = animations[`idle_${dir}`] || DEFAULT_ANIMATIONS.idle_down;
      frame = idleClip.frames[0];
      flipX = Boolean(idleClip.flipX);
      resolvedClipName = `idle_${dir}`;
      resolvedSeated = false;
    } else if (state === STATES.SEATED_IDLE || (ch.status === 'approval' && state === STATES.WORKING)) {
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
        resolvedClipName = `idle_${dir}`;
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
      clipName: resolvedClipName,
      frame,
      done: clipInfo.done,
      seated: resolvedSeated,
      sitProgress,
      chairForeground: sitProgress > 0.2,
      hasDirectionalSprite: true,
      hasSeatedSprite: true,
      frameWidth: fw,
      frameHeight: fh,
      assetVersion: 'V4',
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
    V6_BASE,
    V6_MANIFEST_URL,
    setV6Manifest,
    getV6Manifest: () => v6Manifest,
    getV6AgentClip: (name) => v6Manifest?.agents?.clips?.[name] || null,
    getV6ClipDurationMs,
    getV6CatSpec: () => v6Manifest?.cat || DEFAULT_V6_MANIFEST.cat,
    getV6CatClip: (name) => v6Manifest?.cat?.clips?.[name] || null,
    selectV6Frame,
    ensureV6Atlas,
    hasV6Atlas,
    getV6AtlasImage,
    pruneV6Atlases,
    ensureV6CatAtlas,
    getV6CatAtlas,
    V7_BASE,
    V7_MANIFEST_URL,
    setV7Manifest,
    getV7Manifest: () => v7Manifest,
    getV7Clip: (name) => v7Manifest?.clips?.[name] || null,
    getV7ClipDurationMs,
    ensureV7Pages,
    hasV7Pages,
    getV7Pages,
    pruneV7Pages,
    ensureV7TvAtlas,
    getV7TvAtlas,
  };
})();
