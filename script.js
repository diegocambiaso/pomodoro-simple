'use strict';

(() => {
  const DEFAULT_MINUTES = {
    focus: 25,
    break: 5,
  };
  const MIN_MINUTES = 1;
  const MAX_MINUTES = 90;

  const MODES = {
    focus: {
      label: 'Enfoque',
      themeColor: '#c8553d',
    },
    break: {
      label: 'Descanso',
      themeColor: '#2f856b',
      finishedMessage: '¡Descanso terminado! Listo para otra sesión de enfoque.',
    },
  };

  const STORAGE_KEY = 'pomodoro_sessions_today_v1';
  const SETTINGS_STORAGE_KEY = 'pomodoro_durations_v1';
  const RING_RADIUS = 116;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const MAX_VISIBLE_DOTS = 8;

  const appEl = document.querySelector('.app');
  const themeColorMetaEl = document.querySelector('meta[name="theme-color"]');
  const modeButtons = document.querySelectorAll('.mode-btn');
  const modeFocusTimeEl = document.getElementById('mode-focus-time');
  const modeBreakTimeEl = document.getElementById('mode-break-time');
  const timerWrapperEl = document.getElementById('timer-wrapper');
  const timerDisplayEl = document.getElementById('timer-display');
  const modeStatusEl = document.getElementById('mode-status');
  const progressCircleEl = document.getElementById('progress-circle');
  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnReset = document.getElementById('btn-reset');
  const btnSound = document.getElementById('btn-sound');
  const btnSettings = document.getElementById('btn-settings');
  const settingsPanelEl = document.getElementById('settings-panel');
  const inputFocusMinutesEl = document.getElementById('input-focus-minutes');
  const inputBreakMinutesEl = document.getElementById('input-break-minutes');
  const settingsFeedbackEl = document.getElementById('settings-feedback');
  const btnSettingsDefaults = document.getElementById('btn-settings-defaults');
  const notificationBannerEl = document.getElementById('notification-banner');
  const notificationTextEl = document.getElementById('notification-text');
  const btnCloseNotification = document.getElementById('btn-close-notification');
  const sessionCountEl = document.getElementById('session-count');
  const sessionDotsEl = document.getElementById('session-dots');
  const btnResetSessions = document.getElementById('btn-reset-sessions');

  let durations = {
    focus: DEFAULT_MINUTES.focus,
    break: DEFAULT_MINUTES.break,
  };
  let currentMode = 'focus';
  let activeSessionDurationMs = durations[currentMode] * 60 * 1000;
  let remainingMs = activeSessionDurationMs;
  let endTime = null;
  let timerId = null;
  let isRunning = false;
  let isFinished = false;
  let soundEnabled = true;
  let audioCtx = null;
  let sessionsDate = getTodayLocalKey();
  let sessionsToday = 0;

  function isValidMinutesValue(value) {
    return typeof value === 'number' && Number.isInteger(value) && value >= MIN_MINUTES && value <= MAX_MINUTES;
  }

  function parseMinutesInput(rawValue) {
    const trimmed = String(rawValue ?? '').trim();
    if (!trimmed) {
      return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < MIN_MINUTES || parsed > MAX_MINUTES) {
      return null;
    }
    return parsed;
  }

  function loadDurations() {
    const fallback = {
      focus: DEFAULT_MINUTES.focus,
      break: DEFAULT_MINUTES.break,
    };
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) {
        return fallback;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return fallback;
      }
      return {
        focus: isValidMinutesValue(parsed.focus) ? parsed.focus : DEFAULT_MINUTES.focus,
        break: isValidMinutesValue(parsed.break) ? parsed.break : DEFAULT_MINUTES.break,
      };
    } catch {
      return fallback;
    }
  }

  function saveDurations(nextDurations) {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({
        focus: nextDurations.focus,
        break: nextDurations.break,
      }));
    } catch {
      // Ignorar si el almacenamiento está restringido o lleno
    }
  }

  function syncSettingsInputs() {
    inputFocusMinutesEl.value = String(durations.focus);
    inputBreakMinutesEl.value = String(durations.break);
  }

  function clearSettingsErrors() {
    inputFocusMinutesEl.classList.remove('is-invalid');
    inputBreakMinutesEl.classList.remove('is-invalid');
    inputFocusMinutesEl.removeAttribute('aria-invalid');
    inputBreakMinutesEl.removeAttribute('aria-invalid');
  }

  function showSettingsFeedback(message, isError = false) {
    settingsFeedbackEl.textContent = message;
    settingsFeedbackEl.classList.toggle('is-error', isError);
    settingsFeedbackEl.hidden = false;
  }

  function clearSettingsFeedback() {
    settingsFeedbackEl.textContent = '';
    settingsFeedbackEl.classList.remove('is-error');
    settingsFeedbackEl.hidden = true;
  }

  function renderModeDurations() {
    modeFocusTimeEl.textContent = `${durations.focus} min`;
    modeBreakTimeEl.textContent = `${durations.break} min`;
    syncSettingsInputs();
  }

  function getModeDurationMs(mode = currentMode) {
    return durations[mode] * 60 * 1000;
  }

  function getFinishedMessage(mode) {
    if (mode === 'focus') {
      const unit = durations.break === 1 ? 'minuto' : 'minutos';
      return `¡Sesión de enfoque completada! Tómate un descanso de ${durations.break} ${unit}.`;
    }
    return MODES.break.finishedMessage;
  }

  function getTodayLocalKey() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function loadSessionsToday() {
    const today = getTodayLocalKey();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return 0;
      }
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === today && Number.isInteger(parsed.count) && parsed.count >= 0) {
        return parsed.count;
      }
    } catch {
      return 0;
    }
    return 0;
  }

  function saveSessionsToday(count) {
    const payload = {
      date: getTodayLocalKey(),
      count,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignorar si el almacenamiento está restringido o lleno
    }
  }

  function renderSessionStats() {
    sessionCountEl.textContent = String(sessionsToday);
    btnResetSessions.disabled = sessionsToday === 0;
    sessionDotsEl.innerHTML = '';

    if (sessionsToday === 0) {
      for (let i = 0; i < 4; i += 1) {
        const dot = document.createElement('span');
        dot.className = 'stats__dot stats__dot--empty';
        sessionDotsEl.appendChild(dot);
      }
      return;
    }

    const visibleDots = Math.min(sessionsToday, MAX_VISIBLE_DOTS);
    for (let i = 0; i < visibleDots; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'stats__dot';
      sessionDotsEl.appendChild(dot);
    }

    if (sessionsToday > MAX_VISIBLE_DOTS) {
      const extra = document.createElement('span');
      extra.className = 'stats__extra';
      extra.textContent = `+${sessionsToday - MAX_VISIBLE_DOTS}`;
      sessionDotsEl.appendChild(extra);
    }
  }

  function incrementSessionsToday() {
    const today = getTodayLocalKey();
    if (today !== sessionsDate) {
      sessionsDate = today;
      sessionsToday = 0;
    }
    sessionsToday += 1;
    saveSessionsToday(sessionsToday);
    renderSessionStats();
  }

  function resetSessionsToday() {
    sessionsDate = getTodayLocalKey();
    sessionsToday = 0;
    saveSessionsToday(0);
    renderSessionStats();
  }

  function ensureAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      return null;
    }
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playGentleChime(mode) {
    if (!soundEnabled) {
      return;
    }
    const ctx = ensureAudioContext();
    if (!ctx) {
      return;
    }

    const notes = mode === 'focus'
      ? [523.25, 659.25, 783.99]
      : [783.99, 523.25];

    const startAt = ctx.currentTime + 0.02;

    notes.forEach((frequency, index) => {
      const noteStart = startAt + index * 0.22;
      const oscillator = ctx.createOscillator();
      const gainNode = ctx.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, noteStart);

      gainNode.gain.setValueAtTime(0.0001, noteStart);
      gainNode.gain.linearRampToValueAtTime(0.16, noteStart + 0.025);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.75);

      oscillator.connect(gainNode);
      gainNode.connect(ctx.destination);

      oscillator.start(noteStart);
      oscillator.stop(noteStart + 0.8);
    });
  }

  function formatTime(totalSeconds) {
    const safeSeconds = Math.max(0, totalSeconds);
    const minutes = Math.floor(safeSeconds / 60);
    const seconds = safeSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function showNotification(message) {
    notificationTextEl.textContent = message;
    notificationBannerEl.hidden = false;
  }

  function hideNotification() {
    notificationBannerEl.hidden = true;
    notificationTextEl.textContent = '';
    timerWrapperEl.classList.remove('is-finished');
  }

  function updateProgressRing() {
    const totalMs = activeSessionDurationMs;
    const ratio = totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
    const offset = RING_CIRCUMFERENCE * (1 - ratio);
    progressCircleEl.style.strokeDashoffset = String(offset);
  }

  function updateUI() {
    const totalMs = activeSessionDurationMs;
    const visibleSeconds = Math.ceil(remainingMs / 1000);
    const formatted = formatTime(visibleSeconds);
    const modeLabel = MODES[currentMode].label;
    const isPaused = !isRunning && !isFinished && remainingMs < totalMs && remainingMs > 0;

    timerDisplayEl.textContent = formatted;

    if (isFinished) {
      modeStatusEl.textContent = '¡Completado!';
      document.title = `00:00 · ¡${modeLabel} completado!`;
    } else if (isPaused) {
      modeStatusEl.textContent = 'En pausa';
      document.title = `${formatted} · En pausa (${modeLabel})`;
    } else {
      modeStatusEl.textContent = modeLabel;
      document.title = `${formatted} · ${modeLabel} — Pomodoro`;
    }

    btnStart.disabled = isRunning;
    btnPause.disabled = !isRunning;

    updateProgressRing();
  }

  function stopInterval() {
    if (timerId !== null) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function handleCompletion() {
    stopInterval();
    isRunning = false;
    isFinished = true;
    remainingMs = 0;
    endTime = null;

    if (currentMode === 'focus') {
      incrementSessionsToday();
    }

    timerWrapperEl.classList.add('is-finished');
    showNotification(getFinishedMessage(currentMode));
    playGentleChime(currentMode);
    updateUI();
  }

  function tick() {
    if (!isRunning || endTime === null) {
      return;
    }
    remainingMs = Math.max(0, endTime - Date.now());
    if (remainingMs === 0) {
      handleCompletion();
      return;
    }
    updateUI();
  }

  function startTimer() {
    if (isRunning) {
      return;
    }
    if (soundEnabled) {
      ensureAudioContext();
    }
    if (remainingMs <= 0) {
      activeSessionDurationMs = getModeDurationMs();
      remainingMs = activeSessionDurationMs;
    }
    isFinished = false;
    hideNotification();
    isRunning = true;
    endTime = Date.now() + remainingMs;
    timerId = setInterval(tick, 250);
    updateUI();
  }

  function pauseTimer() {
    if (!isRunning) {
      return;
    }
    remainingMs = Math.max(0, endTime - Date.now());
    stopInterval();
    isRunning = false;
    endTime = null;
    if (remainingMs === 0) {
      handleCompletion();
      return;
    }
    updateUI();
  }

  function resetTimer() {
    stopInterval();
    isRunning = false;
    isFinished = false;
    endTime = null;
    activeSessionDurationMs = getModeDurationMs();
    remainingMs = activeSessionDurationMs;
    hideNotification();
    updateUI();
  }

  function updateThemeColor() {
    if (themeColorMetaEl && MODES[currentMode]?.themeColor) {
      themeColorMetaEl.setAttribute('content', MODES[currentMode].themeColor);
    }
  }

  function registerServiceWorker() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    const register = () => {
      navigator.serviceWorker.register('./service-worker.js').catch(() => {
        // Ignorar errores de registro (por ejemplo, al abrir mediante file://)
      });
    };
    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register);
    }
  }

  function switchMode(newMode) {
    if (!MODES[newMode] || newMode === currentMode) {
      return;
    }
    stopInterval();
    isRunning = false;
    isFinished = false;
    endTime = null;
    currentMode = newMode;
    activeSessionDurationMs = getModeDurationMs();
    remainingMs = activeSessionDurationMs;
    appEl.dataset.mode = newMode;
    updateThemeColor();

    modeButtons.forEach((button) => {
      const isSelected = button.dataset.mode === newMode;
      button.setAttribute('aria-selected', String(isSelected));
    });

    hideNotification();
    updateUI();
  }

  function setSettingsPanelOpen(open) {
    settingsPanelEl.hidden = !open;
    btnSettings.setAttribute('aria-expanded', String(open));
    clearSettingsErrors();
    clearSettingsFeedback();
    syncSettingsInputs();
    if (open && typeof inputFocusMinutesEl.focus === 'function') {
      inputFocusMinutesEl.focus();
    }
  }

  function toggleSettingsPanel() {
    setSettingsPanelOpen(settingsPanelEl.hidden);
  }

  function applyDurations(nextFocus, nextBreak, reason = 'saved') {
    const prevCurrentDurationMs = getModeDurationMs(currentMode);
    durations = {
      focus: nextFocus,
      break: nextBreak,
    };
    saveDurations(durations);
    renderModeDurations();

    if (!isRunning) {
      const nextCurrentDurationMs = getModeDurationMs(currentMode);
      const shouldSyncTimer = nextCurrentDurationMs !== prevCurrentDurationMs
        || remainingMs === prevCurrentDurationMs
        || isFinished;

      if (shouldSyncTimer) {
        isFinished = false;
        activeSessionDurationMs = nextCurrentDurationMs;
        remainingMs = activeSessionDurationMs;
        hideNotification();
      }
      updateUI();

      if (reason === 'defaults') {
        showSettingsFeedback(`Duraciones restablecidas a ${DEFAULT_MINUTES.focus} y ${DEFAULT_MINUTES.break} min.`);
      } else {
        showSettingsFeedback('Duraciones guardadas.');
      }
      return;
    }

    showSettingsFeedback('Guardado. Se aplicará al reiniciar o iniciar la siguiente sesión.');
  }

  function handleSettingsSubmit(event) {
    event.preventDefault();
    clearSettingsErrors();

    const focusValue = parseMinutesInput(inputFocusMinutesEl.value);
    const breakValue = parseMinutesInput(inputBreakMinutesEl.value);

    let hasError = false;
    if (focusValue === null) {
      inputFocusMinutesEl.classList.add('is-invalid');
      inputFocusMinutesEl.setAttribute('aria-invalid', 'true');
      hasError = true;
    }
    if (breakValue === null) {
      inputBreakMinutesEl.classList.add('is-invalid');
      inputBreakMinutesEl.setAttribute('aria-invalid', 'true');
      hasError = true;
    }

    if (hasError) {
      showSettingsFeedback(`Ingresa minutos enteros entre ${MIN_MINUTES} y ${MAX_MINUTES}.`, true);
      return;
    }

    applyDurations(focusValue, breakValue, 'saved');
  }

  function handleSettingsDefaults() {
    clearSettingsErrors();
    inputFocusMinutesEl.value = String(DEFAULT_MINUTES.focus);
    inputBreakMinutesEl.value = String(DEFAULT_MINUTES.break);
    applyDurations(DEFAULT_MINUTES.focus, DEFAULT_MINUTES.break, 'defaults');
  }

  function handleSettingsKeydown(event) {
    if (event.key === 'Escape' && !settingsPanelEl.hidden) {
      setSettingsPanelOpen(false);
      if (typeof btnSettings.focus === 'function') {
        btnSettings.focus();
      }
    }
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    btnSound.setAttribute('aria-pressed', String(soundEnabled));
    const label = soundEnabled ? 'Silenciar sonido' : 'Activar sonido';
    btnSound.setAttribute('aria-label', label);
    btnSound.setAttribute('title', label);
    if (soundEnabled) {
      ensureAudioContext();
    }
  }

  function init() {
    progressCircleEl.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    progressCircleEl.style.strokeDashoffset = '0';

    durations = loadDurations();
    activeSessionDurationMs = getModeDurationMs();
    remainingMs = activeSessionDurationMs;
    renderModeDurations();

    sessionsDate = getTodayLocalKey();
    sessionsToday = loadSessionsToday();
    renderSessionStats();
    updateThemeColor();
    updateUI();

    modeButtons.forEach((button) => {
      button.addEventListener('click', () => {
        switchMode(button.dataset.mode);
      });
    });

    btnStart.addEventListener('click', startTimer);
    btnPause.addEventListener('click', pauseTimer);
    btnReset.addEventListener('click', resetTimer);
    btnSound.addEventListener('click', toggleSound);
    btnSettings.addEventListener('click', toggleSettingsPanel);
    settingsPanelEl.addEventListener('submit', handleSettingsSubmit);
    settingsPanelEl.addEventListener('keydown', handleSettingsKeydown);
    btnSettingsDefaults.addEventListener('click', handleSettingsDefaults);
    btnCloseNotification.addEventListener('click', hideNotification);
    btnResetSessions.addEventListener('click', resetSessionsToday);

    registerServiceWorker();
  }

  init();
})();
