// Screenshot staging: ?shot=<name>&seed=<n> freezes the match in a posed,
// deterministic scene rendered by the game's own code, so the four
// screenshots in screenshots/ are real frames of this game at its best:
// kickoff, a Dragon Strike in flight, the goal moment, and full time.

import { PITCH, PITCH_CX, PITCH_CY } from './config.js';
import { nextRandom, randomRange } from './random.js';
import { resetKickoff } from './world.js';

function place(state, index, x, y, face) {
  const p = state.players[index];
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  if (face !== undefined) p.face = face;
}

function stageKickoff(state) {
  resetKickoff(state, 0);
  state.phase = 'title';
  state.phaseT = 0;
  state.clock = 0;
  state.score = [0, 0];
  state.banner.t = 99;
}

function stageStrike(state) {
  state.phase = 'play';
  state.phaseT = 0;
  state.clock = 83;
  state.score = [1, 1];
  state.shots = [3, 2];
  state.saves = [1, 1];
  state.banner.t = 99;
  // Tigers: keeper home, defence up, midfielder supporting, No. 9 striking.
  place(state, 0, 92, PITCH_CY, 0);
  place(state, 1, 430, 320, 0.2);
  place(state, 2, 470, 545, -0.2);
  place(state, 3, 838, 478, -0.3);
  place(state, 4, 972, 436, -0.14);
  state.players[4].kickT = 0.3;
  state.players[4].vx = 120;
  // Dragons: keeper diving, defence scrambling back.
  place(state, 5, 1196, 458, Math.PI);
  state.players[5].diveT = 0.35;
  state.players[5].diveDir = -1;
  place(state, 6, 940, 330, 2.6);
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
  state.phase = 'goal';
  state.phaseT = 0.55;
  state.clock = 107;
  state.score = [2, 1];
  state.shots = [5, 3];
  state.saves = [1, 2];
  state.scorer = 4;
  state.banner = { text: 'GOAL!', sub: 'TIGERS 2–1 DRAGONS · No. 9 scores', t: 0.55 };
  // Tigers celebrating clear of the banner band, Dragons beaten.
  place(state, 0, 92, PITCH_CY, 0);
  place(state, 1, 520, 318, 0.3);
  place(state, 2, 560, 548, -0.3);
  place(state, 3, 1005, 322, -0.2);
  place(state, 4, 1150, 548, 0);
  for (const i of [0, 1, 2, 3, 4]) state.players[i].celebrateT = 1.6;
  place(state, 5, 1192, 545, Math.PI);
  state.players[5].diveT = 0.2;
  state.players[5].diveDir = 1;
  place(state, 6, 1080, 318, 2.8);
  place(state, 7, 1085, 548, -2.8);
  place(state, 8, 820, PITCH_CY, Math.PI);
  place(state, 9, PITCH_CX, PITCH_CY, Math.PI);
  state.controlled = 4;
  // The ball rests in the net.
  const ball = state.ball;
  ball.x = PITCH.right + 13;
  ball.y = 448;
  ball.vx = 24;
  ball.vy = 6;
  ball.owner = -1;
  ball.lastTouch = 0;
  ball.lastPlayer = 4;
  ball.flame = false;
  // Confetti frozen mid-fall over the attacking half.
  for (let i = 0; i < 120; i++) {
    state.particles.push({
      kind: 'confetti',
      x: randomRange(state, 680, 1240),
      y: randomRange(state, 170, 560),
      vx: randomRange(state, -40, 40),
      vy: randomRange(state, -30, 90),
      life: randomRange(state, 0, 0.9),
      maxLife: randomRange(state, 1.6, 2.4),
      size: randomRange(state, 4, 8),
      rot: nextRandom(state) * Math.PI,
      vr: randomRange(state, -6, 6),
      hue: Math.floor(nextRandom(state) * 5),
    });
  }
}

function stageFullTime(state) {
  state.phase = 'fulltime';
  state.phaseT = 0;
  state.clock = 120;
  state.score = [3, 2];
  state.shots = [7, 5];
  state.saves = [2, 3];
  state.banner.t = 99;
  resetKickoff(state, 1);
  state.phase = 'fulltime';
  state.ball.owner = -1;
  state.ball.x = PITCH_CX + 120;
  state.ball.y = PITCH_CY - 60;
  state.ball.vx = 0;
  state.ball.vy = 0;
}

export function stageShot(state, name) {
  if (name === 'kickoff') stageKickoff(state);
  else if (name === 'strike') stageStrike(state);
  else if (name === 'goal') stageGoal(state);
  else if (name === 'fulltime') stageFullTime(state);
  else return false;
  return true;
}
