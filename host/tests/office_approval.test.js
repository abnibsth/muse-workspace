const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const glanceScript = readFileSync(join(__dirname, '../src/scripts/glance.js'), 'utf8');
const actionsScript = readFileSync(join(__dirname, '../src/scripts/actions.js'), 'utf8');
const accountsSrc = readFileSync(join(__dirname, '../../web/js/accounts.js'), 'utf8');
const officeSources = ['office-map', 'office-sprites', 'office-behavior', 'office-characters', 'office-renderer']
  .map((name) => readFileSync(join(__dirname, '../../web/js', `${name}.js`), 'utf8')).join('\n');
const v4Manifest = JSON.parse(
  readFileSync(join(__dirname, '../../web/Office-Casual-Animation-V4/manifest.json'), 'utf8')
);

function makeEl({ tag = 'div', text = '', attrs = {}, children = [], visible = true, disabled = false, onclick = null } = {}) {
  const el = {
    tagName: tag.toUpperCase(),
    innerText: text,
    textContent: text,
    disabled,
    dataset: {},
    parentElement: null,
    _attrs: { ...attrs },
    _children: [],
    getAttribute(k) { return this._attrs[k] ?? null; },
    getClientRects() { return visible ? [{ width: 100, height: 32 }] : []; },
    checkVisibility() { return visible; },
    click() { this.clicked = (this.clicked || 0) + 1; if (onclick) onclick(); },
    querySelectorAll(sel) {
      const parts = sel.split(',').map((s) => s.trim());
      const out = [];
      const matches = (node, s) => {
        if (s === 'button') return node.tagName === 'BUTTON';
        if (s === '[data-testid="hatch-inline-approval-card"]') return node._attrs['data-testid'] === 'hatch-inline-approval-card';
        if (s === '[role="log"] [data-message-item]') return Boolean(node._attrs['data-message-item'] !== undefined);
        if (s === '[data-hatch-assistant-message-body] button') return false;
        return false;
      };
      const walk = (node) => {
        for (const c of node._children) {
          if (parts.some((p) => matches(c, p))) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    closest(sel) {
      const wantMsg = sel.includes('[data-message-item]');
      const wantRow = sel.includes('li');
      let cur = this;
      while (cur) {
        if (wantMsg && cur._attrs['data-message-item'] !== undefined) return cur;
        if (wantRow && ['LI', 'SECTION', 'ARTICLE'].includes(cur.tagName)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
  };
  for (const c of children) {
    c.parentElement = el;
    el._children.push(c);
  }
  return el;
}

test('glance.js and actions.js share deterministic approval IDs, support multiple cards, reject expired IDs, and never fake buttons for background reviews', () => {
  const allow1 = makeEl({ tag: 'button', text: 'Allow' });
  const deny1 = makeEl({ tag: 'button', text: 'Deny' });
  const details1 = makeEl({ tag: 'button', text: 'Show details' });
  const card1 = makeEl({
    attrs: { 'data-testid': 'hatch-inline-approval-card', 'data-approval-id': 'req-101' },
    text: 'Run shell command\nnpm run build\nAllow\nDeny\nShow details',
    children: [allow1, deny1, details1],
  });

  const allow2 = makeEl({ tag: 'button', text: 'Izinkan' });
  const deny2 = makeEl({ tag: 'button', text: 'Tolak' });
  const card2 = makeEl({
    attrs: { 'data-testid': 'hatch-inline-approval-card' },
    text: 'Kirim email ke klien\nLampiran laporan Q4\nIzinkan\nTolak',
    children: [allow2, deny2],
  });

  const reviewBtn = makeEl({ tag: 'button', text: 'Review' });
  const bgItem = makeEl({
    tag: 'li',
    text: 'Needs review\nUpdate bio Threads\nReview',
    children: [reviewBtn],
  });

  const doc = makeEl({ children: [card1, card2, bgItem] });
  const gRes = JSON.parse(vm.runInNewContext(glanceScript, {
    location: { origin: 'https://muse.ai' },
    document: doc,
  }));

  assert.equal(gRes.ok, true);
  assert.equal(gRes.approvals.length, 3);
  assert.equal(gRes.approvals[0].id, 'inline:req-101');
  assert.equal(gRes.approvals[0].title, 'Run shell command');
  assert.equal(gRes.approvals[0].detail, 'npm run build');
  assert.deepEqual(gRes.approvals[0].buttons, ['Allow', 'Deny']);
  assert.equal(gRes.approvals[0].actionable, true);

  assert.equal(gRes.approvals[1].title, 'Kirim email ke klien');
  assert.deepEqual(gRes.approvals[1].buttons, ['Izinkan', 'Tolak']);
  assert.equal(gRes.approvals[1].actionable, true);

  // Background review must NOT fabricate Allow/Deny buttons!
  assert.equal(gRes.approvals[2].source, 'background_review');
  assert.equal(gRes.approvals[2].actionable, false);
  assert.deepEqual(gRes.approvals[2].buttons, []);

  // Verify actions.js matches the exact deterministic ID for card2 and clicks Izinkan
  const runActions = (click) => JSON.parse(vm.runInNewContext(
    actionsScript.replaceAll('__CLICK__', JSON.stringify(click)),
    { location: { origin: 'https://muse.ai' }, document: doc },
  ));

  const readRes = runActions(null);
  assert.equal(readRes.approvals[0].id, gRes.approvals[0].id);
  assert.equal(readRes.approvals[1].id, gRes.approvals[1].id);

  // Stale/expired ID must fail cleanly without clicking ANY button!
  const staleRes = runActions({ id: 'inline:stale-999', title: 'Run shell command', label: 'Allow' });
  assert.equal(staleRes.ok, false);
  assert.equal(allow1.clicked || 0, 0);
  assert.equal(allow2.clicked || 0, 0);

  // Exact ID clicks card2's Izinkan and NEVER touches card1
  const clickRes = runActions({ id: gRes.approvals[1].id, title: gRes.approvals[1].title, label: 'Izinkan' });
  assert.equal(clickRes.ok, true);
  assert.equal(allow2.clicked, 1);
  assert.equal(allow1.clicked || 0, 0);
});

test('accounts.js mergeGlanceSnapshot preserves requestedAtMs across polls and dismissApprovalLocally removes only the approved request', () => {
  const snippet = accountsSrc.slice(
    accountsSrc.indexOf('let glance = {};'),
    accountsSrc.indexOf('async function loadGlance()')
  );
  const ctx = {
    state: { accounts: [{ id: 'a1', alias: 'msview', logged_in: true }, { id: 'a2', alias: 'Studio', logged_in: true }] },
    renderBoard() {},
    window: { syncOffice() {} },
    Date,
    Math,
    JSON,
    Map,
    Set,
  };
  vm.runInNewContext(`${snippet}\n;globalThis._exp = { mergeGlanceSnapshot, dismissApprovalLocally, getGlance: () => glance, setGlance: (g) => { glance = g; } };`, ctx);

  const first = ctx._exp.mergeGlanceSnapshot({
    a1: {
      ok: true,
      working: false,
      approvals: [
        { id: 'inline:r1', title: 'Aksi 1', detail: 'Detail 1', buttons: ['Izinkan', 'Tolak'], source: 'inline', actionable: true },
        { id: 'inline:r2', title: 'Aksi 2', detail: 'Detail 2', buttons: ['Allow', 'Deny'], source: 'inline', actionable: true },
      ],
    },
    a2: {
      ok: true,
      working: false,
      approvals: [
        { id: 'inline:r3', title: 'Aksi 3', detail: '', buttons: ['Allow', 'Deny'], source: 'inline', actionable: true },
      ],
    },
  });
  ctx._exp.setGlance(first);
  const ts1 = first.a1.approvals[0].requestedAtMs;
  assert.ok(ts1 > 0);

  // Subsequent poll keeps the exact same requestedAtMs for inline:r1
  const second = ctx._exp.mergeGlanceSnapshot({
    a1: {
      ok: true,
      working: false,
      approvals: [
        { id: 'inline:r1', title: 'Aksi 1', detail: 'Detail 1', buttons: ['Izinkan', 'Tolak'], source: 'inline', actionable: true },
        { id: 'inline:r2', title: 'Aksi 2', detail: 'Detail 2', buttons: ['Allow', 'Deny'], source: 'inline', actionable: true },
      ],
    },
  });
  assert.equal(second.a1.approvals[0].requestedAtMs, ts1);
  ctx._exp.setGlance(second);

  // Dismissing r1 leaves r2 intact
  ctx._exp.dismissApprovalLocally('a1', 'inline:r1');
  const after = ctx._exp.getGlance();
  assert.equal(after.a1.approvals.length, 1);
  assert.equal(after.a1.approvals[0].id, 'inline:r2');
});

test('waiting approval keeps character seated at desk without typing, renders pulsing amber shield badge, and hit-tests the badge separately', async () => {
  class TestImage {
    complete = true;
    naturalWidth = 1086;
    naturalHeight = 1448;
    set src(url) { this.url = url; queueMicrotask(() => this.onload && this.onload()); }
  }
  const env = vm.runInNewContext(
    `${officeSources}\n;({ OfficeMap, OfficeSprites, OfficeBehavior, OfficeCharacters, OfficeRenderer })`,
    {
      performance,
      fuel: () => null,
      window: { devicePixelRatio: 1 },
      document: { documentElement: { style: { colorScheme: 'dark' } } },
      Image: TestImage,
    },
  );
  env.OfficeSprites.setManifest(v4Manifest);
  await env.OfficeSprites.initAssets();
  const map = env.OfficeMap.build();
  const accounts = [{ id: 'a1', alias: 'msview', logged_in: true }];
  const glance = {
    a1: {
      ok: true,
      working: false,
      approvals: [
        { id: 'inline:1', title: 'Kirim pesan', buttons: ['Izinkan', 'Tolak'], actionable: true },
        { id: 'inline:2', title: 'Jalankan skrip', buttons: ['Allow', 'Deny'], actionable: true },
      ],
    },
  };
  env.OfficeCharacters.sync(accounts, map, glance, {}, new Set(), new Set());
  const ch = env.OfficeCharacters.get('a1');

  // Character spawns seated at desk and stays seated without typing (frame 14, offsetY 0)
  assert.equal(ch.status, 'approval');
  assert.equal(ch.animState, 'working');
  assert.equal(ch.sitProgress, 1);
  assert.equal(ch.approvalCount, 2);
  for (let i = 0; i < 40; i++) {
    env.OfficeCharacters.update(1 / 60, map, true, accounts, glance, {}, new Set(), new Set(), true);
    const pose = env.OfficeSprites.evaluateAnimation(ch, i / 60, true);
    assert.equal(pose.frame, 14, 'character must stop typing (calm seated frame 14) while waiting approval');
    assert.equal(pose.offsetY, 0, 'character sprite must NOT bounce/pulse; only indicator pulses');
  }

  // Render and verify amber shield badge + count + clickable hitTestApproval + anchor
  const drawnTexts = [];
  const ctx = new Proxy({
    measureText: (t) => ({ width: String(t).length * 6.5 }),
    fillText: (text, x, y) => drawnTexts.push({ text, x, y }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (obj, key) => obj[key] || (() => {}) });
  const office = env.OfficeRenderer.create({
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 1200, height: 900 }),
    getContext: () => ctx,
  });
  office.render(map, [ch], { dt: 0.016, motionEnabled: true });

  assert.ok(drawnTexts.some((d) => d.text === 'Persetujuan · 2'), `expected multi-approval badge text, got ${drawnTexts.map((d) => d.text)}`);
  const anchor = office.getApprovalAnchor('a1');
  assert.ok(anchor && anchor.x > 0 && anchor.y > 0);
  const hit = office.hitTestApproval(anchor.x, anchor.y + 10);
  assert.equal(hit, ch, 'clicking amber shield badge must hit the approval character');
  assert.equal(office.hitTestApproval(5, 5), null, 'clicking empty area must miss approval badge');
});
