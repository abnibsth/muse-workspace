const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../web/js/office-audio.js'), 'utf8');
const load = globals => vm.runInNewContext(`${source}\nOfficeAudio`, globals);
const enabled = { audio: true, volume: .25, effects: true, ambience: 'auto' };
const worker = { animState: 'working', status: 'working' };

function fixture(globals = {}) {
  const contexts = [], sources = [], gains = [], filters = [];
  const node = { connect() {}, disconnect() {} };
  const param = () => ({
    value: 0,
    setTargetAtTime(v) { this.value = v; },
    setValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
    cancelScheduledValues() {},
  });
  class AudioContext {
    currentTime = 0;
    sampleRate = 16000;
    state = 'suspended';
    destination = {};
    constructor() { contexts.push(this); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    createGain() { const gain = param(); gains.push(gain); return { ...node, gain }; }
    createBiquadFilter() { const frequency = param(); filters.push(frequency); return { ...node, frequency }; }
    createBuffer(_, n) { return { getChannelData: () => new Float32Array(n) }; }
    createBufferSource() {
      return { ...node, start() { sources.push(this); }, stop(at) { this.stopped = at ?? 0; } };
    }
  }
  return { audio: load({ AudioContext, ...globals }), contexts, sources, gains, filters };
}

test('no context without explicit opt-in; unavailable Web Audio never interrupts updates', () => {
  const { audio, contexts } = fixture();
  audio.configure({}); audio.update([worker], {}); audio.suspend();
  assert.equal(contexts.length, 0);
  for (const globals of [{}, { AudioContext: class { constructor() { throw Error('unavailable'); } } }]) {
    const unsupported = load(globals);
    unsupported.configure(enabled); unsupported.update([worker]); unsupported.suspend();
  }
});

test('activation is synchronous, volume bounded, hide and disable silence the shared context', () => {
  const { audio, contexts, gains } = fixture();
  audio.configure({ ...enabled, volume: 2 });
  assert.equal(contexts[0].state, 'running');
  assert.equal(gains[0].value, 1);
  audio.suspend();
  assert.equal(contexts[0].state, 'suspended');
  assert.equal(gains[0].value, 0);
  audio.update([], {});
  assert.equal(contexts[0].state, 'running');
  audio.configure(enabled);
  assert.equal(gains[0].value, .25);
  audio.configure({ audio: false }); audio.update([worker]);
  assert.equal(contexts[0].state, 'suspended');
  assert.equal(contexts.length, 1);
});

test('auto follows local night and precipitation; manual override reuses the noise bed', () => {
  const { audio, filters, sources } = fixture();
  audio.configure(enabled);
  audio.update([], { darkness: 0 });
  const office = filters[0].value;
  audio.update([], { darkness: 1 });
  const night = filters[0].value;
  audio.update([], { darkness: 1, weather: 'storm' });
  assert.equal(new Set([office, night, filters[0].value]).size, 3);
  audio.configure({ ...enabled, ambience: 'office' });
  audio.update([], { weather: 'rain' });
  assert.equal(filters[0].value, office);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].loop, true);
});

test('typing and steps are rate limited across the room and separate from ambience', () => {
  const { audio, sources, contexts } = fixture();
  audio.configure(enabled);
  audio.update([{ ...worker, status: 'approval' }]);
  assert.equal(sources.length, 1);
  const crowd = Array(100).fill(worker);
  audio.update(crowd);
  const count = sources.length;
  assert.ok(count > 1 && count <= 5);
  audio.update(crowd);
  assert.equal(sources.length, count);
  audio.update([{ animState: 'walk' }], { motion: true });
  assert.ok(sources.length > count);
  audio.configure({ ...enabled, effects: false });
  const muted = sources.length;
  contexts[0].currentTime += 5;
  audio.update(crowd);
  assert.equal(sources.length, muted);
  assert.equal(contexts[0].state, 'running');
});

test('saved opt-in waits for a gesture and cannot start from another tab', () => {
  const listeners = new Map();
  const { audio, contexts } = fixture({ document: {
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => listeners.delete(name),
  } });
  audio.update([], { prefs: enabled });
  assert.equal(contexts.length, 0);
  assert.ok(listeners.size);
  audio.suspend();
  assert.equal(listeners.size, 0);
  audio.update([], { prefs: enabled });
  listeners.get('keydown')();
  assert.equal(contexts[0].state, 'running');
  assert.equal(listeners.size, 0);
});
