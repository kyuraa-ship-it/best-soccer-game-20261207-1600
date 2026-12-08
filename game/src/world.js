// Shaolin Strike — the match simulation. Pure logic, no DOM; every
// random choice goes through the seeded generator, so matches replay.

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
  FORMATIONS,
  STAMINA,
  formationHome,
  goalLineX,
  attackGoalX,
  MODES,
  DIFFICULTY,
  KITS,
  OPPONENTS,
  TOURNAMENT_MATCH_SECONDS,
  REPLAY_SECONDS,
  FOUL_FREEKICK_SECONDS,
  SHOOTOUT,
  shootoutZoneCenter,
  shootoutZoneOf,
  MENU_ROWS,
  FULLTIME_BUTTONS,
  BRACKET_BUTTON,
  SHOOTOUT_END_BUTTON,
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

export const PHASES = [
  'title', // main menu
  'play',
  'goal',
  'replay',
  'setpiece',
  'fulltime',
  'bracket', // tournament intermission
  'shootout',
  'shootoutEnd',
];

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
    controlled2: 9, // team 1 forward, human-driven in 2P local play
    switchT: 0, // control-switch flash timers for the renderer
    switchT2: 0,
    charge: { active: false, power: 0, aimX: PITCH.right, aimY: PITCH_CY },
    charge2: { active: false, power: 0, aimX: PITCH.left, aimY: PITCH_CY },
    lastShot: { power: 0, t: 99, dragon: false },
    banner: { text: '', sub: '', t: 99 },
    setPiece: null,
    particles: [],
    events: [],
    scorer: -1,
    kickoffTeam: 0,
    // Revision package state.
    settings: { mode: 'quick', difficulty: 1, kit: 0, formation: 0, players: 1 },
    menu: { row: MENU_ROWS.length - 1 },
    showHelp: false,
    matchSeconds: MATCH_SECONDS,
    stats: {
      possession: [0, 0], // seconds with the ball
      onTarget: [0, 0],
      fouls: [0, 0],
      corners: [0, 0],
      passes: [0, 0],
      through: [0, 0], // through balls played into space
    },
    foulCooldown: 0,
    shotMark: null,
    stepCount: 0,
    replayBuf: [],
    replay: null, // {frames, t} while the goal replay plays
    replayView: null, // frame the renderer draws during 'replay'
    tournament: null, // {round, results, champion, over}
    shootout: null,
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
        yellow: 0,
        stamina: 1, // sprint meter, 0..1
        runPhase: 0, // leg-swing phase for the renderer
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
    spin: 0, // accumulated roll for the renderer
    through: null, // {x, y} lead point while a through ball runs
  };
  applyFormations(state);
  resetKickoff(state, 0);
  return state;
}

// Each team's formation: the player's choice, or the opponent's own.
export function formationOf(state, team) {
  if (team === 0) return state.settings.formation;
  if (state.tournament) return OPPONENTS[state.tournament.round].formation;
  return 1;
}

// Writes formation homes, roles and numbers onto the players.
export function applyFormations(state) {
  for (let team = 0; team < 2; team++) {
    const spots = FORMATIONS[formationOf(state, team)].spots;
    for (let i = 0; i < spots.length; i++) {
      const p = state.players[playerIndex(team, i)];
      p.home = formationHome(team, i, formationOf(state, team));
      p.role = spots[i].role;
      p.num = spots[i].num;
    }
  }
}

// Team identity for display: the player's chosen kit, and in a tournament
// the current opponent. Physics always uses TEAMS attack directions.
export function teamInfo(state, team) {
  if (team === 0) return { ...KITS[state.settings.kit], attackDir: 1 };
  if (state.tournament) {
    return { ...OPPONENTS[state.tournament.round], attackDir: -1 };
  }
  return TEAMS[1];
}

export function teamName(state, team) {
  return teamInfo(state, team).name;
}

function diffOf(state) {
  // 2P: team 1's AI uses NORMAL so difficulty handicaps nobody.
  if (state.settings.players === 2) return DIFFICULTY[1];
  return DIFFICULTY[state.settings.difficulty];
}

function resetMatchFields(state) {
  state.clock = 0;
  state.score = [0, 0];
  state.shots = [0, 0];
  state.saves = [0, 0];
  state.goldenGoal = false;
  state.endAfterGoal = false;
  state.stats = {
    possession: [0, 0],
    onTarget: [0, 0],
    fouls: [0, 0],
    corners: [0, 0],
    passes: [0, 0],
    through: [0, 0],
  };
  state.foulCooldown = 0;
  state.replayBuf = [];
  state.replay = null;
  state.replayView = null;
  state.particles = [];
  state.charge.active = false;
  state.charge.power = 0;
  state.charge2.active = false;
  state.charge2.power = 0;
  state.switchT = 0;
  state.switchT2 = 0;
  for (const p of state.players) {
    p.yellow = 0;
    p.stamina = 1;
  }
  resetKickoff(state, 0);
}

// Starts the mode chosen in the menu. Also the public entry the fuzz gate
// and feature tests use, so menu and tests drive the same code path.
export function startMode(state, settings) {
  if (settings) {
    state.settings = {
      mode: settings.mode ?? state.settings.mode,
      difficulty: settings.difficulty ?? state.settings.difficulty,
      kit: settings.kit ?? state.settings.kit,
      formation: settings.formation ?? state.settings.formation,
      players: settings.players ?? state.settings.players,
    };
  }
  state.showHelp = false;
  state.shootout = null;
  state.tournament =
    state.settings.mode === 'tournament'
      ? { round: 0, results: [], champion: false, over: false }
      : null;
  applyFormations(state);
  resetMatchFields(state);
  const mode = state.settings.mode;
  if (mode === 'shootout') {
    state.tournament = null;
    state.matchSeconds = MATCH_SECONDS;
    setupShootout(state, false);
    state.phase = 'shootout';
    state.phaseT = 0;
    showBanner(state, 'PENALTY SHOOTOUT', 'Best of five · aim for the corners');
    state.events.push('whistle_start');
    return state;
  }
  if (mode === 'tournament') {
    state.tournament = { round: 0, results: [], champion: false, over: false };
    state.matchSeconds = TOURNAMENT_MATCH_SECONDS;
    state.phase = 'play';
    state.phaseT = 0;
    showBanner(
      state,
      OPPONENTS[0].roundName,
      `${teamName(state, 0)} vs ${OPPONENTS[0].name} · win to advance`,
    );
    state.events.push('whistle_start');
    return state;
  }
  state.tournament = null;
  state.matchSeconds = MATCH_SECONDS;
  state.phase = 'play';
  state.phaseT = 0;
  showBanner(
    state,
    'KICK OFF',
    state.settings.players === 2
      ? `${teamName(state, 0)} vs ${teamName(state, 1)} · 2P LOCAL · ${FORMATIONS[state.settings.formation].name}`
      : `${teamName(state, 0)} vs ${teamName(state, 1)} · ${DIFFICULTY[state.settings.difficulty].name} · ${FORMATIONS[state.settings.formation].name}`,
  );
  state.events.push('whistle_start');
  return state;
}

function backToMenu(state) {
  state.tournament = null;
  state.shootout = null;
  state.replay = null;
  state.replayView = null;
  resetMatchFields(state);
  state.phase = 'title';
  state.phaseT = 0;
  state.menu.row = MENU_ROWS.length - 1;
  state.banner.t = 99;
}

// --- Main menu (phase 'title') ---

function cycleMenuValue(state, rowId, delta) {
  const s = state.settings;
  if (rowId === 'mode') {
    const idx = MODES.findIndex((m) => m.id === s.mode);
    s.mode = MODES[(idx + delta + MODES.length) % MODES.length].id;
  } else if (rowId === 'players') {
    s.players = s.players === 2 ? 1 : 2;
  } else if (rowId === 'difficulty') {
    s.difficulty = (s.difficulty + delta + DIFFICULTY.length) % DIFFICULTY.length;
  } else if (rowId === 'formation') {
    s.formation = (s.formation + delta + FORMATIONS.length) % FORMATIONS.length;
    // Show the new shape at once behind the menu panel.
    applyFormations(state);
    for (const p of state.players) {
      p.x = p.home.x;
      p.y = p.home.y;
      p.vx = 0;
      p.vy = 0;
    }
  } else if (rowId === 'kit') {
    s.kit = (s.kit + delta + KITS.length) % KITS.length;
  }
}

function stepMenu(state, input) {
  if (state.showHelp) {
    if (input.confirmPressed || input.startPressed || input.backPressed || input.helpPressed || input.click) {
      state.showHelp = false;
    }
    return;
  }
  const rows = MENU_ROWS;
  if (input.navY) {
    state.menu.row = (state.menu.row + input.navY + rows.length) % rows.length;
    state.events.push('control');
  }
  const row = rows[state.menu.row];
  if (input.navX) {
    cycleMenuValue(state, row.id, input.navX);
    state.events.push('control');
  }
  if (input.helpPressed) {
    state.showHelp = true;
    return;
  }
  if (input.click) {
    const c = input.click;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h) {
        state.menu.row = i;
        if (r.id === 'start') {
          startMode(state);
        } else if (r.id === 'help') {
          state.showHelp = true;
        } else {
          cycleMenuValue(state, r.id, c.x < r.x + 80 ? -1 : 1);
          state.events.push('control');
        }
        return;
      }
    }
    return;
  }
  if (input.confirmPressed || input.startPressed) {
    if (row.id === 'start') startMode(state);
    else if (row.id === 'help') state.showHelp = true;
    else {
      cycleMenuValue(state, row.id, 1);
      state.events.push('control');
    }
  }
}

// --- Penalty shootout ---

function placeShootoutActors(state) {
  const so = state.shootout;
  const shooterIdx = so.turn === 0 ? 4 : 9;
  const keeperIdx = so.turn === 0 ? 5 : 0;
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    p.vx = 0;
    p.vy = 0;
    p.kickT = 0;
    p.diveT = 0;
    if (i === shooterIdx) {
      p.x = SHOOTOUT.spotX - 36;
      p.y = PITCH_CY;
      p.face = 0;
    } else if (i === keeperIdx) {
      p.x = PITCH.right - 16;
      p.y = PITCH_CY;
      p.face = Math.PI;
    } else if (p.team === 0) {
      p.x = PITCH_CX - 150;
      p.y = PITCH_CY - 150 + (i % 5) * 72;
      p.face = 0;
    } else {
      p.x = PITCH_CX + 150;
      p.y = PITCH_CY - 150 + (i % 5) * 72;
      p.face = Math.PI;
    }
  }
  const ball = state.ball;
  ball.x = SHOOTOUT.spotX;
  ball.y = PITCH_CY;
  ball.vx = 0;
  ball.vy = 0;
  ball.owner = -1;
  ball.passTarget = -1;
  ball.flame = false;
  ball.lastTouch = so.turn;
  ball.lastPlayer = shooterIdx;
  state.controlled = shooterIdx;
}

function setupShootout(state, tiebreak) {
  state.shootout = {
    tiebreak,
    kicks: tiebreak ? SHOOTOUT.tiebreakKicks : SHOOTOUT.kicks,
    turn: 0,
    taken: [0, 0],
    scored: [0, 0],
    results: [],
    sub: 'aim',
    t: 0,
    aimY: PITCH_CY,
    shotZone: 1,
    keeperZone: 1,
    crossY: PITCH_CY,
    fromX: SHOOTOUT.spotX,
    fromY: PITCH_CY,
    goal: false,
    msg: '',
    winner: -1,
    sudden: false,
  };
  placeShootoutActors(state);
}

function shootoutBeginFly(state) {
  const so = state.shootout;
  so.sub = 'fly';
  so.t = 0;
  so.fromX = state.ball.x;
  so.fromY = state.ball.y;
  const shooterIdx = so.turn === 0 ? 4 : 9;
  const keeperIdx = so.turn === 0 ? 5 : 0;
  state.players[shooterIdx].kickT = 0.35;
  const keeper = state.players[keeperIdx];
  keeper.diveT = SHOOTOUT.flySeconds + 0.25;
  keeper.diveDir = so.keeperZone === 0 ? -1 : so.keeperZone === 2 ? 1 : 0;
  state.events.push('kick');
}

function shootoutWinner(so) {
  const [t0, t1] = so.taken;
  const [s0, s1] = so.scored;
  if (!so.sudden) {
    if (s0 > s1 + (so.kicks - t1)) return 0;
    if (s1 > s0 + (so.kicks - t0)) return 1;
    if (t0 >= so.kicks && t1 >= so.kicks) {
      if (s0 !== s1) return s0 > s1 ? 0 : 1;
      so.sudden = true;
    }
    return -1;
  }
  if (t0 === t1 && t0 > so.kicks && s0 !== s1) return s0 > s1 ? 0 : 1;
  return -1;
}

function finishShootout(state) {
  const so = state.shootout;
  state.controlled = 4; // shootout staging pointed control at the shooter
  state.events.push('whistle_end');
  if (so.tiebreak && state.tournament) {
    const won = so.winner === 0;
    state.tournament.results.push({
      opp: state.tournament.round,
      score: [...state.score],
      shootout: [...so.scored],
      won,
    });
    if (won && state.tournament.round === OPPONENTS.length - 1) {
      state.tournament.champion = true;
      state.events.push('trophy');
      spawnParticles(state, 'confetti', PITCH_CX, PITCH_CY - 80, 120, 340);
    }
    if (!won) state.tournament.over = true;
    state.phase = 'bracket';
    state.phaseT = 0;
    return;
  }
  if (so.winner === 0) {
    state.events.push('trophy');
    spawnParticles(state, 'confetti', PITCH_CX, PITCH_CY - 80, 110, 320);
  }
  state.phase = 'shootoutEnd';
  state.phaseT = 0;
}

function stepShootout(state, input, dt) {
  const so = state.shootout;
  const diff = diffOf(state);
  const h1 = humanInput(state, input, 1);
  so.t += dt;
  const shooterIdx = so.turn === 0 ? 4 : 9;
  const keeperIdx = so.turn === 0 ? 5 : 0;
  const shooter = state.players[shooterIdx];
  const keeper = state.players[keeperIdx];

  if (so.sub === 'aim') {
    if (so.turn === 0) {
      so.aimY = input.aimSeen
        ? clamp(input.aimY, GOAL.mouthTop - 46, GOAL.mouthBottom + 46)
        : clamp(PITCH_CY + (h1.moveY || 0) * 96, GOAL.mouthTop - 46, GOAL.mouthBottom + 46);
      shooter.face = angleTo(shooter.x, shooter.y, PITCH.right, so.aimY);
      if (state.settings.players === 2 && input.p2) {
        // Player 2 keeps goal: arrows pick the dive zone live.
        so.keeperZone =
          (input.p2.moveY || 0) < -0.3 ? 0 : (input.p2.moveY || 0) > 0.3 ? 2 : 1;
        keeper.y = PITCH_CY + (shootoutZoneCenter(so.keeperZone) - PITCH_CY) * 0.3;
      }
      if (input.shootPressed || input.click || so.t >= SHOOTOUT.aimSeconds) {
        so.shotZone = shootoutZoneOf(so.aimY);
        so.crossY = so.aimY;
        if (state.settings.players === 2 && input.p2) {
          // keeperZone already chosen by player 2 above.
        } else if (nextRandom(state) < diff.shootoutGuess) {
          so.keeperZone = so.shotZone;
        } else {
          const others = [0, 1, 2].filter((z) => z !== so.shotZone);
          so.keeperZone = others[Math.floor(nextRandom(state) * 2)];
        }
        shootoutBeginFly(state);
      }
    } else if (state.settings.players === 2 && input.p2) {
      // Player 2 shoots: arrows steer the aim, the shoot key fires.
      so.aimY = clamp(so.aimY + (input.p2.moveY || 0) * 320 * dt, GOAL.mouthTop - 46, GOAL.mouthBottom + 46);
      shooter.face = angleTo(shooter.x, shooter.y, PITCH.right, so.aimY);
      so.keeperZone =
        (h1.moveY || 0) < -0.3
          ? 0
          : (h1.moveY || 0) > 0.3
            ? 2
            : input.aimSeen
              ? shootoutZoneOf(input.aimY)
              : 1;
      keeper.y = PITCH_CY + (shootoutZoneCenter(so.keeperZone) - PITCH_CY) * 0.3;
      if (input.p2.shootPressed || so.t >= SHOOTOUT.aimSeconds) {
        so.shotZone = shootoutZoneOf(so.aimY);
        so.crossY = so.aimY;
        shootoutBeginFly(state);
      }
    } else {
      so.keeperZone =
        (h1.moveY || 0) < -0.3
          ? 0
          : (h1.moveY || 0) > 0.3
            ? 2
            : input.aimSeen
              ? shootoutZoneOf(input.aimY)
              : 1;
      keeper.y = PITCH_CY + (shootoutZoneCenter(so.keeperZone) - PITCH_CY) * 0.3;
      if (so.t >= SHOOTOUT.aiAimSeconds) {
        const r = nextRandom(state);
        so.shotZone = r < 0.38 ? 0 : r < 0.62 ? 1 : 2;
        so.crossY = shootoutZoneCenter(so.shotZone) + randomRange(state, -diff.shootoutErr, diff.shootoutErr);
        shootoutBeginFly(state);
      }
    }
  } else if (so.sub === 'fly') {
    const k = clamp(so.t / SHOOTOUT.flySeconds, 0, 1);
    const smooth = k * k * (3 - 2 * k);
    state.ball.x = so.fromX + (PITCH.right + 12 - so.fromX) * smooth;
    state.ball.y = so.fromY + (so.crossY - so.fromY) * smooth;
    state.ball.spin += dt * 22;
    keeper.y = PITCH_CY + (shootoutZoneCenter(so.keeperZone) - PITCH_CY) * Math.min(1, k * 1.7);
    if (so.t >= SHOOTOUT.flySeconds) {
      const inMouth = so.crossY > GOAL.mouthTop + 2 && so.crossY < GOAL.mouthBottom - 2;
      const centre = shootoutZoneCenter(so.keeperZone);
      const reach = centre + clamp(so.crossY - centre, -SHOOTOUT.saveReach, SHOOTOUT.saveReach);
      so.goal = inMouth && Math.abs(so.crossY - reach) > SHOOTOUT.saveWindow;
      so.taken[so.turn] += 1;
      so.results.push({ team: so.turn, goal: so.goal });
      if (so.goal) {
        so.scored[so.turn] += 1;
        so.msg = 'GOAL!';
        state.events.push('goal');
        spawnParticles(state, 'confetti', state.ball.x, state.ball.y, 40, 240);
      } else if (!inMouth) {
        so.msg = 'WIDE!';
        state.events.push('bounce');
      } else {
        so.msg = 'SAVED!';
        state.saves[1 - so.turn] += 1;
        state.events.push('save');
        state.ball.x = PITCH.right - 30;
        state.ball.y = clamp(so.crossY + (so.crossY < PITCH_CY ? -34 : 34), PITCH.top + 12, PITCH.bottom - 12);
      }
      so.sub = 'result';
      so.t = 0;
    }
  } else if (so.sub === 'result') {
    if (so.t >= SHOOTOUT.resultSeconds) {
      const winner = shootoutWinner(so);
      if (winner >= 0) {
        so.winner = winner;
        finishShootout(state);
      } else {
        so.turn = 1 - so.turn;
        so.sub = 'aim';
        so.t = 0;
        so.msg = '';
        so.aimY = PITCH_CY;
        placeShootoutActors(state);
      }
    }
  }
  for (const p of state.players) integratePlayer(p, dt);
  stepParticles(state, dt);
}

function stepShootoutEnd(state, input) {
  if (input.restartPressed) {
    startMode(state);
    return;
  }
  const b = SHOOTOUT_END_BUTTON;
  const clicked =
    input.click &&
    input.click.x >= b.x &&
    input.click.x <= b.x + b.w &&
    input.click.y >= b.y &&
    input.click.y <= b.y + b.h;
  if (input.confirmPressed || input.startPressed || input.backPressed || clicked) {
    backToMenu(state);
  }
}

// --- Tournament bracket ---

function stepBracket(state, input) {
  const b = BRACKET_BUTTON;
  const clicked =
    input.click &&
    input.click.x >= b.x &&
    input.click.x <= b.x + b.w &&
    input.click.y >= b.y &&
    input.click.y <= b.y + b.h;
  if (!(input.confirmPressed || input.startPressed || input.restartPressed || clicked)) return;
  const tour = state.tournament;
  if (!tour || tour.champion || tour.over) {
    backToMenu(state);
    return;
  }
  tour.round += 1;
  applyFormations(state);
  resetMatchFields(state);
  state.matchSeconds = TOURNAMENT_MATCH_SECONDS;
  state.phase = 'play';
  state.phaseT = 0;
  showBanner(
    state,
    OPPONENTS[tour.round].roundName,
    `${teamName(state, 0)} vs ${OPPONENTS[tour.round].name} · win to advance`,
  );
  state.events.push('whistle_start');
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
    p.stamina = Math.min(1, p.stamina + 0.35); // a breather at kickoff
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
  ball.through = null;
  ball.shieldT = 0.5;
  state.charge.active = false;
  state.charge.power = 0;
  state.charge2.active = false;
  state.charge2.power = 0;
  state.setPiece = null;
  state.scorer = -1;
  pickControlled(state);
  pickControlled2(state);
}

export function playerIndex(team, formationIndex) {
  return team * FORMATION.length + formationIndex;
}

// The controlled man is the outfield player nearest the ball (with a
// margin against flicker); the carrier always takes control at once.
function pickControlledFor(state, team, currentIdx) {
  const ball = state.ball;
  const gk = playerIndex(team, 0);
  let best = currentIdx;
  let bestDist = Infinity;
  for (let i = 1; i < FORMATION.length; i++) {
    const idx = playerIndex(team, i);
    const p = state.players[idx];
    const d = distance(p.x, p.y, ball.x, ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = idx;
    }
  }
  const current = state.players[currentIdx];
  const currentDist = current
    ? distance(current.x, current.y, ball.x, ball.y)
    : Infinity;
  if (ball.owner >= 0 && state.players[ball.owner].team === team && ball.owner !== gk) {
    return ball.owner;
  }
  if (bestDist < currentDist - 26 || currentIdx === gk) return best;
  return currentIdx;
}

function pickControlled(state) {
  const next = pickControlledFor(state, 0, state.controlled);
  if (next !== state.controlled) state.switchT = 0.4;
  state.controlled = next;
}

function pickControlled2(state) {
  const next = pickControlledFor(state, 1, state.controlled2);
  if (next !== state.controlled2) state.switchT2 = 0.4;
  state.controlled2 = next;
}

// Manual switch: hand control to the next-nearest outfield man.
function switchControlled(state, team) {
  const ball = state.ball;
  const current = team === 0 ? state.controlled : state.controlled2;
  let best = current;
  let bestDist = Infinity;
  for (let i = 1; i < FORMATION.length; i++) {
    const idx = playerIndex(team, i);
    if (idx === current) continue;
    const p = state.players[idx];
    const d = distance(p.x, p.y, ball.x, ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = idx;
    }
  }
  if (team === 0) {
    state.controlled = best;
    state.switchT = 0.4;
  } else {
    state.controlled2 = best;
    state.switchT2 = 0.4;
  }
  state.events.push('control');
}

// Human input for one side: structured p1/p2, or legacy flat fields.
function humanInput(state, input, which) {
  if (which === 1) {
    if (input.p1) {
      if (state.settings.players === 1 && input.p2) {
        return {
          ...input.p1,
          moveX: input.p1.moveX || input.p2.moveX,
          moveY: input.p1.moveY || input.p2.moveY,
          sprint: input.p1.sprint || input.p2.sprint,
        };
      }
      return input.p1;
    }
    return {
      moveX: input.moveX || 0,
      moveY: input.moveY || 0,
      sprint: !!input.sprint,
      shootHeld: !!input.shootHeld,
      shootPressed: !!input.shootPressed,
      passPressed: !!input.passPressed,
      throughPressed: !!input.throughPressed,
      switchPressed: !!input.switchPressed,
      aimX: input.aimX,
      aimY: input.aimY,
      aimSeen: !!input.aimSeen,
    };
  }
  if (state.settings.players !== 2) return null;
  if (input.p2) return input.p2;
  return {
    moveX: 0, moveY: 0, sprint: false, shootHeld: false, shootPressed: false,
    passPressed: false, throughPressed: false, switchPressed: false,
    aimX: PITCH.left, aimY: PITCH_CY, aimSeen: false,
  };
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
  p.runPhase = (p.runPhase + Math.hypot(p.vx, p.vy) * dt * 0.055) % (Math.PI * 2);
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
  // Re-clamp after separation pushes (same bounds as integratePlayer).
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
  ball.through = null;
  ball.flame = power >= SHOT.dragonPower;
  p.kickT = 0.38;
  p.face = angle;
  state.shots[p.team] += 1;
  // On target: the shot's projection crosses the goal line in the mouth.
  const lineX = attackGoalX(p.team);
  const toward = p.team === 0 ? ball.vx > 1 : ball.vx < -1;
  let counted = false;
  if (toward) {
    const t = (lineX - ball.x) / ball.vx;
    const crossY = ball.y + ball.vy * t;
    if (crossY > GOAL.mouthTop - 4 && crossY < GOAL.mouthBottom + 4) {
      state.stats.onTarget[p.team] += 1;
      counted = true;
    }
  }
  state.shotMark = { team: p.team, clock: state.clock, counted };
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
  ball.through = null;
  ball.flame = false;
  p.kickT = 0.22;
  p.face = angle;
  state.stats.passes[p.team] += 1;
  state.events.push('pass');
}

// The through ball: played into space ahead of a runner, not to feet.
function bestThroughTarget(state, passerIdx) {
  const p = state.players[passerIdx];
  const dir = TEAMS[p.team].attackDir;
  let best = -1;
  let bestScore = -Infinity;
  for (let i = 1; i < FORMATION.length; i++) {
    const idx = playerIndex(p.team, i);
    if (idx === passerIdx) continue;
    const mate = state.players[idx];
    const forward = (mate.x - p.x) * dir;
    let nearestFoe = Infinity;
    for (let j = 1; j < FORMATION.length; j++) {
      const foe = state.players[playerIndex(1 - p.team, j)];
      nearestFoe = Math.min(nearestFoe, distance(mate.x, mate.y, foe.x, foe.y));
    }
    const d = distance(p.x, p.y, mate.x, mate.y);
    const score = forward * 0.55 + nearestFoe * 0.7 - d * 0.12;
    if (score > bestScore) {
      bestScore = score;
      best = idx;
    }
  }
  return best;
}

function throughBall(state, passerIdx, targetIdx) {
  const p = state.players[passerIdx];
  const target = state.players[targetIdx];
  const ball = state.ball;
  const dir = TEAMS[p.team].attackDir;
  const leadX = clamp(target.x + dir * 84 + target.vx * 0.45, PITCH.left + 30, PITCH.right - 30);
  const leadY = clamp(target.y + target.vy * 0.45, PITCH.top + 24, PITCH.bottom - 24);
  const d = distance(ball.x, ball.y, leadX, leadY);
  const speed = clamp(d * 3.1, 380, 880);
  const angle = angleTo(ball.x, ball.y, leadX, leadY);
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.owner = -1;
  ball.lastTouch = p.team;
  ball.lastPlayer = passerIdx;
  ball.lastKicker = passerIdx;
  ball.noTouchT = 0.14;
  ball.passTarget = targetIdx;
  ball.through = { x: leadX, y: leadY };
  ball.flame = false;
  p.kickT = 0.24;
  p.face = angle;
  state.stats.through[p.team] += 1;
  state.events.push('pass');
  spawnParticles(state, 'dust', ball.x, ball.y, 4, 70);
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
  ball.through = null;
  ball.flame = false;
  ball.shieldT = 0.35;
  if (previous >= 0) state.players[previous].stumbleT = 0.45;
  state.events.push('steal');
  pickControlled(state);
  pickControlled2(state);
}

// One human side: stamina sprint, shot charge, pass, through, lunge.
function stepHumanPlayer(state, idx, hin, dt, charge, isP2) {
  const p = state.players[idx];
  const ball = state.ball;
  const mine = ball.owner === idx;
  const moveX = clamp(hin.moveX || 0, -1, 1);
  const moveY = clamp(hin.moveY || 0, -1, 1);
  const moving = Math.hypot(moveX, moveY) > 0.05;

  // Sprint stamina: bonus fades as the meter empties.
  const sprinting = hin.sprint && moving && p.stamina > STAMINA.exhausted;
  let speed = mine ? SPEEDS.carrier : SPEEDS.player;
  if (sprinting) {
    const top = mine ? SPEEDS.carrierSprint : SPEEDS.playerSprint;
    const fade = clamp(p.stamina / STAMINA.fadeBelow, 0, 1);
    speed = speed + (top - speed) * (STAMINA.tiredFloor + (1 - STAMINA.tiredFloor) * fade);
    p.stamina = clamp(p.stamina - STAMINA.drain * dt, 0, 1);
  } else {
    p.stamina = clamp(p.stamina + (moving ? STAMINA.regenMove : STAMINA.regenIdle) * dt, 0, 1);
  }
  if (p.stumbleT > 0) speed *= 0.45;

  const aimPoint = () => {
    if (!isP2) return { x: hin.aimX, y: hin.aimY };
    return { x: attackGoalX(p.team), y: charge.aimY };
  };

  if (mine && hin.shootHeld) {
    // Charging a shot: slow down, face the aim, fill the meter.
    speed *= 0.42;
    if (!charge.active) {
      charge.aimY = isP2 ? PITCH_CY : hin.aimY;
    }
    charge.active = true;
    charge.power = clamp(charge.power + dt / SHOT.chargeSeconds, 0, 1);
    if (isP2) {
      charge.aimY = clamp(charge.aimY + moveY * 300 * dt, GOAL.mouthTop - 40, GOAL.mouthBottom + 40);
      charge.aimX = attackGoalX(p.team);
    } else {
      charge.aimX = hin.aimX;
      charge.aimY = hin.aimY;
    }
    p.face = angleTo(p.x, p.y, charge.aimX, charge.aimY);
  }
  if (mine && charge.active && !hin.shootHeld) {
    shootBall(state, idx, charge.aimX, charge.aimY, charge.power);
    charge.active = false;
    charge.power = 0;
  }
  if (mine && hin.passPressed) {
    const aim = aimPoint();
    const target = bestPassTarget(state, idx, aim.x, aim.y);
    if (target >= 0) passBall(state, idx, target);
    charge.active = false;
    charge.power = 0;
  }
  if (mine && hin.throughPressed) {
    const target = bestThroughTarget(state, idx);
    if (target >= 0) throughBall(state, idx, target);
    charge.active = false;
    charge.power = 0;
  }
  if (!mine && ball.owner >= 0 && state.players[ball.owner].team !== p.team && hin.shootPressed && p.lungeCooldown <= 0) {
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
      if (!charge.active) p.face = Math.atan2(moveY, moveX);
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
  // Computer keeper speed is a difficulty parameter; the player's is not.
  const speed = keeper.team === 1 ? diffOf(state).keeperSpeed : SPEEDS.keeper;
  if (ball.owner < 0 && ballDist < 150 && !ballComing) {
    // Loose ball close to goal: come and claim it.
    return { x: ball.x, y: ball.y, speed };
  }
  return { x: homeX, y: homeY, speed };
}

function aiCarrierDecide(state, idx) {
  const p = state.players[idx];
  const ball = state.ball;
  const goalX = attackGoalX(p.team);
  const distGoal = distance(p.x, p.y, goalX, PITCH_CY);
  const keeper = state.players[playerIndex(1 - p.team, 0)];
  // Difficulty shapes the computer carrier: range, aim error, reaction.
  // The player's AI teammates always use the NORMAL parameters.
  const diff = p.team === 1 ? diffOf(state) : DIFFICULTY[1];
  // Shoot when in range: aim for the corner away from the keeper.
  if (distGoal < diff.shotRange && nextRandom(state) < 0.9) {
    const aimY =
      keeper.y < PITCH_CY
        ? GOAL.mouthBottom - 16
        : GOAL.mouthTop + 16;
    const error = randomRange(state, -diff.shotErr, diff.shotErr);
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
  // A runner ahead in space gets the through ball into his path.
  const runner = bestThroughTarget(state, idx);
  if (runner >= 0) {
    const mate = state.players[runner];
    const forward = (mate.x - p.x) * TEAMS[p.team].attackDir;
    let nearestFoe = Infinity;
    for (let j = 1; j < FORMATION.length; j++) {
      const foe = state.players[playerIndex(1 - p.team, j)];
      nearestFoe = Math.min(nearestFoe, distance(mate.x, mate.y, foe.x, foe.y));
    }
    const tbProb =
      p.team === 1 && state.settings.players !== 2
        ? [0.08, 0.16, 0.3][state.settings.difficulty]
        : 0.22;
    if (forward > 140 && nearestFoe > 100 && nextRandom(state) < tbProb) {
      throughBall(state, idx, runner);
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
      p.decideT = myTeam === 1 ? diffOf(state).react : DIFFICULTY[1].react;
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
    // A through-ball receiver sprints onto the lead point instead.
    if (ball.passTarget === idx && ball.through) {
      return { x: ball.through.x, y: ball.through.y, speed: SPEEDS.aiPress };
    }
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
  const ball = state.ball;
  // The pressing defender may lunge; a lunge that misses is a foul.
  let presser = -1;
  if (ball.owner >= 0) {
    const carrier = state.players[ball.owner];
    presser = nearestOutfield(state, 1 - carrier.team, carrier.x, carrier.y, -1);
  }
  for (let idx = 0; idx < state.players.length; idx++) {
    if (idx === state.controlled) continue;
    if (state.settings.players === 2 && idx === state.controlled2) continue;
    const p = state.players[idx];
    const target = aiPlayerTarget(state, idx, dt);
    let speed = target.speed;
    if (p.team === 1 && p.role !== 'GK') speed *= diffOf(state).aiSpeedMul;
    // AI stamina: pressing drains it; a drained presser jogs.
    if (p.role !== 'GK') {
      if (speed >= SPEEDS.aiPress - 1 || speed > SPEEDS.aiCarrier + 20) {
        p.stamina = clamp(p.stamina - STAMINA.aiDrain * dt, 0, 1);
        if (p.stamina < 0.06) speed = Math.min(speed, SPEEDS.ai);
      } else {
        p.stamina = clamp(p.stamina + STAMINA.aiRegen * dt, 0, 1);
      }
    }
    if (p.stumbleT > 0) speed *= 0.45;
    if (p.lungeT <= 0) moveToward(p, target.x, target.y, speed, dt);
    if (
      idx === presser &&
      ball.owner >= 0 &&
      p.lungeCooldown <= 0 &&
      p.stumbleT <= 0
    ) {
      const carrier = state.players[ball.owner];
      const d = distance(p.x, p.y, carrier.x, carrier.y);
      const aggro = p.team === 1 ? diffOf(state).lungeAggro : DIFFICULTY[1].lungeAggro;
      // A defender directly behind the carrier contains instead of
      // lunging: a tackle from behind can only foul, never win the ball.
      const behind =
        (carrier.x - p.x) * Math.cos(carrier.face) +
          (carrier.y - p.y) * Math.sin(carrier.face) >
        d * 0.55;
      if (d < 105 && !behind && nextRandom(state) < aggro * dt * 3) {
        const angle = angleTo(p.x, p.y, carrier.x + carrier.vx * 0.1, carrier.y + carrier.vy * 0.1);
        p.vx = Math.cos(angle) * SPEEDS.lunge;
        p.vy = Math.sin(angle) * SPEEDS.lunge;
        p.face = angle;
        p.lungeT = 0.22;
        p.lungeCooldown = 2.6;
        state.events.push('lunge');
      }
    }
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
  // Dribbling over an end line resolves like a loose-ball crossing.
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
        // A lunge wins the ball cleanly only when it reaches the ball;
        // crashing into the carrier instead is a foul and a free kick.
        const ballDist = distance(d.x, d.y, ball.x, ball.y);
        if (ballDist < LUNGE_STEAL_RADIUS + 10) {
          stealBall(state, idx);
          return;
        }
        if (state.foulCooldown <= 0 && dist < PLAYER_RADIUS * 2 + 4) {
          callFoul(state, idx, ball.owner);
          return;
        }
        continue;
      }
      const stealMul = d.team === 1 ? diffOf(state).stealMul : 1;
      if (nextRandom(state) < 0.34 * stealMul * dt) {
        stealBall(state, idx);
        return;
      }
    }
  }
}

function callFoul(state, foulerIdx, victimIdx) {
  const fouler = state.players[foulerIdx];
  const victimTeam = state.players[victimIdx].team;
  state.stats.fouls[fouler.team] += 1;
  fouler.yellow += 1;
  fouler.lungeT = 0;
  fouler.lungeCooldown = 2.2;
  state.foulCooldown = 2.5;
  state.events.push('foul');
  spawnParticles(state, 'dust', state.ball.x, state.ball.y, 8, 90);
  // Free kick from the foul spot, kept a fair distance from either goal
  // line so a foul in the box is a dangerous free kick, not a tap-in.
  const spotX = clamp(state.ball.x, PITCH.left + 84, PITCH.right - 84);
  const spotY = clamp(state.ball.y, PITCH.top + 36, PITCH.bottom - 36);
  startSetPiece(state, 'freekick', victimTeam, spotX, spotY);
  showBanner(
    state,
    'FOUL!',
    `${teamName(state, victimTeam)} free kick · yellow card No. ${fouler.num}`,
  );
}

function checkFouls(state) {
  // A lunge into an opponent without the ball is also a foul.
  if (state.foulCooldown > 0 || state.phase !== 'play') return;
  const ball = state.ball;
  for (let i = 0; i < state.players.length; i++) {
    const p = state.players[i];
    if (p.lungeT <= 0 || p.role === 'GK') continue;
    for (let j = 0; j < state.players.length; j++) {
      if (j === i || j === ball.owner) continue;
      const opp = state.players[j];
      if (opp.team === p.team) continue;
      const d = distance(p.x, p.y, opp.x, opp.y);
      if (d < PLAYER_RADIUS * 2 + 2 && distance(p.x, p.y, ball.x, ball.y) > 46) {
        callFoul(state, i, j);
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
  // A placement may leave the ball beyond a line; resolve it the same way.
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
  ball.through = null;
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
  const saveMul = keeper.team === 1 ? diffOf(state).keeperSaveMul : 1;
  const saveChance = clamp((1.12 - speed / 1500 - d / 340) * saveMul, 0.05, 0.98);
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
  ball.through = null;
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
  // A goal is by definition on target. Dribbled-in goals and deflections
  // were not counted at shot time, so count them here exactly once.
  const mark = state.shotMark;
  if (!mark || mark.team !== scoringTeam || state.clock - mark.clock > 4) {
    state.shots[scoringTeam] += 1;
    state.stats.onTarget[scoringTeam] += 1;
  } else if (!mark.counted) {
    state.stats.onTarget[scoringTeam] += 1;
  }
  state.shotMark = null;
  state.phase = 'goal';
  state.phaseT = 0;
  state.scorer = state.ball.lastPlayer;
  state.endAfterGoal =
    state.goldenGoal || state.clock >= state.matchSeconds;
  // Freeze the last seconds of play for the slow-motion replay.
  state.replay =
    state.replayBuf.length > 24
      ? { frames: state.replayBuf.slice(-170), t: 0 }
      : null;
  const scorerName =
    state.scorer >= 0 ? `No. ${state.players[state.scorer].num} scores` : '';
  showBanner(
    state,
    'GOAL!',
    `${teamName(state, 0)} ${state.score[0]}–${state.score[1]} ${teamName(state, 1)}${scorerName ? ' · ' + scorerName : ''}`,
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
  state.setPiece = {
    kind,
    team,
    t: kind === 'freekick' ? FOUL_FREEKICK_SECONDS : SET_PIECE_SECONDS,
    x: ballX,
    y: ballY,
  };
  const ball = state.ball;
  ball.x = ballX;
  ball.y = ballY;
  ball.vx = 0;
  ball.vy = 0;
  ball.owner = -1;
  ball.passTarget = -1;
  ball.through = null;
  ball.flame = false;
  if (kind === 'freekick') {
    const takerIdx = nearestOutfield(state, team, ballX, ballY, -1);
    const taker = state.players[takerIdx];
    taker.x = ballX - TEAMS[team].attackDir * 24;
    taker.y = ballY;
    taker.face = TEAMS[team].attackDir > 0 ? 0 : Math.PI;
    state.setPiece.taker = takerIdx;
    state.events.push('foul');
  } else if (kind === 'corner') {
    state.stats.corners[team] += 1;
    const takerIdx = nearestOutfield(state, team, ballX, ballY, -1);
    const taker = state.players[takerIdx];
    taker.x = ballX - TEAMS[team].attackDir * 20;
    taker.y = ballY + (ballY < PITCH_CY ? 20 : -20);
    state.setPiece.taker = takerIdx;
    showBanner(state, 'CORNER', `${teamName(state, team)} to take it`);
    state.events.push('corner');
  } else {
    const keeper = state.players[playerIndex(team, 0)];
    keeper.x = ballX - TEAMS[team].attackDir * 22;
    keeper.y = ballY;
    state.setPiece.taker = playerIndex(team, 0);
    showBanner(state, 'GOAL KICK', `${teamName(state, team)} ball`);
    state.events.push('goalkick');
  }
}

function executeSetPiece(state) {
  const sp = state.setPiece;
  const ball = state.ball;
  const dir = TEAMS[sp.team].attackDir;
  if (sp.kind === 'freekick') {
    if (sp.team === 0 || state.settings.players === 2) {
      // A human free kick: hand possession to the taker with a shield,
      // so the player chooses to shoot, pass or dribble.
      ball.owner = sp.taker;
      ball.lastTouch = sp.team;
      ball.lastPlayer = sp.taker;
      ball.shieldT = 1.1;
      if (sp.team === 0) state.controlled = sp.taker;
      else state.controlled2 = sp.taker;
      state.setPiece = null;
      state.phase = 'play';
      state.phaseT = 0;
      return;
    }
    const goalX = attackGoalX(1);
    const distGoal = distance(ball.x, ball.y, goalX, PITCH_CY);
    if (distGoal < 460) {
      const keeper = state.players[0];
      const aimY = keeper.y < PITCH_CY ? GOAL.mouthBottom - 14 : GOAL.mouthTop + 14;
      const err = randomRange(state, -diffOf(state).shotErr, diffOf(state).shotErr);
      ball.owner = sp.taker;
      shootBall(state, sp.taker, goalX, aimY + err, clamp(0.55 + distGoal / 700, 0.55, 1));
    } else {
      ball.owner = sp.taker;
      const target = mostOpenTeammate(state, sp.taker);
      if (target >= 0) passBall(state, sp.taker, target);
      else ball.owner = sp.taker;
    }
    state.setPiece = null;
    state.phase = 'play';
    state.phaseT = 0;
    return;
  }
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
        ball.through = null;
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
        ball.through = null;
        ball.flame = false;
        ball.shieldT = 0.35;
        p.face = speed > 30 ? Math.atan2(ball.vy, ball.vx) : p.face;
        state.events.push('control');
        pickControlled(state);
        pickControlled2(state);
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
  if (state.clock >= state.matchSeconds + 30) {
    finishMatch(state);
    return;
  }
  if (state.clock >= state.matchSeconds) {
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
  state.charge.active = false;
  state.events.push('whistle_end');
  if (state.tournament) {
    const winner = winnerOf(state);
    if (winner === -1) {
      // A drawn knockout match is decided from the penalty spot.
      setupShootout(state, true);
      state.phase = 'shootout';
      state.phaseT = 0;
      showBanner(state, 'PENALTIES DECIDE IT', 'Best of three from the spot');
      return;
    }
    const won = winner === 0;
    state.tournament.results.push({
      opp: state.tournament.round,
      score: [...state.score],
      shootout: null,
      won,
    });
    if (won && state.tournament.round === OPPONENTS.length - 1) {
      state.tournament.champion = true;
    }
    if (!won) state.tournament.over = true;
  }
  state.phase = 'fulltime';
  state.phaseT = 0;
}

export function winnerOf(state) {
  if (state.score[0] > state.score[1]) return 0;
  if (state.score[1] > state.score[0]) return 1;
  return -1;
}

export function possessionPct(state) {
  const [a, b] = state.stats.possession;
  const total = a + b;
  if (total <= 0) return [50, 50];
  const pa = Math.round((a / total) * 100);
  return [pa, 100 - pa];
}

export function modeLabel(state) {
  const diff = DIFFICULTY[state.settings.difficulty].name;
  const form = FORMATIONS[state.settings.formation].name;
  const versus = state.settings.players === 2 ? '2P LOCAL' : diff;
  if (state.phase === 'title') {
    return `${MODES.find((m) => m.id === state.settings.mode).name} · ${versus} · ${form}`;
  }
  if (state.phase === 'shootout' || state.phase === 'shootoutEnd') {
    return state.shootout && state.shootout.tiebreak
      ? 'PENALTY TIEBREAK'
      : `PENALTY SHOOTOUT · ${versus}`;
  }
  if (state.tournament) {
    return `TOURNAMENT · ${OPPONENTS[state.tournament.round].roundName} · ${versus} · ${form}`;
  }
  return `QUICK MATCH · ${versus} · ${form}`;
}

function recordReplayFrame(state) {
  state.stepCount += 1;
  if (state.stepCount % 2 !== 0) return;
  state.replayBuf.push({
    bx: state.ball.x,
    by: state.ball.y,
    flame: state.ball.flame,
    spin: state.ball.spin,
    ps: state.players.map((p) => [p.x, p.y, p.face, p.diveT > 0 ? p.diveDir : 0, p.celebrateT > 0 ? 1 : 0, p.kickT > 0 ? 1 : 0, p.runPhase]),
  });
  if (state.replayBuf.length > 320) state.replayBuf.shift();
}

function afterGoal(state) {
  if (state.endAfterGoal) {
    finishMatch(state);
  } else {
    const conceding = state.scorer >= 0 ? 1 - state.players[state.scorer].team : 0;
    resetKickoff(state, conceding);
    state.phase = 'play';
    state.phaseT = 0;
    showBanner(state, 'KICK OFF', `${teamName(state, conceding)} to restart`);
    state.events.push('whistle_start');
  }
}

function stepReplay(state, input, dt) {
  const replay = state.replay;
  if (!replay) {
    afterGoal(state);
    return;
  }
  replay.t += dt;
  // Frames were recorded every second step (30 per second); playing them
  // at 18 per second gives a gentle slow motion.
  const idx = Math.min(replay.frames.length - 1, Math.floor(replay.t * 18));
  state.replayView = replay.frames[idx];
  state.replayProgress = replay.frames.length > 1 ? idx / (replay.frames.length - 1) : 1;
  const done =
    replay.t >= REPLAY_SECONDS ||
    idx >= replay.frames.length - 1 ||
    input.startPressed ||
    input.confirmPressed ||
    input.shootPressed ||
    input.click;
  for (const p of state.players) integratePlayer(p, dt);
  stepParticles(state, dt);
  if (done) {
    state.replay = null;
    state.replayView = null;
    afterGoal(state);
  }
}

function stepFullTime(state, input) {
  const primary = FULLTIME_BUTTONS.primary;
  const menuBtn = FULLTIME_BUTTONS.menu;
  const inRect = (b) =>
    input.click &&
    input.click.x >= b.x &&
    input.click.x <= b.x + b.w &&
    input.click.y >= b.y &&
    input.click.y <= b.y + b.h;
  if (inRect(menuBtn) || input.backPressed) {
    backToMenu(state);
    return;
  }
  if (input.restartPressed || input.confirmPressed || input.startPressed || inRect(primary)) {
    if (state.tournament) {
      state.phase = 'bracket';
      state.phaseT = 0;
      if (state.tournament.champion) {
        state.events.push('trophy');
        spawnParticles(state, 'confetti', PITCH_CX, PITCH_CY - 80, 120, 340);
      }
    } else {
      startMode(state);
    }
  }
}

export function stepMatch(state, input, dt) {
  state.events = [];
  state.phaseT += dt;
  state.banner.t += dt;
  state.lastShot.t += dt;
  if (state.foulCooldown > 0) state.foulCooldown -= dt;
  if (state.switchT > 0) state.switchT -= dt;
  if (state.switchT2 > 0) state.switchT2 -= dt;

  if (state.phase === 'title') {
    stepMenu(state, input);
    stepParticles(state, dt);
    return state;
  }

  // Help and quit-to-menu work from every in-game phase. The browser
  // shell freezes the simulation while help is open.
  if (input.helpPressed) state.showHelp = !state.showHelp;
  if (
    input.backPressed &&
    (state.phase === 'play' || state.phase === 'setpiece' || state.phase === 'shootout')
  ) {
    backToMenu(state);
    return state;
  }

  if (state.phase === 'shootout') {
    stepShootout(state, input, dt);
    return state;
  }
  if (state.phase === 'shootoutEnd') {
    stepShootoutEnd(state, input);
    stepParticles(state, dt);
    return state;
  }
  if (state.phase === 'bracket') {
    stepBracket(state, input);
    stepParticles(state, dt);
    return state;
  }

  if (state.phase === 'fulltime') {
    stepFullTime(state, input);
    stepParticles(state, dt);
    return state;
  }

  if (state.phase === 'replay') {
    stepReplay(state, input, dt);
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
      if (state.replay) {
        state.phase = 'replay';
        state.phaseT = 0;
        state.replay.t = 0;
        state.replayView = state.replay.frames[0];
        state.banner.t = 0; // the GOAL banner rides over the replay
        state.events.push('replay');
      } else {
        afterGoal(state);
      }
    }
    return state;
  }

  // play and setpiece share player movement; setpiece freezes the ball.
  stepClock(state, dt);
  if (state.phase === 'fulltime' || state.phase === 'shootout') return state;

  if (state.phase === 'play') {
    const h1 = humanInput(state, input, 1);
    pickControlled(state);
    if (h1.switchPressed && state.ball.owner !== state.controlled) {
      switchControlled(state, 0);
    }
    stepHumanPlayer(state, state.controlled, h1, dt, state.charge, false);
    if (state.settings.players === 2) {
      const h2 = humanInput(state, input, 2);
      pickControlled2(state);
      if (h2.switchPressed && state.ball.owner !== state.controlled2) {
        switchControlled(state, 1);
      }
      stepHumanPlayer(state, state.controlled2, h2, dt, state.charge2, true);
    }
  }
  stepAiPlayers(state, dt);
  for (const p of state.players) integratePlayer(p, dt);
  separatePlayers(state);
  checkFouls(state);

  if (state.phase === 'setpiece') {
    state.setPiece.t -= dt;
    if (state.setPiece.t <= 0) executeSetPiece(state);
  } else if (state.phase === 'play') {
    if (state.ball.owner >= 0) {
      stepBallOwned(state, dt);
    } else {
      stepBallLoose(state, dt);
    }
  }

  if (state.phase === 'play' || state.phase === 'setpiece') {
    if (state.ball.owner >= 0) {
      state.stats.possession[state.players[state.ball.owner].team] += dt;
    }
    state.ball.spin +=
      (Math.hypot(state.ball.vx, state.ball.vy) * dt) / BALL_RADIUS * 0.55;
    recordReplayFrame(state);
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
