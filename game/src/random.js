// Seeded randomness (mulberry32) plus the small helpers the island scatter, the item
// roulette and the screenshot presets share: the same seed always deals the same race,
// so a ?shot= scene is a real frame of the game and never a lucky accident.

export function createRandom(seed) {
  let a = (seed | 0) || 1;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A float in [lo, hi) from a seeded generator. */
export function randRange(random, lo, hi) {
  return lo + random() * (hi - lo);
}

/** An integer in [lo, hi] inclusive from a seeded generator. */
export function randInt(random, lo, hi) {
  return lo + Math.floor(random() * (hi - lo + 1));
}

/** One entry of `list`, chosen by a seeded generator. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length) % list.length];
}

/** Weighted choice: entries are [value, weight] pairs; heavier entries come up oftener. */
export function pickWeighted(random, entries) {
  let total = 0;
  for (const [, weight] of entries) total += weight;
  let roll = random() * total;
  for (const [value, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return value;
  }
  return entries[entries.length - 1][0];
}
