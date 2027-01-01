// Satu sumber preferensi untuk Pengaturan dan menu cepat di Beranda.
const OfficeControls = (() => {
  const byId = id => document.getElementById(id);
  const available = () => typeof document !== 'undefined' && typeof document.getElementById === 'function'
    && typeof OfficeEnvironment !== 'undefined' && OfficeEnvironment?.prefs && typeof OfficeEnvironment.frame === 'function';
  const pad = n => String(n).padStart(2, '0');
  let fields = [];
  let initialized = false;

  function setIcon(el, name) {
    if (!el?.dataset || typeof icon !== 'function' || el.dataset.icon === name) return;
    el.dataset.icon = name;
    el.replaceChildren(icon(name));
  }

  function refresh() {
    if (!available()) return;
    const { prefs } = OfficeEnvironment;
    const frame = OfficeEnvironment.frame(false);
    const now = new Date();
    const time = byId('office-local-time');
    if (time) time.dateTime = time.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const phase = byId('office-phase');
    if (phase) phase.textContent = frame.phase;
    const night = ['Evening', 'Night'].includes(frame.phase);
    const twilight = ['Sunrise', 'Golden Hour'].includes(frame.phase);
    setIcon(byId('office-phase-icon'), night ? 'dark' : twilight ? 'twilight' : 'light');
    const conditions = byId('office-conditions');
    if (conditions?.parentElement?.querySelector) {
      const weather = conditions.parentElement.querySelector(`[value="${frame.weather}"]`);
      conditions.textContent = `${frame.phase} · ${weather?.textContent || frame.weather}`;
    }
    const sound = byId('office-sound');
    if (sound?.setAttribute) {
      sound.setAttribute('aria-pressed', String(prefs.audio));
      setIcon(sound, prefs.audio ? 'sound' : 'muted');
    }
    for (const field of fields) {
      const key = field.dataset.officePref;
      const value = prefs[key];
      if (key === 'custom') {
        field.parentElement.hidden = prefs.time !== 'custom';
        if (field === document.activeElement) continue;
      }
      if (field.type === 'checkbox') field.checked = value;
      else if (field.value !== String(value)) field.value = value;
      if (field.type === 'range') {
        const isPct = key === 'volume' || key === 'nightIntensity' || key.startsWith('vol');
        const text = isPct ? `${Math.round(value * 100)}%` : `${value}×`;
        if (field.nextElementSibling) field.nextElementSibling.textContent = text;
        field.setAttribute('aria-valuetext', text);
      }
    }
  }

  function change({ target }) {
    if (!target.value && target.type === 'time') {
      target.value = OfficeEnvironment.prefs.custom;
      return;
    }
    const value = target.type === 'checkbox' ? target.checked
      : target.type === 'range' ? target.valueAsNumber : target.value;
    OfficeEnvironment.set({ [target.dataset.officePref]: value });
  }

  function init() {
    if (initialized || !available() || !document.querySelectorAll) return;
    const menu = byId('office-environment-popover');
    const quick = byId('office-quick-fields');
    const clock = byId('office-clock');
    if (!menu?.addEventListener || !quick?.append || !clock?.addEventListener) return;
    initialized = true;
    // Salin label beserta kontrolnya tanpa menggandakan ID.
    for (const row of document.querySelectorAll('#office-environment [data-quick]')) {
      quick.append(row.cloneNode(true));
    }
    fields = document.querySelectorAll('[data-office-pref]');
    for (const field of fields) {
      field.addEventListener(field.type === 'range' ? 'input' : 'change', change);
    }
    byId('office-sound')?.addEventListener('click', () => OfficeEnvironment.set({ audio: !OfficeEnvironment.prefs.audio }));
    const openSettings = () => {
      menu.hidePopover?.();
      document.querySelector('nav [data-tab="pengaturan"]')?.click();
      byId('office-environment-title')?.focus({ preventScroll: true });
      byId('office-environment')?.scrollIntoView({ block: 'start' });
    };
    byId('office-open-settings')?.addEventListener('click', openSettings);
    if (!menu.showPopover) clock.addEventListener('click', openSettings);
    else clock.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu.matches(':popover-open')) event.stopPropagation();
    });
    // Escape menutup menu, bukan pilihan agen di belakangnya.
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') event.stopPropagation();
    });
    clock.hidden = false;
    refresh();
  }

  return { init, refresh };
})();
