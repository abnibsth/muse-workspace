// --- Unified Real-Time Agent Status Hub, Live Activity Center & Notification Center ---

const AgentStatus = (() => {
  const ACTIVITY_KEY = 'mw_activity_log_v1';
  const NOTIF_KEY = 'mw_notifications_v1';
  const PREFS_KEY = 'mw_activity_prefs_v1';
  const COMPLETED_HOLD_MS = 6000;

  const STATES = Object.freeze({
    IDLE: 'idle',
    QUEUED: 'queued',
    WORKING: 'working',
    APPROVAL: 'approval',
    COMPLETED: 'completed',
    FAILED: 'failed',
    OFFLINE: 'offline',
    UNKNOWN: 'unknown',
  });

  const LABELS = {
    idle: 'Siap',
    queued: 'Dalam antrean',
    working: 'Sedang bekerja',
    approval: 'Menunggu persetujuan',
    completed: 'Selesai',
    failed: 'Gagal',
    offline: 'Offline',
    unknown: 'Memperbarui…',
  };

  function loadJson(key, fallback) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '');
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Abaikan bila storage diblokir.
    }
  }

  const prefs = {
    retention: 200,
    dnd: false,
    desktopNotif: false,
    panelOpen: false,
    ...loadJson(PREFS_KEY, {}),
  };

  let events = Array.isArray(loadJson(ACTIVITY_KEY, [])) ? loadJson(ACTIVITY_KEY, []) : [];
  let notifications = Array.isArray(loadJson(NOTIF_KEY, [])) ? loadJson(NOTIF_KEY, []) : [];
  let activityFilter = 'all'; // all | working | approval | completed | failed | office_sim
  let activityAgentFilter = null;
  let notifFilter = 'all'; // all | approval | task | system
  let pollErrorCount = 0;

  const records = new Map(); // accountId -> live status metadata
  const dedupeMap = new Map(); // dedupeKey -> timestampMs
  const listeners = new Set();

  function persistPrefs() { saveJson(PREFS_KEY, prefs); }
  function persistEvents() { saveJson(ACTIVITY_KEY, events.slice(0, prefs.retention)); }
  function persistNotifs() { saveJson(NOTIF_KEY, notifications.slice(0, 150)); }

  function emit() {
    for (const fn of listeners) {
      try { fn(); } catch { /* noop */ }
    }
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function makeRecord(accountId) {
    if (!records.has(accountId)) {
      records.set(accountId, {
        accountId,
        state: STATES.UNKNOWN,
        lastKnownState: STATES.IDLE,
        stale: false,
        queuedCount: 0,
        activeTask: '',
        startedAtMs: null,
        lastActivityMs: null,
        lastError: null,
        completedUntil: 0,
        prevLoggedIn: undefined,
        prevWorking: false,
        prevUnreadRev: null,
        seenApprovalIds: new Set(),
        lowQuotaStamped: null,
      });
    }
    return records.get(accountId);
  }

  function shouldDedupe(key, windowMs = 4000) {
    if (!key) return false;
    const now = Date.now();
    const prev = dedupeMap.get(key);
    if (prev && now - prev < windowMs) return true;
    dedupeMap.set(key, now);
    if (dedupeMap.size > 400) {
      for (const [k, ts] of dedupeMap) {
        if (now - ts > 60000) dedupeMap.delete(k);
      }
    }
    return false;
  }

  function formatClock(ms) {
    const d = new Date(ms || Date.now());
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function formatDuration(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000));
    if (sec < 60) return `${sec} dtk`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min} mnt ${sec % 60} dtk`;
    return `${Math.floor(min / 60)} jam ${min % 60} mnt`;
  }

  function maybeDesktopNotify(title, safeBody) {
    if (prefs.dnd || !prefs.desktopNotif) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    try {
      // Tidak menampilkan isi percakapan sensitif secara default.
      new Notification(title, { body: safeBody, silent: true });
    } catch { /* noop */ }
  }

  function pushNotification({ accountId, alias, kind, title, detail, safeDesktopBody, dedupeKey }) {
    if (dedupeKey && shouldDedupe(`notif:${dedupeKey}`, 10000)) return null;
    if (accountId && typeof AgentProfiles !== 'undefined') {
      const p = AgentProfiles.get(accountId);
      if (p.preferences.notify === false) return null;
    }
    const item = {
      id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      accountId: accountId || null,
      alias: alias || 'Sistem',
      kind: kind || 'system', // approval | completed | reply | error | quota | connection | attention
      title: String(title || '').slice(0, 140),
      detail: String(detail || '').slice(0, 220),
      ts: Date.now(),
      read: false,
    };
    notifications.unshift(item);
    if (notifications.length > 150) notifications.length = 150;
    persistNotifs();
    maybeDesktopNotify(item.title, safeDesktopBody || `${item.alias} membutuhkan perhatian di Muse Workspace.`);
    renderNotifications();
    return item;
  }

  function logEvent({
    accountId,
    alias,
    kind,
    category = 'work', // 'work' | 'office_sim'
    title,
    detail = '',
    taskId = null,
    approvalId = null,
    dedupeKey = null,
  }) {
    if (dedupeKey && shouldDedupe(`ev:${dedupeKey}`, 3500)) return null;
    const item = {
      id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      accountId: accountId || null,
      alias: alias || 'Sistem',
      kind,
      category,
      title: String(title || '').slice(0, 160),
      detail: String(detail || '').slice(0, 280),
      taskId,
      approvalId,
      ts: Date.now(),
      read: category === 'office_sim',
    };
    events.unshift(item);
    const maxLen = Math.max(50, Math.min(1000, Number(prefs.retention) || 200));
    if (events.length > maxLen) events.length = maxLen;
    if (accountId && category === 'work') {
      const rec = makeRecord(accountId);
      rec.lastActivityMs = item.ts;
    }
    persistEvents();
    renderActivityPanel();
    emit();
    return item;
  }

  function logOfficeSim(accountId, alias, text, zone) {
    if (!accountId || !text) return;
    logEvent({
      accountId,
      alias,
      kind: 'office_sim',
      category: 'office_sim',
      title: text,
      detail: zone || '',
      dedupeKey: `sim:${accountId}:${text}`,
    });
  }

  function markQueued(accountId, alias, taskText, taskId = null) {
    const rec = makeRecord(accountId);
    rec.queuedCount += 1;
    rec.activeTask = String(taskText || '').slice(0, 120);
    rec.startedAtMs = rec.startedAtMs || Date.now();
    rec.lastError = null;
    rec.state = STATES.QUEUED;
    rec.lastKnownState = STATES.QUEUED;
    logEvent({
      accountId,
      alias,
      kind: 'command_received',
      title: `${alias} menerima instruksi`,
      detail: rec.activeTask,
      taskId,
      dedupeKey: `cmd:${accountId}:${taskId || rec.activeTask}`,
    });
  }

  function markCommandStarted(accountId, alias, taskText, taskId = null) {
    const rec = makeRecord(accountId);
    rec.queuedCount = Math.max(0, rec.queuedCount - 1);
    rec.activeTask = String(taskText || rec.activeTask || '').slice(0, 120);
    rec.startedAtMs = Date.now();
    rec.lastError = null;
    rec.state = STATES.WORKING;
    rec.lastKnownState = STATES.WORKING;
    rec.prevWorking = true;
    logEvent({
      accountId,
      alias,
      kind: 'task_started',
      title: `${alias} mulai memproses tugas`,
      detail: rec.activeTask,
      taskId,
      dedupeKey: `start:${accountId}:${taskId || rec.activeTask}`,
    });
  }

  function markCommandFailed(accountId, alias, reason, taskId = null) {
    const rec = makeRecord(accountId);
    rec.queuedCount = Math.max(0, rec.queuedCount - 1);
    rec.lastError = String(reason || 'Gagal mengirim tugas');
    rec.state = STATES.FAILED;
    rec.lastKnownState = STATES.FAILED;
    rec.startedAtMs = null;
    logEvent({
      accountId,
      alias,
      kind: 'error',
      title: `Gagal pada ${alias}`,
      detail: rec.lastError,
      taskId,
    });
    pushNotification({
      accountId,
      alias,
      kind: 'error',
      title: `${alias}: terjadi error`,
      detail: rec.lastError,
      safeDesktopBody: `Terjadi kendala saat memproses tugas untuk ${alias}.`,
    });
  }

  function markTaskCancelled(accountId, alias, reason = 'Tugas dihentikan pengguna') {
    const rec = makeRecord(accountId);
    rec.queuedCount = 0;
    rec.startedAtMs = null;
    rec.activeTask = '';
    rec.state = STATES.IDLE;
    rec.lastKnownState = STATES.IDLE;
    rec.prevWorking = false;
    logEvent({
      accountId,
      alias,
      kind: 'task_cancelled',
      title: `Tugas ${alias} dibatalkan`,
      detail: reason,
      dedupeKey: `cancel:${accountId}`,
    });
  }

  function markApprovalDecision(accountId, alias, label, requestTitle, approved = true) {
    logEvent({
      accountId,
      alias,
      kind: approved ? 'approval_granted' : 'approval_denied',
      title: approved ? `${alias} menerima persetujuan` : `Permintaan ${alias} ditolak`,
      detail: `${label} · ${requestTitle || ''}`.trim(),
      dedupeKey: `appr_dec:${accountId}:${requestTitle}:${label}`,
    });
  }

  function markPollError() {
    pollErrorCount += 1;
    for (const rec of records.values()) {
      rec.stale = true;
      if (rec.state === STATES.IDLE) rec.state = STATES.UNKNOWN;
    }
    if (pollErrorCount === 3) {
      logEvent({
        accountId: null,
        alias: 'Sistem',
        kind: 'connection_change',
        title: 'Pembaruan status Muse terganggu sementara',
        detail: 'Status terakhir dipertahankan sampai koneksi kembali normal.',
        dedupeKey: 'poll:degraded',
      });
      pushNotification({
        accountId: null,
        alias: 'Sistem',
        kind: 'connection',
        title: 'Koneksi pembaruan status terganggu',
        detail: 'Status terakhir dipertahankan hingga data baru masuk.',
        safeDesktopBody: 'Pembaruan status Muse sedang menunggu koneksi.',
        dedupeKey: 'poll:degraded',
      });
    }
    emit();
  }

  function ingestSnapshot(accounts = [], glanceMap = {}, unreadMap = {}, busySet = new Set(), waitingSet = new Set()) {
    const now = Date.now();
    const hadError = pollErrorCount >= 3;
    pollErrorCount = 0;
    if (hadError) {
      logEvent({
        accountId: null,
        alias: 'Sistem',
        kind: 'connection_change',
        title: 'Koneksi pembaruan status kembali normal',
        detail: '',
        dedupeKey: 'poll:restored',
      });
    }

    const activeIds = new Set(accounts.map((a) => a.id));
    for (const id of [...records.keys()]) {
      if (!activeIds.has(id)) records.delete(id);
    }

    for (const acc of accounts) {
      const rec = makeRecord(acc.id);
      rec.stale = false;
      const seen = acc.logged_in ? glanceMap[acc.id] : null;
      const unread = unreadMap[acc.id];
      const f = acc.logged_in && typeof fuel === 'function' ? fuel(acc.quota) : null;

      // 1. Transisi koneksi login
      if (rec.prevLoggedIn !== undefined && rec.prevLoggedIn !== Boolean(acc.logged_in)) {
        logEvent({
          accountId: acc.id,
          alias: acc.alias,
          kind: 'connection_change',
          title: acc.logged_in ? `${acc.alias} tersambung kembali` : `Koneksi ${acc.alias} terputus`,
          detail: acc.logged_in ? 'Sesi Muse aktif.' : 'Akun memerlukan login ulang di laptop.',
          dedupeKey: `conn:${acc.id}:${acc.logged_in}`,
        });
        if (!acc.logged_in) {
          pushNotification({
            accountId: acc.id,
            alias: acc.alias,
            kind: 'connection',
            title: `${acc.alias} perlu login ulang`,
            detail: 'Koneksi sesi Muse terputus.',
            safeDesktopBody: `Sesi akun ${acc.alias} terputus dan memerlukan login.`,
            dedupeKey: `conn_off:${acc.id}`,
          });
        }
      }
      rec.prevLoggedIn = Boolean(acc.logged_in);

      // 2. Peringatan kuota hampir habis (<= 20%)
      if (f && f.left <= 20 && acc.quota?.updated_at_ms && rec.lowQuotaStamped !== acc.quota.updated_at_ms) {
        rec.lowQuotaStamped = acc.quota.updated_at_ms;
        logEvent({
          accountId: acc.id,
          alias: acc.alias,
          kind: 'quota_low',
          title: `Kuota ${acc.alias} tersisa ${f.left}%`,
          detail: acc.quota.reset_text || 'Pertimbangkan memindahkan tugas berikutnya ke agen lain.',
          dedupeKey: `quota:${acc.id}:${acc.quota.updated_at_ms}`,
        });
        pushNotification({
          accountId: acc.id,
          alias: acc.alias,
          kind: 'quota',
          title: `Kuota ${acc.alias} hampir habis (${f.left}%)`,
          detail: acc.quota.reset_text || '',
          safeDesktopBody: `Sisa kuota ${acc.alias} tinggal ${f.left}%.`,
          dedupeKey: `quota:${acc.id}:${acc.quota.updated_at_ms}`,
        });
      }

      // 3. Permintaan persetujuan baru
      const approvals = Array.isArray(seen?.approvals) ? seen.approvals : [];
      const currentApprIds = new Set(approvals.map((r) => r.id));
      for (const req of approvals) {
        if (!rec.seenApprovalIds.has(req.id)) {
          logEvent({
            accountId: acc.id,
            alias: acc.alias,
            kind: 'approval_requested',
            title: `${acc.alias} meminta persetujuan`,
            detail: req.title || 'Tinjau permintaan tindakan Muse.',
            approvalId: req.id,
            dedupeKey: `appr:${acc.id}:${req.id}`,
          });
          pushNotification({
            accountId: acc.id,
            alias: acc.alias,
            kind: 'approval',
            title: `${acc.alias} menunggu persetujuan`,
            detail: req.title || 'Buka Beranda atau Chat untuk meninjau.',
            safeDesktopBody: `${acc.alias} meminta persetujuan tindakan.`,
            dedupeKey: `appr:${acc.id}:${req.id}`,
          });
        }
      }
      rec.seenApprovalIds = currentApprIds;

      // 4. Balasan baru belum dibaca
      if (unread?.revision && rec.prevUnreadRev && unread.revision !== rec.prevUnreadRev) {
        logEvent({
          accountId: acc.id,
          alias: acc.alias,
          kind: 'reply_available',
          title: `Respons baru dari ${acc.alias}`,
          detail: seen?.last ? seen.last.slice(0, 140) : 'Balasan baru siap dibaca di Chat.',
          dedupeKey: `reply:${acc.id}:${unread.revision}`,
        });
        pushNotification({
          accountId: acc.id,
          alias: acc.alias,
          kind: 'reply',
          title: `Respons baru dari ${acc.alias}`,
          detail: 'Buka Chat untuk melihat hasil lengkap.',
          safeDesktopBody: `${acc.alias} telah mengirimkan balasan baru.`,
          dedupeKey: `reply:${acc.id}:${unread.revision}`,
        });
        rec.completedUntil = now + COMPLETED_HOLD_MS;
      }
      if (unread?.revision) rec.prevUnreadRev = unread.revision;

      // 5. Penentuan state terpadu (prioritas status asli Muse)
      let nextState = STATES.IDLE;
      if (!acc.logged_in || waitingSet.has(acc.id)) {
        nextState = STATES.OFFLINE;
      } else if (approvals.length > 0) {
        nextState = STATES.APPROVAL;
      } else if (seen?.working) {
        nextState = STATES.WORKING;
      } else if (rec.queuedCount > 0) {
        nextState = STATES.QUEUED;
      } else if (f && f.left <= 0) {
        nextState = STATES.OFFLINE;
      } else if (seen === null && rec.lastKnownState === STATES.WORKING) {
        // Jangan langsung menganggap idle saat snapshot sementara kosong.
        nextState = STATES.UNKNOWN;
        rec.stale = true;
      } else if (rec.state === STATES.FAILED && rec.lastError) {
        nextState = STATES.FAILED;
      } else if (rec.completedUntil > now) {
        nextState = STATES.COMPLETED;
      } else {
        nextState = STATES.IDLE;
      }

      if (seen?.working && !rec.prevWorking) {
        rec.startedAtMs = rec.startedAtMs || now;
        rec.activeTask = seen.activeTask || rec.activeTask || 'Menjalankan pekerjaan di Muse';
        rec.lastError = null;
        logEvent({
          accountId: acc.id,
          alias: acc.alias,
          kind: 'working',
          title: `${acc.alias} sedang bekerja`,
          detail: rec.activeTask,
          dedupeKey: `work:${acc.id}:${rec.activeTask}`,
        });
      } else if (!seen?.working && rec.prevWorking && approvals.length === 0 && acc.logged_in) {
        const dur = rec.startedAtMs ? formatDuration(now - rec.startedAtMs) : '';
        logEvent({
          accountId: acc.id,
          alias: acc.alias,
          kind: 'task_completed',
          title: `${acc.alias} selesai bertugas`,
          detail: [rec.activeTask, dur ? `Durasi ${dur}` : ''].filter(Boolean).join(' · '),
          dedupeKey: `done:${acc.id}:${rec.startedAtMs || Math.floor(now / 5000)}`,
        });
        pushNotification({
          accountId: acc.id,
          alias: acc.alias,
          kind: 'completed',
          title: `${acc.alias} selesai mengerjakan tugas`,
          detail: rec.activeTask || 'Hasil pekerjaan sudah tersedia.',
          safeDesktopBody: `${acc.alias} telah menyelesaikan tugas.`,
          dedupeKey: `done:${acc.id}:${rec.startedAtMs || Math.floor(now / 5000)}`,
        });
        rec.completedUntil = now + COMPLETED_HOLD_MS;
        rec.startedAtMs = null;
        nextState = STATES.COMPLETED;
        if (typeof WorkspaceTasks !== 'undefined') {
          WorkspaceTasks.markAccountWorkCompleted?.(acc.id, seen?.last || '');
        }
      }

      rec.prevWorking = Boolean(seen?.working);
      if (seen?.activeTask) rec.activeTask = seen.activeTask;
      rec.state = nextState;
      if (nextState !== STATES.UNKNOWN) rec.lastKnownState = nextState;
    }

    renderActivityPanel();
    renderNotifications();
    emit();
  }

  function getStatus(accountId) {
    const rec = records.get(accountId);
    if (!rec) {
      return {
        state: STATES.IDLE,
        label: LABELS.idle,
        stale: false,
        activeTask: '',
        startedAtMs: null,
        lastActivityMs: null,
        lastError: null,
      };
    }
    return {
      ...rec,
      label: LABELS[rec.state] || LABELS.idle,
    };
  }

  function getStatusMap() {
    const out = {};
    for (const [id] of records) out[id] = getStatus(id);
    return out;
  }

  function getRecentForAccount(accountId, limit = 5) {
    return events.filter((ev) => ev.accountId === accountId && ev.category === 'work').slice(0, limit);
  }

  function unreadActivityCount() {
    return events.filter((ev) => ev.category === 'work' && !ev.read).length;
  }

  function unreadNotificationCount() {
    return notifications.filter((n) => !n.read).length;
  }

  function markAllActivitiesRead() {
    let changed = false;
    for (const ev of events) {
      if (!ev.read) { ev.read = true; changed = true; }
    }
    if (changed) {
      persistEvents();
      renderActivityPanel();
      emit();
    }
  }

  function markNotificationRead(id) {
    const item = notifications.find((n) => n.id === id);
    if (item && !item.read) {
      item.read = true;
      persistNotifs();
      renderNotifications();
    }
  }

  function markAllNotificationsRead() {
    let changed = false;
    for (const n of notifications) {
      if (!n.read) { n.read = true; changed = true; }
    }
    if (changed) {
      persistNotifs();
      renderNotifications();
    }
  }

  function clearNotifications() {
    notifications = [];
    persistNotifs();
    renderNotifications();
  }

  function setRetention(limit) {
    const clean = Math.max(50, Math.min(1000, Number(limit) || 200));
    prefs.retention = clean;
    if (events.length > clean) events.length = clean;
    persistPrefs();
    persistEvents();
    renderActivityPanel();
  }

  function setDnd(on) {
    prefs.dnd = Boolean(on);
    persistPrefs();
    renderNotifications();
  }

  async function toggleDesktopNotifications(enable) {
    if (!enable) {
      prefs.desktopNotif = false;
      persistPrefs();
      renderNotifications();
      return;
    }
    if (typeof Notification === 'undefined') {
      if (typeof toast === 'function') toast('Notifikasi desktop tidak tersedia di browser ini.');
      return;
    }
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    prefs.desktopNotif = perm === 'granted';
    persistPrefs();
    renderNotifications();
    if (typeof toast === 'function') {
      toast(prefs.desktopNotif ? 'Notifikasi desktop diaktifkan (isi sensitif disamarkan).' : 'Izin notifikasi desktop ditolak.');
    }
  }

  function setPanelOpen(open, agentId = null) {
    prefs.panelOpen = Boolean(open);
    if (agentId !== undefined) activityAgentFilter = agentId;
    persistPrefs();
    const layout = document.getElementById('office-layout');
    const panel = document.getElementById('office-activity-panel');
    const toggle = document.getElementById('office-activity-toggle');
    if (panel) panel.hidden = !prefs.panelOpen;
    if (layout) layout.classList.toggle('has-activity', prefs.panelOpen);
    if (toggle) toggle.ariaPressed = String(prefs.panelOpen);
    if (prefs.panelOpen) renderActivityPanel();
    window.dispatchEvent(new Event('resize'));
  }

  function openActivityForAgent(accountId) {
    activityFilter = 'all';
    setPanelOpen(true, accountId);
  }

  function iconForKind(kind) {
    if (kind === 'approval_requested' || kind === 'approval_granted' || kind === 'approval_denied') return 'shield';
    if (kind === 'working' || kind === 'task_started' || kind === 'command_received') return 'activity';
    if (kind === 'task_completed') return 'check';
    if (kind === 'reply_available') return 'chat';
    if (kind === 'office_sim') return 'coffee';
    if (kind === 'quota_low') return 'meter';
    return 'bolt';
  }

  function renderActivityPanel() {
    const toggleBadge = document.getElementById('office-activity-badge');
    const unreadCount = unreadActivityCount();
    if (toggleBadge) {
      toggleBadge.hidden = unreadCount === 0;
      toggleBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    }

    const panel = document.getElementById('office-activity-panel');
    if (!panel || panel.hidden) return;

    const filtersEl = document.getElementById('activity-filters');
    const listEl = document.getElementById('activity-list');
    const metaEl = document.getElementById('activity-agent-chip');
    if (!filtersEl || !listEl) return;

    const tabs = [
      ['all', 'Semua'],
      ['working', 'Bekerja'],
      ['approval', 'Persetujuan'],
      ['completed', 'Selesai'],
      ['failed', 'Gagal'],
      ['office_sim', 'Aktivitas kantor'],
    ];

    filtersEl.replaceChildren(...tabs.map(([id, label]) => h('button', {
      type: 'button',
      className: 'activity-filter' + (activityFilter === id ? ' active' : ''),
      ariaPressed: String(activityFilter === id),
      textContent: label,
      onclick: () => { activityFilter = id; renderActivityPanel(); },
    })));

    if (metaEl) {
      if (activityAgentFilter) {
        const acc = (state.accounts || []).find((a) => a.id === activityAgentFilter);
        metaEl.hidden = false;
        metaEl.replaceChildren(
          h('span', { textContent: `Filter agen: ${acc?.alias || activityAgentFilter}` }),
          h('button', {
            type: 'button', className: 'bare', textContent: 'Reset',
            onclick: () => { activityAgentFilter = null; renderActivityPanel(); },
          }),
        );
      } else {
        metaEl.hidden = true;
      }
    }

    const filtered = events.filter((ev) => {
      if (activityAgentFilter && ev.accountId !== activityAgentFilter) return false;
      if (activityFilter === 'office_sim') return ev.category === 'office_sim';
      if (ev.category === 'office_sim') return false; // Pisahkan aktivitas simulasi dari timeline utama!
      if (activityFilter === 'all') return true;
      if (activityFilter === 'working') return ['command_received', 'task_started', 'working'].includes(ev.kind);
      if (activityFilter === 'approval') return ['approval_requested', 'approval_granted', 'approval_denied'].includes(ev.kind);
      if (activityFilter === 'completed') return ['task_completed', 'reply_available'].includes(ev.kind);
      if (activityFilter === 'failed') return ['error', 'task_cancelled', 'quota_low', 'connection_change'].includes(ev.kind);
      return true;
    });

    if (!filtered.length) {
      listEl.replaceChildren(h('p', {
        className: 'activity-empty',
        textContent: activityFilter === 'office_sim'
          ? 'Belum ada aktivitas visual kantor yang tercatat.'
          : 'Belum ada aktivitas pekerjaan pada filter ini.',
      }));
      return;
    }

    listEl.replaceChildren(...filtered.slice(0, 80).map((ev) => {
      const acc = ev.accountId ? (state.accounts || []).find((a) => a.id === ev.accountId) : null;
      const pendingReqs = acc && typeof glance !== 'undefined' ? (glance[acc.id]?.approvals || []) : [];
      const matchingReq = ev.approvalId ? pendingReqs.find((r) => r.id === ev.approvalId) : pendingReqs[0];

      const row = h('article', {
        className: `activity-item kind-${ev.kind}${ev.read ? '' : ' unread'}`,
        tabIndex: 0,
        onclick: () => {
          if (!ev.read) { ev.read = true; persistEvents(); renderActivityPanel(); }
          if (acc && typeof VirtualOffice !== 'undefined') {
            if (matchingReq && ev.kind === 'approval_requested') {
              VirtualOffice.openApprovalFor?.(acc.id, matchingReq.id);
            } else {
              VirtualOffice.focusAgent?.(acc.id, true);
            }
          }
        },
      },
      h('div', { className: 'activity-item-head' },
        h('span', { className: 'activity-icon' }, typeof icon === 'function' ? icon(iconForKind(ev.kind)) : null),
        acc && typeof avatar === 'function' ? avatar(acc) : null,
        h('div', { className: 'activity-copy' },
          h('strong', { textContent: ev.title }),
          ev.detail ? h('p', { textContent: ev.detail }) : null,
        ),
        h('time', { className: 'activity-time', textContent: formatClock(ev.ts), title: new Date(ev.ts).toLocaleString('id-ID') }),
      ),
      acc ? h('div', { className: 'activity-actions' },
        h('button', {
          type: 'button',
          className: 'chip-mini',
          textContent: 'Fokus',
          onclick: (e) => { e.stopPropagation(); VirtualOffice?.focusAgent?.(acc.id, true); },
        }),
        h('button', {
          type: 'button',
          className: 'chip-mini',
          textContent: 'Buka Chat',
          onclick: (e) => { e.stopPropagation(); if (typeof select === 'function') { select(acc.id, false); go('chat'); } },
        }),
        ...(matchingReq && matchingReq.actionable ? [h('button', {
          type: 'button',
          className: 'chip-mini warn',
          textContent: 'Tinjau persetujuan',
          onclick: (e) => { e.stopPropagation(); VirtualOffice?.openApprovalFor?.(acc.id, matchingReq.id); },
        })] : []),
      ) : null);

      return row;
    }));
  }

  function renderNotifications() {
    const badge = document.getElementById('notif-badge');
    const btn = document.getElementById('notif-btn');
    const count = unreadNotificationCount();
    if (badge) {
      badge.hidden = count === 0;
      badge.textContent = count > 99 ? '99+' : String(count);
    }
    if (btn) {
      btn.classList.toggle('dnd', prefs.dnd);
      btn.title = prefs.dnd ? 'Notifikasi (Jangan Ganggu aktif)' : (count ? `Notifikasi (${count} belum dibaca)` : 'Notifikasi');
    }

    const list = document.getElementById('notif-list');
    const dndCheck = document.getElementById('notif-dnd');
    const deskCheck = document.getElementById('notif-desktop');
    const filterEl = document.getElementById('notif-filters');
    if (dndCheck) dndCheck.checked = prefs.dnd;
    if (deskCheck) deskCheck.checked = prefs.desktopNotif;
    if (!list) return;

    if (filterEl) {
      filterEl.replaceChildren(...[
        ['all', 'Semua'],
        ['approval', 'Persetujuan'],
        ['task', 'Tugas'],
        ['system', 'Sistem'],
      ].map(([id, label]) => h('button', {
        type: 'button',
        className: 'chip-mini' + (notifFilter === id ? ' active' : ''),
        textContent: label,
        onclick: () => { notifFilter = id; renderNotifications(); },
      })));
    }

    const items = notifications.filter((n) => {
      if (notifFilter === 'all') return true;
      if (notifFilter === 'approval') return n.kind === 'approval';
      if (notifFilter === 'task') return ['completed', 'reply', 'error'].includes(n.kind);
      return ['quota', 'connection', 'system', 'attention'].includes(n.kind);
    });

    if (!items.length) {
      list.replaceChildren(h('p', { className: 'activity-empty', textContent: 'Belum ada notifikasi.' }));
      return;
    }

    list.replaceChildren(...items.slice(0, 50).map((n) => h('div', {
      className: `notif-item kind-${n.kind}${n.read ? '' : ' unread'}`,
      onclick: () => {
        markNotificationRead(n.id);
        if (n.accountId) {
          document.getElementById('notif-popover')?.hidePopover?.();
          if (n.kind === 'approval' && document.body.dataset.tab === 'beranda') {
            VirtualOffice?.openApprovalFor?.(n.accountId, null);
          } else if (document.body.dataset.tab === 'beranda') {
            VirtualOffice?.focusAgent?.(n.accountId, true);
          } else if (typeof select === 'function') {
            select(n.accountId, false);
            go('chat');
          }
        }
      },
    },
    h('div', { className: 'notif-item-head' },
      h('strong', { textContent: n.title }),
      h('time', { textContent: formatClock(n.ts) }),
    ),
    n.detail ? h('p', { textContent: n.detail }) : null)));
  }

  function initUI() {
    document.getElementById('office-activity-toggle')?.addEventListener('click', () => {
      setPanelOpen(!prefs.panelOpen, null);
    });
    document.getElementById('activity-close')?.addEventListener('click', () => setPanelOpen(false, null));
    document.getElementById('activity-mark-read')?.addEventListener('click', markAllActivitiesRead);
    const retSel = document.getElementById('activity-retention');
    if (retSel) {
      retSel.value = String(prefs.retention);
      retSel.addEventListener('change', (e) => setRetention(e.target.value));
    }
    document.getElementById('notif-mark-all')?.addEventListener('click', markAllNotificationsRead);
    document.getElementById('notif-clear')?.addEventListener('click', clearNotifications);
    document.getElementById('notif-dnd')?.addEventListener('change', (e) => setDnd(e.target.checked));
    document.getElementById('notif-desktop')?.addEventListener('change', (e) => toggleDesktopNotifications(e.target.checked));

    setPanelOpen(prefs.panelOpen, null);
    renderNotifications();
  }

  return {
    STATES,
    LABELS,
    prefs,
    initUI,
    ingestSnapshot,
    markPollError,
    markQueued,
    markCommandStarted,
    markCommandFailed,
    markTaskCancelled,
    markApprovalDecision,
    logEvent,
    logOfficeSim,
    pushNotification,
    getStatus,
    getStatusMap,
    getRecentForAccount,
    getEvents: () => events.slice(),
    getNotifications: () => notifications.slice(),
    unreadActivityCount,
    unreadNotificationCount,
    markAllActivitiesRead,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    setRetention,
    setDnd,
    setPanelOpen,
    openActivityForAgent,
    formatDuration,
    formatClock,
    subscribe,
    renderActivityPanel,
    renderNotifications,
  };
})();
