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
      top = Math.max(66, Math.min(stageRect.height - popH - 64, anchor.y - 24));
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
        req.detail ? h('p', { textContent: req.detail }) : null,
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
    const signature = [zoom, tracking, !!selectedId, autonomousEnabled, officeAnimEnabled, motionAllowed(), (expanded || document.fullscreenElement === stageEl)].join(':');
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

    const fsBtn = $('office-fullscreen');
    const inFs = (expanded || document.fullscreenElement === stageEl);
    fsBtn.ariaPressed = String(inFs);
    fsBtn.title = inFs ? 'Keluar layar penuh' : 'Layar penuh';
    fsBtn.ariaLabel = fsBtn.title;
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
    const writing = Boolean(seen?.working && !request);
    const lastText = request?.title || seen?.activeTask || seen?.last || '';
    const quotaText = f ? `${f.left}%` : '—';
    const quotaSub = f
      ? [f.extra ? 'Kuota tambahan' : (acc.quota?.plan_label || 'Sisa kuota'), acc.quota?.reset_text].filter(Boolean).join(' · ')
      : acc.logged_in ? 'Kuota belum terbaca' : 'Belum login';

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
            loadGlance();
          }),
        }))
        : null;

    const activityInfo = OfficeCharacters.describeActivity(ch, map);
    lastDetailActivityText = `${activityInfo.text}|${activityInfo.zone}`;

    panel.replaceChildren(
      h('div', { className: 'office-detail-head' },
        face(acc, f),
        h('div', { className: 'office-detail-title' },
          h('h3', { textContent: acc.alias, title: acc.alias }),
          h('span', { className: `office-detail-badge ${ch.status}`, textContent: statusLabel(ch.status, acc) }),
        ),
        h('button', {
          type: 'button',
          className: 'bare office-detail-close',
          ariaLabel: 'Fokus kamera ke karakter',
          title: 'Fokus ke karakter',
          onclick: () => renderer && map && renderer.focusCharacter(ch, map, !motionAllowed(), true),
        }, icon('zoomIn')),
        h('button', {
          type: 'button',
          className: 'bare office-detail-close',
          ariaLabel: 'Tutup detail agen',
          title: 'Tutup',
          onclick: () => selectAgent(null, false),
        }, icon('close')),
      ),

      h('div', { className: 'office-detail-live-activity', id: 'office-detail-live-activity' },
        icon('coffee'),
        h('div', { className: 'office-live-copy' },
          h('strong', { id: 'office-live-text', textContent: activityInfo.text }),
          h('small', { id: 'office-live-zone', textContent: `${activityInfo.zone}${activityInfo.mode === 'autonomous' ? ' · Aktivitas mandiri visual' : ''}` }),
        ),
      ),

      h('div', { className: 'office-detail-metrics' },
        h('div', { className: 'office-metric' },
          h('span', { textContent: 'Sisa kuota' }),
          h('strong', { textContent: quotaText }),
          h('small', { textContent: quotaSub, title: quotaSub }),
        ),
        h('div', { className: 'office-metric' },
          h('span', { textContent: 'Koneksi' }),
          networkChip(acc),
          h('small', { textContent: acc.logged_in ? (acc.quota ? 'Diperbarui ' + ago(acc.quota.updated_at_ms) : 'Sesi aktif') : 'Sesi perlu login' }),
        ),
      ),

      h('div', { className: `office-detail-activity${request ? ' is-approval' : ''}` },
        h('div', { className: 'preview-label' },
          icon(request ? 'shield' : 'chat'),
          request ? 'Permintaan persetujuan' : 'Aktivitas & percakapan terakhir',
          writing ? dots() : null,
        ),
        h('p', {
          textContent: lastText || (writing ? 'Muse sedang menyiapkan balasan…' : 'Belum ada percakapan yang terbaca.'),
          title: lastText || '',
        }),
        approvalButtons,
      ),

      h('div', { className: 'office-detail-actions' },
        h('button', {
          type: 'button',
          className: 'primary',
          onclick: openMuse,
        }, icon('screen'), acc.logged_in ? 'Buka Muse' : 'Login Muse'),
        h('button', {
          type: 'button',
          onclick: openChat,
        }, icon('chat'), 'Chat'),
      ),

      h('div', { className: 'office-detail-subactions' },
        h('button', {
          type: 'button',
          onclick: () => openCharacterPicker(acc),
        }, icon('palette'), 'Pilih karakter'),
        state.local && acc.logged_in ? h('button', {
          type: 'button',
          title: 'Buka jendela kecil selalu di atas',
          onclick: guard(() => api('POST', `/accounts/${acc.id}/pip`)),
        }, icon('pip'), 'Jendela kecil') : null,
        h('button', {
          type: 'button',
          title: 'Perbarui kuota akun ini',
          onclick: guard(() => refresh(acc.id)),
        }, icon('refresh'), 'Kuota'),
        h('button', {
          type: 'button',
          title: 'Pengaturan akun',
          onclick: () => editAccount(acc),
        }, icon('more'), 'Atur'),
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
    const now = performance.now();
    if (OfficeEnvironment.prefs.audio && now - lastAudio >= 250) {
      lastAudio = now;
      OfficeAudio.update(characters, OfficeEnvironment.frame(motionAllowed()));
    }
    renderer.render(map, characters, {
      dt,
      motionEnabled: motionAllowed(),
      selectedId,
      hoveredId,
      hoveredApprovalId,
      activeApprovalId: approvalPopover?.accountId || null,
      unreadMap: unreadAccounts,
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
      mouseClicks = 0;
      dragging = true;
      moved = false;
      dragStartX = lastPtrX = e.clientX;
      dragStartY = lastPtrY = e.clientY;
      canvasEl.setPointerCapture(e.pointerId);
    });

    canvasEl.addEventListener('pointermove', (e) => {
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
      if (nextHover !== hoveredId || nextApprovalHover !== hoveredApprovalId) {
        hoveredId = nextHover;
        hoveredApprovalId = nextApprovalHover;
        canvasEl.classList.toggle('pointing', Boolean(hoveredId || hoveredApprovalId));
        if (!motionAllowed()) renderOnce(0);
      }
    });

    let lastTap = null;
    let mouseClicks = 0;
    canvasEl.addEventListener('mousedown', e => { mouseClicks = e.detail; });
    const endDrag = (e) => {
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
          selectAgent(hit.id, twice, twice);
          if (twice) {
            renderer.follow(hit.id);
            renderOnce(0);
          }
        } else {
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

    $('office-add-account').onclick = () => $('add-account').click();
    $('office-empty-add').onclick = () => $('add-account').click();
    $('office-refresh').onclick = () => $('refresh-all').click();

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.dataset.tab === 'beranda' && !$('dialog').open) {
        if (approvalPopover) closeApprovalPopover();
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
    OfficeControls.init();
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
    createCharacterPicker,
    openCharacterPicker,
  };
})();

window.syncOffice = () => VirtualOffice.syncData();
window.onOfficeTabChange = (tab) => VirtualOffice.onTabChange(tab);
window.onOfficePrefsChange = () => VirtualOffice.onPrefsChange();
