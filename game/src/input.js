// Keyboard and mouse input, translated into the snapshot the simulation
// consumes each step. Two local players share the keyboard: player 1
// plays WASD + Space/X/C/E, player 2 plays the arrow keys + / . , M.
// The snapshot carries structured p1/p2 inputs plus the legacy flat
// fields (player 1) the menus and tests already speak.

export function createInput(canvas, stage) {
  const keys = new Set();
  const mouse = { x: stage.width * 0.75, y: stage.height / 2, down: false, seen: false };
  let shootWasHeld = false;
  let shoot2WasHeld = false;
  let passQueued = false;
  let pass2Queued = false;
  let throughQueued = false;
  let through2Queued = false;
  let switchQueued = false;
  let switch2Queued = false;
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
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyX', 'KeyC', 'KeyE', 'KeyP',
    'KeyR', 'Enter', 'KeyH', 'KeyQ', 'Escape',
    'Slash', 'Period', 'Comma', 'KeyM', 'Numpad0',
  ]);

  function onKeyDown(e) {
    if (GAME_KEYS.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyX') passQueued = true;
    if (e.code === 'Period') pass2Queued = true;
    if (e.code === 'KeyC') throughQueued = true;
    if (e.code === 'Comma') through2Queued = true;
    if (e.code === 'KeyE') switchQueued = true;
    if (e.code === 'KeyM') switch2Queued = true;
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
    if (keys.has('KeyA')) moveX -= 1;
    if (keys.has('KeyD')) moveX += 1;
    if (keys.has('KeyW')) moveY -= 1;
    if (keys.has('KeyS')) moveY += 1;
    let move2X = 0;
    let move2Y = 0;
    if (keys.has('ArrowLeft')) move2X -= 1;
    if (keys.has('ArrowRight')) move2X += 1;
    if (keys.has('ArrowUp')) move2Y -= 1;
    if (keys.has('ArrowDown')) move2Y += 1;
    const shootHeld = keys.has('Space') || mouse.down;
    const shoot2Held = keys.has('Slash') || keys.has('Numpad0');
    const p1 = {
      moveX,
      moveY,
      sprint: keys.has('ShiftLeft'),
      shootHeld,
      shootPressed: shootHeld && !shootWasHeld,
      passPressed: passQueued,
      throughPressed: throughQueued,
      switchPressed: switchQueued,
      aimX: mouse.x,
      aimY: mouse.y,
      aimSeen: mouse.seen,
    };
    const p2 = {
      moveX: move2X,
      moveY: move2Y,
      sprint: keys.has('ShiftRight'),
      shootHeld: shoot2Held,
      shootPressed: shoot2Held && !shoot2WasHeld,
      passPressed: pass2Queued,
      throughPressed: through2Queued,
      switchPressed: switch2Queued,
      aimX: 0,
      aimY: stage.height / 2,
      aimSeen: false,
    };
    const snap = {
      moveX,
      moveY,
      sprint: p1.sprint,
      shootHeld,
      shootPressed: p1.shootPressed,
      passPressed: passQueued,
      throughPressed: throughQueued,
      switchPressed: switchQueued,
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
      p1,
      p2,
    };
    shootWasHeld = shootHeld;
    shoot2WasHeld = shoot2Held;
    passQueued = false;
    pass2Queued = false;
    throughQueued = false;
    through2Queued = false;
    switchQueued = false;
    switch2Queued = false;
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
