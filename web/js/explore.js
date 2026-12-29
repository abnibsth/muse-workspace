// --- Jelajahi ---

const PRODUCTS = 'https://raw.githubusercontent.com/ncholis/muse-workspace/main/produk.json';
/** Produk dan versi baru diperiksa lagi setelah selang ini. */
const RECHECK_MS = 6 * 60 * 60 * 1000;
let productsAt = 0;
let products = [];
const refreshProducts = $('refresh-products');

const NEW_MS = 14 * 24 * 60 * 60 * 1000;

const isNew = (p) => Date.now() - Date.parse(p.added) < NEW_MS;

function productCard(p) {
  const fresh = isNew(p);
  const type = p.type || 'Produk';
  const since = fresh && new Date(p.added).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  return h('li', { className: fresh ? 'hot' : '' },
    h('div', {}, icon('skills'),
      h('h3', { textContent: p.name }),
      p.description ? h('p', { textContent: p.description }) : null,
      h('span', { className: 'kind', textContent: fresh ? `${type} baru, masuk ${since}` : type }),
      h('a', { className: 'button', href: p.url, target: '_blank', rel: 'noopener noreferrer', textContent: 'Lihat & beli', ariaLabel: `Lihat & beli ${p.name}` })));
}

/** Daftarnya dari internet, jadi hanya tautan Lynk yang boleh menjadi tombol. */
function renderProducts(list) {
  const valid = list.filter((p) => p?.name && /^https:\/\/lynk\.id\//.test(p.url));
  if (list.length && !valid.length) throw new Error('Katalog tidak sah');
  products = valid.sort((a, b) => isNew(b) - isNew(a));
  renderProductCards();
}
function renderProductCards() {
  const visible = products.filter((p) => libraryMatches(p.name, p.description, p.type));
  $('products').replaceChildren(...(visible.length ? visible.map(productCard) : [h('li', {
    className: 'blank', textContent: products.length ? 'Tidak ada produk yang cocok.' : 'Belum ada produk.',
  })]));
}
/** Api di menu Skills menyala sampai produk barunya dilihat di perangkat ini. */
function markProducts() {
  const fresh = products.filter(isNew).map((p) => p.url);
  if (document.body.dataset.tab === 'skills' && fresh.length) localStorage.setItem('produk-dilihat', JSON.stringify(fresh));
  const seen = JSON.parse(localStorage.getItem('produk-dilihat') ?? '[]');
  $('skills-new').hidden = fresh.every((url) => seen.includes(url));
}

async function loadProducts(manual = false) {
  if (refreshProducts.disabled || (!manual && Date.now() - productsAt < RECHECK_MS)) return;
  const label = refreshProducts.querySelector('span');
  refreshProducts.disabled = true;
  label.textContent = 'Memperbarui…';
  $('products').ariaBusy = 'true';
  if (!productsAt) $('products').replaceChildren(h('li', { className: 'blank loading-card' },
    h('span', { textContent: 'Memuat katalog…' }), h('span', { className: 'loading-line', ariaHidden: 'true' })));
  try {
    const res = await fetch(manual ? `${PRODUCTS}?refresh=${Date.now()}` : PRODUCTS,
      { cache: manual ? 'no-store' : 'default', signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error(res.status);
    renderProducts(await res.json());
    productsAt = Date.now();
    markProducts();
    if (manual) toast('Katalog sudah diperbarui.');
  } catch (_) {
    if (!productsAt) $('products').replaceChildren(h('li', { className: 'blank', textContent: 'Daftar produk belum bisa dimuat. Pilih Perbarui katalog untuk mencoba lagi.' }));
    if (manual) toast('Katalog gagal diperbarui. Coba lagi.');
  } finally {
    refreshProducts.disabled = false;
    $('products').ariaBusy = 'false';
    label.textContent = 'Perbarui katalog';
  }
}
refreshProducts.onclick = () => loadProducts(true);
