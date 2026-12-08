import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyKeyboardKey } from './inputController';
import {
  CPU_SERVE_DELAY_SECONDS,
  PlayableCourtState,
  createPlayableCourtState,
  stepPlayableCourt,
  triggerPlayerServe,
} from './playableHarness';
import { judgeRallyBounce, judgeVolley, solveLaunch } from './rally';

const DT = 1 / 60;

function step(state: PlayableCourtState, seconds: number, each?: (s: PlayableCourtState) => PlayableCourtState) {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i += 1) {
    if (each) s = each(s);
    s = stepPlayableCourt(s, DT);
  }
  return s;
}

/** Steps until `done` is true or time runs out. */
function stepUntil(
  state: PlayableCourtState,
  done: (s: PlayableCourtState) => boolean,
  maxSeconds = 6,
  each?: (s: PlayableCourtState) => PlayableCourtState
) {
  let s = state;
  for (let i = 0; i < maxSeconds / DT; i += 1) {
    if (done(s)) return s;
    if (each) s = each(s);
    s = stepPlayableCourt(s, DT);
  }
  return s;
}

/** Test stand-in for a human: once a CPU ball has bounced on the player's side, stand at it and block. */
function autoReturn(s: PlayableCourtState): PlayableCourtState {
  const b = s.ball;
  const ready = b.active && b.lastHitter === 'cpu' && b.bouncesOnCurrentSide === 1 && b.position.y < 0;
  return {
    ...s,
    playerPosition: ready ? { x: b.position.x, y: b.position.y } : s.playerPosition,
    input: { ...s.input, holdingBlock: ready, gestureSpeedMps: ready ? 6 : 0 },
  };
}

function rallyState(ball: Partial<PlayableCourtState['ball']>): PlayableCourtState {
  const base = createPlayableCourtState();
  return {
    ...base,
    game: {
      ...base.game,
      score: { ...base.game.score, phase: 'in_rally' },
      session: { ...base.game.session, hasActiveBall: true },
      hasActiveBall: true,
    },
    ball: { ...base.ball, active: true, ...ball },
  };
}

describe("Pickleball '86 v0.7 — Input reaches the game loop", () => {
  it('Space through the keyboard handler actually serves', () => {
    let state = createPlayableCourtState();
    state = { ...state, input: applyKeyboardKey(state.input, ' ', true, true) };
    state = stepPlayableCourt(state, DT);
    assert.equal(state.ball.active, true);
    assert.equal(state.ball.isServe, true);
    assert.equal(state.input.serveRequestedThisStep, false, 'press cleared after use');
  });
});

describe("Pickleball '86 v0.7 — Rallies with the CPU", () => {
  it('CPU returns a legal serve', () => {
    const state = stepUntil(triggerPlayerServe(createPlayableCourtState()), (s) => s.ball.lastHitter === 'cpu');
    assert.equal(state.ball.lastHitter, 'cpu');
    assert.equal(state.ball.shotIndex, 1);
  });

  it('a rally keeps going while both sides return', () => {
    const state = stepUntil(
      triggerPlayerServe(createPlayableCourtState()),
      (s) => s.ball.shotIndex >= 5 || !s.ball.active,
      12,
      autoReturn
    );
    assert.equal(state.ball.active, true, state.lastEventMessage ?? '');
    assert.ok(state.ball.shotIndex >= 5);
    assert.equal(state.game.score.playerScore, 0);
    assert.equal(state.game.score.server, 'player');
  });

  it('an unreturned CPU shot bounces twice and the player loses the rally', () => {
    const state = stepUntil(
      triggerPlayerServe(createPlayableCourtState()),
      (s) => s.game.score.phase === 'awaiting_serve'
    );
    assert.match(state.lastEventMessage ?? '', /Two bounces: you did not get it back/);
    assert.equal(state.game.score.server, 'cpu', 'side-out');
    assert.equal(state.ball.active, false);
  });

  it('after a side-out the CPU serves on its own, and the player can return it', () => {
    let state = stepUntil(
      triggerPlayerServe(createPlayableCourtState()),
      (s) => s.game.score.phase === 'awaiting_serve'
    );
    state = step(state, CPU_SERVE_DELAY_SECONDS - 0.2);
    assert.equal(state.ball.active, false, 'CPU waits before serving');
    state = step(state, 0.4);
    assert.equal(state.ball.isServe, true);
    assert.equal(state.ball.lastHitter, 'cpu');

    state = stepUntil(state, (s) => s.ball.lastHitter === 'player', 4, autoReturn);
    assert.equal(state.ball.lastHitter, 'player', state.lastEventMessage ?? '');
    assert.equal(state.ball.shotIndex, 1);
  });

  it('players reset to their serve and receive spots after each point', () => {
    const state = stepUntil(
      triggerPlayerServe(createPlayableCourtState()),
      (s) => s.game.score.phase === 'awaiting_serve'
    );
    assert.ok(state.playerPosition.y < -5.5, 'player back at baseline');
    assert.ok(state.cpuPosition.y > 5.5, 'CPU back at baseline');
  });
});

describe("Pickleball '86 v0.7 — How rallies end", () => {
  it('a shot that lands out loses the rally for the hitter', () => {
    const start = { x: 0, y: -3, z: 0.9 };
    let state = rallyState({
      position: start,
      velocity: solveLaunch(start, { x: 0, y: 8.5 }, 1.2),
      lastHitter: 'player',
      shotIndex: 2,
    });
    state = stepUntil(state, (s) => !s.ball.active);
    assert.match(state.lastEventMessage ?? '', /Your shot landed out/);
    assert.equal(state.game.score.server, 'cpu');
  });

  it('a ball on the line is in', () => {
    const ruling = judgeRallyBounce({ hitter: 'player', point: { x: 3.05, y: 6.72 }, bounceIndex: 1 });
    assert.equal(ruling.rallyOver, false);
  });

  it('a shot that bounces on the hitter’s own side loses the rally', () => {
    const ruling = judgeRallyBounce({ hitter: 'player', point: { x: 0, y: -1 }, bounceIndex: 1 });
    assert.equal(ruling.loser, 'player');
  });

  it('a placement the CPU cannot reach is a winner for the player', () => {
    const start = { x: 0, y: -2.5, z: 1.0 };
    let state = rallyState({
      position: start,
      velocity: solveLaunch(start, { x: 2.9, y: 3.0 }, 0.8),
      lastHitter: 'player',
      shotIndex: 2,
    });
    state = { ...state, cpuPosition: { x: -1.5, y: 6.3 } };
    state = stepUntil(state, (s) => !s.ball.active);
    assert.match(state.lastEventMessage ?? '', /CPU did not get it back/);
    assert.equal(state.game.score.playerScore, 1, 'server wins the point');
  });

  it('volleying the serve is a two-bounce fault', () => {
    const ruling = judgeVolley({
      hitter: 'player',
      incomingShotIndex: 0,
      hitterPosition: { x: 0, y: -5 },
      server: 'cpu',
      serviceSide: 'right',
    });
    assert.equal(ruling.loser, 'player');
  });

  it('volleying the return is a two-bounce fault; the third shot can be volleyed', () => {
    const base = { hitter: 'player' as const, hitterPosition: { x: 0, y: -4 }, server: 'player' as const, serviceSide: 'right' as const };
    assert.equal(judgeVolley({ ...base, incomingShotIndex: 1 }).rallyOver, true);
    assert.equal(judgeVolley({ ...base, incomingShotIndex: 2 }).rallyOver, false);
  });

  it('volleying from the kitchen is a fault', () => {
    const ruling = judgeVolley({
      hitter: 'player',
      incomingShotIndex: 3,
      hitterPosition: { x: 0, y: -1.5 },
      server: 'player',
      serviceSide: 'right',
    });
    assert.equal(ruling.loser, 'player');
  });

  it('volleying the CPU serve in the game loop gives the CPU the point', () => {
    let state = createPlayableCourtState();
    state = { ...state, game: { ...state.game, score: { ...state.game.score, server: 'cpu' } } };
    state = step(state, CPU_SERVE_DELAY_SECONDS + 0.1);
    assert.equal(state.ball.isServe, true);
    // Stand in the ball's path before it bounces and block.
    state = stepUntil(state, (s) => !s.ball.active || s.game.score.cpuScore > 0, 3, (s) => ({
      ...s,
      playerPosition:
        s.ball.position.y < -0.5 && s.ball.bouncesOnCurrentSide === 0
          ? { x: s.ball.position.x, y: s.ball.position.y }
          : s.playerPosition,
      input: { ...s.input, holdingBlock: s.ball.bouncesOnCurrentSide === 0 && s.ball.position.y < -0.5 },
    }));
    assert.equal(state.game.score.cpuScore, 1, state.lastEventMessage ?? '');
    assert.match(state.lastEventMessage ?? '', /receiver must let the serve bounce/);
  });

  it('holding block does not re-hit your own shot', () => {
    let state = stepUntil(triggerPlayerServe(createPlayableCourtState()), (s) => s.ball.lastHitter === 'cpu', 4, autoReturn);
    state = stepUntil(state, (s) => s.ball.lastHitter === 'player', 4, autoReturn);
    const shot = state.ball.shotIndex;
    state = step(state, 0.2, (s) => ({ ...s, input: { ...s.input, holdingBlock: true } }));
    assert.equal(state.ball.shotIndex, shot);
  });
});
