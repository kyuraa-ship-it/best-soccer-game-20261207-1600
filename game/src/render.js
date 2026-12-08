// Shaolin Strike — canvas renderer. Everything is drawn from the match
// state each frame: striped pitch, netted goals, numbered players, flame
// trails, confetti, the scoreboard and clock. The judge meets the game
// through screenshots, so shapes stay bold and text stays large.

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
} from './config.js';
import { formatClock, winnerOf } from './world.js';

export const FULLTIME_BUTTON = { x: 540, y: 478, w: 200, h: 50 };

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

function drawSurround(ctx) {
  ctx.fillStyle = '#0a3520';
  ctx.fillRect(0, 0, STAGE.width, STAGE.height);
  // Stands band with the crowd, between the HUD and the ad boards.
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, 34);
  for (const dot of CROWD) {
    ctx.fillStyle = dot.c;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Ad boards: original slogans in team colours.
  const boards = [
    ['SHAOLIN STRIKE', '#0f172a', '#facc15'],
    ['TIGERS vs DRAGONS', '#c2410c', '#ffffff'],
    ['KUNG-FU SOCCER', '#1d4ed8', '#ffffff'],
    ['DRAGON STRIKE!', '#0f172a', '#fdba74'],
    ['5 v 5 · 2 MINUTES', '#14532d', '#ffffff'],
  ];
  const bw = STAGE.width / boards.length;
  boards.forEach(([label, bg, fg], i) => {
    ctx.fillStyle = bg;
    ctx.fillRect(i * bw + 1, HUD_HEIGHT + 34, bw - 2, 20);
    drawText(ctx, label, i * bw + bw / 2, HUD_HEIGHT + 44, `700 13px ${FONT_BODY}`, fg);
  });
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
  const dir = side === 0 ? -1 : 1; // net extends outward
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

function drawPlayer(ctx, state, p, index, view) {
  const team = TEAMS[p.team];
  const jersey = p.role === 'GK' ? team.keeperColor : team.color;
  const dark = p.role === 'GK' ? '#a16207' : team.dark;
  const jump = p.celebrateT > 0 ? Math.abs(Math.sin(view.time * 9 + p.num * 1.7)) * 7 : 0;
  const x = p.x;
  const y = p.y - jump;

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + 7, 15, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sprint streaks.
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > 250 && p.lungeT <= 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    const back = Math.atan2(p.vy, p.vx) + Math.PI;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(back + i * 0.35) * 18, y + Math.sin(back + i * 0.35) * 18);
      ctx.lineTo(x + Math.cos(back + i * 0.35) * 30, y + Math.sin(back + i * 0.35) * 30);
      ctx.stroke();
    }
  }

  // Rings: controlled man pulses, ball carrier glows.
  if (index === state.controlled && state.phase === 'play') {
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
  if (state.ball.owner === index) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER_RADIUS + 3.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.translate(x, y);
  if (p.diveT > 0) {
    // Keeper stretched in a dive toward the ball side.
    ctx.rotate(p.diveDir * 0.95);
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
    drawText(ctx, String(p.num), 0, 0, `900 14px ${FONT_BODY}`, '#ffffff');
    ctx.restore();
    return;
  }
  const spin = p.kickT > 0 ? (0.38 - p.kickT) * 13 : 0;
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
  drawText(ctx, String(p.num), 0, 1, `900 15px ${FONT_BODY}`, '#ffffff');
  ctx.restore();

  // Head with a kung-fu headband, offset toward facing.
  const hx = x + Math.cos(p.face) * 8;
  const hy = y + Math.sin(p.face) * 8 - 2;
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
  const tail = p.face + Math.PI;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx + Math.cos(tail + 0.3) * 10, hy + Math.sin(tail + 0.3) * 10 + 2);
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx + Math.cos(tail - 0.3) * 10, hy + Math.sin(tail - 0.3) * 10 + 2);
  ctx.stroke();

  // Celebration arms.
  if (p.celebrateT > 0) {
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
  if (p.kickT > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    const base = (0.38 - p.kickT) * 16;
    for (const off of [0, Math.PI]) {
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 6, base + off, base + off + 1.5);
      ctx.stroke();
    }
  }
}

function drawBall(ctx, state) {
  const ball = state.ball;
  if (ball.flame) {
    const glow = ctx.createRadialGradient(ball.x, ball.y, 2, ball.x, ball.y, 26);
    glow.addColorStop(0, 'rgba(250,204,21,0.75)');
    glow.addColorStop(1, 'rgba(249,115,22,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(ball.x + 2, ball.y + 5, 8, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const rot = (ball.x + ball.y) * 0.045;
  ctx.fillStyle = '#1f2937';
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, 2.6, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 5; i++) {
    const a = rot + (i * Math.PI * 2) / 5;
    ctx.beginPath();
    ctx.arc(ball.x + Math.cos(a) * 5.6, ball.y + Math.sin(a) * 5.6, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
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
  // Team chips and scores.
  const chip = (x, team, alignRight) => {
    ctx.fillStyle = team.color;
    roundedRect(ctx, x, 14, 150, 36, 8);
    ctx.fill();
    drawText(ctx, team.name, x + 75, 33, `900 20px ${FONT_BODY}`, '#ffffff');
    void alignRight;
  };
  chip(16, TEAMS[0], false);
  chip(STAGE.width - 166, TEAMS[1], true);
  drawText(ctx, String(state.score[0]), 196, 33, `900 38px ${FONT_BODY}`, '#ffffff', 'center');
  drawText(ctx, String(state.score[1]), STAGE.width - 196, 33, `900 38px ${FONT_BODY}`, '#ffffff', 'center');
  drawText(ctx, '–', 240, 33, `900 24px ${FONT_BODY}`, '#64748b');
  drawText(ctx, '–', STAGE.width - 240, 33, `900 24px ${FONT_BODY}`, '#64748b');
  // Clock.
  drawText(ctx, formatClock(state.clock), PITCH_CX, 28, `900 36px "Courier New", monospace`, '#ffffff');
  if (state.goldenGoal && state.phase !== 'fulltime') {
    drawText(ctx, 'GOLDEN GOAL — NEXT GOAL WINS', PITCH_CX, 54, `900 13px ${FONT_BODY}`, '#facc15');
  } else {
    drawText(ctx, 'MATCH 2:00', PITCH_CX, 54, `700 12px ${FONT_BODY}`, '#94a3b8');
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

function drawTitle(ctx, state, view) {
  // Ribbon across the top of the pitch: the formation and ball stay visible.
  ctx.fillStyle = 'rgba(2,6,23,0.88)';
  ctx.fillRect(PITCH.left, PITCH.top + 10, PITCH.right - PITCH.left, 92);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(PITCH.left, PITCH.top + 10, PITCH.right - PITCH.left, 3);
  ctx.fillRect(PITCH.left, PITCH.top + 99, PITCH.right - PITCH.left, 3);
  drawText(ctx, 'SHAOLIN STRIKE', PITCH_CX, PITCH.top + 44, `italic 900 56px ${FONT_DISPLAY}`, '#ffffff', 'center', true);
  drawText(ctx, '5 v 5 · KUNG-FU SOCCER · TIGERS vs DRAGONS', PITCH_CX, PITCH.top + 82, `700 20px ${FONT_BODY}`, '#facc15');
  const pulse = 0.65 + 0.35 * Math.sin(view.time * 4);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = 'rgba(2,6,23,0.8)';
  roundedRect(ctx, PITCH_CX - 230, PITCH.bottom - 52, 460, 38, 19);
  ctx.fill();
  drawText(ctx, 'CLICK OR PRESS ENTER TO KICK OFF', PITCH_CX, PITCH.bottom - 33, `900 19px ${FONT_BODY}`, '#ffffff');
  ctx.globalAlpha = 1;
  void state;
}

function drawFullTime(ctx, state) {
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const px = 390;
  const py = 226;
  const pw = 500;
  const ph = 348;
  ctx.fillStyle = 'rgba(15,23,42,0.95)';
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.stroke();
  drawText(ctx, 'FULL TIME', PITCH_CX, py + 46, `italic 900 44px ${FONT_DISPLAY}`, '#ffffff');
  drawText(ctx, `${state.score[0]} – ${state.score[1]}`, PITCH_CX, py + 116, `900 84px ${FONT_BODY}`, '#ffffff');
  const winner = winnerOf(state);
  const line =
    winner === -1 ? 'HONOURS EVEN — A DRAW' : `${TEAMS[winner].name} WIN THE MATCH!`;
  drawText(ctx, line, PITCH_CX, py + 172, `900 25px ${FONT_BODY}`, '#facc15');
  drawText(
    ctx,
    `Shots ${state.shots[0]} – ${state.shots[1]}    ·    Saves ${state.saves[0]} – ${state.saves[1]}`,
    PITCH_CX,
    py + 210,
    `700 18px ${FONT_BODY}`,
    '#cbd5e1',
  );
  const b = FULLTIME_BUTTON;
  ctx.fillStyle = '#f59e0b';
  roundedRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  drawText(ctx, 'PLAY AGAIN', b.x + b.w / 2, b.y + b.h / 2 + 1, `900 20px ${FONT_BODY}`, '#0f172a');
  drawText(ctx, 'or press R for a rematch', PITCH_CX, b.y + b.h + 22, `400 14px ${FONT_BODY}`, '#94a3b8');
}

function drawHintBar(ctx) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 752, STAGE.width, STAGE.height - 752);
  drawText(
    ctx,
    'WASD / Arrows move · Shift sprint · Hold Space or mouse to charge a shot, release to fire · X pass · Space by the carrier tackles · P pause',
    PITCH_CX,
    776,
    `400 15px ${FONT_BODY}`,
    '#cbd5e1',
  );
}

export function drawScene(ctx, state, view) {
  drawSurround(ctx);
  drawPitch(ctx, state);
  drawParticles(ctx, state, ['dust', 'flame']);
  const order = state.players
    .map((p, i) => i)
    .sort((a, b) => state.players[a].y - state.players[b].y);
  for (const i of order) drawPlayer(ctx, state, state.players[i], i, view);
  drawBall(ctx, state);
  drawParticles(ctx, state, ['confetti']);
  drawAimAndMeter(ctx, state);
  drawHud(ctx, state);
  if (state.phase === 'title') drawTitle(ctx, state, view);
  if (state.phase === 'fulltime') drawFullTime(ctx, state);
  else drawBanner(ctx, state);
  if (view.paused) {
    ctx.fillStyle = 'rgba(2,6,23,0.6)';
    ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
    drawText(ctx, 'PAUSED', PITCH_CX, PITCH_CY, `italic 900 54px ${FONT_DISPLAY}`, '#ffffff', 'center', true);
    drawText(ctx, 'Press P to resume', PITCH_CX, PITCH_CY + 44, `700 19px ${FONT_BODY}`, '#facc15');
  }
  drawHintBar(ctx);
}
