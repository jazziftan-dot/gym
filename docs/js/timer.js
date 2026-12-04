// Pausentimer: Leiste über der Tab-Leiste, Ton und (wo möglich) Vibration am Ende.
//
// iOS-Eigenheiten:
// - Ton über Web Audio geht nur, wenn der AudioContext in einem Tipp-Ereignis entsperrt wurde
//   → primeAudio() beim Abhaken eines Satzes aufrufen.
// - Vibration (navigator.vibrate) unterstützt iOS nicht; auf Android funktioniert sie.
// - Bei gesperrtem Bildschirm läuft kein JavaScript → während der Pause bleibt der
//   Bildschirm an (Wake Lock), damit der Ton zur richtigen Zeit kommt.
// Die Restzeit wird immer aus dem Endzeitpunkt berechnet, nie heruntergezählt.

import { formatClock } from './format.js';

let el;
let endAt = 0;
let duration = 0;
let ticker = null;
let hideTimeout = null;
let wakeLock = null;
let audioContext = null;

/** Im Tipp-Ereignis aufrufen, damit der Ton später abgespielt werden darf (iOS) */
export function primeAudio() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    if (!audioContext) {
      // Kurzer Hinweiston: andere Audio-Wiedergabe (Musik) nur leiser machen statt stoppen
      if (navigator.audioSession) navigator.audioSession.type = 'transient';
      audioContext = new AudioCtx();
    }
    if (audioContext.state === 'suspended') audioContext.resume();
    // Stiller Ton entsperrt die Wiedergabe auf iOS
    const source = audioContext.createBufferSource();
    source.buffer = audioContext.createBuffer(1, 1, 22050);
    source.connect(audioContext.destination);
    source.start(0);
  } catch {
    // Ohne Ton geht es auch
  }
}

function beep() {
  if (!audioContext) return;
  try {
    const t0 = audioContext.currentTime + 0.02;
    [0, 0.28, 0.56].forEach((offset, i) => {
      const osc = audioContext.createOscillator();
      const gain = audioContext.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 2 ? 1320 : 880;
      gain.gain.setValueAtTime(0.0001, t0 + offset);
      gain.gain.exponentialRampToValueAtTime(0.5, t0 + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + (i === 2 ? 0.45 : 0.2));
      osc.connect(gain).connect(audioContext.destination);
      osc.start(t0 + offset);
      osc.stop(t0 + offset + 0.5);
    });
  } catch {
    // ignorieren
  }
}

async function requestWakeLock() {
  try {
    if (!wakeLock && navigator.wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    }
  } catch {
    wakeLock = null;
  }
}

function releaseWakeLock() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

function ensureElement() {
  if (el) return;
  el = document.createElement('div');
  el.className = 'rest-timer';
  el.setAttribute('role', 'timer');
  el.hidden = true;
  el.innerHTML = `
    <div class="rest-timer__progress"><span data-ref="bar"></span></div>
    <div class="rest-timer__row">
      <div class="rest-timer__info">
        <span class="rest-timer__label" data-ref="label">Pause</span>
        <span class="rest-timer__time" data-ref="time">0:00</span>
      </div>
      <button type="button" class="rest-timer__btn" data-delta="-15" aria-label="15 Sekunden weniger">−15</button>
      <button type="button" class="rest-timer__btn" data-delta="15" aria-label="15 Sekunden mehr">+15</button>
      <button type="button" class="rest-timer__btn rest-timer__btn--skip" data-action="skip">Weiter</button>
    </div>`;
  el.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (el.classList.contains('rest-timer--done')) {
      hide();
      return;
    }
    if (!button) return;
    if (button.dataset.action === 'skip') stopRestTimer();
    else adjust(Number(button.dataset.delta));
  });
  document.body.append(el);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ticker) {
      requestWakeLock(); // wird beim Verlassen der App automatisch freigegeben
      update();
    }
  });
}

function show() {
  el.hidden = false;
  document.body.classList.add('has-rest-timer');
}

function hide() {
  clearTimeout(hideTimeout);
  if (!el) return;
  el.hidden = true;
  el.classList.remove('rest-timer--done');
  document.body.classList.remove('has-rest-timer');
}

function update() {
  const remainingMs = endAt - Date.now();
  const remaining = Math.max(0, Math.ceil(remainingMs / 1000));
  el.querySelector('[data-ref="time"]').textContent = formatClock(remaining);
  el.querySelector('[data-ref="bar"]').style.transform = `scaleX(${duration ? Math.min(1, remaining / duration) : 0})`;
  if (remainingMs <= 0) finish(remainingMs);
}

function finish(remainingMs) {
  clearInterval(ticker);
  ticker = null;
  releaseWakeLock();
  // Nur piepsen, wenn das Ende gerade erst erreicht wurde (nicht nach langer Zeit im Hintergrund)
  if (remainingMs > -5000) {
    beep();
    navigator.vibrate?.([300, 150, 300]);
  }
  el.classList.add('rest-timer--done');
  el.querySelector('[data-ref="label"]').textContent = 'Pause vorbei';
  el.querySelector('[data-ref="time"]').textContent = 'Los geht’s!';
  hideTimeout = setTimeout(hide, 6000);
}

function adjust(deltaSeconds) {
  if (!ticker) return;
  endAt += deltaSeconds * 1000;
  duration = Math.max(1, duration + deltaSeconds);
  update();
}

/** Startet (oder startet neu) die Pause. seconds = 0 → nichts tun. */
export function startRestTimer(seconds) {
  if (!seconds) return;
  ensureElement();
  clearTimeout(hideTimeout);
  el.classList.remove('rest-timer--done');
  el.querySelector('[data-ref="label"]').textContent = 'Pause';
  duration = seconds;
  endAt = Date.now() + seconds * 1000;
  show();
  requestWakeLock();
  clearInterval(ticker);
  ticker = setInterval(update, 250);
  update();
}

export function stopRestTimer() {
  clearInterval(ticker);
  ticker = null;
  releaseWakeLock();
  hide();
}

export const isRestTimerRunning = () => Boolean(ticker);
