// Screenshot staging: ?shot=<name>&seed=<n> freezes a posed scene
// rendered by the game's own code (strike, menu, goal, fulltime).

import { PITCH, PITCH_CX, PITCH_CY } from './config.js';
import { nextRandom, randomRange } from './random.js';
import { resetKickoff, applyFormations } from './world.js';

function place(state, index, x, y, face) {
  const p = state.players[index];
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  if (face !== undefined) p.face = face;
}

function setStats(state, poss, onTarget, fouls, corners, passes, through = [0, 0]) {
  state.stats.possession = poss;
  state.stats.onTarget = onTarget;
  state.stats.fouls = fouls;
  state.stats.corners = corners;
  state.stats.passes = passes;
  state.stats.through = through;
}

function stageMenu(state) {
  state.settings = { mode: 'tournament', difficulty: 1, kit: 0, formation: 2, players: 2 };
  applyFormations(state);
  resetKickoff(state, 0);
  state.phase = 'title';
  state.phaseT = 0;
  state.clock = 0;
  state.score = [0, 0];
  state.menu.row = 3; // the FORMATION row, diagram beside it
  state.showHelp = false;
  state.banner.t = 99;
}

function stageStrike(state) {
  state.phase = 'play';
  state.phaseT = 0;
  state.clock = 83;
  state.score = [1, 1];
  state.shots = [3, 2];
  state.saves = [1, 1];
  state.settings = { mode: 'quick', difficulty: 2, kit: 0, formation: 2, players: 1 };
  applyFormations(state);
  setStats(state, [47, 36], [2, 1], [1, 2], [1, 0], [9, 7], [3, 1]);
  state.banner.t = 99;
  // Tigers in 1-1-2: keeper home, lone defender up, midfielder
  // supporting, No. 9 making the far run, No. 10 striking.
  place(state, 0, 92, PITCH_CY, 0);
  place(state, 1, 430, 420, 0.1);
  place(state, 2, 560, 470, -0.2);
  place(state, 3, 905, 318, -0.25);
  place(state, 4, 972, 436, -0.14);
  state.players[3].vx = 210;
  state.players[3].runPhase = 2.1;
  state.players[4].kickT = 0.3;
  state.players[4].vx = 120;
  state.players[4].stamina = 0.62;
  state.players[3].stamina = 0.44;
  state.switchT = 0.22;
  // Dragons: keeper diving, defence scrambling back, one man booked.
  place(state, 5, 1196, 458, Math.PI);
  state.players[5].diveT = 0.35;
  state.players[5].diveDir = -1;
  place(state, 6, 940, 330, 2.6);
  state.players[6].yellow = 1;
  place(state, 7, 1064, 512, -2.4);
  place(state, 8, 880, 470, Math.PI);
  place(state, 9, 700, PITCH_CY, Math.PI);
  state.controlled = 4;
  // The strike: full-power, flaming, arrowing at the far corner.
  const ball = state.ball;
  ball.x = 1046;
  ball.y = 424;
  ball.vx = 980;
  ball.vy = -70;
  ball.owner = -1;
  ball.lastTouch = 0;
  ball.lastPlayer = 4;
  ball.flame = true;
  state.charge.active = true;
  state.charge.power = 1;
  state.charge.aimX = PITCH.right;
  state.charge.aimY = 398;
  state.lastShot = { power: 1, t: 0.08, dragon: true };
  // Flame trail from boot to ball, plus dust at the strike point.
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    state.particles.push({
      kind: 'flame',
      x: 985 + (ball.x - 985) * t,
      y: 434 + (ball.y - 434) * t + Math.sin(t * 9) * 3,
      vx: 0,
      vy: 0,
      life: t * 0.3,
      maxLife: 0.5,
      size: 3.5 + (1 - t) * 3.5,
      rot: 0,
      vr: 0,
      hue: i % 2,
    });
  }
  for (let i = 0; i < 7; i++) {
    state.particles.push({
      kind: 'dust',
      x: 978 + randomRange(state, -8, 8),
      y: 440 + randomRange(state, -6, 8),
      vx: 0,
      vy: 0,
      life: randomRange(state, 0, 0.2),
      maxLife: 0.55,
      size: randomRange(state, 4, 7),
      rot: 0,
      vr: 0,
      hue: 0,
    });
  }
}

function stageGoal(state) {
  // The goal moment as the slow-motion replay shows it: the replay frame
  // freezes the ball in the net with the scorer's team celebrating.
  state.phase = 'replay';
  state.phaseT = 0.55;
  state.clock = 107;
  state.score = [2, 1];
  state.shots = [5, 3];
  state.saves = [1, 2];
  state.settings = { mode: 'quick', difficulty: 1, kit: 0, formation: 2, players: 1 };
  applyFormations(state);
  setStats(state, [58, 49], [3, 2], [1, 1], [2, 1], [14, 11], [4, 2]);
  state.scorer = 4;
  state.banner.text = 'GOAL!';
  state.banner.sub = 'TIGERS 2–1 DRAGONS · No. 10 scores';
  state.banner.t = 0.35;
  const spots = [
    [92, PITCH_CY, 0, 0, 1, 0],
    [520, 318, 0.3, 0, 1, 0],
    [560, 548, -0.3, 0, 1, 0],
    [1005, 322, -0.2, 0, 1, 0],
    [1150, 548, 0, 0, 1, 1],
    [1192, 545, Math.PI, 1, 0, 0],
    [1080, 318, 2.8, 0, 0, 0],
    [1085, 548, -2.8, 0, 0, 0],
    [820, PITCH_CY, Math.PI, 0, 0, 0],
    [PITCH_CX, PITCH_CY, Math.PI, 0, 0, 0],
  ];
  spots.forEach(([x, y, face, dive, celebrate, kick], i) => {
    place(state, i, x, y, face);
    state.players[i].celebrateT = celebrate ? 1.6 : 0;
    if (dive) {
      state.players[i].diveT = 0.2;
      state.players[i].diveDir = dive;
    }
    if (kick) state.players[i].kickT = 0.2;
  });
  state.controlled = 4;
  const ball = state.ball;
  ball.x = PITCH.right + 13;
  ball.y = 448;
  ball.vx = 24;
  ball.vy = 6;
  ball.owner = -1;
  ball.lastTouch = 0;
  ball.lastPlayer = 4;
  ball.flame = false;
  state.replayView = {
    bx: ball.x,
    by: ball.y,
    flame: false,
    spin: 4.2,
    ps: spots.map(([x, y, face, dive, celebrate, kick], i) => [x, y, face, dive, celebrate, kick, i * 0.7]),
  };
  state.replayProgress = 0.64;
  // Confetti frozen mid-fall over the attacking half.
  for (let i = 0; i < 140; i++) {
    state.particles.push({
      kind: 'confetti',
      x: randomRange(state, 680, 1240),
      y: randomRange(state, 170, 560),
      vx: randomRange(state, -40, 40),
      vy: randomRange(state, -30, 90),
      life: randomRange(state, 0, 0.9),
      maxLife: randomRange(state, 1.6, 2.4),
      size: randomRange(state, 5, 9),
      rot: nextRandom(state) * Math.PI,
      vr: randomRange(state, -6, 6),
      hue: Math.floor(nextRandom(state) * 5),
    });
  }
}

function stageFullTime(state) {
  // The tournament final is won: full-time statistics under the
  // champions' headline, one press from lifting the trophy.
  state.phase = 'fulltime';
  state.phaseT = 0;
  state.clock = 75;
  state.score = [3, 2];
  state.shots = [8, 6];
  state.saves = [2, 3];
  state.settings = { mode: 'tournament', difficulty: 1, kit: 0, formation: 2, players: 1 };
  applyFormations(state);
  setStats(state, [44, 31], [5, 4], [2, 3], [3, 1], [21, 16], [4, 2]);
  state.tournament = {
    round: 2,
    results: [
      { opp: 0, score: [2, 0], shootout: null, won: true },
      { opp: 1, score: [1, 1], shootout: [3, 1], won: true },
      { opp: 2, score: [3, 2], shootout: null, won: true },
    ],
    champion: true,
    over: false,
  };
  state.banner.t = 99;
  resetKickoff(state, 1);
  state.phase = 'fulltime';
  state.phaseT = 1.2; // stat bars fully grown
  state.clock = 75;
  state.ball.owner = -1;
  state.ball.x = PITCH_CX + 120;
  state.ball.y = PITCH_CY - 60;
  state.ball.vx = 0;
  state.ball.vy = 0;
}

export function stageShot(state, name) {
  if (name === 'menu') stageMenu(state);
  else if (name === 'strike') stageStrike(state);
  else if (name === 'goal') stageGoal(state);
  else if (name === 'fulltime') stageFullTime(state);
  else return false;
  return true;
}
