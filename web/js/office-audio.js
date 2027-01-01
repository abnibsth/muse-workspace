// Local, opt-in foley. No samples, timers, network or independent animation loop.
const OfficeAudio = (() => {
  const beds = {
    office: { type: 'lowpass', hz: 460, gain: .065, cat: 'ambience' }, // distant ventilation
    rain: { type: 'lowpass', hz: 3400, gain: .048, cat: 'weather' },
    storm: { type: 'lowpass', hz: 4300, gain: .072, cat: 'weather' },
    night: { type: 'lowpass', hz: 210, gain: .045, cat: 'ambience' },
  };
  let ctx, master, noise, room, level, currentBedName = null, currentBedGain = -1;
  let enabled = false, asleep = true, effects = true, volume = .25, ambience = 'office';
  let volAmbience = .7, volWeather = .7, volEffects = .7, volPet = .7;
  const playing = new Set();
  const next = new Map();
  const MAX_CONCURRENT = 8;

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

  function mix(env = {}) {
    let name = ambience;
    if (name === 'auto') {
      if (env.weather === 'storm') name = 'storm';
      else if (env.weather === 'rain') name = 'rain';
      else if ((env.darkness || 0) >= .65) name = 'night';
      else name = 'office';
    } else if (name === 'rain' && env.weather === 'storm') {
      name = 'storm';
    }
    const bed = beds[name] || beds.office;
    const catVol = bed.cat === 'weather' ? volWeather : volAmbience;
    const targetGain = bed.gain * catVol;
    if (name !== currentBedName) {
      currentBedName = name;
      room.type = bed.type;
      room.frequency.setTargetAtTime(bed.hz, ctx.currentTime, .4);
    }
    if (Math.abs(targetGain - currentBedGain) > 0.0005) {
      currentBedGain = targetGain;
      level.gain.setTargetAtTime(targetGain, ctx.currentTime, .3);
    }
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
    master.gain.setTargetAtTime(volume, ctx.currentTime, .18);
  }

  function clampVol(v, fallback = .7) {
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
  }

  function configure(prefs = {}) {
    cancelActivation();
    enabled = prefs.audio === true;
    if (!enabled) return suspend();
    volume = clampVol(prefs.volume, .25);
    volAmbience = clampVol(prefs.volAmbience, .7);
    volWeather = clampVol(prefs.volWeather, .7);
    volEffects = clampVol(prefs.volEffects, .7);
    volPet = clampVol(prefs.volPet, .7);
    effects = prefs.effects !== false;
    ambience = ['rain', 'night', 'auto'].includes(prefs.ambience) ? prefs.ambience : 'office';
    if (!ctx && !initialize()) return;
    if (!effects || !volume) stopEffects();
    wake();
    if (ambience !== 'auto' || !currentBedName) mix({});
  }

  // Short independently filtered slices of the same buffer. Ended sources release
  // their filter/envelope chain; pending bursts are cancelled on hide or mute.
  function burst(hz, duration, gain, delay = 0) {
    if (!ctx || !noise || gain <= 0.0002 || playing.size >= MAX_CONCURRENT) return;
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

  function playCatMeow() {
    if (!enabled || !ctx || asleep || ctx.state !== 'running' || !volume || volPet <= 0.001) return;
    if (!due('cat_meow', 1.6)) return;
    const g = 0.085 * volPet;
    if (typeof ctx.createOscillator === 'function') {
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const env = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.exponentialRampToValueAtTime(840, now + 0.08);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.28);
        filt.type = 'bandpass';
        filt.frequency.value = 1100;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(g, now + 0.04);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
        osc.connect(filt);
        filt.connect(env);
        env.connect(master);
        playing.add(osc);
        osc.onended = () => {
          playing.delete(osc);
          osc.disconnect(); filt.disconnect(); env.disconnect();
        };
        osc.start(now);
        osc.stop(now + 0.31);
        return;
      } catch { /* fallback below */ }
    }
    burst(760, 0.22, g);
  }

  function playInteract() {
    if (!enabled || !ctx || asleep || ctx.state !== 'running' || !volume || !effects || volEffects <= 0.001) return;
    if (!due('interact', 0.12)) return;
    burst(1650, 0.032, 0.05 * volEffects);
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
    if (volEffects > 0.001) {
      for (const ch of characters) {
        if (ch.animState === 'walk' && due('step', .4)) {
          burst(190, .14, .22 * volEffects);
        } else if (ch.animState === 'working' && ch.status === 'working' && due('keys', .85)) {
          burst(1450, .042, .085 * volEffects);
          burst(950, .055, .07 * volEffects, .065 + Math.random() * .09);
        } else if ((ch.animState === 'sitting_down' || ch.animState === 'standing_up') && due('chair', 2)) {
          burst(350, .32, .12 * volEffects);
        } else if (ch.animState === 'idle' && ch.idlePlan?.activityType === 'make_coffee' && due('steam', 6)) {
          burst(3200, .85, .045 * volEffects);
        }
      }
    }
    // Rare quiet cat purr/meow when pet is active & awake (never spams).
    if (volPet > 0.001 && typeof OfficePet !== 'undefined') {
      const cat = OfficePet.getEntity?.();
      if (cat && cat.state !== 'sleep' && due('pet_ambient', 46)) {
        playCatMeow();
      }
    }
  }

  return { configure, update, suspend, playCatMeow, playInteract };
})();
