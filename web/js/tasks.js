// --- Tugas: Manajemen Tugas Workspace (List & Kanban) + Tugas Terjadwal Asli Muse ---

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** "Tomorrow 13.15" yang dibaca pada `readAt` menjadi { day: tengah malam harinya, time: '13.15' }. */
function taskDay(next, readAt) {
  const found = /^(today|hari ini|tomorrow|besok|sun|mon|tue|wed|thu|fri|sat)\w*,?\s+(?:at\s+)?(.+)$/i.exec(next);
  if (!found) return { day: null, time: next };
  const word = found[1].toLowerCase();
  const day = new Date(readAt);
  day.setHours(0, 0, 0, 0);
  const weekday = WEEKDAYS.indexOf(word);
  const ahead = weekday >= 0 ? (weekday - day.getDay() + 7) % 7 || 7 : word === 'tomorrow' || word === 'besok' ? 1 : 0;
  day.setDate(day.getDate() + ahead);
  return { day: day.getTime(), time: found[2] };
}

/** Semua akun digabung: Hari ini, Besok, tanggal berikutnya, lalu yang tanpa hari dan yang dijeda. */
function taskGroups(accounts, now) {
  const today = new Date(now).setHours(0, 0, 0, 0);
  const rows = accounts.flatMap((a) => (a.tasks?.items ?? []).map((t) => {
    const { day, time } = taskDay(t.next, a.tasks.updated_at_ms);
    const order = t.paused ? Infinity : day ?? Number.MAX_SAFE_INTEGER;
    const diff = day === null ? null : Math.round((day - today) / 864e5);
    const label = t.paused ? 'Dijeda' : diff === null ? 'Lainnya' : diff < 0 ? 'Sudah lewat' : diff === 0 ? 'Hari ini' : diff === 1 ? 'Besok'
      : new Date(day).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
    return { a, t, time, order, label };
  }));
  rows.sort((x, y) => (x.order > y.order) - (x.order < y.order) || x.time.localeCompare(y.time, 'id', { numeric: true }));
  const groups = new Map();
  for (const row of rows) groups.set(row.label, [...(groups.get(row.label) ?? []), row]);
  return [...groups];
}

const WorkspaceTasks = (() => {
  const STORAGE_KEY = 'mw_workspace_tasks_v1';
  const VIEW_KEY = 'mw_tasks_view_v1';

  const COLUMNS = [
    { id: 'queued', label: 'Menunggu' },
    { id: 'working', label: 'Sedang dikerjakan' },
    { id: 'approval', label: 'Menunggu persetujuan' },
    { id: 'completed', label: 'Selesai' },
    { id: 'failed', label: 'Gagal' },
  ];

  const PRIORITIES = [
    { id: 'high', label: 'Tinggi' },
    { id: 'normal', label: 'Normal' },
    { id: 'low', label: 'Rendah' },
  ];

  let items = load();
  let viewMode = 'kanban';
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === 'list' || saved === 'kanban') viewMode = saved;
  } catch { /* noop */ }
  let filterAgent = 'all';
  let filterStatus = 'all';
  let searchTerm = '';

  function load() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 200)));
    } catch { /* noop */ }
  }

  function create({ title, description = '', accountId = '', priority = 'normal', status = 'queued', deadline = '', source = 'local' }) {
    const cleanTitle = String(title || '').trim().slice(0, 140);
    if (!cleanTitle) return null;
    const item = {
      id: `wt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      description: String(description || '').trim().slice(0, 2000),
      accountId: accountId || '',
      priority: ['high', 'normal', 'low'].includes(priority) ? priority : 'normal',
      status: COLUMNS.some((c) => c.id === status) ? status : 'queued',
      deadline: String(deadline || '').trim(),
      result: '',
      source, // 'local' (editable) | 'command' (dikirim dari Command Center)
      createdAtMs: Date.now(),
      startedAtMs: status === 'working' ? Date.now() : null,
      completedAtMs: status === 'completed' ? Date.now() : null,
    };
    items.unshift(item);
    save();
    if (typeof renderTasks === 'function') renderTasks();
    return item;
  }

  function createFromCommand(opts) {
    return create({ ...opts, source: 'command' });
  }

  function setStatus(id, nextStatus, resultText = null) {
    const item = items.find((t) => t.id === id);
    if (!item || !COLUMNS.some((c) => c.id === nextStatus)) return null;
    item.status = nextStatus;
    if (nextStatus === 'working' && !item.startedAtMs) item.startedAtMs = Date.now();
    if (nextStatus === 'completed' || nextStatus === 'failed') item.completedAtMs = Date.now();
    if (typeof resultText === 'string' && resultText) item.result = resultText.slice(0, 600);
    save();
    if (typeof renderTasks === 'function') renderTasks();
    return item;
  }

  function markAccountWorkCompleted(accountId, replySnippet = '') {
    let changed = false;
    for (const item of items) {
      if (item.accountId === accountId && (item.status === 'working' || item.status === 'approval')) {
        item.status = 'completed';
        item.completedAtMs = Date.now();
        if (replySnippet && !item.result) item.result = replySnippet.slice(0, 300);
        changed = true;
      }
    }
    if (changed) {
      save();
      if (typeof renderTasks === 'function') renderTasks();
    }
  }

  function syncLiveApprovals(glanceMap = {}) {
    let changed = false;
    for (const item of items) {
      if (!item.accountId) continue;
      const seen = glanceMap[item.accountId];
      if (seen?.approvals?.length && item.status === 'working') {
        item.status = 'approval';
        changed = true;
      } else if (seen?.working && !seen?.approvals?.length && item.status === 'approval') {
        item.status = 'working';
        changed = true;
      }
    }
    if (changed) save();
  }

  function duplicate(id) {
    const orig = items.find((t) => t.id === id);
    if (!orig) return null;
    return create({
      title: `${orig.title} (Salinan)`,
      description: orig.description,
      accountId: orig.accountId,
      priority: orig.priority,
      status: 'queued',
      deadline: orig.deadline,
      source: 'local',
    });
  }

  function remove(id) {
    items = items.filter((t) => t.id !== id);
    save();
    if (typeof renderTasks === 'function') renderTasks();
  }

  function updateTask(id, patch) {
    const item = items.find((t) => t.id === id);
    if (!item) return null;
    if (typeof patch.title === 'string' && patch.title.trim()) item.title = patch.title.trim().slice(0, 140);
    if (typeof patch.description === 'string') item.description = patch.description.trim().slice(0, 2000);
    if (typeof patch.accountId === 'string') item.accountId = patch.accountId;
    if (['high', 'normal', 'low'].includes(patch.priority)) item.priority = patch.priority;
    if (COLUMNS.some((c) => c.id === patch.status)) item.status = patch.status;
    if (typeof patch.deadline === 'string') item.deadline = patch.deadline.trim();
    if (typeof patch.result === 'string') item.result = patch.result.trim().slice(0, 600);
    save();
    if (typeof renderTasks === 'function') renderTasks();
    return item;
  }

  function activeCountsByAccount() {
    const map = {};
    for (const item of items) {
      if (item.accountId && (item.status === 'queued' || item.status === 'working' || item.status === 'approval')) {
        map[item.accountId] = (map[item.accountId] || 0) + 1;
      }
    }
    return map;
  }

  function setView(mode) {
    viewMode = mode === 'list' ? 'list' : 'kanban';
    try { localStorage.setItem(VIEW_KEY, viewMode); } catch { /* noop */ }
    if (typeof renderTasks === 'function') renderTasks();
  }

  function confirmAndRunTask(item) {
    const acc = (state.accounts || []).find((a) => a.id === item.accountId);
    if (!acc) {
      toast('Pilih agen tujuan terlebih dahulu pada detail tugas.');
      return;
    }
    if (!acc.logged_in) {
      toast(`${acc.alias} belum login. Login di laptop dulu sebelum menjalankan tugas.`);
      return;
    }
    const promptText = item.description || item.title;
    ask({
      title: `Jalankan tugas ke ${acc.alias}?`,
      ok: 'Kirim ke Muse',
      body: [
        h('p', { textContent: `Tugas "${item.title}" akan dikirim langsung ke akun Muse ${acc.alias} dan memakai kuota akun tersebut.` }),
        h('p', { className: 'meta', textContent: promptText.slice(0, 220) }),
      ],
      submit: async () => {
        const composed = typeof AgentProfiles !== 'undefined'
          ? AgentProfiles.composeTaskPrompt(acc.id, promptText)
          : { text: promptText };
        setStatus(item.id, 'queued');
        AgentStatus?.markQueued?.(acc.id, acc.alias, item.title, item.id);
        try {
          await api('POST', `/accounts/${acc.id}/chat`, { text: composed.text, skill_id: null });
          setStatus(item.id, 'working');
          AgentStatus?.markCommandStarted?.(acc.id, acc.alias, item.title, item.id);
          loadGlance?.();
          toast(`Tugas dikirim ke ${acc.alias}.`);
        } catch (err) {
          const reason = message(err);
          setStatus(item.id, 'failed', reason);
          AgentStatus?.markCommandFailed?.(acc.id, acc.alias, reason, item.id);
          throw err;
        }
      },
    });
  }

  function openTaskModal(existing = null) {
    const titleInput = h('input', { required: true, maxLength: 140, value: existing?.title || '', placeholder: 'Misalnya Riset 5 ide konten AI minggu ini' });
    const descInput = h('textarea', { rows: 3, value: existing?.description || '', placeholder: 'Detail instruksi atau target hasil…' });
    const accSel = h('select', {},
      h('option', { value: '', textContent: 'Belum ditugaskan' }),
      ...(state.accounts || []).map((a) => h('option', { value: a.id, textContent: `${a.alias}${typeof AgentProfiles !== 'undefined' ? ` · ${AgentProfiles.roleLabel(a)}` : ''}` })));
    accSel.value = existing?.accountId || '';

    const prioSel = h('select', {}, ...PRIORITIES.map((p) => h('option', { value: p.id, textContent: p.label })));
    prioSel.value = existing?.priority || 'normal';
    const statSel = h('select', {}, ...COLUMNS.map((c) => h('option', { value: c.id, textContent: c.label })));
    statSel.value = existing?.status || 'queued';
    const deadlineInput = h('input', { type: 'date', value: existing?.deadline || '' });
    const suggestBox = h('div', { className: 'task-smart-suggest', hidden: true });

    const updateSuggest = () => {
      if (typeof AgentProfiles === 'undefined') return;
      const query = `${titleInput.value} ${descInput.value}`.trim();
      if (query.length < 4 || !(state.accounts || []).length) { suggestBox.hidden = true; return; }
      const ranked = AgentProfiles.recommendAgent(query, state.accounts, AgentStatus?.getStatusMap?.() || {}, activeCountsByAccount());
      const top = ranked[0];
      if (!top) { suggestBox.hidden = true; return; }
      suggestBox.hidden = false;
      suggestBox.replaceChildren(
        h('span', { textContent: `Rekomendasi agen: ${top.account.alias} (${top.reasons.join(' · ') || top.role})` }),
        h('button', {
          type: 'button', className: 'chip-mini active', textContent: 'Pakai rekomendasi',
          onclick: () => { accSel.value = top.account.id; },
        }),
      );
    };
    titleInput.oninput = updateSuggest;
    descInput.oninput = updateSuggest;
    updateSuggest();

    ask({
      title: existing ? 'Detail & ubah tugas' : 'Buat tugas Workspace',
      ok: existing ? 'Simpan perubahan' : 'Tambah tugas',
      body: [
        h('label', {}, 'Judul tugas', titleInput),
        h('label', {}, 'Instruksi / catatan', descInput),
        suggestBox,
        h('div', { className: 'personalize-grid' },
          h('label', {}, 'Agen yang ditugaskan', accSel),
          h('label', {}, 'Prioritas', prioSel),
          h('label', {}, 'Status', statSel),
          h('label', {}, 'Deadline opsional', deadlineInput),
        ),
        existing?.result ? h('div', { className: 'task-result-box' }, h('strong', { textContent: 'Hasil / catatan terakhir' }), h('p', { textContent: existing.result })) : null,
        existing ? h('div', { className: 'row' },
          h('button', { type: 'button', textContent: 'Duplikasi', onclick: () => { duplicate(existing.id); $('dialog').close(); toast('Tugas diduplikasi.'); } }),
          h('button', { type: 'button', textContent: 'Jalankan / coba ulang di Muse', onclick: () => { $('dialog').close(); confirmAndRunTask(existing); } }),
          h('button', { type: 'button', className: 'danger', textContent: 'Hapus tugas', onclick: () => { remove(existing.id); $('dialog').close(); toast('Tugas dihapus.'); } }),
        ) : null,
      ],
      submit: async () => {
        if (!titleInput.value.trim()) fail('Judul tugas tidak boleh kosong.');
        if (existing) {
          updateTask(existing.id, {
            title: titleInput.value,
            description: descInput.value,
            accountId: accSel.value,
            priority: prioSel.value,
            status: statSel.value,
            deadline: deadlineInput.value,
          });
        } else {
          create({
            title: titleInput.value,
            description: descInput.value,
            accountId: accSel.value,
            priority: prioSel.value,
            status: statSel.value,
            deadline: deadlineInput.value,
          });
        }
      },
    });
  }

  function getFiltered() {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      if (filterAgent !== 'all' && item.accountId !== filterAgent) return false;
      if (filterStatus !== 'all' && item.status !== filterStatus) return false;
      if (q) {
        const acc = (state.accounts || []).find((a) => a.id === item.accountId);
        const hay = `${item.title} ${item.description} ${item.result} ${acc?.alias || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderCard(item) {
    const acc = (state.accounts || []).find((a) => a.id === item.accountId);
    const colLabel = COLUMNS.find((c) => c.id === item.status)?.label || item.status;
    const prioLabel = PRIORITIES.find((p) => p.id === item.priority)?.label || 'Normal';
    const dur = item.startedAtMs
      ? AgentStatus?.formatDuration?.((item.completedAtMs || Date.now()) - item.startedAtMs)
      : '';

    const card = h('article', {
      className: `wtask-card prio-${item.priority} st-${item.status}`,
      draggable: true,
      ondragstart: (e) => {
        e.dataTransfer?.setData('text/plain', item.id);
        card.classList.add('dragging');
      },
      ondragend: () => card.classList.remove('dragging'),
    },
    h('div', { className: 'wtask-top' },
      h('span', { className: `wtask-prio prio-${item.priority}`, textContent: prioLabel }),
      h('span', { className: 'wtask-source', textContent: item.source === 'command' ? 'Command Center' : 'Lokal Workspace' }),
      item.deadline ? h('span', { className: 'wtask-deadline', textContent: `Batas ${item.deadline}` }) : null,
    ),
    h('button', {
      type: 'button', className: 'wtask-title-btn',
      textContent: item.title,
      onclick: () => openTaskModal(item),
    }),
    item.result ? h('p', { className: 'wtask-result', textContent: item.result }) : null,
    h('div', { className: 'wtask-meta' },
      acc ? h('span', { className: 'wtask-agent' }, typeof avatar === 'function' ? avatar(acc) : null, h('span', { textContent: acc.alias }))
        : h('span', { className: 'meta', textContent: 'Belum ditugaskan' }),
      h('span', { className: 'meta', textContent: [colLabel, ago(item.createdAtMs), dur].filter(Boolean).join(' · ') }),
    ),
    h('div', { className: 'wtask-actions' },
      h('button', { type: 'button', className: 'chip-mini', textContent: 'Detail', onclick: () => openTaskModal(item) }),
      h('button', { type: 'button', className: 'chip-mini', textContent: 'Duplikasi', onclick: () => { duplicate(item.id); toast('Tugas diduplikasi.'); } }),
      acc ? h('button', {
        type: 'button', className: 'chip-mini',
        textContent: item.status === 'failed' ? 'Coba ulang' : 'Kirim ke Muse',
        onclick: () => confirmAndRunTask(item),
      }) : null,
    ));
    return card;
  }

  function renderWorkspaceSection(container) {
    const toolbar = h('div', { className: 'wtask-toolbar' },
      h('div', { className: 'search' },
        typeof icon === 'function' ? icon('search') : null,
        h('input', {
          type: 'search', value: searchTerm, placeholder: 'Cari tugas lokal atau agen…', ariaLabel: 'Cari tugas',
          oninput: (e) => { searchTerm = e.target.value; renderTasks(); },
        }),
      ),
      h('select', {
        ariaLabel: 'Filter agen',
        onchange: (e) => { filterAgent = e.target.value; renderTasks(); },
      }, h('option', { value: 'all', textContent: 'Semua agen' }), ...(state.accounts || []).map((a) => h('option', {
        value: a.id, textContent: a.alias, selected: filterAgent === a.id,
      }))),
      h('select', {
        ariaLabel: 'Filter status',
        onchange: (e) => { filterStatus = e.target.value; renderTasks(); },
      }, h('option', { value: 'all', textContent: 'Semua status' }), ...COLUMNS.map((c) => h('option', {
        value: c.id, textContent: c.label, selected: filterStatus === c.id,
      }))),
      h('div', { className: 'view-toggle', role: 'group', ariaLabel: 'Tampilan tugas' },
        h('button', { type: 'button', ariaPressed: String(viewMode === 'kanban'), textContent: 'Kanban', onclick: () => setView('kanban') }),
        h('button', { type: 'button', ariaPressed: String(viewMode === 'list'), textContent: 'List', onclick: () => setView('list') }),
      ),
      h('button', { type: 'button', className: 'primary', onclick: () => openTaskModal(null) },
        typeof icon === 'function' ? icon('plus') : null, 'Buat tugas'),
    );

    const filtered = getFiltered();
    let content;
    if (viewMode === 'kanban') {
      content = h('div', { className: 'wtask-kanban' }, ...COLUMNS.map((col) => {
        const colItems = filtered.filter((t) => t.status === col.id);
        const colEl = h('section', {
          className: `wtask-col st-${col.id}`,
          ondragover: (e) => { e.preventDefault(); colEl.classList.add('drop-over'); },
          ondragleave: () => colEl.classList.remove('drop-over'),
          ondrop: (e) => {
            e.preventDefault();
            colEl.classList.remove('drop-over');
            const id = e.dataTransfer?.getData('text/plain');
            if (id) setStatus(id, col.id);
          },
        },
        h('header', { className: 'wtask-col-head' },
          h('strong', { textContent: col.label }),
          h('span', { className: 'wtask-count', textContent: String(colItems.length) }),
        ),
        h('div', { className: 'wtask-col-list' },
          ...(colItems.length ? colItems.map(renderCard) : [h('p', { className: 'wtask-col-empty', textContent: 'Kosong' })]),
        ));
        return colEl;
      }));
    } else {
      content = h('div', { className: 'wtask-list' },
        ...(filtered.length ? filtered.map(renderCard) : [h('p', { className: 'blank', textContent: 'Belum ada tugas lokal Workspace. Buat tugas baru atau kirim perintah dari Beranda.' })]));
    }

    container.append(
      h('div', { className: 'wtask-section' },
        h('div', { className: 'wtask-section-head' },
          h('h2', { textContent: 'Tugas Lokal Workspace' }),
          h('span', { className: 'meta', textContent: 'Dapat dipindahkan antar kolom, diduplikasi, dan dikirim ke Muse dengan konfirmasi.' }),
        ),
        toolbar,
        content,
      ),
    );
  }

  return {
    COLUMNS,
    PRIORITIES,
    create,
    createFromCommand,
    setStatus,
    markAccountWorkCompleted,
    syncLiveApprovals,
    duplicate,
    remove,
    updateTask,
    activeCountsByAccount,
    setView,
    openTaskModal,
    confirmAndRunTask,
    list: () => items.slice(),
    renderWorkspaceSection,
  };
})();

function renderTasks() {
  const scheduledTotal = state.accounts.reduce((n, a) => n + (a.tasks?.items.filter((t) => !t.paused).length ?? 0), 0);
  const localActive = WorkspaceTasks.list().filter((t) => ['queued', 'working', 'approval'].includes(t.status)).length;
  const total = scheduledTotal + localActive;
  $('task-count').hidden = !total;
  $('task-count').textContent = total;
  $('open-tasks').title = total ? `Tugas · ${total} aktif` : 'Tugas';

  const list = state.accounts.filter((a) => a.logged_in || a.tasks);
  const groups = taskGroups(list, Date.now()).flatMap(([label, rows]) => [
    h('h3', { className: 'task-day', textContent: label }),
    h('ul', {}, ...rows.map(({ a, t, time }) => h('li', {},
      h('span', { className: 'task-time', textContent: t.paused ? 'Dijeda' : time || '—' }), avatar(a),
      h('div', {},
        h('b', { textContent: t.title }),
        h('p', { textContent: [a.alias, t.paused ? 'Dijeda' : t.repeat, 'Jadwal asli Muse (hanya baca)'].filter(Boolean).join(' · ') }),
      ),
      h('button', { textContent: 'Buka', ariaLabel: `Buka akun ${a.alias}`, onclick: () => { select(a.id, false); go('chat'); } })))),
  ]);
  const notes = list.map((a) => h('p', { className: 'meta', textContent: `${a.alias}: ${readingTasks.has(a.id) ? 'membaca…' : taskErrors[a.id]
    ?? (a.tasks ? `${a.tasks.items.length ? '' : 'tidak ada jadwal, '}dibaca ${ago(a.tasks.updated_at_ms)}` : 'belum dibaca')}` }));
  const empty = !list.length ? 'Masuk ke akun Muse untuk melihat tugas terjadwal asli.'
    : readingTasks.size ? 'Membaca tugas dari Muse…'
    : list.some((a) => a.tasks) ? 'Belum ada jadwal otomatis di akun Muse yang sudah dibaca.'
    : 'Pilih Perbarui semua untuk membaca jadwal asli dari Muse.';

  const root = $('tasks');
  root.ariaBusy = String(readingTasks.size > 0);
  root.replaceChildren();
  WorkspaceTasks.renderWorkspaceSection(root);

  const museSection = h('div', { className: 'muse-tasks-section' },
    h('div', { className: 'wtask-section-head' },
      h('h2', { textContent: 'Tugas Terjadwal Asli Muse' }),
      h('span', { className: 'meta', textContent: 'Dibaca langsung dari Muse (status asli tidak diubah lewat drag & drop).' }),
    ),
    ...(groups.length ? groups : [h('div', { className: 'task-empty', role: 'status' },
      icon('tasks'), h('p', { textContent: empty }), readingTasks.size ? h('span', { className: 'loading-line', ariaHidden: 'true' }) : null)]),
    list.length ? h('div', { className: 'task-notes' }, ...notes) : null,
  );
  root.append(museSection);
  $('refresh-tasks').disabled = readingTasks.size > 0 || !list.length;
}
const readingTasks = new Set();
const taskErrors = {};
async function refreshTasks(accounts) {
  if (readingTasks.size) return;
  for (const a of accounts) readingTasks.add(a.id);
  for (const a of accounts) {
    renderTasks();
    delete taskErrors[a.id];
    try {
      put(await api('POST', `/accounts/${a.id}/tasks`));
    } catch (e) {
      taskErrors[a.id] = `${message(e)}${a.tasks ? ` Daftar ini dari ${ago(a.tasks.updated_at_ms)}.` : ''}`;
    }
    readingTasks.delete(a.id);
  }
  renderTasks();
}
$('refresh-tasks').onclick = () => refreshTasks(state.accounts.filter((a) => a.logged_in));
$('open-tasks').onclick = () => {
  go('tugas');
  refreshTasks(state.accounts.filter((a) => a.logged_in && Date.now() - (a.tasks?.updated_at_ms ?? 0) > STALE_MS));
};
