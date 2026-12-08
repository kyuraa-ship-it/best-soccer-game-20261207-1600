// Shaolin Strike — browser shell. Owns the canvas, the fixed-step loop,
// pause, the play-again button and the sound events; the match itself
// lives in world.js and every frame is drawn by render.js.

import { STAGE } from './config.js';
import { createMatch, stepMatch } from './world.js';
import { drawScene, FULLTIME_BUTTON } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const seedParam = params.get('seed');
const seed = seedParam !== null ? Number(seedParam) >>> 0 : (Date.now() % 2147483647) >>> 0;
const shotName = params.get('shot');

const state = createMatch(seed);
const staged = shotName !== null && stageShot(state, shotName);

const input = createInput(canvas, STAGE);
const audio = createAudio();
let paused = false;

const STEP = 1 / 60;
let accumulator = 0;
let lastTime = performance.now();

function aimFallback(snap) {
  if (snap.aimSeen) return;
  const me = state.players[state.controlled];
  snap.aimX = me.x + Math.cos(me.face) * 240;
  snap.aimY = me.y + Math.sin(me.face) * 240;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (staged) {
    // Screenshot mode: hold the posed scene still, exactly as staged.
    drawScene(ctx, state, { time: 2.0, paused: false });
    return;
  }
  const elapsed = Math.min(0.25, (now - lastTime) / 1000);
  lastTime = now;
  const snap = input.snapshot();
  if (snap.pausePressed && state.phase !== 'fulltime') paused = !paused;
  if (snap.startPressed || snap.click) audio.unlock();
  if (state.phase === 'fulltime' && snap.click) {
    const b = FULLTIME_BUTTON;
    const c = snap.click;
    if (c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h) {
      snap.restartPressed = true;
    }
  }
  aimFallback(snap);
  if (!paused) {
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      const stepInput =
        steps === 0
          ? snap
          : {
              ...snap,
              shootPressed: false,
              passPressed: false,
              startPressed: false,
              restartPressed: false,
              pausePressed: false,
              click: null,
            };
      stepMatch(state, stepInput, STEP);
      for (const ev of state.events) audio.playEvent(ev);
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === 5) accumulator = 0;
  }
  drawScene(ctx, state, { time: now / 1000, paused });
}

drawScene(ctx, state, { time: 2.0, paused: false });
window.__shaolinStrikeReady = true;
requestAnimationFrame(frame);
