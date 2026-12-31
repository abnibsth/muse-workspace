const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const source = readFileSync(join(__dirname, '../../web/js/start.js'), 'utf8');

for (const desktop of [true, false]) {
  test(`${desktop ? 'Desktop' : 'Web'}: pair once, clear launch code and reopen settings`, async () => {
    const elements = { 'workspace-mode': { textContent: 'Web' } };
    const code = `${Number(desktop)}:ABCDEFGH`;
    const location = { hash: `#code=${encodeURIComponent(code)}&tab=beranda` };
    const events = {};
    const calls = [];
    const noop = () => {};
    let tab, screen, paired, worker;
    const context = {
      window: { __MUSE_DESKTOP__: desktop, addEventListener: (key, fn) => { events[key] = fn; } },
      navigator: { userAgent: 'Windows Edg', serviceWorker: { register: path => { worker = path; } } },
      document: { addEventListener: noop, querySelectorAll: () => [] },
      location, URLSearchParams, history: { replaceState: () => { location.hash = ''; } },
      $: id => elements[id] ??= {}, guard: () => noop, mode: '', wide: { addEventListener: noop },
      setInterval: noop, VirtualOffice: { init: noop }, account: () => null, current: null,
      go: value => { tab = value; }, screen: value => { screen = value; },
      api: async (method, path, body) => {
        if (path === '/pair') { calls.push(body); paired = true; return; }
        if (!paired) throw Object.assign(new Error(), { code: 'belum_terhubung' });
        return { local: true, accounts: [], groups: [] };
      },
    };
    for (const fn of 'setMode renderSkills renderSettings renderAgents renderVpn renderGroups renderPrompts renderTasks renderUpdate select showBoardTeam loadGlance refreshUnread loadProducts checkUpdate'.split(' ')) context[fn] = noop;
    await vm.runInNewContext(source, context);
    assert.equal(screen, 'siap');
    assert.equal(location.hash, '');
    assert.equal(tab, 'beranda');
    assert.equal(calls[0].code, code);
    assert.equal(calls[0].name, desktop ? 'Muse Workspace Desktop' : 'Edge di Windows');
    assert.equal(elements['workspace-mode'].textContent, desktop ? 'Desktop' : 'Web');
    assert.equal(worker, desktop ? undefined : '/sw.js');
    location.hash = '#tab=pengaturan';
    events.hashchange();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tab, 'pengaturan');
    assert.equal(calls.length, 1);
  });
}
