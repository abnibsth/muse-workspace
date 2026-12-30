// --- Virtual AI Office: Widescreen Landscape Map, Depth-Sorted Chair & Railing Occlusion & V4 Renderer ---

const OfficeRenderer = (() => {
  const MIN_ZOOM = 0.35;
  const MAX_ZOOM = 2.6;

  function smoothstep(t) {
    const c = Math.max(0, Math.min(1, t));
    return c * c * (3 - 2 * c);
  }

  function drawDims() {
    const { frameWidth, frameHeight } = OfficeSprites.getFrameSpec();
    const scale = OfficeSprites.DISPLAY_SCALE || 0.36;
    return {
      scale,
      drawW: Math.round(frameWidth * scale),
      drawH: Math.round(frameHeight * scale),
    };
  }

  function create(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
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
      const { scale, drawW, drawH } = drawDims();
      const [, originY] = OfficeSprites.getOrigin();
      const x = typeof ch.wx === 'number' ? ch.wx : (ch.tx + 0.5) * cell;
      const floorY = typeof ch.wy === 'number' ? ch.wy : (ch.ty + 0.72) * cell;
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
        const labelTopY = floorY - Math.round((138 - 8) * scale);
        return {
          x,
          floorY,
          drawTopY,
          labelTopY,
          bottomY: floorY,
          sortY: floorY,
          clipBottomY: null,
          chairAlpha: 0,
          shadowAlpha: 1,
          seat: null,
          drawW,
          drawH,
        };
      }

      const e = smoothstep(sit);
      const approachFloorY = seat.approachY;
      // Tetap berada di balik sandaran kursi selama duduk maupun transisi masuk/keluar kursi (e > 0.25).
      const sortY = seat.chairForeground
        ? (e > 0.25
          ? seat.chairFloor - 2
          : approachFloorY + (seat.chairFloor - 2 - approachFloorY) * (e / 0.25))
        : approachFloorY + (seat.chairFloor - approachFloorY) * e;
      // Frame duduk V4 (14/15) memiliki kepala ~20 px lebih rendah di dalam sel 96x144 -> kalibrasi posisi label & hitbox.
      const headOffsetInCell = 8 + 20 * e;
      const labelTopY = floorY - Math.round((138 - headOffsetInCell) * scale);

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
        drawTopY,
        labelTopY,
        bottomY: Math.max(floorY, seat.chairFloor),
        sortY,
        clipBottomY,
        chairAlpha,
        shadowAlpha: 1 - e,
        seat,
        drawW,
        drawH,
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
      const { wx, wy } = screenToWorld(clientX, clientY);
      const items = characters.map((ch) => {
        const pose = OfficeSprites.evaluateAnimation(ch, 0, false);
        return { ch, ...characterLayout(ch, map, pose) };
      });
      items.sort((a, b) => b.sortY - a.sortY);
      for (const item of items) {
        if (
          wx >= item.x - 22 &&
          wx <= item.x + 22 &&
          wy >= item.labelTopY - 24 / camera.zoom &&
          wy <= item.bottomY + 8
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
      const k = 1 - Math.exp(-8 * dt);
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

      const {
        dt = 0.016,
        motionEnabled = true,
        selectedId = null,
        hoveredId = null,
        hoveredApprovalId = null,
        activeApprovalId = null,
        unreadMap = {},
      } = opts;
      if (motionEnabled) clock += Math.min(0.1, Math.max(0, dt));
      stepCamera(dt, map, motionEnabled);
      approvalHits = [];

      const dark = isDark();
      const mapImg = OfficeSprites.getMapImage();
      const activeDesks = OfficeCharacters.activeDeskSet();
      const [originX] = OfficeSprites.getOrigin();

      ctx.save();
      ctx.scale(dpr, dpr);

      // Latar luar di sekeliling bingkai peta: pure black #000000 pada dark mode agar pixel art kantor menjadi fokus utama.
      // TIDAK pernah memberi filter atau overlay gelap di atas peta kantor maupun karakter V4.
      ctx.fillStyle = dark ? '#000000' : '#dce6dd';
      ctx.fillRect(0, 0, width, height);

      // Transformasi kamera untuk peta & karakter pixel art
      ctx.save();
      ctx.translate(Math.round(camera.x), Math.round(camera.y));
      ctx.scale(camera.zoom, camera.zoom);
      ctx.imageSmoothingEnabled = false;

      // 1. Peta Kantor Original (kualitas pixel art & warna asli utuh di mode terang maupun gelap)
      if (mapImg) {
        ctx.drawImage(mapImg, 0, 0, map.pixelW, map.pixelH);
      } else {
        ctx.fillStyle = dark ? '#0a0a0a' : '#e9dfd1';
        ctx.fillRect(0, 0, map.pixelW, map.pixelH);
      }

      // 2. Indikator cahaya layar halus pada meja yang sedang aktif digunakan agen bekerja
      for (const deskIdx of activeDesks) {
        const d = map.desks[deskIdx];
        if (!d) continue;
        const pulse = motionEnabled ? 0.55 + 0.45 * Math.sin(clock * 3.5 + deskIdx) : 0.75;
        const gx = d.deskCenterX * map.cell;
        const gy = (d.deskCenterY - 0.5) * map.cell;
        const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 44);
        grad.addColorStop(0, `rgba(92, 184, 255, ${0.24 * pulse})`);
        grad.addColorStop(1, 'rgba(92, 184, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(gx, gy, 44, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Depth sorting gabungan: karakter V4, sandaran kursi, dan pagar tangga/balkon
      const placements = characters.map((ch) => {
        const pose = OfficeSprites.evaluateAnimation(ch, clock, motionEnabled);
        return { ch, pose, ...characterLayout(ch, map, pose) };
      });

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
        if (p.seat && p.chairAlpha > 0) {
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
      drawList.sort((a, b) => (a.sortY - b.sortY) || (a.order - b.order));

      for (const entry of drawList) {
        if (entry.kind === 'chair_fg') {
          drawChairForeground(mapImg, entry.desk, entry.alpha);
          continue;
        }
        if (entry.kind === 'region_fg') {
          drawMapRegionForeground(mapImg, entry.region);
          continue;
        }

        const { ch, pose: anim, x: cx, floorY: footY, drawTopY, bottomY, clipBottomY, shadowAlpha, drawW, drawH } = entry.item;
        const isSelected = ch.id === selectedId;
        const isHovered = ch.id === hoveredId;

        // Cincin seleksi / hover di lantai (monokrom tajam di dark mode)
        if (isSelected || isHovered) {
          ctx.save();
          ctx.strokeStyle = isSelected
            ? (dark ? '#f5f5f5' : '#2c64b0')
            : (dark ? 'rgba(245, 245, 245, 0.55)' : 'rgba(44, 100, 176, 0.55)');
          ctx.lineWidth = isSelected ? 2.2 : 1.5;
          ctx.fillStyle = isSelected
            ? (dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(84, 152, 240, 0.22)')
            : (dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(84, 152, 240, 0.12)');
          ctx.beginPath();
          ctx.ellipse(cx, bottomY + 1.5, 14, 5.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Bayangan kontak halus di bawah sepatu (memudar alami saat duduk di kursi)
        if (shadowAlpha > 0.02) {
          ctx.save();
          const baseShadow = ch.status === 'offline' ? 0.18 : 0.26;
          ctx.fillStyle = `rgba(28, 32, 46, ${(baseShadow * shadowAlpha).toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(cx, footY + 1, 10, 3.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Gambar frame spritesheet V4 tajam (nearest-neighbor, tanpa bounce/rotasi/stretch, flipX hanya untuk kiri)
        const spriteImg = anim.image || OfficeSprites.getSpritesheetImage(ch.spriteId);
        if (spriteImg) {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          const baseAlpha = ch.status === 'offline' ? 0.62 : 1;
          ctx.globalAlpha = baseAlpha * ch.spawnAlpha;

          if (clipBottomY !== null) {
            ctx.beginPath();
            ctx.rect(
              Math.round(cx - drawW),
              Math.round(drawTopY - 8),
              drawW * 2,
              Math.max(0, Math.round(clipBottomY - (drawTopY - 8))),
            );
            ctx.clip();
          }

          ctx.translate(Math.round(cx), Math.round(drawTopY));
          if (anim.flipX) ctx.scale(-1, 1);
          const dx = Math.round(-drawW * originX);
          ctx.drawImage(
            spriteImg,
            anim.sx,
            anim.sy,
            anim.sw,
            anim.sh,
            dx,
            0,
            drawW,
            drawH,
          );
          ctx.restore();
        }

        // Partikel non-sprite (sparkle keberhasilan / zZz istirahat)
        for (const p of ch.particles) {
          const a = Math.max(0, Math.min(1, p.life / p.maxLife));
          ctx.save();
          ctx.globalAlpha = a;
          if (p.kind === 'sparkle') {
            ctx.fillStyle = p.color;
            ctx.fillRect(Math.round(cx + p.x), Math.round(footY + p.y), p.size, p.size);
          } else if (p.kind === 'zzz') {
            ctx.fillStyle = '#36475d';
            ctx.font = 'bold 14px monospace';
            ctx.fillText(p.text, Math.round(cx + p.x), Math.round(footY + p.y));
          }
          ctx.restore();
        }
      }

      ctx.restore(); // keluar dari world transform

      // 4. Screen-space crisp floor labels, name tags & status indicators (selalu tajam pada zoom berapa pun)
      ctx.imageSmoothingEnabled = true;
      drawFloorLabels(map);

      const sortedLabels = [...placements].sort((a, b) => a.sortY - b.sortY);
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

        const nameText = ch.alias.length > 18 ? ch.alias.slice(0, 17) + '…' : ch.alias;
        ctx.font = '620 11.5px "Inter", system-ui, "Segoe UI", sans-serif';
        const textW = ctx.measureText(nameText).width;
        const badgeW = unread > 0 ? 18 : 0;
        const pillW = Math.max(52, textW + 24 + badgeW);
        const pillH = 22;
        const px0 = Math.round(pos.x - pillW / 2);
        const py0 = Math.round(pos.y - pillH - 5);

        ctx.save();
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

        // Indikator status stabil di atas name tag & tooltip aktivitas saat karakter diklik
        let bubbleBottomY = py0 - 7;
        if (ch.status === 'approval') {
          const isHoveredBadge = ch.id === hoveredApprovalId || ch.id === activeApprovalId;
          const badgeBox = drawApprovalBadge(ctx, pos.x, bubbleBottomY, ch.approvalCount || 1, clock, motionEnabled, isHoveredBadge);
          approvalHits.push({ ch, ...badgeBox });
          bubbleBottomY = badgeBox.y0 - 7;
        } else if (ch.status === 'completed') {
          drawStatusBubble(ctx, pos.x, bubbleBottomY, '✓ Selesai', dark ? '#111111' : '#34b87d', dark ? '#34d399' : '#ffffff', dark ? '#262626' : '#9be5c4');
          bubbleBottomY -= 25;
        } else if (ch.status === 'working' && ch.animState === OfficeCharacters.STATES.WORKING) {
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

    return {
      resize,
      fitCamera,
      setZoom,
      panBy,
      focusCharacter,
      hitTest,
      hitTestApproval,
      getApprovalAnchor,
      render,
      getZoom: () => camera.zoom,
      getFitZoom: () => camera.fitZoom || 1,
      MIN_ZOOM,
      MAX_ZOOM,
    };
  }

  return { create };
})();
