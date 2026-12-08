// Golazo! Five-a-side — every tunable number and every team lives here.
// World units: the pitch is PITCH.w long (x, goal to goal) and PITCH.h wide (y).
// Heights (ball z, crossbar) are in the same units.

export const VIEW = { w: 1280, h: 800 };

export const PITCH = {
  w: 1500,
  h: 940,
  goalHalf: 74, // half the goal mouth
  goalDepth: 42,
  barHeight: 36, // crossbar height
  boxDepth: 230,
  boxHalf: 240,
  areaDepth: 86,
  areaHalf: 124,
  circle: 112,
  margin: 190, // grass + boards + stands drawn outside the lines
};

export const PHYS = {
  dt: 1 / 60,
  gravity: 980,
  groundFriction: 1.05, // per second, rolling ball
  airDrag: 0.18,
  bounce: 0.52,
  spinDecay: 1.4,
  playerRadius: 13,
  ballRadius: 5.5,
  controlRange: 18,
  walk: 150,
  sprint: 212,
  accel: 9,
  staminaDrain: 0.32, // per second of sprinting
  staminaRegen: 0.16,
};

export const DIFFICULTY = {
  amateur: { label: 'Amateur', speed: 0.9, steal: 0.5, slide: 0.35, shotErr: 0.32, gk: 0.62, think: 0.42, passIQ: 0.6 },
  pro: { label: 'Pro', speed: 0.98, steal: 0.9, slide: 0.7, shotErr: 0.2, gk: 0.78, think: 0.26, passIQ: 0.85 },
  legend: { label: 'Legend', speed: 1.05, steal: 1.3, slide: 1.0, shotErr: 0.11, gk: 0.9, think: 0.14, passIQ: 1.0 },
};

export const MATCH_LENGTHS = [
  { label: '2 min', half: 60 },
  { label: '4 min', half: 120 },
  { label: '6 min', half: 180 },
];

// Default menu choices: Harbor Lions v Midnight Royals, Pro, 4 minutes.
export const DEFAULT_SETUP = { home: 0, away: 4, diff: 1, len: 1 };

// Six fictional clubs. kit = shirt, trim = shorts/stripe, gk = goalkeeper shirt,
// skin tones vary per player via the names list order.
export const TEAMS = [
  {
    id: 'har', name: 'Harbor Lions', short: 'HAR', kit: '#d7263d', trim: '#ffffff', gk: '#f4d03f', stars: 4, pace: 1.0, finish: 1.02,
    players: ['Okafor', 'Brandt', 'Silva', 'Moreau', 'Kane'],
  },
  {
    id: 'nor', name: 'Northfield Wolves', short: 'NOR', kit: '#5dade2', trim: '#1b2a4a', gk: '#2ecc71', stars: 4, pace: 1.02, finish: 0.98,
    players: ['Lindqvist', 'Haaland', 'Novak', 'Reyes', 'Petrov'],
  },
  {
    id: 'des', name: 'Desert Comets', short: 'DES', kit: '#f39c12', trim: '#1c1c1c', gk: '#8e44ad', stars: 3, pace: 1.03, finish: 0.95,
    players: ['Haddad', 'Mensah', 'Costa', 'Farouk', 'Diallo'],
  },
  {
    id: 'eme', name: 'Emerald Rovers', short: 'EME', kit: '#1e8449', trim: '#f4f6f6', gk: '#e67e22', stars: 3, pace: 0.98, finish: 1.0,
    players: ['Murphy', 'Byrne', 'Walsh', 'Kelly', 'Doyle'],
  },
  {
    id: 'mid', name: 'Midnight Royals', short: 'MID', kit: '#5b2c83', trim: '#f1c40f', gk: '#ecf0f1', stars: 5, pace: 1.03, finish: 1.04,
    players: ['Laurent', 'Kimura', 'Adeyemi', 'Rossi', 'Vega'],
  },
  {
    id: 'gla', name: 'Glacier United', short: 'GLA', kit: '#ecf0f1', trim: '#16a085', gk: '#c0392b', stars: 4, pace: 0.99, finish: 1.01,
    players: ['Berg', 'Nyström', 'Aalto', 'Holm', 'Sørensen'],
  },
];

export const SKIN = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#ffdbac', '#6b4423'];
export const HAIR = ['#1b1b1b', '#3b2416', '#6a4e23', '#b5893b', '#2b1a0f', '#141414'];

// Five-a-side shape, in attack-relative fractions: f runs 0 (own goal) to 1
// (opponent goal), v runs 0 (left touchline) to 1 (right touchline).
export const FORMATION = [
  { role: 'GK', f: 0.03, v: 0.5, num: 1 },
  { role: 'DEF', f: 0.24, v: 0.3, num: 4 },
  { role: 'DEF', f: 0.24, v: 0.7, num: 5 },
  { role: 'MID', f: 0.5, v: 0.38, num: 8 },
  { role: 'FWD', f: 0.66, v: 0.64, num: 9 },
];
