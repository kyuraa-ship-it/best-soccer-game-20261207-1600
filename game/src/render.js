// Shaolin Strike — canvas renderer: stadium, pitch, players, HUD,
// menus and statistics, all drawn from match state each frame.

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
  FORMATIONS,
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

// A fixed crowd in three tiers, scattered once so screenshots match.
const CROWD = (() => {
  let s = 1234567;
  const rnd = () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
  const dots = [];
  const palette = ['#cbd5e1', '#d9a441', '#7aa5d2', '#d98c8c', '#8fc7a5', '#e2e8f0'];
  for (let i = 0; i < 1000; i++) {
    const tier = Math.floor(rnd() * 3);
    dots.push({
      x: 4 + rnd() * (STAGE.width - 8),
      y: HUD_HEIGHT + 3 + tier * 11 + rnd() * 8,
      r: 1.2 + rnd() * 1.3,
      c: palette[Math.floor(rnd() * palette.length)],
      ph: rnd() * Math.PI * 2,
      tier,
    });
  }
  return dots;
})();

// Confetti rain for the champions' screen (view.time animated).
const RAIN = (() => {
  let s = 987654;
  const rnd = () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
  const bits = [];
  for (let i = 0; i < 130; i++) {
    bits.push({
      x: rnd() * STAGE.width,
      off: rnd() * 760,
      speed: 42 + rnd() * 70,
      size: 4 + rnd() * 5,
      c: CONFETTI_COLORS[Math.floor(rnd() * CONFETTI_COLORS.length)],
      ph: rnd() * Math.PI * 2,
    });
  }
  return bits;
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
  // Oversized so the camera pan never shows an unpainted edge.
  ctx.fillStyle = '#0a3520';
  ctx.fillRect(-28, -28, STAGE.width + 56, STAGE.height + 56);
  // Three stand tiers; the crowd jumps when a goal goes in.
  const tierColors = ['#16233a', '#1e293b', '#243447'];
  for (let t = 0; t < 3; t++) {
    ctx.fillStyle = tierColors[t];
    ctx.fillRect(-28, HUD_HEIGHT + t * 11, STAGE.width + 56, 11);
  }
  const bounceAmp = state.phase === 'goal' || state.phase === 'replay' ? 2.6 : 0.7;
  for (const dot of CROWD) {
    ctx.fillStyle = dot.c;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y + Math.sin(view.time * 7 + dot.ph) * bounceAmp, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fan banners stretched across the middle tier.
  const banners = [
    [70, 'TIGERS!', teamInfo(state, 0).color],
    [430, 'SHAOLIN STRIKE', '#f59e0b'],
    [800, 'DRAGON STRIKE!', teamInfo(state, 1).color],
    [1060, '5 v 5', '#e2e8f0'],
  ];
  for (const [bx, label, color] of banners) {
    ctx.fillStyle = 'rgba(2,6,23,0.82)';
    ctx.fillRect(bx, HUD_HEIGHT + 12, label.length * 9 + 18, 15);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, HUD_HEIGHT + 12, label.length * 9 + 18, 15);
    drawText(ctx, label, bx + (label.length * 9 + 18) / 2, HUD_HEIGHT + 20, `900 11px ${FONT_BODY}`, color);
  }
  // Ad boards: original slogans in team colours, with a light strip.
  const boards = [
    ['SHAOLIN STRIKE', '#0f172a', '#facc15'],
    ['2P LOCAL · 3 FORMATIONS', '#c2410c', '#ffffff'],
    ['KUNG-FU SOCCER', '#1d4ed8', '#ffffff'],
    ['DRAGON STRIKE!', '#0f172a', '#fdba74'],
    ['TOURNAMENT · PENALTIES', '#14532d', '#ffffff'],
  ];
  const bw = STAGE.width / boards.length;
  boards.forEach(([label, bg, fg], i) => {
    ctx.fillStyle = bg;
    ctx.fillRect(i * bw + 1, HUD_HEIGHT + 34, bw - 2, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(i * bw + 1, HUD_HEIGHT + 34, bw - 2, 3);
    drawText(ctx, label, i * bw + bw / 2, HUD_HEIGHT + 45, `700 13px ${FONT_BODY}`, fg);
  });
  // Floodlight pylons at the four corners: mast, lamp bank and glow.
  for (const [fx, fy, flip] of [[34, 132, 1], [STAGE.width - 34, 132, -1], [34, 732, 1], [STAGE.width - 34, 732, -1]]) {
    const glow = ctx.createRadialGradient(fx, fy, 4, fx, fy, 210);
    glow.addColorStop(0, 'rgba(255,250,205,0.22)');
    glow.addColorStop(1, 'rgba(255,250,205,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(fx, fy, 210, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(fx, fy + (fy < 400 ? 26 : -26));
    ctx.lineTo(fx, fy);
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(fx - 13, fy - 8, 26, 13);
    ctx.fillStyle = '#fef9c3';
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        ctx.beginPath();
        ctx.arc(fx - 8 + c * 8 + flip * 0, fy - 4 + r * 7, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawPitch(ctx, state) {
  // Mowing stripes: twelve vertical bands with a soft cross-mow sheen.
  const stripeW = (PITCH.right - PITCH.left) / 12;
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#3fae62' : '#349452';
    ctx.fillRect(PITCH.left + i * stripeW, PITCH.top, stripeW + 1, PITCH.bottom - PITCH.top);
  }
  // A flat light patch in the middle third keeps the stripes lively
  // without a full-pitch gradient.
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fillRect(PITCH.left + ((PITCH.right - PITCH.left) / 3), PITCH.top, (PITCH.right - PITCH.left) / 3, PITCH.bottom - PITCH.top);
  // Worn centre and a faint club watermark inside the circle.
  ctx.fillStyle = 'rgba(190,160,90,0.10)';
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 60, 0, Math.PI * 2);
  ctx.fill();
  drawText(ctx, 'SHAOLIN', PITCH_CX, PITCH_CY - 14, `900 21px ${FONT_BODY}`, 'rgba(255,255,255,0.16)');
  drawText(ctx, 'STRIKE', PITCH_CX, PITCH_CY + 16, `900 21px ${FONT_BODY}`, 'rgba(255,255,255,0.16)');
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

  // Running legs and pumping arms, driven by the sim's run phase.
  if (speed > 24 && !spec.diveDir) {
    const phase = (spec.runPhase || 0) + spec.num * 0.4;
    const swing = Math.sin(phase) * 9;
    const lift = Math.abs(Math.cos(phase)) * 3;
    const backX = Math.cos(spec.face + Math.PI / 2);
    const backY = Math.sin(spec.face + Math.PI / 2);
    const fwdX = Math.cos(spec.face);
    const fwdY = Math.sin(spec.face);
    ctx.strokeStyle = dark;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + backX * 5, y + 8 + backY * 5);
    ctx.lineTo(x + backX * 5 + fwdX * swing, y + 17 + backY * 5 + fwdY * swing - lift);
    ctx.moveTo(x - backX * 5, y + 8 - backY * 5);
    ctx.lineTo(x - backX * 5 - fwdX * swing, y + 17 - backY * 5 - fwdY * swing - (3 - lift));
    ctx.stroke();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(x + backX * 5 + fwdX * swing, y + 18 + backY * 5 + fwdY * swing - lift, 2.6, 0, Math.PI * 2);
    ctx.arc(x - backX * 5 - fwdX * swing, y + 18 - backY * 5 - fwdY * swing - (3 - lift), 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = jersey;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x + backX * 13, y + backY * 13);
    ctx.lineTo(x + backX * 17 - fwdX * swing * 0.6, y + backY * 17 - fwdY * swing * 0.6);
    ctx.moveTo(x - backX * 13, y - backY * 13);
    ctx.lineTo(x - backX * 17 + fwdX * swing * 0.6, y - backY * 17 + fwdY * swing * 0.6);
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

  // Control marker (P1 triangle, P2 diamond) plus a switch flash ring.
  if (spec.controlled || spec.controlled2) {
    const pulse = 0.6 + 0.4 * Math.sin(view.time * 6);
    ctx.strokeStyle = spec.controlled2 ? `rgba(34,211,238,${pulse})` : `rgba(255,255,255,${pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, PLAYER_RADIUS + 7, 0, Math.PI * 2);
    ctx.stroke();
    if (spec.switchT > 0) {
      const k = 1 - spec.switchT / 0.4;
      ctx.strokeStyle = spec.controlled2 ? 'rgba(34,211,238,0.9)' : 'rgba(250,204,21,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x, y, PLAYER_RADIUS + 8 + k * 20, 0, Math.PI * 2);
      ctx.stroke();
    }
    const bob = Math.sin(view.time * 5) * 2.5;
    ctx.fillStyle = spec.controlled2 ? '#22d3ee' : '#ffffff';
    ctx.beginPath();
    if (spec.controlled2) {
      ctx.moveTo(x, y - PLAYER_RADIUS - 22 + bob);
      ctx.lineTo(x + 7, y - PLAYER_RADIUS - 14 + bob);
      ctx.lineTo(x, y - PLAYER_RADIUS - 6 + bob);
      ctx.lineTo(x - 7, y - PLAYER_RADIUS - 14 + bob);
    } else {
      ctx.moveTo(x - 7, y - PLAYER_RADIUS - 18 + bob);
      ctx.lineTo(x + 7, y - PLAYER_RADIUS - 18 + bob);
      ctx.lineTo(x, y - PLAYER_RADIUS - 9 + bob);
    }
    ctx.closePath();
    ctx.fill();
    // Stamina bar under the controlled man.
    if (spec.stamina !== undefined) {
      const bw2 = 36;
      ctx.fillStyle = 'rgba(2,6,23,0.65)';
      ctx.fillRect(x - bw2 / 2 - 1, y + PLAYER_RADIUS + 9, bw2 + 2, 6);
      ctx.fillStyle = spec.stamina > 0.25 ? '#4ade80' : '#f87171';
      ctx.fillRect(x - bw2 / 2, y + PLAYER_RADIUS + 10, bw2 * Math.max(0, Math.min(1, spec.stamina)), 4);
    }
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
  // Patterned kits: team 0 sash, team 1 stripes, keepers a band.
  ctx.fillStyle = jersey;
  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_RADIUS - 1.5, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  if (spec.role === 'GK') {
    ctx.fillRect(-PLAYER_RADIUS, -4, PLAYER_RADIUS * 2, 8);
  } else if (spec.team === 0) {
    ctx.save();
    ctx.rotate(-0.7);
    ctx.fillRect(-PLAYER_RADIUS - 4, -3.5, PLAYER_RADIUS * 2 + 8, 7);
    ctx.restore();
  } else {
    ctx.fillRect(-10, -PLAYER_RADIUS, 5, PLAYER_RADIUS * 2);
    ctx.fillRect(5, -PLAYER_RADIUS, 5, PLAYER_RADIUS * 2);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.stroke();
  // Number with a dark outline so it survives the kit pattern.
  drawText(ctx, String(spec.num), 0, 1, `900 16px ${FONT_BODY}`, '#ffffff', 'center', true);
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
    runPhase: p.runPhase || 0,
    stamina: p.stamina,
    diveDir: p.diveT > 0 ? p.diveDir : 0,
    celebrate: p.celebrateT > 0,
    kick: p.kickT > 0,
    lunging: p.lungeT > 0,
    yellow: p.yellow || 0,
    controlled: index === state.controlled && state.phase === 'play',
    controlled2:
      state.settings.players === 2 && index === state.controlled2 && state.phase === 'play',
    switchT: index === state.controlled ? state.switchT : state.switchT2,
    owner: state.ball.owner === index,
  });
}

function drawBallAt(ctx, x, y, flame, spin, vx = 0, vy = 0) {
  // Speed lines behind a fast ball.
  const bspeed = Math.hypot(vx, vy);
  if (bspeed > 460) {
    const back = Math.atan2(vy, vx) + Math.PI;
    ctx.strokeStyle = flame ? 'rgba(249,115,22,0.55)' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2.5;
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(back + i * 0.3) * 12, y + Math.sin(back + i * 0.3) * 12);
      ctx.lineTo(x + Math.cos(back + i * 0.3) * (12 + bspeed / 28), y + Math.sin(back + i * 0.3) * (12 + bspeed / 28));
      ctx.stroke();
    }
  }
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
  // Pentagon patches rolling with the spin.
  ctx.fillStyle = '#1f2937';
  const patch = (px, py, r, a) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const ang = a + (i * Math.PI * 2) / 5;
      const vx2 = px + Math.cos(ang) * r;
      const vy2 = py + Math.sin(ang) * r;
      if (i === 0) ctx.moveTo(vx2, vy2);
      else ctx.lineTo(vx2, vy2);
    }
    ctx.closePath();
    ctx.fill();
  };
  patch(x, y, 3, rot);
  for (let i = 0; i < 5; i++) {
    const a = rot + (i * Math.PI * 2) / 5;
    patch(x + Math.cos(a) * 6.2, y + Math.sin(a) * 6.2, 1.9, a);
  }
}

function drawBall(ctx, state) {
  drawBallAt(ctx, state.ball.x, state.ball.y, state.ball.flame, state.ball.spin, state.ball.vx, state.ball.vy);
}

function drawAimAndMeter(ctx, state) {
  if (state.phase !== 'play') return;
  drawOneMeter(ctx, state, state.charge, state.controlled, false);
  if (state.settings.players === 2) {
    drawOneMeter(ctx, state, state.charge2, state.controlled2, true);
  }
}

function drawOneMeter(ctx, state, charge, shooterIdx, isP2) {
  const showMeter = charge.active || (!isP2 && state.lastShot.t < 0.4);
  if (!showMeter) return;
  const shooter = state.players[shooterIdx];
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
    drawText(ctx, 'GOLDEN GOAL — NEXT GOAL WINS', PITCH_CX, 46, `900 13px ${FONT_BODY}`, '#facc15');
  } else {
    drawText(ctx, modeLabel(state), PITCH_CX, 46, `700 12px ${FONT_BODY}`, '#94a3b8');
  }
  // Live possession bar, broadcast style.
  if (!inShootout && state.phase !== 'title') {
    const poss = possessionPct(state);
    const barX = PITCH_CX - 170;
    const barW = 340;
    ctx.fillStyle = teamInfo(state, 1).color;
    ctx.fillRect(barX, 54, barW, 7);
    ctx.fillStyle = teamInfo(state, 0).color;
    ctx.fillRect(barX, 54, (barW * poss[0]) / 100, 7);
    drawText(ctx, `${poss[0]}%`, barX + 6, 58, `900 10px ${FONT_BODY}`, '#ffffff', 'left');
    drawText(ctx, `${poss[1]}%`, barX + barW - 6, 58, `900 10px ${FONT_BODY}`, '#ffffff', 'right');
  }
  // Stamina bars for the human players, bottom corners.
  if (state.phase === 'play' || state.phase === 'setpiece') {
    const staminaBar = (x, label, value, alignRight) => {
      ctx.fillStyle = 'rgba(2,6,23,0.72)';
      roundedRect(ctx, x, 712, 168, 26, 6);
      ctx.fill();
      drawText(ctx, label, alignRight ? x + 160 : x + 8, 725, `900 11px ${FONT_BODY}`, '#e2e8f0', alignRight ? 'right' : 'left');
      const bx = alignRight ? x + 8 : x + 82;
      const bw3 = alignRight ? 72 : 78;
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(bx, 720, bw3, 9);
      ctx.fillStyle = value > 0.25 ? '#4ade80' : '#f87171';
      ctx.fillRect(bx, 720, bw3 * Math.max(0, Math.min(1, value)), 9);
    };
    staminaBar(72, 'P1 STAMINA', state.players[state.controlled].stamina, false);
    if (state.settings.players === 2) {
      staminaBar(STAGE.width - 240, 'P2 STAMINA', state.players[state.controlled2].stamina, true);
    }
  }
}

function drawBanner(ctx, state) {
  const banner = state.banner;
  if (!banner.text || banner.t > 2.4) return;
  const fadeIn = Math.min(1, banner.t / 0.18);
  const fadeOut = banner.t > 1.9 ? Math.max(0, (2.4 - banner.t) / 0.5) : 1;
  const alpha = Math.min(fadeIn, fadeOut);
  const big = banner.text === 'GOAL!';
  // The ribbon sweeps in from the left and the headline pops.
  const sweep = Math.min(1, banner.t / 0.22);
  const pop = 1 + 0.18 * Math.max(0, 1 - banner.t / 0.3);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(2,6,23,0.80)';
  const h = big ? 138 : 100;
  const w = (PITCH.right - PITCH.left) * sweep;
  ctx.fillRect(PITCH.left, PITCH_CY - h / 2, w, h);
  const scorerTeam = state.scorer >= 0 ? state.players[state.scorer].team : 0;
  ctx.fillStyle = big ? teamInfo(state, scorerTeam).color : '#f59e0b';
  ctx.fillRect(PITCH.left, PITCH_CY - h / 2, w, 5);
  ctx.fillRect(PITCH.left, PITCH_CY + h / 2 - 5, w, 5);
  ctx.save();
  ctx.translate(PITCH_CX, PITCH_CY - (banner.sub ? 20 : 0));
  ctx.scale(pop, pop);
  drawText(ctx, banner.text, 0, 0, `italic 900 ${big ? 92 : 54}px ${FONT_DISPLAY}`, '#ffffff', 'center', true);
  ctx.restore();
  if (banner.sub) {
    drawText(ctx, banner.sub, PITCH_CX, PITCH_CY + 36, `700 24px ${FONT_BODY}`, '#facc15');
  }
  ctx.globalAlpha = 1;
}

function menuValueText(state, rowId) {
  if (rowId === 'mode') return MODES.find((m) => m.id === state.settings.mode).name;
  if (rowId === 'players') return state.settings.players === 2 ? '2P LOCAL' : '1P vs CPU';
  if (rowId === 'difficulty') return DIFFICULTY[state.settings.difficulty].name;
  if (rowId === 'formation') return FORMATIONS[state.settings.formation].label;
  if (rowId === 'kit') return KITS[state.settings.kit].name;
  if (rowId === 'help') return 'OPEN TUTORIAL';
  return 'KICK OFF';
}

// Mini pitch showing both teams' shapes.
function drawFormationDiagram(ctx, state, x, y, w, h) {
  ctx.fillStyle = '#1d6b3a';
  roundedRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y + 8);
  ctx.lineTo(x + w / 2, y + h - 8);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w / 2, y + h / 2, 16, 0, Math.PI * 2);
  ctx.stroke();
  const plot = (team, formationIdx) => {
    const spots = FORMATIONS[formationIdx].spots;
    const info = teamInfo(state, team);
    for (const spot of spots) {
      const fx = (spot.x - PITCH.left) / (PITCH.right - PITCH.left);
      const fy = (spot.y - PITCH.top) / (PITCH.bottom - PITCH.top);
      const px = x + 8 + (team === 0 ? fx : 1 - fx) * (w - 16);
      const py = y + 8 + fy * (h - 16);
      ctx.fillStyle = spot.role === 'GK' ? info.keeperColor : info.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawText(ctx, String(spot.num), px, py + 0.5, `900 8px ${FONT_BODY}`, '#ffffff');
    }
  };
  plot(0, state.settings.formation);
  plot(1, state.settings.mode === 'tournament' ? OPPONENTS[0].formation : 1);
}

function drawMenu(ctx, state, view) {
  // Dim the stadium so the menu panel reads first.
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const px = 250;
  const py = 118;
  const pw = 780;
  const ph = 562;
  ctx.fillStyle = 'rgba(15,23,42,0.96)';
  roundedRect(ctx, px, py, pw, ph, 18);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  roundedRect(ctx, px, py, pw, ph, 18);
  ctx.stroke();
  drawText(ctx, 'SHAOLIN STRIKE', PITCH_CX, py + 48, `italic 900 56px ${FONT_DISPLAY}`, '#ffffff', 'center', true);
  drawText(ctx, '5 v 5 KUNG-FU SOCCER · 1P & 2P LOCAL · 3 FORMATIONS', PITCH_CX, py + 88, `700 17px ${FONT_BODY}`, '#facc15');
  drawText(ctx, 'Sprint stamina, through balls, fouls, goal replays, full statistics', PITCH_CX, py + 112, `400 15px ${FONT_BODY}`, '#cbd5e1');
  // Right column: the formation diagram and the control summary.
  const colX = 772;
  drawText(ctx, 'FORMATION', colX + 110, 262, `900 14px ${FONT_BODY}`, '#94a3b8');
  drawFormationDiagram(ctx, state, colX, 276, 220, 150);
  drawText(ctx, `${teamName(state, 0)} ${FORMATIONS[state.settings.formation].name} · attacks →`, colX + 110, 440, `700 12.5px ${FONT_BODY}`, '#e2e8f0');
  drawText(ctx, state.settings.players === 2 ? 'P1: WASD · Space shoot' : 'Move: WASD or arrows', colX + 110, 472, `700 13px ${FONT_BODY}`, '#cbd5e1');
  drawText(ctx, state.settings.players === 2 ? 'X pass · C through · E switch' : 'Shift sprint · X pass · C through', colX + 110, 492, `700 13px ${FONT_BODY}`, '#cbd5e1');
  drawText(ctx, state.settings.players === 2 ? 'P2: Arrows · / shoot · . pass' : 'E switch man · Space tackle', colX + 110, 512, `700 13px ${FONT_BODY}`, '#cbd5e1');
  drawText(ctx, state.settings.players === 2 ? ', through · M switch · RShift sprint' : 'Hold Space: Dragon Strike ≥85%', colX + 110, 532, `700 13px ${FONT_BODY}`, '#cbd5e1');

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
      drawText(ctx, '▶  START MATCH', row.x + row.w / 2, row.y + row.h / 2 + 1, `900 26px ${FONT_BODY}`, '#0f172a');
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
    drawText(ctx, menuValueText(state, row.id), row.x + row.w / 2 + 52, row.y + row.h / 2 + 1, `900 20px ${FONT_BODY}`, '#ffffff');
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

function drawKeycap(ctx, x, y, w, label) {
  ctx.fillStyle = '#1e293b';
  roundedRect(ctx, x, y, w, 26, 5);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  roundedRect(ctx, x, y, w, 26, 5);
  ctx.stroke();
  drawText(ctx, label, x + w / 2, y + 14, `900 13px ${FONT_BODY}`, '#ffffff');
  return x + w + 6;
}

function drawHelp(ctx, state) {
  ctx.fillStyle = 'rgba(2,6,23,0.72)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const px = 250;
  const py = 128;
  const pw = 780;
  const ph = 548;
  ctx.fillStyle = 'rgba(15,23,42,0.97)';
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2.5;
  roundedRect(ctx, px, py, pw, ph, 16);
  ctx.stroke();
  drawText(ctx, 'HOW TO PLAY', PITCH_CX, py + 40, `italic 900 36px ${FONT_DISPLAY}`, '#ffffff');
  const lx = px + 40;
  const stepTitle = (n, title, y) => {
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(lx + 11, y, 12, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, String(n), lx + 11, y + 1, `900 14px ${FONT_BODY}`, '#0f172a');
    drawText(ctx, title, lx + 34, y + 1, `900 17px ${FONT_BODY}`, '#facc15', 'left');
  };
  // Step 1: move + switch.
  stepTitle(1, 'MOVE & SWITCH MAN', py + 84);
  let kx = lx + 34;
  kx = drawKeycap(ctx, kx, py + 98, 30, 'W');
  kx = drawKeycap(ctx, kx, py + 98, 30, 'A');
  kx = drawKeycap(ctx, kx, py + 98, 30, 'S');
  kx = drawKeycap(ctx, kx, py + 98, 30, 'D');
  drawText(ctx, 'or arrows · control jumps to the man nearest the ball', kx + 6, py + 112, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  drawKeycap(ctx, lx + 34, py + 130, 30, 'E');
  drawText(ctx, 'switches to the next-nearest man — pick your own presser', lx + 74, py + 144, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  // Step 2: sprint + stamina diagram.
  stepTitle(2, 'SPRINT & STAMINA', py + 176);
  drawKeycap(ctx, lx + 34, py + 190, 62, 'SHIFT');
  drawText(ctx, 'sprints — but the stamina bar drains and a tired man slows', lx + 106, py + 204, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(lx + 34, py + 222, 190, 10);
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(lx + 34, py + 222, 132, 10);
  ctx.fillStyle = '#f87171';
  ctx.fillRect(lx + 34 + 132, py + 222, 24, 10);
  drawText(ctx, 'green = fresh · red = fading sprint · rest to recover', lx + 236, py + 228, `400 13px ${FONT_BODY}`, '#94a3b8', 'left');
  // Step 3: shoot + charge meter diagram.
  stepTitle(3, 'SHOOT — CHARGE THE DRAGON STRIKE', py + 258);
  drawKeycap(ctx, lx + 34, py + 272, 76, 'SPACE');
  drawText(ctx, 'hold to charge, release to fire at the mouse aim', lx + 120, py + 286, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  const mx = lx + 34;
  const mw = 300;
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(mx, py + 304, mw * 0.5, 12);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(mx + mw * 0.5, py + 304, mw * 0.35, 12);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(mx + mw * 0.85, py + 304, mw * 0.15, 12);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(mx, py + 304, mw, 12);
  drawText(ctx, '85%+ = flaming Dragon Strike', mx + mw + 14, py + 311, `700 13px ${FONT_BODY}`, '#facc15', 'left');
  // Step 4: pass / through / tackle.
  stepTitle(4, 'PASS, THROUGH BALL & TACKLE', py + 342);
  kx = lx + 34;
  kx = drawKeycap(ctx, kx, py + 356, 30, 'X');
  drawText(ctx, 'passes to feet ·', kx + 4, py + 370, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  kx = drawKeycap(ctx, kx + 118, py + 356, 30, 'C');
  drawText(ctx, 'plays the through ball into space ahead of a runner', kx + 4, py + 370, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  drawText(ctx, 'Space beside the carrier lunges — reach the ball cleanly or it is a foul, a free kick and a yellow card', lx + 34, py + 396, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  // Step 5: modes, 2P, formations.
  stepTitle(5, 'MODES, FORMATIONS & 2P LOCAL', py + 424);
  drawText(ctx, 'Quick Match 2:00 · Tournament (Wolves → Eagles → Dragons) · Penalty Shootout', lx + 34, py + 446, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  drawText(ctx, 'Formations 2-1-1 / 1-2-1 / 1-1-2 reshape your team — opponents bring their own', lx + 34, py + 468, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  drawText(ctx, '2P: P2 uses arrows, / shoot, . pass, , through, M switch, right Shift sprint', lx + 34, py + 490, `400 14px ${FONT_BODY}`, '#e2e8f0', 'left');
  drawText(ctx, 'P pause · H help · Q menu · goals replay in slow motion', lx + 34, py + 512, `400 14px ${FONT_BODY}`, '#94a3b8', 'left');
  drawText(ctx, 'Press Enter, H or click to close', PITCH_CX, py + ph - 22, `700 15px ${FONT_BODY}`, '#94a3b8');
  void state;
}

function drawStatsTable(ctx, state, cx, topY, width, grow = 1) {
  const poss = possessionPct(state);
  const share = (a, b) => (a + b > 0 ? a / (a + b) : 0.5);
  const rows = [
    ['POSSESSION', `${poss[0]}%`, `${poss[1]}%`, poss[0] / 100],
    ['SHOTS', state.shots[0], state.shots[1], share(state.shots[0], state.shots[1])],
    ['ON TARGET', state.stats.onTarget[0], state.stats.onTarget[1], share(state.stats.onTarget[0], state.stats.onTarget[1])],
    ['SAVES', state.saves[0], state.saves[1], share(state.saves[0], state.saves[1])],
    ['PASSES', state.stats.passes[0], state.stats.passes[1], share(state.stats.passes[0], state.stats.passes[1])],
    ['THROUGH BALLS', state.stats.through[0], state.stats.through[1], share(state.stats.through[0], state.stats.through[1])],
    ['CORNERS', state.stats.corners[0], state.stats.corners[1], share(state.stats.corners[0], state.stats.corners[1])],
    ['FOULS', state.stats.fouls[0], state.stats.fouls[1], share(state.stats.fouls[0], state.stats.fouls[1])],
  ];
  const leftX = cx - width / 2;
  rows.forEach(([label, a, b, frac], i) => {
    const y = topY + i * 24;
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(leftX, y - 12, width, 24);
    }
    drawText(ctx, String(a), leftX + 44, y - 3, `900 17px ${FONT_BODY}`, '#ffffff');
    drawText(ctx, label, cx, y - 3, `700 13px ${FONT_BODY}`, '#94a3b8');
    drawText(ctx, String(b), leftX + width - 44, y - 3, `900 17px ${FONT_BODY}`, '#ffffff');
    // Every row carries its comparison bar, growing in on arrival.
    const barX = leftX + 84;
    const barW = width - 168;
    const mid = barX + barW / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(barX, y + 6, barW, 5);
    ctx.fillStyle = teamInfo(state, 0).color;
    ctx.fillRect(mid - (barW / 2) * frac * grow, y + 6, (barW / 2) * frac * grow, 5);
    ctx.fillStyle = teamInfo(state, 1).color;
    ctx.fillRect(mid, y + 6, (barW / 2) * (1 - frac) * grow, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(mid - 0.75, y + 5, 1.5, 7);
  });
  return topY + rows.length * 24;
}

function drawButton(ctx, b, label, primary) {
  ctx.fillStyle = primary ? '#f59e0b' : 'rgba(51,65,85,0.95)';
  roundedRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  drawText(ctx, label, b.x + b.w / 2, b.y + b.h / 2 + 1, `900 18px ${FONT_BODY}`, primary ? '#0f172a' : '#e2e8f0');
}

function drawFullTime(ctx, state, view) {
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, HUD_HEIGHT, STAGE.width, STAGE.height - HUD_HEIGHT);
  const champion = state.tournament && state.tournament.champion;
  if (champion) {
    // Confetti rain over the champions' screen.
    for (const bit of RAIN) {
      const y = ((bit.off + view.time * bit.speed) % 760) + HUD_HEIGHT;
      const x = bit.x + Math.sin(view.time * 2 + bit.ph) * 14;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(view.time * 3 + bit.ph);
      ctx.fillStyle = bit.c;
      ctx.fillRect(-bit.size / 2, -bit.size / 4, bit.size, bit.size / 2);
      ctx.restore();
    }
  }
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
  drawStatsTable(ctx, state, PITCH_CX, py + 200, 470, Math.min(1, state.phaseT * 1.6));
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
  const glow = ctx.createRadialGradient(cx, cy, 6, cx, cy, 92 * scale);
  glow.addColorStop(0, 'rgba(250,204,21,0.35)');
  glow.addColorStop(1, 'rgba(250,204,21,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 92 * scale, 0, Math.PI * 2);
  ctx.fill();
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
    drawText(
      ctx,
      state.settings.players === 2 ? 'P1 AIM WITH THE MOUSE · P2 KEEPS WITH ↑ ↓' : 'AIM WITH THE MOUSE · CLICK TO SHOOT',
      PITCH_CX,
      PITCH.top + 26,
      `900 19px ${FONT_BODY}`,
      '#ffffff',
      'center',
      true,
    );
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
  const scorerText =
    state.scorer >= 0
      ? `SLOW-MOTION REPLAY · No. ${state.players[state.scorer].num} ${teamName(state, state.players[state.scorer].team)}`
      : 'SLOW-MOTION REPLAY';
  drawText(ctx, scorerText, PITCH_CX, PITCH.bottom - 52, `900 17px ${FONT_BODY}`, '#facc15', 'center', true);
}

function drawHintBar(ctx, state) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 752, STAGE.width, STAGE.height - 752);
  let text =
    'WASD move · Shift sprint (watch stamina) · Hold Space to charge · X pass · C through ball · E switch · Space by the carrier tackles · P pause · H help';
  if (state.settings.players === 2 && state.phase === 'play') {
    text = 'P1 WASD + Space/X/C/E · P2 Arrows + / . , M · sprint drains stamina · P pause · H help';
  }
  if (state.phase === 'title') text = '↑ ↓ choose · ← → change mode, players, difficulty, formation, team · Enter or click to start · H help';
  if (state.phase === 'shootout') {
    text = state.settings.players === 2
      ? 'P1 shoots with the mouse, P2 keeps with ↑ ↓ · then P2 shoots with ↑ ↓ + /, P1 keeps with W/S'
      : 'Shoot: aim with the mouse and click · Keep: pick your dive with ↑ ↓';
  }
  if (state.phase === 'replay') text = 'Goal replay in slow motion — press any key to skip';
  drawText(ctx, text, PITCH_CX, 776, `400 15px ${FONT_BODY}`, '#cbd5e1');
}

export function drawScene(ctx, state, view) {
  // Broadcast camera: a gentle pan following the ball.
  const focusX = state.phase === 'replay' && state.replayView ? state.replayView.bx : state.ball.x;
  const focusY = state.phase === 'replay' && state.replayView ? state.replayView.by : state.ball.y;
  const camX = Math.max(-16, Math.min(16, (focusX - PITCH_CX) * 0.05));
  const camY = Math.max(-8, Math.min(8, (focusY - PITCH_CY) * 0.03));
  ctx.save();
  ctx.translate(-camX, -camY);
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
        runPhase: f[6] || 0,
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
  ctx.restore();
  if (state.phase === 'shootout') drawShootoutOverlay(ctx, state, view);
  drawHud(ctx, state);
  if (state.phase === 'title') drawMenu(ctx, state, view);
  else if (state.phase === 'fulltime') drawFullTime(ctx, state, view);
  else if (state.phase === 'bracket') drawBracket(ctx, state);
  else if (state.phase === 'shootoutEnd') drawShootoutEnd(ctx, state);
  else if (state.phase === 'replay') {
    drawReplayOverlay(ctx, state);
    drawBanner(ctx, state);
  } else drawBanner(ctx, state);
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
