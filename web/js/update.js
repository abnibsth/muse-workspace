// --- Pemeriksaan & Pemasangan Update Otomatis (abnibsth/muse-workspace) ---

const UPDATE_REPO_URL = 'https://github.com/abnibsth/muse-workspace/releases';
const UPDATE_CHECK_MS = 30 * 60 * 1000;

let updateCheckedAt = 0;
let updateInfo = null;
let updateApplying = false;
let updateChecking = false;

/** Benar bila `a` lebih baru dari `b`, misalnya 0.10.0 dari 0.9.0. */
function newer(a, b) {
  if (!a || !b) return false;
  const [x, y] = [a, b].map((v) => String(v).replace(/^v/, '').split('.').map(Number));
  if (x.length !== 3 || y.length !== 3 || x.some(Number.isNaN) || y.some(Number.isNaN)) return false;
  const at = [0, 1, 2].find((i) => x[i] !== y[i]);
  return at !== undefined && x[at] > y[at];
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function renderUpdate() {
  const cur = state.version || updateInfo?.current || '';
  const latest = updateInfo?.latest ?? null;
  const available = Boolean(updateInfo?.available && latest && newer(latest, cur));
  const canAuto = Boolean(available && state.local && updateInfo?.can_apply);
  const releaseUrl = updateInfo?.release_url || `${UPDATE_REPO_URL}/latest`;

  const versionEl = $('version');
  if (versionEl) {
    if (updateApplying) {
      versionEl.textContent = `Memasang pembaruan ke versi ${latest}… Aplikasi akan mulai ulang otomatis.`;
    } else if (updateChecking) {
      versionEl.textContent = `Versi ${cur} · Memeriksa pembaruan…`;
    } else if (available) {
      const sizeText = formatBytes(updateInfo?.asset_size);
      versionEl.textContent = `Versi ${cur}. Pembaruan v${latest}${sizeText ? ` (${sizeText})` : ''} sudah tersedia.`;
    } else if (updateInfo) {
      versionEl.textContent = latest ? `Versi ${cur}, sudah yang terbaru.` : `Versi ${cur}. Belum ada rilis terbaru di GitHub.`;
    } else {
      versionEl.textContent = `Versi ${cur}`;
    }
  }

  const notesEl = $('version-notes');
  if (notesEl) {
    const notes = available ? (updateInfo?.release_notes || '').trim() : '';
    notesEl.hidden = !notes;
    notesEl.textContent = notes;
  }

  const vApply = $('version-apply');
  if (vApply) {
    vApply.hidden = !canAuto;
    vApply.disabled = updateApplying;
    vApply.textContent = updateApplying ? 'Memasang update…' : `Update ke v${latest}`;
  }

  const vCheck = $('version-check');
  if (vCheck) {
    vCheck.disabled = updateChecking || updateApplying;
    vCheck.textContent = updateChecking ? 'Memeriksa…' : 'Periksa pembaruan';
  }

  const vLink = $('version-link');
  if (vLink) {
    vLink.hidden = !available;
    vLink.href = releaseUrl;
  }

  // Banner di halaman Akun
  const banner = $('update');
  if (banner) {
    const dismissed = latest && localStorage.getItem('update-ditutup') === latest && !updateApplying;
    banner.hidden = !available || !state.local || dismissed;
    $('update-text').textContent = updateApplying
      ? `Mengunduh & memasang v${latest}…`
      : available ? `Versi ${latest} tersedia` : '';
    $('update-now').textContent = updateApplying
      ? 'Aplikasi akan mulai ulang otomatis begitu selesai.'
      : `Sekarang memakai v${cur}.`;
    const bApply = $('update-apply');
    if (bApply) {
      bApply.hidden = !canAuto;
      bApply.disabled = updateApplying;
      bApply.textContent = updateApplying ? 'Memasang…' : 'Update sekarang';
    }
    const bLink = $('update-release-link');
    if (bLink) {
      bLink.href = releaseUrl;
      bLink.hidden = canAuto && updateApplying;
    }
  }

  // Pil notifikasi global di topbar (terlihat di Beranda Virtual Office maupun halaman lain)
  const pill = $('update-pill');
  if (pill) {
    pill.hidden = !available;
    pill.disabled = updateApplying;
    $('update-pill-label').textContent = updateApplying ? `Memasang v${latest}…` : `Update v${latest}`;
    pill.title = available ? `Pembaruan v${latest} tersedia — klik untuk memperbarui` : 'Pembaruan tersedia';
  }
}

async function waitForUpdatedServer(targetVersion) {
  const deadline = Date.now() + 90_000;
  // Tunggu sebentar agar proses lama benar-benar keluar sebelum mulai polling.
  await new Promise((r) => setTimeout(r, 2600));
  while (Date.now() < deadline) {
    try {
      const res = await fetch('/api/state', { cache: 'no-store' });
      if (res.ok) {
        const fresh = await res.json();
        if (!targetVersion || fresh.version === targetVersion || newer(fresh.version, state.version)) {
          localStorage.setItem('update-sukses', fresh.version || targetVersion || '');
          location.reload();
          return;
        }
      }
    } catch (_) {
      // Server sedang restart selama pemasangan installer.
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  updateApplying = false;
  renderUpdate();
  toast('Pemasangan berjalan di latar belakang. Muat ulang halaman setelah aplikasi menyala kembali.');
}

async function executeAutoUpdate() {
  if (updateApplying || !updateInfo?.available || !updateInfo?.can_apply) return;
  const target = updateInfo.latest;
  updateApplying = true;
  renderUpdate();
  toast(`Mengunduh pembaruan v${target}…`);
  try {
    const res = await api('POST', '/update/apply');
    if (res?.restarting) {
      toast(`Memasang v${res.version || target} & memulai ulang aplikasi…`);
      renderUpdate();
      waitForUpdatedServer(res.version || target);
      return;
    }
    updateApplying = false;
    renderUpdate();
  } catch (e) {
    updateApplying = false;
    renderUpdate();
    toast(message(e));
  }
}

function openUpdatePrompt() {
  if (!updateInfo?.available) return;
  const latest = updateInfo.latest;
  const cur = state.version || updateInfo.current;
  const sizeText = formatBytes(updateInfo.asset_size);
  const canAuto = Boolean(state.local && updateInfo.can_apply);

  const body = [
    h('p', {
      textContent: `Versi v${latest}${sizeText ? ` (${sizeText})` : ''} sudah tersedia. Saat ini Anda memakai v${cur}.`,
    }),
  ];

  if (updateInfo.release_notes) {
    body.push(h('p', { className: 'update-notes', textContent: updateInfo.release_notes }));
  }

  if (canAuto) {
    body.push(h('p', {
      className: 'meta',
      textContent: 'Akun Muse, sesi login, karakter V4, dan pengaturan Anda tetap aman. Aplikasi akan mengunduh installer resmi, memasang otomatis, lalu mulai ulang sendiri.',
    }));
    ask({
      title: `Perbarui ke Muse Workspace v${latest}?`,
      ok: 'Update & mulai ulang',
      body,
      submit: () => executeAutoUpdate(),
    });
  } else {
    body.push(h('p', {
      className: 'meta',
      textContent: state.local
        ? 'Rilis terbaru belum menyertakan installer Windows (.exe). Anda dapat melihat catatan rilis di GitHub.'
        : 'Pemasangan otomatis hanya dapat dijalankan dari browser di laptop. Anda dapat membuka halaman rilis di GitHub.',
    }));
    ask({
      title: `Versi v${latest} tersedia`,
      ok: 'Buka halaman rilis',
      body,
      submit: () => {
        window.open(updateInfo.release_url || `${UPDATE_REPO_URL}/latest`, '_blank', 'noopener,noreferrer');
      },
    });
  }
}

async function checkUpdate(force = false) {
  if (updateChecking || updateApplying) return;
  if (!force && Date.now() - updateCheckedAt < UPDATE_CHECK_MS) return;
  updateChecking = true;
  if (force) renderUpdate();
  try {
    const fresh = await api('GET', force ? '/update/check?force=1' : '/update/check');
    updateInfo = fresh;
    updateCheckedAt = Date.now();
    if (force) {
      if (fresh.available && fresh.latest) {
        toast(`Pembaruan v${fresh.latest} tersedia.`);
      } else {
        toast(`Anda sudah memakai versi terbaru (v${state.version}).`);
      }
    }
  } catch (e) {
    updateCheckedAt = 0;
    if (force) toast(message(e));
  } finally {
    updateChecking = false;
    renderUpdate();
  }
}

// Tampilkan konfirmasi sekali jika baru saja berhasil auto-update.
(() => {
  const upgraded = localStorage.getItem('update-sukses');
  if (upgraded) {
    localStorage.removeItem('update-sukses');
    setTimeout(() => toast(`Berhasil diperbarui ke Muse Workspace v${upgraded}.`), 800);
  }
})();

$('update-close')?.addEventListener('click', () => {
  if (updateInfo?.latest) localStorage.setItem('update-ditutup', updateInfo.latest);
  renderUpdate();
});
$('update-apply')?.addEventListener('click', () => openUpdatePrompt());
$('version-apply')?.addEventListener('click', () => openUpdatePrompt());
$('update-pill')?.addEventListener('click', () => openUpdatePrompt());
$('version-check')?.addEventListener('click', () => checkUpdate(true));
