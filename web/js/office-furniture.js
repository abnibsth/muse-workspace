// Landscape-only furniture pass. Native pixel coordinates, after lighting and before actors.
const OfficeFurniture = (() => {
  // Inside the bezels, in OfficeMap desk index order. The screen centres differ
  // from the chair centres, especially on the graphic studio's purple carpet.
  const monitors = [
    [405, 565, 37, 20], [506, 565, 35, 20], [617, 565, 35, 20],
    [406, 660, 36, 19], [511, 661, 35, 18], [615, 660, 37, 19],
    [1044, 605, 41, 23], [1152, 605, 42, 23], [1258, 605, 41, 23],
    [1144, 224, 33, 17], [1233, 224, 31, 17],
  ];
  // Leaf tips on palms, greenhouse shelves, trailing vines and potted plants.
  const foliage = [
    [68, 206], [82, 321], [634, 128], [715, 122], [778, 109], [842, 123],
    [900, 141], [1016, 129], [1075, 230], [1306, 246], [1591, 114],
    [166, 408], [327, 421], [1351, 405], [1510, 406], [686, 475], [987, 481],
    [66, 547], [378, 581], [593, 582], [1337, 546], [1586, 537], [76, 771],
    [291, 761], [1223, 737], [1598, 702], [987, 865],
  ];

  function pixel(ctx, color, alpha, x, y, w = 1, h = 1) {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
  }

  function glow(ctx, x, y, radius, color, strength) {
    if (!strength || !ctx.createRadialGradient) return;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color + '00');
    pixel(ctx, gradient, strength, x - radius, y - radius, radius * 2, radius * 2);
  }

  function workstation(ctx, index, occupied, t, light, dark) {
    const [x, y, w, h] = monitors[index];
    if (!occupied) {
      pixel(ctx, '#0c1526', .63 + .23 * dark, x, y, w, h);
      pixel(ctx, '#ffc16f', .65, x + w - 3, y + h + 1, 2);
      return;
    }
    const studio = index >= 6 && index <= 8;
    const tint = studio ? '#c69aff' : '#75d9ff';
    const pulse = Math.sin(t * 2 + index * 4);
    glow(ctx, x + w / 2, y + h / 2, 48, tint, light * (.35 + .04 * pulse));
    // Keep the studio artwork visible; other screens show a tiny live editor.
    pixel(ctx, studio ? tint : '#133a60', studio ? .21 : .76, x, y, w, h);
    pixel(ctx, '#9cffce', .95, x + w - 3, y + h + 1, 2);
    if (studio) {
      const u = x + 8 + (w - 16) * (.5 + .5 * Math.sin(t + index));
      const v = y + 10 + Math.cos(t * 1.7 + index) * 5;
      pixel(ctx, '#26395b', .85, u, v, 4, 4);
      pixel(ctx, '#ffffff', .95, u, v, 2, 3);
      pixel(ctx, '#ffffff', .95, u + 2, v + 2, 1, 2);
    } else {
      const tick = Math.floor(t * 4 + index * 3);
      for (let row = 0; row < 4; row++) {
        const start = x + (row % 3 ? 7 : 3);
        const len = row === 3 ? 3 + tick % 16 : 6 + (row * 7 + index + Math.floor(tick / 16)) % 13;
        pixel(ctx, row % 2 ? '#a7f3df' : '#ffe1a5', .83, start, y + 3 + row * 3, len);
        if (row === 3 && tick % 4 < 2) pixel(ctx, '#ffffff', .95, start + len + 1, y + 11, 1, 3);
      }
    }
    pixel(ctx, '#e2faff', .16, x, y + Math.floor(t * 6 + index) % h, w);
  }

  function coffee(ctx, brewer, t, light, motion, low) {
    const progress = brewer && motion && brewer.idlePlan.durationSec > 0
      ? 1 - brewer.activityTimer / brewer.idlePlan.durationSec : .5;
    const pouring = brewer && progress >= .15 && progress < .85;
    const led = pouring ? '#ffaf45' : '#79ffad';
    const pulse = .82 + .18 * Math.sin(t * (pouring ? 6 : 1.8));
    glow(ctx, 148, 576, 11, led, light * pulse * .6);
    pixel(ctx, led, pulse, 146, 575, 4, 2);
    pixel(ctx, '#80e7ff', .7, 196, 574, 8, 2);
    if (brewer) {
      // Cup on the drip tray: warm up, extract, then hold the full cup.
      const x = brewer.idlePlan.object?.id === 'coffee_station_right' ? 170 : 141;
      if (pouring) pixel(ctx, '#ab602c', .95, x, 582, 1 + Math.floor(t * 6) % 2, 6);
      pixel(ctx, '#fff3d9', .98, x - 4, 587, 9, 6);
      pixel(ctx, '#fff3d9', .98, x + 5, 588, 2, 3);
      pixel(ctx, '#63321e', .95, x - 3, 587, Math.max(1, Math.min(7, Math.ceil(progress * 8))));
    }
    const count = low ? 1 : brewer ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const age = (t * (brewer ? .53 : .34) + i / count) % 1;
      const alpha = Math.sin(age * Math.PI) * (brewer ? .76 : .47);
      for (let j = 0; j < 5; j++) {
        const x = 155 + i * 5 + Math.sin(age * 6 + i + j * .56) * 3;
        pixel(ctx, '#fffae8', alpha * (1 - j * .14), x, 562 - age * 22 - j * 2, 2, 2);
      }
    }
  }

  function plants(ctx, t, dark, low) {
    // Animate just a few stepped leaf edges, never paste unlit image patches
    // over the shaded map. Offsets shrink toward the stem.
    for (let i = 0; i < foliage.length; i += low ? 2 : 1) {
      const [x, y] = foliage[i];
      const sway = Math.sin(t * 1.4 + x * .02) + .6 * Math.sin(t * 2.1 + i);
      for (const side of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          const u = x + side * (2 + j * 3) + sway * j * .65;
          const v = y - j * 2 + side * sway * j * .35;
          pixel(ctx, '#174d35', .48, u, v + 1, 4, 3);
          pixel(ctx, '#c5e872', (.52 - dark * .32), u, v, 4, 2);
        }
      }
    }
  }

  // Interactive Smart TV state machine (OFF -> TURNING_ON -> WATCHING/GAMING -> TURNING_OFF -> OFF)
  const WATCH_CHANNELS = ['nature', 'aquarium', 'night', 'football', 'cartoon'];
  const GAME_CHANNELS = ['racing', 'retro'];
  const TV_RECT = [1390, 138, 126, 53];
  const tvState = {
    state: 'OFF',
    channel: null,
    viewers: new Map(), // agentId -> 'watch' | 'game'
    sessionMs: 0,
    transitionSec: 0,
    lastClock: null,
    forcedChannel: null,
  };

  function pickTvChannel(mode, env) {
    if (tvState.forcedChannel) return tvState.forcedChannel;
    if (mode === 'game') {
      return GAME_CHANNELS[Math.floor(Math.random() * GAME_CHANNELS.length)];
    }
    if ((env?.darkness || 0) >= 0.6 && Math.random() < 0.35) return 'night';
    return WATCH_CHANNELS[Math.floor(Math.random() * WATCH_CHANNELS.length)];
  }

  function syncTv(characters, clock, env) {
    const dt = tvState.lastClock === null ? 0.016 : Math.max(0, Math.min(0.25, clock - tvState.lastClock));
    tvState.lastClock = clock;

    const activeViewers = new Map();
    for (const ch of characters || []) {
      if (ch.animState !== 'seated_idle') continue;
      const actType = ch.idlePlan?.activityType;
      const group = ch.seatTarget?.furnitureGroup || ch.idlePlan?.object?.furnitureGroup;
      if (group === 'f2_tv_lounge' || actType === 'watch_tv' || actType === 'play_console') {
        const mode = (actType === 'play_console' || ch.v7Clip === 'controller') ? 'game' : 'watch';
        activeViewers.set(ch.id || `v_${activeViewers.size}`, mode);
      }
    }
    tvState.viewers = activeViewers;

    const hasViewers = activeViewers.size > 0;
    const anyGaming = [...activeViewers.values()].includes('game');
    const desiredMode = anyGaming ? 'game' : 'watch';

    if (hasViewers) {
      if (tvState.state === 'OFF' || tvState.state === 'TURNING_OFF') {
        tvState.state = env?.motion === false ? (desiredMode === 'game' ? 'GAMING' : 'WATCHING') : 'TURNING_ON';
        tvState.transitionSec = env?.motion === false ? 0 : 0.35;
        tvState.sessionMs = 0;
        tvState.channel = pickTvChannel(desiredMode, env);
        if (typeof OfficeSprites !== 'undefined') OfficeSprites.ensureV7TvAtlas?.(tvState.channel);
      } else {
        // Switch channel only if mode changes between watch <-> game (never cycle randomly mid-session!)
        const isGameCh = GAME_CHANNELS.includes(tvState.channel);
        if ((desiredMode === 'game' && !isGameCh) || (desiredMode === 'watch' && isGameCh)) {
          tvState.channel = pickTvChannel(desiredMode, env);
          if (typeof OfficeSprites !== 'undefined') OfficeSprites.ensureV7TvAtlas?.(tvState.channel);
        }
        if (tvState.state === 'TURNING_ON') {
          if (env?.motion === false) {
            tvState.transitionSec = 0;
            tvState.state = desiredMode === 'game' ? 'GAMING' : 'WATCHING';
          } else {
            tvState.transitionSec -= dt;
            if (tvState.transitionSec <= 0) tvState.state = desiredMode === 'game' ? 'GAMING' : 'WATCHING';
          }
        } else {
          tvState.state = desiredMode === 'game' ? 'GAMING' : 'WATCHING';
        }
      }
      if (env?.motion !== false) tvState.sessionMs += dt * 1000;
    } else if (tvState.state !== 'OFF') {
      if (env?.motion === false) {
        tvState.state = 'OFF';
        tvState.channel = null;
        tvState.sessionMs = 0;
        tvState.transitionSec = 0;
      } else if (tvState.state !== 'TURNING_OFF') {
        tvState.state = 'TURNING_OFF';
        tvState.transitionSec = 0.25;
      } else {
        tvState.transitionSec -= dt;
        if (tvState.transitionSec <= 0) {
          tvState.state = 'OFF';
          tvState.channel = null;
          tvState.sessionMs = 0;
        }
      }
    }
    return tvState;
  }

  function games(ctx, arcade, tv, t, light, env) {
    // Native arcade marquee and inset CRT. A tiny two-paddle attract loop.
    const phase = t * (arcade ? 2.6 : 1.2);
    const hue = Math.sin(phase) > 0 ? '#ff8cbc' : '#76ebff';
    glow(ctx, 1530, 768, 44, hue, light * (arcade ? .47 : .21));
    pixel(ctx, hue, .18 + .08 * Math.sin(phase), 1509, 741, 40, 9);
    pixel(ctx, '#111b49', arcade ? .8 : .46, 1513, 759, 34, 21);
    const travel = Math.acos(Math.cos(phase)) / Math.PI;
    const ballY = 768 + Math.sin(phase * 1.6) * 8;
    pixel(ctx, '#5df3ff', .94, 1514, 766 + Math.sin(phase * 1.6 + .3) * 6, 2, 6);
    pixel(ctx, '#ff9fbe', .94, 1544, 766 + Math.sin(phase * 1.6 - .3) * 6, 2, 6);
    pixel(ctx, '#ffed98', 1, 1516 + travel * 26, ballY, 2, 2);

    // Interactive Smart TV V7: strictly clipped inside bezel [1390, 138, 126, 53].
    const v7m = typeof OfficeSprites !== 'undefined' ? OfficeSprites.getV7Manifest?.() : null;
    const [tx, ty, tw, th] = v7m?.tv?.rect || TV_RECT;
    const tvActive = tv.state !== 'OFF';
    const tvPower = !tvActive ? 0
      : tv.state === 'TURNING_ON' ? Math.max(0.25, 1 - tv.transitionSec / 0.35)
      : tv.state === 'TURNING_OFF' ? Math.max(0, tv.transitionSec / 0.25)
      : 1;

    if (!tvActive) {
      // TV OFF: clean dark glass inside bezel, zero active channel rendering.
      pixel(ctx, '#111524', 0.94, tx, ty, tw, th);
      pixel(ctx, '#26324d', 0.22, tx + 4, ty + 3, tw - 24, 2);
      return;
    }

    // Soft localized glow from active TV screen (especially cozy at night).
    const glowTint = tv.state === 'GAMING' ? '#7dd3fc' : '#93c5fd';
    glow(ctx, tx + tw / 2, ty + th / 2 + 10, 96, glowTint, light * 0.44 * tvPower);

    const atlas = tv.channel && typeof OfficeSprites !== 'undefined'
      ? OfficeSprites.getV7TvAtlas?.(tv.channel)
      : null;
    const elapsedMs = env?.motion === false ? 0 : (tv.sessionMs || t * 1000);

    if (atlas && v7m && typeof OfficeV7 !== 'undefined' && typeof ctx.drawImage === 'function') {
      ctx.save();
      if (typeof ctx.beginPath === 'function' && typeof ctx.rect === 'function' && typeof ctx.clip === 'function') {
        ctx.beginPath();
        ctx.rect(tx, ty, tw, th);
        ctx.clip();
      }
      ctx.globalAlpha = tvPower;
      OfficeV7.screen(ctx, v7m, atlas, elapsedMs);
      ctx.restore();
    } else {
      // Clean pixel fallback while channel atlas decodes or in headless unit tests.
      pixel(ctx, '#111524', 0.95, tx, ty, tw, th);
      pixel(ctx, tv.state === 'GAMING' ? '#38bdf8' : '#84cfff', 0.32 * tvPower, tx + 2, ty + 2, tw - 4, th - 4);
      const px = tx + 8 + Math.floor((elapsedMs * 0.025) % Math.max(1, tw - 26));
      pixel(ctx, '#fff7db', 0.85 * tvPower, px, ty + 14, 14, 3);
      if (tv.state === 'GAMING') {
        const py = ty + 34 - Math.abs(Math.sin(t * 2.2)) * 10;
        pixel(ctx, '#ffcc61', 0.95 * tvPower, tx + 14 + (t * 22) % (tw - 30), py, 6, 5);
      }
    }
    pixel(ctx, '#d6faff', 0.11 * tvPower, tx, ty + Math.floor(t * 10) % th, tw, 1);
  }

  function wallClock(ctx, minutes, dark) {
    if (!Number.isFinite(minutes)) return;
    // Pixel-crisp wall clock mounted cleanly on the Floor 2 upper wall pillar.
    const cx = 1049, cy = 96;
    const faceAlpha = 1 - dark * 0.22;
    pixel(ctx, '#4f3524', 0.95, cx - 8, cy - 8, 16, 16);
    pixel(ctx, '#7c573c', 0.95, cx - 7, cy - 7, 14, 14);
    pixel(ctx, '#f8f2df', faceAlpha, cx - 6, cy - 6, 12, 12);
    // Cardinal tick pixels
    pixel(ctx, '#4b3b2c', 0.85, cx, cy - 5, 1, 1);
    pixel(ctx, '#4b3b2c', 0.85, cx + 4, cy, 1, 1);
    pixel(ctx, '#4b3b2c', 0.85, cx, cy + 4, 1, 1);
    pixel(ctx, '#4b3b2c', 0.85, cx - 5, cy, 1, 1);
    const hrs = ((minutes / 60) % 12) * (Math.PI / 6) - Math.PI / 2;
    const mins = ((minutes % 60) / 60) * (Math.PI * 2) - Math.PI / 2;
    // Draw stepped pixel hands (hour = 3px, minute = 4.5px)
    for (let s = 1; s <= 3; s++) {
      pixel(ctx, '#241b16', 0.95, cx + Math.cos(hrs) * s, cy + Math.sin(hrs) * s, 1, 1);
    }
    for (let s = 1; s <= 4; s++) {
      pixel(ctx, '#513c2f', 0.9, cx + Math.cos(mins) * s, cy + Math.sin(mins) * s, 1, 1);
    }
    pixel(ctx, '#c94a38', 0.95, cx, cy, 1, 1);
  }

  function draw(ctx, map, characters, activeDesks, env, clock, mapImg) {
    if (!mapImg || !map || !env || env.prefs?.furniture === false ||
        map.pixelW !== 1672 || map.pixelH !== 941 ||
        (mapImg.naturalWidth && (mapImg.naturalWidth !== 1672 || mapImg.naturalHeight !== 941))) return;
    const low = env.prefs?.quality === 'low';
    const t = env.motion ? Math.floor(clock * (low ? 6 : 12)) / (low ? 6 : 12) : 1;
    const lighting = env.prefs?.lighting !== false;
    const dark = lighting ? env.darkness || 0 : 0;
    const light = lighting ? .48 + .52 * dark : 0;
    let brewer, arcade = false;
    for (const ch of characters || []) {
      // A reservation is made before walking; don't start machines en route.
      if (ch.animState !== 'idle' && ch.animState !== 'seated_idle') continue;
      switch (ch.idlePlan?.activityType) {
        case 'make_coffee': brewer = ch; break;
        case 'play_arcade': arcade = true; break;
      }
    }
    const tv = syncTv(characters, clock, env);
    ctx.save();
    try {
      plants(ctx, t, dark, low);
      coffee(ctx, brewer, t, light, env.motion, low);
      for (let i = 0; i < monitors.length; i++) {
        workstation(ctx, i, activeDesks?.has(i), t, light, dark);
      }
      games(ctx, arcade, tv, t, light, env);
      wallClock(ctx, env.minutes, dark);
    } finally {
      ctx.restore();
    }
  }

  const tv = {
    getState: () => ({
      state: tvState.state,
      channel: tvState.channel,
      viewers: [...tvState.viewers.keys()],
      viewerCount: tvState.viewers.size,
      sessionMs: tvState.sessionMs,
    }),
    setChannel: (ch) => {
      tvState.forcedChannel = ch || null;
      if (ch && tvState.state !== 'OFF') {
        tvState.channel = ch;
        if (typeof OfficeSprites !== 'undefined') OfficeSprites.ensureV7TvAtlas?.(ch);
      }
    },
    reset: () => {
      tvState.state = 'OFF';
      tvState.channel = null;
      tvState.viewers.clear();
      tvState.sessionMs = 0;
      tvState.transitionSec = 0;
      tvState.lastClock = null;
      tvState.forcedChannel = null;
    },
    WATCH_CHANNELS,
    GAME_CHANNELS,
  };

  return { draw, tv };
})();
