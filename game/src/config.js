// Shaolin Strike — shared constants for the simulation and the renderer.
// All coordinates are canvas pixels on a 1280x800 stage; the pitch is the
// rectangle the ball and players live in, goals sit on its left/right lines.

export const STAGE = { width: 1280, height: 800 };
export const HUD_HEIGHT = 64;
export const HINT_Y = 756;

export const PITCH = { left: 64, right: 1216, top: 118, bottom: 742 };
export const PITCH_CX = (PITCH.left + PITCH.right) / 2;
export const PITCH_CY = (PITCH.top + PITCH.bottom) / 2;

// Goal mouths are centred on each end line; posts are small circles the
// ball can clang off, the net box is drawn just outside the line.
export const GOAL = {
  mouthTop: PITCH_CY - 90,
  mouthBottom: PITCH_CY + 90,
  depth: 26,
  postRadius: 5,
};

export const MATCH_SECONDS = 120;
export const GOLDEN_GOAL_CAP_SECONDS = 150;
export const GOAL_CELEBRATION_SECONDS = 2.2;
export const SET_PIECE_SECONDS = 0.8;

export const PLAYER_RADIUS = 16;
export const BALL_RADIUS = 9;

export const SPEEDS = {
  player: 216,
  playerSprint: 302,
  carrier: 188,
  carrierSprint: 264,
  ai: 208,
  aiPress: 242,
  aiCarrier: 214,
  keeper: 268,
  lunge: 430,
  acceleration: 1500,
};

export const SHOT = {
  minSpeed: 380,
  maxSpeed: 1120,
  chargeSeconds: 0.7,
  dragonPower: 0.85, // at or above this charge a shot becomes a Dragon Strike
  passSpeedPerPixel: 2.6,
  passMinSpeed: 300,
  passMaxSpeed: 760,
};

export const BALL_FRICTION = 0.92; // velocity *= exp(-BALL_FRICTION * dt)
export const WALL_BOUNCE = 0.72;
export const PICKUP_MAX_SPEED = 430; // faster balls deflect off players instead
export const STEAL_RADIUS = PLAYER_RADIUS + BALL_RADIUS + 5;
export const LUNGE_STEAL_RADIUS = PLAYER_RADIUS + BALL_RADIUS + 12;
export const KEEPER_SAVE_RADIUS = 32;

// Team 0 (the player's Tigers) attacks the right goal; team 1 (Dragons)
// attacks the left goal. Keeper jerseys differ so the keepers read at once.
export const TEAMS = [
  {
    name: 'TIGERS',
    short: 'TIG',
    color: '#f97316',
    dark: '#c2410c',
    light: '#fdba74',
    keeperColor: '#facc15',
    attackDir: 1,
  },
  {
    name: 'DRAGONS',
    short: 'DRG',
    color: '#2563eb',
    dark: '#1d4ed8',
    light: '#93c5fd',
    keeperColor: '#a855f7',
    attackDir: -1,
  },
];

// Selectable formations: three shapes with different homes (team-0
// coordinates; team 1 mirrors x). 2-1-1 = the counting entry's homes.
export const FORMATIONS = [
  {
    name: '2-1-1',
    label: '2-1-1 BALANCED',
    spots: [
      { role: 'GK', num: 1, x: PITCH.left + 28, y: PITCH_CY },
      { role: 'DF', num: 4, x: PITCH.left + 236, y: PITCH_CY - 130 },
      { role: 'DF', num: 5, x: PITCH.left + 236, y: PITCH_CY + 130 },
      { role: 'MF', num: 8, x: PITCH.left + 406, y: PITCH_CY },
      { role: 'FW', num: 9, x: PITCH_CX - 60, y: PITCH_CY },
    ],
  },
  {
    name: '1-2-1',
    label: '1-2-1 MIDFIELD',
    spots: [
      { role: 'GK', num: 1, x: PITCH.left + 28, y: PITCH_CY },
      { role: 'DF', num: 4, x: PITCH.left + 246, y: PITCH_CY },
      { role: 'MF', num: 6, x: PITCH.left + 416, y: PITCH_CY - 122 },
      { role: 'MF', num: 8, x: PITCH.left + 416, y: PITCH_CY + 122 },
      { role: 'FW', num: 9, x: PITCH_CX - 40, y: PITCH_CY },
    ],
  },
  {
    name: '1-1-2',
    label: '1-1-2 ATTACK',
    spots: [
      { role: 'GK', num: 1, x: PITCH.left + 28, y: PITCH_CY },
      { role: 'DF', num: 4, x: PITCH.left + 246, y: PITCH_CY },
      { role: 'MF', num: 8, x: PITCH.left + 396, y: PITCH_CY },
      { role: 'FW', num: 9, x: PITCH_CX - 72, y: PITCH_CY - 112 },
      { role: 'FW', num: 10, x: PITCH_CX - 72, y: PITCH_CY + 112 },
    ],
  },
];

// Formation homes for team 0; team 1 mirrors x across the pitch centre.
export const FORMATION = FORMATIONS[0].spots;

export function formationHome(team, index, formation = 0) {
  const base = FORMATIONS[formation].spots[index];
  if (team === 0) return { x: base.x, y: base.y };
  return { x: PITCH.left + PITCH.right - base.x, y: base.y };
}

// Sprint stamina: sprinting drains, jogging/standing recover.
export const STAMINA = {
  drain: 0.11, // per second of human sprinting
  regenMove: 0.2,
  regenIdle: 0.34,
  aiDrain: 0.1, // per second of AI pressing / carrier burst
  aiRegen: 0.14,
  fadeBelow: 0.2,
  exhausted: 0.03,
  tiredFloor: 0.5, // share of the sprint bonus a drained player keeps
};

export function goalLineX(team) {
  // The line of the goal this team defends.
  return team === 0 ? PITCH.left : PITCH.right;
}

export function attackGoalX(team) {
  return team === 0 ? PITCH.right : PITCH.left;
}

// ---------------------------------------------------------------------------
// Revision package (round 3): modes, difficulty, kits, tournament, shootout.
// ---------------------------------------------------------------------------

export const MODES = [
  { id: 'quick', name: 'QUICK MATCH' },
  { id: 'tournament', name: 'TOURNAMENT' },
  { id: 'shootout', name: 'PENALTY SHOOTOUT' },
];

// Difficulty scales ONLY the computer team (team 1): movement and press
// speed, carrier reaction time and shot error/range, keeper speed and save
// rate, steal probability and tackle-lunge aggression. NORMAL reproduces
// the counting entry's numbers exactly; EASY/HARD move every parameter the
// same direction so simulated difficulty is monotone.
export const DIFFICULTY = [
  {
    name: 'EASY',
    aiSpeedMul: 0.8,
    react: 0.36, // seconds between carrier decisions
    shotRange: 290,
    shotErr: 54, // aim error in pixels
    keeperSpeed: 212,
    keeperSaveMul: 0.78,
    stealMul: 0.5,
    lungeAggro: 0.12, // lunge attempts per second while pressing
    shootoutGuess: 0.28, // keeper reads the player's zone
    shootoutErr: 50, // AI shootout aim error
  },
  {
    name: 'NORMAL',
    aiSpeedMul: 1.0,
    react: 0.18,
    shotRange: 360,
    shotErr: 22,
    keeperSpeed: 268,
    keeperSaveMul: 1.0,
    stealMul: 1.0,
    lungeAggro: 0.35,
    shootoutGuess: 0.5,
    shootoutErr: 34,
  },
  {
    name: 'HARD',
    aiSpeedMul: 1.1,
    react: 0.1,
    shotRange: 420,
    shotErr: 9,
    keeperSpeed: 308,
    keeperSaveMul: 1.14,
    stealMul: 1.4,
    lungeAggro: 0.8,
    shootoutGuess: 0.72,
    shootoutErr: 20,
  },
];

// The player's team choice: name plus kit colours (team 0 always attacks
// right; only the identity changes).
export const KITS = [
  {
    name: 'TIGERS',
    short: 'TIG',
    color: '#f97316',
    dark: '#c2410c',
    light: '#fdba74',
    keeperColor: '#facc15',
  },
  {
    name: 'CRIMSON KINGS',
    short: 'CRI',
    color: '#dc2626',
    dark: '#991b1b',
    light: '#fca5a5',
    keeperColor: '#f8fafc',
  },
  {
    name: 'EMERALD VIPERS',
    short: 'EME',
    color: '#059669',
    dark: '#065f46',
    light: '#6ee7b7',
    keeperColor: '#fde68a',
  },
];

// Tournament ladder; each opponent brings its own formation.
export const OPPONENTS = [
  {
    roundName: 'QUARTER-FINAL',
    name: 'WOLVES',
    short: 'WOL',
    color: '#64748b',
    dark: '#334155',
    light: '#cbd5e1',
    keeperColor: '#38bdf8',
    formation: 0,
  },
  {
    roundName: 'SEMI-FINAL',
    name: 'EAGLES',
    short: 'EAG',
    color: '#7c3aed',
    dark: '#5b21b6',
    light: '#c4b5fd',
    keeperColor: '#f472b6',
    formation: 1,
  },
  {
    roundName: 'FINAL',
    name: 'DRAGONS',
    short: 'DRG',
    color: '#2563eb',
    dark: '#1d4ed8',
    light: '#93c5fd',
    keeperColor: '#a855f7',
    formation: 2,
  },
];

export const TOURNAMENT_MATCH_SECONDS = 75;
export const REPLAY_SECONDS = 3.2;
export const FOUL_FREEKICK_SECONDS = 1.0;

// Penalty shootout geometry: three zones across the goal mouth.
export const SHOOTOUT = {
  kicks: 5,
  tiebreakKicks: 3,
  spotX: PITCH.right - 108,
  aimSeconds: 6, // idle shooters kick automatically so play never stalls
  aiAimSeconds: 1.1,
  flySeconds: 0.42,
  resultSeconds: 1.1,
  saveReach: 10, // keeper covers this far toward the ball from zone centre
  saveWindow: 8, // within this of the keeper's reach the shot is saved
};

export function shootoutZoneCenter(zone) {
  if (zone === 0) return GOAL.mouthTop + 30;
  if (zone === 2) return GOAL.mouthBottom - 30;
  return PITCH_CY;
}

export function shootoutZoneOf(y) {
  if (y < PITCH_CY - 30) return 0;
  if (y > PITCH_CY + 30) return 2;
  return 1;
}

// Menu and button geometry shared by the renderer (drawing) and the
// simulation (click hit-testing), so what is drawn is what is clickable.
export const MENU_ROWS = [
  { id: 'mode', label: 'MODE', x: 292, y: 252, w: 452, h: 46 },
  { id: 'players', label: 'PLAYERS', x: 292, y: 304, w: 452, h: 46 },
  { id: 'difficulty', label: 'DIFFICULTY', x: 292, y: 356, w: 452, h: 46 },
  { id: 'formation', label: 'FORMATION', x: 292, y: 408, w: 452, h: 46 },
  { id: 'kit', label: 'YOUR TEAM', x: 292, y: 460, w: 452, h: 46 },
  { id: 'help', label: 'HOW TO PLAY', x: 292, y: 512, w: 452, h: 46 },
  { id: 'start', label: 'START', x: 292, y: 566, w: 452, h: 56 },
];

export const FULLTIME_BUTTONS = {
  primary: { x: 430, y: 560, w: 200, h: 50 },
  menu: { x: 650, y: 560, w: 200, h: 50 },
};

export const BRACKET_BUTTON = { x: 490, y: 600, w: 300, h: 54 };
export const SHOOTOUT_END_BUTTON = { x: 490, y: 520, w: 300, h: 54 };
