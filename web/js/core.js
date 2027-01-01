'use strict';

const $ = (id) => document.getElementById(id);
const STALE_MS = 15 * 60 * 1000;
const ERRORS = {
  perlu_login: 'Sesi Muse berakhir. Login lagi di laptop.',
  halaman_berubah: 'Halaman Muse tidak terbaca. Coba lagi, atau buka di laptop.',
  waktu_habis: 'Muse terlalu lama menjawab. Coba lagi.',
  tidak_ada_akun_lain: 'Belum ada akun lain yang sudah login dan masih punya kuota.',
  tidak_ditemukan: 'Data itu sudah tidak ada.',
  isian_tidak_sah: 'Isian kosong atau terlalu panjang.',
  skill_tidak_sah: 'Bukan berkas skill yang sah: perlu frontmatter dengan name.',
  kode_salah: 'Kode salah atau kedaluwarsa. Buat kode baru di laptop.',
  kata_sandi_pendek: 'Kata sandi minimal 12 karakter.',
  kata_sandi_salah: 'Kata sandi salah atau file rusak.',
  bukan_backup: 'Itu bukan file backup muse-workspace.',
  hanya_di_laptop: 'Ini hanya bisa dilakukan dari browser di laptop.',
  gagal_menyimpan: 'Laptop gagal menyimpan. Periksa sisa ruang disk.',
  putus: 'Laptop tidak terjangkau.',
  tidak_dijawab: 'Muse tidak menjawab. Pesannya mungkin tidak sampai; coba kirim lagi.',
  vpn_belum_diatur: 'Isi dulu file WireGuard atau alamat proxynya.',
  vpn_tidak_sah: 'File WireGuard tidak sah. Pilih file .conf asli dari penyedia VPN.',
  proxy_tidak_sah: 'Alamat proxy harus seperti socks5://127.0.0.1:1080, tanpa nama pengguna dan kata sandi.',
  vpn_mati: 'VPN tidak tersambung, jadi Muse tidak dibuka. Periksa VPN di Pengaturan.',
  negara_lain: 'VPN keluar dari negara yang salah, jadi Muse tidak dibuka. Periksa VPN di Pengaturan.',
  wireproxy_tidak_ada: 'Program wireproxy belum terpasang. Pasang lewat Atur VPN.',
  unduhan_gagal: 'Unduhan gagal. Periksa internet dan ruang disk, lalu coba lagi.',
  checksum_berbeda: 'File unduhan tidak cocok dengan yang seharusnya, jadi dibuang.',
  gunakan_network: 'Pilih kontak melalui Muse Network di laptop.',
  ketua_diperlukan: 'Pilih ketua dan minimal satu anggota lain, atau hapus pilihan untuk melibatkan semua anggota.',
  rencana_gagal: 'Ketua belum menghasilkan rencana. Tugas belum diteruskan.',
  masukan_network: 'Bagikan kutipan Muse Network ke seluruh grup, maksimal 12.000 karakter.',
  anggota_kurang: 'Grup butuh 2 sampai 50 anggota.',
  belum_ada_jawaban: 'Belum ada jawaban untuk didiskusikan. Kirim pesan dulu.',
  bukan_anggota: 'Anggota yang dipilih sudah tidak ada di grup. Pilih lagi.',
  agen_tidak_ada: 'Programnya tidak ditemukan di laptop. Pasang dulu, lalu nyalakan ulang muse-workspace.',
  alamat_api_tidak_sah: 'Isi alamat API dan modelnya. Alamat harus https, kecuali yang berjalan di laptop ini.',
  model_tidak_sah: 'Nama model tidak sah.',
  kunci_rusak: 'Kunci API tidak bisa dibaca. Isi ulang kuncinya.',
  folder_tidak_ada: 'Folder itu tidak ditemukan.',
  grup_masih_menjawab: 'Grup masih menjawab pesan sebelumnya.',
  dipakai_grup: 'Akun ini sedang menjawab untuk grup. Tunggu sampai selesai.',
  obrolan_grup_tertutup: 'Obrolan grup di akun ini sudah ditutup. Kirim pesan baru ke grup untuk memulainya lagi.',
  obrolan_berpindah: 'Halaman Muse berpindah ke obrolan lain sebelum jawabannya selesai. Kirim lagi.',
  kurang_jawaban: 'Tidak disimpulkan karena jawaban yang masuk kurang dari dua.',
  dihentikan: 'Dihentikan.',
  terputus: 'Terputus karena muse-workspace dimatikan.',
  siaran_penuh: 'Sudah ada dua tampilan Muse yang terbuka. Tutup salah satunya, atau pakai Mode teks.',
  dipindah: 'Tampilan ini sedang dibuka di tempat lain.',
  kontak_tidak_sah: 'Nama kontak tidak sah.',
  berkas_tidak_sah: 'Lampiran tidak sah. Maksimal 4 berkas, total 15 MB.',
  berkas_terlalu_besar: 'Berkas lebih dari 15 MB. Unduh langsung di halaman Muse.',
  berkas_tidak_tersedia: 'Berkas belum bisa diambil dari Muse. Coba lagi.',
  sedang_memperbarui: 'Pembaruan sedang diunduh atau dipasang. Tunggu sebentar.',
  sudah_terbaru: 'Aplikasi sudah memakai versi terbaru.',
  installer_tidak_tersedia: 'Installer Windows belum tersedia di rilis terbaru. Buka halaman rilis GitHub.',
  installer_tidak_valid: 'Berkas installer tidak sah, pemasangan dibatalkan.',
  gagal_cek_update: 'Gagal memeriksa pembaruan dari GitHub. Periksa koneksi internet.',
  gagal_memasang: 'Gagal menjalankan installer pembaruan. Coba unduh manual dari halaman rilis.',
  batas_kuota_diskusi: 'Giliran diskusi dilewati karena sisa kuota akun mencapai batas aman grup.',
};

let state = { accounts: [], skills: [], devices: [], groups: [], prompts: [], agents: [], network: { enabled: false, kind: 'wireguard', country: 'US' }, account_networks: {}, mute: false, local: false };
let current = localStorage.getItem('akun');
let tagFilter = null;
/** Draf per akun, agar pesan tidak terkirim ke akun yang salah setelah berpindah. */
const drafts = {};
const busy = new Set();
const waitingLogin = new Set();

const message = (e) => ERRORS[e.code] ?? detail(e.code) ?? `Terjadi kesalahan (${e.code ?? e.message}).`;

/** Penjelasan galat dari AI lain. */
const detail = (code) => (code?.startsWith('agen: ') ? `Gagal: ${code.slice(6)}` : undefined);

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (_) {
    throw Object.assign(new Error('putus'), { code: 'putus' });
  }
  if (res.ok) return res;
  const code = (await res.json().catch(() => ({}))).error ?? (res.status >= 500 ? 'putus' : String(res.status));
  if (code === 'belum_terhubung') screen('kode');
  throw Object.assign(new Error(code), { code });
}
const api = async (method, path, body) => (await request(method, path, body)).json();

/** Membuat elemen. Teks selalu masuk sebagai teks, tidak pernah sebagai HTML. */
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c !== null && c !== undefined));
  return el;
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 5000);
}
const guard = (action) => async (...args) => {
  try { await action(...args); } catch (e) { toast(message(e)); }
};

const tip = $('control-tip');
let tooltipTarget;
let tooltipText;
let tooltipTimer;

function hideControlTip() {
  clearTimeout(tooltipTimer);
  if (tooltipTarget && !tooltipTarget.hasAttribute('title')) tooltipTarget.title = tooltipText;
  tooltipTarget = null;
  if (tip.matches(':popover-open')) tip.hidePopover();
}
function showControlTip(event) {
  if (!tip.showPopover || (event.type === 'pointerover' && event.pointerType !== 'mouse')) return;
  if (event.type === 'focusin' && !event.target.matches(':focus-visible')) return;
  const control = event.target.closest('button[title], .button[title]');
  if (!control || control === tooltipTarget || !control.title) return;
  hideControlTip();
  tooltipTarget = control;
  tooltipText = control.title;
  control.removeAttribute('title');
  tooltipTimer = setTimeout(() => {
    if (!control.isConnected || !control.getClientRects().length) return hideControlTip();
    tip.textContent = tooltipText;
    tip.showPopover();
    const area = control.getBoundingClientRect();
    const x = Math.min(Math.max(8, area.left + (area.width - tip.offsetWidth) / 2), innerWidth - tip.offsetWidth - 8);
    const y = area.bottom + tip.offsetHeight + 8 > innerHeight ? area.top - tip.offsetHeight - 8 : area.bottom + 8;
    tip.style.left = `${x}px`;
    tip.style.top = `${Math.max(8, y)}px`;
  }, 420);
}
document.addEventListener('pointerover', showControlTip);
document.addEventListener('focusin', showControlTip);
document.addEventListener('pointerout', (e) => {
  if (tooltipTarget?.contains(e.target) && !tooltipTarget.contains(e.relatedTarget)) hideControlTip();
});
document.addEventListener('focusout', hideControlTip);
document.addEventListener('pointerdown', hideControlTip);
document.addEventListener('scroll', hideControlTip, { capture: true, passive: true });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideControlTip(); });

function screen(name) {
  document.body.dataset.screen = name;
  placeNav();
  if (name === 'siap' && document.body.dataset.tab === 'beranda') {
    window.onOfficeTabChange?.('beranda');
  }
}
/** Penanda menu meluncur ke tombol yang aktif. */
function placeNav() {
  const active = document.querySelector('nav [aria-current]');
  if (!active?.offsetHeight) return;
  const style = active.parentElement.style;
  style.setProperty('--at', active.offsetTop + 'px');
  style.setProperty('--at-h', active.offsetHeight + 'px');
  style.setProperty('--at-x', active.offsetLeft + 'px');
  style.setProperty('--at-w', active.offsetWidth + 'px');
}
addEventListener('resize', placeNav);

/** Wajah Muse yang sedang terlihat untuk akun aktif, di papan atau di kepala chat. */
function shownFace(tab) {
  if (tab === 'chat') return $('chat-avatar').querySelector('.avatar');
  return tab === 'akun' && wide.matches ? stations.get(current)?.el.querySelector('.avatar') : null;
}
/** Wajah yang sama berpindah dari kamarnya ke chat, dan sebaliknya. */
function carryFace(from, el) {
  const to = el?.getBoundingClientRect();
  if (!from?.width || !to?.width || document.documentElement.dataset.motion !== 'on') return;
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  el.animate([{ transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})`, zIndex: 5 }, { transform: 'none', zIndex: 5 }],
    { duration: 460, easing: 'cubic-bezier(.3, 1.1, .4, 1)' });
}
function go(tab) {
  const before = document.body.dataset.tab;
  const from = before !== tab ? shownFace(before)?.getBoundingClientRect() : null;
  if (tab !== 'grup') closeGroupViews();
  document.body.dataset.tab = tab;
  const activeNav = document.querySelector(`nav [data-tab="${tab}"]`);
  $('page-title').textContent = activeNav?.querySelector('.nav-label').textContent ?? '';
  showBoardTeam();
  loadGlance();
  if (tab === 'skills') { markProducts(); loadProducts(); }
  const activeTab = tab;
  // Isi masuk berurutan hanya saat layarnya dibuka, bukan tiap data diperbarui.
  if (before !== tab) enter(tab === 'akun' ? $('stations') : tab === 'grup' ? $('groups') : document.querySelector(`.page[data-view="${tab}"]`));
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.tab === activeTab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  placeNav();
  carryFace(from, shownFace(tab));
  resumeLive();
  pollGroup();
  window.onOfficeTabChange?.(tab);
}
function enter(el) {
  if (!el) return;
  el.classList.add('enter');
  clearTimeout(el.entering);
  el.entering = setTimeout(() => el.classList.remove('enter'), 1500);
}
const wide = matchMedia('(min-width: 860px)');
const roomy = matchMedia('(min-width: 1100px)');
/** Chat tim menempel di samping papan bila layarnya cukup lebar dan sudah ada grup. */
const boardTeam = () => document.body.dataset.tab === 'akun' && document.body.classList.contains('with-team');
const chatVisible = () => document.visibilityState === 'visible' && document.body.dataset.screen === 'siap' &&
  document.body.dataset.tab === 'chat';
const groupVisible = () => document.visibilityState === 'visible' && document.body.dataset.screen === 'siap' && (document.body.dataset.tab === 'grup' || boardTeam());

// --- Dialog ---

/** Membuka formulir. `submit` yang gagal menampilkan galat dan membiarkan isian tetap ada. */
function ask({ title, ok, danger, body, submit }) {
  $('dialog-title').textContent = title;
  $('dialog-ok').textContent = ok;
  $('dialog-ok').classList.toggle('danger', Boolean(danger));
  $('dialog-body').replaceChildren(...body);
  $('dialog-error').textContent = '';
  $('dialog').querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    $('dialog-ok').disabled = true;
    try {
      await submit();
      $('dialog').close();
    } catch (err) {
      $('dialog-error').textContent = err.text ?? message(err);
    } finally {
      $('dialog-ok').disabled = false;
    }
  };
  $('dialog').showModal();
}
$('dialog-cancel').onclick = () => $('dialog').close();

function field(label, props = {}, tag = 'input') {
  const input = h(tag, { id: `f-${label.replace(/\W/g, '')}`, ...props });
  return { input, nodes: [h('label', { htmlFor: input.id, textContent: label }), input] };
}
const fail = (text) => { throw Object.assign(new Error(text), { text }); };

function fold(hidden) {
  $('app').classList.toggle('folded', hidden);
  $('fold').ariaExpanded = String(!hidden);
  $('fold').title = $('fold').ariaLabel = hidden ? 'Tampilkan daftar akun' : 'Sembunyikan daftar akun';
}
$('fold').onclick = () => {
  fold(!$('app').classList.contains('folded'));
  localStorage.setItem('panel-tertutup', String($('app').classList.contains('folded')));
};
fold(localStorage.getItem('panel-tertutup') === 'true');

function setSidebar(collapsed) {
  $('app').classList.toggle('compact-sidebar', collapsed);
  const button = $('sidebar-toggle');
  const label = collapsed ? 'Lebarkan sidebar' : 'Ciutkan sidebar';
  button.ariaExpanded = String(!collapsed);
  button.title = button.ariaLabel = label;
  button.querySelector('.nav-label').textContent = label;
  placeNav();
}
$('sidebar-toggle').onclick = () => {
  const collapsed = !$('app').classList.contains('compact-sidebar');
  setSidebar(collapsed);
  localStorage.setItem('sidebar-ciut', String(collapsed));
};
setSidebar(localStorage.getItem('sidebar-ciut') === 'true');
