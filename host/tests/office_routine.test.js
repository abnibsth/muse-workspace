const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = ['office-map', 'office-sprites', 'office-behavior', 'office-characters']
  .map(name => readFileSync(join(__dirname, '../../web/js', `${name}.js`), 'utf8')).join('\n');

function setup() {
  const clock = { hour: 8, now: 0 };
  const prefs = { time: 'custom', custom: '23:00', speed: 1 };
  const { OfficeBehavior: behavior, OfficeCharacters: chars, OfficeMap } = vm.runInNewContext(
    `${source}\n;({ OfficeBehavior, OfficeCharacters, OfficeMap })`, {
      Date: class extends Date { getHours() { return clock.hour; } },
      performance: { now: () => clock.now }, OfficeEnvironment: { prefs }, fuel: () => null,
    });
  const map = OfficeMap.build();
  const accounts = [{ id: 'agent', logged_in: true }];
  const glance = {};
  const args = [accounts, map, glance, {}, new Set(), new Set()];
  chars.sync(...args);
  const tick = () => chars.update(0.1, map, true, accounts, ...args.slice(2));
  return { behavior, chars, ch: chars.get('agent'), map, prefs, glance, clock, tick, accounts };
}

test('actual device hour shifts preferences independently of preview and retains individual tastes', () => {
  const { behavior, map, clock } = setup();
  const choices = { activities: ['make_coffee', 'read_book'].map(type => map.activities.find(a => a.activityType === type)) };
  function coffeeShare(id, hour) {
    clock.hour = hour;
    let coffee = 0;
    for (let i = 0; i < 100; i++) {
      const plan = behavior.pickNextPlan({ id, status: 'ready' }, choices, [], 0, () => (i + 0.5) / 100);
      if (plan.activityType === 'make_coffee') coffee++;
      behavior.release(id);
    }
    return coffee;
  }
  const morning = coffeeShare('agent', 8);
  assert.ok(morning > coffeeShare('agent', 23));
  assert.equal(morning, coffeeShare('agent', 8));
  assert.equal(behavior.getPersonality('agent'), behavior.getPersonality('agent4'));
  assert.notEqual(morning, coffeeShare('agent4', 8));
});

test('reserved objects and cooling-down stroll leave no fallback until expiry', () => {
  const { behavior, map, ch } = setup();
  const obj = map.activities[0];
  behavior.reserve('peer', obj.id);
  behavior.markCooldown(ch.id, 'stroll', 0, 18);
  const choices = { activities: [obj], wanderSpots: map.wanderSpots };
  assert.equal(behavior.pickNextPlan(ch, choices, [], 17), null);
  assert.equal(behavior.pickNextPlan(ch, choices, [], 18).kind, 'stroll');
  assert.equal(behavior.getOwner(obj.id), 'peer');
  for (const status of ['approval', 'working', 'offline', 'completed']) {
    assert.equal(behavior.pickNextPlan({ id: ch.id, status }, map, [], 20), null);
  }
});

test('live speed changes scale walking distance, not the activity clock', () => {
  const { ch, prefs, tick } = setup();
  const start = ch.wx;
  ch.waypoints = [{ x: start + 100, y: ch.wy }];
  ch.waypointIndex = 0;
  for (const speed of [0.5, 1.5, NaN]) {
    const before = ch.wx;
    prefs.speed = speed;
    tick();
    assert.ok(Math.abs(ch.wx - before - 6.2 * (speed || 1)) < 1e-6);
  }
  ch.waypoints = [];
  ch.idlePlan = { activityType: 'stroll' };
  ch.activityTimer = 1;
  prefs.speed = 1.5;
  tick();
  assert.equal(ch.activityTimer, 0.9);
});

test('approval preempts routine and work, then work, completion and offline take precedence over idle', () => {
  const { ch, map, chars, behavior, glance, tick, accounts } = setup();
  ch.idlePlan = behavior.pickNextPlan(ch, map, [], 0, () => 0);
  assert.ok(behavior.getReservation(ch.id));
  glance.agent = { working: true, approvals: [{ id: 'request' }] };
  tick();
  assert.equal(ch.status, 'approval');
  assert.equal(ch.idlePlan, null);
  assert.equal(behavior.getReservation(ch.id), null);
  assert.equal(behavior.describeActivity({ ...ch, onStairs: true }, map).text, 'Menunggu persetujuan');
  glance.agent.approvals = [];
  tick();
  assert.equal(ch.status, 'working');
  glance.agent.working = false;
  tick();
  assert.equal(ch.status, 'completed');
  accounts[0].logged_in = false;
  tick();
  assert.equal(ch.status, 'offline');
  assert.equal(chars.get(ch.id).idlePlan, null);
});

test('joining a reserved pair honors the social cooldown and removal releases only that seat', () => {
  const { behavior, ch, map, chars } = setup();
  const peer = { id: 'peer', status: 'ready' };
  const slot = map.activities.find(a => a.activityType === 'socialize');
  const partner = map.activities.find(a => a.id === slot.pairId);
  behavior.reserve(peer.id, slot.id);
  behavior.markCooldown(ch.id, 'socialize', 0, 10);
  const pair = { activities: [slot, partner] };
  assert.equal(behavior.pickNextPlan(ch, pair, [peer], 9), null);
  const plan = behavior.pickNextPlan(ch, pair, [peer], 10);
  assert.equal(plan.object, partner);
  assert.equal(plan.cooldownSec, partner.cooldownSec);
  chars.sync([], map, {}, {}, new Set(), new Set());
  assert.equal(behavior.getOwner(partner.id), null);
  assert.equal(behavior.getOwner(slot.id), peer.id);
});

test('approval during standing up returns to the desk without finishing a departure', () => {
  const { glance, ch, tick } = setup();
  glance.agent = { working: true };
  for (let i = 0; i < 500 && ch.animState !== 'working'; i++) tick();
  assert.equal(ch.animState, 'working');
  glance.agent.working = false;
  tick();
  assert.equal(ch.animState, 'standing_up');
  glance.agent.approvals = [{ id: 'request' }];
  tick();
  assert.equal(ch.status, 'approval');
  assert.notEqual(ch.animState, 'standing_up');
  for (let i = 0; i < 20; i++) tick();
  assert.equal(ch.sitProgress, 1);
  assert.equal(ch.seatTarget.kind, 'desk');
});
