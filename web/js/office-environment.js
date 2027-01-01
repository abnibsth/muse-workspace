// Waktu dinding lokal, terpisah dari tema antarmuka dan jam simulasi karakter.
const OfficeEnvironment = (() => {
  const key = 'mw_office_environment_v1';
  const defaults = {
    time: 'auto', custom: '13:00', weather: 'clear', lighting: true, lampsEnabled: true, nightIntensity: 1,
    windows: true, furniture: true, shadows: true, animation: true, scale: 1.3, speed: 1,
    names: true, follow: false, autonomous: true, audio: false, volume: .25,
    volAmbience: .7, volWeather: .7, volEffects: .7, volPet: .7,
    effects: true, ambience: 'office', quality: 'balanced',
    petEnabled: true, petName: 'Mochi', petColor: 'ginger', petActivity: 1,
  };
  const phases = [
    [0, 'Night'], [300, 'Sunrise'], [420, 'Morning'], [660, 'Daylight'],
    [900, 'Afternoon'], [1020, 'Golden Hour'], [1110, 'Evening'], [1320, 'Night'],
  ];
  const previews = { sunrise: 360, morning: 540, daylight: 780, afternoon: 960, golden: 1050, evening: 1170, night: 120 };
  const options = {
    time: ['auto', 'custom', ...Object.keys(previews)],
    weather: ['clear', 'cloudy', 'rain', 'storm', 'fog', 'auto'],
    ambience: ['office', 'rain', 'night', 'auto'], quality: ['low', 'balanced', 'high'],
    petColor: ['ginger', 'tuxedo', 'cream', 'ash'],
  };
  const limits = {
    scale: [.7, 1.8], speed: [.4, 2], volume: [0, 1],
    volAmbience: [0, 1], volWeather: [0, 1], volEffects: [0, 1], volPet: [0, 1],
    nightIntensity: [.4, 1.4], petActivity: [.4, 2],
  };
  function validate(input, base) {
    const result = { ...base };
    for (const name of Object.keys(defaults)) {
      const value = input?.[name];
      if (typeof value !== typeof defaults[name]) continue;
      if (options[name] && !options[name].includes(value)) continue;
      if (name === 'custom' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) continue;
      if (name === 'petName') {
        const clean = value.trim().slice(0, 24);
        if (clean) result[name] = clean;
        continue;
      }
      if (limits[name] && !(value >= limits[name][0] && value <= limits[name][1])) continue;
      result[name] = value;
    }
    return result;
  }
  let prefs = { ...defaults };
  try {
    prefs = validate(JSON.parse(localStorage.getItem(key) || '{}'), defaults);
    const legacy = localStorage.getItem('mw_office_autonomous');
    if (legacy != null) prefs.autonomous = legacy !== 'off';
  } catch { /* Profil privat atau preferensi rusak: pakai nilai aman. */ }

  // Menit, gelap, kehangatan, sinar matahari, lampu, RGB langit.
  // Titik ujung kembar membuat malam kontinu melewati tengah malam.
  const stops = [
    [0, 1, .02, 0, 1, 22, 32, 59],
    [265, 1, .02, 0, 1, 22, 32, 59],
    [310, .72, .32, .09, .86, 144, 126, 150],
    [360, .29, .78, .55, .46, 255, 194, 151],
    [420, .08, .21, .78, .09, 187, 219, 238],
    [540, .035, .04, .9, .02, 153, 213, 248],
    [660, 0, 0, 1, 0, 151, 211, 250],
    [900, 0, 0, 1, 0, 151, 211, 250],
    [960, .075, .28, .82, .03, 223, 214, 190],
    [1020, .16, .55, .67, .12, 255, 196, 151],
    [1050, .26, 1, .54, .37, 255, 157, 107],
    [1080, .43, .83, .3, .64, 234, 134, 143],
    [1110, .62, .31, .06, .88, 105, 99, 142],
    [1170, .8, .11, 0, 1, 47, 62, 99],
    [1320, .98, .03, 0, 1, 25, 36, 64],
    [1440, 1, .02, 0, 1, 22, 32, 59],
  ];
  function sample(minutes) {
    const i = stops.findIndex(row => row[0] > minutes);
    const a = stops[i - 1], b = stops[i];
    const t = (minutes - a[0]) / (b[0] - a[0]);
    const smooth = t * t * (3 - 2 * t);
    const [, darkness, warmth, sun, lamps, ...sky] = a.map((v, k) => v + (b[k] - v) * smooth);
    return { darkness, warmth, sun, lamps, sky: sky.map(Math.round) };
  }
  function simulatedWeather(date) {
    // Satu interval 90 menit, konsisten sesudah reload; tidak meminta lokasi.
    const slot = Math.floor(date.getTime() / 5400000);
    const choices = ['clear', 'cloudy', 'rain', 'storm', 'rain', 'cloudy', 'clear', 'fog', 'clear', 'cloudy', 'clear'];
    return choices[((slot % choices.length) + choices.length) % choices.length];
  }
  let animated, still;
  function sync(date = new Date()) {
    const [h, m] = prefs.custom.split(':').map(Number);
    const minutes = prefs.time === 'custom' ? h * 60 + m : previews[prefs.time] ??
      (date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60);
    const phase = phases.filter(([start]) => minutes >= start).pop()[1];
    const weather = prefs.weather === 'auto' ? simulatedWeather(date) : prefs.weather;
    animated = { prefs, phase, minutes, weather, motion: prefs.animation, ...sample(prefs.lighting ? minutes : 780) };
    still = { ...animated, motion: false };
  }
  const listeners = new Set();
  function set(patch) {
    const previous = prefs;
    prefs = validate(patch, prefs);
    if (Object.keys(defaults).every(k => previous[k] === prefs[k])) return;
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
      localStorage.setItem('mw_office_autonomous', prefs.autonomous ? 'on' : 'off');
    } catch { /* Tetap berfungsi di memori ketika penyimpanan diblokir. */ }
    sync();
    for (const fn of listeners) fn(prefs, previous);
  }
  sync();
  return { get prefs() { return prefs; }, set, sync, frame: motion => motion ? animated : still,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
})();
