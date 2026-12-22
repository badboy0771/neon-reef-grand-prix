// The screenshot scenes behind ?shot=grid|race|drift|finish. Each stages a real race state
// directly — karts placed on the circuit at a chosen progress, items held, particles laid
// along the drift — so the frame is the game's own render, identical on every load, and
// never depends on how long a headless browser happened to run before the shutter.
import { createRandom, randRange } from './random.js';
import { burstConfetti, clamp, placeKart, setBanner, standingsOf, trackPointAt } from './world.js';

export const SHOT_NAMES = ['grid', 'race', 'drift', 'finish'];

function setKart(state, id, prog, lateral, speed, angleOffset = 0) {
  const kart = placeKart(state, state.karts[id], prog, lateral, angleOffset);
  kart.speed = speed;
  kart.vx = Math.cos(kart.angle) * speed;
  kart.vy = Math.sin(kart.angle) * speed;
  return kart;
}

function refreshPlaces(state) {
  standingsOf(state).forEach((kart, index) => {
    kart.place = index + 1;
  });
  state.playerPlace = state.player.place;
}

function cameraOn(state, x, y) {
  state.camera.x = clamp(x, 520, 2080);
  state.camera.y = clamp(y, 300, 1400);
}

function trail(state, kart, count, kind, colors, seed) {
  const random = createRandom(seed);
  for (let i = 0; i < count; i += 1) {
    const back = 34 + i * 13;
    state.particles.push({
      x: kart.x - Math.cos(kart.angle) * back + randRange(random, -13, 13),
      y: kart.y - Math.sin(kart.angle) * back + randRange(random, -13, 13),
      vx: 0, vy: 0, life: i / (count * 1.6), maxLife: 1,
      size: kind === 'smoke' ? 10 + i * 0.9 : randRange(random, 4, 9),
      color: colors[i % colors.length], kind, spin: 0, angle: random() * 3,
    });
  }
}

/** All eight karts on the painted grid, countdown lights lit, gantry and grandstand ahead. */
function stageGrid(state) {
  state.mode = 'countdown';
  state.countdownT = 2.35;
  state.t = 12.3;
  state.raceTime = 0;
  refreshPlaces(state);
  cameraOn(state, 730, 1175);
}

/** Lap two, third place, a seeker rocket in hand and the next item row dead ahead. */
function stageRace(state) {
  const length = state.track.length;
  const base = length + length * 0.4;
  state.mode = 'race';
  state.t = 21.4;
  state.raceTime = 21.42;
  setKart(state, 1, base + 285, -42, 398);
  setKart(state, 2, base + 148, 48, 392);
  const player = setKart(state, 0, base, -18, 405);
  player.item = 'rocket';
  player.bestLap = 14.82;
  player.lastLap = 14.82;
  setKart(state, 3, base - 118, 62, 388);
  setKart(state, 4, base - 236, -58, 380);
  setKart(state, 5, base - 372, 30, 372);
  setKart(state, 6, base - 520, -36, 364);
  setKart(state, 7, base - 688, 54, 356);
  state.karts[2].shieldT = 6;
  state.karts[3].item = 'slick';
  const slickSpot = trackPointAt(state.track, base - 74, -72);
  state.slicks.push({ x: slickSpot.x, y: slickSpot.y, owner: 3, age: 3, life: 26 });
  const rocketSpot = trackPointAt(state.track, base + 218, -6);
  state.rockets.push({
    x: rocketSpot.x, y: rocketSpot.y, angle: rocketSpot.angle, owner: 3, targetId: 1, life: 5,
  });
  trail(state, state.karts[3], 9, 'smoke', ['rgba(255,255,255,0.75)'], 31);
  refreshPlaces(state);
  cameraOn(state, player.x + player.vx * 0.3, player.y + player.vy * 0.3);
}

/** Final lap at the sharpest corner: full drift charge, sparks, smoke and a turbo in hand. */
function stageDrift(state) {
  const length = state.track.length;
  const base = length * 2 + length * 0.24;
  state.mode = 'race';
  state.t = 36.7;
  state.raceTime = 36.74;
  setKart(state, 1, base + 232, 44, 386);
  const player = setKart(state, 0, base, 26, 372, 0.58);
  player.item = 'turbo';
  player.drifting = true;
  player.driftCharge = 0.84;
  player.bestLap = 14.21;
  player.lastLap = 14.94;
  setKart(state, 2, base - 96, -64, 390, 0.3);
  setKart(state, 3, base - 248, 52, 378);
  setKart(state, 4, base - 410, -30, 368);
  setKart(state, 5, base - 575, 62, 360);
  setKart(state, 6, base - 745, -52, 352);
  setKart(state, 7, base - 930, 36, 344);
  state.karts[1].shieldT = 7;
  state.karts[2].boostT = 1.1;
  const slickSpot = trackPointAt(state.track, base + 128, -70);
  state.slicks.push({ x: slickSpot.x, y: slickSpot.y, owner: 1, age: 2, life: 26 });
  trail(state, player, 17, 'smoke', ['rgba(255,255,255,0.8)', 'rgba(203,213,225,0.75)'], 47);
  trail(state, player, 12, 'spark', ['#38bdf8', '#ffcf3f'], 53);
  trail(state, state.karts[2], 10, 'flame', ['#38bdf8', '#ff8a2a', '#ffcf3f'], 59);
  setBanner(state, 'FINAL LAP!', 'drift charged — release for the boost', 30);
  refreshPlaces(state);
  cameraOn(state, player.x + player.vx * 0.18, player.y + player.vy * 0.18);
}

/** Across the chequered line first: confetti, the field behind, and the podium table. */
function stageFinish(state) {
  const length = state.track.length;
  const line = length * 3;
  state.mode = 'finished';
  state.t = 46.8;
  state.raceTime = 46.83;
  const player = setKart(state, 0, line + 168, -34, 428);
  player.finished = true;
  player.finishTime = 46.83;
  player.bestLap = 14.12;
  player.lastLap = 14.47;
  player.boostT = 0.8;
  const gaps = [0.84, 1.57, 2.32, 3.11, 3.95, 4.8, 5.78];
  for (let id = 1; id < 8; id += 1) {
    const kart = setKart(state, id, line - 120 - id * 128, id % 2 ? 52 : -56, 396 - id * 7);
    kart.bestLap = 14.4 + id * 0.22;
  }
  refreshPlaces(state);
  state.results = standingsOf(state).map((kart, index) => ({
    kart,
    time: index === 0 ? 46.83 : 46.83 + gaps[index - 1],
  }));
  trail(state, player, 12, 'flame', ['#38bdf8', '#ff8a2a', '#ffcf3f'], 67);
  const start = trackPointAt(state.track, 0, 0);
  burstConfetti(state, start.x + 30, start.y - 30, 150);
  const random = createRandom(71);
  for (const particle of state.particles) {
    if (particle.kind !== 'confetti') continue;
    particle.x += randRange(random, -190, 230);
    particle.y += randRange(random, -190, 130);
    particle.life = random() * 0.7;
  }
  cameraOn(state, 990, 1225);
}

/** Stage the named screenshot scene on a fresh race state. */
export function applyShotPreset(state, name) {
  state.particles.length = 0;
  state.slicks.length = 0;
  state.rockets.length = 0;
  state.banner = null;
  if (name === 'race') stageRace(state);
  else if (name === 'drift') stageDrift(state);
  else if (name === 'finish') stageFinish(state);
  else stageGrid(state);
  return state;
}
