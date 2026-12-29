// --- Virtual AI Office: Original Map Image + Crisp V3 Character Canvas Renderer ---

const OfficeRenderer = (() => {
  // Skala tampilan karakter V3 (96x144 -> 64x96 world px, rasio persis 2:3 tanpa distorsi)
  const CHAR_DRAW_W = 64;
  const CHAR_DRAW_H = 96;
  const MIN_ZOOM = 0.45;
  const MAX_ZOOM = 2.4;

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
      const padX = Math.min(16, width * 0.015);
      const padY = Math.min(16, height * 0.02);
      const fitZ = Math.min((width - padX * 2) / map.pixelW, (height - padY * 2) / map.pixelH);
      const zoom = Math.max(MIN_ZOOM, Math.min(1.6, Math.round(fitZ * 100) / 100));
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

    function focusCharacter(ch, map, instant = false) {
      if (!ch || !map || !width || !height) return;
      const wx = (ch.tx + 0.5) * map.cell;
      const wy = (ch.ty + 0.5) * map.cell - CHAR_DRAW_H * 0.35;
      const targetZ = Math.max(camera.zoom, Math.min(1.25, camera.fitZoom * 1.35));
      const panelShift = width > 620 ? -Math.min(185, Math.round(width * 0.24)) : 0;
      const tx = width / 2 + panelShift - wx * targetZ;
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

    function hitTest(clientX, clientY, characters, map) {
      const { wx, wy } = screenToWorld(clientX, clientY);
      const cell = map?.cell || OfficeMap.CELL;
      const sorted = [...characters].sort((a, b) => b.ty - a.ty);
      for (const ch of sorted) {
        const cx = (ch.tx + 0.5) * cell;
        const footY = (ch.ty + 0.72) * cell;
        // Hitbox meliputi tubuh V3 (64x96) + area name pill di atas kepala
        if (wx >= cx - 34 && wx <= cx + 34 && wy >= footY - CHAR_DRAW_H - 26 && wy <= footY + 10) {
          return ch;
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

    function render(map, characters, opts) {
      if (!width || !height) {
        if (!resize()) return;
      }
      if (!camera.initialized) fitCamera(map, true);

      const { dt = 0.016, motionEnabled = true, selectedId = null, hoveredId = null, unreadMap = {} } = opts;
      if (motionEnabled) clock += dt;
      stepCamera(dt, map, motionEnabled);

      const dark = isDark();
      const mapImg = OfficeSprites.getMapImage();
      const activeDesks = OfficeCharacters.activeDeskSet();
      const [originX, originY] = OfficeSprites.getOrigin();

      ctx.save();
      ctx.scale(dpr, dpr);

      // Latar luar di sekeliling bingkai peta (TIDAK memberi filter gelap di atas peta kantor)
      ctx.fillStyle = dark ? '#1a2230' : '#dce6dd';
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
        ctx.fillStyle = dark ? '#242e3f' : '#e9dfd1';
        ctx.fillRect(0, 0, map.pixelW, map.pixelH);
      }

      // 2. Indikator halus pada meja yang sedang aktif digunakan agen bekerja
      for (const deskIdx of activeDesks) {
        const d = map.desks[deskIdx];
        if (!d) continue;
        const pulse = motionEnabled ? 0.55 + 0.45 * Math.sin(clock * 4.2 + deskIdx) : 0.75;
        const gx = d.deskCenterX * map.cell;
        const gy = (d.deskCenterY - 0.5) * map.cell;
        const grad = ctx.createRadialGradient(gx, gy, 4, gx, gy, 44);
        grad.addColorStop(0, `rgba(92, 184, 255, ${0.26 * pulse})`);
        grad.addColorStop(1, 'rgba(92, 184, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(gx, gy, 44, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Karakter V3 diurutkan menurut Y kaki (depth sorting)
      const sortedChars = [...characters].sort((a, b) => a.ty - b.ty);
      for (const ch of sortedChars) {
        const cx = (ch.tx + 0.5) * map.cell;
        const footY = (ch.ty + 0.72) * map.cell;
        const isSelected = ch.id === selectedId;
        const isHovered = ch.id === hoveredId;
        const anim = OfficeSprites.evaluateAnimation(ch, clock, motionEnabled);

        // Cincin seleksi / hover di lantai
        if (isSelected || isHovered) {
          const ringPulse = motionEnabled ? 1 + Math.sin(clock * 4.5) * 0.06 : 1;
          ctx.save();
          ctx.strokeStyle = isSelected ? '#2c64b0' : 'rgba(44, 100, 176, 0.55)';
          ctx.lineWidth = isSelected ? 3 : 2;
          ctx.fillStyle = isSelected ? 'rgba(84, 152, 240, 0.22)' : 'rgba(84, 152, 240, 0.12)';
          ctx.beginPath();
          ctx.ellipse(cx, footY + 2, 24 * ringPulse, 10 * ringPulse, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Bayangan kontak halus di bawah sepatu karakter
        ctx.save();
        ctx.fillStyle = `rgba(28, 32, 46, ${ch.status === 'offline' ? 0.18 : 0.28})`;
        ctx.beginPath();
        ctx.ellipse(cx, footY + 1, 18 * anim.shadowScale, 6.5 * anim.shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Gambar PNG runtime V3 (nearest-neighbor, rasio tubuh 2:3 terjaga, jangkar di kaki)
        const spriteImg = OfficeSprites.getRuntimeImage(ch.spriteId);
        if (spriteImg) {
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          const baseAlpha = ch.status === 'offline' ? 0.62 : 1;
          ctx.globalAlpha = baseAlpha * ch.spawnAlpha;
          ctx.translate(cx, footY + anim.offsetY);
          if (anim.rotation) ctx.rotate(anim.rotation);
          ctx.scale(anim.scaleX, anim.scaleY);
          const dx = Math.round(-CHAR_DRAW_W * originX);
          const dy = Math.round(-CHAR_DRAW_H * originY);
          ctx.drawImage(
            spriteImg,
            anim.sx,
            anim.sy,
            anim.sw,
            anim.sh,
            dx,
            dy,
            CHAR_DRAW_W,
            CHAR_DRAW_H,
          );
          ctx.restore();
        }

        // Partikel karakter (sparkle keberhasilan / zZz istirahat)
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

      // 4. Screen-space crisp name tags & status indicators (selalu tajam pada zoom berapa pun)
      ctx.imageSmoothingEnabled = true;

      for (const ch of sortedChars) {
        const cx = (ch.tx + 0.5) * map.cell;
        const topY = (ch.ty + 0.72) * map.cell - CHAR_DRAW_H * originY;
        const pos = worldToScreen(cx, topY);
        if (pos.x < -120 || pos.x > width + 120 || pos.y < -70 || pos.y > height + 60) continue;

        const isSelected = ch.id === selectedId;
        const unread = unreadMap[ch.id]?.count || 0;
        const dotColor = ch.status === 'working' ? '#52a8ff'
          : ch.status === 'approval' ? '#f5a623'
          : ch.status === 'completed' ? '#3ac98a'
          : ch.status === 'offline' ? '#95a4b8'
          : '#38c172';

        const nameText = ch.alias.length > 18 ? ch.alias.slice(0, 17) + '…' : ch.alias;
        ctx.font = '650 11.5px system-ui, "Segoe UI", sans-serif';
        const textW = ctx.measureText(nameText).width;
        const badgeW = unread > 0 ? 18 : 0;
        const pillW = Math.max(52, textW + 24 + badgeW);
        const pillH = 22;
        const px0 = Math.round(pos.x - pillW / 2);
        const py0 = Math.round(pos.y - pillH - 5);

        ctx.save();
        ctx.globalAlpha = ch.status === 'offline' ? 0.8 : 0.96;
        ctx.fillStyle = isSelected
          ? 'rgba(31, 63, 107, 0.95)'
          : 'rgba(21, 29, 43, 0.88)';
        ctx.strokeStyle = isSelected
          ? '#9bc5ff'
          : 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = isSelected ? 1.5 : 1;
        roundRect(ctx, px0, py0, pillW, pillH, 11);
        ctx.fill();
        ctx.stroke();

        // Status dot
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(px0 + 10, py0 + pillH / 2, 3.6, 0, Math.PI * 2);
        ctx.fill();

        // Alias akun Muse
        ctx.fillStyle = '#f6f9fe';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(nameText, px0 + 18, py0 + pillH / 2 + 0.5);

        // Badge pesan belum dibaca
        if (unread > 0) {
          ctx.fillStyle = '#f0b865';
          roundRect(ctx, px0 + pillW - 18, py0 + 4, 14, 14, 7);
          ctx.fill();
          ctx.fillStyle = '#2d1c06';
          ctx.font = '750 9.5px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(unread > 9 ? '9+' : String(unread), px0 + pillW - 11, py0 + 11.5);
        }

        // Indikator notifikasi status di atas name tag
        const bobPx = motionEnabled ? Math.sin(clock * 4.2 + ch.orderIndex) * 2.5 : 0;
        if (ch.status === 'approval') {
          drawStatusBubble(ctx, pos.x, py0 - 7 + bobPx, '! Persetujuan', '#f4b95a', '#2c1b04', '#ffe2ad');
        } else if (ch.status === 'completed') {
          drawStatusBubble(ctx, pos.x, py0 - 7 + bobPx, '✓ Selesai', '#34b87d', '#ffffff', '#9be5c4');
        } else if (ch.status === 'working' && ch.activity === 'working') {
          const dotsCount = motionEnabled ? (Math.floor(clock * 3) % 3) + 1 : 3;
          drawStatusBubble(ctx, pos.x, py0 - 7, 'Bekerja' + '.'.repeat(dotsCount), '#2d66a8', '#f2f7ff', '#8bc2ff');
        }

        ctx.restore();
      }

      ctx.restore();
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
      render,
      getZoom: () => camera.zoom,
      getFitZoom: () => camera.fitZoom || 1,
      MIN_ZOOM,
      MAX_ZOOM,
    };
  }

  return { create };
})();
