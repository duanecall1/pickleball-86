import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  beginSinglesServe,
  createInitialSinglesScore,
  formatServerFirstCallout,
  resolveSinglesRallyOutcome,
  resetSinglesGame,
} from './scoring';
import {
  createInitialRallyOpeningState,
  evaluateNetOutcome,
  evaluateServeLanding,
  evaluateVolleyLegality,
} from './rules';

describe("Pickleball '86 v0.7 — Singles Scoring, Serves & Kitchen Rules", () => {
  it('handles side-outs without points, server-first callouts, 11-10 continuation, 12-10 win, and New game reset', () => {
    let score = createInitialSinglesScore('player');
    assert.equal(score.playerScore, 0);
    assert.equal(score.cpuScore, 0);
    assert.ok(formatServerFirstCallout(score).startsWith('You serving (0–0'));

    // Side-out on player serve leaves 0-0 unchanged and switches server to CPU
    score = beginSinglesServe(score);
    score = resolveSinglesRallyOutcome(score, 'cpu');
    assert.equal(score.server, 'cpu');
    assert.equal(score.playerScore, 0);
    assert.equal(score.cpuScore, 0);
    assert.ok(score.lastCallout.includes('CPU serving (0–0'));

    // Bring score to 11-10 (player serving) -> must continue, not end at 11-10
    score = {
      ...score,
      playerScore: 10,
      cpuScore: 10,
      server: 'player',
      serviceSide: 'right',
      phase: 'in_rally',
    };
    score = resolveSinglesRallyOutcome(score, 'player');
    assert.equal(score.playerScore, 11);
    assert.equal(score.cpuScore, 10);
    assert.equal(score.phase, 'awaiting_serve');
    assert.equal(score.winner, null);

    // Next point at 12-10 wins by 2
    score = beginSinglesServe(score);
    score = resolveSinglesRallyOutcome(score, 'player');
    assert.equal(score.playerScore, 12);
    assert.equal(score.cpuScore, 10);
    assert.equal(score.phase, 'game_over');
    assert.equal(score.winner, 'player');

    // New game resets to 0-0 with player serving
    const fresh = resetSinglesGame('player');
    assert.equal(fresh.playerScore, 0);
    assert.equal(fresh.cpuScore, 0);
    assert.equal(fresh.server, 'player');
    assert.equal(fresh.phase, 'awaiting_serve');
  });

  it('validates diagonal serves, kitchen-line serve faults, opening bounces, kitchen line touches, and net cords', () => {
    // Even (0 = right) player serve diagonally to -x, -z past kitchen
    const goodServe = evaluateServeLanding({
      server: 'player',
      serviceSide: 'right',
      landingPoint: { x: -1.4, z: -4.2 },
      crossedNet: true,
    });
    assert.equal(goodServe.legal, true);

    // Kitchen line on serve is a fault
    const kitchenLineServe = evaluateServeLanding({
      server: 'player',
      serviceSide: 'right',
      landingPoint: { x: -1.4, z: -2.13 },
      crossedNet: true,
    });
    assert.equal(kitchenLineServe.legal, false);

    // Volley before both opening bounces faults
    const opening = createInitialRallyOpeningState('player', 'right');
    const earlyVolley = evaluateVolleyLegality({
      opening,
      hitterPosition: { x: 0, z: 3.5 },
    });
    assert.equal(earlyVolley.legal, false);

    // Feet touching kitchen line counts as in kitchen
    const afterBounces = {
      ...opening,
      receiverLetServeBounce: true,
      serverLetReturnBounce: true,
    };
    const lineTouchVolley = evaluateVolleyLegality({
      opening: afterBounces,
      hitterPosition: { x: 0.4, z: 2.13 },
    });
    assert.equal(lineTouchVolley.legal, false);

    // Net cord crossing and landing legally stays live; rebound failing to land in opponent court loses rally
    const cordLive = evaluateNetOutcome({
      crossedNet: true,
      landedInOpponentCourt: true,
      reboundedTowardHitterSide: false,
    });
    assert.equal(cordLive.rallyContinues, true);

    const reboundLoss = evaluateNetOutcome({
      crossedNet: false,
      landedInOpponentCourt: false,
      reboundedTowardHitterSide: true,
    });
    assert.equal(reboundLoss.hitterLosesRally, true);
  });
});
