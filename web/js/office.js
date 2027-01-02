// --- Virtual AI Office: Controller, Data Sync, Detail Panel & V3 Character Picker ---

const VirtualOffice = (() => {
  const ANIM_KEY = 'mw_office_anim';
  let clockTimer, lastControls = '', lastAudio = -Infinity;
  let stageEl;
  let canvasEl;
  let renderer;
  let map = null;
  let rafId = 0;
  let lastTs = 0;
  let selectedId = null;
  let hoveredId = null;
  let hoveredApprovalId = null;
  let approvalPopover = null; // { accountId, requestId } | null
  const submittingApprovals = new Set(); // `${accountId}:${requestId}`
  let lastDetailActivityText = '';
  let officeAnimEnabled = localStorage.getItem(ANIM_KEY) !== 'off';
  let autonomousEnabled = OfficeEnvironment.prefs.autonomous;
  let zenMode = false;
  let zenSavedState = null;
  let zenHideTimer = 0;
  let debugSeating = false;
  let debugSelectedId = null;
  let debugDrag = null; // { act, kind: 'hip' | 'approach' }
  let debugCycleIndex = 0;

  let dragging = false;
  let moved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPtrX = 0;
  let lastPtrY = 0;

  function motionAllowed() {
    const globalOn = document.documentElement.dataset.motion !== 'off';
    return globalOn && officeAnimEnabled;
  }

  function isOfficeVisible() {
    return document.body.dataset.screen === 'siap'
      && document.body.dataset.tab === 'beranda'
      && document.visibilityState === 'visible';
  }

  function ensureMap() {
    if (!map) {
      map = OfficeMap.build();
      if (renderer) renderer.fitCamera(map, true);
    }
    return map;
  }

  function syncData() {
    if (!stageEl) return;
    const m = ensureMap();
    OfficeCharacters.sync(state.accounts, m, glance, unreadAccounts, busy, waitingLogin);

    if (selectedId && !state.accounts.some((a) => a.id === selectedId)) {
      selectedId = null;
      renderer.follow(null);
    }

    renderHud();
    renderRoster();
    renderDetailPanel();
    renderApprovalPopover();
    if (typeof CommandBar !== 'undefined') CommandBar.renderTargetBar();
    if (isOfficeVisible()) startLoop();
    else renderOnce(0);
  }

  function getApprovalsForAccount(accountId) {
    const acc = state.accounts.find((a) => a.id === accountId);
    if (!acc || !acc.logged_in) return [];
    const list = glance[accountId]?.approvals;
    return Array.isArray(list) ? list : [];
  }

  function getPendingApprovalAccounts() {
    const out = [];
    for (const acc of state.accounts) {
      if (!acc.logged_in) continue;
      const reqs = getApprovalsForAccount(acc.id);
      if (reqs.length) out.push({ account: acc, requests: reqs });
    }
    return out;
  }

  function classifyApprovalButton(label, index) {
    const text = String(label || '').trim().toLowerCase();
    if (/\b(deny|reject|decline|cancel|block|tolak|batal|jangan)\b/.test(text)) return 'deny-btn';
    if (/\b(allow|approve|accept|confirm|yes|ok|izinkan|setujui|terima|lanjut)\b/.test(text)) return 'approve-btn';
    return index === 0 ? 'approve-btn' : '';
  }

  function formatApprovalTime(ms) {
    if (!ms || !Number.isFinite(ms)) return 'Baru saja';
    const d = new Date(ms);
    const clockStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    const rel = diffSec < 45 ? 'baru saja' : ago(ms);
    return `${clockStr} · ${rel}`;
  }

  /**
   * Mengirim keputusan persetujuan langsung ke mekanisme native Muse.
   * Melindungi terhadap double submission, permintaan kedaluwarsa, dan salah akun.
   */
  async function submitApprovalDecision(accountId, request, label) {
    if (!accountId || !request || !label) return;
    const acc = state.accounts.find((a) => a.id === accountId);
    if (!acc || !acc.logged_in) {
      toast('Akun tidak lagi aktif atau perlu login ulang.');
      closeApprovalPopover();
      return;
    }

    // Validasi permintaan masih aktif untuk akun yang benar (cegah stale / salah akun).
    const liveReqs = getApprovalsForAccount(accountId);
    const live = liveReqs.find((r) => r.id === request.id);
    if (!live || !live.actionable || !live.buttons.includes(label)) {
      toast('Permintaan persetujuan sudah kedaluwarsa atau telah berubah di Muse.');
      loadGlance();
      renderApprovalPopover();
      renderDetailPanel();
      return;
    }

    const key = `${accountId}:${request.id}`;
    if (submittingApprovals.has(key)) return; // Cegah double submission
    submittingApprovals.add(key);
    renderApprovalPopover();
    renderDetailPanel();

    try {
      await api('POST', `/accounts/${accountId}/actions/click`, {
        id: request.id,
        title: request.title,
        label,
        here: true,
      });
      if (typeof dismissApprovalLocally === 'function') {
        dismissApprovalLocally(accountId, request.id);
      } else if (glance[accountId]) {
        glance[accountId] = {
          ...glance[accountId],
          approvals: (glance[accountId].approvals || []).filter((r) => r.id !== request.id),
        };
      }
      if (typeof AgentStatus !== 'undefined') {
        const denied = classifyApprovalButton(label, 0) === 'deny-btn';
        AgentStatus.markApprovalDecision(accountId, acc.alias, label, request.title, !denied);
      }
      toast(`"${label}" dikirim ke ${acc.alias}.`);
      loadGlance();
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (/sedang_diproses/i.test(msg)) {
        toast('Persetujuan sedang diproses, mohon tunggu sebentar.');
      } else {
        toast('Permintaan persetujuan sudah kedaluwarsa atau tidak lagi tersedia di Muse.');
      }
      loadGlance();
    } finally {
      submittingApprovals.delete(key);
      renderHud();
      renderApprovalPopover();
      renderDetailPanel();
      renderOnce(0);
    }
  }

  function openApprovalPopover(accountId, requestId = null, focus = false) {
    const reqs = getApprovalsForAccount(accountId);
    if (!reqs.length) {
      closeApprovalPopover();
      return;
    }
    const chosen = (requestId && reqs.find((r) => r.id === requestId)) || reqs[0];
    approvalPopover = { accountId, requestId: chosen.id };
    selectedId = null;
    renderer.follow(null);
    $('office-detail').hidden = true;
    const ch = OfficeCharacters.get(accountId);
    if (ch && focus && renderer && map) {
      renderer.focusCharacter(ch, map, !motionAllowed());
    }
    renderRoster();
    renderApprovalPopover();
    renderOnce(0);
  }

  function closeApprovalPopover() {
    if (!approvalPopover) return;
    approvalPopover = null;
    const el = $('office-approval-popover');
    if (el) el.hidden = true;
    renderOnce(0);
  }

  function positionApprovalPopover() {
    const pop = $('office-approval-popover');
    if (!pop || pop.hidden || !approvalPopover || !renderer || !stageEl) return;
    if (window.innerWidth < 860) return;
    const stageRect = stageEl.getBoundingClientRect();
    const anchor = renderer.getApprovalAnchor(approvalPopover.accountId);
    const popW = pop.offsetWidth || 356;
    const popH = pop.offsetHeight || 240;
    const pad = 14;
    let left;
    let top;
    if (anchor) {
      // Letakkan di samping kanan/kiri indikator amber agar karakter tetap terlihat jelas.
      left = anchor.x + 28;
      if (left + popW > stageRect.width - pad) {
        left = anchor.x - popW - 28;
      }
      left = Math.max(pad, Math.min(stageRect.width - popW - pad, left));
      top = Math.max(66, Math.min(stageRect.height - popH - 124, anchor.y - 24));
    } else {
      left = Math.max(pad, stageRect.width - popW - pad);
      top = 66;
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function renderApprovalPopover() {
    const pop = $('office-approval-popover');
    if (!pop) return;
    if (!approvalPopover) {
      pop.hidden = true;
      return;
    }

    const pendingAccounts = getPendingApprovalAccounts();
    if (!pendingAccounts.length) {
      approvalPopover = null;
      pop.hidden = true;
      return;
    }

    let currentGroup = pendingAccounts.find((g) => g.account.id === approvalPopover.accountId);
    if (!currentGroup) {
      currentGroup = pendingAccounts[0];
      approvalPopover.accountId = currentGroup.account.id;
      approvalPopover.requestId = currentGroup.requests[0].id;
    }

    const { account: acc, requests } = currentGroup;
    let reqIdx = requests.findIndex((r) => r.id === approvalPopover.requestId);
    if (reqIdx < 0) {
      reqIdx = 0;
      approvalPopover.requestId = requests[0].id;
    }
    const req = requests[reqIdx];
    const f = acc.logged_in ? fuel(acc.quota) : null;
    const key = `${acc.id}:${req.id}`;
    const isSubmitting = submittingApprovals.has(key);

    const openChatContext = () => {
      closeApprovalPopover();
      select(acc.id, false);
      setMode('asli');
      go('chat');
    };

    const accountTabs = pendingAccounts.length > 1
      ? h('div', { className: 'approval-pop-tabs', role: 'tablist', ariaLabel: 'Akun menunggu persetujuan' },
        ...pendingAccounts.map((g) => h('button', {
          type: 'button',
          className: 'approval-pop-tab',
          role: 'tab',
          ariaSelected: String(g.account.id === acc.id),
          onclick: () => openApprovalPopover(g.account.id, g.requests[0].id, true),
        },
        h('span', { textContent: g.account.alias }),
        h('b', { textContent: String(g.requests.length) }))))
      : null;

    const pager = requests.length > 1
      ? h('div', { className: 'approval-pop-pager' },
        h('span', { textContent: `Permintaan ${reqIdx + 1} dari ${requests.length}` }),
        h('div', { className: 'approval-pop-pager-btns' },
          h('button', {
            type: 'button',
            ariaLabel: 'Permintaan sebelumnya',
            disabled: reqIdx === 0,
            onclick: () => openApprovalPopover(acc.id, requests[reqIdx - 1].id, false),
          }, '‹'),
          h('button', {
            type: 'button',
            ariaLabel: 'Permintaan berikutnya',
            disabled: reqIdx >= requests.length - 1,
            onclick: () => openApprovalPopover(acc.id, requests[reqIdx + 1].id, false),
          }, '›')))
      : null;

    const actionRow = req.actionable && req.buttons.length > 0
      ? h('div', { className: 'approval-pop-actions' },
        ...req.buttons.map((btnLabel, idx) => h('button', {
          type: 'button',
          className: classifyApprovalButton(btnLabel, idx),
          disabled: isSubmitting,
          textContent: isSubmitting ? 'Mengirim…' : btnLabel,
          onclick: () => submitApprovalDecision(acc.id, req, btnLabel),
        })))
      : h('div', { className: 'approval-pop-note', textContent: 'Tombol persetujuan langsung dari Muse tidak tersedia untuk permintaan ini. Buka Chat untuk meninjau dan merespons secara langsung.' });

    pop.replaceChildren(
      ...(accountTabs ? [accountTabs] : []),
      h('div', { className: 'approval-pop-head' },
        face(acc, f),
        h('div', { className: 'approval-pop-who' },
          h('h3', { textContent: acc.alias, title: acc.alias }),
          h('div', { className: 'approval-pop-meta' },
            h('span', { className: 'approval-pop-pill', textContent: 'Menunggu persetujuan' }),
            h('span', { textContent: formatApprovalTime(req.requestedAtMs) })),
        ),
        h('button', {
          type: 'button',
          className: 'bare office-detail-close',
          ariaLabel: 'Tutup popover persetujuan',
          title: 'Tutup',
          onclick: () => closeApprovalPopover(),
        }, icon('close')),
      ),
      ...(pager ? [pager] : []),
      h('div', { className: 'approval-pop-body' },
        h('strong', { textContent: req.title }),
        h('div', { className: 'approval-pop-facts' },
          h('span', { textContent: `Akun: ${acc.alias}` }),
          h('span', { textContent: `Target: ${req.source === 'inline' ? 'Tindakan langsung Muse' : 'Tinjauan latar Muse'}` }),
        ),
        req.detail ? h('p', { textContent: req.detail }) : h('p', { className: 'meta', textContent: 'Periksa konteks tindakan ini sebelum memberikan persetujuan. Persetujuan hanya berlaku untuk permintaan yang dipilih.' }),
      ),
      actionRow,
      h('div', { className: 'approval-pop-footer' },
        h('button', {
          type: 'button',
          className: (!req.actionable || !req.buttons.length) ? 'primary' : '',
          onclick: openChatContext,
        }, icon('chat'), 'Buka Chat'),
        h('button', {
          type: 'button',
          className: 'bare',
          onclick: () => {
            closeApprovalPopover();
            selectAgent(acc.id, false);
          },
        }, 'Detail agen'),
      ),
    );
    pop.hidden = false;
    positionApprovalPopover();
  }

  function statusLabel(status, acc) {
    if (status === 'approval') return 'Butuh persetujuan';
    if (status === 'working') return 'Sedang bekerja';
    if (status === 'completed') return 'Selesai menjawab';
    if (status === 'offline') {
      if (!acc?.logged_in) return waitingLogin.has(acc?.id) ? 'Menunggu login…' : 'Offline · Perlu login';
      return 'Istirahat · Kuota habis';
    }
    return 'Siap';
  }

  function renderHud() {
    const chars = OfficeCharacters.list();
    const total = state.accounts.length;
    const ready = chars.filter((c) => c.status === 'ready' || c.status === 'completed').length;
    const working = chars.filter((c) => c.status === 'working').length;
    const approvalTotal = getPendingApprovalAccounts().reduce((sum, g) => sum + g.requests.length, 0);

    $('office-stat-total').textContent = total;
    $('office-stat-ready').textContent = ready;
    $('office-stat-working').textContent = working;
    $('office-stat-approval').textContent = approvalTotal;
    const approvalWrap = $('office-stat-approval-wrap');
    approvalWrap.classList.toggle('has-items', approvalTotal > 0);
    approvalWrap.disabled = approvalTotal === 0;
    const zenAppBtn = $('office-zen-approval');
    if (zenAppBtn) {
      zenAppBtn.hidden = approvalTotal === 0;
      const lbl = $('office-zen-approval-label');
      if (lbl) lbl.textContent = approvalTotal > 1 ? `${approvalTotal} Persetujuan` : 'Persetujuan';
      if (zenMode && approvalTotal > 0) revealZenControls(false);
    }
    $('office-empty').hidden = total > 0;

    const refreshBtn = $('office-refresh');
    refreshBtn.disabled = !total || busy.size > 0;
    refreshBtn.classList.toggle('spinning', busy.size > 0);

    updateControlButtons();
  }

  let expanded = false;
  function updateControlButtons() {
    if (!renderer) return;
    const zoom = Math.round(renderer.getZoom() / renderer.getFitZoom() * 100);
    const tracking = Boolean(renderer.following());
    const signature = [zoom, tracking, !!selectedId, autonomousEnabled, officeAnimEnabled, motionAllowed(), (expanded || document.fullscreenElement === stageEl), zenMode].join(':');
    if (lastControls === signature) return;
    lastControls = signature;
    const follow = $('office-follow');
    follow.disabled = $('office-focus').disabled = !selectedId;
    follow.ariaPressed = String(tracking);
    follow.ariaLabel = follow.title = tracking ? 'Berhenti mengikuti agen' : 'Ikuti agen terpilih';
    $('office-zoom-label').textContent = `${zoom}%`;
    const animBtn = $('office-toggle-anim');
    const on = motionAllowed();
    animBtn.ariaPressed = String(!officeAnimEnabled);
    animBtn.title = on ? 'Matikan animasi kantor' : 'Nyalakan animasi kantor';
    animBtn.ariaLabel = animBtn.title;
    animBtn.replaceChildren(icon(on ? 'pause' : 'motion'));

    const autoBtn = $('office-toggle-auto');
    if (autoBtn) {
      autoBtn.ariaPressed = String(autonomousEnabled);
      autoBtn.title = autonomousEnabled ? 'Matikan aktivitas mandiri agen' : 'Nyalakan aktivitas mandiri agen';
      autoBtn.ariaLabel = autoBtn.title;
    }
    const autoCheck = $('office-autonomous');
    if (autoCheck && autoCheck.checked !== autonomousEnabled) {
      autoCheck.checked = autonomousEnabled;
    }

    const zenBtn = $('office-zen');
    if (zenBtn) {
      zenBtn.ariaPressed = String(zenMode);
      zenBtn.title = zenMode ? 'Keluar Zen Mode (Esc)' : 'Zen Mode (Z)';
      zenBtn.ariaLabel = zenBtn.title;
    }

    const fsBtn = $('office-fullscreen');
    const inFs = (expanded || document.fullscreenElement === stageEl);
    fsBtn.ariaPressed = String(inFs);
    fsBtn.title = inFs ? 'Keluar layar penuh' : 'Layar penuh';
    fsBtn.ariaLabel = fsBtn.title;
  }

  function revealZenControls(autoHide = true) {
    const bar = $('office-zen-exit');
    if (!bar || !zenMode) return;
    bar.hidden = false;
    bar.classList.add('visible');
    clearTimeout(zenHideTimer);
    const hasApproval = getPendingApprovalAccounts().length > 0;
    if (autoHide && !hasApproval) {
      zenHideTimer = setTimeout(() => {
        if (zenMode && getPendingApprovalAccounts().length === 0) {
          bar.classList.remove('visible');
        }
      }, 2400);
    }
  }

  function enterZenMode() {
    if (zenMode || !stageEl || !renderer || !map) return;
    const actPanel = $('office-activity-panel');
    const curZoom = renderer.getZoom?.() || 1;
    const fitZoom = renderer.getFitZoom?.() || 1;
    zenSavedState = {
      camera: renderer.getCamera?.() || null,
      wasFit: Math.abs(curZoom - fitZoom) < 0.015,
      followId: renderer.following?.() || null,
      selectedId,
      activityOpen: actPanel ? !actPanel.hidden : false,
    };
    zenMode = true;
    selectedId = null;
    renderer.follow(null);
    const detail = $('office-detail');
    if (detail) detail.hidden = true;
    document.body.classList.add('zen-mode');
    stageEl.classList.add('is-zen');
    revealZenControls(true);
    updateControlButtons();
    requestAnimationFrame(() => {
      if (!renderer || !map) return;
      renderer.resize();
      renderer.fitCamera(map, true);
      renderOnce(0);
    });
  }

  function exitZenMode() {
    if (!zenMode) return;
    zenMode = false;
    clearTimeout(zenHideTimer);
    document.body.classList.remove('zen-mode');
    stageEl?.classList.remove('is-zen');
    const bar = $('office-zen-exit');
    if (bar) {
      bar.classList.remove('visible');
      bar.hidden = true;
    }
    const saved = zenSavedState;
    zenSavedState = null;
    updateControlButtons();
    requestAnimationFrame(() => {
      if (!renderer || !map) return;
      renderer.resize();
      renderer.fitCamera(map, true);
      if (saved?.camera && !saved.wasFit) renderer.setCamera?.(saved.camera, map);
      if (saved?.selectedId && state.accounts.some((a) => a.id === saved.selectedId)) {
        selectedId = saved.selectedId;
        renderer.follow(saved.followId || null);
        renderRoster();
        renderDetailPanel();
      }
      updateControlButtons();
      renderOnce(0);
    });
  }

  function toggleZenMode() {
    if (zenMode) exitZenMode();
    else enterZenMode();
  }

  function updateDebugReadout(act) {
    const el = $('office-debug-readout');
    if (!el) return;
    if (!act) {
      el.textContent = 'Seret panggul (amber) / approach (biru) · Ctrl+Shift+D keluar';
      return;
    }
    const key = act.furnitureId || act.id;
    const hipStr = act.canSit && Number.isFinite(act.hipX) ? `hip[${Math.round(act.hipX)},${Math.round(act.hipY)}]` : 'stand';
    el.textContent = `${key} (${act.seatFacing || act.facing}) · ${hipStr} · app[${Math.round(act.approachX)},${Math.round(act.approachY)}]`;
  }

  function setDebugSeating(on) {
    debugSeating = Boolean(on);
    globalThis.__OFFICE_DEBUG__ = debugSeating;
    debugDrag = null;
    const bar = $('office-debug-bar');
    if (bar) bar.hidden = !debugSeating;
    updateDebugReadout(null);
    renderOnce(0);
  }

  function exportDebugCalibration() {
    if (!map) return '';
    const data = OfficeMap.saveCalibration(map);
    const json = JSON.stringify(data, null, 2);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(json).catch(() => {});
    }
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'office-v7-seats.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { /* abaikan di headless */ }
    toast('Koordinat furniture V7 disimpan & diekspor ke JSON.');
    return json;
  }

  function cycleDebugSeatTest() {
    if (!map) return null;
    const seats = (map.activities || []).filter((a) => a.canSit && Number.isFinite(a.hipX));
    const readyChars = OfficeCharacters.list().filter((c) => c.status === 'ready');
    if (!seats.length || !readyChars.length) {
      toast('Butuh minimal 1 agen berstatus Siap untuk uji kursi.');
      return null;
    }
    const seatObj = seats[debugCycleIndex % seats.length];
    debugCycleIndex += 1;
    debugSelectedId = seatObj.furnitureId || seatObj.id;
    const ch = readyChars[0];
    let seatClaim = null;
    if (typeof OfficeBehavior !== 'undefined') {
      OfficeBehavior.syncSeatIndex?.(map);
      OfficeBehavior.release(ch.id);
      if (!OfficeBehavior.reserve(ch.id, seatObj.id)) return null;
      seatClaim = OfficeBehavior.getSeatClaim?.(ch.id) || null;
    }
    ch.waypoints = [];
    ch.waypointIndex = 0;
    ch.path = [];
    ch.onStairs = false;
    ch.floorId = seatObj.floorId;
    ch.navX = seatObj.approachX;
    ch.navY = seatObj.approachY;
    ch.renderX = seatObj.hipX;
    ch.renderY = seatObj.hipY;
    ch.wx = seatObj.hipX;
    ch.wy = seatObj.hipY;
    ch.dir = seatObj.facing;
    ch.sitProgress = 1;
    ch.seatClaim = seatClaim;
    if (seatClaim && typeof OfficeSeating !== 'undefined') {
      OfficeSeating.getManager?.(map)?.beginSit?.(seatClaim, {
        id: ch.id,
        floor: seatObj.floorId === 'floor-2' ? 2 : 1,
        ready: true,
        x: ch.navX,
        y: ch.navY,
      });
    }
    ch.seatPhase = typeof OfficeSeating !== 'undefined' ? OfficeSeating.SEAT_PHASES.SEATED_ACTIVITY : 'SEATED_ACTIVITY';
    ch.seatTarget = {
      kind: 'activity',
      id: seatObj.id,
      furnitureId: seatObj.furnitureId || seatObj.id,
      furnitureType: seatObj.furnitureType,
      furnitureGroup: seatObj.furnitureGroup || null,
      floorId: seatObj.floorId,
      facing: seatObj.facing,
      seatFacing: seatObj.seatFacing,
      approachX: seatObj.approachX,
      approachY: seatObj.approachY,
      exitX: seatObj.exitX,
      exitY: seatObj.exitY,
      hipX: seatObj.hipX,
      hipY: seatObj.hipY,
      seatX: seatObj.hipX,
      seatY: seatObj.hipY,
      backX: seatObj.backX ?? null,
      backY: seatObj.backY ?? null,
      backW: seatObj.backW ?? null,
      backH: seatObj.backH ?? null,
      chairFloor: seatObj.chairFloor,
      chairForeground: Boolean(seatObj.chairForeground),
      clipSeated: Boolean(seatObj.clipSeated),
    };
    ch.animState = OfficeCharacters.STATES.SEATED_IDLE;
    ch.idlePlan = { kind: 'object', activityType: seatObj.activityType, object: seatObj, seatClaim, durationSec: 60 };
    ch.activityTimer = 60;
    ch.v6Clip = null;
    ch.v7Clip = seatObj.seatFacing === 'back'
      ? (seatObj.activityType === 'bar_coffee' ? 'barCoffee' : seatObj.activityType === 'play_console' ? 'controller' : 'watchTV')
      : (seatObj.seatFacing === 'left' || seatObj.seatFacing === 'right')
        ? 'loungeSide'
        : 'loungeFront';
    ch.v7Flip = seatObj.seatFacing === 'left';
    ch.v7ElapsedMs = 0;
    OfficeSprites.ensureV7Pages?.(ch.spriteId);
    renderer.focusCharacter(ch, map, !motionAllowed(), true);
    updateDebugReadout(seatObj);
    renderOnce(0);
    return seatObj;
  }

  function renderRoster() {
    const roster = $('office-roster');
    const chars = OfficeCharacters.list();
    roster.replaceChildren(...chars.map((ch) => h('button', {
      type: 'button',
      className: 'office-roster-chip',
      ariaPressed: String(ch.id === selectedId),
      title: `${ch.alias} · ${statusLabel(ch.status, state.accounts.find((a) => a.id === ch.id))}`,
      onclick: () => selectAgent(ch.id, true),
    },
    h('span', { className: `dot ${ch.status}`, ariaHidden: 'true' }),
    h('span', { textContent: ch.alias }))));
  }

  function selectAgent(id, focus = true, zoomIn = false) {
    if (id) closeApprovalPopover();
    selectedId = id;
    renderer.follow(id && OfficeEnvironment.prefs.follow ? id : null);
    const ch = id ? OfficeCharacters.get(id) : null;
    if (ch && focus && renderer && map) {
      renderer.focusCharacter(ch, map, !motionAllowed(), zoomIn);
    }
    renderRoster();
    renderDetailPanel();
    renderOnce(0);
  }

  function renderDetailPanel() {
    const panel = $('office-detail');
    const acc = selectedId ? state.accounts.find((a) => a.id === selectedId) : null;
    const ch = selectedId ? OfficeCharacters.get(selectedId) : null;
    if (!acc || !ch) {
      panel.hidden = true;
      return;
    }

    const f = acc.logged_in ? fuel(acc.quota) : null;
    const seen = acc.logged_in ? glance[acc.id] : null;
    const request = seen?.approvals?.[0] || null;
    const liveStatus = typeof AgentStatus !== 'undefined' ? AgentStatus.getStatus(acc.id) : null;
    const writing = Boolean(seen?.working && !request);
    const lastText = request?.title || seen?.activeTask || seen?.last || '';
    const quotaPct = f ? Math.max(0, Math.min(100, f.left)) : null;
    const quotaText = f ? `${f.left}%` : '—';
    const planText = f ? (f.extra ? 'Kuota tambahan' : (acc.quota?.plan_label || 'Paket standar')) : (acc.logged_in ? 'Belum terbaca' : 'Belum login');
    const resetText = acc.quota?.reset_text || (acc.logged_in ? 'Reset belum terbaca' : 'Perlu login');
    const roleText = typeof AgentProfiles !== 'undefined' ? AgentProfiles.roleLabel(acc) : 'Agen Muse';
    const profileObj = typeof AgentProfiles !== 'undefined' ? AgentProfiles.get(acc) : null;
    const portraitUrl = typeof OfficeSprites !== 'undefined' ? OfficeSprites.getPortraitUrl(ch.spriteId) : '';

    const openMuse = () => {
      if (!acc.logged_in) {
        guard(login)(acc.id);
        return;
      }
      select(acc.id, false);
      setMode('asli');
      go('chat');
    };

    const openChat = () => {
      select(acc.id, false);
      setMode('teks');
      go('chat');
    };

    const approvalButtons = request
      ? (request.actionable && request.buttons.length > 0
        ? h('div', { className: 'office-approval-actions' }, ...request.buttons.map((label, i) => {
          const busyKey = `${acc.id}:${request.id}`;
          const isBusy = submittingApprovals.has(busyKey);
          return h('button', {
            type: 'button',
            className: classifyApprovalButton(label, i),
            disabled: isBusy,
            textContent: isBusy ? 'Mengirim…' : label,
            onclick: () => submitApprovalDecision(acc.id, request, label),
          });
        }))
        : h('div', { className: 'office-approval-actions' }, h('button', {
          type: 'button',
          className: 'primary',
          textContent: 'Tinjau di Chat',
          onclick: openMuse,
        })))
      : writing
        ? h('div', { className: 'office-approval-actions' }, h('button', {
          type: 'button',
          textContent: 'Hentikan balasan',
          onclick: guard(async () => {
            await stopReply(acc.id);
            AgentStatus?.markTaskCancelled?.(acc.id, acc.alias);
            loadGlance();
          }),
        }))
        : null;

    const activityInfo = OfficeCharacters.describeActivity(ch, map);
    const actElapsed = ch.activityStartedAtMs && typeof AgentStatus !== 'undefined'
      ? AgentStatus.formatDuration(Date.now() - ch.activityStartedAtMs)
      : '';
    const workDuration = liveStatus?.startedAtMs && typeof AgentStatus !== 'undefined'
      ? AgentStatus.formatDuration(Date.now() - liveStatus.startedAtMs)
      : '';
    const recentEvents = typeof AgentStatus !== 'undefined' ? AgentStatus.getRecentForAccount(acc.id, 5) : [];
    const trackingThis = renderer?.following?.() === acc.id;
    lastDetailActivityText = `${activityInfo.text}|${activityInfo.zone}`;

    const activeTaskBlock = (writing || request || liveStatus?.state === 'queued')
      ? h('div', { className: `office-detail-activity${request ? ' is-approval' : ''}` },
        h('div', { className: 'preview-label' },
          icon(request ? 'shield' : 'activity'),
          request ? 'Menunggu persetujuan' : 'Tugas aktif',
          writing ? dots() : null,
        ),
        h('p', { className: 'office-task-title', textContent: lastText || 'Menjalankan tugas di Muse…', title: lastText || '' }),
        h('div', { className: 'office-task-meta' },
          liveStatus?.startedAtMs ? h('span', { textContent: `Mulai ${AgentStatus.formatClock(liveStatus.startedAtMs)}` }) : null,
          workDuration ? h('span', { textContent: `Durasi ${workDuration}` }) : null,
          seen?.source ? h('span', { textContent: `Tahap: ${seen.source === 'workspace' ? 'Diproses Muse' : 'Aktif'}` }) : null,
        ),
        approvalButtons,
        h('button', { type: 'button', className: 'chip-mini', textContent: 'Lihat detail di Chat', onclick: openChat }),
      )
      : (lastText
        ? h('div', { className: 'office-detail-activity' },
          h('div', { className: 'preview-label' }, icon('chat'), 'Percakapan terakhir'),
          h('p', { textContent: lastText, title: lastText }),
        )
        : null);

    panel.replaceChildren(
      // HEADER
      h('div', { className: 'office-detail-head' },
        portraitUrl
          ? h('span', { className: 'office-pixel-avatar', style: profileObj?.color ? `--agent-accent:${profileObj.color}` : '' },
            h('img', { src: portraitUrl, alt: acc.alias }))
          : face(acc, f),
        h('div', { className: 'office-detail-title' },
          h('h3', { textContent: acc.alias, title: acc.alias }),
          h('span', { className: 'office-detail-role', textContent: roleText }),
          h('span', { className: `office-detail-badge ${ch.status}`, textContent: `${liveStatus?.stale ? 'Memperbarui · ' : ''}${statusLabel(ch.status, acc)} · ${activityInfo.zone}` }),
        ),
        h('button', {
          type: 'button',
          className: 'bare office-detail-close',
          ariaLabel: 'Personalisasi agen',
          title: 'Personalisasi agen',
          onclick: () => AgentProfiles?.openModal?.(acc.id, 'profil'),
        }, icon('settings')),
        h('button', {
          type: 'button',
          className: 'bare office-detail-close',
          ariaLabel: 'Tutup detail agen',
          title: 'Tutup',
          onclick: () => selectAgent(null, false),
        }, icon('close')),
      ),

      // CURRENT ACTIVITY
      h('div', { className: 'office-detail-live-activity', id: 'office-detail-live-activity' },
        icon(writing ? 'activity' : 'coffee'),
        h('div', { className: 'office-live-copy' },
          h('strong', { id: 'office-live-text', textContent: activityInfo.text }),
          h('small', {
            id: 'office-live-zone',
            textContent: [activityInfo.zone, actElapsed && `Durasi ${actElapsed}`, activityInfo.mode === 'autonomous' ? 'Visual kantor' : `Status: ${liveStatus?.label || statusLabel(ch.status, acc)}`].filter(Boolean).join(' · '),
          }),
        ),
      ),

      // ACTIVE TASK (no fake progress)
      activeTaskBlock,

      // QUOTA & CONNECTION
      h('div', { className: 'office-detail-quota' },
        h('div', { className: 'office-quota-head' },
          h('span', { textContent: 'Sisa kuota' }),
          h('strong', { textContent: quotaText }),
        ),
        h('div', { className: 'quota-bar', role: 'progressbar', ariaValueNow: String(quotaPct ?? 0), ariaValueMin: '0', ariaValueMax: '100' },
          h('span', { className: quotaPct !== null && quotaPct <= 20 ? 'low' : '', style: `width:${quotaPct ?? 0}%` }),
        ),
        h('div', { className: 'office-quota-foot' },
          h('small', { textContent: `${planText} · ${resetText}` }),
          networkChip(acc),
        ),
      ),

      // RECENT ACTIVITY (max 5 real events)
      h('div', { className: 'office-detail-recent' },
        h('div', { className: 'office-recent-head' },
          h('span', { textContent: 'Aktivitas terbaru' }),
          h('button', {
            type: 'button', className: 'bare', textContent: 'Lihat riwayat',
            onclick: () => AgentStatus?.openActivityForAgent?.(acc.id),
          }),
        ),
        recentEvents.length
          ? h('ul', { className: 'office-recent-list' }, ...recentEvents.map((ev) => h('li', {},
            h('span', { textContent: ev.title }),
            h('time', { textContent: AgentStatus.formatClock(ev.ts) }),
          )))
          : h('p', { className: 'meta', textContent: 'Belum ada riwayat pekerjaan tercatat.' }),
      ),

      // QUICK ACTIONS
      h('div', { className: 'office-detail-actions' },
        h('button', {
          type: 'button',
          className: 'primary',
          onclick: () => {
            if (typeof CommandBar !== 'undefined') CommandBar.targetAgent(acc.id);
            else openChat();
          },
        }, icon('send'), 'Berikan tugas'),
        h('button', { type: 'button', onclick: openChat }, icon('chat'), 'Chat'),
        h('button', { type: 'button', onclick: openMuse }, icon('screen'), acc.logged_in ? 'Muse' : 'Login'),
      ),

      h('div', { className: 'office-detail-subactions' },
        h('button', {
          type: 'button',
          onclick: () => renderer && map && renderer.focusCharacter(ch, map, !motionAllowed(), true),
        }, icon('focus'), 'Fokus'),
        h('button', {
          type: 'button',
          ariaPressed: String(trackingThis),
          onclick: () => {
            if (!renderer || !map) return;
            if (renderer.following() === acc.id) renderer.follow(null);
            else {
              renderer.focusCharacter(ch, map, !motionAllowed(), true);
              renderer.follow(acc.id);
            }
            renderDetailPanel();
            renderOnce(0);
          },
        }, icon('follow'), trackingThis ? 'Berhenti ikuti' : 'Ikuti'),
        h('button', {
          type: 'button',
          onclick: () => AgentProfiles?.openModal?.(acc.id, 'profil'),
        }, icon('palette'), 'Personalisasi'),
        h('button', {
          type: 'button',
          onclick: () => AgentStatus?.openActivityForAgent?.(acc.id),
        }, icon('activity'), 'Riwayat'),
      ),
    );
    panel.hidden = false;
  }

  // --- Reusable V3 8-Character Picker Widget (Full-Body Master Preview + 8 Runtime Avatars) ---
  function createCharacterPicker(account, opts = {}) {
    let picked = OfficeCharacters.getSpriteId(account);
    const chars = OfficeSprites.listCharacters();

    const masterImg = h('img', {
      className: 'char-v3-master',
      alt: '',
      decoding: 'async',
    });
    const styleTitle = h('strong', {});
    const styleSub = h('span', { className: 'meta' });
    const grid = h('div', {
      className: 'char-v3-grid',
      role: 'radiogroup',
      ariaLabel: 'Pilih karakter Virtual AI Office',
    });

    function refreshPicker() {
      const meta = OfficeSprites.getCharacterMeta(picked);
      const displayName = meta.name.charAt(0).toUpperCase() + meta.name.slice(1);
      masterImg.src = OfficeSprites.getPortraitUrl(meta.id);
      masterImg.alt = `Pratinjau karakter ${displayName}`;
      styleTitle.textContent = displayName;
      styleSub.textContent = `Gaya ${meta.suggestedRole} · Aset V4`;

      grid.replaceChildren(...chars.map((item) => {
        const label = item.name.charAt(0).toUpperCase() + item.name.slice(1);
        const active = item.id === picked;
        return h('button', {
          type: 'button',
          className: 'char-v3-option',
          role: 'radio',
          ariaChecked: String(active),
          title: `${label} (${item.suggestedRole})`,
          onclick: () => {
            picked = item.id;
            refreshPicker();
            opts.onChange?.(picked);
          },
        },
        h('span', { className: 'char-v3-thumb' },
          h('img', { src: OfficeSprites.getPortraitUrl(item.id), alt: label, decoding: 'async' })),
        h('span', { className: 'char-v3-name', textContent: label }));
      }));
    }

    refreshPicker();

    const node = h('div', { className: `char-v3-picker${opts.compact ? ' compact' : ''}` },
      h('div', { className: 'char-v3-preview' },
        h('div', { className: 'char-v3-stage' }, masterImg),
        h('div', { className: 'char-v3-meta' },
          styleTitle,
          styleSub,
          h('p', { className: 'meta', textContent: `Terhubung ke akun ${account.alias}. Pilihan disimpan permanen.` }),
        ),
      ),
      grid,
    );

    return {
      node,
      getValue: () => picked,
    };
  }

  function openCharacterPicker(acc) {
    const picker = createCharacterPicker(acc);
    ask({
      title: `Pilih karakter · ${acc.alias}`,
      ok: 'Simpan karakter',
      body: [picker.node],
      submit: async () => {
        await OfficeCharacters.saveSpriteId(acc.id, picker.getValue());
        renderOnce(0);
        toast(`Karakter ${acc.alias} diperbarui.`);
      },
    });
  }

  // --- Loop & Rendering ---
  function renderOnce(dt = 0) {
    if (!renderer || !map || !isOfficeVisible()) return;
    OfficeCharacters.update(
      dt,
      map,
      motionAllowed(),
      state.accounts,
      glance,
      unreadAccounts,
      busy,
      waitingLogin,
      autonomousEnabled,
    );
    const characters = OfficeCharacters.list();
    const envFrame = typeof OfficeEnvironment.frame === 'function' ? OfficeEnvironment.frame(motionAllowed()) : null;
    if (typeof OfficePet !== 'undefined') {
      OfficePet.update(dt, map, characters, envFrame);
    }
    const now = performance.now();
    if (OfficeEnvironment.prefs.audio && envFrame && now - lastAudio >= 250) {
      lastAudio = now;
      OfficeAudio.update(characters, envFrame);
    }
    renderer.render(map, characters, {
      dt,
      motionEnabled: motionAllowed(),
      selectedId,
      hoveredId,
      hoveredApprovalId,
      activeApprovalId: approvalPopover?.accountId || null,
      unreadMap: unreadAccounts,
      zenMode,
      debugSeating,
      debugSelectedId,
    });
    if (approvalPopover) positionApprovalPopover();
    if (selectedId) {
      const sel = OfficeCharacters.get(selectedId);
      if (sel) {
        const info = OfficeCharacters.describeActivity(sel, map);
        const key = `${info.text}|${info.zone}`;
        if (key !== lastDetailActivityText) {
          lastDetailActivityText = key;
          const textEl = $('office-live-text');
          const zoneEl = $('office-live-zone');
          if (textEl) textEl.textContent = info.text;
          if (zoneEl) zoneEl.textContent = `${info.zone}${info.mode === 'autonomous' ? ' · Aktivitas mandiri visual' : ''}`;
        }
      }
    }
    updateControlButtons();
  }

  function tick(ts) {
    rafId = 0;
    if (!isOfficeVisible()) return;
    const quality = OfficeEnvironment.prefs.quality;
    const frameBudget = 1000 / (quality === 'low' ? 24 : 60);
    if (lastTs && ts - lastTs < frameBudget - .85) {
      rafId = requestAnimationFrame(tick);
      return;
    }
    const dt = lastTs ? Math.min(0.1, Math.max(0, (ts - lastTs) / 1000)) : 0.016;
    lastTs = ts;
    renderOnce(dt);
    if (motionAllowed()) {
      rafId = requestAnimationFrame(tick);
    }
  }

  // Independent of requestAnimationFrame: static/reduced-motion views still track the device.
  function syncClock() {
    clearTimeout(clockTimer);
    if (document.hidden) return;
    const now = new Date();
    OfficeEnvironment.sync(now);
    OfficeControls.refresh();
    if (!motionAllowed()) renderOnce(0);
    if (isOfficeVisible() && OfficeEnvironment.prefs.audio && !motionAllowed()) {
      OfficeAudio.update(OfficeCharacters.list(), OfficeEnvironment.frame(false));
    }
    clockTimer = setTimeout(syncClock, 15000 - now.getTime() % 15000);
  }

  function startLoop() {
    if (!isOfficeVisible()) return;
    ensureMap();
    renderer.resize();
    if (motionAllowed()) {
      if (!rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(tick);
      }
    } else {
      stopLoop(false);
      renderOnce(0);
    }
  }

  function stopLoop(silence = true) {
    if (silence) OfficeAudio.suspend();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTs = 0;
  }

  // --- Pointer, Wheel & Controls ---
  function bindEvents() {
    canvasEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (debugSeating && map && renderer.hitTestDebugHandle) {
        const handle = renderer.hitTestDebugHandle(e.clientX, e.clientY, map);
        if (handle) {
          debugDrag = handle;
          debugSelectedId = handle.act.furnitureId || handle.act.id;
          updateDebugReadout(handle.act);
          canvasEl.setPointerCapture(e.pointerId);
          renderOnce(0);
          return;
        }
      }
      mouseClicks = 0;
      dragging = true;
      moved = false;
      dragStartX = lastPtrX = e.clientX;
      dragStartY = lastPtrY = e.clientY;
      canvasEl.setPointerCapture(e.pointerId);
    });

    canvasEl.addEventListener('pointermove', (e) => {
      if (debugDrag && map) {
        const pt = renderer.screenToWorld(e.clientX, e.clientY);
        const nx = Math.max(20, Math.min(map.pixelW - 20, Math.round(pt.wx)));
        const ny = Math.max(20, Math.min(map.pixelH - 20, Math.round(pt.wy)));
        const act = debugDrag.act;
        if (debugDrag.kind === 'hip') {
          act.hipX = act.seatX = nx;
          act.hipY = act.seatY = ny;
          if (act.hipAnchor) { act.hipAnchor.x = nx; act.hipAnchor.y = ny; }
          if (act.seatAnchor) { act.seatAnchor.x = nx; act.seatAnchor.y = ny; }
          for (const ch of OfficeCharacters.list()) {
            if (ch.seatTarget?.id === act.id) {
              ch.seatTarget.hipX = ch.seatTarget.seatX = nx;
              ch.seatTarget.hipY = ch.seatTarget.seatY = ny;
              ch.wx = nx;
              ch.wy = ny;
            }
          }
        } else {
          act.approachX = act.exitX = nx;
          act.approachY = act.exitY = ny;
          const cell = OfficeMap.worldToCell(nx, ny, map.cell);
          act.approachCellX = act.exitCellX = cell.x;
          act.approachCellY = act.exitCellY = cell.y;
          if (act.approachPoint) { act.approachPoint.x = nx; act.approachPoint.y = ny; }
          if (act.exitPoint) { act.exitPoint.x = nx; act.exitPoint.y = ny; }
        }
        updateDebugReadout(act);
        renderOnce(0);
        return;
      }
      if (dragging) {
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;
        if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 4) {
          moved = true;
          canvasEl.classList.add('dragging');
        }
        if (moved && map) {
          if (renderer.following()) renderer.follow(null);
          renderer.panBy(dx, dy, map);
          if (!motionAllowed()) renderOnce(0);
        }
        return;
      }
      const hitBadge = renderer.hitTestApproval(e.clientX, e.clientY);
      const nextApprovalHover = hitBadge ? hitBadge.id : null;
      const hit = hitBadge || renderer.hitTest(e.clientX, e.clientY, OfficeCharacters.list(), map);
      const nextHover = hit ? hit.id : null;
      const worldPt = !hit && renderer.screenToWorld ? renderer.screenToWorld(e.clientX, e.clientY) : null;
      const catHover = Boolean(worldPt && typeof OfficePet !== 'undefined' && OfficePet.hitTest?.(worldPt.wx, worldPt.wy));
      if (zenMode) revealZenControls(true);
      if (nextHover !== hoveredId || nextApprovalHover !== hoveredApprovalId || catHover !== canvasEl.classList.contains('cat-hover')) {
        hoveredId = nextHover;
        hoveredApprovalId = nextApprovalHover;
        canvasEl.classList.toggle('cat-hover', catHover);
        canvasEl.classList.toggle('pointing', Boolean(hoveredId || hoveredApprovalId || catHover));
        if (!motionAllowed()) renderOnce(0);
      }
    });

    let lastTap = null;
    let mouseClicks = 0;
    canvasEl.addEventListener('mousedown', e => { mouseClicks = e.detail; });
    const endDrag = (e) => {
      if (debugDrag) {
        if (map) OfficeMap.saveCalibration(map);
        debugDrag = null;
        return;
      }
      if (!dragging) return;
      dragging = false;
      canvasEl.classList.remove('dragging');
      const previous = lastTap;
      lastTap = null;
      if (!moved) {
        const hitBadge = renderer.hitTestApproval(e.clientX, e.clientY);
        if (hitBadge) {
          openApprovalPopover(hitBadge.id, null, false);
          return;
        }
        const hit = renderer.hitTest(e.clientX, e.clientY, OfficeCharacters.list(), map);
        if (hit) {
          const twice = mouseClicks === 2 || previous?.id === hit.id && e.timeStamp - previous.time < 450 &&
            Math.hypot(e.clientX - previous.x, e.clientY - previous.y) < 12;
          if (!twice) lastTap = { id:hit.id, time:e.timeStamp, x:e.clientX, y:e.clientY };
          if (typeof OfficeAudio !== 'undefined') OfficeAudio.playInteract?.();
          selectAgent(hit.id, twice, twice);
          if (twice) {
            renderer.follow(hit.id);
            renderOnce(0);
          }
        } else {
          const worldPt = renderer.screenToWorld?.(e.clientX, e.clientY);
          if (worldPt && typeof OfficePet !== 'undefined' && OfficePet.hitTest?.(worldPt.wx, worldPt.wy)) {
            OfficePet.onClick?.();
            if (!motionAllowed()) renderOnce(0);
            return;
          }
          closeApprovalPopover();
          selectAgent(null, false);
        }
      }
    };
    canvasEl.addEventListener('pointerup', endDrag);
    // Native click counts respect the system double-click interval, also on assistive input.
    const nativeDoubleClick = e => {
      if (moved || !map || !selectedId || renderer.following() === selectedId) return;
      if (renderer.hitTestApproval(e.clientX, e.clientY)) return;
      const hit = renderer.hitTest(e.clientX, e.clientY, OfficeCharacters.list(), map);
      if (hit?.id !== selectedId) return;
      lastTap = null;
      selectAgent(selectedId, true, true);
      renderer.follow(selectedId);
      renderOnce(0);
    };
    canvasEl.addEventListener('click', e => { if (e.detail === 2) nativeDoubleClick(e); });
    canvasEl.addEventListener('dblclick', nativeDoubleClick);
    $('office-focus').onclick = () => {
      if (selectedId) selectAgent(selectedId, true, true);
    };
    $('office-follow').onclick = () => {
      if (!selectedId) return;
      if (renderer.following()) renderer.follow(null);
      else {
        selectAgent(selectedId, true, true);
        renderer.follow(selectedId);
      }
      renderOnce(0);
    };
    canvasEl.addEventListener('pointercancel', () => {
      dragging = false;
      canvasEl.classList.remove('dragging');
    });

    canvasEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!map) return;
      const rect = canvasEl.getBoundingClientRect();
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      renderer.setZoom(renderer.getZoom() * factor, map, e.clientX - rect.left, e.clientY - rect.top);
      updateControlButtons();
      if (!motionAllowed()) renderOnce(0);
    }, { passive: false });

    $('office-zoom-in').onclick = () => {
      if (!map) return;
      renderer.setZoom(renderer.getZoom() * 1.22, map);
      updateControlButtons();
      if (!motionAllowed()) renderOnce(0);
    };
    $('office-zoom-out').onclick = () => {
      if (!map) return;
      renderer.setZoom(renderer.getZoom() / 1.22, map);
      updateControlButtons();
      if (!motionAllowed()) renderOnce(0);
    };
    $('office-reset-cam').onclick = () => {
      if (!map) return;
      renderer.follow(null);
      renderer.fitCamera(map, !motionAllowed());
      updateControlButtons();
      if (!motionAllowed()) renderOnce(0);
    };
    $('office-toggle-auto').onclick = () => {
      OfficeEnvironment.set({ autonomous: !autonomousEnabled });
      updateControlButtons();
      renderOnce(0);
      toast(autonomousEnabled ? 'Aktivitas mandiri agen dinyalakan.' : 'Aktivitas mandiri agen dimatikan.');
    };
    $('office-toggle-anim').onclick = () => {
      officeAnimEnabled = !officeAnimEnabled;
      localStorage.setItem(ANIM_KEY, officeAnimEnabled ? 'on' : 'off');
      updateControlButtons();
      startLoop();
      toast(officeAnimEnabled ? 'Animasi kantor dinyalakan.' : 'Animasi kantor dimatikan.');
    };
    function resizeStage() {
      updateControlButtons();
      if (renderer && map) {
        renderer.resize();
        renderer.fitCamera(map, true);
        renderOnce(0);
      }
    }
    function exitExpanded() {
      stageEl.hidePopover();
      stageEl.removeAttribute('popover');
      expanded = false;
      resizeStage();
    }
    $('office-fullscreen').onclick = async () => {
      if (expanded) return exitExpanded();
      if (document.fullscreenElement === stageEl) return document.exitFullscreen();
      try {
        await stageEl.requestFullscreen();
      } catch {
        // WebViews and embedded browsers may deny native fullscreen. Use the viewport instead.
        if (!stageEl.showPopover) return toast('Layar penuh tidak tersedia di browser ini.');
        stageEl.popover = 'manual';
        stageEl.showPopover();
        expanded = true;
        resizeStage();
      }
    };
    document.addEventListener('fullscreenchange', resizeStage);

    $('office-stat-approval-wrap').onclick = () => {
      const pending = getPendingApprovalAccounts();
      if (!pending.length) return;
      if (approvalPopover && pending.length > 1) {
        const idx = pending.findIndex((g) => g.account.id === approvalPopover.accountId);
        const next = pending[(idx + 1) % pending.length];
        openApprovalPopover(next.account.id, next.requests[0].id, true);
      } else {
        openApprovalPopover(pending[0].account.id, pending[0].requests[0].id, true);
      }
    };

    $('office-zen').onclick = () => toggleZenMode();
    $('office-zen-leave').onclick = () => exitZenMode();
    $('office-zen-fs').onclick = () => $('office-fullscreen').click();
    $('office-zen-approval').onclick = () => $('office-stat-approval-wrap').click();
    stageEl.addEventListener('touchstart', () => { if (zenMode) revealZenControls(true); }, { passive: true });

    if ($('office-debug-cycle')) $('office-debug-cycle').onclick = () => cycleDebugSeatTest();
    if ($('office-debug-export')) $('office-debug-export').onclick = () => exportDebugCalibration();
    if ($('office-debug-reset')) $('office-debug-reset').onclick = () => {
      OfficeMap.resetCalibration();
      map = OfficeMap.build();
      updateDebugReadout(null);
      renderOnce(0);
      toast('Kalibrasi furniture dikembalikan ke default.');
    };
    if ($('office-debug-close')) $('office-debug-close').onclick = () => setDebugSeating(false);
    if ($('office-open-debug')) $('office-open-debug').onclick = () => {
      if (typeof go === 'function') go('beranda');
      setDebugSeating(true);
    };

    $('office-add-account').onclick = () => $('add-account').click();
    $('office-empty-add').onclick = () => $('add-account').click();
    $('office-refresh').onclick = () => $('refresh-all').click();

    document.addEventListener('keydown', (e) => {
      if (document.body.dataset.tab !== 'beranda' || $('dialog')?.open) return;
      const t = e.target;
      const inEditable = Boolean(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable));
      if (e.ctrlKey && e.shiftKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        setDebugSeating(!debugSeating);
        return;
      }
      if ((e.key === 'z' || e.key === 'Z') && !inEditable && !e.ctrlKey && !e.altKey && !e.metaKey && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        toggleZenMode();
        return;
      }
      if (e.key === 'Escape') {
        if (approvalPopover) closeApprovalPopover();
        else if (debugSeating) setDebugSeating(false);
        else if (zenMode) exitZenMode();
        else if (expanded) exitExpanded();
        else if (selectedId) selectAgent(null, false);
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        if (!renderer || !map || !isOfficeVisible()) return;
        renderer.resize();
        renderOnce(0);
      }).observe(stageEl);
    }
    const resume = () => {
      syncClock();
      if (isOfficeVisible()) startLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', resume);
    document.addEventListener('resume', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('focus', syncClock);
    window.addEventListener('pagehide', () => { clearTimeout(clockTimer); stopLoop(); });
  }

  function init() {
    if (renderer) return;
    stageEl = $('office-stage');
    canvasEl = $('office-canvas');
    if (!stageEl || !canvasEl) return;
    renderer = OfficeRenderer.create(canvasEl);
    ensureMap();
    OfficeSprites.onAssetLoad(() => renderOnce(0));
    OfficeSprites.initAssets();
    if (typeof OfficeGlass !== 'undefined') {
      OfficeGlass.ensureInit();
      OfficeGlass.onAssetLoad(() => renderOnce(0));
      OfficeGlass.preloadLayers();
    }
    OfficeControls.init();
    if (typeof AgentStatus !== 'undefined') AgentStatus.initUI();
    if (typeof CommandBar !== 'undefined') CommandBar.init();
    OfficeEnvironment.subscribe((prefs, old) => {
      autonomousEnabled = prefs.autonomous;
      if (prefs.follow !== old.follow) renderer.follow(prefs.follow ? selectedId : null);
      OfficeAudio.configure(prefs);
      if (!isOfficeVisible()) OfficeAudio.suspend();
      lastAudio = -Infinity;
      OfficeControls.refresh();
      updateControlButtons();
      renderOnce(0);
    });
    bindEvents();
    syncClock();
    syncData();
    startLoop();
  }

  function onTabChange(tab) {
    if (tab === 'beranda') {
      syncData();
      if (typeof loadGlance === 'function') loadGlance();
      startLoop();
    } else {
      if (zenMode) exitZenMode();
      stopLoop();
    }
  }

  function onPrefsChange() {
    autonomousEnabled = OfficeEnvironment.prefs.autonomous;
    updateControlButtons();
    startLoop();
  }

  return {
    init,
    syncData,
    onTabChange,
    onPrefsChange,
    selectAgent,
    focusAgent: (id, zoomIn = true) => selectAgent(id, true, zoomIn),
    openApprovalFor: (accountId, requestId = null) => openApprovalPopover(accountId, requestId, true),
    getSelectedId: () => selectedId,
    enterZenMode,
    exitZenMode,
    toggleZenMode,
    isZenMode: () => zenMode,
    setDebugSeating,
    isDebugSeating: () => debugSeating,
    exportDebugCalibration,
    cycleDebugSeatTest,
    createCharacterPicker,
    openCharacterPicker,
  };
})();

window.syncOffice = () => VirtualOffice.syncData();
window.onOfficeTabChange = (tab) => VirtualOffice.onTabChange(tab);
window.onOfficePrefsChange = () => VirtualOffice.onPrefsChange();
