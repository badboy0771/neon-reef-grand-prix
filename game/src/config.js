// Neon Reef Grand Prix — every tuning number, name and colour in one place.
// The camera shows a fixed 1280x720 logical view of a larger island world; the
// renderer scales that view to the window, so no rule depends on screen size.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2600, height: 1700 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const RACE = {
  laps: 3,
  racers: 8,
  countdownSeconds: 3.4,
  sectorsPerLap: 8,
};

/**
 * The circuit: control points of a closed Catmull-Rom spline, driven clockwise from the
 * start line on the south straight. A fast sweep east, a climbing hairpin, a northern
 * ridge, a tight western wiggle, then home along the beach straight.
 */
export const TRACK_POINTS = [
  [860, 1275], [1360, 1275], [1700, 1180], [1960, 980], [1880, 680],
  [2080, 410], [1780, 200], [1300, 300], [960, 150], [620, 330],
  [380, 190], [230, 500], [450, 770], [430, 1235],
];
export const TRACK_WIDTH = 232;

/** The eight starters: you, then seven rivals, each a colour you can pick out at a glance. */
export const RACERS = [
  { name: 'YOU', color: '#ffcf3f', accent: '#173a5e', helmet: '#ff5a3c', skill: 1.0 },
  { name: 'Coral', color: '#ff5a6e', accent: '#fff1f2', helmet: '#7c2d3e', skill: 0.972 },
  { name: 'Breeze', color: '#2ec4e6', accent: '#083344', helmet: '#e0f7ff', skill: 0.962 },
  { name: 'Mango', color: '#ff8a2a', accent: '#5b2c06', helmet: '#ffe3b3', skill: 0.952 },
  { name: 'Tidal', color: '#2ee6a8', accent: '#064e3b', helmet: '#0b3b2e', skill: 0.942 },
  { name: 'Pepper', color: '#b388ff', accent: '#2e1065', helmet: '#f3e8ff', skill: 0.932 },
  { name: 'Juniper', color: '#7ed957', accent: '#1a4301', helmet: '#fef9c3', skill: 0.922 },
  { name: 'Cosmo', color: '#f5f5f4', accent: '#db2777', helmet: '#111827', skill: 0.912 },
];

/** Item-box roulette. Weights shift with race position in world.js: trailing karts draw comebacks. */
export const ITEMS = {
  turbo: { label: 'TURBO', icon: '»', color: '#ff8a2a', blurb: 'a two-second reef-current boost' },
  shield: { label: 'AEGIS SHELL', icon: '◍', color: '#2ec4e6', blurb: 'a bubble that eats one hit' },
  slick: { label: 'KELP SLICK', icon: '●', color: '#365314', blurb: 'drop it behind you; spinners beware' },
  rocket: { label: 'SEEKER ROCKET', icon: '➤', color: '#ff5a6e', blurb: 'homes on the kart ahead of you' },
  storm: { label: 'STORM SURGE', icon: 'ϟ', color: '#b388ff', blurb: 'lightning slows every kart ahead' },
};

export const KART = {
  radius: 24,
  topSpeed: 438,
  boostSpeed: 648,
  offroadSpeed: 205,
  sandSpeed: 330,
  acceleration: 430,
  brakeDeceleration: 560,
  reverseSpeed: 150,
  steerRate: 2.45,
  driftSteerRate: 3.55,
  grip: 8.5,
  driftGrip: 1.7,
  driftChargeForBoost: 0.5,
  spinSeconds: 1.15,
};

/** Where item rows and boost pads sit, as fractions of one lap. */
export const ITEM_ROW_FRACTIONS = [0.08, 0.25, 0.42, 0.59, 0.76, 0.9];
export const BOOST_PAD_FRACTIONS = [0.18, 0.52, 0.86];
export const ITEM_RESPAWN_SECONDS = 6;

export const PALETTE = {
  deepWater: '#07304a',
  water: '#0b5e7a',
  shallow: '#19a7b8',
  sand: '#f2d492',
  sandDark: '#e3bc72',
  grass: '#3fae5a',
  grassDark: '#2f8f49',
  asphalt: '#343a46',
  asphaltLight: '#414958',
  kerbRed: '#e23b3b',
  kerbWhite: '#f8fafc',
  ink: '#10202e',
  panel: 'rgba(8, 32, 48, 0.82)',
  panelEdge: 'rgba(255, 255, 255, 0.35)',
  text: '#ffffff',
  muted: '#cfe8f2',
  gold: '#ffcf3f',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
export const DISPLAY_FONT = '"Arial Black", "Trebuchet MS", system-ui, sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_LAP_KEY = 'neon-reef-grand-prix.best-lap';
