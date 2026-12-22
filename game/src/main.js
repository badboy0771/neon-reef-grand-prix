// Boot and the one loop: Neon Reef Grand Prix. Input is read every frame, the race
// advances in fixed 1/60 s steps, and the renderer paints what is there. Modes run
// title -> countdown -> race -> finished (podium), with pause over any of them.
// All sound is synthesized with WebAudio: engine hum, countdown, items and fanfare.
//
// ?seed=N fixes the item scatter. ?shot=grid|race|drift|finish stages that scene,
// paints it twice and sets window.__shotReady, for the entry's screenshots.
import { BEST_LAP_KEY, STEP, VIEW } from './config.js';
import {
  ACTION_CONFIRM, ACTION_ITEM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESPAWN, createInput,
} from './input.js';
import { createRandom } from './random.js';
import { createRenderer } from './render.js';
import { applyShotPreset } from './shots.js';
import { createRace, ordinal, respawnKart, startCountdown, updateRace, useItem, wrapAngle } from './world.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261222;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
let state = createRace(createRandom(seed), seed);
const renderer = createRenderer(canvas, state.track);

/** Synthesized sound: one engine oscillator that follows speed, plus named one-shot cues. */
function createAudio() {
  let context = null;
  let engine = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') context.resume();
      return true;
    }
    try {
      context = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    engine = context.createOscillator();
    engine.type = 'sawtooth';
    engine.frequency.value = 62;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 640;
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engine.connect(filter).connect(engineGain).connect(context.destination);
    engine.start();
    return true;
  }

  function tone(frequency, seconds, type = 'sine', volume = 0.16, delay = 0, slideTo = null) {
    if (muted || !ensure()) return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds + 0.02);
  }

  return {
    unlock: ensure,
    setMuted(value) {
      muted = value;
      if (engineGain) engineGain.gain.value = 0;
    },
    engine(speedRatio, racing) {
      if (!context || muted) return;
      const target = racing ? 0.028 + speedRatio * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
      engine.frequency.setTargetAtTime(58 + speedRatio * 210, context.currentTime, 0.06);
    },
    cue(name) {
      if (name === 'count') tone(440, 0.16, 'square', 0.12);
      else if (name === 'go') tone(880, 0.42, 'square', 0.16);
      else if (name === 'pickup') [660, 880, 1320].forEach((f, i) => tone(f, 0.14, 'triangle', 0.15, i * 0.07));
      else if (name === 'boost' || name === 'drift-boost' || name === 'boost-pad') tone(320, 0.4, 'sawtooth', 0.1, 0, 980);
      else if (name === 'shield' || name === 'shield-block') tone(520, 0.3, 'sine', 0.16, 0, 780);
      else if (name === 'rocket') tone(900, 0.5, 'sawtooth', 0.09, 0, 240);
      else if (name === 'storm') [1400, 900, 1500, 700].forEach((f, i) => tone(f, 0.12, 'square', 0.1, i * 0.06));
      else if (name === 'hit' || name === 'bump') tone(150, 0.28, 'triangle', 0.22, 0, 70);
      else if (name === 'slick') tone(300, 0.22, 'sine', 0.12, 0, 160);
      else if (name === 'lap') [784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.15, i * 0.11));
      else if (name === 'respawn') tone(392, 0.2, 'triangle', 0.13, 0, 587);
      else if (name === 'finish') {
        [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.17, i * 0.16));
      }
    },
  };
}

function readBestLap() {
  try {
    const value = Number.parseFloat(window.localStorage.getItem(BEST_LAP_KEY) ?? '');
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBestLap(value) {
  try {
    window.localStorage.setItem(BEST_LAP_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  applyShotPreset(state, name);
  let painted = 0;
  function paint() {
    renderer.draw(state);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  let accumulator = 0;
  let last = performance.now();
  let storedBestLap = readBestLap();
  let announcedPlace = 0;

  function announce(message) {
    status.textContent = message;
  }

  function freshRace() {
    const muted = state.muted;
    state = createRace(createRandom(seed + Math.floor(Math.random() * 100000)), seed);
    state.muted = muted;
    if (storedBestLap !== null) state.player.bestLap = storedBestLap;
    announcedPlace = 0;
  }

  function beginCountdown() {
    freshRace();
    startCountdown(state);
    audio.unlock();
    announce('On the grid. Eight karts, three laps. Countdown starting.');
  }

  function handleActions() {
    const actions = input.takeActions();
    if (!actions) return;
    audio.unlock();
    if (actions & ACTION_MUTE) {
      state.muted = !state.muted;
      audio.setMuted(state.muted);
      announce(state.muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_PAUSE && (state.mode === 'race' || state.mode === 'countdown')) {
      state.paused = !state.paused;
      announce(state.paused ? 'Paused.' : 'Racing.');
      return;
    }
    if (state.paused) return;
    if ((actions & ACTION_CONFIRM) && (state.mode === 'title' || state.mode === 'finished')) {
      beginCountdown();
      return;
    }
    if (state.mode !== 'race') return;
    if (actions & ACTION_ITEM) useItem(state, state.player);
    if (actions & ACTION_RESPAWN) respawnKart(state, state.player);
  }

  function playerControls() {
    const controls = input.controls();
    // Holding the mouse steers toward the pointer and keeps the throttle open,
    // so the whole race is playable with the mouse alone.
    if (input.pointer.down && state.mode === 'race') {
      const screenX = state.player.x - state.camera.x + VIEW.width / 2;
      const screenY = state.player.y - state.camera.y + VIEW.height / 2;
      const wanted = Math.atan2(input.pointer.y - screenY, input.pointer.x - screenX);
      const diff = wrapAngle(wanted - state.player.angle);
      if (Math.abs(diff) > 0.08) controls.steer = Math.sign(diff);
      controls.throttle = true;
    }
    return controls;
  }

  function drainEvents() {
    for (const event of state.events) {
      audio.cue(event);
      if (event === 'go') announce('Go! Lap one of three.');
      else if (event === 'pickup') announce(`Item: ${state.player.item ?? 'ready'}. Press E or click to use it.`);
      else if (event === 'lap') announce(`Lap ${state.player.lap} of three, ${ordinal(state.player.place)}.`);
      else if (event === 'finish') {
        announce(`Finished ${ordinal(state.player.place)} of eight.`);
        if (state.player.bestLap !== null && (storedBestLap === null || state.player.bestLap < storedBestLap)) {
          storedBestLap = state.player.bestLap;
          saveBestLap(storedBestLap);
        }
      }
    }
    state.events.length = 0;
    if (state.mode === 'race' && state.player.place !== announcedPlace) {
      announcedPlace = state.player.place;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (!state.paused) {
      while (accumulator >= STEP) {
        updateRace(state, playerControls(), STEP);
        accumulator -= STEP;
      }
      drainEvents();
    } else {
      accumulator = 0;
    }
    audio.engine(Math.min(Math.abs(state.player.speed) / 660, 1), state.mode === 'race' && !state.paused);
    renderer.draw(state);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.mode === 'race') state.paused = true;
  });

  // A small handle for play-testing: the live state and the same verbs the keys use.
  window.__game = {
    get state() { return state; },
    start: beginCountdown,
    useItem: () => useItem(state, state.player),
    respawn: () => respawnKart(state, state.player),
  };

  announce('Neon Reef Grand Prix. Press Enter or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
