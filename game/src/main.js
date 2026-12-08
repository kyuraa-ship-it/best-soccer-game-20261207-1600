// Shaolin Strike — browser shell. Owns the canvas, the fixed-step loop,
// pause, the play-again button and the sound events; the match itself
// lives in world.js and every frame is drawn by render.js.

import { STAGE } from './config.js';
import { createMatch, stepMatch } from './world.js';
import { drawScene } from './render.js';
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
  const pausable = ['play', 'setpiece', 'goal', 'replay', 'shootout'].includes(state.phase);
  if (snap.pausePressed && pausable) paused = !paused;
  if (snap.startPressed || snap.click) audio.unlock();
  aimFallback(snap);
  // The help overlay freezes play; one step still runs on H/Q so the
  // simulation can close help or return to the menu.
  const frozen = paused || (state.showHelp && state.phase !== 'title');
  if (frozen && (snap.helpPressed || snap.backPressed)) {
    stepMatch(state, snap, STEP);
    for (const ev of state.events) audio.playEvent(ev);
    if (state.phase === 'title') paused = false;
  } else if (!frozen) {
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      const clearEdges = (h) =>
        h
          ? {
              ...h,
              shootPressed: false,
              passPressed: false,
              throughPressed: false,
              switchPressed: false,
            }
          : h;
      const stepInput =
        steps === 0
          ? snap
          : {
              ...snap,
              shootPressed: false,
              passPressed: false,
              throughPressed: false,
              switchPressed: false,
              startPressed: false,
              restartPressed: false,
              pausePressed: false,
              navX: 0,
              navY: 0,
              confirmPressed: false,
              helpPressed: false,
              backPressed: false,
              click: null,
              p1: clearEdges(snap.p1),
              p2: clearEdges(snap.p2),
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
