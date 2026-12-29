// --- Virtual AI Office: Controller, Data Sync, Detail Panel & V3 Character Picker ---

const VirtualOffice = (() => {
  const ANIM_KEY = 'mw_office_anim';
  let stageEl;
  let canvasEl;
  let renderer;
  let map = null;
  let rafId = 0;
  let lastTs = 0;
  let selectedId = null;
  let hoveredId = null;
  let officeAnimEnabled = localStorage.getItem(ANIM_KEY) !== 'off';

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
    }

    renderHud();
    renderRoster();
    renderDetailPanel();
    if (isOfficeVisible()) startLoop();
    else renderOnce(0);
  }

  function statusLabel(status, acc) {
    if (status === 'approval') return 'Butuh persetujuan';
    if (status === 'working') return busy.has(acc?.id) ? 'Memperbarui…' : 'Sedang bekerja';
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
    const approval = chars.filter((c) => c.status === 'approval').length;

    $('office-stat-total').textContent = total;
    $('office-stat-ready').textContent = ready;
    $('office-stat-working').textContent = working;
    $('office-stat-approval').textContent = approval;
    $('office-stat-approval-wrap').classList.toggle('has-items', approval > 0);
    $('office-empty').hidden = total > 0;

    const refreshBtn = $('office-refresh');
    refreshBtn.disabled = !total || busy.size > 0;
    refreshBtn.classList.toggle('spinning', busy.size > 0);

    updateControlButtons();
  }

  function updateControlButtons() {
    if (!renderer) return;
    $('office-zoom-label').textContent = `${Math.round((renderer.getZoom() / renderer.getFitZoom()) * 100)}%`;
    const animBtn = $('office-toggle-anim');
    const on = motionAllowed();
    animBtn.ariaPressed = String(!officeAnimEnabled);
    animBtn.title = on ? 'Matikan animasi kantor' : 'Nyalakan animasi kantor';
    animBtn.ariaLabel = animBtn.title;
    animBtn.replaceChildren(icon(on ? 'pause' : 'motion'));

    const fsBtn = $('office-fullscreen');
    const inFs = document.fullscreenElement === stageEl;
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

  function selectAgent(id, focus = true) {
    selectedId = id;
    const ch = id ? OfficeCharacters.get(id) : null;
    if (ch && focus && renderer && map) {
      renderer.focusCharacter(ch, map, !motionAllowed());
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
    const lastText = request?.title || seen?.last || '';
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
      ? h('div', { className: 'office-approval-actions' }, ...request.buttons.map((label, i) => h('button', {
        type: 'button',
        className: i === 0 ? 'primary' : '',
        textContent: label,
        onclick: guard(async () => {
          await api('POST', `/accounts/${acc.id}/actions/click`, { title: request.title, label, here: true });
          delete glance[acc.id];
          renderBoard();
          syncData();
        }),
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
          ariaLabel: 'Tutup detail agen',
          title: 'Tutup',
          onclick: () => selectAgent(null, false),
        }, icon('close')),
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
      masterImg.src = OfficeSprites.getMasterUrl(meta.id);
      masterImg.alt = `Pratinjau karakter ${displayName}`;
      styleTitle.textContent = displayName;
      styleSub.textContent = `Gaya ${meta.suggestedRole} · Aset V3`;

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
          h('img', { src: OfficeSprites.getRuntimeUrl(item.id), alt: label, decoding: 'async' })),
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
    OfficeCharacters.update(dt, map, motionAllowed(), state.accounts, glance, unreadAccounts, busy, waitingLogin);
    renderer.render(map, OfficeCharacters.list(), {
      dt,
      motionEnabled: motionAllowed(),
      selectedId,
      hoveredId,
      unreadMap: unreadAccounts,
    });
    updateControlButtons();
  }

  function tick(ts) {
    rafId = 0;
    if (!isOfficeVisible()) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    renderOnce(dt);
    if (motionAllowed()) {
      rafId = requestAnimationFrame(tick);
    }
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
      stopLoop();
      renderOnce(0);
    }
  }

  function stopLoop() {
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
          renderer.panBy(dx, dy, map);
          if (!motionAllowed()) renderOnce(0);
        }
        return;
      }
      const hit = renderer.hitTest(e.clientX, e.clientY, OfficeCharacters.list(), map);
      const nextHover = hit ? hit.id : null;
      if (nextHover !== hoveredId) {
        hoveredId = nextHover;
        canvasEl.classList.toggle('pointing', Boolean(hoveredId));
        if (!motionAllowed()) renderOnce(0);
      }
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      canvasEl.classList.remove('dragging');
      if (!moved) {
        const hit = renderer.hitTest(e.clientX, e.clientY, OfficeCharacters.list(), map);
        selectAgent(hit ? hit.id : null, Boolean(hit));
      }
    };
    canvasEl.addEventListener('pointerup', endDrag);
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
      renderer.fitCamera(map, !motionAllowed());
      updateControlButtons();
      if (!motionAllowed()) renderOnce(0);
    };
    $('office-toggle-anim').onclick = () => {
      officeAnimEnabled = !officeAnimEnabled;
      localStorage.setItem(ANIM_KEY, officeAnimEnabled ? 'on' : 'off');
      updateControlButtons();
      startLoop();
      toast(officeAnimEnabled ? 'Animasi kantor dinyalakan.' : 'Animasi kantor dimatikan.');
    };
    $('office-fullscreen').onclick = async () => {
      try {
        if (document.fullscreenElement === stageEl) {
          await document.exitFullscreen();
        } else {
          await stageEl.requestFullscreen();
        }
      } catch {
        toast('Mode layar penuh tidak didukung di browser ini.');
      }
    };
    document.addEventListener('fullscreenchange', () => {
      updateControlButtons();
      if (renderer && map) {
        renderer.resize();
        renderer.fitCamera(map, true);
        renderOnce(0);
      }
    });

    $('office-add-account').onclick = () => $('add-account').click();
    $('office-empty-add').onclick = () => $('add-account').click();
    $('office-refresh').onclick = () => $('refresh-all').click();

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && selectedId && document.body.dataset.tab === 'beranda' && !$('dialog').open) {
        selectAgent(null, false);
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => {
        if (!renderer || !map || !isOfficeVisible()) return;
        renderer.resize();
        renderOnce(0);
      }).observe(stageEl);
    }
    document.addEventListener('visibilitychange', () => {
      if (isOfficeVisible()) startLoop();
      else stopLoop();
    });
  }

  function init() {
    stageEl = $('office-stage');
    canvasEl = $('office-canvas');
    if (!stageEl || !canvasEl) return;
    renderer = OfficeRenderer.create(canvasEl);
    ensureMap();
    OfficeSprites.onAssetLoad(() => renderOnce(0));
    OfficeSprites.initAssets();
    bindEvents();
    syncData();
    startLoop();
  }

  function onTabChange(tab) {
    if (tab === 'beranda') {
      syncData();
      startLoop();
    } else {
      stopLoop();
    }
  }

  function onPrefsChange() {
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
