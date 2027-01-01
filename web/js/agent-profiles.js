// --- Agent Personalization Store, Smart Task Assignment & 5-Tab Modal ---

const AgentProfiles = (() => {
  const STORAGE_KEY = 'mw_agent_profiles_v1';

  const ROLES = [
    'Content Researcher',
    'Social Media Specialist',
    'Affiliate Specialist',
    'Copywriter',
    'Video Editor',
    'Graphic Designer',
    'Software Engineer',
    'Personal Assistant',
    'Custom Role',
  ];

  const PERSONALITIES = [
    {
      id: 'auto',
      label: 'Otomatis',
      desc: 'Mengikuti profil bawaan karakter yang seimbang.',
      weights: null,
    },
    {
      id: 'focused',
      label: 'Focused',
      desc: 'Lebih sering berada di sekitar workstation dan membaca fokus.',
      weights: {
        read_book: 2.3, meeting_sit: 1.7, make_coffee: 1.5, bar_coffee: 1.1,
        stroll: 0.7, lounge_relax: 0.7, beanbag_relax: 0.5, socialize: 0.7,
        play_arcade: 0.3, play_foosball: 0.3, play_console: 0.3, greenhouse_relax: 1.0, balcony_relax: 1.0,
      },
    },
    {
      id: 'relaxed',
      label: 'Relaxed',
      desc: 'Lebih sering bersantai di sofa, bean bag, dan balkon.',
      weights: {
        lounge_relax: 2.8, beanbag_relax: 2.6, balcony_relax: 2.2, greenhouse_relax: 2.0,
        bar_coffee: 1.5, make_coffee: 1.2, read_book: 1.2, stroll: 1.0,
        socialize: 1.0, meeting_sit: 0.6, play_arcade: 0.9, play_foosball: 0.8, play_console: 1.4,
      },
    },
    {
      id: 'social',
      label: 'Social',
      desc: 'Lebih sering berada di coffee bar, area meeting, dan mengobrol.',
      weights: {
        socialize: 3.0, bar_coffee: 2.5, make_coffee: 2.1, meeting_sit: 2.2,
        play_foosball: 1.7, lounge_relax: 1.2, stroll: 1.3, balcony_relax: 1.2,
        greenhouse_relax: 1.1, play_console: 1.2, read_book: 0.6, beanbag_relax: 0.7, play_arcade: 0.8,
      },
    },
    {
      id: 'creative',
      label: 'Creative',
      desc: 'Lebih sering mengunjungi studio kreatif, taman indoor, dan ruang baca.',
      weights: {
        greenhouse_relax: 2.7, balcony_relax: 2.2, read_book: 1.9, make_coffee: 1.8,
        bar_coffee: 1.6, stroll: 1.6, lounge_relax: 1.4, socialize: 1.4,
        meeting_sit: 1.3, beanbag_relax: 1.2, play_arcade: 1.0, play_console: 1.0, play_foosball: 0.9,
      },
    },
    {
      id: 'energetic',
      label: 'Energetic',
      desc: 'Lebih sering berkeliling kantor dan bermain di area rekreasi.',
      weights: {
        play_arcade: 2.8, play_foosball: 2.7, play_console: 2.5, stroll: 2.4,
        socialize: 1.8, make_coffee: 1.7, bar_coffee: 1.4, beanbag_relax: 1.1,
        greenhouse_relax: 1.0, balcony_relax: 1.0, lounge_relax: 0.7, read_book: 0.5, meeting_sit: 0.8,
      },
    },
    {
      id: 'quiet',
      label: 'Quiet',
      desc: 'Lebih sering membaca buku di lantai dua dan bersantai di sudut tenang.',
      weights: {
        read_book: 3.0, greenhouse_relax: 2.5, balcony_relax: 2.4, lounge_relax: 1.9,
        beanbag_relax: 1.5, make_coffee: 1.1, bar_coffee: 0.8, stroll: 0.8,
        meeting_sit: 0.7, socialize: 0.4, play_arcade: 0.3, play_foosball: 0.3, play_console: 0.6,
      },
    },
    {
      id: 'custom',
      label: 'Custom',
      desc: 'Atur preferensi aktivitas sesuai keinginan Anda.',
      weights: null,
    },
  ];

  const ACTIVITY_CHOICES = [
    { id: 'make_coffee', label: 'Membuat kopi' },
    { id: 'bar_coffee', label: 'Minum kopi di bar' },
    { id: 'read_book', label: 'Membaca buku' },
    { id: 'lounge_relax', label: 'Duduk di sofa' },
    { id: 'beanbag_relax', label: 'Bersantai di bean bag' },
    { id: 'play_arcade', label: 'Bermain arcade' },
    { id: 'play_console', label: 'Menonton TV / konsol' },
    { id: 'play_foosball', label: 'Bermain foosball' },
    { id: 'greenhouse_relax', label: 'Taman indoor' },
    { id: 'balcony_relax', label: 'Balkon lantai 2' },
    { id: 'socialize', label: 'Mengobrol dengan rekan' },
    { id: 'meeting_sit', label: 'Meja meeting' },
    { id: 'stroll', label: 'Berjalan santai' },
  ];

  const REST_AREAS = [
    { id: 'auto', label: 'Otomatis' },
    { id: 'sofa', label: 'Sofa Lounge' },
    { id: 'beanbag', label: 'Area Bean Bag' },
    { id: 'coffee', label: 'Coffee Bar' },
    { id: 'greenhouse', label: 'Taman Indoor Lt. 2' },
    { id: 'library', label: 'Perpustakaan Lt. 2' },
    { id: 'balcony', label: 'Balkon Lt. 2' },
  ];

  const INDICATOR_COLORS = [
    { id: '', label: 'Default' },
    { id: '#10b981', label: 'Emerald' },
    { id: '#3b82f6', label: 'Cobalt' },
    { id: '#f59e0b', label: 'Amber' },
    { id: '#ec4899', label: 'Rose' },
    { id: '#8b5cf6', label: 'Violet' },
    { id: '#14b8a6', label: 'Teal' },
    { id: '#64748b', label: 'Slate' },
  ];

  const ROLE_KEYWORDS = {
    'Content Researcher': ['riset', 'research', 'ide', 'tren', 'trend', 'analisis', 'analisa', 'data', 'referensi', 'topik', 'market', 'kompetitor', 'insight'],
    'Social Media Specialist': ['sosmed', 'social', 'instagram', 'ig', 'tiktok', 'reels', 'thread', 'konten', 'posting', 'jadwal', 'engagement', 'viral', 'kalender'],
    'Affiliate Specialist': ['affiliate', 'afiliasi', 'shopee', 'tokopedia', 'komisi', 'produk', 'review', 'keranjang', 'konversi', 'promo', 'diskon', 'link'],
    'Copywriter': ['copy', 'copywriting', 'caption', 'naskah', 'skrip', 'script', 'headline', 'artikel', 'blog', 'email', 'iklan', 'tulisan', 'storytelling', 'hook'],
    'Video Editor': ['video', 'edit', 'editing', 'cut', 'transisi', 'youtube', 'shorts', 'reels', 'storyboard', 'footage', 'audio', 'subtitle'],
    'Graphic Designer': ['desain', 'design', 'poster', 'banner', 'thumbnail', 'visual', 'carousel', 'layout', 'warna', 'ilustrasi', 'logo', 'infografis'],
    'Software Engineer': ['kode', 'code', 'coding', 'bug', 'fix', 'api', 'backend', 'frontend', 'script', 'database', 'sql', 'rust', 'js', 'python', 'fitur', 'refactor', 'test'],
    'Personal Assistant': ['ringkas', 'rangkum', 'jadwal', 'agenda', 'catatan', 'notulen', 'email', 'balas', 'bantu', 'rencana', 'checklist', 'admin', 'laporan'],
  };

  function defaultProfile() {
    return {
      role: '',
      customRole: '',
      bio: '',
      skills: [],
      team: '',
      color: '',
      instructions: {
        responsibility: '',
        tone: '',
        language: 'Bahasa Indonesia',
        target: '',
        constraints: '',
        extra: '',
        includeInCommands: false,
      },
      workspace: {
        deskIndex: null,
        floorId: 'auto',
        restArea: 'auto',
        favoriteActivities: [],
        walkFrequency: 1,
        idleDuration: 1,
      },
      personality: 'auto',
      customWeights: {
        workstation: 1,
        coffee: 1,
        lounge: 1,
        reading: 1,
        games: 1,
        social: 1,
        stroll: 1,
      },
      preferences: {
        platforms: [],
        categories: [],
        notify: true,
        sound: true,
        workStart: '09:00',
        workEnd: '18:00',
        autonomous: true,
      },
    };
  }

  let localStore = loadLocal();
  const listeners = new Set();

  function loadLocal() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeLocal() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(localStore));
    } catch {
      // Abaikan bila kuota storage browser penuh.
    }
  }

  function clampNum(v, min, max, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }

  function cleanList(val, maxItems = 12) {
    const arr = Array.isArray(val) ? val : String(val || '').split(',');
    return [...new Set(arr.map((s) => String(s || '').trim()).filter(Boolean))].slice(0, maxItems);
  }

  function normalize(raw) {
    const base = defaultProfile();
    if (!raw || typeof raw !== 'object') return base;
    const role = typeof raw.role === 'string' ? raw.role.trim().slice(0, 60) : '';
    const customRole = typeof raw.customRole === 'string' ? raw.customRole.trim().slice(0, 60) : '';
    const bio = typeof raw.bio === 'string' ? raw.bio.trim().slice(0, 240) : '';
    const team = typeof raw.team === 'string' ? raw.team.trim().slice(0, 60) : '';
    const color = typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color.trim()) ? raw.color.trim() : '';

    const ins = raw.instructions && typeof raw.instructions === 'object' ? raw.instructions : {};
    const ws = raw.workspace && typeof raw.workspace === 'object' ? raw.workspace : {};
    const cw = raw.customWeights && typeof raw.customWeights === 'object' ? raw.customWeights : {};
    const pr = raw.preferences && typeof raw.preferences === 'object' ? raw.preferences : {};

    const deskRaw = ws.deskIndex;
    const deskIndex = deskRaw === null || deskRaw === undefined || deskRaw === ''
      ? null
      : (Number.isInteger(Number(deskRaw)) && Number(deskRaw) >= 0 && Number(deskRaw) <= 10 ? Number(deskRaw) : null);

    const personality = PERSONALITIES.some((p) => p.id === raw.personality) ? raw.personality : 'auto';
    const validActs = new Set(ACTIVITY_CHOICES.map((a) => a.id));

    return {
      role,
      customRole,
      bio,
      skills: cleanList(raw.skills, 12),
      team,
      color,
      instructions: {
        responsibility: String(ins.responsibility || '').trim().slice(0, 600),
        tone: String(ins.tone || '').trim().slice(0, 240),
        language: String(ins.language || 'Bahasa Indonesia').trim().slice(0, 60) || 'Bahasa Indonesia',
        target: String(ins.target || '').trim().slice(0, 400),
        constraints: String(ins.constraints || '').trim().slice(0, 500),
        extra: String(ins.extra || '').trim().slice(0, 1000),
        includeInCommands: Boolean(ins.includeInCommands),
      },
      workspace: {
        deskIndex,
        floorId: ['auto', 'floor-1', 'floor-2'].includes(ws.floorId) ? ws.floorId : 'auto',
        restArea: REST_AREAS.some((r) => r.id === ws.restArea) ? ws.restArea : 'auto',
        favoriteActivities: cleanList(ws.favoriteActivities, 8).filter((id) => validActs.has(id)),
        walkFrequency: clampNum(ws.walkFrequency, 0.4, 2, 1),
        idleDuration: clampNum(ws.idleDuration, 0.5, 2, 1),
      },
      personality,
      customWeights: {
        workstation: clampNum(cw.workstation, 0.2, 3, 1),
        coffee: clampNum(cw.coffee, 0.2, 3, 1),
        lounge: clampNum(cw.lounge, 0.2, 3, 1),
        reading: clampNum(cw.reading, 0.2, 3, 1),
        games: clampNum(cw.games, 0.2, 3, 1),
        social: clampNum(cw.social, 0.2, 3, 1),
        stroll: clampNum(cw.stroll, 0.2, 3, 1),
      },
      preferences: {
        platforms: cleanList(pr.platforms, 10),
        categories: cleanList(pr.categories, 10),
        notify: pr.notify !== false,
        sound: pr.sound !== false,
        workStart: /^\d{2}:\d{2}$/.test(String(pr.workStart || '')) ? pr.workStart : '09:00',
        workEnd: /^\d{2}:\d{2}$/.test(String(pr.workEnd || '')) ? pr.workEnd : '18:00',
        autonomous: pr.autonomous !== false,
      },
    };
  }

  function findAccount(idOrAcc) {
    if (!idOrAcc) return null;
    if (typeof idOrAcc === 'object') return idOrAcc;
    if (typeof state !== 'undefined' && Array.isArray(state.accounts)) {
      return state.accounts.find((a) => a.id === idOrAcc) || null;
    }
    return null;
  }

  function get(idOrAcc) {
    const acc = findAccount(idOrAcc);
    const id = typeof idOrAcc === 'string' ? idOrAcc : acc?.id;
    const raw = acc?.profile || (id ? localStore[id] : null);
    return normalize(raw);
  }

  function roleLabel(idOrAcc) {
    const p = get(idOrAcc);
    if (p.role === 'Custom Role') return p.customRole || 'Agen Muse';
    return p.role || 'Agen Muse';
  }

  function hasActiveInstructions(profile) {
    const ins = profile?.instructions;
    if (!ins) return false;
    return Boolean(
      ins.responsibility || ins.tone || ins.target || ins.constraints || ins.extra
    );
  }

  /**
   * Menyusun teks tugas dengan konteks instruksi agen ONLY bila pengguna mengaktifkan
   * opsi `includeInCommands`. Tidak pernah mengubah pengaturan internal akun Muse.
   */
  function composeTaskPrompt(idOrAcc, rawText) {
    const text = String(rawText || '').trim();
    const p = get(idOrAcc);
    if (!p.instructions.includeInCommands || !hasActiveInstructions(p)) {
      return { text, includedContext: false };
    }
    const role = roleLabel(idOrAcc);
    const lines = [`[Konteks Agen · ${role}]`];
    if (p.instructions.responsibility) lines.push(`Tanggung jawab: ${p.instructions.responsibility}`);
    if (p.instructions.tone) lines.push(`Gaya komunikasi: ${p.instructions.tone}`);
    if (p.instructions.language) lines.push(`Bahasa: ${p.instructions.language}`);
    if (p.instructions.target) lines.push(`Target: ${p.instructions.target}`);
    if (p.instructions.constraints) lines.push(`Batasan: ${p.instructions.constraints}`);
    if (p.instructions.extra) lines.push(`Catatan tambahan: ${p.instructions.extra}`);
    lines.push('---', text);
    return { text: lines.join('\n'), includedContext: true };
  }

  /**
   * Menghitung bobot aktivitas visual berdasarkan kepribadian, favorit, dan rest area agen.
   */
  function behaviorProfile(accountId) {
    const p = get(accountId);
    let weights = null;
    if (p.personality === 'custom') {
      const cw = p.customWeights;
      weights = {
        make_coffee: cw.coffee,
        bar_coffee: cw.coffee,
        lounge_relax: cw.lounge,
        beanbag_relax: cw.lounge,
        balcony_relax: cw.lounge,
        greenhouse_relax: (cw.lounge + cw.reading) / 2,
        read_book: cw.reading,
        play_arcade: cw.games,
        play_foosball: cw.games,
        play_console: cw.games,
        socialize: cw.social,
        meeting_sit: (cw.social + cw.workstation) / 2,
        stroll: cw.stroll,
      };
    } else if (p.personality !== 'auto') {
      const preset = PERSONALITIES.find((item) => item.id === p.personality);
      if (preset?.weights) weights = { ...preset.weights };
    }
    if (weights && p.workspace.favoriteActivities.length) {
      for (const actId of p.workspace.favoriteActivities) {
        weights[actId] = (weights[actId] ?? 1) * 1.65;
      }
    }
    const restBoostMap = {
      sofa: ['lounge_relax'],
      beanbag: ['beanbag_relax'],
      coffee: ['make_coffee', 'bar_coffee'],
      greenhouse: ['greenhouse_relax'],
      library: ['read_book'],
      balcony: ['balcony_relax'],
    };
    const restActs = restBoostMap[p.workspace.restArea];
    if (restActs) {
      weights = weights || {};
      for (const actId of restActs) weights[actId] = (weights[actId] ?? 1) * 1.5;
    }
    return {
      personality: p.personality,
      weights,
      deskIndex: p.workspace.deskIndex,
      floorId: p.workspace.floorId,
      walkFrequency: p.workspace.walkFrequency,
      idleDuration: p.workspace.idleDuration,
      autonomous: p.preferences.autonomous,
      notify: p.preferences.notify,
      sound: p.preferences.sound,
      color: p.color,
      role: roleLabel(accountId),
    };
  }

  async function save(accountId, profilePatch, accountFields = {}) {
    const merged = normalize({ ...get(accountId), ...profilePatch });
    localStore[accountId] = merged;
    writeLocal();

    const payload = { profile: merged };
    if (typeof accountFields.alias === 'string' && accountFields.alias.trim()) {
      payload.alias = accountFields.alias.trim();
    }
    if (Array.isArray(accountFields.tags)) {
      payload.tags = accountFields.tags;
    }
    if (typeof accountFields.spriteId === 'string' && accountFields.spriteId) {
      payload.character = { sprite_id: accountFields.spriteId };
    }

    let savedAcc = null;
    if (typeof api === 'function') {
      try {
        savedAcc = await api('PATCH', `/accounts/${accountId}`, payload);
        if (typeof put === 'function') put(savedAcc);
      } catch {
        // Offline / preview fallback: tetap perbarui state lokal di memori.
        if (typeof state !== 'undefined' && Array.isArray(state.accounts)) {
          const idx = state.accounts.findIndex((a) => a.id === accountId);
          if (idx >= 0) {
            state.accounts[idx] = {
              ...state.accounts[idx],
              ...(payload.alias ? { alias: payload.alias } : {}),
              ...(payload.tags ? { tags: payload.tags } : {}),
              ...(payload.character ? { character: payload.character } : {}),
              profile: merged,
            };
            savedAcc = state.accounts[idx];
          }
        }
      }
    }
    if (payload.character?.sprite_id && typeof OfficeCharacters !== 'undefined') {
      const ent = OfficeCharacters.get?.(accountId);
      if (ent) {
        ent.spriteId = payload.character.sprite_id;
        ent.clipPlayer?.setClips(OfficeSprites.getAnimations(payload.character.sprite_id));
      }
    }
    notify(accountId, merged);
    if (typeof renderAccounts === 'function') renderAccounts();
    if (typeof renderChatHead === 'function') renderChatHead();
    window.syncOffice?.();
    return { profile: merged, account: savedAcc };
  }

  function notify(accountId, profile) {
    for (const fn of listeners) {
      try { fn(accountId, profile); } catch { /* noop */ }
    }
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  /**
   * Smart Task Assignment: merekomendasikan agen terbaik berdasarkan role, keahlian,
   * sisa kuota, status aktual, jumlah tugas aktif, dan preferensi. Tidak mengirim otomatis.
   */
  function recommendAgent(promptText, accounts = [], statusMap = {}, activeTaskCounts = {}) {
    const text = String(promptText || '').trim().toLowerCase();
    if (!accounts.length) return [];
    const tokens = text.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);

    const scored = accounts.map((acc) => {
      const p = get(acc);
      const role = roleLabel(acc);
      const status = statusMap[acc.id]?.state || (acc.logged_in ? 'idle' : 'offline');
      const f = acc.logged_in && typeof fuel === 'function' ? fuel(acc.quota) : null;
      const quotaLeft = f ? f.left : (acc.logged_in ? 50 : 0);
      const activeCount = Number(activeTaskCounts[acc.id] || 0);

      let score = 0;
      const reasons = [];

      // 1. Kecocokan role & kata kunci tugas
      if (text.length >= 3) {
        const roleHits = (ROLE_KEYWORDS[p.role] || []).filter((kw) => text.includes(kw));
        if (roleHits.length) {
          score += 36 + Math.min(20, roleHits.length * 8);
          reasons.push(`Role ${role}`);
        } else if (role !== 'Agen Muse' && tokens.some((tk) => role.toLowerCase().includes(tk))) {
          score += 32;
          reasons.push(`Role ${role}`);
        }

        // 2. Kecocokan keahlian, platform, kategori, dan tag
        const skillMatch = p.skills.find((s) => text.includes(s.toLowerCase()) || tokens.some((tk) => s.toLowerCase().includes(tk)));
        if (skillMatch) {
          score += 24;
          reasons.push(`Keahlian ${skillMatch}`);
        }
        const platMatch = p.preferences.platforms.find((s) => text.includes(s.toLowerCase()));
        if (platMatch) {
          score += 18;
          reasons.push(`Platform ${platMatch}`);
        }
        const catMatch = p.preferences.categories.find((s) => text.includes(s.toLowerCase()));
        if (catMatch) {
          score += 14;
          reasons.push(`Kategori ${catMatch}`);
        }
        const tagMatch = (acc.tags || []).find((t) => text.includes(t.toLowerCase()));
        if (tagMatch) {
          score += 14;
          reasons.push(`Tag #${tagMatch}`);
        }
      }

      // 3. Status agen aktual
      if (status === 'idle' || status === 'completed') {
        score += 22;
        reasons.push('Siap bertugas');
      } else if (status === 'working' || status === 'queued') {
        score -= 10;
      } else if (status === 'approval') {
        score -= 18;
      } else if (status === 'offline') {
        score -= 70;
      }

      // 4. Sisa kuota
      if (f) {
        if (f.left <= 0) {
          score -= 55;
        } else {
          score += Math.round((f.left / 100) * 20);
          if (f.left >= 50) reasons.push(`Kuota ${f.left}%`);
        }
      } else if (acc.logged_in) {
        score += 8;
      }

      // 5. Beban tugas aktif & pin
      score -= activeCount * 8;
      if (acc.pinned) score += 4;

      return {
        account: acc,
        profile: p,
        role,
        status,
        quotaLeft,
        score,
        reasons: reasons.slice(0, 3),
      };
    });

    scored.sort((a, b) => b.score - a.score || b.quotaLeft - a.quotaLeft || a.account.alias.localeCompare(b.account.alias, 'id'));
    return scored;
  }

  // --- 5-Tab Modal Personalisasi Agen ---
  let modalEl = null;
  let previewRaf = 0;

  function stopPreviewLoop() {
    if (previewRaf) {
      cancelAnimationFrame(previewRaf);
      previewRaf = 0;
    }
  }

  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.getElementById('personalize-dialog');
    if (modalEl) return modalEl;
    modalEl = h('dialog', { id: 'personalize-dialog', className: 'personalize-dialog' });
    modalEl.addEventListener('close', stopPreviewLoop);
    document.body.append(modalEl);
    return modalEl;
  }

  function openModal(accountId, initialTab = 'profil') {
    const acc = findAccount(accountId);
    if (!acc) return;
    const dlg = ensureModal();
    const draft = JSON.parse(JSON.stringify(get(acc)));
    let aliasVal = acc.alias;
    let tagsVal = (acc.tags || []).join(', ');
    let spriteVal = typeof OfficeCharacters !== 'undefined' ? OfficeCharacters.getSpriteId(acc) : 'agent-01-kai';
    let activeTab = initialTab;
    let previewAnim = 'walk_down';

    const tabs = [
      { id: 'profil', label: 'Profil' },
      { id: 'instruksi', label: 'Instruksi Agen' },
      { id: 'workspace', label: 'Workspace' },
      { id: 'personality', label: 'Personality' },
      { id: 'preferensi', label: 'Preferensi' },
    ];

    const bodyWrap = h('div', { className: 'personalize-body' });
    const tabBar = h('div', { className: 'personalize-tabs', role: 'tablist', ariaLabel: 'Tab personalisasi agen' });
    const errorEl = h('p', { className: 'error', role: 'alert' });

    function startSpritePreview(canvas) {
      stopPreviewLoop();
      if (!canvas || typeof OfficeSprites === 'undefined') return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      const player = OfficeSprites.createClipPlayer(OfficeSprites.getAnimations(spriteVal));
      player.setClip(previewAnim, true);
      let last = performance.now();
      function frame(now) {
        if (!dlg.open || !canvas.isConnected) return stopPreviewLoop();
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        player.update(dt, true);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const sheet = OfficeSprites.getSpriteImage(spriteVal);
        const f = player.getFrame();
        if (sheet && sheet.complete && sheet.naturalWidth > 0) {
          const fw = OfficeSprites.FRAME_W || 96;
          const fh = OfficeSprites.FRAME_H || 144;
          const cols = OfficeSprites.COLUMNS || 4;
          const sx = (f.frameIndex % cols) * fw;
          const sy = Math.floor(f.frameIndex / cols) * fh;
          ctx.save();
          ctx.translate(canvas.width / 2, canvas.height - 6);
          if (f.flipX) ctx.scale(-1, 1);
          const scale = 0.72;
          ctx.drawImage(sheet, sx, sy, fw, fh, -(fw * scale) / 2, -(fh * scale), fw * scale, fh * scale);
          ctx.restore();
        }
        previewRaf = requestAnimationFrame(frame);
      }
      previewRaf = requestAnimationFrame(frame);
    }

    function renderTab() {
      stopPreviewLoop();
      tabBar.replaceChildren(...tabs.map((t) => h('button', {
        type: 'button',
        role: 'tab',
        className: 'personalize-tab',
        ariaSelected: String(t.id === activeTab),
        textContent: t.label,
        onclick: () => { activeTab = t.id; renderTab(); },
      })));

      if (activeTab === 'profil') {
        const roleSel = h('select', {
          onchange: (e) => { draft.role = e.target.value; renderTab(); },
        }, h('option', { value: '', textContent: 'Pilih role agen…' }), ...ROLES.map((r) => h('option', { value: r, textContent: r })));
        roleSel.value = draft.role;

        const customRoleInput = h('input', {
          value: draft.customRole,
          maxLength: 60,
          placeholder: 'Misalnya Brand Strategist',
          oninput: (e) => { draft.customRole = e.target.value; },
        });

        bodyWrap.replaceChildren(
          h('div', { className: 'personalize-grid' },
            h('label', {}, 'Nama tampilan', h('input', {
              value: aliasVal, maxLength: 60, required: true,
              oninput: (e) => { aliasVal = e.target.value; },
            })),
            h('label', {}, 'Role', roleSel),
            ...(draft.role === 'Custom Role' ? [h('label', {}, 'Nama role khusus', customRoleInput)] : []),
            h('label', {}, 'Grup / Tim', h('input', {
              value: draft.team, maxLength: 60, placeholder: 'Misalnya Tim Konten',
              oninput: (e) => { draft.team = e.target.value; },
            })),
            h('label', {}, 'Keahlian (pisahkan koma)', h('input', {
              value: draft.skills.join(', '), placeholder: 'Riset tren, SEO, Scriptwriting',
              oninput: (e) => { draft.skills = cleanList(e.target.value, 12); },
            })),
            h('label', {}, 'Tag (pisahkan koma)', h('input', {
              value: tagsVal, placeholder: 'utama, konten, riset',
              oninput: (e) => { tagsVal = e.target.value; },
            })),
          ),
          h('label', { className: 'personalize-full' }, 'Deskripsi singkat', h('textarea', {
            rows: 2, maxLength: 240, value: draft.bio,
            placeholder: 'Fokus pekerjaan dan peran agen ini di tim Anda…',
            oninput: (e) => { draft.bio = e.target.value; },
          })),
          h('div', { className: 'personalize-swatches' },
            h('span', { className: 'personalize-label', textContent: 'Warna indikator opsional' }),
            h('div', { className: 'swatch-row' }, ...INDICATOR_COLORS.map((c) => h('button', {
              type: 'button',
              className: 'swatch-btn' + (draft.color === c.id ? ' active' : ''),
              title: c.label,
              ariaPressed: String(draft.color === c.id),
              onclick: () => { draft.color = c.id; renderTab(); },
            }, h('span', { className: 'swatch-dot', style: c.id ? `background:${c.id}` : '' }), c.label))),
          ),
        );
      } else if (activeTab === 'instruksi') {
        const modeBanner = h('div', {
          className: 'personalize-banner' + (draft.instructions.includeInCommands ? ' active' : ''),
        },
        h('strong', {
          textContent: draft.instructions.includeInCommands
            ? 'Aktif: Disertakan sebagai konteks tugas dari Command Center'
            : 'Mode visual saja (tidak mengubah instruksi yang dikirim ke Muse)',
        }),
        h('p', {
          textContent: 'Muse belum menyediakan API pengubah custom instruction bawaan. Jika opsi di bawah aktif, instruksi ini hanya ditambahkan sebagai konteks saat Anda mengirim tugas dari Workspace dan tidak mengubah pengaturan internal akun Muse.',
        }));

        const toggle = h('input', {
          type: 'checkbox',
          checked: draft.instructions.includeInCommands,
          onchange: (e) => { draft.instructions.includeInCommands = e.target.checked; renderTab(); },
        });

        bodyWrap.replaceChildren(
          modeBanner,
          h('label', { className: 'check' }, toggle, ' Sertakan instruksi ini sebagai konteks pada tugas dari Command Center'),
          h('div', { className: 'personalize-grid' },
            h('label', {}, 'Gaya komunikasi', h('input', {
              value: draft.instructions.tone, placeholder: 'Ringkas, langsung ke poin, ramah',
              oninput: (e) => { draft.instructions.tone = e.target.value; },
            })),
            h('label', {}, 'Bahasa default', h('input', {
              value: draft.instructions.language, placeholder: 'Bahasa Indonesia',
              oninput: (e) => { draft.instructions.language = e.target.value; },
            })),
          ),
          h('label', { className: 'personalize-full' }, 'Tanggung jawab utama', h('textarea', {
            rows: 2, value: draft.instructions.responsibility,
            placeholder: 'Contoh: Mencari ide konten teknologi harian dan menyusun outline singkat.',
            oninput: (e) => { draft.instructions.responsibility = e.target.value; },
          })),
          h('label', { className: 'personalize-full' }, 'Target pekerjaan', h('textarea', {
            rows: 2, value: draft.instructions.target,
            placeholder: 'Contoh: Menghasilkan 3 ide siap produksi lengkap dengan hook.',
            oninput: (e) => { draft.instructions.target = e.target.value; },
          })),
          h('label', { className: 'personalize-full' }, 'Batasan pekerjaan', h('textarea', {
            rows: 2, value: draft.instructions.constraints,
            placeholder: 'Contoh: Hindari klaim tanpa sumber dan jangan mengirim pesan keluar tanpa persetujuan.',
            oninput: (e) => { draft.instructions.constraints = e.target.value; },
          })),
          h('label', { className: 'personalize-full' }, 'Instruksi tambahan', h('textarea', {
            rows: 2, value: draft.instructions.extra,
            placeholder: 'Catatan format output atau standar tim…',
            oninput: (e) => { draft.instructions.extra = e.target.value; },
          })),
        );
      } else if (activeTab === 'workspace') {
        const desks = typeof OfficeMap !== 'undefined' ? OfficeMap.build().desks : [];
        const floorSel = h('select', {
          onchange: (e) => { draft.workspace.floorId = e.target.value; renderTab(); },
        },
        h('option', { value: 'auto', textContent: 'Otomatis (Lantai 1 & 2)' }),
        h('option', { value: 'floor-1', textContent: 'Lantai 1' }),
        h('option', { value: 'floor-2', textContent: 'Lantai 2' }));
        floorSel.value = draft.workspace.floorId;

        const filteredDesks = desks.filter((d) => draft.workspace.floorId === 'auto' || d.floorId === draft.workspace.floorId);
        const deskSel = h('select', {
          onchange: (e) => {
            draft.workspace.deskIndex = e.target.value === '' ? null : Number(e.target.value);
          },
        },
        h('option', { value: '', textContent: 'Otomatis (meja kosong pertama)' }),
        ...filteredDesks.map((d) => {
          const owner = (state.accounts || []).find((other) => other.id !== acc.id && get(other).workspace.deskIndex === d.index);
          return h('option', {
            value: String(d.index),
            textContent: `${d.label} (${d.floorId === 'floor-2' ? 'Lt. 2' : 'Lt. 1'})${owner ? ` · dipakai ${owner.alias}` : ''}`,
          });
        }));
        deskSel.value = draft.workspace.deskIndex === null ? '' : String(draft.workspace.deskIndex);

        const restSel = h('select', {
          onchange: (e) => { draft.workspace.restArea = e.target.value; },
        }, ...REST_AREAS.map((r) => h('option', { value: r.id, textContent: r.label })));
        restSel.value = draft.workspace.restArea;

        const previewCanvas = h('canvas', { width: 112, height: 116, className: 'personalize-sprite-canvas' });
        const animPicker = h('div', { className: 'personalize-anim-btns' }, ...[
          ['walk_down', 'Jalan'],
          ['working', 'Bekerja'],
          ['seated_idle', 'Duduk'],
          ['idle_down', 'Diam'],
        ].map(([clip, label]) => h('button', {
          type: 'button',
          className: 'chip-mini' + (previewAnim === clip ? ' active' : ''),
          textContent: label,
          onclick: () => { previewAnim = clip; renderTab(); },
        })));

        const chars = typeof OfficeSprites !== 'undefined' ? OfficeSprites.listCharacters() : [];
        const charGrid = h('div', { className: 'char-v3-grid' }, ...chars.map((item) => {
          const name = item.name.charAt(0).toUpperCase() + item.name.slice(1);
          return h('button', {
            type: 'button',
            className: 'char-v3-option',
            role: 'radio',
            ariaChecked: String(item.id === spriteVal),
            onclick: () => { spriteVal = item.id; renderTab(); },
          },
          h('span', { className: 'char-v3-thumb' }, h('img', { src: OfficeSprites.getPortraitUrl(item.id), alt: name })),
          h('span', { className: 'char-v3-name', textContent: name }));
        }));

        const favChips = h('div', { className: 'personalize-chips' }, ...ACTIVITY_CHOICES.map((act) => {
          const on = draft.workspace.favoriteActivities.includes(act.id);
          return h('button', {
            type: 'button',
            className: 'chip-mini' + (on ? ' active' : ''),
            ariaPressed: String(on),
            textContent: act.label,
            onclick: () => {
              draft.workspace.favoriteActivities = on
                ? draft.workspace.favoriteActivities.filter((x) => x !== act.id)
                : [...draft.workspace.favoriteActivities, act.id].slice(0, 8);
              renderTab();
            },
          });
        }));

        const walkVal = h('span', { className: 'range-value', textContent: `${draft.workspace.walkFrequency.toFixed(1)}×` });
        const durVal = h('span', { className: 'range-value', textContent: `${draft.workspace.idleDuration.toFixed(1)}×` });

        bodyWrap.replaceChildren(
          h('div', { className: 'personalize-workspace-top' },
            h('div', { className: 'personalize-preview-box' }, previewCanvas, animPicker),
            h('div', { className: 'personalize-grid' },
              h('label', {}, 'Lantai utama', floorSel),
              h('label', {}, 'Meja kerja utama', deskSel),
              h('label', {}, 'Tempat istirahat favorit', restSel),
            ),
          ),
          h('span', { className: 'personalize-label', textContent: 'Karakter Pixel Art V4' }),
          charGrid,
          h('span', { className: 'personalize-label', textContent: 'Aktivitas favorit saat idle' }),
          favChips,
          h('div', { className: 'personalize-grid' },
            h('label', {}, 'Frekuensi berjalan', h('div', { className: 'range-row' },
              h('input', {
                type: 'range', min: '0.4', max: '2', step: '0.1', value: String(draft.workspace.walkFrequency),
                oninput: (e) => { draft.workspace.walkFrequency = e.target.valueAsNumber; walkVal.textContent = `${draft.workspace.walkFrequency.toFixed(1)}×`; },
              }), walkVal)),
            h('label', {}, 'Durasi aktivitas idle', h('div', { className: 'range-row' },
              h('input', {
                type: 'range', min: '0.5', max: '2', step: '0.1', value: String(draft.workspace.idleDuration),
                oninput: (e) => { draft.workspace.idleDuration = e.target.valueAsNumber; durVal.textContent = `${draft.workspace.idleDuration.toFixed(1)}×`; },
              }), durVal)),
          ),
        );
        startSpritePreview(previewCanvas);
      } else if (activeTab === 'personality') {
        const cards = h('div', { className: 'personality-grid' }, ...PERSONALITIES.map((item) => h('button', {
          type: 'button',
          className: 'personality-card' + (draft.personality === item.id ? ' active' : ''),
          ariaPressed: String(draft.personality === item.id),
          onclick: () => { draft.personality = item.id; renderTab(); },
        }, h('strong', { textContent: item.label }), h('span', { textContent: item.desc }))));

        const customSliders = draft.personality === 'custom'
          ? h('div', { className: 'personalize-grid' }, ...[
            ['coffee', 'Coffee bar'],
            ['lounge', 'Sofa & santai'],
            ['reading', 'Membaca'],
            ['games', 'Arcade & game'],
            ['social', 'Mengobrol & meeting'],
            ['stroll', 'Berjalan santai'],
          ].map(([key, label]) => {
            const out = h('span', { className: 'range-value', textContent: `${Number(draft.customWeights[key]).toFixed(1)}×` });
            return h('label', {}, label, h('div', { className: 'range-row' },
              h('input', {
                type: 'range', min: '0.2', max: '3', step: '0.2', value: String(draft.customWeights[key]),
                oninput: (e) => { draft.customWeights[key] = e.target.valueAsNumber; out.textContent = `${e.target.valueAsNumber.toFixed(1)}×`; },
              }), out));
          }))
          : null;

        bodyWrap.replaceChildren(
          h('p', { className: 'meta', textContent: 'Kepribadian visual menentukan kecenderungan aktivitas saat agen sedang siap (idle). Pekerjaan asli Muse selalu mendapat prioritas utama.' }),
          cards,
          customSliders,
        );
      } else {
        bodyWrap.replaceChildren(
          h('div', { className: 'personalize-grid' },
            h('label', {}, 'Platform yang dikelola (pisahkan koma)', h('input', {
              value: draft.preferences.platforms.join(', '), placeholder: 'Instagram, TikTok, YouTube, GitHub',
              oninput: (e) => { draft.preferences.platforms = cleanList(e.target.value, 10); },
            })),
            h('label', {}, 'Kategori pekerjaan (pisahkan koma)', h('input', {
              value: draft.preferences.categories.join(', '), placeholder: 'Riset, Konten, Affiliate, Teknis',
              oninput: (e) => { draft.preferences.categories = cleanList(e.target.value, 10); },
            })),
            h('label', {}, 'Jam kerja visual mulai', h('input', {
              type: 'time', value: draft.preferences.workStart,
              onchange: (e) => { if (e.target.value) draft.preferences.workStart = e.target.value; },
            })),
            h('label', {}, 'Jam kerja visual selesai', h('input', {
              type: 'time', value: draft.preferences.workEnd,
              onchange: (e) => { if (e.target.value) draft.preferences.workEnd = e.target.value; },
            })),
          ),
          h('label', { className: 'check' }, h('input', {
            type: 'checkbox', checked: draft.preferences.notify,
            onchange: (e) => { draft.preferences.notify = e.target.checked; },
          }), ' Aktifkan notifikasi untuk agen ini'),
          h('label', { className: 'check' }, h('input', {
            type: 'checkbox', checked: draft.preferences.sound,
            onchange: (e) => { draft.preferences.sound = e.target.checked; },
          }), ' Aktifkan efek suara kantor untuk agen ini'),
          h('label', { className: 'check' }, h('input', {
            type: 'checkbox', checked: draft.preferences.autonomous,
            onchange: (e) => { draft.preferences.autonomous = e.target.checked; },
          }), ' Izinkan aktivitas mandiri saat agen sedang siap'),
        );
      }
    }

    const saveBtn = h('button', { type: 'submit', className: 'primary', textContent: 'Simpan personalisasi' });
    const form = h('form', {
      onsubmit: async (e) => {
        e.preventDefault();
        if (!aliasVal.trim()) {
          errorEl.textContent = 'Nama tampilan tidak boleh kosong.';
          return;
        }
        saveBtn.disabled = true;
        errorEl.textContent = '';
        try {
          await save(acc.id, draft, {
            alias: aliasVal.trim(),
            tags: cleanList(tagsVal, 16),
            spriteId: spriteVal,
          });
          dlg.close();
          if (typeof toast === 'function') toast(`Personalisasi ${aliasVal.trim()} tersimpan.`);
        } catch (err) {
          errorEl.textContent = typeof message === 'function' ? message(err) : String(err?.message || err);
        } finally {
          saveBtn.disabled = false;
        }
      },
    },
    h('header', { className: 'personalize-head' },
      h('div', {},
        h('h2', { textContent: `Personalisasi Agen · ${acc.alias}` }),
        h('p', { className: 'meta', textContent: 'Disimpan berdasarkan ID akun stabil dan tetap terjaga saat aplikasi dimulai ulang.' }),
      ),
      h('button', {
        type: 'button', className: 'bare', ariaLabel: 'Tutup',
        onclick: () => dlg.close(),
      }, typeof icon === 'function' ? icon('close') : '×'),
    ),
    tabBar,
    bodyWrap,
    errorEl,
    h('footer', { className: 'personalize-foot' },
      h('button', { type: 'button', textContent: 'Batal', onclick: () => dlg.close() }),
      saveBtn,
    ));

    dlg.replaceChildren(form);
    renderTab();
    dlg.showModal();
  }

  return {
    ROLES,
    PERSONALITIES,
    ACTIVITY_CHOICES,
    REST_AREAS,
    INDICATOR_COLORS,
    get,
    roleLabel,
    hasActiveInstructions,
    composeTaskPrompt,
    behaviorProfile,
    recommendAgent,
    save,
    subscribe,
    openModal,
  };
})();
