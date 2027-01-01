// --- Grup: AI Team Collaboration (Internal Team Workspace) & Muse Network ---

const MODES = {
  parallel: ['Parallel', 'Beberapa agen mengerjakan tugas secara bersamaan.'],
  relay: ['Sequential', 'Agen bekerja berurutan; agen berikutnya menerima hasil agen sebelumnya.'],
  leader: ['Team Leader', 'Ketua membagi tugas, lalu menyusun hasil akhir dari pekerjaan anggota.'],
  review: ['Tinjau', 'Semua menjawab, lalu anggota pertama meninjau dan menyimpulkan.'],
  hybrid: ['Hybrid', 'Bagikan referensi Muse Network ke seluruh tim internal lalu rangkum hasilnya.'],
  network: ['Muse Network', 'Komunikasi peer-to-peer antar-pemilik melalui Muse Network.'],
};

const TEAM_TABS = [
  ['percakapan', 'Percakapan'],
  ['tugas', 'Tugas'],
  ['anggota', 'Anggota'],
  ['dokumen', 'Dokumen'],
  ['hasil', 'Hasil'],
  ['pengaturan', 'Pengaturan'],
];

let groupId = null;
let groupTimer;
let groupShown = '';
let groupRun = 0;
let groupTranscript = true;
let groupActiveTab = 'percakapan';
let groupLiveGrid = false;
let networkTab = false;
let groupViews = false;
let groupDeliveryMode = 'parallel'; // 'direct' | 'parallel' | 'sequential'
let groupReplyTo = null; // { id, name, text } | null
let groupTextAttachments = []; // { name, content }
let groupMentionOpen = false;
let groupMentionItems = [];
let groupMentionIdx = 0;
let groupMentionRange = null;
let groupSending = false;

/** Ruang chat Muse Network (hanya untuk grup mode === 'network'). */
const newPeerChat = () => ({ names: [], teamOpen: null, connecting: '', invite: null, logs: new Map(), avatars: {}, actions: new Map(), files: [], turn: 0, pending: null, asked: false, key: '', error: '' });
let peerChat = newPeerChat();
const peerChats = new Map();

const isNetworkGroup = (g) => g?.mode === 'network';
const chatLeader = (g) => (state.local ? g?.members.map((id) => state.accounts.find((a) => a.id === id)).find(Boolean) : undefined);

let groupTileKey = '';
let groupHistory = [];
let groupApprovals = [];
let groupTabKey = '';
const autoOpenedMembers = new Set();
const groupTiles = new Map();
const groupRepliesRead = new Map();
const GROUP_LIVE_LIMIT = 2;

const group = () => state.groups.find((g) => g.id === groupId);
const alias = (id) => state.accounts.find((a) => a.id === id)?.alias ?? state.agents.find((a) => a.id === id)?.name ?? 'Dihapus';
const candidates = () => [...state.accounts.map((a) => ({ id: a.id, name: a.alias })), ...state.agents];

let groupTo = [];
const chosenMembers = (g) => g.members.filter((m) => !groupTo.length || groupTo.includes(m));

function memberRole(g, id) {
  if (g?.roles?.[id]) return g.roles[id];
  if (typeof AgentProfiles !== 'undefined') {
    const acc = state.accounts.find((a) => a.id === id);
    if (acc) {
      const r = AgentProfiles.roleLabel(acc);
      if (r && r !== 'Agen Muse') return r;
    }
  }
  const agent = state.agents.find((a) => a.id === id);
  if (agent) return AGENT_KINDS[agent.kind] ?? 'AI';
  return id === g?.members?.[0] ? 'Ketua Tim' : 'Anggota Tim';
}

function museCalls(g) {
  if (!g) return 0;
  const isMuse = (id) => state.accounts.some((a) => a.id === id);
  const chosen = chosenMembers(g);
  return chosen.filter(isMuse).length + (['review', 'leader', 'hybrid'].includes(g.mode) && groupDeliveryMode !== 'direct' && chosen.length > 1 && isMuse(chosen[0]) ? 1 : 0);
}

function modeOptions(select, descriptions, includeNetwork = false) {
  select.replaceChildren();
  for (const [value, [label, hint]] of Object.entries(MODES)) {
    if (value === 'network' && !includeNetwork) continue;
    select.add(new Option(descriptions ? `${label} · ${hint}` : label, value));
  }
}

function patchGroupMeta(g, patch) {
  return api('PATCH', `/groups/${g.id}`, {
    name: patch.name ?? g.name,
    mode: patch.mode ?? g.mode,
    members: patch.members ?? g.members,
    roles: patch.roles ?? g.roles,
    goal: patch.goal ?? g.goal ?? '',
    instructions: patch.instructions ?? g.instructions ?? '',
    shared_context: patch.shared_context ?? (g.shared_context !== false),
    max_discussion_rounds: patch.max_discussion_rounds ?? (g.max_discussion_rounds || 2),
    quota_limit_percent: patch.quota_limit_percent ?? (g.quota_limit_percent ?? 10),
    documents: patch.documents ?? (g.documents || []),
    deliverables: patch.deliverables ?? (g.deliverables || []),
    tasks: patch.tasks ?? (g.tasks || []),
  }).then((saved) => {
    const idx = state.groups.findIndex((x) => x.id === g.id);
    if (idx >= 0) state.groups[idx] = { ...state.groups[idx], ...saved };
    groupTabKey = '';
    renderGroups();
    return saved;
  });
}

$('smart-mode').onchange = guard(async () => {
  const g = group();
  if (!g || isNetworkGroup(g)) return;
  const mode = $('smart-mode').value;
  $('smart-mode').disabled = true;
  try {
    await patchGroupMeta(g, { mode });
    groupDeliveryMode = mode === 'relay' ? 'sequential' : 'parallel';
    if (group() === g) {
      setGroupTo([]);
      pollGroup();
    }
  } finally {
    $('smart-mode').disabled = false;
  }
});

function setGroupTo(ids) {
  groupTo = [...new Set(ids)];
  if (groupTo.length === 1) groupDeliveryMode = 'direct';
  else if (groupTo.length > 1 && groupDeliveryMode === 'direct') {
    groupDeliveryMode = group()?.mode === 'relay' ? 'sequential' : 'parallel';
  }
  renderGroups();
}

function setGroupReply(msg) {
  groupReplyTo = msg ? { id: msg.id, name: msg.account_id ? msg.name : 'Anda', text: msg.text } : null;
  renderComposerBars();
  if (msg) $('group-text')?.focus();
}

function renderComposerBars() {
  const g = group();
  const isTeam = Boolean(g && !networkTab);
  const replyBar = $('group-reply-bar');
  if (replyBar) {
    if (isTeam && groupReplyTo) {
      replyBar.hidden = false;
      replyBar.replaceChildren(
        h('span', { className: 'group-reply-copy', textContent: `Membalas ${groupReplyTo.name}: "${groupReplyTo.text.slice(0, 90)}${groupReplyTo.text.length > 90 ? '…' : ''}"` }),
        h('button', { type: 'button', className: 'bare', ariaLabel: 'Batal membalas', onclick: () => setGroupReply(null) }, icon('close')),
      );
    } else {
      replyBar.hidden = true;
      replyBar.replaceChildren();
    }
  }

  const deliveryRow = $('group-delivery-row');
  const modeWrap = $('group-delivery-mode');
  const sharedBadge = $('group-shared-badge');
  if (deliveryRow && modeWrap) {
    deliveryRow.hidden = !isTeam;
    if (isTeam) {
      modeWrap.replaceChildren(...[
        ['direct', 'Direct', 'Hanya 1 agen yang disebut'],
        ['parallel', 'Parallel', 'Beberapa agen sekaligus'],
        ['sequential', 'Sequential', 'Berurutan, meneruskan hasil'],
      ].map(([id, label, title]) => h('button', {
        type: 'button',
        ariaPressed: String(groupDeliveryMode === id),
        title,
        textContent: label,
        onclick: () => {
          groupDeliveryMode = id;
          if (id === 'direct' && groupTo.length !== 1 && g.members.length) {
            groupTo = [groupTo[0] || g.members[0]];
          }
          renderGroups();
        },
      })));
      if (sharedBadge) {
        const docsOn = (g.documents || []).filter((d) => d.shared).length;
        sharedBadge.textContent = g.shared_context === false
          ? 'Shared Context: Mati'
          : `Shared Context: Aktif${docsOn ? ` · ${docsOn} dok` : ''}`;
      }
    }
  }

  const filesEl = $('group-files');
  if (filesEl) {
    if (networkTab) {
      renderPeerFiles();
    } else {
      filesEl.hidden = !groupTextAttachments.length;
      filesEl.replaceChildren(...groupTextAttachments.map((file) => h('button', {
        type: 'button',
        textContent: `${file.name} ✕`,
        ariaLabel: 'Batalkan ' + file.name,
        onclick: () => {
          groupTextAttachments = groupTextAttachments.filter((f) => f !== file);
          renderComposerBars();
        },
      })));
    }
  }
}

function renderProjectTabs(g) {
  const bar = $('group-project-tabs');
  if (!bar) return;
  const show = Boolean(g && !networkTab);
  bar.hidden = !show;
  if (!show) return;
  const counts = {
    tugas: (g.tasks || []).filter((t) => t.status !== 'done').length,
    anggota: g.members.length,
    dokumen: (g.documents || []).filter((d) => d.shared).length,
    hasil: (g.deliverables || []).length,
  };
  bar.replaceChildren(...TEAM_TABS.map(([id, label]) => h('button', {
    type: 'button',
    role: 'tab',
    className: 'group-proj-tab',
    ariaSelected: String(groupActiveTab === id),
    onclick: () => {
      groupActiveTab = id;
      groupTabKey = '';
      if (id !== 'anggota') groupLiveGrid = false;
      showGroupLayout();
      renderProjectTabs(g);
      renderGroupTabPanel(g);
    },
  },
  h('span', { textContent: label }),
  counts[id] ? h('small', { textContent: String(counts[id]) }) : null)));
}

function renderGroups() {
  const g = group();
  if (!g) { groupId = null; networkTab = false; }
  const isNet = isNetworkGroup(g);
  networkTab = Boolean(isNet && chatLeader(g)) && !groupViews;

  if (networkTab || g?.mode === 'hybrid') groupTo = [];
  groupTo = groupTo.filter((id) => g?.members.includes(id));

  $('group-to').replaceChildren(...(groupTo.length ? ['Penerima:', ...groupTo.map((id) => h('button', {
    type: 'button', textContent: `@${alias(id)} ✕`, ariaLabel: `Batal memilih ${alias(id)}`,
    onclick: () => { setGroupTo(groupTo.filter((x) => x !== id)); $('group-text').focus(); },
  }))] : []));

  $('group-name').textContent = g ? g.name : 'AI Team Collaboration';
  if (!$('smart-mode').options.length) modeOptions($('smart-mode'), false, false);

  $('group-source').hidden = !isNet || !chatLeader(g);
  $('group-source').textContent = groupViews ? 'Chat Muse Network' : 'Tampilan Muse';
  const network = networkTab;

  if (g && !isNet) $('smart-mode').value = g.mode ?? 'parallel';
  $('network-input').hidden = network || g?.mode !== 'hybrid';
  $('group-skill').hidden = network || !state.skills.length;
  $('group-attach').hidden = !network;
  $('group-attach-text').hidden = !g || network;

  const modeLabel = g ? (MODES[g.mode]?.[0] || 'Parallel') : '';
  $('group-meta').textContent = !g
    ? (state.groups.length ? `${state.groups.length} grup · Team Workspace & Muse Network terpisah` : 'Buat tim kerja AI internal atau grup Muse Network.')
    : network
      ? `Muse Network (Antar-Pemilik) · lewat ${chatLeader(g).alias}`
      : `Team Workspace · ${g.members.length} agen · ${modeLabel}${g.goal ? ` · ${g.goal.length > 52 ? g.goal.slice(0, 52) + '…' : g.goal}` : ''}`;

  $('group-text').placeholder = network
    ? 'Tulis pesan untuk Muse Network'
    : groupDeliveryMode === 'direct'
      ? `Direct ke ${groupTo.length ? groupTo.map((id) => '@' + alias(id)).join(', ') : '@nama agen'}…`
      : groupDeliveryMode === 'sequential'
        ? 'Sequential: instruksi akan diteruskan berurutan antar-agen…'
        : 'Tulis instruksi tim, ketik @nama untuk Direct…';

  renderProjectTabs(g);
  renderComposerBars();
  renderMemberGrid(g);
  showGroupLayout();

  $('groups').hidden = Boolean(g);
  $('add-group').hidden = Boolean(g);
  $('group-prompts').hidden = !g || !state.prompts.length || (!network && groupActiveTab !== 'percakapan');
  for (const id of ['all-groups', 'edit-group', 'group-discuss', 'group-layout', 'group-composer']) $(id).hidden = !g;
  if (g && !network && groupActiveTab !== 'percakapan') {
    $('group-composer').hidden = true;
  }
  $('group-composer').classList.toggle('attachable', Boolean(g));
  $('smart-tools').hidden = !g || network || groupActiveTab !== 'percakapan';
  $('group-layout').hidden = true; // Diganti tab Proyek & tombol Tampilan Muse di tab Anggota
  $('group-discuss').hidden = !g || network;
  $('smart-progress').textContent = g ? `${museCalls(g)} panggilan Muse · ${MODES[g.mode]?.[1] || ''}` : '';

  if (network) renderPeerBar(g);
  if (g && !network && groupActiveTab !== 'percakapan') renderGroupTabPanel(g);

  if (!g) {
    $('groups').replaceChildren(...(state.groups.length ? state.groups.map(groupCard) : [
      h('li', { className: 'team-empty' }, icon('group'), h('b', { textContent: 'Bentuk tim AI pertamamu' }),
        h('p', { textContent: 'Buat Team Workspace internal berisi agen-agen Muse milikmu sendiri (tanpa pairing kontak), atau buat grup Muse Network terpisah.' })),
    ]));
  }
}

function groupCard(team) {
  const isNet = isNetworkGroup(team);
  const [label, description] = MODES[team.mode] || MODES.parallel;
  const names = team.members.map(alias);
  const faces = team.members.slice(0, 5).map((id) => {
    const el = avatar(state.accounts.find((x) => x.id === id) ?? { id, alias: alias(id) });
    el.querySelector('i')?.remove();
    return el;
  });
  const room = faces[0]?.className.match(/tone-\d/)?.[0] ?? 'tone-2';
  const extra = names.length - faces.length;
  return h('li', {}, h('button', { type: 'button', onclick: () => openGroup(team.id) },
    h('span', { className: 'team-faces ' + room }, ...faces, extra > 0 ? h('span', { className: 'more-faces', textContent: '+' + extra }) : null),
    h('span', { className: 'team-card-head' },
      h('b', { textContent: team.name }),
      h('span', { className: `team-kind-pill ${isNet ? 'net' : 'internal'}`, textContent: isNet ? 'Muse Network' : 'Team Workspace' }),
    ),
    h('span', { className: 'team-names', textContent: `${names.slice(0, 4).join(', ')}${names.length > 4 ? ` +${names.length - 4}` : ''} · ${team.members.length} anggota` }),
    h('span', { className: 'meta', textContent: team.goal ? `${label} · ${team.goal}` : `${label} · ${description}` })));
}

// --- 6 Project Tabs Panel (Tugas, Anggota, Dokumen, Hasil, Pengaturan) ---
function renderGroupTabPanel(g) {
  const panel = $('group-tab-panel');
  if (!panel || !g || networkTab || groupActiveTab === 'percakapan') {
    if (panel) panel.hidden = true;
    return;
  }
  panel.hidden = false;
  const sig = JSON.stringify([groupActiveTab, groupLiveGrid, g.id, g.name, g.mode, g.goal, g.instructions, g.shared_context, g.max_discussion_rounds, g.quota_limit_percent, g.members, g.roles, g.tasks, g.documents, g.deliverables]);
  if (sig === groupTabKey) return;
  groupTabKey = sig;

  if (groupActiveTab === 'tugas') {
    const tasks = g.tasks || [];
    const addBtn = h('button', {
      type: 'button', className: 'primary',
      onclick: () => {
        const title = field('Judul tugas tim', { required: true, maxLength: 140, placeholder: 'Misalnya Riset 3 topik teknologi terbaru' });
        const desc = field('Detail instruksi', { rows: 3, placeholder: 'Target hasil atau referensi…' }, 'textarea');
        const assignee = field('Ditugaskan ke', {}, 'select');
        assignee.input.append(h('option', { value: '', textContent: 'Semua anggota tim' }), ...g.members.map((id) => h('option', { value: id, textContent: `${alias(id)} · ${memberRole(g, id)}` })));
        ask({
          title: `Tambah tugas · ${g.name}`, ok: 'Simpan tugas',
          body: [...title.nodes, ...desc.nodes, ...assignee.nodes],
          submit: async () => {
            if (!title.input.value.trim()) fail('Judul tugas wajib diisi.');
            const next = [{
              id: '',
              title: title.input.value.trim(),
              description: desc.input.value.trim(),
              assignee_id: assignee.input.value || null,
              status: 'queued',
              result: '',
              created_at_ms: Date.now(),
            }, ...tasks];
            await patchGroupMeta(g, { tasks: next });
            toast('Tugas grup ditambahkan.');
          },
        });
      },
    }, icon('plus'), 'Tambah tugas');

    const rows = tasks.map((t) => {
      const sel = h('select', {
        ariaLabel: `Status tugas ${t.title}`,
        onchange: guard(async (e) => {
          const next = tasks.map((x) => (x.id === t.id ? { ...x, status: e.target.value } : x));
          await patchGroupMeta(g, { tasks: next });
        }),
      }, ...[['queued', 'Menunggu'], ['working', 'Dikerjakan'], ['done', 'Selesai'], ['failed', 'Gagal']].map(([v, l]) => h('option', { value: v, textContent: l, selected: t.status === v })));
      return h('article', { className: `gtab-card st-${t.status}` },
        h('div', { className: 'gtab-card-head' },
          h('strong', { textContent: t.title }),
          sel,
        ),
        t.description ? h('p', { className: 'meta', textContent: t.description }) : null,
        h('div', { className: 'gtab-card-foot' },
          h('span', { className: 'meta', textContent: t.assignee_id ? `PIC: ${alias(t.assignee_id)} (${memberRole(g, t.assignee_id)})` : 'PIC: Seluruh tim' }),
          h('div', { className: 'gtab-actions' },
            h('button', {
              type: 'button', className: 'chip-mini', textContent: 'Jalankan di Percakapan',
              onclick: () => {
                groupActiveTab = 'percakapan';
                if (t.assignee_id) {
                  groupTo = [t.assignee_id];
                  groupDeliveryMode = 'direct';
                } else {
                  groupTo = [];
                  groupDeliveryMode = g.mode === 'relay' ? 'sequential' : 'parallel';
                }
                $('group-text').value = t.description ? `${t.title}\n\n${t.description}` : t.title;
                renderGroups();
                $('group-text').focus();
                toast('Instruksi tugas siap dikirim. Periksa lalu tekan Kirim.');
              },
            }),
            h('button', {
              type: 'button', className: 'chip-mini', textContent: 'Hapus',
              onclick: guard(async () => {
                await patchGroupMeta(g, { tasks: tasks.filter((x) => x.id !== t.id) });
              }),
            }),
          ),
        ),
      );
    });

    panel.replaceChildren(
      h('div', { className: 'gtab-header' },
        h('div', {}, h('h3', { textContent: 'Tugas Proyek Grup' }), h('p', { className: 'meta', textContent: 'Disimpan permanen per group ID & task ID.' })),
        addBtn,
      ),
      rows.length ? h('div', { className: 'gtab-list' }, ...rows) : h('p', { className: 'blank', textContent: 'Belum ada tugas khusus di proyek ini.' }),
    );
  } else if (groupActiveTab === 'anggota') {
    const cards = g.members.map((id, idx) => {
      const acc = state.accounts.find((a) => a.id === id);
      const prof = acc && typeof AgentProfiles !== 'undefined' ? AgentProfiles.get(acc) : null;
      const st = acc && typeof AgentStatus !== 'undefined' ? AgentStatus.getStatus(acc.id) : null;
      const f = acc?.logged_in && typeof fuel === 'function' ? fuel(acc.quota) : null;
      return h('article', { className: 'gtab-card' },
        h('div', { className: 'gtab-member-head' },
          avatar(acc ?? { id, alias: alias(id) }),
          h('div', { className: 'gtab-member-who' },
            h('div', { className: 'station-title-row' },
              h('strong', { textContent: alias(id) }),
              h('span', { className: 'station-role', textContent: memberRole(g, id) }),
              idx === 0 ? h('span', { className: 'team-kind-pill internal', textContent: 'Ketua' }) : null,
            ),
            h('span', { className: 'meta', textContent: `ID: ${id.slice(0, 10)} · ${st?.label || (acc?.logged_in ? 'Siap' : 'Eksternal / Offline')}${f ? ` · Kuota ${f.left}%` : ''}` }),
          ),
        ),
        prof?.skills?.length ? h('p', { className: 'meta', textContent: `Keahlian: ${prof.skills.join(', ')}` }) : null,
        prof?.instructions?.responsibility ? h('p', { className: 'meta', textContent: `Tanggung jawab: ${prof.instructions.responsibility}` }) : null,
        h('div', { className: 'gtab-actions' },
          h('button', {
            type: 'button', className: 'chip-mini', textContent: 'Kirim Direct',
            onclick: () => {
              groupActiveTab = 'percakapan';
              groupTo = [id];
              groupDeliveryMode = 'direct';
              renderGroups();
              $('group-text').focus();
            },
          }),
          acc ? h('button', {
            type: 'button', className: 'chip-mini', textContent: 'Personalisasi',
            onclick: () => AgentProfiles?.openModal?.(acc.id),
          }) : null,
          acc ? h('button', {
            type: 'button', className: 'chip-mini', textContent: 'Tampilan Live Muse',
            onclick: () => {
              groupLiveGrid = true;
              showGroupLayout();
              openGroupMember(id);
            },
          }) : null,
        ),
      );
    });

    panel.replaceChildren(
      h('div', { className: 'gtab-header' },
        h('div', {}, h('h3', { textContent: `Anggota Tim (${g.members.length})` }), h('p', { className: 'meta', textContent: 'Seluruh agen bekerja untuk satu Pemilik Workspace yang sama.' })),
        h('div', { className: 'gtab-actions' },
          h('button', {
            type: 'button',
            textContent: groupLiveGrid ? 'Sembunyikan Live Muse' : 'Panel Live Muse',
            onclick: () => { groupLiveGrid = !groupLiveGrid; if (!groupLiveGrid) closeGroupViews(); showGroupLayout(); groupTabKey = ''; renderGroupTabPanel(g); },
          }),
          h('button', { type: 'button', textContent: 'Atur anggota', onclick: () => editGroup(g) }),
        ),
      ),
      h('div', { className: 'gtab-grid' }, ...cards),
    );
  } else if (groupActiveTab === 'dokumen') {
    const docs = g.documents || [];
    const sharedToggle = h('input', {
      type: 'checkbox',
      checked: g.shared_context !== false,
      onchange: guard(async (e) => {
        await patchGroupMeta(g, { shared_context: e.target.checked });
        toast(e.target.checked ? 'Shared Context proyek diaktifkan.' : 'Shared Context proyek dimatikan.');
      }),
    });

    const addDoc = () => {
      const title = field('Judul dokumen / brief', { required: true, maxLength: 120, placeholder: 'Misalnya Brief Konten Q1' });
      const content = field('Isi dokumen (teks / markdown)', { rows: 6, required: true, placeholder: 'Tempel ringkasan, panduan, atau data referensi…' }, 'textarea');
      ask({
        title: 'Tambah dokumen Shared Context', ok: 'Simpan dokumen',
        body: [...title.nodes, ...content.nodes],
        submit: async () => {
          if (!title.input.value.trim() || !content.input.value.trim()) fail('Judul dan isi dokumen wajib diisi.');
          const next = [{
            id: '',
            title: title.input.value.trim(),
            content: content.input.value.trim(),
            shared: true,
            added_at_ms: Date.now(),
            added_by: 'Anda',
          }, ...docs];
          await patchGroupMeta(g, { documents: next });
          toast('Dokumen proyek disimpan.');
        },
      });
    };

    const importInput = h('input', {
      type: 'file', accept: '.md,.txt,.json,.csv,text/plain,text/markdown', hidden: true,
      onchange: guard(async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const text = (await file.text()).slice(0, 12000);
        const next = [{
          id: '', title: file.name, content: text, shared: true, added_at_ms: Date.now(), added_by: 'Anda',
        }, ...docs];
        await patchGroupMeta(g, { documents: next });
        toast(`Dokumen "${file.name}" diimpor ke Shared Context.`);
      }),
    });

    const docCards = docs.map((d) => h('article', { className: 'gtab-card' },
      h('div', { className: 'gtab-card-head' },
        h('strong', { textContent: d.title }),
        h('label', { className: 'check' }, h('input', {
          type: 'checkbox', checked: d.shared !== false,
          onchange: guard(async (e) => {
            await patchGroupMeta(g, { documents: docs.map((x) => (x.id === d.id ? { ...x, shared: e.target.checked } : x)) });
          }),
        }), 'Bagikan ke agen'),
      ),
      h('p', { className: 'gtab-doc-preview', textContent: d.content.slice(0, 260) + (d.content.length > 260 ? '…' : '') }),
      h('div', { className: 'gtab-card-foot' },
        h('span', { className: 'meta', textContent: `${d.content.length} karakter · ${d.added_by || 'Anda'}` }),
        h('button', {
          type: 'button', className: 'chip-mini', textContent: 'Hapus',
          onclick: guard(async () => { await patchGroupMeta(g, { documents: docs.filter((x) => x.id !== d.id) }); }),
        }),
      ),
    ));

    panel.replaceChildren(
      h('div', { className: 'personalize-banner' + (g.shared_context !== false ? ' active' : '') },
        h('strong', { textContent: 'Batas Privasi Shared Context' }),
        h('p', { textContent: 'Hanya tujuan proyek, instruksi khusus proyek, pesan grup relevan, dan dokumen bertanda "Bagikan ke agen" yang diteruskan antar akun. Riwayat chat pribadi, session, credential, dan memori privat tidak pernah dibagikan.' }),
      ),
      h('div', { className: 'gtab-header' },
        h('label', { className: 'check' }, sharedToggle, ' Izinkan berbagi konteks proyek antar anggota tim'),
        h('div', { className: 'gtab-actions' },
          importInput,
          h('button', { type: 'button', textContent: 'Impor .md / .txt', onclick: () => importInput.click() }),
          h('button', { type: 'button', className: 'primary', onclick: addDoc }, icon('plus'), 'Tambah dokumen'),
        ),
      ),
      docCards.length ? h('div', { className: 'gtab-list' }, ...docCards) : h('p', { className: 'blank', textContent: 'Belum ada dokumen proyek. Tambahkan brief agar seluruh agen memahami konteks yang sama.' }),
    );
  } else if (groupActiveTab === 'hasil') {
    const items = g.deliverables || [];
    const cards = items.map((item) => h('article', { className: 'gtab-card' },
      h('div', { className: 'gtab-card-head' },
        h('strong', { textContent: item.title }),
        h('span', { className: 'meta', textContent: `${item.author_name || 'Agen'} · ${new Date(item.created_at_ms || Date.now()).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` }),
      ),
      h('pre', { className: 'gtab-deliverable-body', textContent: item.content }),
      h('div', { className: 'gtab-actions' },
        h('button', {
          type: 'button', className: 'chip-mini', textContent: 'Salin',
          onclick: async () => {
            await navigator.clipboard?.writeText(item.content).catch(() => {});
            toast('Hasil disalin.');
          },
        }),
        h('button', {
          type: 'button', className: 'chip-mini', textContent: 'Teruskan ke agen lain',
          onclick: () => {
            groupActiveTab = 'percakapan';
            groupDeliveryMode = 'direct';
            $('group-text').value = `Lanjutkan pekerjaan dari hasil "${item.title}":\n\n${item.content.slice(0, 1500)}`;
            renderGroups();
            $('group-text').focus();
            toast('Pilih agen tujuan lalu kirim.');
          },
        }),
        h('button', {
          type: 'button', className: 'chip-mini', textContent: 'Unduh .md',
          onclick: () => {
            const blob = new Blob([`# ${item.title}\n\nOleh: ${item.author_name}\n\n${item.content}\n`], { type: 'text/markdown;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            h('a', { href: url, download: `${item.title.replace(/[^\w-]+/g, '_')}.md` }).click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          },
        }),
        h('button', {
          type: 'button', className: 'chip-mini', textContent: 'Hapus',
          onclick: guard(async () => { await patchGroupMeta(g, { deliverables: items.filter((x) => x.id !== item.id) }); }),
        }),
      ),
    ));

    panel.replaceChildren(
      h('div', { className: 'gtab-header' },
        h('div', {}, h('h3', { textContent: `Hasil Pekerjaan (${items.length})` }), h('p', { className: 'meta', textContent: 'Klik "Simpan ke Hasil" pada balasan agen di Percakapan untuk mengarsipkan output terbaik.' })),
      ),
      cards.length ? h('div', { className: 'gtab-list' }, ...cards) : h('p', { className: 'blank', textContent: 'Belum ada hasil pekerjaan yang disimpan.' }),
    );
  } else if (groupActiveTab === 'pengaturan') {
    const nameIn = h('input', { value: g.name, maxLength: 60, required: true });
    const goalIn = h('textarea', { rows: 2, value: g.goal || '', placeholder: 'Contoh: Menyusun 5 ide konten teknologi + naskah pendek setiap minggu' });
    const insIn = h('textarea', { rows: 3, value: g.instructions || '', placeholder: 'Instruksi kerja khusus yang berlaku untuk seluruh agen dalam tim ini…' });
    const modeIn = h('select', {});
    modeOptions(modeIn, true, false);
    modeIn.value = g.mode === 'network' ? 'parallel' : g.mode;
    const roundsIn = h('select', {}, ...[1, 2, 3].map((n) => h('option', { value: String(n), textContent: `${n} putaran maksimal`, selected: (g.max_discussion_rounds || 2) === n })));
    const quotaIn = h('input', { type: 'number', min: '0', max: '50', step: '5', value: String(g.quota_limit_percent ?? 10) });
    const sharedIn = h('input', { type: 'checkbox', checked: g.shared_context !== false });

    const form = h('form', {
      className: 'gtab-settings-form',
      onsubmit: guard(async (e) => {
        e.preventDefault();
        await patchGroupMeta(g, {
          name: nameIn.value.trim() || g.name,
          mode: modeIn.value,
          goal: goalIn.value.trim(),
          instructions: insIn.value.trim(),
          max_discussion_rounds: Number(roundsIn.value),
          quota_limit_percent: Math.max(0, Math.min(50, Number(quotaIn.value) || 0)),
          shared_context: sharedIn.checked,
        });
        toast('Pengaturan proyek grup tersimpan.');
      }),
    },
    h('div', { className: 'personalize-grid' },
      h('label', {}, 'Nama grup', nameIn),
      h('label', {}, 'Mode kolaborasi default', modeIn),
      h('label', {}, 'Batas putaran diskusi antar-agen', roundsIn),
      h('label', {}, 'Batas aman sisa kuota diskusi (%)', quotaIn),
    ),
    h('label', {}, 'Tujuan proyek', goalIn),
    h('label', {}, 'Instruksi khusus proyek', insIn),
    h('label', { className: 'check' }, sharedIn, ' Aktifkan Shared Context antar anggota grup'),
    h('div', { className: 'gtab-actions' },
      h('button', { type: 'submit', className: 'primary', textContent: 'Simpan pengaturan' }),
      h('button', { type: 'button', textContent: 'Ubah anggota & peran', onclick: () => editGroup(g) }),
      h('button', { type: 'button', textContent: 'Ekspor obrolan', onclick: () => guard(exportGroup)(g) }),
      h('button', { type: 'button', className: 'danger', textContent: 'Hapus grup', onclick: () => removeGroup(g) }),
    ));

    panel.replaceChildren(
      h('div', { className: 'gtab-header' }, h('h3', { textContent: 'Pengaturan Proyek Tim' })),
      form,
    );
  }
}

// --- Muse Network (Dipertahankan utuh khusus untuk grup mode === 'network') ---
function teamMemory(g) {
  try {
    return { links: {}, send: {}, ...JSON.parse(localStorage.getItem('tim:v1:' + g.id)) };
  } catch {
    return { links: {}, send: {} };
  }
}
function saveTeam(g, change) {
  const team = teamMemory(g);
  change(team);
  localStorage.setItem('tim:v1:' + g.id, JSON.stringify(team));
  renderPeerBar(g);
}
function receivers(g) {
  const team = teamMemory(g);
  const linked = g.members.map((id) => team.links[id]).filter((name) => peerChat.names.includes(name));
  return peerChat.names.filter((name) => team.send[name] ?? (!linked.length || linked.includes(name)));
}

function connectSteps(g, leader, member) {
  const step = (title, hint, label, action) => h('li', {}, h('div', {}, h('b', { textContent: title }),
    h('p', { className: 'meta', textContent: hint })), h('button', { type: 'button', textContent: label, onclick: guard(action) }));
  return h('ol', { className: 'team-steps' },
    step(`Salin tautan dari ${leader.alias}`, 'Jendela Muse terbuka. Pilih Copy link. Tautan hanya berlaku sekali.', 'Ambil tautan',
      () => api('POST', `/accounts/${leader.id}/network/peers`, { share: true })),
    step(`Buka tautan di ${member.alias}`, 'Tempel tautannya, lalu periksa pengirimnya di Muse.', 'Tempel tautan',
      () => openMuseInvite(member)),
    step('Setujui, lalu periksa', 'Persetujuan Anda tekan sendiri di Muse. Setelah itu pilih nama kontaknya di atas.', 'Periksa koneksi',
      async () => {
        await api('POST', `/accounts/${leader.id}/network/peers`, { background: true });
        toast('Daftar kontak sedang dibaca ulang.');
        pollGroup();
      }));
}

async function connectStep(g, leader, member, body, busy) {
  const chat = peerChat;
  Object.assign(chat, { connecting: member.id, invite: { busy } });
  renderPeerBar(g);
  try {
    const found = await api('POST', `/accounts/${member.id}/network/connect`, { from: leader.id, ...body });
    chat.invite = found;
    return found;
  } catch (e) {
    chat.invite = { manual: true };
    throw e;
  } finally {
    if (chat === peerChat) { renderPeerBar(g); pollGroup(); }
  }
}

async function startConnect(g, leader, member) {
  const chat = peerChat;
  const found = await connectStep(g, leader, member, {}, 'Menghubungkan… sekitar satu menit.');
  if (found.connected) return alreadyConnected(g, chat, member);
  if (!found.name) return;
  const next = await connectStep(g, leader, member, { accept: found.name }, 'Menyetujui…');
  if (next.confirm) return confirmConnect(g, leader, member, next.confirm);
  toast(`Disetujui. Buka Muse ${leader.alias} untuk menekan Confirm.`);
}

async function confirmConnect(g, leader, member, name) {
  const chat = peerChat;
  await connectStep(g, leader, member, { confirm: name }, 'Mengonfirmasi…');
  Object.assign(chat, { connecting: '', invite: null, asked: false, names: [] });
  if (chat !== peerChat) return;
  saveTeam(g, (t) => { t.links[member.id] = name; });
  toast(`${member.alias} terhubung.`);
}

function alreadyConnected(g, chat, member) {
  Object.assign(chat, { connecting: '', invite: null });
  const { links } = teamMemory(g);
  const free = chat.names.filter((name) => !g.members.some((id) => links[id] === name));
  if (free.length === 1) saveTeam(g, (t) => { t.links[member.id] = free[0]; });
  toast(free.length === 1 ? `${member.alias} sudah terhubung.` : `${member.alias} sudah terhubung. Pilih nama kontaknya dari daftar.`);
}

function connectPanel(g, leader, member) {
  const invite = peerChat.invite;
  if (!invite) return null;
  if (invite.manual) return h('div', { className: 'team-manual' },
    h('p', { className: 'meta', role: 'status', textContent: 'Cara otomatis belum berhasil. Ikuti langkah manual ini.' }), connectSteps(g, leader, member));
  if (invite.busy) return h('p', { className: 'team-invite meta', role: 'status', textContent: invite.busy });
  if (invite.confirm) return h('div', { className: 'team-invite' },
    h('b', { textContent: `${invite.confirm} sudah menerima undangan` }),
    h('p', { className: 'meta', textContent: `Muse meminta ${leader.alias} mengonfirmasi agar keduanya terhubung.` }),
    h('div', { className: 'peer-buttons' },
      h('button', { type: 'button', textContent: 'Konfirmasi', onclick: guard(() => confirmConnect(g, leader, member, invite.confirm)) })));
  return null;
}

function teamRow(g, leader, member) {
  const team = teamMemory(g);
  const name = peerChat.names.includes(team.links[member.id]) ? team.links[member.id] : '';
  const taken = new Set(g.members.filter((id) => id !== member.id).map((id) => team.links[id]));
  const free = peerChat.names.filter((n) => !taken.has(n));
  const open = peerChat.connecting === member.id;
  const pick = h('select', { ariaLabel: `Nama kontak ${member.alias} di ${leader.alias}`, hidden: !free.length,
    onchange: (e) => saveTeam(g, (t) => {
      delete t.send[e.target.value];
      if (e.target.value) t.links[member.id] = e.target.value;
      else delete t.links[member.id];
    }) }, h('option', { value: '', textContent: 'Pilih nama kontaknya…' }), ...free.map((n) => h('option', { value: n, textContent: n })));
  pick.value = name;
  const status = name ? `Terhubung sebagai ${name}`
    : !peerChat.asked && !peerChat.names.length ? 'Memeriksa koneksi…'
    : free.length ? 'Kontak yang mana akun ini? Pilih, atau hubungkan baru.' : `Belum terhubung dengan ${leader.alias}`;
  const send = name ? h('label', { className: 'check' }, h('input', { type: 'checkbox', checked: receivers(g).includes(name),
    onchange: (e) => saveTeam(g, (t) => { t.send[name] = e.target.checked; }) }), 'Terima pesan') : null;
  const connect = name ? null : h('button', { type: 'button', textContent: open ? 'Tutup' : 'Hubungkan', ariaExpanded: String(open),
    disabled: Boolean(peerChat.invite?.busy), onclick: guard(() => {
      if (!open) return startConnect(g, leader, member);
      Object.assign(peerChat, { connecting: '', invite: null });
      renderPeerBar(g);
    }) });
  return h('li', { className: name ? 'team-row linked' : 'team-row' },
    avatar(member),
    h('div', { className: 'team-who' }, h('b', { textContent: member.alias }), h('span', { className: 'meta', textContent: status })),
    h('div', { className: 'team-do' }, name ? null : pick, send, connect),
    open && !name ? connectPanel(g, leader, member) : null);
}

function renderPeerBar(g) {
  const leader = chatLeader(g);
  if (!leader) return;
  const team = teamMemory(g);
  const members = g.members.filter((id) => id !== leader.id).map((id) => state.accounts.find((a) => a.id === id)).filter(Boolean);
  const linked = members.filter((m) => peerChat.names.includes(team.links[m.id]));
  const to = receivers(g);
  const who = to.map((name) => members.find((m) => team.links[m.id] === name)?.alias ?? name);
  const open = peerChat.teamOpen ?? (peerChat.asked || peerChat.names.length > 0 ? linked.length < members.length : false);
  $('group-text').placeholder = who.length ? `Pesan untuk ${who.join(', ')}` : 'Tulis pesan untuk Muse Network';

  const summary = h('div', { className: 'team-summary' },
    h('span', { className: 'peer-self' }, avatar(leader), h('strong', { textContent: leader.alias })),
    h('span', { className: 'peer-line', ariaHidden: 'true' }),
    h('span', { className: 'team-to' }, ...to.map(peerFace),
      h('span', { textContent: who.length ? who.join(', ') : peerChat.asked || peerChat.names.length ? 'Belum ada penerima' : 'Membaca kontak…' })),
    h('button', { type: 'button', textContent: open ? 'Lihat chat' : `Atur kontak · ${linked.length}/${members.length}`, ariaExpanded: String(open),
      onclick: () => { peerChat.teamOpen = !open; renderPeerBar(g); } }));
  $('connection-map').classList.toggle('open', open);
  if (!open) return $('connection-map').replaceChildren(summary);

  const others = peerChat.names.filter((n) => !members.some((m) => team.links[m.id] === n));
  const chips = others.map((name) => h('button', { type: 'button', className: 'peer-chip', ariaPressed: String(to.includes(name)),
    onclick: () => saveTeam(g, (t) => { t.send[name] = !to.includes(name); }) }, peerFace(name), name));
  $('connection-map').replaceChildren(summary, h('div', { className: 'team-panel' },
    h('p', { className: 'meta', textContent: `Mode Muse Network (antar-pemilik) lewat ${leader.alias}. Untuk kolaborasi internal antar akun milik Anda sendiri tanpa pairing, ubah mode grup ke Team Workspace.` }),
    h('ul', { className: 'team-list' }, ...members.map((m) => teamRow(g, leader, m))),
    chips.length ? h('div', { className: 'peer-chips', role: 'group', ariaLabel: 'Kontak lain di luar anggota grup' },
      h('span', { className: 'meta', textContent: 'Kontak lain:' }), ...chips) : null,
    h('div', { className: 'team-more' },
      h('button', { type: 'button', textContent: 'Buka di Muse ↗', hidden: !peerChat.names.length,
        onclick: guard(() => api('POST', `/accounts/${leader.id}/network/peers`, { contact: to[0] ?? peerChat.names[0] })) }),
      h('button', { type: 'button', textContent: 'Izin dan aktivitas', onclick: () => openPeers(leader.id, g.members) }))));
}

function peerFace(name) {
  const face = avatar({ id: name, alias: name, avatar: peerChat.avatars[name] });
  face.querySelector('i')?.remove();
  return face;
}

function peerFile(m, file) {
  const save = h('button', { type: 'button', className: 'peer-file', title: 'Unduh ' + file.name, ariaLabel: 'Unduh ' + file.name,
    onclick: guard(async () => {
      const leader = chatLeader(group());
      save.disabled = true;
      try {
        const got = await api('POST', `/accounts/${leader.id}/network/file`, { contact: m.contact, message: m.id, name: file.name });
        h('a', { href: got.data, download: got.name }).click();
      } finally {
        save.disabled = false;
      }
    }) },
  file.thumb ? h('img', { src: file.thumb, alt: file.name, onload: () => {
    const box = $('group-messages');
    if (box.scrollHeight - box.scrollTop - box.clientHeight < 400) box.scrollTop = box.scrollHeight;
  } }) : null,
  h('span', {}, icon('download'), file.name));
  return save;
}

function peerActions() {
  return [...peerChat.actions].flatMap(([id, found]) => {
    const account = state.accounts.find((a) => a.id === id);
    if (!account) return [];
    const press = (title, label) => h('button', { type: 'button', textContent: label, onclick: guard(async (e) => {
      const chat = peerChat;
      e.target.disabled = true;
      try {
        await api('POST', `/accounts/${id}/actions/click`, { title, label });
      } finally {
        chat.actions.delete(id);
        if (chat === peerChat) { pollGroup(); renderPeerMessages(); }
      }
    }) });
    const card = (heading, detail, buttons) => h('div', { className: 'peer-row' }, avatar(account),
      h('div', { className: 'peer-msg action' }, h('b', { textContent: account.alias }),
        h('div', { className: 'peer-text', textContent: heading }),
        detail ? h('p', { className: 'meta', textContent: detail }) : null,
        h('div', { className: 'peer-buttons' }, ...buttons)));
    return [
      ...found.approvals.map((a) => card(a.title, a.detail, a.buttons.map((label) => press(a.title, label)))),
      ...(found.replies.length ? [card('Saran balasan di Muse', '', found.replies.map((label) => press('', label)))] : []),
    ];
  });
}

async function loadPeerActions(g, chat) {
  const members = g.members.filter((id) => state.accounts.some((a) => a.id === id));
  if (chat.turn++ % 3 || !members.length) return;
  const id = members[((chat.turn - 1) / 3) % members.length];
  if (id === chat.connecting) return;
  try {
    chat.actions.set(id, await api('POST', `/accounts/${id}/actions`));
  } catch {
    chat.actions.delete(id);
  }
}

function mergePeerLogs(logs) {
  const all = [...logs].flatMap(([contact, list]) => list.map((m) => ({ ...m, contact })))
    .sort((a, b) => a.time.localeCompare(b.time));
  const same = (a, b) => a.text === b.text && (a.files ?? []).map((f) => f.name).join() === (b.files ?? []).map((f) => f.name).join();
  return all.filter((m, i) => !m.mine || !all.slice(0, i).some((o) => o.mine && same(o, m)
    && Math.abs(Date.parse(m.time) - Date.parse(o.time)) < 60000));
}

function renderPeerMessages() {
  const leader = chatLeader(group());
  const messages = mergePeerLogs(peerChat.logs);
  if (peerChat.pending && messages.some((m) => m.mine && Date.parse(m.time) > peerChat.pending.since)) peerChat.pending = null;
  const key = JSON.stringify([messages.map((m) => [m.id, m.text, (m.files ?? []).map((f) => f.name)]), [...peerChat.actions],
    Object.keys(peerChat.avatars), leader?.avatar?.length, peerChat.pending, peerChat.error, peerChat.names.length]);
  if (key === peerChat.key) return;
  peerChat.key = key;
  const box = $('group-messages');
  const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const clock = (time) => (time ? new Date(time).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '');
  const own = () => (leader?.avatar ? avatar(leader) : peerChat.avatars[''] ? avatar({ ...leader, avatar: peerChat.avatars[''] }) : avatar(leader));
  const bubble = (m) => h('div', { className: m.mine ? 'peer-row mine' : 'peer-row' },
    m.mine ? own() : peerFace(m.from),
    h('div', { className: m.mine ? 'peer-msg mine' : 'peer-msg' },
      m.mine ? null : h('b', { textContent: m.from }),
      m.text ? h('div', { className: 'peer-text', textContent: m.text }) : null,
      ...(m.files ?? []).map((file) => peerFile(m, file)),
      h('time', { textContent: clock(m.time) })));
  const rows = messages.map(bubble);
  if (peerChat.pending) rows.push(h('div', { className: 'peer-msg mine wait' }, h('div', { className: 'peer-text', textContent: peerChat.pending.text }),
    h('time', { textContent: 'Diteruskan Muse…' })));
  rows.push(...peerActions());
  if (peerChat.error) rows.push(h('p', { className: 'blank', role: 'status', textContent: peerChat.error }));
  box.replaceChildren(...(rows.length ? rows : [h('p', { className: 'blank',
    textContent: peerChat.names.length ? 'Belum ada percakapan. Kirim pesan pertama.' : 'Kontak Muse Network akan tampil di sini.' })]));
  if (atEnd) box.scrollTop = box.scrollHeight;
}

function renderPeerFiles() {
  const files = networkTab ? peerChat.files : [];
  $('group-files').hidden = !files.length;
  $('group-files').replaceChildren(...files.map((file) => h('button', { type: 'button', textContent: `${file.name} ✕`,
    ariaLabel: 'Batalkan ' + file.name,
    onclick: () => { peerChat.files = peerChat.files.filter((f) => f !== file); renderPeerFiles(); } })));
}

$('group-attach').onclick = () => $('group-file').click();
$('group-file').onchange = guard(async () => {
  const chat = peerChat;
  const chosen = [...$('group-file').files];
  $('group-file').value = '';
  const total = [...chat.files, ...chosen].reduce((n, f) => n + f.size, 0);
  if (chat.files.length + chosen.length > 4 || total > 15 * 1024 * 1024) fail(ERRORS.berkas_tidak_sah);
  const read = (file) => new Promise((done, broken) => {
    const reader = new FileReader();
    reader.onload = () => done({ name: file.name, size: file.size, type: file.type, data: reader.result.split(',')[1] ?? '' });
    reader.onerror = () => broken(new Error('Berkas tidak bisa dibaca.'));
    reader.readAsDataURL(file);
  });
  chat.files.push(...await Promise.all(chosen.filter((f) => f.size).map(read)));
  renderPeerFiles();
});

$('group-attach-text')?.addEventListener('click', () => $('group-text-file')?.click());
$('group-text-file')?.addEventListener('change', guard(async () => {
  const chosen = [...($('group-text-file').files || [])];
  $('group-text-file').value = '';
  for (const file of chosen) {
    if (groupTextAttachments.length >= 4) {
      toast('Maksimal 4 lampiran teks per pesan grup.');
      break;
    }
    if (!/\.(md|txt|json|csv)$/i.test(file.name) && !file.type.startsWith('text/')) {
      toast(`"${file.name}" bukan berkas teks. Untuk lampiran gambar/PDF, gunakan Direct Command di Beranda atau tab Dokumen.`);
      continue;
    }
    const content = (await file.text()).slice(0, 6000);
    groupTextAttachments.push({ name: file.name, content });
  }
  renderComposerBars();
}));

async function loadPeerChat(g, run) {
  const chat = peerChat;
  const leader = chatLeader(g);
  const stale = () => run !== groupRun || chat !== peerChat;
  const known = (await api('GET', '/network/peers'))[leader.id]?.names ?? [];
  if (stale()) return;
  if (known.length && known.join() !== chat.names.join()) {
    chat.names = known;
    renderPeerBar(g);
  }
  if (!chat.names.length) {
    if (!chat.asked) {
      await api('POST', `/accounts/${leader.id}/network/peers`, { background: true });
      chat.asked = true;
      chat.error = '';
      if (!stale()) renderPeerBar(g);
    }
    return renderPeerMessages();
  }
  for (const contact of chat.names) {
    let found;
    try {
      found = await api('POST', `/accounts/${leader.id}/network/chat`, { contact });
    } catch (e) {
      if (stale()) return;
      chat.error = `${contact}: ${message(e)}`;
      renderPeerMessages();
      continue;
    }
    const { messages, avatars } = found;
    if (stale()) return;
    chat.logs.set(contact, messages);
    const fresh = Object.keys(avatars ?? {}).some((name) => !chat.avatars[name]);
    Object.assign(chat.avatars, avatars);
    if (fresh) renderPeerBar(g);
    if (chat.error.startsWith(contact + ':')) chat.error = '';
    renderPeerMessages();
  }
  await loadPeerActions(g, chat);
  if (g.members.some((id) => state.accounts.some((x) => x.id === id && !x.avatar))) {
    const fresh = (await api('GET', '/state')).accounts;
    if (fresh.some((x) => x.avatar !== state.accounts.find((y) => y.id === x.id)?.avatar)) {
      state.accounts = fresh;
      renderAccounts();
      if (!stale()) renderPeerBar(g);
    }
  }
  if (!stale()) renderPeerMessages();
}

function showGroupLayout() {
  const g = group();
  $('connection-map').hidden = !g || !networkTab;
  const showMembers = Boolean(g && !networkTab && ((groupActiveTab === 'anggota' && groupLiveGrid) || (!groupTranscript && groupActiveTab === 'percakapan')));
  const showChat = Boolean(g && (networkTab || (groupActiveTab === 'percakapan' && groupTranscript)));
  const showPanel = Boolean(g && !networkTab && groupActiveTab !== 'percakapan');
  $('group-members').hidden = !showMembers;
  $('group-messages').hidden = !showChat;
  if ($('group-tab-panel')) $('group-tab-panel').hidden = !showPanel;
  $('group-composer').hidden = !g || (!networkTab && groupActiveTab !== 'percakapan');
  $('smart-tools').hidden = !g || networkTab || groupActiveTab !== 'percakapan';
  $('group-prompts').hidden = !g || !state.prompts.length || (!networkTab && groupActiveTab !== 'percakapan');
  applyTiles();
}

function renderMemberGrid(g) {
  const members = (networkTab ? [] : g?.members ?? []).map((id) => {
    const account = state.accounts.find((a) => a.id === id);
    const lead = id === g.members[0];
    const kind = [lead && 'Ketua', memberRole(g, id)].filter(Boolean).join(' · ');
    return { id, account, name: alias(id), kind };
  });
  const key = JSON.stringify([g?.id, members.map(({ id, name, kind }) => [id, name, kind])]);
  if (key === groupTileKey) return;
  groupTileKey = key;
  closeGroupViews();
  groupTiles.clear();
  const tiles = members.map(({ id, account, name, kind }) => {
    const faceEl = avatar(account ?? { id, alias: name });
    faceEl.setAttribute('aria-hidden', 'true');
    if (!account) faceEl.querySelector('i')?.remove();
    const heading = h('h3', { textContent: name, title: name });
    const progress = h('span', { className: 'group-progress meta', role: 'status' });
    const history = h('div', { className: 'group-tile-text', tabIndex: 0, ariaLabel: `Percakapan ${name}`, hidden: Boolean(account) });
    const noticeText = h('p', {});
    const noticeAction = h('button', { type: 'button' });
    const note = h('div', { className: 'notice group-tile-note', role: 'status', hidden: true }, noticeText, noticeAction);
    const hint = h('p', { role: 'status', textContent: 'Halaman Muse terbuka saat diminta agar jendela tidak terbuka berulang.' });
    const placeholder = h('div', { className: 'group-muse-placeholder' }, icon('screen'), hint,
      h('button', { type: 'button', textContent: 'Buka Muse', onclick: () => openGroupMember(id) }));
    const area = h('div', { className: 'group-tile-view', hidden: !account }, placeholder);
    const toggle = account ? h('button', {
      type: 'button', textContent: 'Mode teks', ariaLabel: `Mode teks ${name}`, onclick: () => {
        const tile = groupTiles.get(id);
        if (tile.textMode) {
          closeGroupMember(tile);
          openGroupMember(id);
        } else closeGroupMember(tile, true);
        readGroupReply(tile);
      },
    }) : null;
    const element = h('article', { className: 'group-tile', ariaLabel: name },
      h('header', {}, h('div', { className: 'group-tile-member' }, faceEl,
        h('div', {}, heading, h('p', { className: 'meta', textContent: kind }), progress)), toggle,
        account && state.local ? h('button', { type: 'button', textContent: 'Mini', ariaLabel: `Jendela kecil ${name}`, onclick: guard(() => api('POST', `/accounts/${id}/pip`)) }) : null,
        h('button', { type: 'button', textContent: 'Perbesar', ariaLabel: `Perbesar ${name}`, onclick: () => enlarge(id) })),
      note, history, area);
    const notice = (text, label, action) => {
      note.hidden = !text;
      noticeText.textContent = text ?? '';
      noticeAction.hidden = !action;
      if (action) Object.assign(noticeAction, { textContent: label, onclick: guard(action) });
    };
    const tile = { id, name, history, area, placeholder, hint, toggle, notice, progress, viewer: null, waitingLogin: false, textMode: false };
    progress.onclick = () => {
      closeGroupMember(tile, Boolean(tile.toggle));
      readGroupReply(tile);
      history.focus();
    };
    groupTiles.set(id, tile);
    return element;
  });
  $('group-members').replaceChildren(...tiles);
  allMembers = false;
  $('group-filter').value = 'all';
  $('group-members').classList.remove('focus');
  applyTiles();
  updateMemberTranscripts();
}

let allMembers = false;
function applyTiles() {
  const box = $('group-members');
  const want = $('group-filter').value;
  const tiles = [...groupTiles.entries()];
  tiles.forEach(([id, tile], i) => {
    const element = tile.area.closest('article');
    const match = want === 'all' || (want === 'waiting' ? groupApprovals.includes(id) : element.classList.contains('working'));
    element.hidden = !match || (want === 'all' && !allMembers && i >= 10);
  });
  if (!tiles.some(([, tile]) => tile.area.closest('article').classList.contains('big'))) box.classList.remove('focus');
  const extra = tiles.length - 10;
  $('group-more').textContent = allMembers ? 'Tampilkan 10 saja' : `+${extra} anggota lain`;
  $('group-more').hidden = box.hidden || extra <= 0 || want !== 'all';
  $('group-filter').hidden = box.hidden || tiles.length < 2;
}
$('group-more').onclick = () => {
  allMembers = !allMembers;
  if (!allMembers) for (const tile of [...groupTiles.values()].slice(10)) closeGroupMember(tile);
  applyTiles();
};
$('group-filter').onchange = applyTiles;

function enlarge(id) {
  const element = groupTiles.get(id).area.closest('article');
  const on = !element.classList.contains('big');
  for (const tile of groupTiles.values()) tile.area.closest('article').classList.remove('big');
  element.classList.toggle('big', on);
  $('group-members').classList.toggle('focus', on);
  if (on) openGroupMember(id);
}

function updateMemberTranscripts() {
  const asked = groupHistory.findLastIndex((m) => !m.account_id);
  const latest = groupHistory.slice(asked + 1);
  for (const tile of groupTiles.values()) {
    const { history } = tile;
    const atEnd = history.scrollHeight - history.scrollTop - history.clientHeight < 72;
    const rows = groupHistory.filter((m) => m.account_id ? m.account_id === tile.id : !m.to.length || m.to.includes(tile.id));
    history.replaceChildren(...(rows.length ? rows.map((m) => groupBubble(m, groupApprovals))
      : [h('p', { className: 'blank', textContent: 'Belum ada pesan untuk anggota ini.' })]));
    if (atEnd) history.scrollTop = history.scrollHeight;
    const turns = latest.filter((m) => m.account_id === tile.id);
    tile.progress.closest('article').classList.toggle('working', turns.some((m) => m.status === 'answering'));
    const current = turns.findLast((m) => m.status === 'answering') ?? turns.at(-1);
    tile.reply = turns.findLast((m) => m.status === 'done')?.id;
    const fresh = tile.reply && groupRepliesRead.get(`${groupId}/${tile.id}`) !== tile.reply;
    tile.progress.replaceChildren();
    if (groupApprovals.includes(tile.id)) tile.progress.textContent = 'Perlu persetujuan';
    else if (current?.status === 'answering') tile.progress.textContent = 'Sedang menjawab';
    else if (current?.status === 'waiting') tile.progress.textContent = 'Menunggu giliran';
    else if (current?.status === 'failed') tile.progress.textContent = 'Jawaban belum tersedia';
    else if (tile.reply && !fresh) tile.progress.textContent = 'Sudah dibaca';
    if (fresh) tile.progress.append(h('button', { type: 'button', textContent: 'Balasan baru' }));
  }
  applyTiles();
}

function readGroupReply(tile) {
  if (!tile.reply) return;
  groupRepliesRead.set(`${groupId}/${tile.id}`, tile.reply);
  updateMemberTranscripts();
}

function openGroupMember(id, automatic = false) {
  const tile = groupTiles.get(id);
  const g = group();
  if (!tile?.toggle || tile.viewer || !g || !groupVisible() || (automatic && tile.textMode)) return;
  closeGroupMember(tile);
  if ([...groupTiles.values()].filter((item) => item.viewer).length >= GROUP_LIVE_LIMIT) {
    tile.hint.textContent = 'Dua tampilan Muse sedang aktif. Alihkan salah satunya ke Mode teks.';
    return;
  }
  groupActiveTab = 'anggota';
  groupLiveGrid = true;
  showGroupLayout();
  renderProjectTabs(g);
  const canvas = h('canvas', { role: 'img', ariaLabel: `Halaman Muse ${tile.name}` });
  const keys = h('textarea', {
    className: 'group-tile-keys', ariaLabel: `Ketik ke Muse ${tile.name}`,
    autocapitalize: 'sentences', autocomplete: 'off', spellcheck: false,
  });
  const status = h('p', { className: 'group-tile-status blank', role: 'status' });
  const type = h('button', { type: 'button', className: 'group-tile-type', textContent: 'Ketik' });
  tile.area.replaceChildren(canvas, keys, status, type);
  tile.area.hidden = false;
  tile.history.hidden = true;
  tile.toggle.textContent = 'Mode teks';
  tile.toggle.ariaLabel = `Mode teks ${tile.name}`;
  tile.waitingLogin = false;
  tile.viewer = museViewer({ root: tile.area, canvas, keys, status, type }, tile.notice, (_, code) => {
    closeGroupMember(tile);
    if (code === 'perlu_login') {
      tile.waitingLogin = true;
      tile.notice('Login harus diselesaikan di laptop.', 'Buka di laptop', () => resumeAfterLogin(id));
    } else if (code === 'obrolan_grup_tertutup') {
      tile.hint.textContent = 'Obrolan grup belum terbuka di Muse. Kirim pesan ke grup untuk membukanya.';
      tile.notice(null);
    } else {
      tile.notice(message({ code }), 'Coba lagi', () => openGroupMember(id));
    }
  });
  tile.viewer.open(id, g.id, () => groupVisible() && groupId === g.id && groupLiveGrid);
  if (!automatic) readGroupReply(tile);
  if (!automatic && !wide.matches) tile.toggle.focus({ preventScroll: true });
}

function closeGroupMember(tile, textMode = tile.textMode) {
  tile.viewer?.dispose();
  tile.viewer = null;
  tile.waitingLogin = false;
  tile.textMode = textMode;
  tile.area.hidden = !tile.toggle || textMode;
  tile.area.replaceChildren(tile.placeholder);
  tile.history.hidden = Boolean(tile.toggle) && !textMode;
  if (tile.toggle) {
    tile.toggle.textContent = textMode ? 'Buka Muse' : 'Mode teks';
    tile.toggle.ariaLabel = `${tile.toggle.textContent} ${tile.name}`;
  }
  tile.notice(null);
}

function closeGroupViews() {
  for (const tile of groupTiles.values()) closeGroupMember(tile);
}

function resumeGroupView(id) {
  if (groupTiles.get(id)?.waitingLogin) openGroupMember(id);
}

function showBoardTeam() {
  const on = roomy.matches && document.body.dataset.tab === 'akun' && state.groups.length > 0;
  document.body.classList.toggle('with-team', on);
  if (!on) return;
  if (!group()) openGroup(state.groups[0].id);
  groupActiveTab = 'percakapan';
  groupTranscript = true;
  groupLiveGrid = false;
  closeGroupViews();
  showGroupLayout();
}
roomy.addEventListener('change', () => go(document.body.dataset.tab));

function openGroup(id) {
  closeGroupViews();
  groupId = id;
  const g = group();
  peerChat = peerChats.get(id) ?? newPeerChat();
  peerChats.set(id, peerChat);
  peerChat.key = '';
  groupViews = false;
  groupActiveTab = 'percakapan';
  groupLiveGrid = false;
  groupTranscript = true;
  groupDeliveryMode = g?.mode === 'relay' ? 'sequential' : 'parallel';
  groupReplyTo = null;
  groupTextAttachments = [];
  groupTabKey = '';
  $('connection-map').replaceChildren();
  groupHistory = [];
  groupApprovals = [];
  autoOpenedMembers.clear();
  $('group-discuss').disabled = true;
  groupShown = '';
  groupTo = [];
  $('group-text').value = '';
  $('network-input').value = '';
  $('smart-final').hidden = true;
  $('smart-progress').textContent = '';
  $('group-messages').replaceChildren(h('p', { className: 'blank', textContent: 'Membuka grup…' }));
  renderGroups();
  if (networkTab && peerChat.logs.size) renderPeerMessages();
  pollGroup();
}

$('group-source').onclick = () => {
  groupViews = !groupViews;
  closeGroupViews();
  groupShown = '';
  peerChat.key = '';
  $('group-messages').replaceChildren(h('p', { className: 'blank', textContent: 'Memuat…' }));
  renderGroups();
  if (networkTab) renderPeerMessages();
  pollGroup();
};
$('all-groups').onclick = () => { groupId = null; renderGroups(); pollGroup(); };

const AGENT_KINDS = { api: 'API', claude: 'Claude Code', codex: 'Codex' };

function profile(id, name, waiting) {
  const a = state.accounts.find((x) => x.id === id);
  const agent = state.agents.find((x) => x.id === id);
  const faceEl = avatar(a ?? { id, alias: name });
  if (!a) faceEl.querySelector('i')?.remove();
  if (!a && !agent) return h('span', { className: 'who' }, faceEl);
  if (waiting) faceEl.append(h('em', { textContent: '!' }));
  const b = h('button', {
    type: 'button', className: 'who',
    title: a ? `Profil ${name}` : 'Tentang AI ini',
    ariaLabel: `${a ? 'Buka Live Muse' : 'Tentang'} ${name}${waiting ? ', menunggu persetujuan' : ''}`,
    onclick: () => (a ? openGroupMember(id) : toast(`${name} · ${AGENT_KINDS[agent.kind]} · ${agent.model || 'model bawaan'}.`)),
  }, faceEl);
  b.dataset.id = id;
  return b;
}

function groupBubble(m, approvals) {
  const approve = approvals.includes(m.account_id);
  const waiting = m.status === 'waiting' || m.status === 'answering';
  const text = m.status === 'waiting' ? 'Menunggu giliran…' : m.status === 'answering' ? (approve ? 'Menunggu persetujuan di Muse.' : 'Sedang mengerjakan…')
    : m.status === 'failed' ? ERRORS[m.error] ?? detail(m.error) ?? 'Gagal menjawab.' : m.text;
  const kind = !m.account_id ? 'user' : waiting ? 'wait' : m.status === 'failed' ? 'failed' : m.summary ? 'summary' : '';
  return h('div', { className: `msg ${kind}` },
    m.status === 'answering' && !approve ? dots() : null,
    h('span', { textContent: text }),
  );
}

function formatGroupClock(ms) {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function deliveryLabel(mode) {
  if (mode === 'direct') return 'Direct';
  if (mode === 'sequential') return 'Sequential';
  if (mode === 'parallel') return 'Parallel';
  if (mode === 'discuss') return 'Diskusi';
  return '';
}

function groupMessage(m, approvals) {
  const g = group();
  const approve = m.status === 'answering' && approvals.includes(m.account_id);
  const replyOrig = m.reply_to ? groupHistory.find((x) => x.id === m.reply_to) : null;
  const replyQuote = replyOrig
    ? h('div', { className: 'team-reply-quote' },
      h('strong', { textContent: replyOrig.account_id ? replyOrig.name : 'Anda' }),
      h('span', { textContent: replyOrig.text.slice(0, 96) + (replyOrig.text.length > 96 ? '…' : '') }))
    : null;
  const attRow = m.attachments?.length
    ? h('div', { className: 'team-att-row' }, ...m.attachments.map((name) => h('span', { className: 'chip-mini', textContent: name })))
    : null;
  const modeTag = deliveryLabel(m.delivery_mode);
  const timeStr = formatGroupClock(m.created_at_ms);

  if (!m.account_id) {
    return h('div', { className: 'said team-msg user' },
      h('div', { className: 'team-msg-meta user' },
        modeTag ? h('span', { className: 'team-mode-tag', textContent: modeTag }) : null,
        m.to.length ? h('span', { className: 'to', textContent: `→ ${m.to.map((id) => '@' + alias(id)).join(', ')}` }) : h('span', { className: 'to', textContent: '→ Semua anggota' }),
        timeStr ? h('time', { textContent: timeStr }) : null,
      ),
      h('div', { className: 'team-bubble-wrap' },
        replyQuote,
        groupBubble(m, approvals),
        attRow,
      ),
    );
  }

  const role = memberRole(g, m.account_id);
  const statusText = approve
    ? 'Menunggu persetujuan'
    : m.status === 'answering'
      ? 'Mengetik…'
      : m.status === 'waiting'
        ? 'Antrean'
        : m.status === 'failed'
          ? 'Gagal'
          : m.summary
            ? 'Ringkasan'
            : '';

  const actions = m.status === 'done' && m.text
    ? h('div', { className: 'team-msg-actions' },
      h('button', { type: 'button', className: 'chip-mini', textContent: 'Balas', onclick: () => setGroupReply(m) }),
      h('button', {
        type: 'button', className: 'chip-mini', textContent: 'Teruskan ke agen lain',
        onclick: () => {
          const nextMember = g.members.find((id) => id !== m.account_id);
          if (nextMember) setGroupTo([nextMember]);
          setGroupReply(m);
          $('group-text').value = `Lanjutkan hasil dari ${m.name}: `;
          $('group-text').focus();
        },
      }),
      h('button', {
        type: 'button', className: 'chip-mini', textContent: 'Simpan ke Hasil',
        onclick: guard(async () => {
          const title = (m.text.split('\n')[0] || `Hasil ${m.name}`).replace(/^#+\s*/, '').slice(0, 80);
          const next = [{
            id: '',
            title,
            content: m.text,
            author_id: m.account_id,
            author_name: m.name,
            message_id: m.id,
            created_at_ms: Date.now(),
          }, ...(g.deliverables || [])];
          await patchGroupMeta(g, { deliverables: next });
          toast(`Disimpan ke tab Hasil · ${g.name}`);
        }),
      }),
    )
    : null;

  return h('div', { className: 'said member team-msg agent' },
    profile(m.account_id, m.name, approve),
    h('div', { className: 'team-agent-body' },
      h('div', { className: 'team-msg-meta' },
        h('strong', { textContent: m.name }),
        h('span', { className: 'station-role', textContent: role }),
        modeTag ? h('span', { className: 'team-mode-tag', textContent: modeTag }) : null,
        statusText ? h('span', { className: `team-turn-state st-${m.status}`, textContent: statusText }) : null,
        timeStr ? h('time', { textContent: timeStr }) : null,
      ),
      replyQuote,
      groupBubble(m, approvals),
      actions,
    ),
  );
}

// --- @Mention Autocomplete inside Group Composer ---
function closeGroupMention() {
  groupMentionOpen = false;
  groupMentionRange = null;
  const dd = $('group-mention-menu');
  if (dd) dd.hidden = true;
}

function renderGroupMentionMenu() {
  const dd = $('group-mention-menu');
  if (!dd) return;
  if (!groupMentionOpen || !groupMentionItems.length) {
    dd.hidden = true;
    return;
  }
  groupMentionIdx = Math.max(0, Math.min(groupMentionItems.length - 1, groupMentionIdx));
  dd.replaceChildren(...groupMentionItems.map((item, idx) => h('button', {
    type: 'button',
    role: 'option',
    className: 'cmd-mention-item' + (idx === groupMentionIdx ? ' active' : ''),
    ariaSelected: String(idx === groupMentionIdx),
    onmousedown: (e) => { e.preventDefault(); applyGroupMention(item); },
  },
  h('span', { className: 'cmd-mention-copy' },
    h('strong', { textContent: `@${item.name}` }),
    h('small', { textContent: item.role }),
  ),
  h('span', { className: 'cmd-mention-meta' },
    h('span', { className: `cmd-status-pill st-${item.status}`, textContent: item.statusLabel }),
    item.quotaText ? h('b', { textContent: item.quotaText }) : null,
  ))));
  dd.hidden = false;
}

function applyGroupMention(item) {
  const input = $('group-text');
  if (item.id === '__all__') {
    groupTo = [];
    groupDeliveryMode = group()?.mode === 'relay' ? 'sequential' : 'parallel';
  } else {
    if (!groupTo.includes(item.id)) groupTo.push(item.id);
    if (groupTo.length === 1) groupDeliveryMode = 'direct';
  }
  if (input && groupMentionRange) {
    const val = input.value;
    input.value = `${val.slice(0, groupMentionRange.start)}${val.slice(groupMentionRange.end)}`.replace(/^\s+/, '');
    input.focus();
  }
  closeGroupMention();
  renderGroups();
}

function checkGroupMention() {
  const g = group();
  const input = $('group-text');
  if (!g || networkTab || !input) return closeGroupMention();
  const caret = input.selectionStart ?? input.value.length;
  const before = input.value.slice(0, caret);
  const match = /(^|\s)@([^\s@]*)$/.exec(before);
  if (!match) return closeGroupMention();
  const q = match[2].toLowerCase();
  groupMentionRange = { start: caret - match[2].length - 1, end: caret };
  const items = [];
  if (!q || 'all'.startsWith(q) || 'semua'.startsWith(q)) {
    items.push({ id: '__all__', name: 'all', role: `Semua anggota (${g.members.length})`, status: 'idle', statusLabel: 'Tim', quotaText: '' });
  }
  for (const id of g.members) {
    const name = alias(id);
    const role = memberRole(g, id);
    if (q && !`${name} ${role}`.toLowerCase().includes(q)) continue;
    const acc = state.accounts.find((a) => a.id === id);
    const st = acc && typeof AgentStatus !== 'undefined' ? AgentStatus.getStatus(acc.id) : { state: 'idle', label: 'Siap' };
    const f = acc?.logged_in && typeof fuel === 'function' ? fuel(acc.quota) : null;
    items.push({ id, name, role, status: st.state, statusLabel: st.label, quotaText: f ? `${f.left}%` : '' });
  }
  groupMentionItems = items;
  groupMentionOpen = items.length > 0;
  groupMentionIdx = 0;
  renderGroupMentionMenu();
}

$('group-text')?.addEventListener('input', checkGroupMention);
$('group-text')?.addEventListener('keydown', (e) => {
  if (!groupMentionOpen) return;
  if (e.key === 'ArrowDown') { e.preventDefault(); groupMentionIdx = (groupMentionIdx + 1) % groupMentionItems.length; renderGroupMentionMenu(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); groupMentionIdx = (groupMentionIdx - 1 + groupMentionItems.length) % groupMentionItems.length; renderGroupMentionMenu(); }
  else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) { e.preventDefault(); if (groupMentionItems[groupMentionIdx]) applyGroupMention(groupMentionItems[groupMentionIdx]); }
  else if (e.key === 'Escape') { e.preventDefault(); closeGroupMention(); }
});

function pollGroup() {
  clearTimeout(groupTimer);
  groupRun++;
  if (groupId && groupVisible()) loadGroup(groupRun);
}

async function loadGroup(run) {
  let wait = 2000;
  try {
    if (networkTab) {
      wait = 4000;
      $('group-stop').hidden = true;
      $('group-send').hidden = false;
      $('smart-final').hidden = true;
      $('smart-meter').hidden = true;
      $('edit-group').disabled = false;
      await loadPeerChat(group(), run);
      if (run === groupRun) groupTimer = setTimeout(() => loadGroup(run), wait);
      return;
    }
    const { group: g, running, approvals } = await api('GET', `/groups/${groupId}`);
    if (run !== groupRun) return;
    const local = group();
    if (local) {
      const metaChanged = JSON.stringify([local.mode, local.name, local.members, local.roles, local.goal, local.shared_context, local.documents?.length, local.deliverables?.length, local.tasks?.length])
        !== JSON.stringify([g.mode, g.name, g.members, g.roles, g.goal, g.shared_context, g.documents?.length, g.deliverables?.length, g.tasks?.length]);
      Object.assign(local, {
        mode: g.mode, name: g.name, members: g.members, roles: g.roles,
        goal: g.goal ?? '', instructions: g.instructions ?? '', shared_context: g.shared_context !== false,
        max_discussion_rounds: g.max_discussion_rounds || 2, quota_limit_percent: g.quota_limit_percent ?? 10,
        documents: g.documents || [], deliverables: g.deliverables || [], tasks: g.tasks || [],
      });
      if (metaChanged) renderGroups();
    }
    $('group-stop').hidden = !running;
    $('group-send').hidden = running;
    $('edit-group').disabled = running;
    $('smart-mode').disabled = running;
    const asked = g.messages.findLastIndex((m) => !m.account_id);
    const latest = g.messages.slice(asked + 1);
    const done = latest.filter((m) => m.status === 'done');
    const final = latest.findLast((m) => m.summary && m.status === 'done');
    $('smart-final').hidden = running || !final;
    $('smart-final').onclick = () => ask({ title: 'Hasil akhir · ' + final.name, ok: 'Tutup',
      body: [h('div', { className: 'msg summary', textContent: final.text })], submit: () => {} });
    const progress = running
      ? `${done.length}/${latest.length} selesai · ${approvals.length ? 'Menunggu izin' : latest.filter((m) => m.status === 'answering').map((m) => m.name).join(', ') || 'Menunggu giliran'}`
      : `${museCalls(g)} panggilan Muse · ${MODES[g.mode]?.[1] || ''}`;
    $('smart-progress').textContent = progress;
    $('smart-meter').hidden = !running;
    $('smart-meter').max = latest.length || 1;
    $('smart-meter').value = done.length;
    $('group-discuss').disabled = running || !g.messages.slice(asked + 1).some((m) => m.status === 'done');
    const key = JSON.stringify([g.mode, g.messages, approvals, g.roles]);
    if (key !== groupShown) {
      groupHistory = g.messages;
      groupApprovals = approvals;
      const box = $('group-messages');
      const atEnd = !groupShown || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
      groupShown = key;
      box.replaceChildren(...(g.messages.length ? g.messages.map((m) => groupMessage(m, approvals)) : [
        h('div', { className: 'team-chat-empty' },
          h('strong', { textContent: g.name }),
          h('p', { className: 'meta', textContent: g.goal || 'Kirim instruksi pertama ke tim AI Anda. Gunakan @nama untuk Direct, atau pilih Parallel / Sequential.' })),
      ]));
      if (atEnd) box.scrollTop = box.scrollHeight;
      updateMemberTranscripts();
    }
  } catch (e) {
    if (run !== groupRun || e.code === 'belum_terhubung') return;
    if (e.code === 'tidak_ditemukan') {
      state.groups = state.groups.filter((g) => g.id !== groupId);
      return renderGroups();
    }
    if (networkTab) {
      peerChat.error = message(e);
      renderPeerMessages();
    } else toast(message(e));
    wait = 10000;
  }
  groupTimer = setTimeout(() => loadGroup(run), wait);
}

$('group-composer').onsubmit = guard(async (e) => {
  e.preventDefault();
  if (groupSending) return;
  const id = groupId;
  const g = group();
  const text = $('group-text').value;
  if ((!text.trim() && !(networkTab && peerChat.files.length)) || $('group-send').disabled || $('group-send').hidden) return;

  if (networkTab) {
    const leader = chatLeader(g);
    const to = receivers(g);
    if (!to.length) return toast('Belum ada penerima. Buka Atur kontak untuk memilih.');
    if (to.length > 49) return toast('Sekali kirim maksimal 49 penerima.');
    const chat = peerChat;
    groupSending = true;
    $('group-send').disabled = true;
    const attached = chat.files;
    const files = attached.map(({ name, type, data }) => ({ name, type, data }));
    chat.pending = { text: [text.trim(), ...files.map((f) => '📎 ' + f.name)].filter(Boolean).join('\n'), since: Date.now() - 5000 };
    chat.files = [];
    $('group-text').value = '';
    renderPeerFiles();
    renderPeerMessages();
    try {
      await api('POST', `/accounts/${leader.id}/network/send`, { to, text: text.trim(), files });
      if (chat === peerChat) pollGroup();
    } catch (e2) {
      chat.pending = null;
      chat.files = attached;
      if (chat === peerChat) {
        if (!$('group-text').value) $('group-text').value = text;
        renderPeerFiles();
        renderPeerMessages();
      }
      throw e2;
    } finally {
      groupSending = false;
      $('group-send').disabled = false;
    }
    return;
  }

  // Parse inline @mentions if typed without clicking dropdown
  let targetIds = [...groupTo];
  const inlineMentions = [];
  const re = /(^|\s)@([^\s@]+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const tok = m[2].toLowerCase();
    const hit = g.members.find((mid) => alias(mid).toLowerCase().replace(/\s+/g, '') === tok || alias(mid).toLowerCase().startsWith(tok));
    if (hit && !inlineMentions.includes(hit)) inlineMentions.push(hit);
  }
  if (inlineMentions.length) targetIds = [...new Set([...targetIds, ...inlineMentions])];
  const cleanText = text.replace(/(^|\s)@([^\s@]+)/g, '$1').replace(/\s{2,}/g, ' ').trim() || text.trim();

  let effectiveMode = groupDeliveryMode;
  if (effectiveMode === 'direct' && targetIds.length === 0) {
    return toast('Mode Direct memerlukan satu agen tujuan. Ketik @nama atau pilih mode Parallel/Sequential.');
  }
  if (targetIds.length === 1) effectiveMode = 'direct';

  const networkInput = g.mode === 'hybrid' ? $('network-input').value : null;
  if (networkInput !== null && !networkInput.trim()) return $('network-input').focus();

  const attachmentContext = groupTextAttachments.length
    ? groupTextAttachments.map((f) => `### ${f.name}\n${f.content}`).join('\n\n')
    : null;
  const attachmentNames = groupTextAttachments.map((f) => f.name);

  groupSending = true;
  $('group-send').disabled = true;
  try {
    await api('POST', `/groups/${id}/send`, {
      text: cleanText,
      skill_id: $('group-skill').value || null,
      to: targetIds,
      network_input: networkInput,
      reply_to: groupReplyTo?.id || null,
      delivery_mode: effectiveMode,
      attachments: attachmentNames,
      attachment_context: attachmentContext,
    });
    if (groupId === id && $('network-input').value === networkInput) $('network-input').value = '';
    if (groupId === id) autoOpenedMembers.clear();
    if (groupId === id && $('group-text').value === text) $('group-text').value = '';
    if (groupId === id) {
      groupReplyTo = null;
      groupTextAttachments = [];
      setGroupTo([]);
    }
    pollGroup();
    loadGlance?.();
  } finally {
    groupSending = false;
    $('group-send').disabled = false;
  }
});

$('group-discuss').onclick = () => {
  const g = group();
  const muse = g.members.filter((id) => state.accounts.some((a) => a.id === id)).length;
  const maxR = Math.max(1, Math.min(3, g.max_discussion_rounds || 2));
  const quotaFloor = g.quota_limit_percent ?? 10;
  const rounds = field('Jumlah putaran terbatas', {}, 'select');
  rounds.input.append(...Array.from({ length: maxR }, (_, i) => i + 1).map((n) => h('option', {
    value: n, textContent: `${n} putaran · maks ${n * muse} pesan Muse`,
  })));
  ask({
    title: `Diskusi terbatas · ${g.name}`, ok: 'Mulai diskusi',
    body: [
      h('p', { textContent: `Anggota tim bergiliran menanggapi hasil terakhir dengan batas maksimal ${maxR} putaran (mencegah infinite loop). Akun dengan sisa kuota ≤ ${quotaFloor}% akan dilewati otomatis. Anda bisa menekan Hentikan kapan saja.` }),
      ...rounds.nodes,
    ],
    submit: async () => {
      await api('POST', `/groups/${g.id}/discuss`, { rounds: Number(rounds.input.value) });
      pollGroup();
      loadGlance?.();
    },
  });
};

$('group-stop').onclick = guard(async () => {
  await api('POST', `/groups/${groupId}/stop`);
  pollGroup();
  loadGlance?.();
  toast('Putaran grup dihentikan.');
});

function editGroup(g) {
  const people = candidates();
  if (people.length < 2) return toast('Tambahkan minimal dua akun, atau AI lain lewat Pengaturan.');
  const name = field('Nama grup', { required: true, maxLength: 60, value: g?.name ?? '', placeholder: 'Misalnya Tim Konten AI' });
  const kind = field('Tipe grup', {}, 'select');
  kind.input.append(
    new Option('Team Workspace (Kolaborasi internal akun milik sendiri)', 'team'),
    new Option('Muse Network (Komunikasi peer-to-peer antar-pemilik)', 'network'),
  );
  kind.input.value = g?.mode === 'network' ? 'network' : 'team';

  const mode = field('Mode kolaborasi', {}, 'select');
  modeOptions(mode.input, true, false);
  mode.input.value = g?.mode === 'network' ? 'parallel' : (g?.mode ?? 'parallel');

  const goal = field('Tujuan proyek (opsional)', { value: g?.goal ?? '', maxLength: 400, placeholder: 'Misalnya Riset, penulisan naskah, dan evaluasi konten mingguan' });
  const shared = h('input', { type: 'checkbox', checked: g ? g.shared_context !== false : true });

  const first = field('Ketua / anggota pertama', {}, 'select');
  first.input.append(...people.map((a) => h('option', { value: a.id, textContent: a.name })));
  first.input.value = g?.members[0] ?? people[0].id;
  const boxes = people.map((a) => h('input', { type: 'checkbox', value: a.id, checked: g ? g.members.includes(a.id) : true }));
  const roles = people.map((a) => {
    const acc = state.accounts.find((x) => x.id === a.id);
    const defaultRole = acc && typeof AgentProfiles !== 'undefined' ? AgentProfiles.roleLabel(acc) : '';
    return h('input', {
      value: g?.roles?.[a.id] ?? (defaultRole !== 'Agen Muse' ? defaultRole : ''),
      maxLength: 80,
      placeholder: 'Peran, misalnya Content Researcher',
      ariaLabel: 'Peran ' + a.name,
    });
  });

  function refreshVisibility() {
    const isNet = kind.input.value === 'network';
    for (const n of mode.nodes) n.hidden = isNet;
    for (const n of goal.nodes) n.hidden = isNet;
    boxes.forEach((box, i) => {
      box.disabled = box.value === first.input.value;
      if (box.disabled) box.checked = true;
      roles[i].hidden = !box.checked || isNet;
    });
  }
  kind.input.onchange = refreshVisibility;
  first.input.onchange = refreshVisibility;
  for (const box of boxes) box.onchange = refreshVisibility;
  refreshVisibility();

  ask({
    title: g ? `Atur ${g.name}` : 'Buat grup baru', ok: 'Simpan',
    body: [
      ...name.nodes,
      ...kind.nodes,
      ...mode.nodes,
      ...goal.nodes,
      h('label', { className: 'check' }, shared, ' Izinkan berbagi konteks proyek (Shared Context) antar anggota'),
      ...first.nodes,
      h('label', { textContent: 'Anggota dan peran' }),
      ...boxes.flatMap((b, i) => [h('label', { className: 'check' }, b, people[i].name), roles[i]]),
      g ? h('div', { className: 'row' },
        h('button', { type: 'button', textContent: 'Ekspor obrolan', onclick: () => { $('dialog').close(); guard(exportGroup)(g); } }),
        h('button', { type: 'button', className: 'danger', textContent: 'Hapus grup', onclick: () => { $('dialog').close(); removeGroup(g); } })) : '',
    ],
    submit: async () => {
      const chosen = boxes.filter((b) => b.checked).map((b) => b.value);
      const chosenMode = kind.input.value === 'network' ? 'network' : mode.input.value;
      const body = {
        name: name.input.value,
        mode: chosenMode,
        members: [...new Set([first.input.value, ...chosen])],
        goal: goal.input.value.trim(),
        shared_context: shared.checked,
      };
      body.roles = Object.fromEntries(people.map((a, i) => [a.id, roles[i].value.trim()]).filter(([id, role]) => chosen.includes(id) && role));
      if (body.mode === 'network' && !state.accounts.some((a) => chosen.includes(a.id))) fail('Tambahkan akun Muse ke grup.');
      const saved = g ? await api('PATCH', `/groups/${g.id}`, body) : await api('POST', '/groups', body);
      const entry = {
        id: saved.id, name: saved.name, mode: saved.mode, members: saved.members, roles: saved.roles,
        goal: saved.goal ?? '', instructions: saved.instructions ?? '', shared_context: saved.shared_context !== false,
        max_discussion_rounds: saved.max_discussion_rounds || 2, quota_limit_percent: saved.quota_limit_percent ?? 10,
        documents: saved.documents || [], deliverables: saved.deliverables || [], tasks: saved.tasks || [],
      };
      state.groups = g ? state.groups.map((x) => (x.id === g.id ? entry : x)) : [...state.groups, entry];
      groupTabKey = '';
      if (g) { renderGroups(); pollGroup(); } else openGroup(saved.id);
    },
  });
}

function removeGroup(g) {
  ask({
    title: `Hapus ${g.name}?`, ok: 'Hapus grup', danger: true,
    body: [h('p', { textContent: 'Percakapan grup ini dihapus dari laptop. Obrolan sampingannya di Muse tetap ada.' })],
    submit: async () => {
      await api('DELETE', `/groups/${g.id}`);
      state.groups = state.groups.filter((x) => x.id !== g.id);
      renderGroups();
      pollGroup();
    },
  });
}

$('add-group').onclick = () => editGroup(null);
$('edit-group').onclick = () => editGroup(group());

function teamWidth(px) {
  const width = Math.round(Math.min(Math.max(px, 320), innerWidth * .62));
  document.documentElement.style.setProperty('--team', width + 'px');
  localStorage.setItem('panel-tim', width);
}
if (localStorage.getItem('panel-tim')) teamWidth(Number(localStorage.getItem('panel-tim')));
const grip = $('team-resize');
grip.onpointerdown = (e) => { e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add('dragging'); };
grip.onpointermove = (e) => { if (grip.hasPointerCapture(e.pointerId)) teamWidth(innerWidth - e.clientX); };
grip.onlostpointercapture = () => grip.classList.remove('dragging');
grip.onkeydown = (e) => {
  const step = { ArrowLeft: 32, ArrowRight: -32 }[e.key];
  if (!step) return;
  e.preventDefault();
  teamWidth(document.querySelector('[data-view=grup]').offsetWidth + step);
};
