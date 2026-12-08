// Shaolin Strike — the match simulation. Pure logic, no DOM: the browser
// shell (main.js) feeds it one input snapshot per fixed step and the fuzz
// gate imports the same module in Node. Every random choice goes through
// the seeded generator in the state, so matches replay exactly.

import {
  PITCH,
  PITCH_CX,
  PITCH_CY,
  GOAL,
  MATCH_SECONDS,
  GOLDEN_GOAL_CAP_SECONDS,
  GOAL_CELEBRATION_SECONDS,
  SET_PIECE_SECONDS,
  PLAYER_RADIUS,
  BALL_RADIUS,
  SPEEDS,
  SHOT,
  BALL_FRICTION,
  WALL_BOUNCE,
  PICKUP_MAX_SPEED,
  STEAL_RADIUS,
  LUNGE_STEAL_RADIUS,
  KEEPER_SAVE_RADIUS,
  TEAMS,
  FORMATION,
  formationHome,
  goalLineX,
  attackGoalX,
} from './config.js';
import {
  seedState,
  nextRandom,
  randomRange,
  clamp,
  distance,
  angleTo,
  angleDifference,
} from './random.js';

export const PHASES = ['title', 'play', 'goal', 'setpiece', 'fulltime'];

export function createMatch(seed) {
  const state = {
    rngState: seedState(seed),
    phase: 'title',
    phaseT: 0,
    clock: 0,
    score: [0, 0],
    shots: [0, 0],
    saves: [0, 0],
    goldenGoal: false,
    endAfterGoal: false,
    players: [],
    ball: null,
    controlled: 4, // team 0 forward until play picks the nearest man
    charge: { active: false, power: 0, aimX: PITCH.right, aimY: PITCH_CY },
    lastShot: { power: 0, t: 99, dragon: false },
    banner: { text: '', sub: '', t: 99 },
    setPiece: null,
    particles: [],
    events: [],
    scorer: -1,
    kickoffTeam: 0,
  };
  for (let team = 0; team < 2; team++) {
    for (let i = 0; i < FORMATION.length; i++) {
      const home = formationHome(team, i);
      state.players.push({
        team,
        role: FORMATION[i].role,
        num: FORMATION[i].num,
        x: home.x,
        y: home.y,
        vx: 0,
        vy: 0,
        face: team === 0 ? 0 : Math.PI,
        home,
        lungeT: 0,
        lungeCooldown: 0,
        kickT: 0,
        diveT: 0,
        diveDir: 0,
        celebrateT: 0,
        stumbleT: 0,
        decideT: 0,
      });
    }
  }
  state.ball = {
    x: PITCH_CX,
    y: PITCH_CY,
    vx: 0,
    vy: 0,
    owner: -1,
    lastTouch: -1,
    lastPlayer: -1,
    lastKicker: -1,
    noTouchT: 0,
    passTarget: -1,
    flame: false,
    shieldT: 0, // brief protection after gaining possession
  };
  resetKickoff(state, 0);
  return state;
}

export function resetKickoff(state, kickingTeam) {
  state.kickoffTeam = kickingTeam;
  for (const p of state.players) {
    p.x = p.home.x;
    p.y = p.home.y;
    p.vx = 0;
    p.vy = 0;
    p.face = p.team === 0 ? 0 : Math.PI;
    p.lungeT = 0;
    p.kickT = 0;
    p.diveT = 0;
    p.celebrateT = 0;
    p.stumbleT = 0;
  }
  const fw = playerIndex(kickingTeam, 4);
  const taker = state.players[fw];
  taker.x = PITCH_CX - TEAMS[kickingTeam].attackDir * 26;
  taker.y = PITCH_CY;
  const ball = state.ball;
  ball.x = PITCH_CX;
  ball.y = PITCH_CY;
  ball.vx = 0;
  ball.vy = 0;
  ball.owner = fw;
  ball.lastTouch = kickingTeam;
  ball.lastPlayer = fw;
  ball.lastKicker = -1;
  ball.noTouchT = 0;
  ball.passTarget = -1;
  ball.flame = false;
  ball.shieldT = 0.5;
  state.charge.active = false;
  state.charge.power = 0;
  state.setPiece = null;
  state.scorer = -1;
  pickControlled(state);
}

export function playerIndex(team, formationIndex) {
  return team * FORMATION.length + formationIndex;
}

function pickControlled(state) {
  // The controlled Tiger is the outfield man nearest the ball, with a
  // margin so control does not flicker between two close men.
  const ball = state.ball;
  let best = state.controlled;
  let bestDist = Infinity;
  for (let i = 1; i < FORMATION.length; i++) {
    const p = state.players[i];
    const d = distance(p.x, p.y, ball.x, ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  const current = state.players[state.controlled];
  const currentDist = current
    ? distance(current.x, current.y, ball.x, ball.y)
    : Infinity;
  if (ball.owner >= 0 && state.players[ball.owner].team === 0 && ball.owner !== 0) {
    state.controlled = ball.owner;
  } else if (bestDist < currentDist - 26 || state.controlled === 0) {
    state.controlled = best;
  }
}

function showBanner(state, text, sub) {
  state.banner.text = text;
  state.banner.sub = sub || '';
  state.banner.t = 0;
}

function spawnParticles(state, kind, x, y, count, spread) {
  for (let i = 0; i < count; i++) {
    if (state.particles.length >= 420) return;
    const angle = nextRandom(state) * Math.PI * 2;
    const speed = randomRange(state, 30, spread);
    state.particles.push({
      kind,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (kind === 'confetti' ? 130 : 0),
      life: 0,
      maxLife: kind === 'confetti' ? randomRange(state, 1.2, 2.4) : randomRange(state, 0.25, 0.6),
      size: kind === 'confetti' ? randomRange(state, 4, 8) : randomRange(state, 3, 7),
      rot: nextRandom(state) * Math.PI,
      vr: randomRange(state, -6, 6),
      hue: Math.floor(nextRandom(state) * 4),
    });
  }
}

function stepParticles(state, dt) {
  const keep = [];
  for (const pt of state.particles) {
    pt.life += dt;
    if (pt.life >= pt.maxLife) continue;
    if (pt.kind === 'confetti') pt.vy += 260 * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.rot += pt.vr * dt;
    keep.push(pt);
  }
  state.particles = keep;
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  let wantX = 0;
  let wantY = 0;
  if (d > 2) {
    const s = Math.min(speed, (d / dt) * 0.9 + 40);
    wantX = (dx / d) * s;
    wantY = (dy / d) * s;
  }
  approachVelocity(p, wantX, wantY, dt);
  if (Math.hypot(p.vx, p.vy) > 24) p.face = Math.atan2(p.vy, p.vx);
}

function approachVelocity(p, wantX, wantY, dt) {
  const maxDelta = SPEEDS.acceleration * dt;
  p.vx += clamp(wantX - p.vx, -maxDelta, maxDelta);
  p.vy += clamp(wantY - p.vy, -maxDelta, maxDelta);
}

function integratePlayer(p, dt) {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const m = PLAYER_RADIUS;
  p.x = clamp(p.x, PITCH.left - 30, PITCH.right + 30);
  p.y = clamp(p.y, PITCH.top + m - 6, PITCH.bottom - m + 6);
  if (p.lungeT > 0) p.lungeT -= dt;
  if (p.lungeCooldown > 0) p.lungeCooldown -= dt;
  if (p.kickT > 0) p.kickT -= dt;
  if (p.diveT > 0) p.diveT -= dt;
  if (p.celebrateT > 0) p.celebrateT -= dt;
  if (p.stumbleT > 0) p.stumbleT -= dt;
  if (p.decideT > 0) p.decideT -= dt;
}

function separatePlayers(state) {
  const ps = state.players;
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i];
      const b = ps[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_RADIUS * 2 - 4;
      if (d > 0.01 && d < min) {
        const push = ((min - d) / 2) * 0.7;
        const ux = dx / d;
        const uy = dy / d;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
      }
    }
  }
  // Separation pushes can shove a crowded player past the pitch margin
  // that integratePlayer just enforced; re-clamp to the same bounds so
  // no player ever ends a step outside them.
  const m = PLAYER_RADIUS;
  for (const p of ps) {
    p.x = clamp(p.x, PITCH.left - 30, PITCH.right + 30);
    p.y = clamp(p.y, PITCH.top + m - 6, PITCH.bottom - m + 6);
  }
}

function nearestOutfield(state, team, x, y, skipIndex) {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 1; i < FORMATION.length; i++) {
    const idx = playerIndex(team, i);
    if (idx === skipIndex) continue;
    const p = state.players[idx];
    const d = distance(p.x, p.y, x, y);
    if (d < bestDist) {
      bestDist = d;
      best = idx;
    }
  }
  return best;
}

function shootBall(state, shooterIdx, aimX, aimY, power) {
  const p = state.players[shooterIdx];
  const ball = state.ball;
  const angle = angleTo(ball.x, ball.y, aimX, aimY);
  const speed = SHOT.minSpeed + (SHOT.maxSpeed - SHOT.minSpeed) * clamp(power, 0, 1);
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.owner = -1;
  ball.lastTouch = p.team;
  ball.lastPlayer = shooterIdx;
  ball.lastKicker = shooterIdx;
  ball.noTouchT = 0.16;
  ball.passTarget = -1;
  ball.flame = power >= SHOT.dragonPower;
  p.kickT = 0.38;
  p.face = angle;
  state.shots[p.team] += 1;
  state.lastShot.power = power;
  state.lastShot.t = 0;
  state.lastShot.dragon = ball.flame;
  state.events.push(ball.flame ? 'dragon' : 'kick');
  spawnParticles(state, 'dust', ball.x, ball.y, 6, 90);
}

function passBall(state, passerIdx, targetIdx) {
  const p = state.players[passerIdx];
  const target = state.players[targetIdx];
  const ball = state.ball;
  const leadX = target.x + target.vx * 0.28;
  const leadY = target.y + target.vy * 0.28;
  const d = distance(ball.x, ball.y, leadX, leadY);
  const speed = clamp(d * SHOT.passSpeedPerPixel, SHOT.passMinSpeed, SHOT.passMaxSpeed);
  const angle = angleTo(ball.x, ball.y, leadX, leadY);
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.owner = -1;
  ball.lastTouch = p.team;
  ball.lastPlayer = passerIdx;
  ball.lastKicker = passerIdx;
  ball.noTouchT = 0.14;
  ball.passTarget = targetIdx;
  ball.flame = false;
  p.kickT = 0.22;
  p.face = angle;
  state.events.push('pass');
}

function bestPassTarget(state, passerIdx, aimX, aimY) {
  const p = state.players[passerIdx];
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 1; i < FORMATION.length; i++) {
    const idx = playerIndex(p.team, i);
    if (idx === passerIdx) continue;
    const mate = state.players[idx];
    const toMate = angleTo(p.x, p.y, mate.x, mate.y);
    const toAim = angleTo(p.x, p.y, aimX, aimY);
    const align = Math.cos(angleDifference(toMate, toAim));
    const d = distance(p.x, p.y, mate.x, mate.y);
    // Prefer men in the aimed direction, a little forward, not too far.
    const forward = (mate.x - p.x) * TEAMS[p.team].attackDir;
    const score = align * 240 + forward * 0.25 - d * 0.22;
    if (score > bestScore) {
      bestScore = score;
      best = idx;
    }
  }
  return best;
}

function mostOpenTeammate(state, passerIdx) {
  const p = state.players[passerIdx];
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 1; i < FORMATION.length; i++) {
    const idx = playerIndex(p.team, i);
    if (idx === passerIdx) continue;
    const mate = state.players[idx];
    let nearestFoe = Infinity;
    for (let j = 1; j < FORMATION.length; j++) {
      const foe = state.players[playerIndex(1 - p.team, j)];
      nearestFoe = Math.min(nearestFoe, distance(mate.x, mate.y, foe.x, foe.y));
    }
    const forward = (mate.x - p.x) * TEAMS[p.team].attackDir;
    const score = nearestFoe + forward * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = idx;
    }
  }
  return best;
}

function stealBall(state, defenderIdx) {
  const ball = state.ball;
  const previous = ball.owner;
  ball.owner = defenderIdx;
  ball.lastTouch = state.players[defenderIdx].team;
  ball.lastPlayer = defenderIdx;
  ball.passTarget = -1;
  ball.flame = false;
  ball.shieldT = 0.35;
  if (previous >= 0) state.players[previous].stumbleT = 0.45;
  state.events.push('steal');
  pickControlled(state);
}

function stepControlledPlayer(state, input, dt) {
  const idx = state.controlled;
  const p = state.players[idx];
  const ball = state.ball;
  const mine = ball.owner === idx;
  const moveX = clamp(input.moveX || 0, -1, 1);
  const moveY = clamp(input.moveY || 0, -1, 1);
  const moving = Math.hypot(moveX, moveY) > 0.05;
  let speed = input.sprint ? SPEEDS.playerSprint : SPEEDS.player;
  if (mine) speed = input.sprint ? SPEEDS.carrierSprint : SPEEDS.carrier;
  if (p.stumbleT > 0) speed *= 0.45;

  if (mine && input.shootHeld) {
    // Charging a shot: slow down, face the aim, fill the meter.
    speed *= 0.42;
    state.charge.active = true;
    state.charge.power = clamp(state.charge.power + dt / SHOT.chargeSeconds, 0, 1);
    state.charge.aimX = input.aimX;
    state.charge.aimY = input.aimY;
    p.face = angleTo(p.x, p.y, input.aimX, input.aimY);
  }
  if (mine && state.charge.active && !input.shootHeld) {
    shootBall(state, idx, state.charge.aimX, state.charge.aimY, state.charge.power);
    state.charge.active = false;
    state.charge.power = 0;
  }
  if (mine && input.passPressed) {
    const target = bestPassTarget(state, idx, input.aimX, input.aimY);
    if (target >= 0) passBall(state, idx, target);
    state.charge.active = false;
    state.charge.power = 0;
  }
  if (!mine && ball.owner >= 0 && input.shootPressed && p.lungeCooldown <= 0) {
    // Tackle lunge toward the carrier.
    const carrier = state.players[ball.owner];
    const angle = angleTo(p.x, p.y, carrier.x, carrier.y);
    p.vx = Math.cos(angle) * SPEEDS.lunge;
    p.vy = Math.sin(angle) * SPEEDS.lunge;
    p.face = angle;
    p.lungeT = 0.22;
    p.lungeCooldown = 1.0;
    state.events.push('lunge');
  }

  if (p.lungeT <= 0) {
    if (moving) {
      const len = Math.hypot(moveX, moveY);
      approachVelocity(p, (moveX / len) * speed, (moveY / len) * speed, dt);
      if (!state.charge.active) p.face = Math.atan2(moveY, moveX);
    } else {
      approachVelocity(p, 0, 0, dt);
    }
  }
}

function keeperTarget(state, keeper) {
  const ball = state.ball;
  const lineX = goalLineX(keeper.team);
  const dir = TEAMS[keeper.team].attackDir;
  const homeX = lineX + dir * 18;
  const homeY = clamp(ball.y, GOAL.mouthTop - 14, GOAL.mouthBottom + 14);
  const ballDist = distance(keeper.x, keeper.y, ball.x, ball.y);
  const ballComing =
    ball.owner < 0 && (dir > 0 ? ball.vx < -40 : ball.vx > 40);
  if (ball.owner < 0 && ballDist < 150 && !ballComing) {
    // Loose ball close to goal: come and claim it.
    return { x: ball.x, y: ball.y, speed: SPEEDS.keeper };
  }
  return { x: homeX, y: homeY, speed: SPEEDS.keeper };
}

function aiCarrierDecide(state, idx) {
  const p = state.players[idx];
  const ball = state.ball;
  const goalX = attackGoalX(p.team);
  const distGoal = distance(p.x, p.y, goalX, PITCH_CY);
  const keeper = state.players[playerIndex(1 - p.team, 0)];
  // Shoot when in range: aim for the corner away from the keeper.
  if (distGoal < 360 && nextRandom(state) < 0.9) {
    const aimY =
      keeper.y < PITCH_CY
        ? GOAL.mouthBottom - 16
        : GOAL.mouthTop + 16;
    const error = randomRange(state, -22, 22);
    const power = clamp(0.5 + distGoal / 600, 0.5, 1);
    shootBall(state, idx, goalX, aimY + error, power);
    return;
  }
  // Under pressure: pass to the most open man.
  const presser = nearestOutfield(state, 1 - p.team, p.x, p.y, -1);
  const pressDist =
    presser >= 0
      ? distance(p.x, p.y, state.players[presser].x, state.players[presser].y)
      : Infinity;
  if (pressDist < 105 && nextRandom(state) < 0.75) {
    const target = mostOpenTeammate(state, idx);
    if (target >= 0) {
      passBall(state, idx, target);
      return;
    }
  }
  void ball;
}

function aiPlayerTarget(state, idx, dt) {
  const p = state.players[idx];
  const ball = state.ball;
  const myTeam = p.team;
  const dir = TEAMS[myTeam].attackDir;
  if (p.role === 'GK') return keeperTarget(state, p);

  const ownerTeam = ball.owner >= 0 ? state.players[ball.owner].team : -1;
  const homeShiftX = (ball.x - PITCH_CX) * 0.16;

  if (ball.owner === idx) {
    // Dribble at the goal, steering away from the nearest defender.
    if (p.decideT <= 0) {
      p.decideT = 0.18;
      aiCarrierDecide(state, idx);
      if (ball.owner !== idx) return { x: p.x, y: p.y, speed: SPEEDS.ai };
    }
    const goalX = attackGoalX(myTeam);
    let tx = goalX;
    let ty = PITCH_CY + clamp((p.y - PITCH_CY) * 0.4, -60, 60);
    let speed = SPEEDS.aiCarrier;
    const presser = nearestOutfield(state, 1 - myTeam, p.x, p.y, -1);
    if (presser >= 0) {
      const foe = state.players[presser];
      const d = distance(p.x, p.y, foe.x, foe.y);
      if (d < 130) {
        // Sidestep away from the presser and burst past him.
        ty += (p.y < foe.y ? -1 : 1) * 125;
        tx += dir * 40;
        speed = SPEEDS.aiCarrier + 38;
      }
    }
    return { x: tx, y: clamp(ty, PITCH.top + 30, PITCH.bottom - 30), speed };
  }

  if (ball.owner < 0) {
    // Loose ball: the pass target and each side's nearest man chase it.
    if (ball.passTarget === idx) {
      return { x: ball.x + ball.vx * 0.12, y: ball.y + ball.vy * 0.12, speed: SPEEDS.ai };
    }
    const chaser = nearestOutfield(state, myTeam, ball.x, ball.y, -1);
    if (chaser === idx) {
      return { x: ball.x + ball.vx * 0.15, y: ball.y + ball.vy * 0.15, speed: SPEEDS.ai };
    }
    return { x: p.home.x + homeShiftX, y: p.home.y, speed: SPEEDS.ai * 0.8 };
  }

  if (ownerTeam === myTeam) {
    // Support: hold shape pushed toward the ball side, forward runs ahead.
    let tx = p.home.x + homeShiftX + dir * 36;
    let ty = p.home.y + (ball.y - p.home.y) * 0.14;
    if (p.role === 'FW') {
      tx = clamp(ball.x + dir * 150, PITCH.left + 60, PITCH.right - 60);
      ty = PITCH_CY + (p.y < PITCH_CY ? -70 : 70);
    }
    return { x: tx, y: ty, speed: SPEEDS.ai * 0.85 };
  }

  // Defending: nearest presses, second contains, the rest hold shape.
  const carrier = state.players[ball.owner];
  const presser = nearestOutfield(state, myTeam, carrier.x, carrier.y, -1);
  if (presser === idx) {
    return {
      x: carrier.x + carrier.vx * 0.14,
      y: carrier.y + carrier.vy * 0.14,
      speed: SPEEDS.aiPress,
    };
  }
  const second = nearestOutfield(state, myTeam, carrier.x, carrier.y, presser);
  if (second === idx) {
    const gx = goalLineX(myTeam);
    // In the final third the second man double-teams instead of containing.
    const carrierThreat = Math.abs(carrier.x - gx) < 380;
    if (carrierThreat) {
      return {
        x: carrier.x + carrier.vx * 0.1,
        y: carrier.y + carrier.vy * 0.1,
        speed: SPEEDS.aiPress - 14,
      };
    }
    return {
      x: (carrier.x + gx) / 2,
      y: (carrier.y + PITCH_CY) / 2,
      speed: SPEEDS.ai * 0.9,
    };
  }
  return {
    x: p.home.x + homeShiftX - dir * 24,
    y: p.home.y + (ball.y - p.home.y) * 0.1,
    speed: SPEEDS.ai * 0.8,
  };
}

function stepAiPlayers(state, dt) {
  for (let idx = 0; idx < state.players.length; idx++) {
    if (idx === state.controlled) continue;
    const p = state.players[idx];
    const target = aiPlayerTarget(state, idx, dt);
    let speed = target.speed;
    if (p.stumbleT > 0) speed *= 0.45;
    moveToward(p, target.x, target.y, speed, dt);
  }
}

function stepBallOwned(state, dt) {
  const ball = state.ball;
  const owner = state.players[ball.owner];
  const prevX = ball.x;
  const reach = PLAYER_RADIUS + BALL_RADIUS + 1;
  ball.x = owner.x + Math.cos(owner.face) * reach;
  ball.y = owner.y + Math.sin(owner.face) * reach;
  ball.vx = owner.vx;
  ball.vy = owner.vy;
  ball.y = clamp(ball.y, PITCH.top + BALL_RADIUS, PITCH.bottom - BALL_RADIUS);
  // Dribbling over an end line counts exactly like a loose ball crossing:
  // a goal in the mouth, otherwise a corner or a goal kick.
  const crossedLeft = prevX > PITCH.left && ball.x <= PITCH.left;
  const crossedRight = prevX < PITCH.right && ball.x >= PITCH.right;
  if (crossedLeft || crossedRight) {
    ball.lastTouch = owner.team;
    endLineEvent(state, crossedLeft ? 0 : 1, ball.y);
    return;
  }
  ball.x = clamp(ball.x, PITCH.left - 6, PITCH.right + 6);
  if (ball.shieldT > 0) {
    ball.shieldT -= dt;
    return; // freshly won possession cannot be stolen back at once
  }

  // Defenders try to steal.
  for (let idx = 0; idx < state.players.length; idx++) {
    const d = state.players[idx];
    if (d.team === owner.team || d.role === 'GK') continue;
    if (d.stumbleT > 0) continue;
    const dist = distance(d.x, d.y, owner.x, owner.y);
    const lunging = d.lungeT > 0;
    const radius = lunging ? LUNGE_STEAL_RADIUS + PLAYER_RADIUS : STEAL_RADIUS + PLAYER_RADIUS;
    if (dist < radius) {
      if (lunging) {
        stealBall(state, idx);
        return;
      }
      if (nextRandom(state) < 0.34 * dt) {
        stealBall(state, idx);
        return;
      }
    }
  }
}

function endLineEvent(state, side, crossY) {
  // The ball has crossed an end line: a goal inside the mouth, otherwise
  // a corner or a goal kick by who touched it last.
  const ball = state.ball;
  const defendingTeam = side === 0 ? 0 : 1;
  const inMouth = crossY > GOAL.mouthTop + 2 && crossY < GOAL.mouthBottom - 2;
  if (inMouth) {
    ball.x =
      side === 0
        ? PITCH.left - GOAL.depth + BALL_RADIUS + 4
        : PITCH.right + GOAL.depth - BALL_RADIUS - 4;
    ball.y = clamp(crossY, GOAL.mouthTop + BALL_RADIUS, GOAL.mouthBottom - BALL_RADIUS);
    ball.vx *= 0.12;
    ball.vy *= 0.12;
    onGoal(state, 1 - defendingTeam);
    return;
  }
  if (ball.lastTouch === defendingTeam) {
    const cornerY = crossY < PITCH_CY ? PITCH.top + 16 : PITCH.bottom - 16;
    const cornerX = side === 0 ? PITCH.left + 16 : PITCH.right - 16;
    startSetPiece(state, 'corner', 1 - defendingTeam, cornerX, cornerY);
  } else {
    const kickX = goalLineX(defendingTeam) + TEAMS[defendingTeam].attackDir * 66;
    startSetPiece(state, 'goalkick', defendingTeam, kickX, PITCH_CY);
  }
}

function resolveBeyondLine(state) {
  // After a placement (post bounce, deflection) the ball may sit beyond a
  // line without an integration crossing; resolve it the same way.
  const ball = state.ball;
  if (ball.x <= PITCH.left) {
    endLineEvent(state, 0, ball.y);
    return true;
  }
  if (ball.x >= PITCH.right) {
    endLineEvent(state, 1, ball.y);
    return true;
  }
  return false;
}

function deflectOffPlayer(state, idx) {
  const ball = state.ball;
  const p = state.players[idx];
  const nx = ball.x - p.x;
  const ny = ball.y - p.y;
  const d = Math.hypot(nx, ny) || 1;
  const ux = nx / d;
  const uy = ny / d;
  const dot = ball.vx * ux + ball.vy * uy;
  ball.vx = (ball.vx - 2 * dot * ux) * 0.55;
  ball.vy = (ball.vy - 2 * dot * uy) * 0.55;
  ball.x = p.x + ux * (PLAYER_RADIUS + BALL_RADIUS + 1);
  ball.y = clamp(
    p.y + uy * (PLAYER_RADIUS + BALL_RADIUS + 1),
    PITCH.top + BALL_RADIUS,
    PITCH.bottom - BALL_RADIUS,
  );
  ball.lastTouch = p.team;
  ball.lastPlayer = idx;
  ball.passTarget = -1;
  ball.flame = false;
  state.events.push('bounce');
  resolveBeyondLine(state);
}

function keeperSaveCheck(state, idx) {
  const ball = state.ball;
  const keeper = state.players[idx];
  const dir = TEAMS[keeper.team].attackDir;
  const towardGoal = dir > 0 ? ball.vx < -60 : ball.vx > 60;
  if (!towardGoal) return false;
  const d = distance(keeper.x, keeper.y, ball.x, ball.y);
  if (d > KEEPER_SAVE_RADIUS + BALL_RADIUS) return false;
  const speed = Math.hypot(ball.vx, ball.vy);
  const saveChance = clamp(1.12 - speed / 1500 - d / 340, 0.22, 0.97);
  keeper.diveT = 0.42;
  keeper.diveDir = ball.y < keeper.y ? -1 : 1;
  if (nextRandom(state) > saveChance) return false; // beaten: the shot flies on
  // Parry it wide and upfield.
  const side = ball.y < PITCH_CY ? -1 : 1;
  ball.vx = dir * randomRange(state, 220, 360);
  ball.vy = side * randomRange(state, 180, 320);
  ball.x = clamp(
    keeper.x + dir * (KEEPER_SAVE_RADIUS + BALL_RADIUS + 2),
    PITCH.left + BALL_RADIUS,
    PITCH.right - BALL_RADIUS,
  );
  ball.lastTouch = keeper.team;
  ball.lastPlayer = idx;
  ball.passTarget = -1;
  ball.flame = false;
  ball.noTouchT = 0.1;
  ball.lastKicker = idx;
  state.saves[keeper.team] += 1;
  state.events.push('save');
  spawnParticles(state, 'dust', ball.x, ball.y, 5, 80);
  return true;
}

function onGoal(state, scoringTeam) {
  state.score[scoringTeam] += 1;
  state.phase = 'goal';
  state.phaseT = 0;
  state.scorer = state.ball.lastPlayer;
  state.endAfterGoal =
    state.goldenGoal || state.clock >= MATCH_SECONDS;
  const scorerName =
    state.scorer >= 0 ? `No. ${state.players[state.scorer].num} scores` : '';
  showBanner(
    state,
    'GOAL!',
    `${TEAMS[scoringTeam].name} ${state.score[0]}–${state.score[1]} ${TEAMS[1 - scoringTeam].name}${scorerName ? ' · ' + scorerName : ''}`,
  );
  state.events.push('goal');
  for (const p of state.players) {
    if (p.team === scoringTeam) p.celebrateT = GOAL_CELEBRATION_SECONDS;
  }
  spawnParticles(state, 'confetti', state.ball.x, state.ball.y, 90, 320);
  spawnParticles(state, 'confetti', PITCH_CX, PITCH_CY - 120, 40, 260);
}

function startSetPiece(state, kind, team, ballX, ballY) {
  state.phase = 'setpiece';
  state.phaseT = 0;
  state.setPiece = { kind, team, t: SET_PIECE_SECONDS, x: ballX, y: ballY };
  const ball = state.ball;
  ball.x = ballX;
  ball.y = ballY;
  ball.vx = 0;
  ball.vy = 0;
  ball.owner = -1;
  ball.passTarget = -1;
  ball.flame = false;
  if (kind === 'corner') {
    const takerIdx = nearestOutfield(state, team, ballX, ballY, -1);
    const taker = state.players[takerIdx];
    taker.x = ballX - TEAMS[team].attackDir * 20;
    taker.y = ballY + (ballY < PITCH_CY ? 20 : -20);
    state.setPiece.taker = takerIdx;
    showBanner(state, 'CORNER', `${TEAMS[team].name} to take it`);
    state.events.push('corner');
  } else {
    const keeper = state.players[playerIndex(team, 0)];
    keeper.x = ballX - TEAMS[team].attackDir * 22;
    keeper.y = ballY;
    state.setPiece.taker = playerIndex(team, 0);
    showBanner(state, 'GOAL KICK', `${TEAMS[team].name} ball`);
    state.events.push('goalkick');
  }
}

function executeSetPiece(state) {
  const sp = state.setPiece;
  const ball = state.ball;
  const dir = TEAMS[sp.team].attackDir;
  if (sp.kind === 'corner') {
    const goalX = attackGoalX(sp.team);
    const targetX = goalX - dir * randomRange(state, 90, 150);
    const targetY = PITCH_CY + randomRange(state, -70, 70);
    const angle = angleTo(ball.x, ball.y, targetX, targetY);
    const speed = 520;
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
    ball.lastTouch = sp.team;
    ball.lastPlayer = sp.taker;
    ball.lastKicker = sp.taker;
    ball.noTouchT = 0.2;
    state.players[sp.taker].kickT = 0.3;
    state.events.push('pass');
  } else {
    const targetX = PITCH_CX + dir * randomRange(state, 40, 160);
    const targetY = PITCH_CY + randomRange(state, -150, 150);
    const angle = angleTo(ball.x, ball.y, targetX, targetY);
    const speed = 640;
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
    ball.lastTouch = sp.team;
    ball.lastPlayer = sp.taker;
    ball.lastKicker = sp.taker;
    ball.noTouchT = 0.2;
    state.players[sp.taker].kickT = 0.3;
    state.events.push('kick');
  }
  state.setPiece = null;
  state.phase = 'play';
  state.phaseT = 0;
}

function stepBallLoose(state, dt) {
  const ball = state.ball;
  const prevX = ball.x;
  const prevY = ball.y;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const damp = Math.exp(-BALL_FRICTION * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  if (Math.hypot(ball.vx, ball.vy) < 7) {
    ball.vx = 0;
    ball.vy = 0;
  }
  if (ball.flame && Math.hypot(ball.vx, ball.vy) > 480) {
    spawnParticles(state, 'flame', ball.x, ball.y, 2, 26);
  } else if (ball.flame) {
    ball.flame = false;
  }
  if (ball.noTouchT > 0) ball.noTouchT -= dt;

  // Top and bottom boards bounce.
  if (ball.y < PITCH.top + BALL_RADIUS) {
    ball.y = PITCH.top + BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * WALL_BOUNCE;
    state.events.push('bounce');
  } else if (ball.y > PITCH.bottom - BALL_RADIUS) {
    ball.y = PITCH.bottom - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * WALL_BOUNCE;
    state.events.push('bounce');
  }

  // Posts clang.
  const posts = [
    { x: PITCH.left, y: GOAL.mouthTop },
    { x: PITCH.left, y: GOAL.mouthBottom },
    { x: PITCH.right, y: GOAL.mouthTop },
    { x: PITCH.right, y: GOAL.mouthBottom },
  ];
  for (const post of posts) {
    const d = distance(ball.x, ball.y, post.x, post.y);
    if (d < GOAL.postRadius + BALL_RADIUS && d > 0.01) {
      const ux = (ball.x - post.x) / d;
      const uy = (ball.y - post.y) / d;
      const dot = ball.vx * ux + ball.vy * uy;
      ball.vx = (ball.vx - 2 * dot * ux) * 0.8;
      ball.vy = (ball.vy - 2 * dot * uy) * 0.8;
      ball.x = post.x + ux * (GOAL.postRadius + BALL_RADIUS + 1);
      ball.y = post.y + uy * (GOAL.postRadius + BALL_RADIUS + 1);
      state.events.push('post');
    }
  }

  // End lines: goal, corner or goal kick.
  const crossedLeft = prevX > PITCH.left && ball.x <= PITCH.left;
  const crossedRight = prevX < PITCH.right && ball.x >= PITCH.right;
  if (crossedLeft || crossedRight) {
    const t = crossedLeft
      ? (prevX - PITCH.left) / (prevX - ball.x || 1)
      : (PITCH.right - prevX) / (ball.x - prevX || 1);
    const crossY = prevY + (ball.y - prevY) * clamp(t, 0, 1);
    endLineEvent(state, crossedLeft ? 0 : 1, crossY);
    return;
  }
  // A post bounce may have placed the ball beyond a line.
  if (resolveBeyondLine(state)) return;
  // Safety clamp: the ball never leaves the stage.
  ball.x = clamp(ball.x, PITCH.left - GOAL.depth, PITCH.right + GOAL.depth);
  ball.y = clamp(ball.y, PITCH.top + BALL_RADIUS, PITCH.bottom - BALL_RADIUS);

  // Players meet the loose ball.
  const speed = Math.hypot(ball.vx, ball.vy);
  for (let idx = 0; idx < state.players.length; idx++) {
    const p = state.players[idx];
    const d = distance(p.x, p.y, ball.x, ball.y);
    if (p.role === 'GK') {
      if (keeperSaveCheck(state, idx)) return;
      if (d < PLAYER_RADIUS + BALL_RADIUS + 3 && speed < PICKUP_MAX_SPEED) {
        if (ball.noTouchT > 0 && ball.lastKicker === idx) continue;
        ball.owner = idx;
        ball.lastTouch = p.team;
        ball.lastPlayer = idx;
        ball.passTarget = -1;
        state.events.push('claim');
        // Keeper distributes quickly.
        const target = mostOpenTeammate(state, idx);
        if (target >= 0) passBall(state, idx, target);
        return;
      }
      continue;
    }
    if (d < PLAYER_RADIUS + BALL_RADIUS + 3) {
      if (ball.noTouchT > 0 && ball.lastKicker === idx) continue;
      if (speed < PICKUP_MAX_SPEED) {
        ball.owner = idx;
        ball.lastTouch = p.team;
        ball.lastPlayer = idx;
        ball.passTarget = -1;
        ball.flame = false;
        ball.shieldT = 0.35;
        p.face = speed > 30 ? Math.atan2(ball.vy, ball.vx) : p.face;
        state.events.push('control');
        pickControlled(state);
        return;
      }
      deflectOffPlayer(state, idx);
      return;
    }
  }
}

function stepClock(state, dt) {
  if (state.phase !== 'play' && state.phase !== 'setpiece') return;
  state.clock += dt;
  if (state.clock >= GOLDEN_GOAL_CAP_SECONDS) {
    finishMatch(state);
    return;
  }
  if (state.clock >= MATCH_SECONDS) {
    if (state.score[0] !== state.score[1]) {
      finishMatch(state);
    } else if (!state.goldenGoal) {
      state.goldenGoal = true;
      showBanner(state, 'GOLDEN GOAL', 'Next goal wins the match');
      state.events.push('golden');
    }
  }
}

function finishMatch(state) {
  state.phase = 'fulltime';
  state.phaseT = 0;
  state.charge.active = false;
  state.events.push('whistle_end');
}

export function winnerOf(state) {
  if (state.score[0] > state.score[1]) return 0;
  if (state.score[1] > state.score[0]) return 1;
  return -1;
}

export function stepMatch(state, input, dt) {
  state.events = [];
  state.phaseT += dt;
  state.banner.t += dt;
  state.lastShot.t += dt;

  if (state.phase === 'title') {
    if (input.startPressed) {
      state.phase = 'play';
      state.phaseT = 0;
      showBanner(state, 'KICK OFF', 'Tigers vs Dragons · 2:00 on the clock');
      state.events.push('whistle_start');
    }
    stepParticles(state, dt);
    return state;
  }

  if (state.phase === 'fulltime') {
    if (input.restartPressed) {
      const fresh = createMatch(state.rngState + 7919);
      Object.assign(state, fresh);
      state.phase = 'play';
      showBanner(state, 'KICK OFF', 'Rematch · Tigers vs Dragons');
      state.events.push('whistle_start');
    }
    stepParticles(state, dt);
    return state;
  }

  if (state.phase === 'goal') {
    // The ball settles in the net while the scorers celebrate.
    state.ball.vx *= Math.exp(-6 * dt);
    state.ball.vy *= Math.exp(-6 * dt);
    state.ball.x += state.ball.vx * dt;
    state.ball.y += state.ball.vy * dt;
    if (state.ball.x < PITCH.left) {
      state.ball.x = clamp(state.ball.x, PITCH.left - GOAL.depth + BALL_RADIUS, PITCH.left);
    } else if (state.ball.x > PITCH.right) {
      state.ball.x = clamp(state.ball.x, PITCH.right, PITCH.right + GOAL.depth - BALL_RADIUS);
    }
    state.ball.y = clamp(state.ball.y, GOAL.mouthTop + BALL_RADIUS, GOAL.mouthBottom - BALL_RADIUS);
    for (const p of state.players) integratePlayer(p, dt);
    stepParticles(state, dt);
    if (state.phaseT >= GOAL_CELEBRATION_SECONDS) {
      if (state.endAfterGoal) {
        finishMatch(state);
      } else {
        const conceding = state.scorer >= 0 ? 1 - state.players[state.scorer].team : 0;
        resetKickoff(state, conceding);
        state.phase = 'play';
        state.phaseT = 0;
        showBanner(state, 'KICK OFF', `${TEAMS[conceding].name} to restart`);
        state.events.push('whistle_start');
      }
    }
    return state;
  }

  // play and setpiece share player movement; setpiece freezes the ball.
  stepClock(state, dt);
  if (state.phase === 'fulltime') return state;

  if (state.phase === 'play') {
    pickControlled(state);
    stepControlledPlayer(state, input, dt);
  }
  stepAiPlayers(state, dt);
  for (const p of state.players) integratePlayer(p, dt);
  separatePlayers(state);

  if (state.phase === 'setpiece') {
    state.setPiece.t -= dt;
    if (state.setPiece.t <= 0) executeSetPiece(state);
  } else if (state.ball.owner >= 0) {
    stepBallOwned(state, dt);
  } else {
    stepBallLoose(state, dt);
  }

  stepParticles(state, dt);
  return state;
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}
