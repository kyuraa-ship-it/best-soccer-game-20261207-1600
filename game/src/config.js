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

// Formation homes for team 0; team 1 mirrors x across the pitch centre.
export const FORMATION = [
  { role: 'GK', num: 1, x: PITCH.left + 28, y: PITCH_CY },
  { role: 'DF', num: 4, x: PITCH.left + 236, y: PITCH_CY - 130 },
  { role: 'DF', num: 5, x: PITCH.left + 236, y: PITCH_CY + 130 },
  { role: 'MF', num: 8, x: PITCH.left + 406, y: PITCH_CY },
  { role: 'FW', num: 9, x: PITCH_CX - 60, y: PITCH_CY },
];

export function formationHome(team, index) {
  const base = FORMATION[index];
  if (team === 0) return { x: base.x, y: base.y };
  return { x: PITCH.left + PITCH.right - base.x, y: base.y };
}

export function goalLineX(team) {
  // The line of the goal this team defends.
  return team === 0 ? PITCH.left : PITCH.right;
}

export function attackGoalX(team) {
  return team === 0 ? PITCH.right : PITCH.left;
}
