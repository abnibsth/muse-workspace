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

  function games(ctx, arcade, consoleOn, t, light) {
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

    // Keep the TV's landscape: drifting pixel clouds, reflected scan and
    // an extra player sprite crossing the terrain during a console session.
    const pulse = .5 + .5 * Math.sin(t * 1.7);
    glow(ctx, 1453, 164, 94, '#80ccff', light * (consoleOn ? .46 : .22 + pulse * .06));
    pixel(ctx, '#84cfff', consoleOn ? .21 : .07 + pulse * .04, 1390, 137, 126, 54);
    for (let i = 0; i < 3; i++) {
      const p = (t * .032 + i / 3) % 1;
      const alpha = .65 * Math.sin(p * Math.PI);
      pixel(ctx, '#fff7db', alpha, 1391 + p * 108, 144 + i * 5, 15, 2);
      pixel(ctx, '#fff7db', alpha, 1395 + p * 108, 142 + i * 5, 7, 2);
    }
    if (consoleOn) {
      const x = 1400 + (t * 17) % 101;
      const y = 178 - Math.abs(Math.sin(t * 2)) * 9;
      pixel(ctx, '#253965', .95, x, y, 8, 8);
      pixel(ctx, '#ffcc61', 1, x + 1, y + 1, 6, 4);
      pixel(ctx, '#ffffff', 1, x + 5, y + 2, 2, 2);
    }
    pixel(ctx, '#d6faff', .13, 1390, 137 + Math.floor(t * 10) % 54, 126);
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
    let brewer, arcade = false, consoleOn = false;
    for (const ch of characters || []) {
      // A reservation is made before walking; don't start machines en route.
      if (ch.animState !== 'idle' && ch.animState !== 'seated_idle') continue;
      switch (ch.idlePlan?.activityType) {
        case 'make_coffee': brewer = ch; break;
        case 'play_arcade': arcade = true; break;
        case 'play_console': consoleOn = true; break;
      }
    }
    ctx.save();
    try {
      plants(ctx, t, dark, low);
      coffee(ctx, brewer, t, light, env.motion, low);
      for (let i = 0; i < monitors.length; i++) {
        workstation(ctx, i, activeDesks?.has(i), t, light, dark);
      }
      games(ctx, arcade, consoleOn, t, light);
    } finally {
      ctx.restore();
    }
  }

  return { draw };
})();
