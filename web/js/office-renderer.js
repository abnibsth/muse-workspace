// --- Virtual AI Office: Widescreen Landscape Map, Depth-Sorted Chair & Railing Occlusion & V4 Renderer ---

const OfficeRenderer = (() => {
  const MIN_ZOOM = 0.35;
  const MAX_ZOOM = 2.6;

  function smoothstep(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  function drawDims(multiplier) {
    const { frameWidth, frameHeight } = OfficeSprites.getFrameSpec();
    const scale = (OfficeSprites.DISPLAY_SCALE || 0.36) * multiplier;
    return {
      scale,
      drawW: Math.round(frameWidth * scale),
      drawH: Math.round(frameHeight * scale),
    };
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d', { alpha: true });
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const camera = {
      x: 0,
      y: 0,
      zoom: 0.85,
      targetX: null,
      targetY: null,
      targetZoom: null,
      initialized: false,
      fitZoom: 0.85,
    };

    let clock = 0;
    let characterScale = 1;
    let followId = null;
    let focusId = null;
    let nameHits = [];
    let approvalHits = []; // [{ ch, x0, y0, w, h, cx, cy }]

    function isDark() {
      const theme = document.documentElement.style.colorScheme || 'light dark';
      if (theme === 'dark') return true;
      if (theme === 'light') return false;
      return matchMedia('(prefers-color-scheme: dark)').matches;
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.round(rect.width * dpr);
      const nextH = Math.round(rect.height * dpr);
      width = rect.width;
      height = rect.height;
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      return true;
    }

    function clampCamera(map) {
      if (!map || !width || !height) return;
      const worldW = map.pixelW * camera.zoom;
      const worldH = map.pixelH * camera.zoom;
      const marginL = 56;
      const marginR = width > 620 ? 360 : 56;
      const marginY = 56;
      if (worldW <= width) {
        camera.x = (width - worldW) / 2;
      } else {
        camera.x = Math.min(marginL, Math.max(width - worldW - marginR, camera.x));
      }
      if (worldH <= height) {
        camera.y = (height - worldH) / 2;
      } else {
        camera.y = Math.min(marginY, Math.max(height - worldH - marginY, camera.y));
      }
    }

    function fitCamera(map, instant = true) {
      if (!map || !width || !height) return;
      const padX = Math.min(12, width * 0.01);
      const padY = Math.min(12, height * 0.015);
      const fitZ = Math.min((width - padX * 2) / map.pixelW, (height - padY * 2) / map.pixelH);
      const zoom = Math.max(MIN_ZOOM, Math.min(1.6, Math.round(fitZ * 1000) / 1000));
      camera.fitZoom = zoom;
      const tx = (width - map.pixelW * zoom) / 2;
      const ty = (height - map.pixelH * zoom) / 2;
      if (instant || !camera.initialized) {
        camera.zoom = zoom;
        camera.x = tx;
        camera.y = ty;
        camera.targetX = camera.targetY = camera.targetZoom = null;
        camera.initialized = true;
      } else {
        camera.targetZoom = zoom;
        camera.targetX = tx;
        camera.targetY = ty;
      }
    }

    function setZoom(nextZoom, map, anchorX = width / 2, anchorY = height / 2) {
      const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoom));
      const wx = (anchorX - camera.x) / camera.zoom;
      const wy = (anchorY - camera.y) / camera.zoom;
      camera.zoom = clamped;
      camera.x = anchorX - wx * camera.zoom;
      camera.y = anchorY - wy * camera.zoom;
      camera.targetX = camera.targetY = camera.targetZoom = null;
      clampCamera(map);
    }

    function panBy(dx, dy, map) {
      camera.x += dx;
      camera.y += dy;
      camera.targetX = camera.targetY = camera.targetZoom = null;
      clampCamera(map);
    }

    function characterLayout(ch, map, pose) {
      const cell = map?.cell || OfficeMap.CELL;
      const { scale, drawW, drawH } = drawDims(characterScale);
      const [, originY] = OfficeSprites.getOrigin();
      const x = typeof ch.navX === 'number' && !pose.seated ? ch.navX : (typeof ch.wx === 'number' ? ch.wx : (ch.tx + 0.5) * cell);
      const floorY = typeof ch.navY === 'number' && !pose.seated ? ch.navY : (typeof ch.wy === 'number' ? ch.wy : (ch.ty + 0.72) * cell);
      const drawTopY = floorY - drawH * originY;
      const sit = pose.sitProgress || 0;
      const deskFallback = map?.desks?.[ch.deskIndex] ? {
        id: `desk_${ch.deskIndex}`,
        approachY: typeof map.desks[ch.deskIndex].approachWorldY === 'number'
          ? map.desks[ch.deskIndex].approachWorldY
          : (map.desks[ch.deskIndex].approachY + 0.72) * cell,
        chairFloor: map.desks[ch.deskIndex].chairFloor,
        backX: map.desks[ch.deskIndex].backX,
        backY: map.desks[ch.deskIndex].backY,
        backW: map.desks[ch.deskIndex].backW,
        backH: map.desks[ch.deskIndex].backH,
        chairForeground: true,
        clipSeated: true,
      } : null;
      const seat = sit > 0 ? (ch.seatTarget || deskFallback) : null;

      if (!seat) {
        const labelTopY = drawTopY + 8 * scale;
        return {
          x,
          floorY,
          hipY: floorY - 30 * scale,
          drawTopY,
          labelTopY,
          bottomY: floorY,
          sortY: floorY,
          clipBottomY: null,
          chairAlpha: 0,
          shadowAlpha: 1,
          isCushionShadow: false,
          seat: null,
          drawW,
          drawH,
          scale,
        };
      }

      const e = smoothstep(sit);
      // Kursi furniture V7 (bean bag TV, sofa, armchair, kursi rotan, bar stool):
      // Pakai titik panggul (hipAnchor) tepat di atas bantalan; frame 0 sit dimulai di (entryX, entryY - 30*scale)
      // agar kaki cocok 1:1 dengan langkah akhir V4 tanpa lonjakan vertikal.
      if (seat.kind === 'activity' && Number.isFinite(seat.hipX) && Number.isFinite(seat.hipY) && !seat.clipSeated) {
        const standingExit = ch.animState === OfficeCharacters.STATES?.STANDING_UP;
        const entryX = standingExit ? (seat.exitX ?? seat.approachX) : seat.approachX;
        const entryY = standingExit ? (seat.exitY ?? seat.approachY) : seat.approachY;
        const startHipY = entryY - 30 * scale;
        const hipX = entryX + (seat.hipX - entryX) * e;
        const hipY = startHipY + (seat.hipY - startHipY) * e;
        // Gunakan offset panggul terukur per avatar untuk V6 (jangan pakai jangkar kaki [48,138] sebagai panggul!).
        const hipOffsetPx = pose?.isV6 && typeof OfficeSeating !== 'undefined' && typeof OfficeSeating.getV6HipOffset === 'function'
          ? OfficeSeating.getV6HipOffset(ch.spriteId, ch.v6Clip)
          : 108;
        const v7TopY = hipY - hipOffsetPx * scale;
        const cushionShadowY = hipY + 15 * (1 - e) + 2;
        const chairSort = seat.chairForeground && seat.backW ? (seat.hipY + 18) : (seat.chairFloor || (seat.hipY + 18));
        const sortY = entryY + (chairSort - entryY) * e;
        const fgAlpha = seat.chairForeground && seat.backW ? Math.min(1, e * 1.4) : 0;
        return {
          x: hipX,
          floorY: cushionShadowY,
          hipY,
          drawTopY: v7TopY,
          labelTopY: v7TopY + 10 * scale,
          bottomY: hipY + 24 * scale,
          sortY,
          clipBottomY: null,
          chairAlpha: fgAlpha,
          shadowAlpha: 1,
          isCushionShadow: true,
          seat,
          drawW,
          drawH,
          scale,
        };
      }

      const approachFloorY = seat.approachY;
      // Tetap berada di balik sandaran kursi selama duduk maupun transisi masuk/keluar kursi (e > 0.25).
      const sortY = seat.chairForeground
        ? (e > 0.25
          ? seat.chairFloor - 2
          : approachFloorY + (seat.chairFloor - 2 - approachFloorY) * (e / 0.25))
        : approachFloorY + (seat.chairFloor - approachFloorY) * e;
      // Frame duduk V4 (14/15) memiliki kepala ~20 px lebih rendah di dalam sel 96x144 -> kalibrasi posisi label & hitbox.
      const headOffsetInCell = 8 + 20 * e;
      const labelTopY = drawTopY + headOffsetInCell * scale;

      let clipBottomY = null;
      if (seat.clipSeated && seat.backY !== null && seat.backH !== null && e > 0.25) {
        const clipT = Math.min(1, (e - 0.25) / 0.55);
        const startClip = approachFloorY + 6;
        const endClip = seat.backY + seat.backH - 2;
        clipBottomY = startClip + (endClip - startClip) * clipT;
      }

      const chairAlpha = (seat.chairForeground && pose.chairForeground && seat.backX !== null)
        ? Math.min(1, Math.max(0, (e - 0.2) / 0.3))
        : 0;
      return {
        x,
        floorY,
        hipY: floorY - 30 * scale,
        drawTopY,
        labelTopY,
        bottomY: Math.max(floorY, seat.chairFloor),
        sortY,
        clipBottomY,
        chairAlpha,
        shadowAlpha: 1 - e,
        isCushionShadow: false,
        seat,
        drawW,
        drawH,
        scale,
      };
    }

    /**
     * Fokus halus pada karakter.
     * - zoomIn = false (klik biasa): tidak melompatkan kamera bila karakter sudah terlihat jelas;
     *   hanya menggeser halus bila tertutup panel detail kanan atau di luar layar.
     * - zoomIn = true (tombol Fokus eksplisit): zoom halus & pusatkan karakter di sisi kiri panel.
     */
    function focusCharacter(ch, map, instant = false, zoomIn = false) {
      if (!ch || !map || !width || !height) return;
      const layout = characterLayout(ch, map, OfficeSprites.evaluateAnimation(ch, 0, false));
      const wx = layout.x;
      const wy = (layout.labelTopY + layout.bottomY) / 2;
      const panelReserve = width > 860 ? 348 : 0;

      if (!zoomIn) {
        const cur = worldToScreen(wx, wy);
        const safeRight = width - panelReserve - 28;
        const safeLeft = 36;
        const safeTop = 76;
        const safeBottom = height - 68;
        if (cur.x >= safeLeft && cur.x <= safeRight && cur.y >= safeTop && cur.y <= safeBottom) {
          return;
        }
        const availW = Math.max(120, width - panelReserve);
        const tx = availW / 2 - wx * camera.zoom;
        const ty = height / 2 - wy * camera.zoom;
        if (instant) {
          camera.x = tx;
          camera.y = ty;
          clampCamera(map);
        } else {
          camera.targetZoom = null;
          camera.targetX = tx;
          camera.targetY = ty;
        }
        return;
      }

      const targetZ = Math.max(camera.zoom, Math.min(1.45, camera.fitZoom * 1.38));
      const availW = Math.max(160, width - panelReserve);
      const tx = availW / 2 - wx * targetZ;
      const ty = height / 2 - wy * targetZ;
      if (instant) {
        camera.zoom = targetZ;
        camera.x = tx;
        camera.y = ty;
        clampCamera(map);
      } else {
        camera.targetZoom = targetZ;
        camera.targetX = tx;
        camera.targetY = ty;
      }
    }

    // Resolve ids against live world positions, including stair traversal and floor changes.
    function follow(id) {
      followId = id ?? null;
      focusId = followId;
      camera.targetX = camera.targetY = camera.targetZoom = null;
    }

    function focus(id) {
      follow(null);
      focusId = id;
    }

    function trackCharacter(placements, selectedId) {
      const id = focusId ?? followId;
      if (id == null) return;
      const target = placements.find(p => p.ch.id === id);
      if (!target) {
        follow(null);
        return;
      }
      // Zoom on acquisition only; retain the user's wheel zoom during tracking.
      if (focusId != null) {
        camera.targetZoom = Math.max(camera.zoom, Math.min(1.6, Math.max(1, camera.fitZoom * 1.65)));
        focusId = null;
      }
      const zoom = camera.targetZoom ?? camera.zoom;
      const reserve = width > 860 && selectedId != null ? 348 : 0;
      camera.targetX = (width - reserve) / 2 - target.x * zoom;
      camera.targetY = height / 2 - (target.labelTopY + target.bottomY) / 2 * zoom;
    }

    function screenToWorld(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        sx,
        sy,
        wx: (sx - camera.x) / camera.zoom,
        wy: (sy - camera.y) / camera.zoom,
      };
    }

    function worldToScreen(wx, wy) {
      return {
        x: camera.x + wx * camera.zoom,
        y: camera.y + wy * camera.zoom,
      };
    }

    function hitTestApproval(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      for (let i = approvalHits.length - 1; i >= 0; i--) {
        const b = approvalHits[i];
        if (sx >= b.x0 - 4 && sx <= b.x0 + b.w + 4 && sy >= b.y0 - 4 && sy <= b.y0 + b.h + 4) {
          return b.ch;
        }
      }
      return null;
    }

    function getApprovalAnchor(accountId) {
      const hit = approvalHits.find((b) => b.ch.id === accountId);
      if (hit) return { x: hit.cx, y: hit.y0, bottomY: hit.y0 + hit.h };
      return null;
    }

    function hitTest(clientX, clientY, characters, map) {
      const { wx, wy, sx, sy } = screenToWorld(clientX, clientY);
      for (const hit of nameHits) {
        if (sx >= hit.left && sx <= hit.right && sy >= hit.top && sy <= hit.bottom) {
          const ch = characters.find(c => c.id === hit.id);
          if (ch) return ch;
        }
      }
      const items = characters.map((ch) => {
        const pose = OfficeSprites.evaluateAnimation(ch, 0, false);
        return { ch, ...characterLayout(ch, map, pose) };
      });
      items.reverse().sort((a, b) => b.sortY - a.sortY);
      for (const item of items) {
        const halfWidth = Math.max(11 / camera.zoom, item.drawW * 0.48);
        if (
          Math.abs(wx - item.x) <= halfWidth &&
          wy >= item.labelTopY - 4 / camera.zoom &&
          wy <= item.bottomY + 5 / camera.zoom
        ) {
          return item.ch;
        }
      }
      return null;
    }

    function stepCamera(dt, map, motionEnabled) {
      if (camera.targetX === null) return;
      if (!motionEnabled) {
        camera.zoom = camera.targetZoom ?? camera.zoom;
        camera.x = camera.targetX;
        camera.y = camera.targetY;
        camera.targetX = camera.targetY = camera.targetZoom = null;
        clampCamera(map);
        return;
      }
      const k = 1 - Math.exp(-8 * Math.max(0, dt));
      if (camera.targetZoom !== null) {
        camera.zoom += (camera.targetZoom - camera.zoom) * k;
      }
      camera.x += (camera.targetX - camera.x) * k;
      camera.y += (camera.targetY - camera.y) * k;
      clampCamera(map);
      if (
        Math.abs(camera.x - camera.targetX) < 0.8 &&
        Math.abs(camera.y - camera.targetY) < 0.8 &&
        (camera.targetZoom === null || Math.abs(camera.zoom - camera.targetZoom) < 0.005)
      ) {
        camera.targetX = camera.targetY = camera.targetZoom = null;
      }
    }

    function roundRect(c, x, y, w, h, r) {
      const rr = Math.min(r, w / 2, h / 2);
      c.beginPath();
      c.moveTo(x + rr, y);
      c.arcTo(x + w, y, x + w, y + h, rr);
      c.arcTo(x + w, y + h, x, y + h, rr);
      c.arcTo(x, y + h, x, y, rr);
      c.arcTo(x, y, x + w, y, rr);
      c.closePath();
    }

    function drawChairForeground(mapImg, desk, alpha) {
      if (!mapImg || !desk || alpha <= 0) return;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = alpha;
      roundRect(ctx, desk.backX, desk.backY, desk.backW, desk.backH, 6);
      ctx.clip();
      ctx.drawImage(
        mapImg,
        desk.backX,
        desk.backY,
        desk.backW,
        desk.backH,
        desk.backX,
        desk.backY,
        desk.backW,
        desk.backH,
      );
      ctx.restore();
    }

    function drawMapRegionForeground(mapImg, region) {
      if (!mapImg || !region) return;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (region.radius > 0) {
        roundRect(ctx, region.x, region.y, region.w, region.h, region.radius);
        ctx.clip();
      }
      ctx.drawImage(
        mapImg,
        region.x,
        region.y,
        region.w,
        region.h,
        region.x,
        region.y,
        region.w,
        region.h,
      );
      ctx.restore();
    }

    function drawFloorLabels(map) {
      if (!map?.floors || map.floors.length < 2) return;
      // Label lantai kecil di bilah bingkai luar & balok pemisah lantai, tidak menutupi interior.
      const badges = map.floors.map((f) => ({
        text: f.name,
        wx: typeof f.labelX === 'number' ? f.labelX : 48,
        wy: typeof f.labelY === 'number' ? f.labelY : (f.id === 'floor-2' ? 16 : 482),
      }));
      ctx.save();
      ctx.font = '700 10.5px system-ui, "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const b of badges) {
        const pos = worldToScreen(b.wx, b.wy);
        if (pos.x < -90 || pos.x > width + 90 || pos.y < -30 || pos.y > height + 30) continue;
        const w = ctx.measureText(b.text).width + 16;
        const h = 19;
        const x0 = Math.round(pos.x);
        const y0 = Math.round(pos.y - h / 2);
        ctx.fillStyle = 'rgba(10, 10, 10, 0.86)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 1;
        roundRect(ctx, x0, y0, w, h, 7);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f5f5f5';
        ctx.fillText(b.text, x0 + 8, y0 + h / 2 + 0.5);
      }
      ctx.restore();
    }

    function render(map, characters, opts) {
      if (!width || !height) {
        if (!resize()) return;
      }
      if (!camera.initialized) fitCamera(map, true);

      let {
        dt = 0.016,
        motionEnabled = true,
        selectedId = null,
        hoveredId = null,
        hoveredApprovalId = null,
        activeApprovalId = null,
        unreadMap = {},
      } = opts;
      const env = typeof OfficeEnvironment !== 'undefined' ? OfficeEnvironment.frame(motionEnabled) : null;
      motionEnabled = env?.motion ?? motionEnabled;
      characterScale = env?.prefs?.scale ?? 1;
      if (motionEnabled) clock += Math.min(0.1, Math.max(0, dt));
      const placements = characters.map((ch) => {
        const pose = OfficeSprites.evaluateAnimation(ch, clock, motionEnabled);
        return { ch, pose, ...characterLayout(ch, map, pose) };
      });

      trackCharacter(placements, selectedId);
      nameHits = [];
      stepCamera(dt, map, motionEnabled);
      approvalHits = [];

      const dark = isDark();
      const mapImg = OfficeSprites.getMapImage();
      const activeDesks = OfficeCharacters.activeDeskSet();
      const [originX] = OfficeSprites.getOrigin();

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.clearRect(0, 0, width, height);

      // Transformasi kamera untuk peta & karakter pixel art
      ctx.save();
      ctx.translate(Math.round(camera.x), Math.round(camera.y));
      ctx.scale(camera.zoom, camera.zoom);
      ctx.imageSmoothingEnabled = false;

      // Sample the same lit surface for the floor and all foreground cutouts.
      let litMap = mapImg;
      if (mapImg && env && typeof OfficeLighting !== 'undefined') {
        litMap = OfficeLighting.draw(ctx, mapImg, map, env, clock) || mapImg;
      } else if (mapImg) {
        ctx.drawImage(mapImg, 0, 0, map.pixelW, map.pixelH);
      } else {
        ctx.fillStyle = dark ? '#0a0a0a' : '#e9dfd1';
        ctx.fillRect(0, 0, map.pixelW, map.pixelH);
      }
      if (mapImg && env && typeof OfficeFurniture !== 'undefined') {
        OfficeFurniture.draw(ctx, map, characters, activeDesks, env, clock, mapImg);
      }
      // Bayangan lantai & rel pintu geser Office V8.1 di atas lantai, di bawah seluruh karakter
      if (typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.()) {
        OfficeGlass.paintAllShadows(ctx);
      }

      // 3. Depth sorting gabungan: karakter V4, sandaran kursi, dan pagar tangga/balkon
      const drawList = [];
      const chairLayers = new Map();
      let needStairRails = false;
      let needBalconyRails = false;
      const stairBounds = map?.stairs;
      const stairMinX = (stairBounds?.innerMinX ?? 758) - 36;
      const stairMaxX = (stairBounds?.innerMaxX ?? 914) + 36;
      const stairTopY = (stairBounds?.upperLanding?.y ?? 420) - 24;
      const stairBotY = (stairBounds?.lowerLanding?.y ?? 706) + 10;
      const balconyCheckY = (stairBounds?.upperLanding?.y ?? 420) - 65;

      for (const p of placements) {
        drawList.push({ kind: 'char', sortY: p.sortY, order: 0, item: p });
        if (p.ch.onStairs || (p.floorY >= stairTopY && p.floorY <= stairBotY && p.x >= stairMinX && p.x <= stairMaxX)) {
          needStairRails = true;
        }
        if (p.ch.floorId === 'floor-2' && p.floorY >= balconyCheckY) {
          needBalconyRails = true;
        }
        if (p.seat && p.chairAlpha > 0 && !p.pose?.isV6) {
          const prev = chairLayers.get(p.seat.id);
          if (!prev || p.chairAlpha > prev.alpha) {
            chairLayers.set(p.seat.id, {
              kind: 'chair_fg',
              sortY: p.seat.chairFloor,
              order: 1,
              desk: p.seat,
              alpha: p.chairAlpha,
            });
          }
        }
      }
      const petEnt = typeof OfficePet !== 'undefined' ? OfficePet.getEntity?.() : null;
      if (petEnt) {
        drawList.push({ kind: 'pet', sortY: petEnt.wy, order: 0, item: petEnt });
        if (petEnt.onStairs || (petEnt.wy >= stairTopY && petEnt.wy <= stairBotY && petEnt.wx >= stairMinX && petEnt.wx <= stairMaxX)) {
          needStairRails = true;
        }
        if (petEnt.floorId === 'floor-2' && petEnt.wy >= balconyCheckY) {
          needBalconyRails = true;
        }
      }
      for (const layer of chairLayers.values()) {
        drawList.push(layer);
      }
      if (map?.stairs?.foregroundLayers) {
        for (const fg of map.stairs.foregroundLayers) {
          const isBalcony = fg.id.startsWith('balcony_');
          if ((isBalcony && needBalconyRails) || (!isBalcony && needStairRails)) {
            drawList.push({ kind: 'region_fg', sortY: fg.sortY, order: 2, region: fg });
          }
        }
      }
      // Lapisan kaca V8.1 per ruangan: north sebelum penghuni di dalam, south setelah penghuni di dalam (depth sorting nyata)
      if (typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.()) {
        for (const room of OfficeGlass.rooms()) {
          drawList.push({ kind: 'glass_layer', sortY: room.y, order: 0.5, room, layer: 'north' });
          drawList.push({ kind: 'glass_layer', sortY: room.y + room.h, order: 1.5, room, layer: 'south' });
        }
      }
      drawList.sort((a, b) => (a.sortY - b.sortY) || (a.order - b.order));

      for (const entry of drawList) {
        if (entry.kind === 'glass_layer') {
          OfficeGlass.paintRoomLayer(ctx, entry.room, entry.layer, env);
          continue;
        }
        if (entry.kind === 'pet') {
          OfficePet.draw(ctx, env);
          continue;
        }
        if (entry.kind === 'chair_fg') {
          drawChairForeground(litMap, entry.desk, entry.alpha);
          continue;
        }
        if (entry.kind === 'region_fg') {
          drawMapRegionForeground(litMap, entry.region);
          continue;
        }

        const { ch, pose: anim, x: cx, floorY: footY, drawTopY, bottomY, clipBottomY, shadowAlpha, drawW, drawH } = entry.item;
        const isSelected = ch.id === selectedId;
        const isHovered = ch.id === hoveredId;

        // Cincin seleksi / hover di lantai (monokrom tajam di dark mode)
        if (isSelected || isHovered) {
          ctx.save();
          ctx.strokeStyle = isSelected
            ? (dark ? '#f5f5f5' : '#222321')
            : (dark ? 'rgba(245, 245, 245, 0.55)' : 'rgba(38, 39, 37, 0.55)');
          ctx.lineWidth = (isSelected ? 2.2 : 1.5) / Math.max(0.55, camera.zoom);
          ctx.fillStyle = isSelected
            ? (dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.22)')
            : (dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.12)');
          ctx.beginPath();
          ctx.ellipse(cx, bottomY + 1.5, 16 * characterScale, 6 * characterScale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Bayangan kontak halus di bawah sepatu atau di atas bantalan kursi (matching player.js)
        if (env?.prefs?.shadows !== false && shadowAlpha > 0.02) {
          ctx.save();
          const isCushion = Boolean(entry.item.isCushionShadow);
          const baseShadow = ch.status === 'offline' ? 0.18 : (isCushion ? 0.28 : 0.26);
          ctx.fillStyle = isCushion
            ? `rgba(31, 15, 46, ${(baseShadow * shadowAlpha).toFixed(3)})`
            : `rgba(28, 32, 46, ${(baseShadow * shadowAlpha).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(cx, footY + (isCushion ? 0 : 1), (isCushion ? 12.5 : 11) * characterScale, (isCushion ? 3.8 : 3.6) * characterScale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Validasi akhir tahap renderer sebelum menggambar frame duduk ke canvas:
        // dilarang keras menggambar pose duduk di luar hipAnchor atau tanpa kursi/klaim sah.
        let finalAnim = anim;
        let finalCx = cx;
        let finalFootY = footY;
        let finalDrawTopY = drawTopY;
        const seatedDrawAttempt = Boolean(
          finalAnim.seated
          || (finalAnim.isV7 && typeof OfficeSeating !== 'undefined' && OfficeSeating.isSeatedClip(finalAnim.v7Clip, 'v7'))
          || (finalAnim.isV6 && typeof OfficeSeating !== 'undefined' && OfficeSeating.isSeatedClip(ch.v6Clip, 'v6'))
          || (!finalAnim.isV7 && !finalAnim.isV6 && typeof OfficeSeating !== 'undefined' && OfficeSeating.isSeatedClip(finalAnim.clipName, 'v4')),
        );
        if (seatedDrawAttempt && ch.seatTarget?.kind !== 'desk' && typeof OfficeSeating !== 'undefined' && OfficeSeating.getManager?.()) {
          const checkAnchorY = finalAnim.isHipAnchored ? (entry.item.hipY ?? finalFootY) : (entry.item.hipY ?? finalFootY);
          const checkEngine = finalAnim.isV7 ? 'v7' : finalAnim.isV6 ? 'v6' : 'v4';
          const checkClip = finalAnim.isV7 ? finalAnim.v7Clip : finalAnim.isV6 ? ch.v6Clip : finalAnim.clipName;
          const v = OfficeSeating.validateSeatedRender(ch, {
            renderX: finalCx,
            renderY: checkAnchorY,
            engine: checkEngine,
            clipName: checkClip,
          });
          if (!v.ok) {
            const safeX = Number.isFinite(ch.navX) ? ch.navX : finalCx;
            const safeY = Number.isFinite(ch.navY) ? ch.navY : finalFootY;
            const spec = OfficeSprites.getFrameSpec();
            const safeDir = ch.dir || 'down';
            const idleClip = OfficeSprites.getAnimations(ch.spriteId)?.[`idle_${safeDir}`] || { frames: [1], flipX: false };
            const f0 = idleClip.frames[0];
            finalCx = safeX;
            finalFootY = safeY;
            finalDrawTopY = safeY - drawH * OfficeSprites.getOrigin()[1];
            finalAnim = {
              image: OfficeSprites.getSpritesheetImage(ch.spriteId),
              sx: (f0 % spec.columns) * spec.frameWidth,
              sy: Math.floor(f0 / spec.columns) * spec.frameHeight,
              sw: spec.frameWidth,
              sh: spec.frameHeight,
              flipX: Boolean(idleClip.flipX),
              clipName: `idle_${safeDir}`,
              seated: false,
              isV7: false,
              isV6: false,
              assetVersion: 'V4',
            };
          }
        }

        // Gambar frame V7 via OfficeV7.draw, atau V4/V6 tajam (nearest-neighbor, tanpa bounce/rotasi/stretch)
        const spriteImg = finalAnim.image || OfficeSprites.getSpritesheetImage(ch.spriteId);
        if (finalAnim.isV7 && finalAnim.v7Pages && typeof OfficeV7 !== 'undefined' && typeof OfficeSprites.getV7Manifest === 'function') {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          const baseAlpha = ch.status === 'offline' ? 0.62 : 1;
          ctx.globalAlpha = baseAlpha * (ch.spawnAlpha ?? 1);
          if (env?.darkness > 0 && env.prefs?.lighting !== false && 'filter' in ctx) {
            ctx.filter = 'brightness(' + (1 - 0.11 * env.darkness) + ') saturate(' + (1 - 0.08 * env.darkness) + ')';
          }
          const anchorY = finalAnim.isHipAnchored ? (entry.item.hipY ?? finalFootY) : finalFootY;
          const drawScale = finalAnim.v7Scale
            ? finalAnim.v7Scale * (characterScale / 1.3)
            : (entry.item.scale || drawDims(characterScale).scale);
          OfficeV7.draw(
            ctx,
            OfficeSprites.getV7Manifest(),
            finalAnim.v7Pages,
            finalAnim.v7Clip,
            finalAnim.v7ElapsedMs,
            Math.round(finalCx),
            Math.round(anchorY),
            drawScale,
            Boolean(finalAnim.flipX),
          );
          ctx.restore();
        } else if (spriteImg) {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          const baseAlpha = ch.status === 'offline' ? 0.62 : 1;
          ctx.globalAlpha = baseAlpha * (ch.spawnAlpha ?? 1);
          // Tint only the sprite; leave transparent margins and the underlying map intact.
          if (env?.darkness > 0 && env.prefs?.lighting !== false && 'filter' in ctx) {
            ctx.filter = 'brightness(' + (1 - 0.11 * env.darkness) + ') saturate(' + (1 - 0.08 * env.darkness) + ')';
          }

          if (clipBottomY !== null && !finalAnim.isV6 && !finalAnim.isV7 && finalAnim.seated) {
            ctx.beginPath();
            ctx.rect(
              Math.round(finalCx - drawW),
              Math.round(finalDrawTopY - 8),
              drawW * 2,
              Math.max(0, Math.round(clipBottomY - (finalDrawTopY - 8))),
            );
            ctx.clip();
          }

          ctx.translate(Math.round(finalCx), Math.round(finalDrawTopY));
          if (finalAnim.flipX) ctx.scale(-1, 1);
          const dx = Math.round(-drawW * originX);
          ctx.drawImage(
            spriteImg,
            finalAnim.sx,
            finalAnim.sy,
            finalAnim.sw,
            finalAnim.sh,
            dx,
            0,
            drawW,
            drawH,
          );
          ctx.restore();
        }

        // Partikel non-sprite (sparkle keberhasilan / zZz istirahat)
        for (const p of ch.particles || []) {
          const a = Math.max(0, Math.min(1, p.life / p.maxLife));
          ctx.save();
          ctx.globalAlpha = a;
          if (p.kind === 'sparkle') {
            ctx.fillStyle = p.color;
            ctx.fillRect(Math.round(cx + p.x), Math.round(footY + p.y * characterScale), p.size, p.size);
          } else if (p.kind === 'zzz') {
            ctx.fillStyle = '#36475d';
            ctx.font = 'bold 14px monospace';
            ctx.fillText(p.text, Math.round(cx + p.x), Math.round(footY + p.y * characterScale));
          }
          ctx.restore();
        }
      }

      if (opts.debugSeating && map) {
        drawDebugSeating(ctx, map, opts.debugSelectedId || null);
        if (typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.()) {
          OfficeGlass.drawDebug(ctx, map, characters, petEnt);
        }
      }

      ctx.restore(); // keluar dari world transform

      // Overlay diagnostik agen (screen-space, tajam pada semua zoom) ketika debugSeating aktif.
      if (opts.debugSeating && map) {
        drawDebugAgentOverlay(ctx, placements, selectedId, map);
      }

      // 4. Screen-space crisp floor labels, name tags & status indicators (selalu tajam pada zoom berapa pun)
      ctx.imageSmoothingEnabled = true;
      drawFloorLabels(map);

      // Proyeksikan zona layar TV & arcade ke ruang layar agar label nama tidak menutupinya.
      const noLabelScreenBoxes = (typeof OfficeRecreation !== 'undefined' ? OfficeRecreation.noLabelRects : []).map((r) => {
        const tl = worldToScreen(r.x, r.y);
        const br = worldToScreen(r.x + r.w, r.y + r.h);
        return { id: r.id, left: tl.x, top: tl.y, right: br.x, bottom: br.y, cx: (tl.x + br.x) / 2 };
      });

      // Reserve screen space for high-priority labels first; never suppress approvals.
      const priority = ({ ch }) => ch.status === 'approval' ? 6 : ch.id === selectedId ? 5
        : ch.id === hoveredId ? 4 : ch.id === followId ? 3 : unreadMap[ch.id]?.count ? 2
        : ch.status === 'working' ? 1 : 0;
      const occupied = [];
      const sortedLabels = [...placements].sort((a, b) => priority(b) - priority(a) || b.sortY - a.sortY);
      for (const { ch, x, labelTopY } of sortedLabels) {
        const pos = worldToScreen(x, labelTopY);
        if (pos.x < -120 || pos.x > width + 120 || pos.y < -70 || pos.y > height + 60) continue;

        const isSelected = ch.id === selectedId;
        const unread = unreadMap[ch.id]?.count || 0;
        const dotColor = ch.status === 'working' ? '#60a5fa'
          : ch.status === 'approval' ? '#f59e0b'
          : ch.status === 'completed' ? '#34d399'
          : ch.status === 'offline' ? '#71717a'
          : '#34d399';

        const alias = ch.alias || String(ch.id);
        const nameText = alias.length > 18 ? alias.slice(0, 17) + '…' : alias;
        ctx.font = '620 11.5px "Inter", system-ui, "Segoe UI", sans-serif';
        const textW = ctx.measureText(nameText).width;
        const badgeW = unread > 0 ? 18 : 0;
        const pillW = Math.max(52, textW + 24 + badgeW);
        const pillH = 22;
        const showName = env?.prefs?.names !== false && (!opts.zenMode || isSelected || ch.status === 'approval');
        const approval = ch.status === 'approval';
        const working = ch.status === 'working' && ch.animState === OfficeCharacters.STATES?.WORKING;
        const showStatus = showName && (working || ch.status === 'completed');
        if (!showName && !approval && !isSelected) continue;
        let px0 = Math.round(Math.max(3, Math.min(width - pillW - 3, pos.x - pillW / 2)));
        let py0 = Math.round(pos.y - (showName ? pillH + 5 : 0));
        // Jika label nama menutupi layar TV atau arcade, geser rapi ke samping!
        if (showName && noLabelScreenBoxes.length) {
          for (const scr of noLabelScreenBoxes) {
            if (px0 < scr.right + 4 && px0 + pillW > scr.left - 4 && py0 < scr.bottom + 4 && py0 + pillH > scr.top - 4) {
              const shiftLeft = pos.x <= scr.cx;
              const sideX = shiftLeft ? (scr.left - pillW - 8) : (scr.right + 8);
              px0 = Math.round(Math.max(3, Math.min(width - pillW - 3, sideX)));
              py0 = Math.round(Math.max(3, Math.min(height - pillH - 3, pos.y + 4)));
              break;
            }
          }
        }
        const extra = approval ? 31 : showStatus ? 27 : 0;
        const half = Math.max(pillW / 2, approval ? 70 : showStatus ? 42 : 0);
        const box = {
          left: Math.min(px0, pos.x - half), right: Math.max(px0 + pillW, pos.x + half),
          top: py0 - extra - (isSelected ? 25 : 0), bottom: pos.y,
        };
        if (env && !approval && !isSelected && occupied.some(b =>
          box.left < b.right + 3 && box.right > b.left - 3 && box.top < b.bottom && box.bottom > b.top
        )) continue;
        occupied.push(box);

        ctx.save();
        if (showName) {
          nameHits.push({ id: ch.id, left: px0, right: px0 + pillW, top: py0, bottom: py0 + pillH });
          ctx.globalAlpha = ch.status === 'offline' ? 0.78 : 0.96;
          ctx.fillStyle = isSelected
            ? (dark ? 'rgba(28, 28, 28, 0.96)' : 'rgba(31, 63, 107, 0.95)')
            : (dark ? 'rgba(10, 10, 10, 0.90)' : 'rgba(21, 29, 43, 0.88)');
          ctx.strokeStyle = isSelected
            ? (dark ? '#f5f5f5' : '#9bc5ff')
            : (dark ? '#262626' : 'rgba(255, 255, 255, 0.22)');
          ctx.lineWidth = isSelected ? 1.4 : 1;
          roundRect(ctx, px0, py0, pillW, pillH, 8);
          ctx.fill();
          ctx.stroke();

          // Status dot
          ctx.fillStyle = dotColor;
          ctx.beginPath();
          ctx.arc(px0 + 10, py0 + pillH / 2, 3.4, 0, Math.PI * 2);
          ctx.fill();

          // Alias akun Muse asli
          ctx.fillStyle = '#f5f5f5';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(nameText, px0 + 18, py0 + pillH / 2 + 0.5);

          // Badge pesan belum dibaca
          if (unread > 0) {
            ctx.fillStyle = '#f59e0b';
            roundRect(ctx, px0 + pillW - 18, py0 + 4, 14, 14, 6);
            ctx.fill();
            ctx.fillStyle = '#000000';
            ctx.font = '750 9.5px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(unread > 9 ? '9+' : String(unread), px0 + pillW - 11, py0 + 11.5);
          }
        }

        // Indikator status stabil di atas name tag & tooltip aktivitas saat karakter diklik
        let bubbleBottomY = py0 - 7;
        if (ch.status === 'approval') {
          const isHoveredBadge = ch.id === hoveredApprovalId || ch.id === activeApprovalId;
          const badgeBox = drawApprovalBadge(ctx, pos.x, bubbleBottomY, ch.approvalCount || 1, clock, motionEnabled, isHoveredBadge);
          approvalHits.push({ ch, ...badgeBox });
          bubbleBottomY = badgeBox.y0 - 7;
        } else if (showStatus && ch.status === 'completed') {
          drawStatusBubble(ctx, pos.x, bubbleBottomY, '✓ Selesai', dark ? '#111111' : '#34b87d', dark ? '#34d399' : '#ffffff', dark ? '#262626' : '#9be5c4');
          bubbleBottomY -= 25;
        } else if (showStatus && working) {
          const dotsCount = motionEnabled ? (Math.floor(clock * 3) % 3) + 1 : 3;
          drawStatusBubble(ctx, pos.x, bubbleBottomY, 'Bekerja' + '.'.repeat(dotsCount), dark ? '#111111' : '#2d66a8', dark ? '#60a5fa' : '#f2f7ff', dark ? '#262626' : '#8bc2ff');
          bubbleBottomY -= 25;
        }

        // Tooltip aktivitas mandiri / kerja saat karakter diklik (dipilih)
        if (isSelected && typeof OfficeCharacters.describeActivity === 'function') {
          const info = OfficeCharacters.describeActivity(ch, map);
          if (info?.text) {
            const tip = info.text.length > 34 ? info.text.slice(0, 33) + '…' : info.text;
            drawStatusBubble(ctx, pos.x, bubbleBottomY, tip, dark ? 'rgba(17, 17, 17, 0.94)' : 'rgba(18, 26, 40, 0.94)', '#f5f5f5', dark ? '#262626' : 'rgba(155, 197, 255, 0.72)');
          }
        }

        ctx.restore();
      }

      ctx.restore();
    }

    /**
     * Indikator amber Shield-Alert dengan pulse halus hanya pada badge (bukan pada sprite karakter).
     */
    function drawApprovalBadge(c, cx, bottomY, count, t, motionEnabled, highlighted) {
      const label = count > 1 ? `Persetujuan · ${count}` : 'Persetujuan';
      c.save();
      c.font = '740 10.8px system-ui, "Segoe UI", sans-serif';
      const textW = c.measureText(label).width;
      const iconW = 16;
      const h = 24;
      const w = Math.ceil(iconW + textW + 18);
      const x0 = Math.round(cx - w / 2);
      const y0 = Math.round(bottomY - h);
      const cy = y0 + h / 2;

      // Animasi pulse lembut khusus di sekeliling indikator amber
      const pulse = motionEnabled ? (0.5 - 0.5 * Math.cos(t * 3.8)) : 0.35;
      const ringExpand = 2 + pulse * 5;
      c.save();
      c.globalAlpha = (highlighted ? 0.52 : 0.34) * (1 - pulse * 0.65);
      c.strokeStyle = '#f59e0b';
      c.lineWidth = highlighted ? 2.2 : 1.8;
      roundRect(c, x0 - ringExpand, y0 - ringExpand, w + ringExpand * 2, h + ringExpand * 2, (h + ringExpand * 2) / 2);
      c.stroke();
      c.restore();

      // Kapsul amber solid yang kontras & mudah diklik
      c.fillStyle = highlighted ? '#fbbf24' : '#f59e0b';
      c.strokeStyle = highlighted ? '#fffbeb' : '#fde68a';
      c.lineWidth = highlighted ? 1.8 : 1.3;
      roundRect(c, x0, y0, w, h, h / 2);
      c.fill();
      c.stroke();

      // Panah pointer bawah ke kepala karakter
      c.beginPath();
      c.moveTo(cx - 4.5, y0 + h - 0.5);
      c.lineTo(cx + 4.5, y0 + h - 0.5);
      c.lineTo(cx, y0 + h + 4.5);
      c.closePath();
      c.fill();

      // Ikon shield-alert amber gelap + tanda seru tajam
      const sx = x0 + 13;
      const sy = cy;
      c.beginPath();
      c.moveTo(sx, sy - 6.8);
      c.lineTo(sx + 5.6, sy - 4.3);
      c.lineTo(sx + 5.6, sy + 0.4);
      c.quadraticCurveTo(sx + 5.6, sy + 5.1, sx, sy + 7.1);
      c.quadraticCurveTo(sx - 5.6, sy + 5.1, sx - 5.6, sy + 0.4);
      c.lineTo(sx - 5.6, sy - 4.3);
      c.closePath();
      c.fillStyle = '#3b1d02';
      c.fill();

      // Tanda seru (!) di dalam perisai
      c.fillStyle = '#fef3c7';
      c.fillRect(sx - 1, sy - 3.7, 2, 4.5);
      c.fillRect(sx - 1, sy + 2.1, 2, 1.9);

      // Teks label
      c.fillStyle = '#2d1501';
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.fillText(label, x0 + 23, cy + 0.5);
      c.restore();

      return { x0, y0, w, h, cx, cy };
    }

    function drawStatusBubble(c, cx, bottomY, text, bg, fg, border) {
      c.font = '700 10.5px system-ui, "Segoe UI", sans-serif';
      const w = c.measureText(text).width + 16;
      const h = 20;
      const x = Math.round(cx - w / 2);
      const y = Math.round(bottomY - h);
      c.fillStyle = bg;
      c.strokeStyle = border;
      c.lineWidth = 1.2;
      roundRect(c, x, y, w, h, 10);
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(cx - 4, y + h);
      c.lineTo(cx + 4, y + h);
      c.lineTo(cx, y + h + 4);
      c.closePath();
      c.fill();
      c.fillStyle = fg;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, cx, y + h / 2 + 0.5);
    }

    function drawDebugSeating(c, map, selectedSeatId) {
      c.save();
      const cell = map.cell || 20;
      // 1. Batas tabrakan (collision grid)
      c.fillStyle = 'rgba(239, 68, 68, 0.14)';
      for (let r = 0; r < map.rows; r++) {
        for (let col = 0; col < map.cols; col++) {
          if (map.blocked[r][col]) c.fillRect(col * cell, r * cell, cell, cell);
        }
      }
      // 1b. Footprints presisi ruang game Lantai 1 + jalur approach arcade + zona layar TV/arcade
      if (typeof OfficeRecreation !== 'undefined') {
        c.fillStyle = 'rgba(249, 115, 22, 0.22)';
        c.strokeStyle = 'rgba(249, 115, 22, 0.9)';
        c.lineWidth = 1.4;
        for (const [l, t, r, b] of OfficeRecreation.footprints) {
          c.fillRect(l, t, r - l, b - t);
          c.strokeRect(l, t, r - l, b - t);
        }
        const lane = OfficeRecreation.approach(4);
        if (lane) {
          c.strokeStyle = '#84cc16';
          c.lineWidth = 2;
          c.beginPath();
          lane.forEach(([x, y], idx) => (idx === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
          c.stroke();
          const [fx, fy] = OfficeRecreation.arcade.feet;
          c.fillStyle = '#84cc16';
          c.beginPath();
          c.arc(fx, fy, 5, 0, Math.PI * 2);
          c.fill();
        }
        c.strokeStyle = 'rgba(232, 121, 249, 0.85)';
        c.setLineDash([4, 3]);
        for (const nr of OfficeRecreation.noLabelRects) {
          c.strokeRect(nr.x, nr.y, nr.w, nr.h);
        }
        c.setLineDash([]);
      }
      // 2. Setiap titik interaksi furniture (approach, hip, exit, arah, target, status terisi)
      const dirVec = { back: [0, -18], up: [0, -18], front: [0, 18], down: [0, 18], left: [-18, 0], right: [18, 0] };
      for (const act of map.activities || []) {
        const key = act.furnitureId || act.id;
        const occupied = typeof OfficeBehavior !== 'undefined' && Boolean(OfficeBehavior.getOwner?.(act.id));
        const isSel = key === selectedSeatId || act.id === selectedSeatId;

        // Approach point (cyan)
        c.fillStyle = '#06b6d4';
        c.beginPath();
        c.arc(act.approachX, act.approachY, isSel ? 6 : 4, 0, Math.PI * 2);
        c.fill();

        // Exit point (green square if separated)
        if (act.exitX != null && (act.exitX !== act.approachX || act.exitY !== act.approachY)) {
          c.fillStyle = '#22c55e';
          c.fillRect(act.exitX - 4, act.exitY - 4, 8, 8);
        }

        const anchorX = act.canSit && Number.isFinite(act.hipX) ? act.hipX : act.approachX;
        const anchorY = act.canSit && Number.isFinite(act.hipY) ? act.hipY : act.approachY;

        if (act.canSit && Number.isFinite(act.hipX) && Number.isFinite(act.hipY)) {
          // Dashed line approach -> hip
          c.strokeStyle = 'rgba(6, 182, 212, 0.75)';
          c.lineWidth = 1.4;
          c.setLineDash([4, 3]);
          c.beginPath();
          c.moveTo(act.approachX, act.approachY);
          c.lineTo(act.hipX, act.hipY);
          c.stroke();
          c.setLineDash([]);

          // Hip/Seat anchor crosshair (amber / emerald when occupied)
          c.strokeStyle = occupied ? '#10b981' : (isSel ? '#ffffff' : '#f59e0b');
          c.fillStyle = occupied ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)';
          c.lineWidth = isSel ? 2.4 : 1.6;
          c.beginPath();
          c.arc(act.hipX, act.hipY, isSel ? 9 : 6.5, 0, Math.PI * 2);
          c.fill();
          c.stroke();
          c.beginPath();
          c.moveTo(act.hipX - 10, act.hipY);
          c.lineTo(act.hipX + 10, act.hipY);
          c.moveTo(act.hipX, act.hipY - 10);
          c.lineTo(act.hipX, act.hipY + 10);
          c.stroke();
        }

        // Interaction target dashed line (violet)
        if (act.interactionTarget) {
          c.strokeStyle = 'rgba(168, 85, 247, 0.65)';
          c.lineWidth = 1.2;
          c.setLineDash([3, 3]);
          c.beginPath();
          c.moveTo(anchorX, anchorY);
          c.lineTo(act.interactionTarget.x, act.interactionTarget.y);
          c.stroke();
          c.setLineDash([]);
        }

        // Facing arrow
        const [vx, vy] = dirVec[act.seatFacing || act.facing] || [0, -16];
        c.strokeStyle = '#fef08a';
        c.lineWidth = 1.8;
        c.beginPath();
        c.moveTo(anchorX, anchorY);
        c.lineTo(anchorX + vx, anchorY + vy);
        c.stroke();

        // Compact ID label
        c.font = '700 9.5px monospace';
        c.fillStyle = 'rgba(10, 12, 18, 0.84)';
        const label = occupied ? `${key} ●` : key;
        const tw = c.measureText(label).width + 6;
        c.fillRect(anchorX - tw / 2, anchorY - 22, tw, 12);
        c.fillStyle = occupied ? '#6ee7b7' : (isSel ? '#ffffff' : '#fde68a');
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(label, anchorX, anchorY - 16);
      }
      c.restore();
    }

    function drawDebugAgentOverlay(c, placements, selectedAgentId, map) {
      if (!placements?.length) return;
      const mgr = typeof OfficeSeating !== 'undefined' ? OfficeSeating.getManager?.() : null;
      const ver = typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.()
        ? `v8.1 (${typeof OfficeSeating !== 'undefined' ? OfficeSeating.BUILD_VERSION : 'v7.2'})`
        : (typeof OfficeSeating !== 'undefined' ? OfficeSeating.BUILD_VERSION : 'v7.2');
      const roomSummary = typeof OfficeGlass !== 'undefined' && OfficeGlass.hasEngine?.()
        ? OfficeGlass.listRoomStatuses(placements.map((p) => p.ch), map)
          .map((rs) => `${rs.roomId}:${rs.doorState.openPct}%(occ:${rs.occupancy.length},q:${rs.entryQueue.length + rs.exitQueue.length})`)
          .join(' ')
        : '';
      const rows = placements.map(({ ch, pose, x, hipY, floorY }) => {
        const seatId = ch.seatTarget?.furnitureId || ch.seatTarget?.id || '-';
        const owner = seatId !== '-' && mgr ? (mgr.getOwner?.(seatId) || '-') : (ch.seatClaim?.id || '-');
        const navX = Math.round(ch.navX ?? ch.wx ?? 0);
        const navY = Math.round(ch.navY ?? ch.wy ?? 0);
        const renX = Math.round(x ?? ch.renderX ?? ch.wx ?? 0);
        const renY = Math.round((pose?.isHipAnchored ? hipY : floorY) ?? ch.renderY ?? ch.wy ?? 0);
        const tHipX = Number.isFinite(ch.seatTarget?.hipX) ? Math.round(ch.seatTarget.hipX) : null;
        const tHipY = Number.isFinite(ch.seatTarget?.hipY) ? Math.round(ch.seatTarget.hipY) : null;
        const deltaHip = tHipX !== null ? Math.hypot(renX - tHipX, renY - tHipY).toFixed(1) : '-';
        const act = ch.idlePlan?.activityType || ch.status || '-';
        const clip = pose?.clipName || '-';
        const asset = pose?.assetVersion || (pose?.isV7 ? 'V7' : pose?.isV6 ? 'V6' : 'V4');
        const phase = ch.seatPhase || ch.animState || '-';
        const bad = pose?.seated && tHipX !== null && Number(deltaHip) > 2;
        return {
          selected: ch.id === selectedAgentId,
          bad,
          line: `${ch.id} | ${act} | ${clip} [${asset}] | ${phase} | seat:${seatId}(${owner}) | nav:(${navX},${navY}) ren:(${renX},${renY}) hip:${tHipX !== null ? `(${tHipX},${tHipY})` : '-'} Δ:${deltaHip}px`,
        };
      });

      c.save();
      c.font = '600 10.5px ui-monospace, SFMono-Regular, Consolas, monospace';
      const padX = 10;
      const padY = 8;
      const lineH = 15;
      const header = `DIAGNOSTIK ${ver} · Zoom ${Math.round(camera.zoom * 100)}% · Kursi ${mgr ? mgr.listSeats().length : 0}${roomSummary ? ' · ' + roomSummary : ''}`;
      let maxW = c.measureText(header).width;
      for (const r of rows) maxW = Math.max(maxW, c.measureText(r.line).width);
      const boxW = Math.min(width - 24, Math.ceil(maxW + padX * 2));
      const boxH = padY * 2 + lineH * (rows.length + 1) + 4;
      const x0 = 12;
      const y0 = Math.max(58, height - boxH - 64);

      c.fillStyle = 'rgba(8, 10, 14, 0.86)';
      c.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      c.lineWidth = 1;
      roundRect(c, x0, y0, boxW, boxH, 10);
      c.fill();
      c.stroke();

      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillStyle = '#fde68a';
      c.fillText(header, x0 + padX, y0 + padY);
      rows.forEach((r, idx) => {
        c.fillStyle = r.bad ? '#f87171' : (r.selected ? '#6ee7b7' : '#e5e7eb');
        c.fillText(r.line, x0 + padX, y0 + padY + (idx + 1) * lineH + 3, boxW - padX * 2);
      });
      c.restore();
    }

    function hitTestDebugHandle(clientX, clientY, map) {
      if (!map?.activities) return null;
      const { wx, wy } = screenToWorld(clientX, clientY);
      const tol = Math.max(10, 14 / camera.zoom);
      for (const act of map.activities) {
        if (act.canSit && Number.isFinite(act.hipX) && Math.hypot(wx - act.hipX, wy - act.hipY) <= tol) {
          return { act, kind: 'hip' };
        }
        if (Math.hypot(wx - act.approachX, wy - act.approachY) <= tol) {
          return { act, kind: 'approach' };
        }
      }
      return null;
    }

    function getCamera() {
      return { x: camera.x, y: camera.y, zoom: camera.zoom };
    }

    function setCamera(snap, map) {
      if (!snap || !Number.isFinite(snap.zoom)) return;
      camera.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, snap.zoom));
      camera.x = Number.isFinite(snap.x) ? snap.x : camera.x;
      camera.y = Number.isFinite(snap.y) ? snap.y : camera.y;
      camera.targetX = camera.targetY = camera.targetZoom = null;
      clampCamera(map);
    }

    return {
      resize,
      fitCamera,
      setZoom,
      panBy,
      focusCharacter,
      follow,
      following: () => followId,
      focus,
      hitTest,
      hitTestApproval,
      hitTestDebugHandle,
      getApprovalAnchor,
      screenToWorld,
      getCamera,
      setCamera,
      render,
      getZoom: () => camera.zoom,
      getFitZoom: () => camera.fitZoom || 1,
      MIN_ZOOM,
      MAX_ZOOM,
    };
  }

  return { create };
})();
