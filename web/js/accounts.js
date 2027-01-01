// --- Akun ---

const account = () => state.accounts.find((a) => a.id === current);

/** Sisa yang dapat dipakai: paket dulu, lalu kuota tambahan. */
function fuel(q) {
  if (!q || q.plan_used_percent === null) return null;
  if (q.plan_used_percent >= 100 && q.extra_used_percent !== null && q.extra_used_percent < 100) {
    return { left: 100 - q.extra_used_percent, extra: true };
  }
  return { left: 100 - q.plan_used_percent, extra: false };
}
function ago(ms) {
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} jam lalu`;
  return `${Math.round(minutes / 1440)} hari lalu`;
}

let sortQuota = false;
let unreadAccounts = {};
let checkingUnread = false;

async function refreshUnread() {
  if (checkingUnread || document.hidden || document.body.dataset.screen !== 'siap') return;
  checkingUnread = true;
  try {
    const next = await api('GET', '/unread');
    const id = current;
    const displayed = mode === 'asli' ? $('canvas').width && !$('live-status').textContent : shown;
    if (next[id] && chatVisible() && document.hasFocus() && displayed) {
      await api('POST', `/accounts/${id}/read`, { revision: next[id].revision });
      delete next[id];
    }
    if (JSON.stringify(unreadAccounts) !== JSON.stringify(next)) {
      unreadAccounts = next;
      if (typeof AgentStatus !== 'undefined') AgentStatus.ingestSnapshot(state.accounts, glance, unreadAccounts, busy, waitingLogin);
      renderAccounts();
    }
  } catch {
    // Dicoba lagi pada pemeriksaan berikutnya.
  } finally {
    checkingUnread = false;
  }
}

function avatar(a) {
  const initials = a.alias.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('').toUpperCase();
  // Akun memakai warna menurut urutannya agar kamar yang berdekatan tidak sewarna.
  const order = state.accounts.findIndex((x) => x.id === a.id);
  const color = order >= 0 ? order % 7 : Array.from(a.id).reduce((n, c) => (n * 31 + c.codePointAt(0)) % 7, 0);
  return h('span', { className: 'avatar tone-' + color, ariaHidden: 'true' },
    a.avatar ? h('img', { src: a.avatar, alt: '' }) : initials, h('i', { className: a.logged_in ? 'online' : 'away' }));
}

/** Wajah dengan cincin sisa kuota. */
function face(a, f, tag = 'span', props = {}) {
  const level = !f ? '' : f.left <= 0 ? ' empty' : f.left <= 20 ? ' low' : '';
  const el = h(tag, { className: 'face' + level, ...props }, avatar(a));
  el.style.setProperty('--left', (f?.left ?? 0) + '%');
  return el;
}

function networkName(a) {
  const own = state.account_networks[a?.id];
  if (a?.direct || !(own || state.network.enabled)) return 'Tanpa VPN';
  return own ? `VPN ${own.country} khusus`.replace('  ', ' ') : `VPN ${state.network.country}`.trim();
}

function networkChip(a) {
  const name = networkName(a);
  return h('span', { className: name === 'Tanpa VPN' ? 'net' : 'net on' }, h('i'), name);
}

function accountRow(a) {
  const q = a.logged_in ? a.quota : null;
  const f = fuel(q);
  const pending = busy.has(a.id) || waitingLogin.has(a.id);
  const status = busy.has(a.id) ? 'Memperbarui…' : waitingLogin.has(a.id) ? 'Menunggu login…'
    : !a.logged_in ? 'Perlu login' : '';
  const level = !f ? '' : f.left <= 0 ? 'empty' : f.left <= 20 ? 'low' : 'full';
  const count = unreadAccounts[a.id]?.count;
  const portrait = h('span', { className: 'account-face' }, face(a, f), count ? h('span', {
    className: 'unread-count', textContent: count > 99 ? '99+' : count,
    ariaLabel: `${count} balasan belum dibaca`,
  }) : null);
  const heading = h('span', { className: 'identity' }, portrait,
    h('span', {}, h('strong', {}, h('span', { textContent: a.alias }), a.pinned ? icon('pin') : null),
      status ? h('span', { className: 'status', textContent: status }) : h('span', { className: 'status' }, networkChip(a))));
  const value = f ? f.left + '%' : '—';
  const quota = h('span', { className: 'quota ' + level },
    h('span', { className: 'sr', textContent: f ? (f.extra ? 'Sisa tambahan' : 'Sisa kuota') : 'Kuota belum terbaca' }),
    h('b', { textContent: value }));
  const info = [q?.reset_text, q?.extra_value && 'Tambahan · ' + q.extra_value,
    a.tags.map((t) => '#' + t).join(' '), q && 'Diperbarui ' + ago(q.updated_at_ms)].filter(Boolean);
  const main = h('button', { className: 'choose', onclick: () => {
    select(a.id, false);
    go('chat');
  } }, heading, quota,
    h('span', { className: 'details' }, ...info.map((textContent) => h('span', { textContent }))));
  if (!a.logged_in) quota.remove();
  const more = h('button', { className: 'bare more', ariaLabel: 'Atur akun ' + a.alias, onclick: () => editAccount(a) }, icon('more'));
  const row = h('li', { className: 'account' }, main, more);
  if (a.id === current) row.setAttribute('aria-current', 'true');
  if (pending) row.setAttribute('aria-busy', 'true');
  if (info.length) main.title = info.join('\n');
  return row;
}

const stopReply = async (id) => {
  const res = await api('POST', `/accounts/${id}/actions/click`, { stop: true, here: true });
  clearWorkingImmediately(id);
  loadGlance();
  return res;
};

/**
 * Satu sumber status real-time Muse per akun untuk seluruh halaman (Beranda, Akun, Chat, Grup, Tugas).
 * Dilindungi dari polling yang terlambat/gagal sesaat agar status Working tidak berkedip ke Idle.
 */
let glance = {};
let glanceTimer;
let glanceInFlight = false;
let glanceNeedsFollowup = false;
const workingIdleStreak = new Map(); // accountId -> consecutive explicit working:false reads
const workingMissStreak = new Map(); // accountId -> consecutive missing/late polls while working
const approvalFirstSeen = new Map(); // `${accountId}:${requestId}` -> timestampMs

function normalizeApprovalEntry(accountId, raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title || 'Permintaan persetujuan Muse').trim();
  const detail = String(raw.detail || '').trim();
  const buttons = Array.isArray(raw.buttons) ? raw.buttons.map((b) => String(b || '').trim()).filter(Boolean) : [];
  const source = raw.source || (buttons.length ? 'inline' : 'background_review');
  const actionable = raw.actionable !== undefined ? Boolean(raw.actionable && buttons.length) : (source === 'inline' && buttons.length > 0);
  const id = String(raw.id || `${source}:${title}|${detail}|${buttons.join('|')}`).trim();
  const seenKey = `${accountId}:${id}`;
  let requestedAtMs = Number(raw.requestedAtMs) || approvalFirstSeen.get(seenKey);
  if (!requestedAtMs) {
    requestedAtMs = now;
    approvalFirstSeen.set(seenKey, requestedAtMs);
  }
  return { id, accountId, title, detail, buttons, source, actionable, requestedAtMs };
}

function normalizeApprovalsForAccount(accountId, list, now = Date.now()) {
  if (!Array.isArray(list) || !list.length) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const item = normalizeApprovalEntry(accountId, raw, now);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function pruneApprovalTimestamps(merged) {
  const activeKeys = new Set();
  for (const [id, entry] of Object.entries(merged || {})) {
    for (const req of entry?.approvals || []) {
      activeKeys.add(`${id}:${req.id}`);
    }
  }
  for (const key of [...approvalFirstSeen.keys()]) {
    if (!activeKeys.has(key)) approvalFirstSeen.delete(key);
  }
}

function dismissApprovalLocally(accountId, requestId) {
  const cur = glance[accountId];
  if (!cur || !Array.isArray(cur.approvals)) return;
  const remaining = cur.approvals.filter((a) => a.id !== requestId);
  approvalFirstSeen.delete(`${accountId}:${requestId}`);
  glance = {
    ...glance,
    [accountId]: { ...cur, approvals: remaining },
  };
  renderBoard();
  window.syncOffice?.();
}

function clearWorkingImmediately(id) {
  workingIdleStreak.delete(id);
  workingMissStreak.delete(id);
  if (glance[id]) {
    glance[id] = { ...glance[id], working: false, activeTask: null };
    renderBoard();
    window.syncOffice?.();
  }
}

function mergeGlanceSnapshot(next) {
  const merged = {};
  const loggedInIds = new Set(state.accounts.filter((a) => a.logged_in).map((a) => a.id));
  const allIds = new Set([...Object.keys(glance), ...Object.keys(next || {})]);

  const now = Date.now();
  for (const id of allIds) {
    const prev = glance[id];
    const freshRaw = next?.[id];
    const fresh = freshRaw
      ? { ...freshRaw, approvals: normalizeApprovalsForAccount(id, freshRaw.approvals, now) }
      : null;

    if (fresh) {
      workingMissStreak.delete(id);
      const hasApproval = Boolean(fresh.approvals?.length);
      if (fresh.working || hasApproval) {
        workingIdleStreak.delete(id);
        merged[id] = fresh;
      } else if (prev?.working && loggedInIds.has(id)) {
        // Butuh 2 konfirmasi non-working berturut-turut agar transisi antar-langkah tool Muse tidak memutus status kerja.
        const streak = (workingIdleStreak.get(id) || 0) + 1;
        if (streak < 2) {
          workingIdleStreak.set(id, streak);
          merged[id] = {
            ...fresh,
            working: true,
            activeTask: fresh.activeTask || prev.activeTask || null,
            last: fresh.last || prev.last || '',
          };
        } else {
          workingIdleStreak.delete(id);
          merged[id] = fresh;
        }
      } else {
        workingIdleStreak.delete(id);
        merged[id] = fresh;
      }
    } else if (prev?.working && loggedInIds.has(id)) {
      // WebView sesaat tidak merespons / polling terlambat -> pertahankan working hingga 3 siklus (~6 detik).
      const miss = (workingMissStreak.get(id) || 0) + 1;
      if (miss <= 3) {
        workingMissStreak.set(id, miss);
        merged[id] = prev;
      } else {
        workingMissStreak.delete(id);
        workingIdleStreak.delete(id);
      }
    } else if (prev && loggedInIds.has(id) && prev.last) {
      // Pertahankan ringkasan percakapan terakhir jika slot sedang sementara tidak terbaca.
      merged[id] = { ...prev, working: false, approvals: [] };
    }
  }
  pruneApprovalTimestamps(merged);
  return merged;
}

function syncGlanceFromChat(id, chat) {
  if (!id || !chat) return;
  const prev = glance[id] || { ok: true, approvals: [], last: '' };
  const lastAssistant = [...(chat.messages || [])].reverse().find((m) => m.role !== 'user');
  const nextApprovals = chat.pending_approval
    ? (prev.approvals?.length
      ? prev.approvals
      : normalizeApprovalsForAccount(id, [{
          id: `chat:${id}:pending`,
          title: 'Muse menunggu persetujuan Anda.',
          detail: 'Buka tampilan Muse untuk meninjau dan merespons tindakan yang diminta.',
          buttons: [],
          source: 'chat_fallback',
          actionable: false,
        }]))
    : [];
  const nextEntry = {
    ...prev,
    ok: true,
    working: Boolean(chat.working),
    approvals: nextApprovals,
    last: lastAssistant?.text?.slice(0, 160) || prev.last || '',
  };
  if (nextEntry.working || nextApprovals.length) {
    workingIdleStreak.delete(id);
    workingMissStreak.delete(id);
  }
  const nextMap = { ...glance, [id]: nextEntry };
  if (JSON.stringify(nextMap) !== JSON.stringify(glance)) {
    glance = nextMap;
    if (typeof AgentStatus !== 'undefined') AgentStatus.ingestSnapshot(state.accounts, glance, unreadAccounts, busy, waitingLogin);
    if (typeof WorkspaceTasks !== 'undefined') WorkspaceTasks.syncLiveApprovals(glance);
    renderBoard();
    window.syncOffice?.();
  }
}

async function loadGlance() {
  clearTimeout(glanceTimer);
  if (document.body.dataset.screen !== 'siap' || document.visibilityState !== 'visible') return;
  if (glanceInFlight) {
    glanceNeedsFollowup = true;
    return;
  }
  glanceInFlight = true;
  try {
    const raw = await api('GET', '/glance');
    const next = mergeGlanceSnapshot(raw);
    const changed = JSON.stringify(next) !== JSON.stringify(glance);
    glance = next;
    if (typeof AgentStatus !== 'undefined') AgentStatus.ingestSnapshot(state.accounts, glance, unreadAccounts, busy, waitingLogin);
    if (typeof WorkspaceTasks !== 'undefined') WorkspaceTasks.syncLiveApprovals(glance);
    if (changed) {
      renderBoard();
      window.syncOffice?.();
    }
  } catch {
    // Jangan ubah status bekerja menjadi idle saat polling gagal atau terlambat.
    if (typeof AgentStatus !== 'undefined') AgentStatus.markPollError();
  } finally {
    glanceInFlight = false;
    if (glanceNeedsFollowup) {
      glanceNeedsFollowup = false;
      glanceTimer = setTimeout(loadGlance, 350);
    } else if (document.body.dataset.screen === 'siap' && document.visibilityState === 'visible') {
      glanceTimer = setTimeout(loadGlance, 2000);
    }
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') loadGlance();
});

function stationStatus(a, remaining, seen) {
  const count = unreadAccounts[a.id]?.count;
  return seen?.approvals?.length ? ['ask', 'Butuh persetujuan'] : seen?.working ? ['working', 'Sedang bekerja']
    : busy.has(a.id) ? ['refreshing', 'Memperbarui…'] : waitingLogin.has(a.id) ? ['login', 'Menunggu login…']
    : !a.logged_in ? ['login', 'Perlu login'] : count ? ['unread', `${count} balasan baru`]
    : remaining && remaining.left <= 0 ? ['rest', 'Kuota habis'] : ['ready', 'Siap'];
}

/** Kartu memakai ringkasan Muse yang sedang terbuka, role personalisasi, dan kuota terakhir. */
function station(a, index, f, seen, [tone, label]) {
  const request = seen?.approvals?.[0];
  const open = () => { select(a.id, false); go('chat'); };
  const portrait = face(a, f, 'button', { type: 'button', ariaLabel: `Buka Muse ${a.alias}`, onclick: open });
  const role = typeof AgentProfiles !== 'undefined' ? AgentProfiles.roleLabel(a) : '';
  const live = typeof AgentStatus !== 'undefined' ? AgentStatus.getStatus(a.id) : null;
  const says = request?.title || seen?.activeTask || seen?.last;
  const writing = seen?.working && !request;
  const fresh = says && spoken[a.id] !== undefined && spoken[a.id] !== says;
  if (says) spoken[a.id] = says;
  const quotaPct = f ? Math.max(0, Math.min(100, f.left)) : null;
  const resetText = a.quota?.reset_text || '';
  const lastAct = live?.lastActivityMs ? ago(live.lastActivityMs) : (a.quota?.updated_at_ms ? ago(a.quota.updated_at_ms) : '');
  const card = h('li', { className: `station ${tone}` },
    h('div', { className: 'station-head' }, portrait,
      h('div', { className: 'station-who' },
        h('div', { className: 'station-title-row' },
          h('h3', { textContent: a.alias, title: a.alias }),
          role && role !== 'Agen Muse' ? h('span', { className: 'station-role', textContent: role }) : null,
        ),
        h('span', { className: 'station-state', textContent: `${live?.stale ? 'Memperbarui · ' : ''}${label}${lastAct ? ` · ${lastAct}` : ''}` })),
      h('div', { className: 'station-quota' },
        h('strong', { textContent: f ? f.left + '%' : '—' }),
        h('span', { textContent: resetText || (f?.extra ? 'kuota tambahan' : f ? 'sisa kuota' : 'belum terbaca') })),
      h('button', { className: 'bare', ariaLabel: 'Personalisasi ' + a.alias, title: 'Personalisasi agen', onclick: () => AgentProfiles?.openModal?.(a.id) }, icon('palette')),
      h('button', { className: 'bare', ariaLabel: 'Atur akun ' + a.alias, title: 'Atur akun', onclick: () => editAccount(a) }, icon('more'))),
    h('div', { className: 'quota-bar station-quota-bar', role: 'progressbar', ariaValueNow: String(quotaPct ?? 0), ariaValueMin: '0', ariaValueMax: '100' },
      h('span', { className: quotaPct !== null && quotaPct <= 20 ? 'low' : '', style: `width:${quotaPct ?? 0}%` })),
    h('div', { className: 'bubble' + (fresh ? ' fresh' : '') },
      h('div', { className: 'preview-label' }, icon(request ? 'shield' : writing ? 'activity' : 'chat'),
        request ? 'Permintaan persetujuan' : writing ? 'Tugas aktif' : 'Percakapan terakhir', writing ? dots() : null),
      h('p', { textContent: says || (writing ? 'Muse sedang menyiapkan balasan.' : 'Belum ada percakapan yang terbaca.'), title: says || '' })),
    h('div', { className: 'station-footer' }, networkChip(a),
      h('div', { className: 'station-actions' },
        ...(request && request.actionable && request.buttons.length ? request.buttons.map((text, i) => h('button', {
          className: i ? '' : 'answer', textContent: text,
          onclick: guard(async () => {
            await api('POST', `/accounts/${a.id}/actions/click`, { id: request.id, title: request.title, label: text, here: true });
            dismissApprovalLocally(a.id, request.id);
            loadGlance();
          }),
        })) : writing ? [h('button', { textContent: 'Hentikan', onclick: guard(() => stopReply(a.id)) })] : []),
        a.logged_in ? h('button', {
          type: 'button',
          className: 'bare',
          title: `Beri tugas ke ${a.alias}`,
          ariaLabel: `Beri tugas ke ${a.alias}`,
          onclick: () => { go('beranda'); CommandBar?.targetAgent?.(a.id); },
        }, icon('send')) : null,
        state.local && a.logged_in ? h('button', {
          className: 'bare', ariaLabel: `Jendela kecil ${a.alias}`, title: 'Jendela kecil', onclick: guard(() => api('POST', `/accounts/${a.id}/pip`)),
        }, icon('pip')) : null,
        h('button', { className: 'open-station', onclick: open }, tone === 'login' ? 'Masuk' : 'Buka Muse', icon('next')))));
  card.style.setProperty('--i', Math.min(index, 8));
  return card;
}
const dots = () => h('span', { className: 'dots', role: 'img', ariaLabel: 'Sedang menulis' }, ...[0, 1, 2].map((n) => {
  const dot = h('i');
  dot.style.setProperty('--n', n);
  return dot;
}));
/** Ucapan terakhir tiap Muse, agar balon hanya bergerak saat isinya berganti. */
const spoken = {};
const stations = new Map();

function renderBoard() {
  const all = state.accounts;
  const cards = all.map((a) => {
    const f = a.logged_in ? fuel(a.quota) : null;
    const seen = a.logged_in ? glance[a.id] : null;
    return { a, f, seen, status: stationStatus(a, f, seen) };
  });
  const count = (...statuses) => cards.filter(({ status }) => statuses.includes(status[0])).length;
  const quota = cards.reduce((highest, { f }) => Math.max(highest, f?.left ?? -1), -1);
  $('overview-total').textContent = all.length;
  $('overview-ready').textContent = cards.filter(({ status, f }) => ['ready', 'unread'].includes(status[0]) && (f?.left ?? 1) > 0).length;
  $('overview-working').textContent = count('working');
  $('overview-waiting').textContent = count('ask');
  $('overview-quota').textContent = quota < 0 ? '—' : `${quota}%`;
  const top = best();
  $('board-sub').textContent = all.length ? 'Pantau akun, aktivitas, dan kuota Muse dalam satu ruang kerja.'
    : 'Tambahkan akun, lalu masuk ke Muse di jendela yang terbuka di laptop.';
  $('board-best').hidden = !top || all.length < 2;
  $('board-refresh').disabled = !all.length || busy.size > 0;
  $('board-refresh').classList.toggle('spinning', busy.size > 0);
  const term = $('board-search').value.trim().toLocaleLowerCase('id');
  const filter = $('board-filter').value;
  const sortMode = $('board-sort-mode')?.value || ($('board-sort').ariaPressed === 'true' ? 'quota' : 'default');
  const visible = cards.filter(({ a, status }) => {
    const matches = filter === 'all' || filter === status[0] || (filter === 'ready' && status[0] === 'unread' && (fuel(a.quota)?.left ?? 1) > 0);
    const prof = typeof AgentProfiles !== 'undefined' ? AgentProfiles.get(a) : null;
    const role = typeof AgentProfiles !== 'undefined' ? AgentProfiles.roleLabel(a) : '';
    const haystack = [a.alias, role, ...(a.tags || []), ...(prof?.skills || [])];
    return matches && haystack.some((text) => String(text).toLocaleLowerCase('id').includes(term));
  });
  if (sortMode === 'quota') {
    visible.sort((a, b) => (b.f?.left ?? -1) - (a.f?.left ?? -1));
  } else if (sortMode === 'activity') {
    visible.sort((a, b) => {
      const la = (typeof AgentStatus !== 'undefined' ? AgentStatus.getStatus(a.a.id).lastActivityMs : 0) || a.a.quota?.updated_at_ms || 0;
      const lb = (typeof AgentStatus !== 'undefined' ? AgentStatus.getStatus(b.a.id).lastActivityMs : 0) || b.a.quota?.updated_at_ms || 0;
      return lb - la;
    });
  }
  const boardView = localStorage.getItem('mw_board_view') === 'list' ? 'list' : 'grid';
  $('stations').classList.toggle('list-view', boardView === 'list');
  if ($('board-view-grid')) $('board-view-grid').ariaPressed = String(boardView === 'grid');
  if ($('board-view-list')) $('board-view-list').ariaPressed = String(boardView === 'list');
  $('board-empty').hidden = visible.length > 0;
  $('board-empty').textContent = all.length ? 'Tidak ada akun yang cocok dengan pencarian atau filter.' : 'Belum ada akun Muse.';
  for (const id of stations.keys()) {
    if (!all.some((a) => a.id === id)) { stations.delete(id); delete spoken[id]; }
  }
  // Kartu yang isinya sama tidak dibuat ulang, supaya fokus dan geraknya tidak terputus.
  const next = visible.map(({ a, f, seen, status }, i) => {
    const roleKey = typeof AgentProfiles !== 'undefined' ? AgentProfiles.roleLabel(a) : '';
    const actKey = typeof AgentStatus !== 'undefined' ? AgentStatus.getStatus(a.id).lastActivityMs : 0;
    const key = JSON.stringify([a, i, unreadAccounts[a.id]?.count, glance[a.id], busy.has(a.id), waitingLogin.has(a.id), networkName(a), state.local, roleKey, actKey]);
    const old = stations.get(a.id);
    if (old?.key === key) return old.el;
    const el = station(a, i, f, seen, status);
    stations.set(a.id, { key, el });
    return el;
  });
  const box = $('stations');
  next.forEach((el, i) => {
    const there = box.children[i];
    if (there === el) return;
    if (there && !next.includes(there)) there.replaceWith(el); else box.insertBefore(el, there ?? null);
  });
  while (box.children.length > next.length) box.lastChild.remove();
}
$('board-best').onclick = () => $('best').click();
$('board-refresh').onclick = () => $('refresh-all').click();
$('board-add').onclick = () => $('add-account').click();
$('board-search').oninput = renderBoard;
$('board-filter').onchange = renderBoard;
$('board-sort').onclick = () => {
  const button = $('board-sort');
  button.ariaPressed = String(button.ariaPressed !== 'true');
  if ($('board-sort-mode')) $('board-sort-mode').value = button.ariaPressed === 'true' ? 'quota' : 'default';
  renderBoard();
};
$('board-sort-mode')?.addEventListener('change', () => {
  $('board-sort').ariaPressed = String($('board-sort-mode').value === 'quota');
  renderBoard();
});
$('board-view-grid')?.addEventListener('click', () => {
  localStorage.setItem('mw_board_view', 'grid');
  renderBoard();
});
$('board-view-list')?.addEventListener('click', () => {
  localStorage.setItem('mw_board_view', 'list');
  renderBoard();
});

function renderAccounts() {
  renderBoard();
  const tags = [...new Set(state.accounts.flatMap((a) => a.tags))].sort();
  if (!tags.includes(tagFilter)) tagFilter = null;
  $('tags').replaceChildren(...tags.map((t) => h('button', {
    textContent: t, ariaPressed: String(t === tagFilter), onclick: () => { tagFilter = t === tagFilter ? null : t; renderAccounts(); },
  })));
  const statusFilter = $('filter').value;
  const term = $('account-search').value.trim().toLocaleLowerCase('id');
  const list = state.accounts
    .filter((a) => !tagFilter || a.tags.includes(tagFilter))
    .filter((a) => statusFilter === 'all' || (statusFilter === 'unread'
      ? unreadAccounts[a.id]?.count : Boolean(a.logged_in) === (statusFilter === 'ready')))
    .filter((a) => [a.alias, ...a.tags].some((s) => s.toLocaleLowerCase('id').includes(term)))
    .sort((a, b) => {
      const remaining = (item) => item.logged_in ? fuel(item.quota)?.left ?? -1 : -1;
      const order = sortQuota ? remaining(b) - remaining(a) : b.pinned - a.pinned;
      return order || a.alias.localeCompare(b.alias, 'id');
    });
  $('account-count').textContent = state.accounts.length;
  $('network-label').textContent = state.network.enabled ? networkName() : 'VPN mati';
  $('network').classList.toggle('enabled', state.network.enabled);
  $('network').title = state.local ? 'Pengaturan VPN' : 'Pengaturan perangkat';
  const empty = state.accounts.length ? 'Tidak ada akun yang cocok.' : 'Belum ada akun. Pilih Tambah akun untuk masuk ke Muse.';
  $('accounts').replaceChildren(...(list.length ? list.map((a) => accountRow(a))
    : [h('li', { className: 'blank', textContent: empty })]));
  $('refresh-all').disabled = !state.accounts.length || busy.size > 0;
  $('refresh-all').classList.toggle('spinning', busy.size > 0);
  $('best').disabled = !best();
  window.syncOffice?.();
}

$('account-search').oninput = renderAccounts;
$('filter').onchange = renderAccounts;
$('sort-quota').onclick = () => {
  sortQuota = !sortQuota;
  $('sort-quota').ariaPressed = String(sortQuota);
  $('sort-quota').title = sortQuota ? 'Kembali ke urutan nama' : 'Urutkan dari kuota tertinggi';
  renderAccounts();
};
$('network').onclick = () => {
  go('pengaturan');
  if (state.local) $('edit-vpn').scrollIntoView({ block: 'center' });
};
$('first-account').onclick = () => $('add-account').click();
/** Akun login dengan sisa paket terbanyak; kuota tambahan dipakai bila semua paket habis. */
function best() {
  const ready = state.accounts.filter((a) => a.logged_in).map((a) => ({ a, f: fuel(a.quota) })).filter(({ f }) => f?.left > 0);
  ready.sort((x, y) => x.f.extra - y.f.extra || y.f.left - x.f.left);
  return ready[0]?.a;
}
$('best').onclick = () => {
  const a = best();
  select(a.id, false);
  go('chat');
  toast(`${a.alias} punya sisa kuota terbaik.`);
};

function put(a) {
  state.accounts = state.accounts.map((x) => (x.id === a.id ? a : x));
  renderAccounts();
  renderChatHead();
}

async function refresh(id) {
  if (busy.has(id)) return;
  busy.add(id);
  renderAccounts();
  try {
    put(await api('POST', `/accounts/${id}/refresh`));
  } catch (e) {
    const a = state.accounts.find((x) => x.id === id);
    if (a && e.code === 'perlu_login') a.logged_in = false;
    throw e;
  } finally {
    busy.delete(id);
    renderAccounts();
    renderChatHead();
  }
}

/** Satu per satu, karena laptop hanya membuka tiga akun sekaligus. */
async function refreshMany(accounts) {
  const failed = [];
  for (const a of accounts) {
    try { await refresh(a.id); } catch (e) {
      if (e.code === 'putus' || e.code === 'belum_terhubung') throw e;
      failed.push(a.alias);
    }
  }
  return failed;
}

async function login(id) {
  await api('POST', `/accounts/${id}/login`);
  toast('Jendela Muse terbuka di laptop.');
  if (waitingLogin.has(id) || state.accounts.find((a) => a.id === id)?.logged_in) return;
  waitingLogin.add(id);
  renderAccounts();
  // Berhenti setelah sekitar 10 menit.
  for (let i = 0; i < 120 && state.accounts.some((a) => a.id === id); i++) {
    await new Promise((r) => setTimeout(r, 5000));
    try {
      const a = await api('POST', `/accounts/${id}/refresh`);
      waitingLogin.delete(id);
      put(a);
      if (id === current) {
        setNotice(null);
        pollSoon();
      }
      resumeGroupView(id);
      toast(`${a.alias} berhasil login. Jendela di laptop boleh ditutup.`);
      return;
    } catch (e) {
      if (e.code !== 'perlu_login' && e.code !== 'waktu_habis' && e.code !== 'halaman_berubah') break;
    }
  }
  waitingLogin.delete(id);
  renderAccounts();
}

$('add-account').onclick = () => {
  const alias = field('Nama akun', { required: true, maxLength: 60, placeholder: 'Misalnya Kerja' });
  const direct = h('input', { type: 'checkbox', checked: state.network.enabled });
  ask({
    title: 'Tambah akun', ok: 'Tambah dan login',
    body: [...alias.nodes, h('p', { className: 'meta', textContent: 'Login dilakukan di jendela Muse di laptop. Kata sandi Muse tidak pernah diketik di sini.' }),
      ...(state.network.enabled ? [h('label', { className: 'check' }, direct, ' Daftar tanpa VPN dulu'),
        h('p', { className: 'meta', textContent: 'Muse akan melihat alamat internet laptop Anda yang sebenarnya. Setelah masuk waiting list, tekan Pakai VPN di jendela Muse.' })] : [])],
    submit: async () => {
      const a = await api('POST', '/accounts', { alias: alias.input.value, direct: direct.checked });
      state.accounts.push(a);
      $('account-search').value = '';
      tagFilter = null;
      $('filter').value = 'all';
      select(a.id, false);
      guard(login)(a.id);
    },
  });
};

function openMuseInvite(a) {
  const link = field('Tautan undangan Muse Network', { type: 'password', required: true, autocomplete: 'off', placeholder: 'https://muse.ai/peer/accept#…' });
  $('dialog').addEventListener('close', () => { link.input.value = ''; }, { once: true });
  ask({
    title: 'Undangan untuk ' + a.alias, ok: 'Tinjau di Muse',
    body: [...link.nodes, h('p', { textContent: 'Halaman akun ini akan beralih ke undangan. Periksa pengirim dan izin di Muse sebelum menyetujui.' })],
    submit: async () => {
      const text = link.input.value.trim();
      if (!/^https:\/\/muse\.ai\/peer\/accept#[\w.-]{1,4096}$/.test(text)) fail('Gunakan tautan undangan resmi Muse Network.');
      await api('POST', `/accounts/${a.id}/network/invite`, { text });
      link.input.value = '';
    },
  });
}

function editAccount(a) {
  const alias = field('Nama akun', { required: true, maxLength: 60, value: a.alias });
  const tags = field('Tag, pisahkan dengan koma', { value: a.tags.join(', ') });
  const picker = typeof VirtualOffice !== 'undefined' ? VirtualOffice.createCharacterPicker(a, { compact: true }) : null;
  const close = (action) => () => { $('dialog').close(); guard(action)(); };
  ask({
    title: a.alias, ok: 'Simpan',
    body: [
      ...alias.nodes,
      ...tags.nodes,
      ...(picker ? [h('div', { className: 'char-group-label', textContent: 'Karakter Virtual AI Office' }), picker.node] : []),
      h('div', { className: 'row' },
        h('button', { type: 'button', textContent: 'Personalisasi agen', onclick: () => { $('dialog').close(); AgentProfiles?.openModal?.(a.id); } }),
        h('button', { type: 'button', textContent: 'Perbarui kuota', onclick: close(() => refresh(a.id)) }),
        h('button', { type: 'button', textContent: a.logged_in ? 'Buka di laptop' : 'Login di laptop', onclick: close(() => login(a.id)) }),
        state.local ? h('button', { type: 'button', textContent: 'Buka undangan Muse', onclick: close(() => openMuseInvite(a)) }) : null,
        h('button', { type: 'button', textContent: 'Redeem kode', onclick: close(() => redeem(a)) }),
        h('button', { type: 'button', textContent: 'Ekspor obrolan', onclick: close(() => exportAccount(a)) }),
        state.local ? h('button', { type: 'button', textContent: 'Atur VPN', onclick: () => { $('dialog').close(); editAccountVpn(a); } }) : '',
        state.network.enabled || state.account_networks[a.id] ? h('button', { type: 'button', textContent: a.direct ? 'Pakai VPN' : 'Tanpa VPN', onclick: close(() => setDirect(a, !a.direct)) }) : '',
        h('button', { type: 'button', textContent: a.pinned ? 'Lepas pin' : 'Pin di atas', onclick: close(async () => put(await api('PATCH', `/accounts/${a.id}`, { pinned: !a.pinned }))) }),
        h('button', { type: 'button', className: 'danger', textContent: 'Hapus', onclick: () => { $('dialog').close(); removeAccount(a); } })),
    ],
    submit: async () => {
      const payload = {
        alias: alias.input.value,
        tags: [...new Set(tags.input.value.split(',').map((t) => t.trim()).filter(Boolean))],
      };
      if (picker) payload.character = { sprite_id: picker.getValue() };
      const saved = await api('PATCH', `/accounts/${a.id}`, payload);
      put(saved);
    },
  });
}

/** Hanya menyalin kode dan membuka halaman asli. Menerima kodenya tetap diklik sendiri. */
function redeem(a) {
  const code = field('Kode redeem', { required: true, maxLength: 200, autocomplete: 'off' });
  ask({
    title: `Redeem di ${a.alias}`, ok: 'Buka Muse',
    body: [h('p', { textContent: 'Kode disalin, lalu halaman Muse akun ini dibuka. Tempel kodenya di menu redeem Muse dan terima sendiri.' }), ...code.nodes],
    submit: async () => {
      const text = code.input.value.trim();
      const copied = await navigator.clipboard?.writeText(text).then(() => true, () => false);
      select(a.id, false);
      setMode('asli');
      go('chat');
      toast(copied ? 'Kode tersalin. Tempel di menu redeem Muse.' : `Salin kode ini: ${text}`);
    },
  });
}

/** Melewatkan VPN berarti Muse melihat alamat internet biasa, jadi selalu dikonfirmasi. */
function setDirect(a, direct) {
  const save = async () => { put(await api('PATCH', `/accounts/${a.id}`, { direct })); pollSoon(); };
  if (!direct) {
    // Akun yang belum pernah terbaca biasanya masih di waiting list, jadi Muse langsung dibuka ulang lewat VPN.
    return save().then(() => (a.logged_in && a.quota ? null : login(a.id)));
  }
  ask({
    title: `Buka ${a.alias} tanpa VPN?`, ok: 'Tanpa VPN', danger: true,
    body: [h('p', { textContent: 'Muse akan melihat alamat internet laptop Anda yang sebenarnya untuk akun ini.' })], submit: save,
  });
}

function removeAccount(a) {
  ask({
    title: `Hapus ${a.alias}?`, ok: 'Hapus akun', danger: true,
    body: [h('p', { textContent: 'Sesi login akun ini dihapus dari laptop. Akun Muse dan obrolannya tidak ikut terhapus.' })],
    submit: async () => {
      await api('DELETE', `/accounts/${a.id}`);
      state.accounts = state.accounts.filter((x) => x.id !== a.id);
      for (const g of state.groups) g.members = g.members.filter((m) => m !== a.id);
      renderGroups();
      if (current === a.id) select(state.accounts[0]?.id ?? null);
      renderAccounts();
      renderTasks();
    },
  });
}

$('refresh-all').onclick = guard(async () => {
  const failed = await refreshMany([...state.accounts]);
  toast(failed.length ? `Gagal diperbarui: ${failed.join(', ')}.` : 'Semua kuota sudah diperbarui.');
});
