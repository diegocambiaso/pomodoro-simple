'use strict';

(() => {
  const MODES = {
    focus: {
      label: 'Enfoque',
      durationSeconds: 25 * 60,
      finishedMessage: '¡Sesión de enfoque completada! Tómate un descanso de 5 minutos.',
    },
    break: {
      label: 'Descanso',
      durationSeconds: 5 * 60,
      finishedMessage: '¡Descanso terminado! Listo para otra sesión de enfoque.',
    },
  };

  const STORAGE_KEY = 'pomodoro_sessions_today_v1';
  const RING_RADIUS = 116;
  const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
  const MAX_VISIBLE_DOTS = 8;

  const appEl = document.querySelector('.app');
  const modeButtons = document.querySelectorAll('.mode-btn');
  const timerWrapperEl = document.getElementById('timer-wrapper');
  const timerDisplayEl = document.getElementById('timer-display');
  const modeStatusEl = document.getElementById('mode-status');
  const progressCircleEl = document.getElementById('progress-circle');
  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnReset = document.getElementById('btn-reset');
  const btnSound = document.getElementById('btn-sound');
  const notificationBannerEl = document.getElementById('notification-banner');
  const notificationTextEl = document.getElementById('notification-text');
  const btnCloseNotification = document.getElementById('btn-close-notification');
  const sessionCountEl = document.getElementById('session-count');
  const sessionDotsEl = document.getElementById('session-dots');

  let currentMode = 'focus';
  let remainingMs = MODES[currentMode].durationSeconds * 1000;
  let endTime = null;
  let timerId = null;
  let isRunning = false;
  let isFinished = false;
  let soundEnabled = true;
  let audioCtx = null;
  let sessionsToday = 0;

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
    sessionsToday = loadSessionsToday() + 1;
    saveSessionsToday(sessionsToday);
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

  function getTotalDurationMs() {
    return MODES[currentMode].durationSeconds * 1000;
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
    const totalMs = getTotalDurationMs();
    const ratio = totalMs > 0 ? Math.max(0, Math.min(1, remainingMs / totalMs)) : 0;
    const offset = RING_CIRCUMFERENCE * (1 - ratio);
    progressCircleEl.style.strokeDashoffset = String(offset);
  }

  function updateUI() {
    const totalMs = getTotalDurationMs();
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
    showNotification(MODES[currentMode].finishedMessage);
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
      remainingMs = getTotalDurationMs();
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
    remainingMs = getTotalDurationMs();
    hideNotification();
    updateUI();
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
    remainingMs = getTotalDurationMs();
    appEl.dataset.mode = newMode;

    modeButtons.forEach((button) => {
      const isSelected = button.dataset.mode === newMode;
      button.setAttribute('aria-selected', String(isSelected));
    });

    hideNotification();
    updateUI();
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

    sessionsToday = loadSessionsToday();
    renderSessionStats();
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
    btnCloseNotification.addEventListener('click', hideNotification);
  }

  init();
})();
