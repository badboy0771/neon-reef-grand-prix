// Drawing only: race state in, pixels out. The island and circuit are pre-rendered once
// to an offscreen canvas (water, sand, grass, kerbs, grandstand, palms), then each frame
// blits the camera window and draws the living layer: item boxes, slicks, rockets, eight
// distinct karts, particles, the start gantry, and a HUD with position, lap, item slot,
// speedometer, timing tower and minimap. Title, countdown, pause and podium live here too.
import { DISPLAY_FONT, FONT, ITEMS, PALETTE, RACE, VIEW, WORLD } from './config.js';
import { createRandom, randRange } from './random.js';
import { clamp, formatTime, nearestOnTrack, ordinal, standingsOf, trackPointAt } from './world.js';

/** The title screen's start button, in logical view coordinates, for mouse clicks. */
export const START_BUTTON = { x: 76, y: 528, width: 318, height: 66 };

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, width, height, radius = 16) {
  roundedRect(ctx, x, y, width, height, radius);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function label(ctx, text, x, y, size, color = PALETTE.text, align = 'left', display = false) {
  ctx.font = `${display ? '' : '700 '}${size}px ${display ? DISPLAY_FONT : FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function outlinedLabel(ctx, text, x, y, size, color, align = 'center') {
  ctx.font = `${size}px ${DISPLAY_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(4, size / 9);
  ctx.strokeStyle = 'rgba(6, 28, 42, 0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function islandBlob(ctx, inset, wobble, seed) {
  const random = createRandom(seed);
  const bumps = Array.from({ length: 26 }, () => 1 + (random() - 0.5) * wobble);
  ctx.beginPath();
  for (let i = 0; i <= 104; i += 1) {
    const angle = (i / 104) * Math.PI * 2;
    const bump = bumps[Math.floor(i / 4) % bumps.length];
    const x = WORLD.width / 2 + Math.cos(angle) * (WORLD.width / 2 - inset) * bump;
    const y = WORLD.height / 2 + Math.sin(angle) * (WORLD.height / 2 - inset * 0.82) * bump;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function trackPath(ctx, track, lateral = 0) {
  ctx.beginPath();
  track.samples.forEach((sample, index) => {
    const x = sample.x + sample.nx * lateral;
    const y = sample.y + sample.ny * lateral;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function drawPalm(ctx, x, y, scale, random) {
  ctx.strokeStyle = '#8a5a33';
  ctx.lineWidth = 7 * scale;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + 10 * scale, y - 26 * scale, x + 24 * scale, y - 44 * scale);
  ctx.stroke();
  const topX = x + 24 * scale;
  const topY = y - 44 * scale;
  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2 + random() * 0.4;
    ctx.strokeStyle = i % 2 ? '#1f9d55' : '#27b463';
    ctx.lineWidth = 6 * scale;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(
      topX + Math.cos(angle) * 30 * scale, topY + Math.sin(angle) * 18 * scale - 12 * scale,
      topX + Math.cos(angle) * 52 * scale, topY + Math.sin(angle) * 34 * scale + 8 * scale,
    );
    ctx.stroke();
  }
  ctx.fillStyle = '#6b4423';
  ctx.beginPath();
  ctx.arc(topX - 5 * scale, topY + 4 * scale, 6 * scale, 0, Math.PI * 2);
  ctx.arc(topX + 6 * scale, topY + 5 * scale, 5 * scale, 0, Math.PI * 2);
  ctx.fill();
}

function drawRoundTree(ctx, x, y, scale, random) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x + 8 * scale, y + 10 * scale, 34 * scale, 14 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7c4a26';
  ctx.fillRect(x - 4 * scale, y - 8 * scale, 8 * scale, 24 * scale);
  const greens = ['#1e7d46', '#27a35c', '#35bd6d'];
  for (let i = 0; i < 6; i += 1) {
    ctx.fillStyle = greens[i % greens.length];
    ctx.beginPath();
    ctx.arc(
      x + randRange(random, -24, 24) * scale,
      y - randRange(random, 8, 42) * scale,
      randRange(random, 17, 30) * scale, 0, Math.PI * 2,
    );
    ctx.fill();
  }
}

function drawGrandstand(ctx) {
  const x = 760;
  const y = 1406;
  const width = 430;
  const height = 118;
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundedRect(ctx, x + 8, y + 12, width, height, 14);
  ctx.fill();
  roundedRect(ctx, x, y, width, height, 14);
  ctx.fillStyle = '#e8eef2';
  ctx.fill();
  const random = createRandom(777);
  const crowd = ['#ff5a6e', '#ffcf3f', '#2ec4e6', '#2ee6a8', '#b388ff', '#ffffff', '#ff8a2a'];
  for (let row = 0; row < 5; row += 1) {
    for (let seat = 0; seat < 34; seat += 1) {
      ctx.fillStyle = crowd[Math.floor(random() * crowd.length)];
      ctx.beginPath();
      ctx.arc(x + 22 + seat * 11.6 + random() * 4, y + 34 + row * 15, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#0b5e7a';
  roundedRect(ctx, x - 8, y - 26, width + 16, 40, 12);
  ctx.fill();
  label(ctx, 'NEON REEF GRAND PRIX', x + width / 2, y - 5, 25, '#ffffff', 'center', true);
  for (let i = 0; i < 9; i += 1) {
    const flagX = x + 18 + i * 50;
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(flagX, y - 26);
    ctx.lineTo(flagX, y - 66);
    ctx.stroke();
    ctx.fillStyle = crowd[i % crowd.length];
    ctx.beginPath();
    ctx.moveTo(flagX, y - 66);
    ctx.lineTo(flagX + 30, y - 58);
    ctx.lineTo(flagX, y - 49);
    ctx.closePath();
    ctx.fill();
  }
}

function drawLighthouse(ctx, x, y) {
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath();
  ctx.ellipse(x + 14, y + 52, 52, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i += 1) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#e23b3b';
    const topWidth = 30 - i * 2;
    const bottomWidth = 34 - i * 2;
    const topY = y + 44 - i * 24;
    ctx.beginPath();
    ctx.moveTo(x - bottomWidth / 2, topY);
    ctx.lineTo(x + bottomWidth / 2, topY);
    ctx.lineTo(x + topWidth / 2, topY - 24);
    ctx.lineTo(x - topWidth / 2, topY - 24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#173a5e';
  roundedRect(ctx, x - 17, y - 96, 34, 26, 6);
  ctx.fill();
  ctx.fillStyle = '#ffe66d';
  ctx.beginPath();
  ctx.arc(x, y - 83, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e23b3b';
  ctx.beginPath();
  ctx.moveTo(x - 22, y - 96);
  ctx.lineTo(x + 22, y - 96);
  ctx.lineTo(x, y - 122);
  ctx.closePath();
  ctx.fill();
}

function drawBoat(ctx, x, y, angle, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(-34, 0, 42, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(38, 0);
  ctx.quadraticCurveTo(10, 17, -34, 13);
  ctx.lineTo(-40, 0);
  ctx.lineTo(-34, -13);
  ctx.quadraticCurveTo(10, -17, 38, 0);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(2, 0);
  ctx.lineTo(-16, -30);
  ctx.lineTo(-16, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Pre-render the whole island once: water, beach, grass, circuit, kerbs, scenery. */
export function renderIsland(track) {
  const canvas = document.createElement('canvas');
  canvas.width = WORLD.width;
  canvas.height = WORLD.height;
  const ctx = canvas.getContext('2d');
  const random = createRandom(20261222);

  const water = ctx.createRadialGradient(1300, 850, 300, 1300, 850, 1650);
  water.addColorStop(0, PALETTE.shallow);
  water.addColorStop(0.55, PALETTE.water);
  water.addColorStop(1, PALETTE.deepWater);
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 130; i += 1) {
    const x = random() * WORLD.width;
    const y = random() * WORLD.height;
    const w = randRange(random, 26, 74);
    ctx.beginPath();
    ctx.arc(x, y, w, Math.PI * 1.12, Math.PI * 1.72);
    ctx.stroke();
  }
  drawBoat(ctx, 210, 210, 0.5, '#ff5a6e');
  drawBoat(ctx, 2380, 300, -0.7, '#ffcf3f');
  drawBoat(ctx, 240, 1500, 0.25, '#2ec4e6');
  drawBoat(ctx, 2350, 1480, 2.7, '#b388ff');

  islandBlob(ctx, 26, 0.045, 41);
  ctx.fillStyle = PALETTE.sand;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 7;
  ctx.stroke();
  islandBlob(ctx, 118, 0.05, 97);
  ctx.fillStyle = PALETTE.grass;
  ctx.fill();
  ctx.save();
  islandBlob(ctx, 118, 0.05, 97);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  for (let x = -400; x < WORLD.width + 400; x += 190) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.rotate(0.32);
    ctx.fillRect(0, -500, 92, WORLD.height + 1000);
    ctx.restore();
  }
  for (let i = 0; i < 90; i += 1) {
    ctx.fillStyle = i % 2 ? 'rgba(20,90,45,0.16)' : 'rgba(190,242,150,0.14)';
    ctx.beginPath();
    ctx.ellipse(random() * WORLD.width, random() * WORLD.height, randRange(random, 40, 130), randRange(random, 18, 52), random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // The sandy shortcut first, so the asphalt overlaps its mouths.
  const cut = track.shortcut;
  if (cut) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(120,82,30,0.35)';
    ctx.lineWidth = 118;
    ctx.beginPath();
    ctx.moveTo(cut.ax, cut.ay);
    ctx.lineTo(cut.bx, cut.by);
    ctx.stroke();
    ctx.strokeStyle = '#ecd29a';
    ctx.lineWidth = 104;
    ctx.beginPath();
    ctx.moveTo(cut.ax, cut.ay);
    ctx.lineTo(cut.bx, cut.by);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(146,104,44,0.55)';
    ctx.lineWidth = 5;
    ctx.setLineDash([18, 20]);
    ctx.beginPath();
    ctx.moveTo(cut.ax, cut.ay);
    ctx.lineTo(cut.bx, cut.by);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Kerbs, asphalt, edge lines and centre dashes.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  trackPath(ctx, track);
  ctx.strokeStyle = 'rgba(8,40,30,0.35)';
  ctx.lineWidth = track.width + 42;
  ctx.stroke();
  for (let i = 0; i < track.samples.length; i += 4) {
    const a = track.samples[i];
    const b = track.samples[(i + 4) % track.samples.length];
    ctx.strokeStyle = (i / 4) % 2 ? PALETTE.kerbRed : PALETTE.kerbWhite;
    ctx.lineWidth = track.width + 22;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  trackPath(ctx, track);
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = track.width;
  ctx.stroke();
  trackPath(ctx, track);
  ctx.strokeStyle = 'rgba(255,255,255,0.055)';
  ctx.lineWidth = track.width - 58;
  ctx.stroke();
  for (const side of [-1, 1]) {
    trackPath(ctx, track, side * (track.width / 2 - 8));
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 6;
  for (let i = 0; i < track.samples.length; i += 10) {
    const a = track.samples[i];
    const b = track.samples[(i + 5) % track.samples.length];
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let i = 0; i < 700; i += 1) {
    const spot = trackPointAt(track, random() * track.length, randRange(random, -track.width / 2 + 14, track.width / 2 - 14));
    ctx.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.13)';
    ctx.fillRect(spot.x, spot.y, 4, 3);
  }

  // Painted grid slots behind the line.
  for (let slot = 0; slot < RACE.racers; slot += 1) {
    const row = Math.floor(slot / 2);
    const lateral = slot % 2 === 0 ? -58 : 58;
    const spot = trackPointAt(track, -84 - row * 98 - (slot % 2) * 26, lateral);
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(spot.angle);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 4;
    ctx.strokeRect(-34, -27, 68, 54);
    ctx.restore();
  }

  // Chequered start / finish strip.
  const start = trackPointAt(track, 0, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  const cols = 8;
  const rows = 3;
  const cellW = track.width / cols;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      ctx.fillStyle = (row + col) % 2 ? '#111827' : '#ffffff';
      ctx.fillRect(-27 + row * 18, -track.width / 2 + col * cellW, 18, cellW);
    }
  }
  ctx.restore();

  // Tire stacks guarding the fast corners.
  for (const tire of track.tires) {
    for (let ring = 0; ring < 3; ring += 1) {
      ctx.fillStyle = ring % 2 ? '#f8fafc' : '#e23b3b';
      ctx.beginPath();
      ctx.arc(tire.x, tire.y, tire.r - ring * 7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(tire.x, tire.y, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scatter: palms, round trees, flowers and rocks, always clear of the road.
  let placed = 0;
  let guard = 0;
  while (placed < 150 && guard < 2400) {
    guard += 1;
    const x = randRange(random, 90, WORLD.width - 90);
    const y = randRange(random, 90, WORLD.height - 90);
    const near = nearestOnTrack(track, x, y);
    if (near.distance < track.width / 2 + 62) continue;
    if (cut && Math.hypot(x - (cut.ax + cut.bx) / 2, y - (cut.ay + cut.by) / 2) < 150) continue;
    const ex = (x - WORLD.width / 2) / (WORLD.width / 2 - 90);
    const ey = (y - WORLD.height / 2) / (WORLD.height / 2 - 80);
    if (ex * ex + ey * ey > 0.98) continue;
    const roll = random();
    if (roll < 0.42) drawPalm(ctx, x, y, randRange(random, 0.8, 1.25), random);
    else if (roll < 0.78) drawRoundTree(ctx, x, y, randRange(random, 0.8, 1.3), random);
    else if (roll < 0.9) {
      const petals = ['#ff5a6e', '#ffcf3f', '#ffffff', '#b388ff'];
      for (let i = 0; i < 9; i += 1) {
        ctx.fillStyle = petals[i % petals.length];
        ctx.beginPath();
        ctx.arc(x + randRange(random, -34, 34), y + randRange(random, -22, 22), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.ellipse(x, y, randRange(random, 18, 36), randRange(random, 12, 22), random() * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(x - 7, y - 6, 13, 7, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    placed += 1;
  }

  if (cut) {
    const signX = cut.ax + 74;
    const signY = cut.ay - 86;
    ctx.fillStyle = '#7c4a26';
    ctx.fillRect(signX - 4, signY, 8, 44);
    roundedRect(ctx, signX - 76, signY - 42, 152, 44, 9);
    ctx.fillStyle = '#173a5e';
    ctx.fill();
    ctx.strokeStyle = '#ffcf3f';
    ctx.lineWidth = 3;
    ctx.stroke();
    label(ctx, 'SHORTCUT →', signX, signY - 20, 21, '#ffcf3f', 'center', true);
  }

  drawGrandstand(ctx);
  drawLighthouse(ctx, 2335, 690);
  return canvas;
}

/** One kart, top-down: wheels, tapered body, side pods, spoiler, driver and helmet. */
export function drawKartShape(ctx, kart, x, y, angle, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath();
  ctx.ellipse(4, 9, 36, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#151a22';
  for (const [wx, wy] of [[22, -21], [22, 21], [-22, -22], [-22, 22]]) {
    roundedRect(ctx, wx - 11, wy - 7, 22, 14, 5);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(wx, wy, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#151a22';
  }
  ctx.fillStyle = kart.accent;
  roundedRect(ctx, -40, -25, 15, 50, 5);
  ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(42, 0);
  ctx.quadraticCurveTo(34, -17, 12, -19);
  ctx.lineTo(-24, -21);
  ctx.quadraticCurveTo(-36, -20, -36, -8);
  ctx.lineTo(-36, 8);
  ctx.quadraticCurveTo(-36, 20, -24, 21);
  ctx.lineTo(12, 19);
  ctx.quadraticCurveTo(34, 17, 42, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,25,40,0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.quadraticCurveTo(24, -8, 2, -8);
  ctx.lineTo(2, 8);
  ctx.quadraticCurveTo(24, 8, 40, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  roundedRect(ctx, 8, -15, 18, 6, 3);
  ctx.fill();
  ctx.fillStyle = '#1e293b';
  roundedRect(ctx, -24, -14, 27, 28, 8);
  ctx.fill();
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.arc(-8, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kart.helmet;
  ctx.beginPath();
  ctx.arc(-7, 0, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#10202e';
  ctx.beginPath();
  ctx.ellipse(-1, 0, 6, 8, 0, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-7, 0, 10.5, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();
  ctx.restore();
}

function drawItemBox(ctx, box, t) {
  const bob = Math.sin(t * 3.2 + box.spin) * 5;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(box.x, box.y + 20, 22, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(box.x, box.y + bob);
  ctx.rotate(Math.sin(t * 2 + box.spin) * 0.22);
  ctx.shadowColor = '#ffcf3f';
  ctx.shadowBlur = 22;
  const gradient = ctx.createLinearGradient(-24, -24, 24, 24);
  gradient.addColorStop(0, '#ffe66d');
  gradient.addColorStop(0.55, '#ffb02e');
  gradient.addColorStop(1, '#ff5a6e');
  roundedRect(ctx, -25, -25, 50, 50, 11);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(124,45,18,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-25, 0);
  ctx.lineTo(25, 0);
  ctx.moveTo(0, -25);
  ctx.lineTo(0, 25);
  ctx.stroke();
  label(ctx, '?', 0, 2, 38, '#ffffff', 'center', true);
  ctx.restore();
}

function drawBoostPad(ctx, pad, t) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.angle);
  const pulse = 0.75 + Math.sin(t * 6) * 0.25;
  roundedRect(ctx, -42, -34, 84, 68, 12);
  ctx.fillStyle = 'rgba(8,80,110,0.88)';
  ctx.fill();
  ctx.strokeStyle = `rgba(56,224,255,${pulse})`;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#7df3ff';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  for (const offset of [-22, 2, 26]) {
    ctx.beginPath();
    ctx.moveTo(offset - 12, -20);
    ctx.lineTo(offset + 8, 0);
    ctx.lineTo(offset - 12, 20);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGantry(ctx, track, t) {
  const start = trackPointAt(track, 0, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#173a5e';
    roundedRect(ctx, -11, side * (track.width / 2 + 18) - 13, 22, 26, 5);
    ctx.fill();
    ctx.fillStyle = '#ffcf3f';
    ctx.beginPath();
    ctx.arc(0, side * (track.width / 2 + 18), 8, 0, Math.PI * 2);
    ctx.fill();
  }
  const gradient = ctx.createLinearGradient(0, -track.width / 2, 0, track.width / 2);
  gradient.addColorStop(0, '#0b5e7a');
  gradient.addColorStop(0.5, '#12809f');
  gradient.addColorStop(1, '#0b5e7a');
  roundedRect(ctx, -27, -track.width / 2 - 16, 54, track.width + 32, 12);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = '#ffcf3f';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.save();
  ctx.rotate(Math.PI / 2);
  label(ctx, '★ NEON REEF GRAND PRIX ★', 0, 1, 27, '#ffffff', 'center', true);
  ctx.restore();
  const bunting = ['#ff5a6e', '#ffcf3f', '#2ec4e6', '#2ee6a8', '#b388ff'];
  for (let i = 0; i < 13; i += 1) {
    const y = -track.width / 2 + i * (track.width / 12);
    const sag = Math.sin((i / 12) * Math.PI) * 13 + Math.sin(t * 3 + i) * 2;
    ctx.fillStyle = bunting[i % bunting.length];
    ctx.beginPath();
    ctx.moveTo(29, y);
    ctx.lineTo(29 + sag + 16, y + 11);
    ctx.lineTo(29, y + 22);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawParticles(ctx, state, kinds) {
  for (const particle of state.particles) {
    if (!kinds.includes(particle.kind)) continue;
    const fade = 1 - particle.life / particle.maxLife;
    ctx.globalAlpha = clamp(fade, 0, 1) * (particle.kind === 'smoke' ? 0.55 : 0.95);
    ctx.fillStyle = particle.color;
    if (particle.kind === 'confetti') {
      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.angle);
      ctx.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
      ctx.restore();
    } else if (particle.kind === 'star') {
      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.life * 7);
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const radius = i % 2 ? particle.size * 0.45 : particle.size;
        const angle = (i / 10) * Math.PI * 2;
        if (i === 0) ctx.moveTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
        else ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size * (particle.kind === 'flame' ? fade : 1), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawWorld(ctx, state, island) {
  ctx.save();
  ctx.translate(VIEW.width / 2 - state.camera.x, VIEW.height / 2 - state.camera.y);
  ctx.drawImage(island, 0, 0);
  for (const slick of state.slicks) {
    ctx.fillStyle = 'rgba(24,38,18,0.88)';
    ctx.beginPath();
    ctx.ellipse(slick.x, slick.y, 34, 24, slick.age, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(163,230,53,0.5)';
    ctx.beginPath();
    ctx.ellipse(slick.x - 9, slick.y - 7, 15, 8, -0.5, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, 'KELP', slick.x, slick.y + 1, 12, '#d9f99d', 'center', true);
  }
  for (const pad of state.pads) drawBoostPad(ctx, pad, state.t);
  drawParticles(ctx, state, ['smoke', 'flame']);
  for (const box of state.boxes) if (box.active) drawItemBox(ctx, box, state.t);
  for (const rocket of state.rockets) {
    ctx.save();
    ctx.translate(rocket.x, rocket.y);
    ctx.rotate(rocket.angle);
    ctx.fillStyle = '#ff8a2a';
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(-42, -8);
    ctx.lineTo(-38, 0);
    ctx.lineTo(-42, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(0, 0, 27, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff5a6e';
    ctx.beginPath();
    ctx.moveTo(27, 0);
    ctx.lineTo(8, -11);
    ctx.lineTo(8, 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-18, -17, 12, 8);
    ctx.fillRect(-18, 9, 12, 8);
    ctx.restore();
  }
  const byY = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of byY) {
    if (kart.shieldT > 0) {
      ctx.fillStyle = 'rgba(56,189,248,0.22)';
      ctx.strokeStyle = 'rgba(125,243,255,0.95)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(kart.x, kart.y, 52 + Math.sin(state.t * 6 + kart.id) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    drawKartShape(ctx, kart, kart.x, kart.y, kart.angle, 1);
    const nameText = kart.isPlayer ? `YOU · ${ordinal(kart.place)}` : kart.name;
    const nameWidth = Math.max(58, nameText.length * 10 + 20);
    roundedRect(ctx, kart.x - nameWidth / 2, kart.y - 66, nameWidth, 24, 12);
    ctx.fillStyle = kart.isPlayer ? 'rgba(255,207,63,0.94)' : 'rgba(8,32,48,0.78)';
    ctx.fill();
    label(ctx, nameText, kart.x, kart.y - 53, 15,
      kart.isPlayer ? '#173a5e' : '#ffffff', 'center', true);
    if (kart.isPlayer && state.mode !== 'title') {
      const bounce = Math.sin(state.t * 5) * 4;
      ctx.fillStyle = '#ffcf3f';
      ctx.strokeStyle = '#173a5e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(kart.x - 13, kart.y - 94 + bounce);
      ctx.lineTo(kart.x + 13, kart.y - 94 + bounce);
      ctx.lineTo(kart.x, kart.y - 74 + bounce);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  drawGantry(ctx, state.track, state.t);
  drawParticles(ctx, state, ['spark', 'star', 'confetti']);
  ctx.restore();

  if (state.player.boostT > 0 && state.mode === 'race') {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i += 1) {
      const y = (i * 67 + state.t * 900) % VIEW.height;
      const x = i % 2 ? VIEW.width - 90 - (i * 37) % 160 : 40 + (i * 53) % 160;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (i % 2 ? 54 : -54), y + 16);
      ctx.stroke();
    }
  }
}

function drawMinimap(ctx, state, x, y, width, height, title = 'CIRCUIT') {
  panel(ctx, x, y, width, height, 14);
  label(ctx, title, x + 14, y + 19, 15, PALETTE.gold, 'left', true);
  const scale = Math.min((width - 28) / WORLD.width, (height - 48) / WORLD.height);
  const offsetX = x + (width - WORLD.width * scale) / 2;
  const offsetY = y + 34 + (height - 44 - WORLD.height * scale) / 2;
  const px = (wx) => offsetX + wx * scale;
  const py = (wy) => offsetY + wy * scale;
  const cut = state.track.shortcut;
  if (cut) {
    ctx.strokeStyle = '#ecd29a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(px(cut.ax), py(cut.ay));
    ctx.lineTo(px(cut.bx), py(cut.by));
    ctx.stroke();
  }
  ctx.beginPath();
  state.track.samples.forEach((sample, index) => {
    if (index === 0) ctx.moveTo(px(sample.x), py(sample.y));
    else ctx.lineTo(px(sample.x), py(sample.y));
  });
  ctx.closePath();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.stroke();
  const start = trackPointAt(state.track, 0, 0);
  ctx.fillStyle = '#ffcf3f';
  ctx.fillRect(px(start.x) - 3, py(start.y) - 8, 6, 16);
  for (const kart of state.karts) {
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.55)';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(px(kart.x), py(kart.y), kart.isPlayer ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawHud(ctx, state) {
  const player = state.player;
  panel(ctx, 18, 16, 222, 104, 16);
  label(ctx, 'POS', 36, 42, 18, PALETTE.muted, 'left', true);
  label(ctx, ordinal(player.place), 36, 84, 48, PALETTE.gold, 'left', true);
  label(ctx, `of ${RACE.racers}`, 122, 94, 16, PALETTE.muted, 'left');
  label(ctx, 'LAP', 168, 42, 18, PALETTE.muted, 'left', true);
  label(ctx, `${player.lap}/${RACE.laps}`, 164, 84, 38, '#ffffff', 'left', true);

  panel(ctx, 18, 132, 222, 196, 14);
  label(ctx, 'STANDINGS', 34, 150, 15, PALETTE.gold, 'left', true);
  standingsOf(state).forEach((kart, index) => {
    const rowY = 176 + index * 19;
    if (kart.isPlayer) {
      roundedRect(ctx, 27, rowY - 9, 178, 18, 8);
      ctx.fillStyle = 'rgba(255,207,63,0.28)';
      ctx.fill();
    }
    label(ctx, `${index + 1}`, 38, rowY, 15, '#ffffff', 'center', true);
    ctx.fillStyle = kart.color;
    roundedRect(ctx, 52, rowY - 6, 18, 12, 4);
    ctx.fill();
    label(ctx, kart.name, 78, rowY, 15, kart.isPlayer ? PALETTE.gold : '#ffffff', 'left', kart.isPlayer);
    label(ctx, kart.finished ? 'FIN' : `L${kart.lap}`, 224, rowY, 13, PALETTE.muted, 'right');
  });

  panel(ctx, VIEW.width / 2 - 148, 16, 296, 72, 16);
  label(ctx, 'TIME', VIEW.width / 2 - 128, 38, 15, PALETTE.muted, 'left', true);
  label(ctx, formatTime(state.raceTime), VIEW.width / 2 - 128, 66, 30, '#ffffff', 'left', true);
  label(ctx, 'BEST LAP', VIEW.width / 2 + 22, 38, 15, PALETTE.muted, 'left', true);
  label(ctx, player.bestLap === null ? '--:--.---' : formatTime(player.bestLap), VIEW.width / 2 + 22, 66, 24, PALETTE.gold, 'left', true);

  if (state.mode !== 'finished') drawMinimap(ctx, state, VIEW.width - 272, 16, 254, 184);

  panel(ctx, 18, VIEW.height - 118, 254, 100, 16);
  label(ctx, 'ITEM', 36, VIEW.height - 96, 15, PALETTE.muted, 'left', true);
  if (player.item) {
    const item = ITEMS[player.item];
    ctx.fillStyle = item.color;
    roundedRect(ctx, 36, VIEW.height - 82, 58, 52, 12);
    ctx.fill();
    label(ctx, item.icon, 65, VIEW.height - 55, 34, '#ffffff', 'center', true);
    label(ctx, item.label, 106, VIEW.height - 68, 18, '#ffffff', 'left', true);
    label(ctx, 'E or CLICK', 106, VIEW.height - 42, 15, PALETTE.gold, 'left', true);
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.setLineDash([7, 7]);
    roundedRect(ctx, 36, VIEW.height - 82, 58, 52, 12);
    ctx.stroke();
    ctx.setLineDash([]);
    label(ctx, '?', 65, VIEW.height - 55, 32, PALETTE.muted, 'center', true);
    label(ctx, 'grab a ?', 106, VIEW.height - 68, 18, '#ffffff', 'left', true);
    label(ctx, 'item box', 106, VIEW.height - 42, 15, PALETTE.muted, 'left');
  }

  if (state.mode !== 'finished') {
  const gaugeX = VIEW.width - 118;
  const gaugeY = VIEW.height - 92;
  panel(ctx, VIEW.width - 228, VIEW.height - 158, 210, 140, 16);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(gaugeX, gaugeY, 62, Math.PI * 0.78, Math.PI * 2.22);
  ctx.stroke();
  const speedRatio = clamp(Math.abs(player.speed) / 660, 0, 1);
  ctx.strokeStyle = player.boostT > 0 ? '#38bdf8' : '#ffcf3f';
  ctx.beginPath();
  ctx.arc(gaugeX, gaugeY, 62, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * speedRatio));
  ctx.stroke();
  label(ctx, `${Math.round(Math.abs(player.speed) * 0.34)}`, gaugeX, gaugeY - 6, 42, '#ffffff', 'center', true);
  label(ctx, 'km/h', gaugeX, gaugeY + 28, 16, PALETTE.muted, 'center', true);
  if (player.driftCharge > 0.05 || player.drifting) {
    label(ctx, 'DRIFT', VIEW.width - 208, VIEW.height - 38, 14, '#7df3ff', 'left', true);
    roundedRect(ctx, VIEW.width - 148, VIEW.height - 45, 112, 13, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    roundedRect(ctx, VIEW.width - 148, VIEW.height - 45, 112 * clamp(player.driftCharge / 0.9, 0, 1), 13, 7);
    ctx.fillStyle = player.driftCharge >= 0.5 ? '#38bdf8' : '#ffcf3f';
    ctx.fill();
  } else if (player.surface !== 'road') {
    label(ctx, player.surface === 'sand' ? 'SHORTCUT SAND' : player.surface === 'water' ? 'SWIMMING!' : 'OFF-ROAD', gaugeX, VIEW.height - 38, 15, '#ffb02e', 'center', true);
  }
  }

  if (player.wrongWay && state.mode === 'race' && Math.floor(state.t * 3) % 2 === 0) {
    outlinedLabel(ctx, 'WRONG WAY!', VIEW.width / 2, 150, 46, '#ff5a6e');
  }
  if (state.banner && state.mode !== 'finished') {
    outlinedLabel(ctx, state.banner.text, VIEW.width / 2, 142, 60, state.banner.text === 'GO!' ? '#2ee6a8' : PALETTE.gold);
    if (state.banner.sub) outlinedLabel(ctx, state.banner.sub, VIEW.width / 2, 186, 24, '#ffffff');
  }
  label(ctx, state.muted ? 'M · sound off' : 'M · sound on', VIEW.width / 2, VIEW.height - 22, 14, 'rgba(255,255,255,0.75)', 'center');
}

function drawCountdown(ctx, state) {
  const count = clamp(Math.ceil(state.countdownT - 0.4), 1, 3);
  panel(ctx, VIEW.width / 2 - 190, 104, 380, 158, 24);
  label(ctx, 'ON THE GRID — 8 KARTS', VIEW.width / 2, 132, 19, PALETTE.gold, 'center', true);
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = i < 4 - count ? '#ff3b30' : 'rgba(255,255,255,0.22)';
    ctx.shadowColor = '#ff3b30';
    ctx.shadowBlur = i < 4 - count ? 24 : 0;
    ctx.beginPath();
    ctx.arc(VIEW.width / 2 - 118 + i * 62, 190, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  outlinedLabel(ctx, `${count}`, VIEW.width / 2 + 118, 192, 76, '#ffffff');
  label(ctx, 'hold W to rev · release on GO', VIEW.width / 2, 240, 17, PALETTE.muted, 'center');
}

function drawTitle(ctx, state) {
  const shade = ctx.createLinearGradient(0, 0, 760, 0);
  shade.addColorStop(0, 'rgba(4,30,48,0.92)');
  shade.addColorStop(0.78, 'rgba(4,30,48,0.78)');
  shade.addColorStop(1, 'rgba(4,30,48,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 780, VIEW.height);
  label(ctx, '8 KARTS · 3 LAPS · 1 ISLAND', 76, 72, 19, '#7df3ff', 'left', true);
  outlinedLabel(ctx, 'NEON REEF', 72, 138, 76, '#ffcf3f', 'left');
  outlinedLabel(ctx, 'GRAND PRIX', 72, 212, 76, '#ffffff', 'left');
  label(ctx, 'Drift the hairpin, steal the sandy shortcut,', 78, 274, 23, PALETTE.muted, 'left');
  label(ctx, 'and let a seeker rocket argue with first place.', 78, 304, 23, PALETTE.muted, 'left');
  const controls = [
    ['W A S D / arrows', 'drive'],
    ['Shift / Space', 'drift — release for a boost'],
    ['E / mouse click', 'use your item'],
    ['Hold mouse', 'steer toward the pointer'],
    ['R respawn · P pause · M mute', ''],
  ];
  controls.forEach(([keys, what], index) => {
    const y = 356 + index * 34;
    label(ctx, keys, 78, y, 19, '#ffffff', 'left', true);
    label(ctx, what, 330, y, 19, PALETTE.muted, 'left');
  });
  state.karts.forEach((kart, index) => {
    drawKartShape(ctx, kart, 108 + index * 62, 502, -0.12, 0.72);
  });
  const pulse = 1 + Math.sin(state.t * 4) * 0.015;
  ctx.save();
  ctx.translate(START_BUTTON.x + START_BUTTON.width / 2, START_BUTTON.y + START_BUTTON.height / 2);
  ctx.scale(pulse, pulse);
  roundedRect(ctx, -START_BUTTON.width / 2, -START_BUTTON.height / 2, START_BUTTON.width, START_BUTTON.height, 18);
  const gradient = ctx.createLinearGradient(-160, 0, 160, 0);
  gradient.addColorStop(0, '#ff8a2a');
  gradient.addColorStop(1, '#ff5a6e');
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();
  label(ctx, '▶  START RACE', 0, 2, 30, '#ffffff', 'center', true);
  ctx.restore();
  label(ctx, 'or press Enter', START_BUTTON.x + START_BUTTON.width + 24, START_BUTTON.y + 34, 18, PALETTE.muted, 'left');
  drawMinimap(ctx, state, VIEW.width - 392, 64, 340, 252, 'REEF CIRCUIT — SHORTCUT IN SAND');
}

function drawPodium(ctx, state) {
  const x = VIEW.width - 470;
  const y = 58;
  roundedRect(ctx, x, y, 412, 604, 24);
  ctx.fillStyle = 'rgba(8, 32, 48, 0.95)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  const place = state.player.place;
  // Trophy cup.
  ctx.save();
  ctx.translate(x + 206, y + 92);
  ctx.fillStyle = place === 1 ? '#ffcf3f' : '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(-42, -44);
  ctx.lineTo(42, -44);
  ctx.quadraticCurveTo(40, 8, 12, 22);
  ctx.lineTo(12, 42);
  ctx.lineTo(34, 42);
  ctx.lineTo(34, 58);
  ctx.lineTo(-34, 58);
  ctx.lineTo(-34, 42);
  ctx.lineTo(-12, 42);
  ctx.lineTo(-12, 22);
  ctx.quadraticCurveTo(-40, 8, -42, -44);
  ctx.fill();
  ctx.strokeStyle = place === 1 ? '#b45309' : '#64748b';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(-48, -22, 20, Math.PI * 0.5, Math.PI * 1.55);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(48, -22, 20, Math.PI * 1.45, Math.PI * 0.5);
  ctx.stroke();
  label(ctx, '★', 0, -16, 34, '#173a5e', 'center', true);
  ctx.restore();
  outlinedLabel(ctx, place === 1 ? 'YOU WIN!' : `${ordinal(place).toUpperCase()} PLACE`, x + 206, y + 196, 52, place === 1 ? PALETTE.gold : '#ffffff');
  label(ctx, `race ${formatTime(state.raceTime)} · best lap ${state.player.bestLap === null ? '--' : formatTime(state.player.bestLap)}`, x + 206, y + 236, 19, PALETTE.muted, 'center');
  const results = state.results || standingsOf(state).map((kart) => ({ kart, time: kart.finishTime ?? state.raceTime }));
  results.forEach(({ kart, time }, index) => {
    const rowY = y + 282 + index * 36;
    if (kart.isPlayer) {
      roundedRect(ctx, x + 24, rowY - 16, 364, 32, 10);
      ctx.fillStyle = 'rgba(255,207,63,0.3)';
      ctx.fill();
    }
    label(ctx, `${index + 1}`, x + 48, rowY, 21, index === 0 ? PALETTE.gold : '#ffffff', 'center', true);
    drawKartShape(ctx, kart, x + 96, rowY, 0, 0.52);
    label(ctx, kart.name, x + 138, rowY, 20, kart.isPlayer ? PALETTE.gold : '#ffffff', 'left', kart.isPlayer);
    label(ctx, formatTime(time), x + 382, rowY, 19, PALETTE.muted, 'right');
  });
  label(ctx, 'Enter / click — race again', x + 206, y + 578, 20, '#7df3ff', 'center', true);
}

/** Renderer: owns the canvas, the pre-rendered island, and one draw(state) per frame. */
export function createRenderer(canvas, track) {
  const ctx = canvas.getContext('2d');
  const island = renderIsland(track);
  const view = { scale: 1, x: 0, y: 0 };

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.6);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    view.x = (canvas.width - VIEW.width * view.scale) / 2;
    view.y = (canvas.height - VIEW.height * view.scale) / 2;
  }
  resize();
  window.addEventListener('resize', resize);

  function draw(state) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.deepWater;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW.width, VIEW.height);
    ctx.clip();
    drawWorld(ctx, state, island);
    const vignette = ctx.createRadialGradient(640, 360, 420, 640, 360, 820);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(3,24,40,0.28)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    if (state.mode === 'title') drawTitle(ctx, state);
    else {
      drawHud(ctx, state);
      if (state.mode === 'countdown') drawCountdown(ctx, state);
      if (state.mode === 'finished') drawPodium(ctx, state);
      if (state.paused) {
        ctx.fillStyle = 'rgba(4,24,40,0.62)';
        ctx.fillRect(0, 0, VIEW.width, VIEW.height);
        outlinedLabel(ctx, 'PAUSED', VIEW.width / 2, 320, 76, '#ffffff');
        label(ctx, 'P or Esc to resume · R to respawn on the road', VIEW.width / 2, 382, 22, PALETTE.muted, 'center');
      }
    }
    ctx.restore();
  }

  return { draw };
}
