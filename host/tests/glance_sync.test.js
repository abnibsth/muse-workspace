const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const glanceScript = readFileSync(join(__dirname, '../src/scripts/glance.js'), 'utf8');

function makeEl({
  tag = 'div',
  text = '',
  attrs = {},
  className = '',
  children = [],
  parent = null,
  visible = true,
  animName = 'none',
} = {}) {
  const el = {
    tagName: tag.toUpperCase(),
    className,
    dataset: {},
    innerText: text,
    textContent: text,
    parentElement: parent,
    children: [],
    _attrs: { ...attrs },
    _animName: animName,
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    getClientRects() { return visible ? [{ width: 20, height: 20 }] : []; },
    checkVisibility() { return visible; },
    closest(sel) {
      let cur = this;
      while (cur) {
        if (matches(cur, sel)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const ch of node.children) {
          if (matches(ch, sel)) out.push(ch);
          walk(ch);
        }
      };
      walk(this);
      return out;
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
  };
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('data-')) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      el.dataset[camel] = v;
    }
  }
  for (const child of children) {
    child.parentElement = el;
    el.children.push(child);
  }
  return el;
}

function matches(el, selectorList) {
  return selectorList.split(',').some((raw) => {
    const sel = raw.trim();
    if (!sel) return false;
    if (sel === '*') return true;
    const parts = sel.split(/\s+/);
    if (parts.length > 1) {
      if (!matchesSingle(el, parts[parts.length - 1])) return false;
      let p = el.parentElement;
      let idx = parts.length - 2;
      while (p && idx >= 0) {
        if (matchesSingle(p, parts[idx])) idx--;
        p = p.parentElement;
      }
      return idx < 0;
    }
    return matchesSingle(el, sel);
  });
}

function matchesSingle(el, sel) {
  let rest = sel;
  const tagMatch = rest.match(/^[a-zA-Z0-9_-]+/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[0].toUpperCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  const classMatches = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
  for (const m of classMatches) {
    const cls = typeof el.className === 'string' ? el.className : '';
    if (!cls.split(/\s+/).includes(m[1])) return false;
  }
  const attrMatches = [...rest.matchAll(/\[([^=\]*~^$|]+)(?:(\*?=)"([^"]*)")?\]/g)];
  for (const [, name, op, val] of attrMatches) {
    const actual = el.getAttribute(name);
    if (actual === null) return false;
    if (op === '=' && actual !== val) return false;
    if (op === '*=' && !actual.includes(val)) return false;
  }
  return true;
}

function runGlance(root) {
  const res = vm.runInNewContext(glanceScript, {
    location: { origin: 'https://muse.ai' },
    document: root,
    getComputedStyle: (el) => ({ animationName: el._animName || 'none', animationPlayState: 'running' }),
  });
  return JSON.parse(res);
}

test('glance.js detects active Today task in Muse status panel even when main view is an empty New side chat', () => {
  // Active task with 4-dot working SVG icon (matching screenshot: "Terapkan bio nomor 2")
  const activeSvg = makeEl({
    tag: 'svg',
    children: [makeEl({ tag: 'circle' }), makeEl({ tag: 'circle' }), makeEl({ tag: 'circle' }), makeEl({ tag: 'circle' })],
  });
  const activeRow = makeEl({
    tag: 'button',
    text: 'Terapkan bio nomor 2\nMembuka menu untuk beralih akun Threads\n21.38',
    children: [activeSvg],
  });

  // Completed task with checkmark circle SVG
  const doneSvg = makeEl({
    tag: 'svg',
    className: 'lucide lucide-circle-check',
    children: [makeEl({ tag: 'circle' }), makeEl({ tag: 'path', attrs: { d: 'm9 12 2 2 4-4' } })],
  });
  const doneRow = makeEl({
    tag: 'button',
    text: 'Tambahkan bio akun flowmartis\nDibuat tiga pilihan bio\n21.37',
    children: [doneSvg],
  });

  const todaySection = makeEl({
    tag: 'section',
    children: [makeEl({ tag: 'h3', text: 'Today' }), activeRow, doneRow],
  });
  const statusPanel = makeEl({
    tag: 'aside',
    attrs: { 'data-testid': 'hatch-status-panel-sliding-surface' },
    children: [makeEl({ tag: 'div', text: 'Muse\nConnected' }), todaySection],
  });
  const root = makeEl({ tag: 'body', children: [statusPanel] });

  const out = runGlance(root);
  assert.equal(out.ok, true);
  assert.equal(out.working, true);
  assert.equal(out.source, 'status_panel');
  assert.match(out.activeTask, /Terapkan bio nomor 2/);
});

test('glance.js does NOT mark Connected + scheduled task + completed Today items as working', () => {
  const doneSvg = makeEl({
    tag: 'svg',
    className: 'lucide lucide-circle-check',
    children: [makeEl({ tag: 'circle' }), makeEl({ tag: 'path', attrs: { d: 'm9 12 2 2 4-4' } })],
  });
  const schedSection = makeEl({
    tag: 'section',
    children: [
      makeEl({ tag: 'h3', text: '1 scheduled task' }),
      makeEl({ tag: 'button', text: 'Agentic feature tour\nTomorrow 11.09', children: [makeEl({ tag: 'svg', className: 'animate-pulse' })] }),
    ],
  });
  const todaySection = makeEl({
    tag: 'section',
    children: [
      makeEl({ tag: 'h3', text: 'Today' }),
      makeEl({ tag: 'button', text: 'Tambahkan bio akun baru\nBuat opsi bio baru\n20.37', children: [doneSvg] }),
    ],
  });
  const statusPanel = makeEl({
    tag: 'aside',
    attrs: { 'data-testid': 'hatch-status-panel-sliding-surface' },
    children: [makeEl({ tag: 'div', text: 'Muse\nConnected' }), schedSection, todaySection],
  });
  const root = makeEl({ tag: 'body', children: [statusPanel] });

  const out = runGlance(root);
  assert.equal(out.ok, true);
  assert.equal(out.working, false);
  assert.equal(out.approvals.length, 0);
});

test('glance.js detects Needs review background approval in status panel', () => {
  const reviewRow = makeEl({
    tag: 'li',
    text: 'Terapkan bio nomor 2\nNeeds review\nReview',
    children: [makeEl({ tag: 'button', text: 'Review' })],
  });
  const statusPanel = makeEl({
    tag: 'aside',
    attrs: { 'data-testid': 'hatch-status-panel-sliding-surface' },
    children: [reviewRow],
  });
  const root = makeEl({ tag: 'body', children: [statusPanel] });

  const out = runGlance(root);
  assert.equal(out.ok, true);
  assert.equal(out.approvals.length, 1);
  assert.match(out.approvals[0].title, /Terapkan bio nomor 2/);
});

test('accounts.js mergeGlanceSnapshot protects working status against late/missed polls and requires 2 confirmed idle reads', () => {
  const accountsSrc = readFileSync(join(__dirname, '../../web/js/accounts.js'), 'utf8');
  // Extract pure merge logic in sandboxed VM
  const snippet = accountsSrc.slice(
    accountsSrc.indexOf('let glance = {};'),
    accountsSrc.indexOf('async function loadGlance()')
  );
  const env = vm.runInNewContext(
    `
      let state = { accounts: [{ id: 'a1', alias: 'msview', logged_in: true }] };
      let boardRenders = 0;
      let officeSyncs = 0;
      const renderBoard = () => { boardRenders++; };
      const window = { syncOffice: () => { officeSyncs++; } };
      ${snippet}
      ({ getGlance: () => glance, setGlance: (g) => { glance = g; }, mergeGlanceSnapshot, syncGlanceFromChat, clearWorkingImmediately, counts: () => ({ boardRenders, officeSyncs }) })
    `,
    {},
  );

  // 1. Working starts immediately
  env.setGlance(env.mergeGlanceSnapshot({ a1: { ok: true, working: true, activeTask: 'Terapkan bio nomor 2', approvals: [], last: '' } }));
  assert.equal(env.getGlance().a1.working, true);

  // 2. Missed poll (empty response because WebView eval timed out) must NOT drop working to idle
  env.setGlance(env.mergeGlanceSnapshot({}));
  assert.equal(env.getGlance().a1.working, true);

  // 3. Single transient working:false read must NOT drop working immediately
  env.setGlance(env.mergeGlanceSnapshot({ a1: { ok: true, working: false, approvals: [], last: '' } }));
  assert.equal(env.getGlance().a1.working, true);

  // 4. Second consecutive confirmed working:false transitions cleanly to idle
  env.setGlance(env.mergeGlanceSnapshot({ a1: { ok: true, working: false, approvals: [], last: '' } }));
  assert.equal(env.getGlance().a1.working, false);

  // 5. syncGlanceFromChat updates shared state immediately from text-mode Chat polling
  env.syncGlanceFromChat('a1', { working: true, pending_approval: false, messages: [] });
  assert.equal(env.getGlance().a1.working, true);
  assert.ok(env.counts().officeSyncs >= 1);

  // 6. Explicit stop clears immediately
  env.clearWorkingImmediately('a1');
  assert.equal(env.getGlance().a1.working, false);
});
