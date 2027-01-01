// --- Direct Command System: Floating Bottom-Center Liquid Glass Bar ---
// Mengirim instruksi langsung ke satu atau beberapa akun Muse dari Beranda tanpa pindah halaman.

const CommandBar = (() => {
  const MIN_KEY = 'mw_command_bar_min_v1';
  const MAX_FILES = 4;
  const MAX_TOTAL_BYTES = 15 * 1024 * 1024;

  let initialized = false;
  let minimized = false;
  try { minimized = localStorage.getItem(MIN_KEY) === '1'; } catch { minimized = false; }

  let selectedIds = []; // stable account IDs; empty = auto/explicit
  let allSelected = false;
  let attachments = []; // { name, type, data, size }
  let mentionOpen = false;
  let mentionItems = [];
  let mentionActiveIdx = 0;
  let mentionTokenRange = null; // { start, end }
  let inFlightKey = null;
  let lastError = null; // { text, targetIds, prompt }

  function byId(id) { return document.getElementById(id); }

  function getAccounts() {
    return (typeof state !== 'undefined' && Array.isArray(state.accounts)) ? state.accounts : [];
  }

  function resolveTargetsFromText(rawText) {
    const accounts = getAccounts();
    const mentions = [];
    let sawAll = false;
    const re = /(^|\s)@([^\s@]+)/g;
    let match;
    while ((match = re.exec(rawText)) !== null) {
      const token = match[2].toLowerCase();
      if (token === 'all' || token === 'semua') {
        sawAll = true;
      } else {
        const exact = accounts.find((a) => a.alias.toLowerCase().replace(/\s+/g, '') === token)
          || accounts.find((a) => a.alias.toLowerCase().startsWith(token));
        if (exact && !mentions.includes(exact.id)) mentions.push(exact.id);
      }
    }
    const cleanPrompt = rawText.replace(/(^|\s)@([^\s@]+)/g, '$1').replace(/\s{2,}/g, ' ').trim();
    if (sawAll || allSelected) {
      return { ids: accounts.map((a) => a.id), isAll: true, cleanPrompt };
    }
    const combined = [...new Set([...selectedIds, ...mentions])].filter((id) => accounts.some((a) => a.id === id));
    return { ids: combined, isAll: false, cleanPrompt };
  }

  function autoGrow(textarea) {
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(132, Math.max(38, textarea.scrollHeight))}px`;
  }

  function setMinimized(val) {
    minimized = Boolean(val);
    try { localStorage.setItem(MIN_KEY, minimized ? '1' : '0'); } catch { /* noop */ }
    const bar = byId('office-command-bar');
    if (bar) bar.classList.toggle('minimized', minimized);
    if (minimized) closeMention();
  }

  function openAndFocus() {
    setMinimized(false);
    const input = byId('command-input');
    if (input) {
      input.focus();
      autoGrow(input);
    }
  }

  function targetAgent(accountId) {
    if (!accountId) return;
    allSelected = false;
    selectedIds = [accountId];
    lastError = null;
    openAndFocus();
    renderTargetBar();
    renderSuggestion();
  }

  function closeMention() {
    mentionOpen = false;
    mentionTokenRange = null;
    const dd = byId('command-mention-menu');
    if (dd) dd.hidden = true;
  }

  function buildMentionCandidates(query) {
    const q = String(query || '').trim().toLowerCase();
    const accounts = getAccounts();
    const statusMap = typeof AgentStatus !== 'undefined' ? AgentStatus.getStatusMap() : {};
    const list = [];

    if (!q || 'all'.startsWith(q) || 'semua'.startsWith(q)) {
      list.push({
        type: 'all',
        id: '__all__',
        name: '@all',
        role: `Kirim ke semua agen (${accounts.length} akun)`,
        status: 'idle',
        statusLabel: 'Konfirmasi kuota',
        quotaText: '',
        portrait: null,
      });
    }

    for (const acc of accounts) {
      const role = typeof AgentProfiles !== 'undefined' ? AgentProfiles.roleLabel(acc) : 'Agen Muse';
      const hay = `${acc.alias} ${role} ${(acc.tags || []).join(' ')}`.toLowerCase();
      if (q && !hay.includes(q)) continue;
      const st = statusMap[acc.id] || { state: acc.logged_in ? 'idle' : 'offline', label: acc.logged_in ? 'Siap' : 'Offline' };
      const f = acc.logged_in && typeof fuel === 'function' ? fuel(acc.quota) : null;
      const spriteId = typeof OfficeCharacters !== 'undefined' ? OfficeCharacters.getSpriteId(acc) : null;
      const portrait = spriteId && typeof OfficeSprites !== 'undefined' ? OfficeSprites.getPortraitUrl(spriteId) : null;
      list.push({
        type: 'agent',
        id: acc.id,
        account: acc,
        name: acc.alias,
        role,
        status: st.state,
        statusLabel: st.label,
        quotaText: f ? `${f.left}%` : (acc.logged_in ? '—' : 'Offline'),
        portrait,
      });
    }
    return list;
  }

  function renderMentionMenu() {
    const dd = byId('command-mention-menu');
    if (!dd) return;
    if (!mentionOpen || !mentionItems.length) {
      dd.hidden = true;
      return;
    }
    mentionActiveIdx = Math.max(0, Math.min(mentionItems.length - 1, mentionActiveIdx));
    dd.replaceChildren(...mentionItems.map((item, idx) => h('button', {
      type: 'button',
      role: 'option',
      className: 'cmd-mention-item' + (idx === mentionActiveIdx ? ' active' : ''),
      ariaSelected: String(idx === mentionActiveIdx),
      onmousedown: (e) => { e.preventDefault(); applyMention(item); },
    },
    item.portrait
      ? h('img', { className: 'cmd-mention-avatar', src: item.portrait, alt: '' })
      : h('span', { className: 'cmd-mention-avatar all' }, typeof icon === 'function' ? icon('group') : '@'),
    h('span', { className: 'cmd-mention-copy' },
      h('strong', { textContent: item.name }),
      h('small', { textContent: item.role }),
    ),
    h('span', { className: 'cmd-mention-meta' },
      h('span', { className: `cmd-status-pill st-${item.status}`, textContent: item.statusLabel }),
      item.quotaText ? h('b', { textContent: item.quotaText }) : null,
    ))));
    dd.hidden = false;
  }

  function applyMention(item) {
    const input = byId('command-input');
    if (item.type === 'all') {
      allSelected = true;
      selectedIds = [];
    } else {
      allSelected = false;
      if (!selectedIds.includes(item.id)) selectedIds.push(item.id);
    }
    if (input && mentionTokenRange) {
      const val = input.value;
      input.value = `${val.slice(0, mentionTokenRange.start)}${val.slice(mentionTokenRange.end)}`.replace(/^\s+/, '');
      autoGrow(input);
      input.focus();
    }
    closeMention();
    renderTargetBar();
    renderSuggestion();
  }

  function checkMentionTrigger() {
    const input = byId('command-input');
    if (!input) return;
    const caret = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, caret);
    const match = /(^|\s)@([^\s@]*)$/.exec(before);
    if (!match) {
      closeMention();
      return;
    }
    const tokenStart = caret - match[2].length - 1;
    mentionTokenRange = { start: tokenStart, end: caret };
    mentionItems = buildMentionCandidates(match[2]);
    mentionOpen = mentionItems.length > 0;
    mentionActiveIdx = 0;
    renderMentionMenu();
  }

  function renderTargetBar() {
    const targetsEl = byId('command-targets');
    const filesEl = byId('command-files');
    const errEl = byId('command-error');
    const sendBtn = byId('command-send');
    const input = byId('command-input');
    const accounts = getAccounts();

    if (targetsEl) {
      const chips = [];
      if (allSelected) {
        chips.push(h('span', { className: 'cmd-chip all' },
          h('span', { textContent: `@all (${accounts.length} agen)` }),
          h('button', {
            type: 'button', className: 'bare', ariaLabel: 'Hapus @all',
            onclick: () => { allSelected = false; renderTargetBar(); renderSuggestion(); },
          }, typeof icon === 'function' ? icon('close') : '×'),
        ));
      } else {
        for (const id of selectedIds) {
          const acc = accounts.find((a) => a.id === id);
          if (!acc) continue;
          chips.push(h('span', { className: 'cmd-chip' },
            h('span', { className: `dot ${acc.logged_in ? 'ready' : 'offline'}` }),
            h('span', { textContent: acc.alias }),
            h('button', {
              type: 'button', className: 'bare', ariaLabel: `Hapus ${acc.alias}`,
              onclick: () => {
                selectedIds = selectedIds.filter((x) => x !== id);
                renderTargetBar();
                renderSuggestion();
              },
            }, typeof icon === 'function' ? icon('close') : '×'),
          ));
        }
      }
      if (!chips.length) {
        chips.push(h('span', {
          className: 'cmd-target-hint',
          textContent: accounts.length ? 'Pilih agen atau ketik @nama' : 'Tambahkan akun Muse untuk mengirim tugas',
        }));
      }
      targetsEl.replaceChildren(...chips);
    }

    if (filesEl) {
      filesEl.hidden = attachments.length === 0;
      filesEl.replaceChildren(...attachments.map((file, idx) => h('span', { className: 'cmd-chip file' },
        h('span', { textContent: `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)` }),
        h('button', {
          type: 'button', className: 'bare', ariaLabel: `Hapus ${file.name}`,
          onclick: () => { attachments.splice(idx, 1); renderTargetBar(); },
        }, typeof icon === 'function' ? icon('close') : '×'),
      )));
    }

    if (errEl) {
      if (!lastError) {
        errEl.hidden = true;
        errEl.replaceChildren();
      } else {
        errEl.hidden = false;
        const fallbackId = lastError.targetIds?.[0];
        const fallbackAcc = accounts.find((a) => a.id === fallbackId);
        errEl.replaceChildren(
          h('span', { textContent: lastError.text }),
          fallbackAcc ? h('button', {
            type: 'button',
            className: 'chip-mini',
            textContent: `Siapkan draf di Chat ${fallbackAcc.alias}`,
            onclick: () => openChatWithDraft(fallbackAcc.id, lastError.prompt),
          }) : null,
          h('button', {
            type: 'button', className: 'bare', ariaLabel: 'Tutup pesan error',
            onclick: () => { lastError = null; renderTargetBar(); },
          }, typeof icon === 'function' ? icon('close') : '×'),
        );
      }
    }

    if (sendBtn) {
      const hasText = Boolean(input?.value.trim() || attachments.length);
      sendBtn.disabled = Boolean(inFlightKey) || !accounts.length || !hasText;
      sendBtn.setAttribute('aria-busy', String(Boolean(inFlightKey)));
    }
  }

  function renderSuggestion() {
    const el = byId('command-suggestion');
    const input = byId('command-input');
    if (!el || !input || typeof AgentProfiles === 'undefined') return;
    const text = input.value.trim();
    if (allSelected || selectedIds.length > 0 || text.length < 6) {
      el.hidden = true;
      return;
    }
    const accounts = getAccounts();
    if (!accounts.length) { el.hidden = true; return; }
    const statusMap = typeof AgentStatus !== 'undefined' ? AgentStatus.getStatusMap() : {};
    const taskCounts = typeof WorkspaceTasks !== 'undefined' ? WorkspaceTasks.activeCountsByAccount() : {};
    const ranked = AgentProfiles.recommendAgent(text, accounts, statusMap, taskCounts);
    const best = ranked[0];
    if (!best || best.status === 'offline') {
      el.hidden = true;
      return;
    }
    const why = best.reasons.length ? best.reasons.join(' · ') : best.role;
    el.hidden = false;
    el.replaceChildren(
      h('span', { className: 'cmd-suggest-label', textContent: `Saran: ${best.account.alias}` }),
      h('small', { textContent: why }),
      h('button', {
        type: 'button',
        className: 'chip-mini active',
        textContent: 'Pilih agen',
        onclick: () => {
          selectedIds = [best.account.id];
          renderTargetBar();
          renderSuggestion();
          input.focus();
        },
      }),
    );
  }

  function openChatWithDraft(accountId, promptText) {
    if (typeof select !== 'function' || typeof go !== 'function') return;
    select(accountId, false);
    go('chat');
    const box = byId('text');
    if (box) {
      box.value = promptText;
      if (typeof drafts !== 'undefined') drafts[accountId] = promptText;
      byId('composer')?.classList.add('open');
      box.focus();
    }
    if (typeof toast === 'function') toast('Instruksi disiapkan di Chat. Periksa lalu kirim secara manual.');
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        const comma = str.indexOf(',');
        resolve(comma >= 0 ? str.slice(comma + 1) : str);
      };
      reader.onerror = () => reject(new Error('berkas_tidak_sah'));
      reader.readAsDataURL(file);
    });
  }

  async function handleFileSelect(fileList) {
    const picked = Array.from(fileList || []);
    if (!picked.length) return;
    const next = [...attachments];
    let total = next.reduce((sum, f) => sum + f.size, 0);
    for (const f of picked) {
      if (next.length >= MAX_FILES) {
        if (typeof toast === 'function') toast(`Maksimal ${MAX_FILES} lampiran per perintah.`);
        break;
      }
      if (total + f.size > MAX_TOTAL_BYTES) {
        if (typeof toast === 'function') toast('Total ukuran lampiran melebihi batas 15 MB.');
        continue;
      }
      try {
        const data = await readFileAsBase64(f);
        next.push({ name: f.name, type: f.type || 'application/octet-stream', data, size: f.size });
        total += f.size;
      } catch {
        if (typeof toast === 'function') toast(`Gagal membaca ${f.name}.`);
      }
    }
    attachments = next;
    renderTargetBar();
  }

  function confirmMultiSend(targetAccounts, isAll, promptText) {
    return new Promise((resolve) => {
      if (typeof ask !== 'function') return resolve(true);
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };
      const rows = targetAccounts.map((acc) => {
        const f = acc.logged_in && typeof fuel === 'function' ? fuel(acc.quota) : null;
        const statusText = !acc.logged_in ? 'Offline (perlu login)' : (f ? `Sisa kuota ${f.left}%` : 'Siap');
        return h('li', { className: 'cmd-confirm-row' },
          h('strong', { textContent: acc.alias }),
          h('span', { className: 'meta', textContent: statusText }),
        );
      });
      const dlg = byId('dialog');
      dlg?.addEventListener('close', () => done(false), { once: true });
      ask({
        title: isAll ? `Kirim ke semua agen (${targetAccounts.length} akun)?` : `Kirim ke ${targetAccounts.length} agen?`,
        ok: `Kirim ke ${targetAccounts.length} agen`,
        body: [
          h('p', {
            textContent: isAll
              ? 'Perintah @all akan memakai kuota di setiap akun Muse yang aktif secara bersamaan. Pastikan daftar penerima sudah sesuai.'
              : 'Instruksi ini akan dikirim langsung ke semua akun tujuan berikut dan memakai kuota masing-masing.',
          }),
          h('ul', { className: 'cmd-confirm-list' }, ...rows),
          h('p', { className: 'meta', textContent: `Ringkasan instruksi: "${promptText.slice(0, 140)}${promptText.length > 140 ? '…' : ''}"` }),
        ],
        submit: async () => { done(true); },
      });
    });
  }

  async function executeSend() {
    const input = byId('command-input');
    if (!input || inFlightKey) return;
    const raw = input.value;
    const { ids, isAll, cleanPrompt } = resolveTargetsFromText(raw);
    if (!cleanPrompt && !attachments.length) return;

    const accounts = getAccounts();
    if (!accounts.length) {
      lastError = { text: 'Tambahkan akun Muse terlebih dahulu.', targetIds: [], prompt: cleanPrompt };
      renderTargetBar();
      return;
    }

    let targetIds = ids;
    if (!targetIds.length) {
      // Jangan kirim otomatis tanpa pilihan agen yang jelas: pilih agen terfokus bila ada,
      // atau buka selector agen dan beri tahu pengguna.
      const focusedId = typeof VirtualOffice !== 'undefined' ? VirtualOffice.getSelectedId?.() : null;
      if (focusedId && accounts.some((a) => a.id === focusedId)) {
        targetIds = [focusedId];
        selectedIds = [focusedId];
        renderTargetBar();
      } else {
        mentionItems = buildMentionCandidates('');
        mentionOpen = true;
        mentionActiveIdx = 0;
        renderMentionMenu();
        lastError = { text: 'Pilih minimal satu agen tujuan atau ketik @nama sebelum mengirim.', targetIds: [], prompt: cleanPrompt };
        renderTargetBar();
        return;
      }
    }

    const targetAccounts = targetIds.map((id) => accounts.find((a) => a.id === id)).filter(Boolean);
    if (!targetAccounts.length) return;

    if (isAll || targetAccounts.length > 1) {
      const ok = await confirmMultiSend(targetAccounts, isAll, cleanPrompt || '(Lampiran berkas)');
      if (!ok) return;
    }

    // Cek akun yang belum login — arahkan ke Chat dengan draf siap jika satu akun offline.
    const loggedTargets = targetAccounts.filter((a) => a.logged_in);
    const offlineTargets = targetAccounts.filter((a) => !a.logged_in);
    if (!loggedTargets.length) {
      lastError = {
        text: `${offlineTargets.map((a) => a.alias).join(', ')} belum login di laptop. Siapkan draf di Chat atau login terlebih dahulu.`,
        targetIds: offlineTargets.map((a) => a.id),
        prompt: cleanPrompt,
      };
      renderTargetBar();
      return;
    }

    const key = `${Date.now()}:${loggedTargets.map((a) => a.id).join(',')}:${cleanPrompt.slice(0, 40)}`;
    inFlightKey = key;
    lastError = null;
    renderTargetBar();

    const filesPayload = attachments.map(({ name, type, data }) => ({ name, type, data }));
    const failed = [];
    const succeeded = [];

    try {
      for (const acc of loggedTargets) {
        const composed = typeof AgentProfiles !== 'undefined'
          ? AgentProfiles.composeTaskPrompt(acc.id, cleanPrompt)
          : { text: cleanPrompt, includedContext: false };

        const taskRecord = typeof WorkspaceTasks !== 'undefined'
          ? WorkspaceTasks.createFromCommand({
              title: cleanPrompt.split('\n')[0].slice(0, 120) || 'Lampiran berkas',
              description: cleanPrompt,
              accountId: acc.id,
              status: 'queued',
            })
          : null;

        if (typeof AgentStatus !== 'undefined') {
          AgentStatus.markQueued(acc.id, acc.alias, cleanPrompt || 'Lampiran berkas', taskRecord?.id || null);
        }

        try {
          await api('POST', `/accounts/${acc.id}/chat`, {
            text: composed.text,
            skill_id: null,
            ...(filesPayload.length ? { files: filesPayload } : {}),
          });
          succeeded.push(acc);
          if (typeof AgentStatus !== 'undefined') {
            AgentStatus.markCommandStarted(acc.id, acc.alias, cleanPrompt || 'Lampiran berkas', taskRecord?.id || null);
          }
          if (taskRecord && typeof WorkspaceTasks !== 'undefined') {
            WorkspaceTasks.setStatus(taskRecord.id, 'working');
          }
          // Sinkronkan glance langsung agar karakter segera berjalan ke workstation.
          if (typeof glance !== 'undefined') {
            glance[acc.id] = {
              ...(glance[acc.id] || { ok: true, approvals: [], last: '' }),
              working: true,
              activeTask: cleanPrompt.split('\n')[0].slice(0, 80) || 'Tugas baru',
            };
          }
        } catch (err) {
          const reason = typeof message === 'function' ? message(err) : String(err?.message || err);
          failed.push({ acc, reason });
          if (typeof AgentStatus !== 'undefined') {
            AgentStatus.markCommandFailed(acc.id, acc.alias, reason, taskRecord?.id || null);
          }
          if (taskRecord && typeof WorkspaceTasks !== 'undefined') {
            WorkspaceTasks.setStatus(taskRecord.id, 'failed', reason);
          }
        }
      }

      if (succeeded.length) {
        if (!failed.length) {
          input.value = '';
          attachments = [];
          allSelected = false;
          autoGrow(input);
        }
        window.syncOffice?.();
        if (typeof loadGlance === 'function') loadGlance();
        if (typeof toast === 'function') {
          toast(`Instruksi dikirim ke ${succeeded.map((a) => a.alias).join(', ')}.`);
        }
      }

      if (failed.length || offlineTargets.length) {
        const parts = [];
        if (failed.length) parts.push(`Gagal ke ${failed.map((f) => `${f.acc.alias} (${f.reason})`).join('; ')}`);
        if (offlineTargets.length) parts.push(`Dilewati karena belum login: ${offlineTargets.map((a) => a.alias).join(', ')}`);
        lastError = {
          text: parts.join(' · '),
          targetIds: [...failed.map((f) => f.acc.id), ...offlineTargets.map((a) => a.id)],
          prompt: cleanPrompt,
        };
      }
    } finally {
      inFlightKey = null;
      renderTargetBar();
      renderSuggestion();
    }
  }

  function init() {
    if (initialized) return;
    const bar = byId('office-command-bar');
    const input = byId('command-input');
    if (!bar || !input) return;
    initialized = true;

    bar.classList.toggle('minimized', minimized);

    byId('command-expand')?.addEventListener('click', openAndFocus);
    byId('command-minimize')?.addEventListener('click', () => setMinimized(true));

    byId('command-pick-agent')?.addEventListener('click', () => {
      if (mentionOpen) {
        closeMention();
      } else {
        mentionTokenRange = null;
        mentionItems = buildMentionCandidates('');
        mentionOpen = mentionItems.length > 0;
        mentionActiveIdx = 0;
        renderMentionMenu();
      }
    });

    const fileInput = byId('command-file-input');
    byId('command-attach')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', async () => {
      await handleFileSelect(fileInput.files);
      fileInput.value = '';
    });

    byId('command-send')?.addEventListener('click', () => executeSend());

    input.addEventListener('input', () => {
      autoGrow(input);
      checkMentionTrigger();
      renderTargetBar();
      renderSuggestion();
    });

    input.addEventListener('keydown', (e) => {
      if (mentionOpen) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          mentionActiveIdx = (mentionActiveIdx + 1) % mentionItems.length;
          renderMentionMenu();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          mentionActiveIdx = (mentionActiveIdx - 1 + mentionItems.length) % mentionItems.length;
          renderMentionMenu();
          return;
        }
        if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
          e.preventDefault();
          if (mentionItems[mentionActiveIdx]) applyMention(mentionItems[mentionActiveIdx]);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeMention();
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        executeSend();
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        input.blur();
      }
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (document.body.dataset.tab !== 'beranda' && typeof go === 'function') go('beranda');
        openAndFocus();
      }
    });

    document.addEventListener('pointerdown', (e) => {
      if (mentionOpen && !bar.contains(e.target)) closeMention();
    });

    renderTargetBar();
  }

  return {
    init,
    openAndFocus,
    setMinimized,
    targetAgent,
    resolveTargetsFromText,
    renderTargetBar,
    renderSuggestion,
    executeSend,
    getState: () => ({ selectedIds: [...selectedIds], allSelected, minimized, attachmentsCount: attachments.length }),
  };
})();
