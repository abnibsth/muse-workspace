// Native landscape pixels. The cached map is also the source for chair/rail occlusion.
const OfficeLighting = (() => {
  const W = 1672, H = 941;
  const windows = [];
  function row(y, bottom, edges) {
    for (let i = 0; i < edges.length; i += 2) {
      windows.push({ x: edges[i], y, w: edges[i + 1] - edges[i], h: bottom - y });
    }
  }
  // Exclude uprights, lintels, the stair opening and the greenhouse crossbars.
  row(16, 64, [61,118, 125,183, 190,250, 258,321, 328,392, 400,464, 471,534, 541,599,
    1074,1132, 1140,1202, 1210,1273, 1281,1346, 1353,1415, 1422,1486, 1493,1550, 1557,1614]);
  const greenhouse = [646,695, 703,753, 760,809, 816,857, 864,912, 919,970, 977,1029];
  row(16, 64, greenhouse);
  row(72, 87, greenhouse);
  row(95, 119, greenhouse);
  row(127, 143, greenhouse);
  row(150, 177, greenhouse);
  row(478, 520, [61,119, 126,183, 190,250, 258,320, 328,361, 403,456, 464,518, 526,581,
    588,640, 647,674, 1008,1026, 1034,1085, 1093,1147, 1154,1209, 1217,1271, 1312,1356,
    1364,1417, 1425,1486, 1493,1550, 1557,1613]);
  row(923, 932, [54,104, 112,167, 175,228, 236,291, 299,354, 362,416, 424,479, 487,542,
    550,605, 613,667, 1013,1049, 1057,1112, 1120,1174, 1183,1237, 1246,1302, 1310,1366,
    1374,1430, 1438,1493, 1501,1555, 1564,1620]);
  for (const [top, bottom] of [[58,377],[509,877]]) row(top, bottom, [10,22, 1653,1663]);

  // Sconces, stair lanterns, table and reading lamps. Radius is in map pixels.
  const lamps = [
    [39,53,99], [623,54,106], [1049,54,106], [1635,53,99],
    [39,374,86], [743,374,88], [933,374,88], [1635,374,86],
    [375,224,99], [1354,163,106], [39,513,102], [380,513,108], [1291,513,108], [1635,513,102],
    [741,593,107], [934,593,107], [604,832,122], [1279,786,99], [774,893,76], [912,893,76],
  ];
  const footprints = [
    [243,273,109], [264,323,65], [503,298,96], [838,304,109], [1206,301,119], [1466,331,135],
    [178,643,133], [121,710,66], [181,885,104], [489,870,116], [1299,888,70], [1538,812,58],
    ...[423,528,632].flatMap(x => [[x,636,51],[x,731,51]]),
    ...[1062,1174,1278].map(x => [x,674,56]),
  ];
  const cover = { clear: 0, cloudy: .48, rain: .65, storm: .88, fog: .57 };
  let canvas, layer, source, key, glass;

  function rect(c, color, alpha, x, y, w, h) {
    c.fillStyle = color;
    c.globalAlpha = alpha;
    c.fillRect(x, y, w, h);
  }

  function pool(c, x, y, w, h, color, alpha) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, color);
    gradient.addColorStop(.43, color + '88');
    gradient.addColorStop(1, color + '00');
    rect(c, gradient, alpha, -1, -1, 2, 2);
    c.restore();
  }

  // Preserve hanging greenery, books and lamps crossing the glass. Sample only on
  // image changes; the same silhouette clips exterior grading and moving weather.
  function glassPath(c) {
    if (typeof Path2D !== 'function' || !c.getImageData) return null;
    const path = new Path2D();
    let pixels;
    try { pixels = c.getImageData(0, 0, W, H).data; }
    catch { return null; } // Cross-origin maps still have rectangular pane clips.
    for (const {x,y,w,h} of windows) {
      for (let j = y; j < y+h; j++) {
        let start = x;
        for (let i = x; i <= x+w; i++) {
          const k = 4 * (j*W+i);
          const r = pixels[k], g = pixels[k+1], b = pixels[k+2];
          if (i < x+w && g > 98 && b > 115 && (g > r+18 || b > r+36)) continue;
          if (i > start) path.rect(start, j, i-start, 1);
          start = i+1;
        }
      }
    }
    return path;
  }

  function clipGlass(c) {
    if (glass) return c.clip(glass);
    c.beginPath();
    for (const p of windows) c.rect(p.x, p.y, p.w, p.h);
    c.clip();
  }

  function outside(c, img, env, clouds) {
    c.save();
    clipGlass(c);
    c.globalAlpha = 1;
    // Restore the map's own sky, treetops and distant scenery before grading.
    for (const {x,y,w,h} of windows) c.drawImage(img, x,y,w,h, x,y,w,h);
    const { darkness: dark, warmth, sky, weather } = env;
    rect(c, `rgb(${sky.join(',')})`, .25 + .28*warmth, 0,0,W,H);
    c.globalCompositeOperation = 'multiply';
    rect(c, '#263571', dark, 0,0,W,H);
    c.globalCompositeOperation = 'source-over';
    rect(c, '#111739', .36*dark, 0,0,W,H);
    for (const y of [16,478]) {
      const horizon = c.createLinearGradient(0,y,0,y+47);
      horizon.addColorStop(0, '#ff907000');
      horizon.addColorStop(1, '#ffad61');
      rect(c, horizon, .66*warmth, 0,y,W,48);
      // Distant rooflines and lit rooms, fixed in world space, not camera space.
      for (let i = 0; i < 77; i++) {
        const x = 23*i + (y%11), roof = y+30 + (i*17+y)%11;
        rect(c, '#384778', .18+.54*dark, x,roof, 16, y+48-roof);
        rect(c, '#384778', .18+.54*dark, x+3,roof-3, 6,3);
        if (dark < .15) continue;
        for (let n = 0; n < 6; n++) {
          if ((i*13+n*7)%5 < 2) rect(c, n%2 ? '#ffd482' : '#a3e6ff', .9*dark,
            x+2+5*(n%3), roof+2+5*Math.floor(n/3), 2,2);
        }
        rect(c, '#fff7cd', .86*dark, x+(i*7)%19, y+2+(i*19)%23, i%4 ? 1 : 2, 1);
      }
    }
    rect(c, weather === 'fog' ? '#d5e2ed' : '#354970', clouds*.74, 0,0,W,H);
    c.restore();
  }

  function interior(c, env, clouds) {
    const { prefs, darkness, warmth, sun, minutes } = env;
    const nightMul = Math.max(.4, Math.min(1.4, Number(prefs.nightIntensity) || 1));
    const darkAmt = Math.min(1, darkness * nightMul);
    const angle = Math.max(-1, Math.min(1, (720-minutes)/360));
    const light = sun*(1-clouds);
    c.save();
    if (prefs.lighting !== false) {
      // Cozy night interior: ~18% brighter with warmer neutral slate (less purple on wood).
      c.globalCompositeOperation = 'multiply';
      rect(c, '#5e6b85', Math.min(.78, .62*darkAmt), 0,0,W,H);
      rect(c, '#98aac2', .44*clouds, 0,0,W,H);
      rect(c, '#ffbb83', .5*warmth, 0,0,W,H);
      c.globalCompositeOperation = 'source-over';
      rect(c, '#151f36', Math.min(.26, .12*darkAmt), 0,0,W,H);
      c.globalCompositeOperation = 'screen';
      const tint = warmth > .4 ? '#ffb457' : '#fff1b0';
      for (const {x,y,w,h} of windows) {
        if (w < 30 || (y !== 16 && y !== 478)) continue;
        const depth = (y === 16 ? 255 : 225) + 75*Math.abs(angle);
        const dx = angle*102, top = y+h;
        const shaft = c.createLinearGradient(0,top,0,top+depth);
        shaft.addColorStop(0, tint+'9a');
        shaft.addColorStop(.69, tint+'63');
        shaft.addColorStop(1, tint+'00');
        c.globalAlpha = .34*light;
        c.fillStyle = shaft;
        c.beginPath();
        c.moveTo(x,top); c.lineTo(x+w,top);
        c.lineTo(x+w+dx,top+depth); c.lineTo(x+dx,top+depth);
        c.fill();
      }
      for (const [x,y] of [[307,102],[835,186],[1320,107],[265,554],[560,554],[1170,554],[1450,554]]) {
        pool(c,x+angle*40,y,275,178,tint,.22*light);
      }
    }
    if (prefs.shadows !== false) {
      c.globalCompositeOperation = 'multiply';
      for (const [x,y,r] of footprints) {
        pool(c,x+angle*light*16,y,r,15+light*12,'#39264c',.22+.19*light);
      }
    }
    if (prefs.lighting !== false && prefs.lampsEnabled !== false && env.lamps > 0) {
      c.globalCompositeOperation = 'screen';
      const power = env.lamps;
      for (const [x,y,r] of lamps) {
        pool(c,x,y+23,r,r*1.05,'#ffbe73',power*.42);
        pool(c,x,y,29,33,'#ffe09e',power*.70);
        pool(c,x,y,12,15,'#fff9e6',power*.90);
      }
      for (const [x,y,r] of [[246,276,184],[842,267,160],[1463,269,168],[165,610,142],[172,650,152],
        [520,643,220],[1184,642,208],[481,850,196],[1097,811,192]]) {
        pool(c,x,y,r,110,'#ffd89c',power*.32);
      }
    }
    c.restore();
  }

  function weatherLayer(c, env, clock, clouds) {
    const { weather, darkness, prefs } = env;
    const storm = weather === 'storm';
    const wet = storm || weather === 'rain';
    const density = prefs.quality === 'low' ? 1 : prefs.quality === 'high' ? 3 : 2;
    c.save();
    clipGlass(c);
    for (const top of [16,478]) {
      for (let i = 0; i < 14; i++) {
        const x = Math.floor((i*137 + clock*(3+i%3)*(storm ? 4 : 1)) % (W+100))-80;
        const y = top+5+(i*17)%22;
        const color = clouds > .4 && weather !== 'fog' ? '#65799c' : '#edfaff';
        const alpha = (.31+.3*clouds)*(1-.55*darkness);
        rect(c,color,alpha,x,y+7,64,5);
        rect(c,color,alpha,x+9,y+3,41,4);
        rect(c,color,alpha,x+18,y,19,3);
        rect(c,color,alpha*.46,x+13,y+12,58,2);
      }
    }
    if (darkness > .45 && prefs.quality !== 'low') {
      // Occasional soft car headlight sweep drifting across the outside night glass.
      const cycle = (clock * 0.085) % 1;
      if (cycle < 0.24) {
        const hx = Math.round((cycle / 0.24) * (W + 140) - 70);
        const alpha = Math.sin((cycle / 0.24) * Math.PI) * 0.22 * darkness;
        rect(c, '#ffe7a8', alpha, hx, 488, 34, 10);
        rect(c, '#fff6dc', alpha * 0.9, hx + 12, 491, 14, 4);
      }
    }
    if (wet) {
      for (const p of windows) {
        const seed = p.x*31+p.y*17;
        const count = Math.ceil(p.w*p.h*density*(storm ? 2 : 1)/1100);
        for (let i = 0; i < count; i++) {
          const n = seed+i*157;
          const dy = (n*13+clock*(storm ? 157 : 91)*(1+n%5*.12)) % p.h;
          const x = p.x+Math.floor((n+p.w-dy*(storm ? .43 : .17))%p.w);
          const y = p.y+Math.floor(dy);
          rect(c,'#d2efff',.62,x,y,1,4);
          rect(c,'#c9eaff',.36,x+1,y-4,1,4);
          if (i%3) continue;
          const bx = p.x+n*7%p.w, by = p.y+Math.floor((n*29+clock*(1+n%4))%p.h);
          rect(c,'#234673',.55,bx,by,3,4);
          rect(c,'#addefc',.81,bx,by,2,3);
          rect(c,'#ffffff',.89,bx,by,1,1);
          rect(c,'#d2f4ff',.36,bx,by-4,1,4);
        }
      }
    }
    c.restore();
  }

  function draw(ctx, mapImg, map, env, clock = 0) {
    if (!mapImg) return mapImg;
    const width = map?.pixelW || W, height = map?.pixelH || H;
    const base = () => {
      ctx.drawImage(mapImg,0,0,width,height);
      return mapImg;
    };
    if (!env?.prefs || width !== W || height !== H ||
        (mapImg.naturalWidth && (mapImg.naturalWidth !== W || mapImg.naturalHeight !== H))) return base();
    const { prefs, weather, motion } = env;
    if (prefs.lighting === false && prefs.windows === false && prefs.shadows === false) return base();
    if (!layer) {
      if (typeof document === 'undefined' || !document.createElement) return base();
      canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      layer = canvas.getContext?.('2d');
      if (!layer?.createRadialGradient || !layer.createLinearGradient) {
        layer = null;
        return base();
      }
      layer.imageSmoothingEnabled = false;
    }
    const clouds = cover[weather] || 0;
    const moving = motion && prefs.animation !== false;
    // Quantize continuous interpolation; camera, avatar and weather clocks never
    // cause a full-map repaint. Frozen weather is baked once for reduced motion.
    const next = [env.phase, Math.floor(env.minutes/5), weather, prefs.windows, prefs.lighting,
      prefs.lampsEnabled, Math.round((prefs.nightIntensity || 1)*20),
      prefs.shadows, moving, prefs.quality, ...[env.sun,env.darkness,env.lamps,env.warmth].map(v => Math.round(v*64)),
      ...env.sky.map(Math.round)].join('|');
    if (mapImg !== source || key !== next) {
      layer.drawImage(mapImg,0,0,W,H);
      if (mapImg !== source) glass = glassPath(layer);
      interior(layer, env, clouds);
      if (prefs.windows !== false) {
        outside(layer, mapImg, env, clouds);
        if (!moving) weatherLayer(layer, env, 0, clouds);
      }
      source = mapImg;
      key = next;
    }
    ctx.drawImage(canvas,0,0,W,H);
    if (prefs.windows !== false && moving) weatherLayer(ctx, env, clock, clouds);
    return canvas;
  }

  return { draw, windows };
})();
