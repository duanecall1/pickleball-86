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

    score = beginSinglesServe(score);
    score = resolveSinglesRallyOutcome(score, 'cpu');
    assert.equal(score.server, 'cpu');
    assert.equal(score.playerScore, 0);
    assert.equal(score.cpuScore, 0);
    assert.ok(score.lastCallout.includes('CPU serving (0–0'));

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

    score = beginSinglesServe(score);
    score = resolveSinglesRallyOutcome(score, 'player');
    assert.equal(score.playerScore, 12);
    assert.equal(score.cpuScore, 10);
    assert.equal(score.phase, 'game_over');
    assert.equal(score.winner, 'player');

    const fresh = resetSinglesGame('player');
    assert.equal(fresh.playerScore, 0);
    assert.equal(fresh.cpuScore, 0);
    assert.equal(fresh.server, 'player');
    assert.equal(fresh.phase, 'awaiting_serve');
  });

  it('validates diagonal serves, allows center-line x = 0 on serve, and enforces kitchen-line serve faults', () => {
    const goodServe = evaluateServeLanding({
      server: 'player',
      serviceSide: 'right',
      landingPoint: { x: -1.4, y: 4.2 },
      crossedNet: true,
    });
    assert.equal(goodServe.legal, true);

    const centerLineRightServe = evaluateServeLanding({
      server: 'player',
      serviceSide: 'right',
      landingPoint: { x: 0, y: 4.2 },
      crossedNet: true,
    });
    assert.equal(centerLineRightServe.legal, true);

    const kitchenLineServe = evaluateServeLanding({
      server: 'player',
      serviceSide: 'right',
      landingPoint: { x: -1.4, y: 2.13 },
      crossedNet: true,
    });
    assert.equal(kitchenLineServe.legal, false);

    const opening = createInitialRallyOpeningState('player', 'right');
    const earlyVolley = evaluateVolleyLegality({
      opening,
      hitterPosition: { x: 0, y: -3.5 },
    });
    assert.equal(earlyVolley.legal, false);

    const afterBounces = {
      ...opening,
      receiverLetServeBounce: true,
      serverLetReturnBounce: true,
    };
    const lineTouchVolley = evaluateVolleyLegality({
      opening: afterBounces,
      hitterPosition: { x: 0.4, y: -2.13 },
    });
    assert.equal(lineTouchVolley.legal, false);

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
