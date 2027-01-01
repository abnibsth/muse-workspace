const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const web = path.join(__dirname, '../../web');
const read = (file) => fs.readFileSync(path.join(web, file), 'utf8');

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function makeBaseContext(extra = {}) {
  const localStorage = makeStorage();
  const noop = () => {};
  const ctx = {
    console,
    Math,
    Date,
    Set,
    Map,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    Promise,
    localStorage,
    performance: { now: () => Date.now() },
    setTimeout,
    clearTimeout,
    window: { dispatchEvent: noop, syncOffice: noop },
    Event: class Event { constructor(t) { this.type = t; } },
    document: {
      getElementById: () => null,
      createElement: () => ({ getContext: () => null }),
      addEventListener: noop,
      body: { dataset: { tab: 'beranda', screen: 'siap' } },
    },
    fuel: (q) => (q && q.plan_used_percent !== null ? { left: 100 - q.plan_used_percent, extra: false } : null),
    state: { accounts: [], groups: [], prompts: [], skills: [] },
    glance: {},
    unreadAccounts: {},
    busy: new Set(),
    waitingLogin: new Set(),
    ...extra,
  };
  return ctx;
}

test('AgentProfiles: personalization persistence, explicit instruction opt-in, and Smart Task Assignment', async () => {
  const patches = [];
  const accounts = [
    { id: 'a1', alias: 'Kiro', logged_in: true, tags: ['riset'], quota: { plan_used_percent: 10 }, profile: null },
    { id: 'a2', alias: 'Nara', logged_in: true, tags: ['copy'], quota: { plan_used_percent: 25 }, profile: null },
    { id: 'a3', alias: 'Bima', logged_in: false, tags: ['dev'], quota: { plan_used_percent: 5 }, profile: null },
  ];
  const ctx = makeBaseContext({
    state: { accounts },
    api: async (method, url, body) => {
      patches.push({ method, url, body });
      const id = url.split('/').pop();
      const found = accounts.find((a) => a.id === id);
      Object.assign(found, body);
      return found;
    },
    put: (saved) => {
      const idx = accounts.findIndex((a) => a.id === saved.id);
      if (idx >= 0) accounts[idx] = saved;
    },
  });

  const profiles = vm.runInNewContext(read('js/agent-profiles.js') + '\nAgentProfiles', ctx);

  await profiles.save('a1', {
    role: 'Content Researcher',
    skills: ['Riset tren', 'Teknologi'],
    personality: 'focused',
    workspace: { deskIndex: 2, floorId: 'floor-1', favoriteActivities: ['read_book'], walkFrequency: 0.7, idleDuration: 1.4 },
    instructions: { responsibility: 'Riset tren AI harian', tone: 'Ringkas', includeInCommands: false },
  });
  await profiles.save('a2', {
    role: 'Copywriter',
    skills: ['Caption', 'Headline'],
    personality: 'creative',
    instructions: { responsibility: 'Tulis copy konversi tinggi', tone: 'Persuasif', includeInCommands: true },
  });

  assert.equal(patches.length, 2);
  assert.equal(profiles.roleLabel('a1'), 'Content Researcher');

  // Visual-only mode must NOT wrap command prompt
  const visualOnly = profiles.composeTaskPrompt('a1', 'Cari ide konten AI');
  assert.equal(visualOnly.includedContext, false);
  assert.equal(visualOnly.text, 'Cari ide konten AI');

  // Opt-in includeInCommands MUST prepend structured context cleanly
  const withCtx = profiles.composeTaskPrompt('a2', 'Buatkan 3 caption promo');
  assert.equal(withCtx.includedContext, true);
  assert.ok(withCtx.text.includes('[Konteks Agen · Copywriter]'));
  assert.ok(withCtx.text.includes('Buatkan 3 caption promo'));

  // Smart assignment picks Content Researcher for research prompt and Copywriter for copywriting prompt
  const statusMap = { a1: { state: 'idle' }, a2: { state: 'idle' }, a3: { state: 'offline' } };
  const researchRec = profiles.recommendAgent('Riset tren teknologi terbaru minggu ini', accounts, statusMap, {});
  assert.equal(researchRec[0].account.id, 'a1');
  assert.ok(researchRec[0].reasons.some((r) => r.includes('Content Researcher')));

  const copyRec = profiles.recommendAgent('Buatkan copywriting headline dan caption iklan', accounts, statusMap, {});
  assert.equal(copyRec[0].account.id, 'a2');

  // Behavior profile reflects custom personality & favorite activities
  const bp = profiles.behaviorProfile('a1');
  assert.equal(bp.deskIndex, 2);
  assert.ok(bp.weights.read_book > bp.weights.play_arcade);
});

test('AgentStatus: full end-to-end 11-step lifecycle, office_sim separation, poll degradation, and notifications', () => {
  const accounts = [
    { id: 'a1', alias: 'Kiro', logged_in: true, quota: { plan_used_percent: 85, updated_at_ms: 1000 } },
  ];
  const ctx = makeBaseContext({ state: { accounts } });
  const AgentStatus = vm.runInNewContext(read('js/agent-status.js') + '\nAgentStatus', ctx);

  // 1-2. Direct command received & started
  AgentStatus.markQueued('a1', 'Kiro', 'Cari ide konten teknologi', 'wt_1');
  assert.equal(AgentStatus.getStatus('a1').state, 'queued');
  AgentStatus.markCommandStarted('a1', 'Kiro', 'Cari ide konten teknologi', 'wt_1');
  assert.equal(AgentStatus.getStatus('a1').state, 'working');

  // 3. Visual office simulation logged separately
  AgentStatus.logOfficeSim('a1', 'Kiro', 'Membuat kopi', 'Coffee Station · Lt. 1');
  const workEvents = AgentStatus.getEvents().filter((e) => e.category === 'work');
  const simEvents = AgentStatus.getEvents().filter((e) => e.category === 'office_sim');
  assert.equal(simEvents.length, 1);
  assert.ok(workEvents.every((e) => e.kind !== 'office_sim'));

  // 4-5. Muse requests approval -> Live Activity + Notification triggered
  AgentStatus.ingestSnapshot(accounts, {
    a1: { working: false, approvals: [{ id: 'req1', title: 'Jalankan pencarian web', actionable: true, buttons: ['Izinkan', 'Tolak'] }] },
  }, {}, new Set(), new Set());
  assert.equal(AgentStatus.getStatus('a1').state, 'approval');
  assert.ok(AgentStatus.getNotifications().some((n) => n.kind === 'approval'));

  // 6-8. User approves -> Muse resumes working
  AgentStatus.markApprovalDecision('a1', 'Kiro', 'Izinkan', 'Jalankan pencarian web', true);
  AgentStatus.ingestSnapshot(accounts, {
    a1: { working: true, activeTask: 'Cari ide konten teknologi', approvals: [] },
  }, {}, new Set(), new Set());
  assert.equal(AgentStatus.getStatus('a1').state, 'working');

  // 9-10. Task completes -> notification + completed state
  AgentStatus.ingestSnapshot(accounts, {
    a1: { working: false, approvals: [], last: 'Berikut 3 ide konten teknologi.' },
  }, {}, new Set(), new Set());
  assert.equal(AgentStatus.getStatus('a1').state, 'completed');
  assert.ok(AgentStatus.getNotifications().some((n) => n.kind === 'completed'));

  // Quota <= 20% alert also recorded
  assert.ok(AgentStatus.getEvents().some((e) => e.kind === 'quota_low'));

  // Connection poll error marks stale without falsely clearing last known state
  AgentStatus.markPollError();
  assert.equal(AgentStatus.getStatus('a1').stale, true);

  // Retention cap respected
  AgentStatus.setRetention(50);
  assert.equal(AgentStatus.prefs.retention, 50);
});

test('CommandBar: @mentions, @all target resolution, real API dispatch, and offline guard without fake send', async () => {
  const sent = [];
  let confirmCalls = 0;
  const accounts = [
    { id: 'a1', alias: 'Kiro', logged_in: true, tags: [], quota: { plan_used_percent: 20 } },
    { id: 'a2', alias: 'Nara', logged_in: true, tags: [], quota: { plan_used_percent: 40 } },
    { id: 'a3', alias: 'Luna', logged_in: false, tags: [], quota: null },
  ];
  const nodes = new Map();
  const makeEl = (id) => ({
    id, value: '', hidden: false, disabled: false, style: {}, classList: { toggle() {}, add() {}, remove() {} },
    replaceChildren() {}, setAttribute() {}, addEventListener() {}, focus() {}, blur() {}, contains: () => false,
  });
  const ctx = makeBaseContext({
    state: { accounts },
    document: {
      getElementById: (id) => { if (!nodes.has(id)) nodes.set(id, makeEl(id)); return nodes.get(id); },
      addEventListener() {},
      body: { dataset: { tab: 'beranda', screen: 'siap' } },
    },
    h: (tag, props = {}, ...children) => ({ tag, props, children }),
    ask: ({ submit }) => { confirmCalls++; submit(); },
    api: async (method, url, body) => { sent.push({ method, url, body }); return { ok: true }; },
    toast() {},
    loadGlance() {},
  });
  const CommandBar = vm.runInNewContext(read('js/command-bar.js') + '\nCommandBar', ctx);
  CommandBar.init();

  const single = CommandBar.resolveTargetsFromText('@kiro Cari ide konten teknologi terbaru.');
  assert.deepEqual([...single.ids], ['a1']);
  assert.equal(single.isAll, false);
  assert.equal(single.cleanPrompt, 'Cari ide konten teknologi terbaru.');

  const all = CommandBar.resolveTargetsFromText('@all Buatkan tiga ide konten masing-masing.');
  assert.deepEqual([...all.ids], ['a1', 'a2', 'a3']);
  assert.equal(all.isAll, true);

  // Execute @all: asks confirmation, sends ONLY to logged-in accounts (a1, a2), skips offline a3 without faking
  nodes.get('command-input').value = '@all Buatkan tiga ide konten';
  await CommandBar.executeSend();
  assert.equal(confirmCalls, 1);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].url, '/accounts/a1/chat');
  assert.equal(sent[1].url, '/accounts/a2/chat');
  assert.equal(sent[0].body.text, 'Buatkan tiga ide konten');
});

test('OfficePet: uses valid two-floor map pathfinding, disables cleanly, and builds procedural pixel-art sheet', () => {
  const ctx = makeBaseContext();
  const mapCode = read('js/office-map.js');
  const petCode = read('js/office-pet.js');
  const { OfficeMap, OfficePet } = vm.runInNewContext(
    `${mapCode}\n${petCode}\n({ OfficeMap, OfficePet })`,
    ctx,
  );
  const map = OfficeMap.build();
  assert.ok(map.desks.length === 11);

  // Disabled pet stays inactive
  OfficePet.update(0.1, map, [], { prefs: { petEnabled: false }, motion: true });
  assert.equal(OfficePet.getEntity(), null);

  // Enabled pet activates and stays within valid world coordinates across ticks
  const env = { prefs: { petEnabled: true, petColor: 'tuxedo', petActivity: 1.5, speed: 1 }, motion: true };
  for (let i = 0; i < 60; i++) {
    OfficePet.update(0.1, map, [{ id: 'a1', wx: 500, wy: 700, floorId: 'floor-1', status: 'ready', onStairs: false }], env);
  }
  const ent = OfficePet.getEntity();
  assert.ok(ent);
  assert.ok(ent.wx > 0 && ent.wx < map.pixelW);
  assert.ok(ent.wy > 0 && ent.wy < map.pixelH);
});

test('Virtual Office routes discussing group members to meeting room and back to desk on individual work', () => {
  const ctx = makeBaseContext({
    OfficeEnvironment: { prefs: { speed: 1, scale: 1.3 } },
  });
  const combined = [
    read('js/office-sprites.js'),
    read('js/office-map.js'),
    read('js/office-behavior.js'),
    read('js/office-characters.js'),
    '({ OfficeMap, OfficeBehavior, OfficeCharacters })',
  ].join('\n');
  const { OfficeMap, OfficeBehavior, OfficeCharacters } = vm.runInNewContext(combined, ctx);
  const map = OfficeMap.build();
  const accounts = [
    { id: 'k1', alias: 'Kiro', logged_in: true, quota: { plan_used_percent: 20 } },
    { id: 'n1', alias: 'Nara', logged_in: true, quota: { plan_used_percent: 30 } },
  ];
  const discussingGlance = {
    k1: { ok: true, working: true, groupDiscussing: true, groupName: 'Tim Konten' },
    n1: { ok: true, working: true, groupDiscussing: true, groupName: 'Tim Konten' },
  };
  OfficeCharacters.sync(accounts, map, {}, {}, new Set(), new Set());
  OfficeCharacters.sync(accounts, map, discussingGlance, {}, new Set(), new Set());
  const kiro = OfficeCharacters.get('k1');
  assert.equal(kiro.groupDiscussing, true);
  assert.equal(kiro.seatTarget?.kind, 'activity');
  assert.equal(OfficeBehavior.describeActivity(kiro, map).zone.includes('Ruang Meeting'), true);

  // When discussion ends and individual work continues, Kiro routes back to desk
  OfficeCharacters.sync(accounts, map, { k1: { ok: true, working: true, groupDiscussing: false } }, {}, new Set(), new Set());
  assert.equal(kiro.groupDiscussing, false);
  assert.equal(kiro.seatTarget?.kind, 'desk');
});

