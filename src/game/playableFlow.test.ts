import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCourtReadabilitySnapshot } from './courtReadability';
import {
  createPlayableCourtState,
  stepPlayableCourt,
  triggerPlayerServe,
} from './playableHarness';
import { buildPlayerReturnFeel } from './shotFeel';

describe("Pickleball '86 v0.7 — Playable Flow & Shot Feel", () => {
  it('shapes soft returns with higher loft and lower pace than firm returns, and respects Competitive clearance', () => {
    const soft = buildPlayerReturnFeel({
      preset: 'friendly',
      shotKind: 'SOFT',
      contactQuality: 'sweet',
      baseSpeedMps: 4.0,
      playerPosition: { x: 0, y: -4.5 },
      swipeDirection: { x: 0.2, y: 0.8 },
    });

    const firm = buildPlayerReturnFeel({
      preset: 'friendly',
      shotKind: 'FIRM',
      contactQuality: 'sweet',
      baseSpeedMps: 7.8,
      playerPosition: { x: 0, y: -4.5 },
      swipeDirection: { x: -0.4, y: 0.9 },
    });

    assert.ok(soft.loftArcMeters > firm.loftArcMeters);
    assert.ok(soft.horizontalSpeedMps < firm.horizontalSpeedMps);
    assert.ok(firm.targetPoint.y > soft.targetPoint.y);

    const competitiveReturn = buildPlayerReturnFeel({
      preset: 'competitive',
      shotKind: 'SOFT',
      contactQuality: 'sweet',
      baseSpeedMps: 4.0,
      playerPosition: { x: 0, y: -4.5 },
      swipeDirection: { x: 0, y: 0.8 },
    });
    assert.equal(competitiveReturn.loftArcMeters, 1.05);
  });

  it('launches a player serve in singles and produces honest readability and miss cues', () => {
    let state = createPlayableCourtState();
    state = triggerPlayerServe(state);
    assert.equal(state.ball.active, true);
    assert.equal(state.game.score.phase, 'in_rally');

    state = stepPlayableCourt(state, 0.03);
    assert.ok(state.ball.position.y > -6.37);

    const snap = buildCourtReadabilitySnapshot({
      preset: 'competitive',
      guidesEnabled: true,
      neutralPaddleHeightMeters: 0.92,
      contactRadiusMeters: 0.8,
      ballPosition: { x: 1.5, y: -4.2, z: 1.6 },
      distanceToBallMeters: 1.5,
      predictedFirstBounce: { x: -0.8, y: 3.5 },
      lastActualLanding: null,
      lastContactQuality: 'miss',
      lastShotKind: null,
    });
    assert.equal(snap.heightAssistanceMode, 'fixed_neutral');
    assert.equal(snap.paddleHeightMeters, 0.92);
    assert.ok(snap.missNote);
  });
});
