// Local, opt-in foley. No samples, timers, network or independent animation loop.
const OfficeAudio = (() => {
  const beds = {
    office: { type: 'lowpass', hz: 460, gain: .065 }, // distant ventilation
    rain: { type: 'lowpass', hz: 3800, gain: .052 },
    night: { type: 'lowpass', hz: 210, gain: .045 },
  };
  let ctx, master, noise, room, level, currentBed;
  let enabled = false, asleep = true, effects = true, volume = .25, ambience = 'office';
  const playing = new Set();
  const next = new Map();

  function initialize() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return false;
    try {
      ctx = new Context();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      room = ctx.createBiquadFilter();
      level = ctx.createGain();
      level.gain.value = 0;
      source.connect(room);
      room.connect(level);
      level.connect(master);
      source.start();
      return true;
    } catch {
      ctx?.close?.()?.catch(() => {});
      ctx = null;
      return false;
    }
  }

  function mix(env) {
    let name = ambience;
    if (name === 'auto') {
      name = env.weather === 'rain' || env.weather === 'storm' ? 'rain'
        : env.darkness >= .65 ? 'night' : 'office';
    }
    const bed = beds[name];
    if (bed === currentBed) return;
    currentBed = bed;
    room.type = bed.type;
    room.frequency.setTargetAtTime(bed.hz, ctx.currentTime, .4);
    level.gain.setTargetAtTime(bed.gain, ctx.currentTime, .3);
  }

  function stopEffects() {
    for (const source of playing) source.stop();
    playing.clear();
    next.clear();
  }

  // A saved opt-in may arrive in the first frame, outside a user gesture.
  let pendingFrame;
  function activate() {
    const frame = pendingFrame;
    if (!frame) return;
    configure(frame.prefs);
    if (enabled && ctx) mix(frame);
  }

  function cancelActivation() {
    if (!pendingFrame) return;
    pendingFrame = null;
    document.removeEventListener('pointerup', activate);
    document.removeEventListener('keydown', activate);
  }

  function suspend() {
    cancelActivation();
    if (!ctx || asleep) return;
    asleep = true;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setValueAtTime(0, ctx.currentTime);
    stopEffects();
    ctx.suspend()?.catch(() => {});
  }

  function wake() {
    // Call directly inside configure's gesture, even if an earlier resume is pending.
    asleep = false;
    ctx.resume()?.catch(() => {});
    master.gain.setTargetAtTime(volume, ctx.currentTime, .025);
  }

  function configure(prefs = {}) {
    cancelActivation();
    enabled = prefs.audio === true;
    if (!enabled) return suspend();
    volume = Number.isFinite(prefs.volume) ? Math.min(1, Math.max(0, prefs.volume)) : .25;
    effects = prefs.effects !== false;
    ambience = ['rain', 'night', 'auto'].includes(prefs.ambience) ? prefs.ambience : 'office';
    if (!ctx && !initialize()) return;
    if (!effects || !volume) stopEffects();
    wake();
    if (ambience !== 'auto' || !currentBed) mix({});
  }

  // Short independently filtered slices of the same buffer. Ended sources release
  // their filter/envelope chain; pending bursts are cancelled on hide or mute.
  function burst(hz, duration, gain, delay = 0) {
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = hz * (.85 + Math.random() * .3);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, start);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(master);
    playing.add(source);
    source.onended = () => {
      playing.delete(source);
      source.disconnect(); filter.disconnect(); envelope.disconnect();
    };
    source.start(start, Math.random() * 2);
    source.stop(start + duration);
  }

  function due(cue, interval) {
    if (ctx.currentTime < (next.get(cue) || 0)) return false;
    next.set(cue, ctx.currentTime + interval * (.85 + Math.random() * .5));
    return true;
  }

  function update(characters = [], env = {}) {
    if (!ctx && !enabled && env.prefs?.audio && globalThis.document?.addEventListener) {
      if (!pendingFrame) {
        document.addEventListener('pointerup', activate);
        document.addEventListener('keydown', activate);
      }
      pendingFrame = env;
    }
    if (!enabled || !ctx) return;
    if (asleep) wake();
    mix(env);
    if (!volume || !effects || ctx.state !== 'running' || env.motion === false) return;
    // At most one of each cue per room, independent of the number of agents.
    for (const ch of characters) {
      if (ch.animState === 'walk' && due('step', .4)) {
        burst(190, .14, .22);
      } else if (ch.animState === 'working' && ch.status === 'working' && due('keys', .85)) {
        burst(1450, .042, .085);
        burst(950, .055, .07, .065 + Math.random() * .09);
      } else if ((ch.animState === 'sitting_down' || ch.animState === 'standing_up') && due('chair', 2)) {
        burst(350, .32, .12);
      } else if (ch.animState === 'idle' && ch.idlePlan?.activityType === 'make_coffee' && due('steam', 6)) {
        burst(3200, .85, .045);
      }
    }
  }

  return { configure, update, suspend };
})();
