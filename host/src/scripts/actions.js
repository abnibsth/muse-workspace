// Tombol yang sedang ditawarkan Muse di obrolan utama: kartu persetujuan dan saran balasan.
// __CLICK__ berisi tombol yang dipilih pemilik; tanpa itu skrip hanya membaca.
(() => {
  if (location.origin !== 'https://muse.ai') return JSON.stringify({ ok: false, error: 'bukan halaman Muse' });
  const click = __CLICK__;
  const clean = (s) => (s || '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
  const visible = (el) => Boolean(el && el.getClientRects && el.getClientRects().length > 0 && (!el.checkVisibility || el.checkVisibility()));
  const lines = (s) => (s || '').split('\n').map(clean).filter(Boolean);
  const hashId = (str) => {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  };
  const cardId = (card, title, detail, labels) => {
    const domId = clean(card?.getAttribute?.('data-approval-id') || card?.getAttribute?.('data-request-id') || card?.id || '');
    if (domId) return `inline:${domId}`;
    const msgId = clean(card?.closest?.('[data-message-item]')?.getAttribute?.('data-message-id') || '');
    return `inline:${hashId(`${msgId}|${title}|${detail}|${labels.join('|')}`)}`;
  };

  const approvals = [...document.querySelectorAll('[data-testid="hatch-inline-approval-card"]')]
    .filter(visible)
    .map((card) => {
      const buttons = [...card.querySelectorAll('button')]
        .filter((b) => visible(b) && !b.disabled && clean(b.innerText || b.textContent) && !/^(show|hide)?\s*(details|rincian|detail)$/i.test(clean(b.innerText || b.textContent)));
      const labels = buttons.map((b) => clean(b.innerText || b.textContent));
      const text = lines(card.innerText || card.textContent).filter((line) => !labels.includes(line) && !/^(show|hide)\s+details$/i.test(line));
      const title = (text[0] || 'Permintaan persetujuan Muse').slice(0, 140);
      const detail = text.slice(1).join(' · ').slice(0, 300);
      return { id: cardId(card, title, detail, labels), title, detail, buttons, labels };
    });

  const last = [...document.querySelectorAll('[role="log"] [data-message-item]')].at(-1);
  const replies = last?.dataset.messageRole === 'user' ? [] :
    [...(last?.querySelectorAll('[data-hatch-assistant-message-body] button') ?? [])]
      .filter((b) => clean(b.innerText) && !b.getAttribute('aria-label') && !b.dataset.testid && !b.querySelector('img,svg'));

  if (click?.stop) {
    const stop = [...document.querySelectorAll('[data-testid="hatch-composer-stop-button"]')].find((b) => b.getClientRects().length);
    stop?.click();
    return JSON.stringify(stop ? { ok: true } : { ok: false, error: 'Muse sudah tidak menulis' });
  }
  if (click) {
    let pool = [];
    if (click.id) {
      // Cocokkan ketat berdasarkan ID permintaan untuk mencegah salah klik atau klik permintaan kedaluwarsa.
      const matched = approvals.find((a) => a.id === click.id);
      if (!matched) return JSON.stringify({ ok: false, error: 'persetujuan sudah kedaluwarsa' });
      pool = matched.buttons;
    } else if (click.title) {
      pool = approvals.find((a) => a.title === click.title)?.buttons ?? [];
    } else {
      pool = replies;
    }
    const button = pool.find((b) => clean(b.innerText || b.textContent) === click.label && !b.disabled);
    if (!button) return JSON.stringify({ ok: false, error: 'tombol sudah tidak ada' });
    button.click();
    return JSON.stringify({ ok: true });
  }
  return JSON.stringify({
    ok: true,
    approvals: approvals.map((a) => ({ id: a.id, title: a.title, detail: a.detail, buttons: a.labels, source: 'inline', actionable: a.labels.length > 0 })),
    replies: replies.map((b) => clean(b.innerText).slice(0, 200)).slice(0, 6),
  });
})()
