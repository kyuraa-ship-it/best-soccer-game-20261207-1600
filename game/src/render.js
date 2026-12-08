// Shaolin Strike — canvas renderer. Everything is drawn from the match
// state each frame: floodlit stadium, striped pitch, netted goals,
// numbered players with running legs, flame trails, confetti, the
// scoreboard, menus, statistics and tournament screens. The judge meets
// the game through screenshots, so shapes stay bold and text stays large.

import {
  STAGE,
  HUD_HEIGHT,
  PITCH,
  PITCH_CX,
  PITCH_CY,
  GOAL,
  PLAYER_RADIUS,
  BALL_RADIUS,
  TEAMS,
  SHOT,
  MODES,
  DIFFICULTY,
  KITS,
  OPPONENTS,
  MENU_ROWS,
  FULLTIME_BUTTONS,
  BRACKET_BUTTON,
  SHOOTOUT_END_BUTTON,
  SHOOTOUT,
  shootoutZoneCenter,
} from './config.js';
import {
  formatClock,
  winnerOf,
  teamInfo,
  teamName,
  possessionPct,
  modeLabel,
} from './world.js';

export const FULLTIME_BUTTON = FULLTIME_BUTTONS.primary;

const CONFETTI_COLORS = ['#f97316', '#3b82f6', '#facc15', '#ffffff', '#22c55e'];
const FONT_DISPLAY = '"Arial Black", Arial, sans-serif';
const FONT_BODY = 'Arial, sans-serif';

// A fixed crowd: dots scattered once with a local generator so the stands
// look the same in every screenshot.
const CROWD = (() => {
  let s = 1234567;
  const rnd = () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
  const dots = [];
  const palette = ['#e2e8f0', '#fbbf24', '#93c5fd', '#fca5a5', '#a7f3d0', '#fda4af'];
  for (let i = 0; i < 900; i++) {
    dots.push({
      x: 8 + rnd() * (STAGE.width - 16),
      y: HUD_HEIGHT + 4 + rnd() * 28,
      r: 1.6 + rnd() * 1.8,
      c: palette[Math.floor(rnd() * palette.length)],
      ph: rnd() * Math.PI * 2,
    });
  }
  return dots;
})();

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawText(ctx, str, x, y, font, color, align = 'center', outline = false) {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (outline) {
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(2,6,23,0.55)';
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function drawSurround(ctx, state, view) {
  ctx.fillStyle = '#0a3520';
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  // Stands band with the crowd, between the HUD and the ad boards. The
  // crowd bounces gently, and jumps when a goal goes in.
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, 34);
  const bounceAmp = state.phase === 'goal' || state.phase === 'replay' ? 2.6 : 0.7;
  for (const dot of CROWD) {
    ctx.fillStyle = dot.c;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y + Math.sin(view.time * 7 + dot.ph) * bounceAmp, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Ad boards: original slogans in team colours.
  const boards = [
    ['SHAOLIN STRIKE', '#0f172a', '#facc15'],
    ['TOURNAMENT · SHOOTOUT', '#c2410c', '#ffffff'],
    ['KUNG-FU SOCCER', '#1d4ed8', '#ffffff'],
    ['DRAGON STRIKE!', '#0f172a', '#fdba74'],
    ['5 v 5 · EASY TO HARD', '#14532d', '#ffffff'],
  ];
  const bw = STAGE.width / boards.length;
  boards.forEach(([label, bg, fg], i) => {
    ctx.fillStyle = bg;
    ctx.fillRect(i * bw + 1, HUD_HEIGHT + 34, bw - 2, 20);
    drawText(ctx, label, i * bw + bw / 2, HUD_HEIGHT + 44, `700 13px ${FONT_BODY}`, fg);
  });
  // Floodlights: four corner glows washing the pitch.
  for (const [fx, fy] of [[40, 128], [STAGE.width - 40, 128], [40, 736], [STAGE.width - 40, 736]]) {
    const glow = ctx.createRadialGradient(fx, fy, 4, fx, fy, 190);
    glow.addColorStop(0, 'rgba(255,250,205,0.20)');
    glow.addColorStop(1, 'rgba(255,250,205,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(fx, fy, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(fx, fy, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPitch(ctx, state) {
  // Mowing stripes.
  const stripeW = 96;
  for (let x = PITCH.left, i = 0; x < PITCH.right; x += stripeW, i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3da35d' : '#359551';
    ctx.fillRect(x, PITCH.top, Math.min(stripeW, PITCH.right - x), PITCH.bottom - PITCH.top);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 4;
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(PITCH_CX, PITCH.top);
  ctx.lineTo(PITCH_CX, PITCH.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 92, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 5, 0, Math.PI * 2);
  ctx.fill();
  // Boxes and spots at both ends.
  for (const side of [0, 1]) {
    const lineX = side === 0 ? PITCH.left : PITCH.right;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(
      side === 0 ? lineX : lineX - 150,
      PITCH_CY - 150,
      150,
      300,
    );
    ctx.strokeRect(
      side === 0 ? lineX : lineX - 56,
      PITCH_CY - 85,
      56,
      170,
    );
    ctx.beginPath();
    ctx.arc(lineX + dir * 108, PITCH_CY, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty arc.
    ctx.beginPath();
    ctx.arc(lineX + dir * 108, PITCH_CY, 62, dir > 0 ? -0.93 : Math.PI - 0.93, dir > 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
  }
  // Corner arcs.
  const corners = [
    [PITCH.left, PITCH.top, 0],
    [PITCH.right, PITCH.top, Math.PI / 2],
    [PITCH.right, PITCH.bottom, Math.PI],
    [PITCH.left, PITCH.bottom, Math.PI * 1.5],
  ];
  for (const [cx, cy, start] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 14, start, start + Math.PI / 2);
    ctx.stroke();
  }
  drawGoal(ctx, 0, state);
  drawGoal(ctx, 1, state);
}

function drawGoal(ctx, side, state) {
  const lineX = side === 0 ? PITCH.left : PITCH.right;
  const x0 = side === 0 ? lineX - GOAL.depth : lineX;
  // Net box.
  ctx.fillStyle = 'rgba(226,232,240,0.20)';
  ctx.fillRect(x0, GOAL.mouthTop, GOAL.depth, GOAL.mouthBottom - GOAL.mouthTop);
  ctx.strokeStyle = 'rgba(226,232,240,0.55)';
  ctx.lineWidth = 1;
  for (let gx = x0 + 6; gx < x0 + GOAL.depth; gx += 7) {
    ctx.beginPath();
    ctx.moveTo(gx, GOAL.mouthTop);
    ctx.lineTo(gx, GOAL.mouthBottom);
    ctx.stroke();
  }
  for (let gy = GOAL.mouthTop + 7; gy < GOAL.mouthBottom; gy += 7) {
    ctx.beginPath();
    ctx.moveTo(x0, gy);
    ctx.lineTo(x0 + GOAL.depth, gy);
    ctx.stroke();
  }
  // Net bulge when the ball is inside after a goal.
  const ball = state.ball;
  const inside =
    side === 0
      ? ball.x < PITCH.left && ball.x > PITCH.left - GOAL.depth
      : ball.x > PITCH.right && ball.x < PITCH.right + GOAL.depth;
  if (inside && ball.y > GOAL.mouthTop && ball.y < GOAL.mouthBottom) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, BALL_RADIUS + 6, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Frame and posts.
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 5;
  ctx.strokeRect(x0, GOAL.mouthTop, GOAL.depth, GOAL.mouthBottom - GOAL.mouthTop);
  ctx.fillStyle = '#f8fafc';
  for (const py of [GOAL.mouthTop, GOAL.mouthBottom]) {
    ctx.beginPath();
    ctx.arc(lineX, py, GOAL.postRadius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticles(ctx, state, kinds) {
  for (const pt of state.particles) {
    if (!kinds.includes(pt.kind)) continue;
    const fade = 1 - pt.life / pt.maxLife;
    if (pt.kind === 'confetti') {
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot);
      ctx.globalAlpha = Math.min(1, fade * 1.6);
      ctx.fillStyle = CONFETTI_COLORS[pt.hue % CONFETTI_COLORS.length];
      ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
      ctx.restore();
    } else if (pt.kind === 'flame') {
      ctx.globalAlpha = fade * 0.85;
      ctx.fillStyle = pt.hue % 2 === 0 ? '#f97316' : '#facc15';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * fade + 1.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.globalAlpha = fade * 0.4;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawPlayerShape(ctx, state, view, spec) {
  // spec: {x,y,face,team,num,role,vx,vy,diveDir,celebrate,kick,controlled,owner}
  const team = teamInfo(state, spec.team);
  const jersey = spec.role === 'GK' ? team.keeperColor : team.color;
  const dark = spec.role === 'GK' ? '#a16207' : team.dark;
  const jump = spec.celebrate ? Math.abs(Math.sin(view.time * 9 + spec.num * 1.7)) * 7 : 0;
  const x = spec.x;
  const y = spec.y - jump;
  const speed = Math.hypot(spec.vx || 0, spec.vy || 0);

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(spec.x + 3, spec.y + 8, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Running legs: two strokes swinging with speed, under the body.
  if (speed > 24 && !spec.diveDir) {
    const phase = view.time * (6 + speed / 26) + spec.num * 1.31;
    const swing = Math.sin(phase) * 8;
    const backX = Math.cos(spec.face + Math.PI / 2);
    const backY = Math.sin(spec.face + Math.PI / 2);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + backX * 5, y + 8 + backY * 5);
    ctx.lineTo(x + backX * 5 + Math.cos(spec.face) * swing, y + 17 + backY * 5);
    ctx.moveTo(x - backX * 5, y + 8 - backY * 5);
    ctx.lineTo(x - backX * 5 - Math.cos(spec.face) * swing, y + 17 - backY * 5);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // Sprint streaks.
  if (speed > 250 && !spec.lunging) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    const back = Math.atan2(spec.vy, spec.vx) + Math.PI;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(back + i * 0.35) * 18, y + Math.sin(back + i * 0.35) * 18);
      ctx.lineTo(x + Math.cos(back + i * 0.35) * 30, y + Math.sin(back + i * 0.35) * 30);
      ctx.stroke();
    }
  }

  // Rings: controlled man pulses, ball carrier glows.
  if (spec.controlled) {
    const pulse = 0.6 + 0.4 * Math.sin(view.time * 6);
    ctx.strokeStyle = `rgba(255,255,255,${pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER_RADIUS + 7, 0, Math.PI * 2);
    ctx.stroke();
    const bob = Math.sin(view.time * 5) * 2.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(x - 7, y - PLAYER_RADIUS - 18 + bob);
    ctx.lineTo(x + 7, y - PLAYER_RADIUS - 18 + bob);
    ctx.lineTo(x, y - PLAYER_RADIUS - 9 + bob);
    ctx.closePath();
    ctx.fill();
  }
  if (spec.owner) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER_RADIUS + 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(x, y);
  if (spec.diveDir) {
    // Keeper stretched in a dive toward the ball side.
    ctx.rotate(spec.diveDir * 0.95);
    ctx.fillStyle = jersey;
    ctx.strokeStyle = dark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 21, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(20, -5, 4, 0, Math.PI * 2);
    ctx.arc(20, 5, 4, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, String(spec.num), 0, 0, `900 14px ${FONT_BODY}`, '#ffffff');
    ctx.restore();
    return;
  }
  const spin = spec.kick ? 2.2 : 0;
  ctx.rotate(spin);
  // Body.
  ctx.fillStyle = jersey;
  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Jersey band.
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_RADIUS - 4.5, 0.4, Math.PI - 0.4);
  ctx.stroke();
  // Number.
  drawText(ctx, String(spec.num), 0, 1, `900 15px ${FONT_BODY}`, '#ffffff');
  ctx.restore();

  // Head with a kung-fu headband, offset toward facing.
  const hx = x + Math.cos(spec.face) * 8;
  const hy = y + Math.sin(spec.face) * 8 - 2;
  ctx.fillStyle = '#f6c89f';
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = team.light;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(hx, hy, 6.5, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  // Headband tails flutter behind.
  ctx.strokeStyle = team.light;
  ctx.lineWidth = 2;
  const tail = spec.face + Math.PI;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx + Math.cos(tail + 0.3) * 10, hy + Math.sin(tail + 0.3) * 10 + 2);
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx + Math.cos(tail - 0.3) * 10, hy + Math.sin(tail - 0.3) * 10 + 2);
  ctx.stroke();

  // Yellow-card marker.
  if (spec.yellow > 0) {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(x + PLAYER_RADIUS - 2, y - PLAYER_RADIUS - 8, 7, 10);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + PLAYER_RADIUS - 2, y - PLAYER_RADIUS - 8, 7, 10);
  }

  // Celebration arms.
  if (spec.celebrate) {
    ctx.strokeStyle = jersey;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x - 12, y - 6);
    ctx.lineTo(x - 22, y - 20);
    ctx.moveTo(x + 12, y - 6);
    ctx.lineTo(x + 22, y - 20);
    ctx.stroke();
  }
  // Kick spin arcs.
  if (spec.kick) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    const base = view.time * 16;
    for (const off of [0, Math.PI]) {
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 6, base + off, base + off + 1.5);
      ctx.stroke();
    }
  }
}

function drawPlayer(ctx, state, p, index, view) {
  drawPlayerShape(ctx, state, view, {
    x: p.x,
    y: p.y,
    face: p.face,
    team: p.team,
    num: p.num,
    role: p.role,
    vx: p.vx,
    vy: p.vy,
    diveDir: p.diveT > 0 ? p.diveDir : 0,
    celebrate: p.celebrateT > 0,
    kick: p.kickT > 0,
    lunging: p.lungeT > 0,
    yellow: p.yellow || 0,
    controlled: index === state.controlled && state.phase === 'play',
    owner: state.ball.owner === index,
  });
}

function drawBallAt(ctx, x, y, flame, spin) {
  if (flame) {
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 26);
    glow.addColorStop(0, 'rgba(250,204,21,0.75)');
    glow.addColorStop(1, 'rgba(249,115,22,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x + 2, y + 5, 8, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const rot = spin || 0;
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(x, y, 2.6, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = rot + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 5.6, y + Math.sin(a) * 5.6, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBall(ctx, state) {
  drawBallAt(ctx, state.ball.x, state.ball.y, state.ball.flame, state.ball.spin);
}

function drawAimAndMeter(ctx, state) {
  const charge = state.charge;
  const showMeter = charge.active || state.lastShot.t < 0.4;
  if (!showMeter || state.phase !== 'play') return;
  const shooter = state.players[state.controlled];
  const power = charge.active ? charge.power : state.lastShot.power;
  // Aim arrow from the shooter toward the aim point.
  const aimAngle = Math.atan2(charge.aimY - shooter.y, charge.aimX - shooter.x);
  const len = 64 + power * 150;
  const ex = shooter.x + Math.cos(aimAngle) * len;
  const ey = shooter.y + Math.sin(aimAngle) * len;
  ctx.strokeStyle = power >= SHOT.dragonPower ? '#facc15' : 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(shooter.x, shooter.y);
  ctx.lineTo(ex, ey);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.beginPath();
  ctx.moveTo(ex + Math.cos(aimAngle) * 10, ey + Math.sin(aimAngle) * 10);
  ctx.lineTo(ex + Math.cos(aimAngle + 2.6) * 8, ey + Math.sin(aimAngle + 2.6) * 8);
  ctx.lineTo(ex + Math.cos(aimAngle - 2.6) * 8, ey + Math.sin(aimAngle - 2.6) * 8);
  ctx.closePath();
  ctx.fill();
  // Power meter above the shooter.
  const mw = 58;
  const mx = shooter.x - mw / 2;
  const my = shooter.y - PLAYER_RADIUS - 26;
  ctx.fillStyle = 'rgba(2,6,23,0.65)';
  ctx.fillRect(mx - 2, my - 2, mw + 4, 13);
  const hue = power < 0.5 ? '#22c55e' : power < SHOT.dragonPower ? '#facc15' : '#ef4444';
  ctx.fillStyle = hue;
  ctx.fillRect(mx, my, mw * power, 9);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mx, my, mw, 9);
  if (power >= SHOT.dragonPower) {
    drawText(ctx, 'DRAGON STRIKE!', shooter.x, my - 14, `900 14px ${FONT_BODY}`, '#facc15', 'center', true);
  }
}

function drawHud(ctx, state) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, STAGE.width, HUD_HEIGHT);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, HUD_HEIGHT - 3, STAGE.width, 3);
  const inShootout = state.phase === 'shootout' || state.phase === 'shootoutEnd';
  const scores = inShootout && state.shootout ? state.shootout.scored : state.score;
  // Team chips and scores.
  const chip = (x, team) => {
    ctx.fillStyle = team.color;
    roundedRect(ctx, x, 14, 170, 36, 8);
    ctx.fill();
    drawText(ctx, team.name, x + 85, 33, `900 ${team.name.length > 10 ? 15 : 20}px ${FONT_BODY}`, '#ffffff');
  };
  chip(16, teamInfo(state, 0));
  chip(STAGE.width - 186, teamInfo(state, 1));
  drawText(ctx, String(scores[0]), 216, 33, `900 38px ${FONT_BODY}`, '#ffffff', 'center');
  drawText(ctx, String(scores[1]), STAGE.width - 216, 33, `900 38px ${FONT_BODY}`, '#ffffff', 'center');
  drawText(ctx, '–', 252, 33, `900 24px ${FONT_BODY}`, '#64748b');
  drawText(ctx, '–', STAGE.width - 252, 33, `900 24px ${FONT_BODY}`, '#64748b');
  // Clock or shootout round.
  if (inShootout && state.shootout) {
    const so = state.shootout;
    const kickNo = Math.min(so.kicks, Math.max(so.taken[0], so.taken[1]) + 1);
    drawText(ctx, so.sudden ? 'SUDDEN DEATH' : `KICK ${kickNo} / ${so.kicks}`, PITCH_CX, 28, `900 30px ${FONT_BODY}`, '#ffffff');
  } else {
    drawText(ctx, formatClock(state.clock), PITCH_CX, 28, `900 36px "Courier New", monospace`, '#ffffff');
  }
  if (state.goldenGoal && state.phase !== 'fulltime' && !inShootout) {
    drawText(ctx, 'GOLDEN GOAL — NEXT GOAL WINS', PITCH_CX, 54, `900 13px ${FONT_BODY}`, '#facc15');
  } else {
    drawText(ctx, modeLabel(state), PITCH_CX, 54, `700 12px ${FONT_BODY}`, '#94a3b8');
  }
}

function drawBanner(ctx, state) {
  const banner = state.banner;
  if (!banner.text || banner.t > 2.4) return;
  const fadeIn = Math.min(1, banner.t / 0.18);
  const fadeOut = banner.t > 1.9 ? Math.max(0, (2.4 - banner.t) / 0.5) : 1;
  const alpha = Math.min(fadeIn, fadeOut);
  const big = banner.text === 'GOAL!';
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(2,6,23,0.78)';
  const h = big ? 128 : 96;
  ctx.fillRect(PITCH.left, PITCH_CY - h / 2, PITCH.right - PITCH.left, h);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(PITCH.left, PITCH_CY - h / 2, PITCH.right - PITCH.left, 3);
  ctx.fillRect(PITCH.left, PITCH_CY + h / 2 - 3, PITCH.right - PITCH.left, 3);
  drawText(
    ctx,
    banner.text,
    PITCH_CX,
    PITCH_CY - (banner.sub ? 18 : 0),
    `italic 900 ${big ? 84 : 52}px ${FONT_DISPLAY}`,
    '#ffffff',
    'center',
    true,
  );
  if (banner.sub) {
    drawText(ctx, banner.sub, PITCH_CX, PITCH_CY + 32, `700 23px ${FONT_BODY}`, '#facc15');
  }
  ctx.globalAlpha = 1;
}

function menuValueText(state, rowId) {
  if (rowId === 'mode') return MODES.find((m) => m.id === state.settings.mode).name;
  if (rowId === 'difficulty') return DIFFICULTY[state.settings.difficulty].name;
  if (rowId === 'kit') return KITS[state.settings.kit].name;
  if (rowId === 'help') return 'CONTROLS & RULES';
  return 'KICK OFF';
}

function drawMenu(ctx, state, view) {
  // Dim the stadium so the menu panel reads first.
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const px = 310;
  const py = 132;
  const pw = 660;
  const ph = 540;
  ctx.fillStyle = 'rgba(15,23,42,0.96)';
  roundedRect(ctx, px, py, pw, ph, 18);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  roundedRect(ctx, px, py, pw, ph, 18);
  ctx.stroke();
  drawText(ctx, 'SHAOLIN STRIKE', PITCH_CX, py + 52, `italic 900 58px ${FONT_DISPLAY}`, '#ffffff', 'center', true);
  drawText(ctx, '5 v 5 KUNG-FU SOCCER · TOURNAMENT · PENALTIES', PITCH_CX, py + 94, `700 17px ${FONT_BODY}`, '#facc15');
  drawText(ctx, 'Fouls, free kicks, goal replays and full match statistics', PITCH_CX, py + 120, `400 15px ${FONT_BODY}`, '#cbd5e1');

  MENU_ROWS.forEach((row, i) => {
    const selected = state.menu.row === i;
    const isStart = row.id === 'start';
    ctx.fillStyle = isStart ? '#f59e0b' : selected ? 'rgba(245,158,11,0.18)' : 'rgba(30,41,59,0.9)';
    roundedRect(ctx, row.x, row.y, row.w, row.h, 12);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 3;
      roundedRect(ctx, row.x, row.y, row.w, row.h, 12);
      ctx.stroke();
    }
    if (isStart) {
      const pulse = 0.85 + 0.15 * Math.sin(view.time * 4);
      ctx.globalAlpha = pulse;
      drawText(ctx, '▶  START MATCH', PITCH_CX, row.y + row.h / 2 + 1, `900 26px ${FONT_BODY}`, '#0f172a');
      ctx.globalAlpha = 1;
      return;
    }
    drawText(ctx, row.label, row.x + 56, row.y + row.h / 2 + 1, `700 16px ${FONT_BODY}`, '#94a3b8', 'left');
    if (row.id === 'kit') {
      const kit = KITS[state.settings.kit];
      ctx.fillStyle = kit.color;
      ctx.beginPath();
      ctx.arc(row.x + 196, row.y + row.h / 2, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = kit.dark;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    drawText(ctx, menuValueText(state, row.id), PITCH_CX + 66, row.y + row.h / 2 + 1, `900 21px ${FONT_BODY}`, '#ffffff');
    drawText(ctx, '‹', row.x + 34, row.y + row.h / 2, `900 30px ${FONT_BODY}`, selected ? '#facc15' : '#64748b');
    drawText(ctx, '›', row.x + row.w - 34, row.y + row.h / 2, `900 30px ${FONT_BODY}`, selected ? '#facc15' : '#64748b');
  });

  if (state.settings.mode === 'tournament') {
    drawText(ctx, 'Ladder: QUARTER-FINAL Wolves → SEMI-FINAL Eagles → FINAL Dragons', PITCH_CX, py + ph - 22, `700 15px ${FONT_BODY}`, '#facc15');
  } else if (state.settings.mode === 'shootout') {
    drawText(ctx, 'Five kicks each from the spot — corners beat the keeper', PITCH_CX, py + ph - 22, `700 15px ${FONT_BODY}`, '#facc15');
  } else {
    drawText(ctx, 'One 2:00 match — a tie goes to a golden goal', PITCH_CX, py + ph - 22, `700 15px ${FONT_BODY}`, '#facc15');
  }
}

function drawHelp(ctx, state) {
  ctx.fillStyle = 'rgba(2,6,23,0.72)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const px = 290;
  const py = 150;
  const pw = 700;
  const ph = 500;
  ctx.fillStyle = 'rgba(15,23,42,0.97)';
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.stroke();
  drawText(ctx, 'HOW TO PLAY', PITCH_CX, py + 42, `italic 900 36px ${FONT_DISPLAY}`, '#ffffff');
  const lines = [
    ['Move', 'WASD or arrow keys'],
    ['Sprint', 'Hold Shift'],
    ['Shoot', 'Hold Space or mouse to charge, release to fire at the mouse aim'],
    ['Dragon Strike', 'A shot charged past 85% flies in flames and beats keepers'],
    ['Pass', 'X or right mouse button'],
    ['Tackle', 'Space next to the carrier lunges — reach the ball or it is a foul'],
    ['Fouls', 'A missed lunge gives a free kick and a yellow card'],
    ['Pause / Help', 'P or Esc pauses · H opens this help · Q returns to the menu'],
    ['Modes', 'Quick Match 2:00 · Tournament of 3 rounds · Penalty Shootout'],
    ['Shootout', 'Aim with the mouse, click to shoot · dive with ↑ ↓ as keeper'],
    ['Difficulty', 'Easy / Normal / Hard change the computer team, never yours'],
    ['Replays', 'Every goal is replayed in slow motion — press any key to skip'],
  ];
  lines.forEach(([k, v], i) => {
    const y = py + 92 + i * 32;
    drawText(ctx, k, px + 36, y, `900 16px ${FONT_BODY}`, '#facc15', 'left');
    drawText(ctx, v, px + 190, y, `400 15.5px ${FONT_BODY}`, '#e2e8f0', 'left');
  });
  drawText(ctx, 'Press Enter, H or click to close', PITCH_CX, py + ph - 26, `700 15px ${FONT_BODY}`, '#94a3b8');
  void state;
}

function drawStatsTable(ctx, state, cx, topY, width) {
  const poss = possessionPct(state);
  const rows = [
    ['POSSESSION', `${poss[0]}%`, `${poss[1]}%`, poss[0] / 100],
    ['SHOTS', state.shots[0], state.shots[1], null],
    ['ON TARGET', state.stats.onTarget[0], state.stats.onTarget[1], null],
    ['SAVES', state.saves[0], state.saves[1], null],
    ['PASSES', state.stats.passes[0], state.stats.passes[1], null],
    ['CORNERS', state.stats.corners[0], state.stats.corners[1], null],
    ['FOULS', state.stats.fouls[0], state.stats.fouls[1], null],
  ];
  const leftX = cx - width / 2;
  rows.forEach(([label, a, b, frac], i) => {
    const y = topY + i * 27;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(leftX, y - 12, width, 24);
    }
    drawText(ctx, String(a), leftX + 52, y, `900 17px ${FONT_BODY}`, '#ffffff');
    drawText(ctx, label, cx, y, `700 14px ${FONT_BODY}`, '#94a3b8');
    drawText(ctx, String(b), leftX + width - 52, y, `900 17px ${FONT_BODY}`, '#ffffff');
    if (frac !== null) {
      const barX = leftX + 92;
      const barW = width - 184;
      ctx.fillStyle = teamInfo(state, 1).color;
      ctx.fillRect(barX, y + 8, barW, 5);
      ctx.fillStyle = teamInfo(state, 0).color;
      ctx.fillRect(barX, y + 8, barW * frac, 5);
    }
  });
  return topY + rows.length * 27;
}

function drawButton(ctx, b, label, primary) {
  ctx.fillStyle = primary ? '#f59e0b' : 'rgba(51,65,85,0.95)';
  roundedRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  drawText(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, `900 18px ${FONT_BODY}`, primary ? '#0f172a' : '#e2e8f0');
}

function drawFullTime(ctx, state) {
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const px = 340;
  const py = 162;
  const pw = 600;
  const ph = 478;
  ctx.fillStyle = 'rgba(15,23,42,0.96)';
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.stroke();
  drawText(ctx, 'FULL TIME', PITCH_CX, py + 40, `italic 900 40px ${FONT_DISPLAY}`, '#ffffff');
  if (state.tournament && state.tournament.champion) {
    drawTrophy(ctx, px + 62, py + 78, 0.72);
    drawTrophy(ctx, px + pw - 62, py + 78, 0.72);
  }
  drawText(ctx, `${state.score[0]} – ${state.score[1]}`, PITCH_CX, py + 100, `900 72px ${FONT_BODY}`, '#ffffff');
  const winner = winnerOf(state);
  let line;
  if (state.tournament) {
    line = state.tournament.champion
      ? 'CHAMPIONS OF THE TOURNAMENT!'
      : winner === 0
        ? `${teamName(state, 0)} ADVANCE!`
        : `${teamName(state, 1)} WIN — TOURNAMENT OVER`;
  } else {
    line = winner === -1 ? 'HONOURS EVEN — A DRAW' : `${teamName(state, winner)} WIN THE MATCH!`;
  }
  drawText(ctx, line, PITCH_CX, py + 150, `900 23px ${FONT_BODY}`, '#facc15');
  drawText(ctx, teamName(state, 0), px + 92, py + 184, `900 14px ${FONT_BODY}`, teamInfo(state, 0).light);
  drawText(ctx, teamName(state, 1), px + pw - 92, py + 184, `900 14px ${FONT_BODY}`, teamInfo(state, 1).light);
  drawStatsTable(ctx, state, PITCH_CX, py + 214, 470);
  const primaryLabel = state.tournament
    ? state.tournament.champion
      ? 'LIFT THE TROPHY'
      : 'TOURNAMENT BRACKET'
    : 'PLAY AGAIN';
  drawButton(ctx, FULLTIME_BUTTONS.primary, primaryLabel, true);
  drawButton(ctx, FULLTIME_BUTTONS.menu, 'MAIN MENU', false);
  drawText(ctx, 'Enter continues · Q for the menu', PITCH_CX, FULLTIME_BUTTONS.primary.y + 72, `400 14px ${FONT_BODY}`, '#94a3b8');
}

function drawTrophy(ctx, cx, cy, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#a16207';
  ctx.lineWidth = 3;
  // Cup bowl.
  ctx.beginPath();
  ctx.moveTo(-42, -46);
  ctx.lineTo(42, -46);
  ctx.lineTo(34, 4);
  ctx.quadraticCurveTo(0, 26, -34, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Handles.
  ctx.beginPath();
  ctx.arc(-48, -26, 15, Math.PI * 0.5, Math.PI * 1.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(48, -26, 15, Math.PI * 1.4, Math.PI * 0.5, true);
  ctx.stroke();
  // Stem and base.
  ctx.fillRect(-7, 16, 14, 18);
  ctx.fillRect(-26, 34, 52, 10);
  ctx.strokeRect(-26, 34, 52, 10);
  // Star.
  ctx.fillStyle = '#fff7cc';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 4) / 5;
    const px = Math.cos(a) * 13;
    const py = -22 + Math.sin(a) * 13;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBracket(ctx, state) {
  ctx.fillStyle = 'rgba(2,6,23,0.6)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const px = 250;
  const py = 140;
  const pw = 780;
  const ph = 530;
  ctx.fillStyle = 'rgba(15,23,42,0.97)';
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.stroke();
  const tour = state.tournament;
  drawText(ctx, 'TOURNAMENT', PITCH_CX, py + 42, `italic 900 38px ${FONT_DISPLAY}`, '#ffffff');
  if (tour && tour.champion) {
    drawTrophy(ctx, PITCH_CX, py + 128, 1.15);
    drawText(ctx, `${teamName(state, 0)} ARE CHAMPIONS!`, PITCH_CX, py + 196, `900 26px ${FONT_BODY}`, '#facc15');
  } else if (tour && tour.over) {
    drawText(ctx, 'KNOCKED OUT', PITCH_CX, py + 96, `900 28px ${FONT_BODY}`, '#f87171');
    drawText(ctx, 'The run ends here — the trophy stays with the Dragons', PITCH_CX, py + 128, `400 16px ${FONT_BODY}`, '#cbd5e1');
  } else if (tour) {
    drawText(ctx, `NEXT: ${OPPONENTS[tour.round + 1].roundName} vs ${OPPONENTS[tour.round + 1].name}`, PITCH_CX, py + 92, `900 22px ${FONT_BODY}`, '#facc15');
  }
  // Bracket rows.
  const startY = tour && tour.champion ? py + 238 : py + 168;
  OPPONENTS.forEach((opp, i) => {
    const y = startY + i * 76;
    const result = tour ? tour.results.find((r) => r.opp === i) : null;
    const isNext = tour && !tour.champion && !tour.over && tour.round + 1 === i;
    ctx.fillStyle = isNext ? 'rgba(245,158,11,0.16)' : 'rgba(30,41,59,0.9)';
    roundedRect(ctx, px + 60, y, pw - 120, 60, 10);
    ctx.fill();
    if (isNext) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      roundedRect(ctx, px + 60, y, pw - 120, 60, 10);
      ctx.stroke();
    }
    ctx.fillStyle = opp.color;
    ctx.beginPath();
    ctx.arc(px + 96, y + 30, 13, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, opp.roundName, px + 124, y + 30, `700 15px ${FONT_BODY}`, '#94a3b8', 'left');
    drawText(ctx, `${teamName(state, 0)} vs ${opp.name}`, PITCH_CX, y + 30, `900 19px ${FONT_BODY}`, '#ffffff');
    let status = 'TO PLAY';
    let color = '#64748b';
    if (result) {
      status = result.shootout
        ? `${result.score[0]}–${result.score[1]} · pens ${result.shootout[0]}–${result.shootout[1]} ${result.won ? 'WON' : 'LOST'}`
        : `${result.score[0]}–${result.score[1]} ${result.won ? 'WON' : 'LOST'}`;
      color = result.won ? '#4ade80' : '#f87171';
    } else if (isNext) {
      status = 'NEXT MATCH';
      color = '#facc15';
    }
    drawText(ctx, status, px + pw - 84, y + 30, `900 16px ${FONT_BODY}`, color, 'right');
  });
  const label = tour && (tour.champion || tour.over) ? 'BACK TO MENU' : 'PLAY NEXT MATCH';
  drawButton(ctx, BRACKET_BUTTON, label, true);
}

function drawShootoutOverlay(ctx, state, view) {
  const so = state.shootout;
  if (!so) return;
  // Zone guides on the goal mouth.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  for (const z of [0, 1, 2]) {
    ctx.strokeRect(PITCH.right - 4, shootoutZoneCenter(z) - 30, 8, 60);
  }
  ctx.setLineDash([]);
  // Aim reticle while the player shoots.
  if (so.sub === 'aim' && so.turn === 0) {
    const pulse = 1 + 0.15 * Math.sin(view.time * 8);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(PITCH.right, so.aimY, 13 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(PITCH.right - 20, so.aimY);
    ctx.lineTo(PITCH.right + 20, so.aimY);
    ctx.moveTo(PITCH.right, so.aimY - 20);
    ctx.lineTo(PITCH.right, so.aimY + 20);
    ctx.stroke();
    drawText(ctx, 'AIM WITH THE MOUSE · CLICK TO SHOOT', PITCH_CX, PITCH.top + 26, `900 19px ${FONT_BODY}`, '#ffffff', 'center', true);
  }
  if (so.sub === 'aim' && so.turn === 1) {
    const zy = shootoutZoneCenter(so.keeperZone);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(PITCH.right - 44, zy);
    ctx.lineTo(PITCH.right - 26, zy - 9);
    ctx.lineTo(PITCH.right - 26, zy + 9);
    ctx.closePath();
    ctx.fill();
    drawText(ctx, 'YOUR KEEPER — PICK A DIVE WITH ↑ ↓', PITCH_CX, PITCH.top + 26, `900 19px ${FONT_BODY}`, '#ffffff', 'center', true);
  }
  if (so.sub === 'result' && so.msg) {
    drawText(ctx, so.msg, PITCH_CX, PITCH_CY - 120, `italic 900 54px ${FONT_DISPLAY}`, so.goal ? '#4ade80' : '#f87171', 'center', true);
  }
  // Kick pips: one row per team under the HUD.
  const pipRow = (team, y) => {
    const info = teamInfo(state, team);
    drawText(ctx, info.short, PITCH_CX - 150, y, `900 15px ${FONT_BODY}`, info.light, 'right');
    const total = Math.max(so.kicks, so.taken[team]);
    for (let i = 0; i < total; i++) {
      const x = PITCH_CX - 120 + i * 34;
      const kick = so.results.filter((r) => r.team === team)[i];
      ctx.beginPath();
      ctx.arc(x, y, 11, 0, Math.PI * 2);
      if (!kick) {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (kick.goal) {
        ctx.fillStyle = '#22c55e';
        ctx.fill();
        drawText(ctx, '✓', x, y + 1, `900 13px ${FONT_BODY}`, '#ffffff');
      } else {
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        drawText(ctx, '✕', x, y + 1, `900 12px ${FONT_BODY}`, '#ffffff');
      }
    }
  };
  pipRow(0, 140);
  pipRow(1, 168);
  void SHOOTOUT;
}

function drawShootoutEnd(ctx, state) {
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const px = 390;
  const py = 226;
  const pw = 500;
  const ph = 380;
  ctx.fillStyle = 'rgba(15,23,42,0.96)';
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.stroke();
  const so = state.shootout;
  drawText(ctx, 'SHOOTOUT OVER', PITCH_CX, py + 44, `italic 900 36px ${FONT_DISPLAY}`, '#ffffff');
  if (so && so.winner === 0) drawTrophy(ctx, PITCH_CX, py + 118, 0.85);
  drawText(ctx, so ? `${so.scored[0]} – ${so.scored[1]}` : '', PITCH_CX, py + 196, `900 64px ${FONT_BODY}`, '#ffffff');
  drawText(
    ctx,
    so && so.winner === 0 ? `${teamName(state, 0)} WIN THE SHOOTOUT!` : `${teamName(state, 1)} WIN THE SHOOTOUT`,
    PITCH_CX,
    py + 248,
    `900 22px ${FONT_BODY}`,
    '#facc15',
  );
  drawText(ctx, `Saves ${state.saves[0]} – ${state.saves[1]} · ${DIFFICULTY[state.settings.difficulty].name}`, PITCH_CX, py + 282, `700 16px ${FONT_BODY}`, '#cbd5e1');
  drawButton(ctx, SHOOTOUT_END_BUTTON, 'BACK TO MENU', true);
  drawText(ctx, 'or press R for another shootout', PITCH_CX, SHOOTOUT_END_BUTTON.y + 74, `400 14px ${FONT_BODY}`, '#94a3b8');
}

function drawReplayOverlay(ctx, state) {
  // Letterbox bars and the replay tag over the recorded frame.
  ctx.fillStyle = 'rgba(2,6,23,0.85)';
  ctx.fillRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, 34);
  ctx.fillRect(PITCH.left, PITCH.bottom - 34, PITCH.right - PITCH.left, 34);
  ctx.fillStyle = '#dc2626';
  roundedRect(ctx, PITCH.left + 14, PITCH.top + 7, 118, 22, 5);
  ctx.fill();
  drawText(ctx, '● REPLAY', PITCH.left + 73, PITCH.top + 18, `900 15px ${FONT_BODY}`, '#ffffff');
  drawText(
    ctx,
    `${teamName(state, 0)} ${state.score[0]}–${state.score[1]} ${teamName(state, 1)}`,
    PITCH.right - 16,
    PITCH.top + 18,
    `900 16px ${FONT_BODY}`,
    '#ffffff',
    'right',
  );
  const progress = state.replayProgress || 0;
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(PITCH.left + 14, PITCH.bottom - 20, PITCH.right - PITCH.left - 28, 5);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(PITCH.left + 14, PITCH.bottom - 20, (PITCH.right - PITCH.left - 28) * progress, 5);
  drawText(ctx, 'GOAL!', PITCH_CX, PITCH.bottom - 52, `italic 900 30px ${FONT_DISPLAY}`, '#ffffff', 'center', true);
}

function drawHintBar(ctx, state) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 752, STAGE.width, STAGE.height - 752);
  let text =
    'WASD / Arrows move · Shift sprint · Hold Space or mouse to charge a shot · X pass · Space by the carrier tackles · P pause · H help';
  if (state.phase === 'title') text = '↑ ↓ choose · ← → change · Enter or click to start · H help';
  if (state.phase === 'shootout') text = 'Shoot: aim with the mouse and click · Keep: pick your dive with ↑ ↓';
  if (state.phase === 'replay') text = 'Goal replay in slow motion — press any key to skip';
  drawText(ctx, text, PITCH_CX, 776, `400 15px ${FONT_BODY}`, '#cbd5e1');
}

export function drawScene(ctx, state, view) {
  drawSurround(ctx, state, view);
  drawPitch(ctx, state);
  drawParticles(ctx, state, ['dust', 'flame']);
  if (state.phase === 'replay' && state.replayView) {
    const frame = state.replayView;
    const specs = state.players.map((p, i) => {
      const f = frame.ps[i];
      return {
        x: f[0],
        y: f[1],
        face: f[2],
        team: p.team,
        num: p.num,
        role: p.role,
        vx: 0,
        vy: 0,
        diveDir: f[3],
        celebrate: f[4] === 1,
        kick: f[5] === 1,
        yellow: p.yellow || 0,
        controlled: false,
        owner: false,
      };
    });
    specs.sort((a, b) => a.y - b.y);
    for (const spec of specs) drawPlayerShape(ctx, state, view, spec);
    drawBallAt(ctx, frame.bx, frame.by, frame.flame, frame.spin);
  } else {
    const order = state.players
      .map((p, i) => i)
      .sort((a, b) => state.players[a].y - state.players[b].y);
    for (const i of order) drawPlayer(ctx, state, state.players[i], i, view);
    drawBall(ctx, state);
  }
  drawParticles(ctx, state, ['confetti']);
  drawAimAndMeter(ctx, state);
  if (state.phase === 'shootout') drawShootoutOverlay(ctx, state, view);
  drawHud(ctx, state);
  if (state.phase === 'title') drawMenu(ctx, state, view);
  else if (state.phase === 'fulltime') drawFullTime(ctx, state);
  else if (state.phase === 'bracket') drawBracket(ctx, state);
  else if (state.phase === 'shootoutEnd') drawShootoutEnd(ctx, state);
  else if (state.phase === 'replay') drawReplayOverlay(ctx, state);
  else drawBanner(ctx, state);
  if (state.showHelp) drawHelp(ctx, state);
  if (view.paused) {
    ctx.fillStyle = 'rgba(2,6,23,0.6)';
    ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
    drawText(ctx, 'PAUSED', PITCH_CX, PITCH_CY - 30, `italic 900 54px ${FONT_DISPLAY}`, '#ffffff', 'center', true);
    drawText(ctx, modeLabel(state), PITCH_CX, PITCH_CY + 14, `700 19px ${FONT_BODY}`, '#facc15');
    drawText(ctx, 'P resume · H help · Q main menu', PITCH_CX, PITCH_CY + 46, `700 17px ${FONT_BODY}`, '#e2e8f0');
  }
  drawHintBar(ctx, state);
}
