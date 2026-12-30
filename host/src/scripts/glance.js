// Membaca status aktual Muse pada halaman yang terbuka (chat aktif, panel status Today/latar belakang, dan side chat).
// Read-only: tidak pernah menekan tombol, mengirim pesan, atau mengubah status Muse.
(() => {
  if (location.origin !== 'https://muse.ai') return JSON.stringify({ ok: false });
  const clean = (s) => (s || '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  const visible = (el) => Boolean(el && el.getClientRects && el.getClientRects().length > 0 && (!el.checkVisibility || el.checkVisibility()));
  const textLines = (el) => (el?.innerText || el?.textContent || '').split('\n').map(clean).filter(Boolean);
  const hashId = (str) => {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  };
  const cardId = (card, prefix, title, detail, buttons) => {
    const domId = clean(card?.getAttribute?.('data-approval-id') || card?.getAttribute?.('data-request-id') || card?.id || '');
    if (domId) return `${prefix}:${domId}`;
    const msgId = clean(card?.closest?.('[data-message-item]')?.getAttribute?.('data-message-id') || '');
    return `${prefix}:${hashId(`${msgId}|${title}|${detail}|${buttons.join('|')}`)}`;
  };

  // 1. Seluruh kartu persetujuan inline di obrolan aktif (mendukung banyak permintaan sekaligus)
  const seenIds = new Set();
  const approvals = [];
  for (const card of [...document.querySelectorAll('[data-testid="hatch-inline-approval-card"]')].filter(visible)) {
    const buttons = [...card.querySelectorAll('button')]
      .filter((b) => visible(b) && !b.disabled)
      .map((b) => clean(b.innerText || b.textContent))
      .filter((t) => t && !/^(show|hide)?\s*(details|rincian|detail)$/i.test(t));
    const lines = textLines(card).filter((line) => line && !buttons.includes(line) && !/^(show|hide)\s+details$/i.test(line));
    const title = (lines[0] || 'Permintaan persetujuan Muse').slice(0, 140);
    const detail = lines.slice(1).join(' · ').slice(0, 300);
    const id = cardId(card, 'inline', title, detail, buttons);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    approvals.push({
      id,
      title,
      detail,
      buttons: buttons.slice(0, 4),
      source: 'inline',
      actionable: buttons.length > 0,
    });
  }

  // 2. Persetujuan tugas latar belakang ("Needs review" / "Perlu ditinjau") di panel status atau halaman
  // Tidak menampilkan tombol Izinkan/Tolak palsu karena tombol native "Review" hanya membuka konteks di Muse.
  const reviewBtns = [...document.querySelectorAll('button')].filter((b) => {
    if (!visible(b) || b.closest('[data-message-item]')) return false;
    if (!/^(review|tinjau)$/i.test(clean(b.innerText || b.textContent))) return false;
    const box = b.closest('li, section, article, [role="listitem"]') || b.parentElement?.parentElement;
    return /needs review|perlu ditinjau|waiting for approval|menunggu persetujuan/i.test(clean(box?.innerText || box?.textContent));
  });
  for (const reviewBtn of reviewBtns) {
    const box = reviewBtn.closest('li, section, article, [role="listitem"]') || reviewBtn.parentElement?.parentElement;
    const lines = textLines(box).filter((l) => !/^(review|tinjau|needs review|perlu ditinjau|waiting for approval|menunggu persetujuan)$/i.test(l));
    const title = (lines[0] || 'Tugas Muse perlu ditinjau').slice(0, 140);
    const detail = lines.slice(1).join(' · ').slice(0, 240);
    const id = cardId(box, 'bg', title, detail, []);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    approvals.push({
      id,
      title,
      detail,
      buttons: [],
      source: 'background_review',
      actionable: false,
    });
  }

  // 3. Status menulis pada obrolan yang sedang tampil
  const items = [...document.querySelectorAll('[role="log"] [data-message-item]')];
  const reply = items.filter((m) => m.dataset.messageRole !== 'user').at(-1);
  const body = reply?.querySelector('[data-hatch-assistant-message-body]') ?? reply;
  const lastMsg = items.at(-1);
  const composerWorking =
    [...document.querySelectorAll('[data-testid="hatch-composer-stop-button"]')].some(visible) ||
    Boolean(lastMsg?.querySelector('[aria-busy="true"], [data-streaming="true"], [role="progressbar"]'));

  // 4. Deteksi tugas aktif di panel status (Today / Hari ini / Active) & tugas latar belakang
  const hasCssAnim = (el) => {
    if (!el) return false;
    const cls = typeof el.className === 'string' ? el.className : (el.className?.baseVal || '');
    if (/\b(animate-spin|animate-pulse|animate-bounce|spinner|loading)\b/i.test(cls)) return true;
    try {
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
      if (cs && cs.animationName && cs.animationName !== 'none' && cs.animationPlayState !== 'paused') return true;
    } catch {}
    return false;
  };

  const isCompletedIcon = (svg) => {
    if (!svg) return false;
    const cls = typeof svg.className === 'string' ? svg.className : (svg.className?.baseVal || '');
    const hint = `${cls} ${svg.getAttribute('data-testid') || ''} ${svg.getAttribute('aria-label') || ''}`.toLowerCase();
    if (/check|done|complete|error|fail|x-circle|alert|pause|cancel|calendar|clock|chevron|arrow/.test(hint)) return true;
    const paths = [...svg.querySelectorAll('path, polyline')].map((p) => p.getAttribute('d') || p.getAttribute('points') || '').join(' ');
    // Pola checkmark standar (Lucide CircleCheck / Check)
    if (/m9\s+12\s+2\s+2\s+4-4|M20\s+6|m5\s+12\s+5\s+5|16\s+6|9\s+16\.17/i.test(paths)) return true;
    return false;
  };

  const isActiveTaskIcon = (svg) => {
    if (!svg || isCompletedIcon(svg)) return false;
    if (hasCssAnim(svg) || hasCssAnim(svg.parentElement)) return true;
    const cls = typeof svg.className === 'string' ? svg.className : (svg.className?.baseVal || '');
    const hint = `${cls} ${svg.getAttribute('data-testid') || ''} ${svg.getAttribute('aria-label') || ''}`.toLowerCase();
    if (/loader|spinner|running|working|active|progress|orbit|dots|grid/.test(hint)) return true;
    // Ikon aktivitas 4-titik / multi-lingkaran pada daftar tugas Today yang sedang berjalan
    const dots = svg.querySelectorAll('circle, rect').length;
    if (dots >= 3 && svg.querySelectorAll('path').length <= 1) return true;
    return false;
  };

  const inspectTaskRow = (row) => {
    if (!visible(row)) return null;
    const rawText = clean(row.innerText || row.textContent);
    if (!rawText || /^(connected|online|offline|terhubung|see all scheduled tasks|lihat semua tugas terjadwal)$/i.test(rawText)) return null;
    if (/\b(paused|dijeda|cancelled|canceled|dibatalkan|failed|gagal)\b/i.test(rawText)) return null;

    const explicitBusy = Boolean(row.querySelector(
      '[aria-busy="true"], [role="progressbar"], [data-status="running"], [data-status="in_progress"], [data-status="working"], [data-state="running"], [data-state="working"]'
    ));
    const hasStop = [...row.querySelectorAll('button')].some((b) => visible(b) && /^(stop|hentikan|cancel|batalkan)\b/i.test(clean(b.getAttribute('aria-label') || b.innerText || b.textContent)));
    const svgs = [...row.querySelectorAll('svg')].filter(visible);
    const hasDone = svgs.some(isCompletedIcon);
    const hasRunningIcon = !hasDone && svgs.some(isActiveTaskIcon);
    const hasAnimEl = !hasDone && [...row.querySelectorAll('*')].some((el) => visible(el) && hasCssAnim(el));

    if (!explicitBusy && !hasStop && !hasRunningIcon && !hasAnimEl) return null;
    const lines = textLines(row).filter((l) => !/^\d{1,2}[.:]\d{2}$/.test(l));
    return lines.slice(0, 2).join(' · ').slice(0, 140) || 'Tugas sedang berjalan';
  };

  let activeTask = '';
  const panelRoots = [
    document.querySelector('[data-testid="hatch-status-panel-sliding-surface"]'),
    ...[...document.querySelectorAll('[role="dialog"][data-state="open"]')].filter((d) =>
      /today|hari ini|scheduled|terjadwal|connected/i.test(clean(d.innerText || d.textContent))
    ),
  ].filter(visible);

  for (const panel of panelRoots) {
    if (activeTask) break;
    const sections = [...panel.querySelectorAll('section')];
    const targetScopes = sections.length
      ? sections.filter((s) => !/scheduled|terjadwal/i.test(clean(s.querySelector('h2, h3, h4')?.textContent)))
      : [panel];

    for (const scope of targetScopes) {
      if (activeTask) break;
      const rows = [...scope.querySelectorAll('li, button, [role="button"], a, [data-testid*="task"], [data-testid*="activity"]')]
        .filter((el) => visible(el) && !el.closest('h2, h3, h4'));
      for (const row of rows) {
        // Hindari wrapper besar yang membungkus banyak baris sekaligus
        if (row.querySelectorAll('button, li').length > 2) continue;
        const found = inspectTaskRow(row);
        if (found) {
          activeTask = found;
          break;
        }
      }
    }
  }

  // 5. Deteksi tugas berjalan pada side-chat panel atau tombol stop tugas latar belakang
  let sideChatWorking = false;
  const sidePanel = document.querySelector('[data-testid="hatch-side-chats-panel-content"]');
  if (visible(sidePanel)) {
    sideChatWorking = Boolean(sidePanel.querySelector(
      '[aria-busy="true"], [role="progressbar"], [data-status="running"], [data-status="in_progress"], [data-status="working"], .animate-spin, .animate-pulse'
    ));
  }
  const bgStopWorking = [...document.querySelectorAll('button')].some((b) => {
    if (!visible(b) || b.closest('[data-message-item]')) return false;
    const tid = b.getAttribute('data-testid') || '';
    const lbl = clean(b.getAttribute('aria-label') || b.innerText || b.textContent);
    return /stop/i.test(tid) || /^(stop|hentikan)(\s+(task|generating|response|reply|tugas))?$/i.test(lbl);
  });

  const panelWorking = Boolean(activeTask);
  const working = composerWorking || panelWorking || sideChatWorking || bgStopWorking;
  const lastText = clean(body?.innerText).slice(0, 160) || activeTask;

  return JSON.stringify({
    ok: true,
    approvals: approvals.slice(0, 8),
    last: lastText,
    working,
    activeTask: activeTask || null,
    source: composerWorking ? 'composer' : panelWorking ? 'status_panel' : sideChatWorking ? 'side_chat' : bgStopWorking ? 'background_stop' : null,
  });
})()
