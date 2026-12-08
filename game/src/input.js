// Keyboard and mouse input, translated into the snapshot the simulation
// consumes each step: a move vector, sprint, shoot hold/release edges, a
// pass edge, and the mouse position in stage coordinates for aiming.

export function createInput(canvas, stage) {
  const keys = new Set();
  const mouse = { x: stage.width * 0.75, y: stage.height / 2, down: false, seen: false };
  let shootWasHeld = false;
  let passQueued = false;
  let startQueued = false;
  let restartQueued = false;
  let pauseQueued = false;
  let clickQueued = null;
  let navXQueued = 0;
  let navYQueued = 0;
  let confirmQueued = false;
  let helpQueued = false;
  let backQueued = false;

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyX', 'KeyP', 'KeyR', 'Enter',
    'KeyH', 'KeyQ', 'Escape',
  ]);

  function onKeyDown(e) {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyX') passQueued = true;
    if (e.code === 'Enter' || e.code === 'Space') {
      startQueued = true;
      confirmQueued = true;
    }
    if (e.code === 'KeyR') restartQueued = true;
    if (e.code === 'KeyP' || e.code === 'Escape') pauseQueued = true;
    if (e.code === 'Escape') backQueued = true;
    if (e.code === 'KeyH') helpQueued = true;
    if (e.code === 'KeyQ') backQueued = true;
    if (e.code === 'ArrowUp' || e.code === 'KeyW') navYQueued = -1;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') navYQueued = 1;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') navXQueued = -1;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') navXQueued = 1;
  }
  function onKeyUp(e) {
    keys.delete(e.code);
  }
  function toStage(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * stage.width,
      y: ((e.clientY - rect.top) / rect.height) * stage.height,
    };
  }
  function onMouseMove(e) {
    const p = toStage(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.seen = true;
  }
  function onMouseDown(e) {
    const p = toStage(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.seen = true;
    clickQueued = p;
    startQueued = true;
    if (e.button === 0) mouse.down = true;
    if (e.button === 2) passQueued = true;
  }
  function onMouseUp(e) {
    if (e.button === 0) mouse.down = false;
  }
  function onContextMenu(e) {
    e.preventDefault();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  function snapshot() {
    let moveX = 0;
    let moveY = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveY -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveY += 1;
    const shootHeld = keys.has('Space') || mouse.down;
    const snap = {
      moveX,
      moveY,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      shootHeld,
      shootPressed: shootHeld && !shootWasHeld,
      passPressed: passQueued,
      startPressed: startQueued,
      restartPressed: restartQueued,
      pausePressed: pauseQueued,
      navX: navXQueued,
      navY: navYQueued,
      confirmPressed: confirmQueued,
      helpPressed: helpQueued,
      backPressed: backQueued,
      click: clickQueued,
      aimX: mouse.x,
      aimY: mouse.y,
      aimSeen: mouse.seen,
    };
    shootWasHeld = shootHeld;
    passQueued = false;
    startQueued = false;
    restartQueued = false;
    pauseQueued = false;
    navXQueued = 0;
    navYQueued = 0;
    confirmQueued = false;
    helpQueued = false;
    backQueued = false;
    clickQueued = null;
    return snap;
  }

  return { snapshot };
}
