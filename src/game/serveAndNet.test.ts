import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  PlayableCourtState,
  classifyNetCrossing,
  createPlayableCourtState,
  stepPlayableCourt,
  triggerPlayerServe,
} from './playableHarness';
import {
  DEFAULT_COURT_BOUNDS,
  LEGACY_NET_Y,
  evaluateServeLanding,
  fromLegacyCourt,
  toLegacyCourt,
} from './rules';

const DT = 1 / 60;

/** Steps until the ball first touches the floor or goes idle. Tracks height at the net. */
function stepToFirstBounce(start: PlayableCourtState) {
  let state = start;
  let zAtNet: number | null = null;
  for (let i = 0; i < 600; i += 1) {
    const before = state.ball;
    state = stepPlayableCourt(state, DT);
    if (zAtNet === null && Math.sign(before.position.y) !== Math.sign(state.ball.position.y)) {
      zAtNet = Math.max(before.position.z, state.ball.position.z);
    }
    if (!state.ball.active || state.ball.bouncesOnCurrentSide > before.bouncesOnCurrentSide) {
      return { state, landing: state.ball.position, zAtNet };
    }
  }
  throw new Error('Ball never bounced');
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

describe("Pickleball '86 v0.7 — Serve flight (issue #1)", () => {
  for (const side of ['right', 'left'] as const) {
    it(`player ${side}-side serve clears the net and lands legally in the diagonal court`, () => {
      let state = createPlayableCourtState();
      if (side === 'left') {
        state = {
          ...state,
          game: {
            ...state.game,
            score: { ...state.game.score, playerScore: 1, serviceSide: 'left' },
          },
        };
      }
      const { state: after, landing, zAtNet } = stepToFirstBounce(triggerPlayerServe(state));

      assert.ok(zAtNet !== null && zAtNet > DEFAULT_COURT_BOUNDS.netHeight, `cleared net (z=${zAtNet})`);
      const ruling = evaluateServeLanding({
        server: 'player',
        serviceSide: side,
        landingPoint: { x: landing.x, y: landing.y },
        crossedNet: true,
      });
      assert.equal(ruling.legal, true, ruling.reason);
      assert.equal(after.ball.active, true, 'legal serve stays live');
      assert.equal(after.game.score.server, 'player', 'no side-out');
    });
  }
});

describe("Pickleball '86 v0.7 — Net collision (issue #2)", () => {
  it('classifies net crossings as clear, cord, or rebound', () => {
    assert.equal(classifyNetCrossing(1.2, 0.91), 'clear');
    assert.equal(classifyNetCrossing(0.88, 0.91), 'cord');
    assert.equal(classifyNetCrossing(0.4, 0.91), 'rebound');
  });

  it('a low shot rebounds off the net and the hitter loses the rally', () => {
    const start = rallyState({
      position: { x: 0, y: -1, z: 0.4 },
      velocity: { x: 0, y: 6, z: 0 },
      lastHitter: 'player',
    });
    let state = start;
    let maxY = -Infinity;
    for (let i = 0; i < 300 && state.ball.active; i += 1) {
      state = stepPlayableCourt(state, DT);
      if (state.ball.active) maxY = Math.max(maxY, state.ball.position.y);
    }
    assert.ok(maxY < 0, 'ball never reached the opponent side');
    assert.equal(state.ball.active, false);
    assert.equal(state.game.score.server, 'cpu', 'player served and lost the rally: side-out');
    assert.equal(state.game.score.playerScore, 0);
    assert.match(state.lastEventMessage ?? '', /rally lost/);
  });

  it('a net cord rolls over and stays live', () => {
    const start = rallyState({
      position: { x: 0, y: -0.3, z: 0.88 },
      velocity: { x: 0, y: 6, z: 0 },
      lastHitter: 'player',
    });
    const { state, landing } = stepToFirstBounce(start);
    assert.ok(landing.y > 0, `landed on opponent side (y=${landing.y})`);
    assert.equal(state.ball.netRebound, false);
    assert.equal(state.ball.active, true);
  });

  it('a clean shot passes over without slowing', () => {
    const start = rallyState({
      position: { x: 0, y: -1, z: 1.5 },
      velocity: { x: 0, y: 6, z: 0 },
    });
    const state = stepPlayableCourt(stepPlayableCourt(stepPlayableCourt(start, DT), DT), DT);
    assert.equal(state.ball.velocity.y, 6);
  });
});

describe("Pickleball '86 v0.7 — Legacy coordinate conversion (issue #3)", () => {
  it('maps known legacy positions into engine coordinates', () => {
    // legacy/index.html: player serves from (±1.5, 13.75), CPU from y = -0.35.
    const playerServe = fromLegacyCourt({ x: 1.5, y: 13.75, z: 0 });
    assert.equal(playerServe.x, 1.5, 'player right (even) serve stays at +x');
    assert.ok(playerServe.y < -DEFAULT_COURT_BOUNDS.halfLength, 'behind the player baseline');

    const cpuServe = fromLegacyCourt({ x: -1.5, y: -0.35, z: 0 });
    assert.ok(cpuServe.y > DEFAULT_COURT_BOUNDS.halfLength, 'behind the CPU baseline');

    assert.equal(fromLegacyCourt({ x: 0, y: LEGACY_NET_Y, z: 0.91 }).y, 0, 'net maps to y = 0');

    // Legacy player serve target (y = 2.8) is a legal deep landing in engine terms.
    const target = fromLegacyCourt({ x: -1.5, y: 2.8, z: 0 });
    const ruling = evaluateServeLanding({
      server: 'player',
      serviceSide: 'right',
      landingPoint: { x: target.x, y: target.y },
      crossedNet: true,
    });
    assert.equal(ruling.legal, true, ruling.reason);
  });

  it('round-trips between legacy and engine coordinates', () => {
    const p = { x: -0.7, y: 9.1, z: 1.2 };
    const back = toLegacyCourt(fromLegacyCourt(p));
    assert.ok(Math.abs(back.x - p.x) < 1e-9 && Math.abs(back.y - p.y) < 1e-9 && back.z === p.z);
  });
});
