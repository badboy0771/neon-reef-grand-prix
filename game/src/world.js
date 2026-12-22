// The race itself, with no drawing and no browser in it: the spline circuit, eight karts
// with arcade drift physics, AI rivals on a racing line, item boxes and their five items,
// boost pads, a sandy shortcut, lap timing with sector checkpoints, and the podium order.
// updateRace() advances one fixed step and queues named events for sound and banners.
import {
  BOOST_PAD_FRACTIONS, ITEM_RESPAWN_SECONDS, ITEM_ROW_FRACTIONS, KART, RACERS, RACE,
  TRACK_POINTS, TRACK_WIDTH, WORLD,
} from './config.js';
import { pickWeighted, randRange } from './random.js';

export const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
export const lerp = (a, b, t) => a + (b - a) * t;

/** Wrap an angle to [-PI, PI]. */
export function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/** Seconds as m:ss.mmm, the way the HUD and the results table print race times. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(3).padStart(6, '0')}`;
}

/** 1 -> "1st", 2 -> "2nd", 3 -> "3rd", the rest -> "nth". */
export function ordinal(place) {
  return place + (place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th');
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Build the circuit: 560 samples of the closed spline, each with arc length, tangent and
 * normal, plus the sandy shortcut (the chord that saves the most road without skipping a
 * checkpoint sector) and the sharpest corner, which the drift screenshot uses.
 */
export function createTrack() {
  const points = TRACK_POINTS;
  const perSegment = 40;
  const samples = [];
  for (let i = 0; i < points.length; i += 1) {
    const p0 = points[(i - 1 + points.length) % points.length];
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const p3 = points[(i + 2) % points.length];
    for (let j = 0; j < perSegment; j += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / perSegment);
      samples.push({ x, y, s: 0, tx: 1, ty: 0, nx: 0, ny: 1 });
    }
  }
  let length = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const here = samples[i];
    const next = samples[(i + 1) % samples.length];
    here.s = length;
    length += Math.hypot(next.x - here.x, next.y - here.y);
  }
  for (let i = 0; i < samples.length; i += 1) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const next = samples[(i + 1) % samples.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const norm = Math.hypot(dx, dy) || 1;
    samples[i].tx = dx / norm;
    samples[i].ty = dy / norm;
    samples[i].nx = -samples[i].ty;
    samples[i].ny = samples[i].tx;
  }
  const sectorLength = length / RACE.sectorsPerLap;
  let shortcut = null;
  let bestSaving = 0;
  const span = 38;
  for (let i = 0; i < samples.length; i += 1) {
    const a = samples[i];
    const b = samples[(i + span) % samples.length];
    const chord = Math.hypot(b.x - a.x, b.y - a.y);
    const arc = (b.s - a.s + length) % length;
    const sectorsSkipped = Math.floor((a.s + arc) / sectorLength) - Math.floor(a.s / sectorLength);
    if (chord < 190 || chord > 560 || sectorsSkipped > 1) continue;
    if (arc - chord > bestSaving) {
      bestSaving = arc - chord;
      shortcut = { ax: a.x, ay: a.y, bx: b.x, by: b.y, fromS: a.s, toS: b.s };
    }
  }
  let cornerS = 0;
  let sharpest = 0;
  for (let i = 0; i < samples.length; i += 4) {
    const a = samples[i];
    const b = samples[(i + 26) % samples.length];
    const turn = Math.abs(wrapAngle(Math.atan2(b.ty, b.tx) - Math.atan2(a.ty, a.tx)));
    if (turn > sharpest) {
      sharpest = turn;
      cornerS = a.s;
    }
  }
  const tires = [];
  for (let i = 0; i < samples.length; i += 22) {
    const a = samples[i];
    const b = samples[(i + 20) % samples.length];
    const cross = a.tx * b.ty - a.ty * b.tx;
    if (Math.abs(cross) < 0.34) continue;
    const side = cross > 0 ? -1 : 1;
    tires.push({
      x: a.x + a.nx * side * (TRACK_WIDTH / 2 + 36),
      y: a.y + a.ny * side * (TRACK_WIDTH / 2 + 36),
      r: 27,
    });
  }
  return { samples, length, width: TRACK_WIDTH, shortcut, cornerS, tires };
}

/** The point `s` along the lap (wrapping), shifted `lateral` across the road. */
export function trackPointAt(track, s, lateral = 0) {
  const wrapped = ((s % track.length) + track.length) % track.length;
  const samples = track.samples;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const segLength = ((b.s - a.s + track.length) % track.length) || 1;
  const t = clamp((wrapped - a.s) / segLength, 0, 1);
  const x = lerp(a.x, b.x, t);
  const y = lerp(a.y, b.y, t);
  const tx = lerp(a.tx, b.tx, t);
  const ty = lerp(a.ty, b.ty, t);
  const norm = Math.hypot(tx, ty) || 1;
  const ux = tx / norm;
  const uy = ty / norm;
  return {
    x: x - uy * lateral,
    y: y + ux * lateral,
    tx: ux,
    ty: uy,
    nx: -uy,
    ny: ux,
    angle: Math.atan2(uy, ux),
    s: wrapped,
  };
}

/** Nearest centreline sample to (x, y): its arc length, signed lateral offset and distance. */
export function nearestOnTrack(track, x, y) {
  let best = null;
  let bestDist2 = Infinity;
  for (const sample of track.samples) {
    const dx = x - sample.x;
    const dy = y - sample.y;
    const dist2 = dx * dx + dy * dy;
    if (dist2 < bestDist2) {
      bestDist2 = dist2;
      best = sample;
    }
  }
  const dx = x - best.x;
  const dy = y - best.y;
  return {
    s: best.s,
    lateral: dx * best.nx + dy * best.ny,
    distance: Math.sqrt(bestDist2),
    angle: Math.atan2(best.ty, best.tx),
    tx: best.tx,
    ty: best.ty,
  };
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / ((dx * dx + dy * dy) || 1), 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/** Which surface a kart is on: 'road', 'sand' (the shortcut), 'grass' or 'water'. */
export function surfaceAt(track, x, y, centreDistance) {
  if (centreDistance <= track.width / 2 + 6) return 'road';
  const cut = track.shortcut;
  if (cut && distanceToSegment(x, y, cut.ax, cut.ay, cut.bx, cut.by) < 58) return 'sand';
  const ex = (x - WORLD.width / 2) / (WORLD.width / 2 - 60);
  const ey = (y - WORLD.height / 2) / (WORLD.height / 2 - 50);
  if (ex * ex + ey * ey > 1) return 'water';
  return 'grass';
}

function makeKart(track, racer, id, gridSlot) {
  const row = Math.floor(gridSlot / 2);
  const lateral = gridSlot % 2 === 0 ? -58 : 58;
  const prog = -84 - row * 98 - (gridSlot % 2) * 26;
  const spot = trackPointAt(track, prog, lateral);
  return {
    id, gridSlot,
    name: racer.name, color: racer.color, accent: racer.accent, helmet: racer.helmet,
    skill: racer.skill, isPlayer: id === 0,
    x: spot.x, y: spot.y, angle: spot.angle, vx: 0, vy: 0, speed: 0,
    prog, s: spot.s, lateral, centreDistance: Math.abs(lateral), surface: 'road',
    lap: 1, sectorsDone: -1, lapStart: 0, lastLap: null, bestLap: null,
    item: null, itemTimer: 0, shieldT: 0, boostT: 0, spinT: 0,
    drifting: false, driftCharge: 0, wrongWay: false,
    finished: false, finishTime: null, place: gridSlot + 1,
    aiOffset: (id % 3 - 1) * 46, aiPhase: id * 1.7, wheelSpin: 0,
  };
}

/** A fresh race on the grid: you start fourth, item rows and boost pads laid out, title mode. */
export function createRace(random, seed = 1) {
  const track = createTrack();
  const gridOrder = [1, 2, 3, 0, 4, 5, 6, 7];
  const karts = RACERS.map((racer, id) => makeKart(track, racer, id, gridOrder.indexOf(id)));
  const boxes = [];
  for (const fraction of ITEM_ROW_FRACTIONS) {
    for (const lateral of [-64, 0, 64]) {
      const spot = trackPointAt(track, fraction * track.length, lateral);
      boxes.push({ x: spot.x, y: spot.y, s: spot.s, lateral, active: true, respawnT: 0, spin: random() * 6 });
    }
  }
  const pads = [];
  for (const fraction of BOOST_PAD_FRACTIONS) {
    for (const lateral of [-56, 56]) {
      const spot = trackPointAt(track, fraction * track.length, lateral);
      pads.push({ x: spot.x, y: spot.y, angle: spot.angle, lateral });
    }
  }
  const state = {
    track, karts, boxes, pads,
    slicks: [], rockets: [], particles: [],
    mode: 'title', t: 0, countdownT: 0, lastCount: 99, raceTime: 0,
    banner: null, events: [], results: null, seed,
    camera: { x: WORLD.width / 2, y: WORLD.height / 2 },
    playerPlace: 4, paused: false, muted: false,
  };
  state.player = karts[0];
  return state;
}

/** Put a kart at a race progress (laps included) and lateral offset; presets and respawn use it. */
export function placeKart(state, kart, prog, lateral, angleOffset = 0) {
  const spot = trackPointAt(state.track, prog, lateral);
  kart.x = spot.x;
  kart.y = spot.y;
  kart.angle = spot.angle + angleOffset;
  kart.prog = prog;
  kart.s = spot.s;
  kart.lateral = lateral;
  kart.centreDistance = Math.abs(lateral);
  kart.sectorsDone = Math.floor(prog / (state.track.length / RACE.sectorsPerLap));
  kart.lap = clamp(Math.floor(prog / state.track.length) + 1, 1, RACE.laps);
  kart.vx = 0;
  kart.vy = 0;
  kart.speed = 0;
  return kart;
}

/** Karts in race order: finishers by time, then everyone else by progress. */
export function standingsOf(state) {
  return [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.prog - a.prog;
  });
}

function refreshPlaces(state) {
  standingsOf(state).forEach((kart, index) => {
    kart.place = index + 1;
  });
  state.playerPlace = state.player.place;
}

export function setBanner(state, text, sub = '', seconds = 2.2) {
  state.banner = { text, sub, until: state.t + seconds };
}

/** Begin the 3-2-1 countdown from the grid. */
export function startCountdown(state) {
  state.mode = 'countdown';
  state.countdownT = RACE.countdownSeconds;
  state.lastCount = 99;
  state.raceTime = 0;
  state.results = null;
  const grid = trackPointAt(state.track, -120, 0);
  state.camera.x = grid.x;
  state.camera.y = grid.y;
}

function spawnParticles(state, x, y, count, options) {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = randRange(Math.random, options.speed[0], options.speed[1]);
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * speed + (options.vx || 0),
      vy: Math.sin(angle) * speed + (options.vy || 0),
      life: 0,
      maxLife: randRange(Math.random, options.life[0], options.life[1]),
      size: randRange(Math.random, options.size[0], options.size[1]),
      color: options.colors[i % options.colors.length],
      kind: options.kind,
      spin: randRange(Math.random, -6, 6),
      angle: Math.random() * Math.PI,
    });
  }
  if (state.particles.length > 700) state.particles.splice(0, state.particles.length - 700);
}

/** Confetti over the finish line, for the podium frame and a real win alike. */
export function burstConfetti(state, x, y, count = 160) {
  spawnParticles(state, x, y, count, {
    speed: [60, 420], life: [1.2, 2.6], size: [4, 9], kind: 'confetti',
    colors: ['#ff5a6e', '#ffcf3f', '#2ec4e6', '#2ee6a8', '#b388ff', '#ffffff'],
    vy: -140,
  });
}

/**
 * The item roulette: leaders draw defence, the back of the field draws comebacks,
 * so a rocket or a storm is how eighth place gets back into the race.
 */
export function rollItem(state, kart) {
  if (kart.place <= 2) {
    return pickWeighted(Math.random, [['turbo', 4], ['shield', 4], ['slick', 3], ['rocket', 1]]);
  }
  if (kart.place <= 5) {
    return pickWeighted(Math.random, [['turbo', 3], ['shield', 2], ['slick', 2], ['rocket', 3], ['storm', 1]]);
  }
  return pickWeighted(Math.random, [['turbo', 3], ['rocket', 4], ['storm', 3], ['shield', 1]]);
}

function applyHit(state, victim, spinSeconds, source) {
  if (victim.finished || victim.spinT > 0.4) return;
  if (victim.shieldT > 0) {
    victim.shieldT = 0;
    spawnParticles(state, victim.x, victim.y, 14, {
      speed: [80, 240], life: [0.3, 0.7], size: [3, 6], kind: 'spark', colors: ['#2ec4e6', '#ffffff'],
    });
    if (victim.isPlayer || source?.isPlayer) state.events.push('shield-block');
    return;
  }
  victim.spinT = spinSeconds;
  victim.boostT = 0;
  victim.driftCharge = 0;
  spawnParticles(state, victim.x, victim.y - 10, 10, {
    speed: [40, 130], life: [0.5, 1], size: [4, 7], kind: 'star', colors: ['#ffcf3f', '#ffffff'],
  });
  if (victim.isPlayer || source?.isPlayer) state.events.push('hit');
}

/** Fire the held item: turbo, aegis shell, kelp slick, seeker rocket or storm surge. */
export function useItem(state, kart) {
  if (!kart.item || state.mode !== 'race') return false;
  const item = kart.item;
  kart.item = null;
  if (item === 'turbo') {
    kart.boostT = Math.max(kart.boostT, 2.2);
    if (kart.isPlayer) state.events.push('boost');
  } else if (item === 'shield') {
    kart.shieldT = 9;
    if (kart.isPlayer) state.events.push('shield');
  } else if (item === 'slick') {
    state.slicks.push({
      x: kart.x - Math.cos(kart.angle) * 52,
      y: kart.y - Math.sin(kart.angle) * 52,
      owner: kart.id, age: 0, life: 26,
    });
    if (kart.isPlayer) state.events.push('slick');
  } else if (item === 'rocket') {
    const ahead = state.karts
      .filter((other) => other !== kart && !other.finished && other.prog > kart.prog)
      .sort((a, b) => a.prog - b.prog)[0];
    state.rockets.push({
      x: kart.x + Math.cos(kart.angle) * 44,
      y: kart.y + Math.sin(kart.angle) * 44,
      angle: kart.angle, owner: kart.id, targetId: ahead ? ahead.id : -1, life: 7,
    });
    if (kart.isPlayer) state.events.push('rocket');
  } else if (item === 'storm') {
    for (const other of state.karts) {
      if (other === kart || other.prog <= kart.prog) continue;
      spawnParticles(state, other.x, other.y - 30, 8, {
        speed: [30, 160], life: [0.25, 0.6], size: [3, 6], kind: 'spark', colors: ['#b388ff', '#ffffff'],
      });
      applyHit(state, other, 0.85, kart);
    }
    state.events.push('storm');
  }
  return true;
}

/** Back to the centreline where you left it: the R key, after a swim or a spin into the palms. */
export function respawnKart(state, kart) {
  const near = nearestOnTrack(state.track, kart.x, kart.y);
  const lapBase = Math.floor(Math.max(kart.prog, 0) / state.track.length) * state.track.length;
  placeKart(state, kart, lapBase + near.s, 0);
  kart.spinT = 0;
  if (kart.isPlayer) state.events.push('respawn');
}

function aiControls(state, kart) {
  const track = state.track;
  const lookahead = 112 + Math.abs(kart.speed) * 0.3;
  let lateral = kart.aiOffset + Math.sin(state.t * 0.35 + kart.aiPhase) * 22;
  for (const slick of state.slicks) {
    const dx = slick.x - kart.x;
    const dy = slick.y - kart.y;
    const ahead = dx * Math.cos(kart.angle) + dy * Math.sin(kart.angle);
    const side = -dx * Math.sin(kart.angle) + dy * Math.cos(kart.angle);
    if (ahead > 20 && ahead < 170 && Math.abs(side) < 60) lateral += side > 0 ? -86 : 86;
  }
  lateral = clamp(lateral, -track.width / 2 + 34, track.width / 2 - 34);
  const target = trackPointAt(track, kart.s + lookahead, lateral);
  const wanted = Math.atan2(target.y - kart.y, target.x - kart.x);
  const diff = wrapAngle(wanted - kart.angle);
  const here = trackPointAt(track, kart.s + 70, 0);
  const there = trackPointAt(track, kart.s + 330, 0);
  const bend = Math.abs(wrapAngle(there.angle - here.angle));
  const gap = state.player.prog - kart.prog;
  const rubberBand = kart.isPlayer ? 1 : clamp(1 + gap / 9500, 0.94, 1.07);
  const topSpeed = KART.topSpeed * kart.skill * rubberBand * clamp(1.18 - bend * 0.34, 0.52, 1);
  return {
    steer: clamp(diff * 2.4, -1, 1),
    throttle: kart.speed < topSpeed,
    brake: kart.speed > topSpeed + 72 && Math.abs(diff) > 0.35,
    drift: Math.abs(diff) > 0.42 && kart.speed > 300 && bend > 0.5,
    topSpeed,
  };
}

function driveKart(state, kart, controls, dt) {
  const fx = Math.cos(kart.angle);
  const fy = Math.sin(kart.angle);
  let forward = kart.vx * fx + kart.vy * fy;
  let sideways = -kart.vx * fy + kart.vy * fx;
  const wasDrifting = kart.drifting;

  if (kart.spinT > 0) {
    kart.spinT -= dt;
    kart.angle += 8.5 * dt;
    forward *= Math.exp(-2.6 * dt);
    kart.drifting = false;
  } else {
    const speedFactor = clamp(Math.abs(forward) / 190, 0, 1);
    kart.drifting = controls.drift && Math.abs(controls.steer) > 0.25 && forward > 215;
    const rate = kart.drifting ? KART.driftSteerRate : KART.steerRate;
    kart.angle += controls.steer * rate * speedFactor * Math.sign(forward || 1) * dt;
    if (kart.drifting) {
      kart.driftCharge += dt;
      if (Math.random() < 0.85) {
        spawnParticles(state, kart.x - fx * 22, kart.y - fy * 22, 2, {
          speed: [20, 90], life: [0.4, 0.9], size: [7, 15], kind: 'smoke',
          colors: ['rgba(255,255,255,0.75)', 'rgba(203,213,225,0.7)'],
          vx: -kart.vx * 0.25, vy: -kart.vy * 0.25,
        });
      }
      if (kart.driftCharge > KART.driftChargeForBoost && Math.random() < 0.7) {
        spawnParticles(state, kart.x - fx * 26, kart.y - fy * 26, 2, {
          speed: [60, 180], life: [0.2, 0.45], size: [3, 6], kind: 'spark',
          colors: ['#38bdf8', '#ffcf3f'],
        });
      }
    } else if (wasDrifting && kart.driftCharge >= KART.driftChargeForBoost) {
      kart.boostT = Math.max(kart.boostT, 0.55 + Math.min(kart.driftCharge, 1.4) * 0.45);
      kart.driftCharge = 0;
      if (kart.isPlayer) state.events.push('drift-boost');
    } else if (!kart.drifting) {
      kart.driftCharge = 0;
    }

    let cap = controls.topSpeed || KART.topSpeed;
    if (kart.boostT > 0) cap = KART.boostSpeed;
    if (kart.surface === 'grass') cap = Math.min(cap, KART.offroadSpeed);
    if (kart.surface === 'sand') cap = Math.min(cap, KART.sandSpeed);
    if (kart.surface === 'water') cap = Math.min(cap, 132);
    if (controls.throttle) {
      forward += (kart.boostT > 0 ? KART.acceleration * 1.5 : KART.acceleration) * dt;
    }
    if (controls.brake) forward -= KART.brakeDeceleration * dt;
    if (!controls.throttle && !controls.brake) forward *= Math.exp(-0.55 * dt);
    if (kart.surface === 'grass' || kart.surface === 'water') forward *= Math.exp(-1.15 * dt);
    forward = clamp(forward, -KART.reverseSpeed, Math.max(cap, forward * Math.exp(-1.8 * dt)));
    if (forward > cap) forward = Math.max(cap, forward - 300 * dt);
  }

  const grip = kart.drifting ? KART.driftGrip : KART.grip;
  sideways *= Math.exp(-grip * dt);
  const nfx = Math.cos(kart.angle);
  const nfy = Math.sin(kart.angle);
  kart.vx = nfx * forward - nfy * sideways;
  kart.vy = nfy * forward + nfx * sideways;
  kart.x = clamp(kart.x + kart.vx * dt, 36, WORLD.width - 36);
  kart.y = clamp(kart.y + kart.vy * dt, 36, WORLD.height - 36);
  kart.speed = forward;
  kart.wheelSpin += forward * dt * 0.09;
  if (kart.boostT > 0) {
    kart.boostT -= dt;
    spawnParticles(state, kart.x - nfx * 34, kart.y - nfy * 34, 2, {
      speed: [30, 90], life: [0.18, 0.4], size: [6, 13], kind: 'flame',
      colors: ['#38bdf8', '#ff8a2a', '#ffcf3f'], vx: -kart.vx * 0.55, vy: -kart.vy * 0.55,
    });
  }
  if (kart.shieldT > 0) kart.shieldT -= dt;
}

function updateProgress(state, kart) {
  const track = state.track;
  const near = nearestOnTrack(track, kart.x, kart.y);
  const delta = wrapAngle(((near.s - kart.s) / track.length) * Math.PI * 2) / (Math.PI * 2) * track.length;
  if (Math.abs(delta) < 320) kart.prog += delta;
  kart.s = near.s;
  kart.lateral = near.lateral;
  kart.centreDistance = near.distance;
  kart.surface = surfaceAt(track, kart.x, kart.y, near.distance);
  kart.wrongWay = kart.speed > 90 && (Math.cos(kart.angle) * near.tx + Math.sin(kart.angle) * near.ty) < -0.35;

  const sector = Math.floor(near.s / (track.length / RACE.sectorsPerLap)) % RACE.sectorsPerLap;
  const expected = ((kart.sectorsDone + 1) % RACE.sectorsPerLap + RACE.sectorsPerLap) % RACE.sectorsPerLap;
  if (sector === expected && kart.prog > -track.length / 2) kart.sectorsDone += 1;

  const lapByProgress = clamp(Math.floor(kart.prog / track.length) + 1, 1, RACE.laps);
  const lapBySectors = clamp(Math.floor(Math.max(kart.sectorsDone, 0) / RACE.sectorsPerLap) + 1, 1, RACE.laps);
  const newLap = Math.min(lapByProgress, lapBySectors);
  if (newLap > kart.lap && state.mode === 'race') {
    const lapTime = state.raceTime - kart.lapStart;
    if (lapTime > 5) {
      kart.lastLap = lapTime;
      kart.bestLap = kart.bestLap === null ? lapTime : Math.min(kart.bestLap, lapTime);
    }
    kart.lapStart = state.raceTime;
    if (kart.isPlayer) {
      setBanner(state, newLap === RACE.laps ? 'FINAL LAP!' : `LAP ${newLap}`, `last lap ${formatTime(lapTime)}`, 2.4);
      state.events.push('lap');
    }
  }
  kart.lap = newLap;

  if (!kart.finished && kart.prog >= RACE.laps * track.length && kart.sectorsDone >= RACE.laps * RACE.sectorsPerLap - 1) {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    const lapTime = state.raceTime - kart.lapStart;
    kart.lastLap = lapTime;
    kart.bestLap = kart.bestLap === null ? lapTime : Math.min(kart.bestLap, lapTime);
    if (kart.isPlayer) finishRace(state);
  }
}

function finishRace(state) {
  state.mode = 'finished';
  refreshPlaces(state);
  state.results = standingsOf(state).map((kart) => ({
    kart,
    time: kart.finished
      ? kart.finishTime
      : state.raceTime + Math.max(0, RACE.laps * state.track.length - kart.prog) / 385,
  }));
  burstConfetti(state, state.player.x, state.player.y - 40, 190);
  setBanner(state, `${ordinal(state.player.place).toUpperCase()} PLACE!`, `race time ${formatTime(state.raceTime)}`, 4);
  state.events.push('finish');
}

function updatePickupsAndHazards(state, dt) {
  for (const box of state.boxes) {
    if (!box.active) {
      box.respawnT -= dt;
      if (box.respawnT <= 0) box.active = true;
      continue;
    }
    for (const kart of state.karts) {
      if (kart.item || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < 46) {
        box.active = false;
        box.respawnT = ITEM_RESPAWN_SECONDS;
        kart.item = rollItem(state, kart);
        kart.itemTimer = randRange(Math.random, 1.2, 4.2);
        spawnParticles(state, box.x, box.y, 12, {
          speed: [60, 200], life: [0.3, 0.7], size: [3, 6], kind: 'spark',
          colors: ['#ffcf3f', '#2ec4e6', '#ffffff'],
        });
        if (kart.isPlayer) state.events.push('pickup');
        break;
      }
    }
  }
  for (const kart of state.karts) {
    for (const pad of state.pads) {
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 54 && kart.boostT < 0.3 && kart.spinT <= 0) {
        kart.boostT = 0.9;
        if (kart.isPlayer) state.events.push('boost-pad');
      }
    }
  }
  for (let i = state.slicks.length - 1; i >= 0; i -= 1) {
    const slick = state.slicks[i];
    slick.age += dt;
    if (slick.age > slick.life) {
      state.slicks.splice(i, 1);
      continue;
    }
    for (const kart of state.karts) {
      if (kart.id === slick.owner && slick.age < 1.4) continue;
      if (Math.hypot(kart.x - slick.x, kart.y - slick.y) < 40) {
        state.slicks.splice(i, 1);
        applyHit(state, kart, KART.spinSeconds, state.karts[slick.owner]);
        break;
      }
    }
  }
  for (let i = state.rockets.length - 1; i >= 0; i -= 1) {
    const rocket = state.rockets[i];
    rocket.life -= dt;
    const target = rocket.targetId >= 0 ? state.karts[rocket.targetId] : null;
    if (target && !target.finished) {
      const wanted = Math.atan2(target.y - rocket.y, target.x - rocket.x);
      rocket.angle += clamp(wrapAngle(wanted - rocket.angle), -2.6 * dt, 2.6 * dt);
    }
    rocket.x += Math.cos(rocket.angle) * 660 * dt;
    rocket.y += Math.sin(rocket.angle) * 660 * dt;
    spawnParticles(state, rocket.x, rocket.y, 1, {
      speed: [8, 40], life: [0.3, 0.6], size: [5, 10], kind: 'smoke', colors: ['rgba(255,255,255,0.8)'],
    });
    let dead = rocket.life <= 0;
    for (const kart of state.karts) {
      if (kart.id === rocket.owner) continue;
      if (Math.hypot(kart.x - rocket.x, kart.y - rocket.y) < 42) {
        applyHit(state, kart, KART.spinSeconds, state.karts[rocket.owner]);
        dead = true;
        break;
      }
    }
    if (dead) state.rockets.splice(i, 1);
  }
}

function collideKartsAndTires(state) {
  for (let i = 0; i < state.karts.length; i += 1) {
    const a = state.karts[i];
    for (let j = i + 1; j < state.karts.length; j += 1) {
      const b = state.karts[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist === 0 || dist >= KART.radius * 2) continue;
      const push = (KART.radius * 2 - dist) / 2;
      const ux = dx / dist;
      const uy = dy / dist;
      a.x -= ux * push;
      a.y -= uy * push;
      b.x += ux * push;
      b.y += uy * push;
      const closing = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
      if (closing > 0) {
        a.vx -= ux * closing * 0.72;
        a.vy -= uy * closing * 0.72;
        b.vx += ux * closing * 0.72;
        b.vy += uy * closing * 0.72;
        if ((a.isPlayer || b.isPlayer) && closing > 130) state.events.push('bump');
      }
    }
    for (const tire of state.track.tires) {
      const dx = a.x - tire.x;
      const dy = a.y - tire.y;
      const dist = Math.hypot(dx, dy);
      const minDist = KART.radius + tire.r - 6;
      if (dist === 0 || dist >= minDist) continue;
      a.x = tire.x + (dx / dist) * minDist;
      a.y = tire.y + (dy / dist) * minDist;
      a.vx *= 0.45;
      a.vy *= 0.45;
      if (a.isPlayer) state.events.push('bump');
    }
  }
}

function updateParticles(state, dt) {
  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const particle = state.particles[i];
    particle.life += dt;
    if (particle.life >= particle.maxLife) {
      state.particles.splice(i, 1);
      continue;
    }
    if (particle.kind === 'confetti') {
      particle.vy += 260 * dt;
      particle.vx *= Math.exp(-0.8 * dt);
      particle.angle += particle.spin * dt;
    } else {
      particle.vx *= Math.exp(-1.6 * dt);
      particle.vy *= Math.exp(-1.6 * dt);
      if (particle.kind === 'smoke') particle.size += 14 * dt;
    }
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
  }
}

function updateCamera(state, dt) {
  let targetX;
  let targetY;
  if (state.mode === 'title') {
    const spot = trackPointAt(state.track, (state.t * 130) % state.track.length, 0);
    targetX = spot.x;
    targetY = spot.y;
  } else if (state.mode === 'countdown') {
    const spot = trackPointAt(state.track, -110, 0);
    targetX = spot.x;
    targetY = spot.y;
  } else {
    targetX = state.player.x + state.player.vx * 0.34;
    targetY = state.player.y + state.player.vy * 0.34;
  }
  const blend = state.mode === 'title' ? 1 : 1 - Math.exp(-4.2 * dt);
  state.camera.x = lerp(state.camera.x, targetX, blend);
  state.camera.y = lerp(state.camera.y, targetY, blend);
  state.camera.x = clamp(state.camera.x, 520, WORLD.width - 520);
  state.camera.y = clamp(state.camera.y, 300, WORLD.height - 300);
}

/**
 * One fixed step of the whole race. `playerControls` is {steer, throttle, brake, drift}
 * from input.js; rivals drive themselves, use their items, and keep racing after you finish.
 */
export function updateRace(state, playerControls, dt) {
  state.t += dt;
  if (state.banner && state.t > state.banner.until) state.banner = null;
  updateParticles(state, dt);

  if (state.mode === 'title') {
    updateCamera(state, dt);
    return;
  }
  if (state.mode === 'countdown') {
    state.countdownT -= dt;
    const count = Math.ceil(state.countdownT - 0.4);
    if (count !== state.lastCount && count >= 1 && count <= 3) {
      state.lastCount = count;
      state.events.push('count');
    }
    if (playerControls.throttle && Math.random() < 0.5) {
      spawnParticles(state, state.player.x - Math.cos(state.player.angle) * 34, state.player.y - Math.sin(state.player.angle) * 34, 1, {
        speed: [16, 60], life: [0.3, 0.7], size: [6, 12], kind: 'smoke', colors: ['rgba(255,255,255,0.7)'],
      });
    }
    if (state.countdownT <= 0.4) {
      state.mode = 'race';
      state.raceTime = 0;
      for (const kart of state.karts) kart.lapStart = 0;
      setBanner(state, 'GO!', 'three laps — first across the line wins', 1.6);
      state.events.push('go');
    }
    updateCamera(state, dt);
    return;
  }

  if (state.mode === 'race') state.raceTime += dt;
  for (const kart of state.karts) {
    const controls = kart.isPlayer && state.mode === 'race' ? playerControls : aiControls(state, kart);
    driveKart(state, kart, controls, dt);
    updateProgress(state, kart);
    if (!kart.isPlayer && kart.item && state.mode === 'race') {
      kart.itemTimer -= dt;
      if (kart.itemTimer <= 0) useItem(state, kart);
    }
    // A rival beached on a tire stack or in the shallows rejoins the road instead of
    // sitting out the race: a second and a half at a standstill is a marshal's push.
    if (!kart.isPlayer && state.mode === 'race' && state.raceTime > 2 && Math.abs(kart.speed) < 26) {
      kart.stuckT = (kart.stuckT || 0) + dt;
      if (kart.stuckT > 1.5) {
        respawnKart(state, kart);
        kart.stuckT = 0;
      }
    } else {
      kart.stuckT = 0;
    }
  }
  collideKartsAndTires(state);
  updatePickupsAndHazards(state, dt);
  refreshPlaces(state);
  updateCamera(state, dt);
}
