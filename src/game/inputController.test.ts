import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyKeyboardKey,
  beginInputFrame,
  createInitialInputState,
  setCourtTapTarget,
  updatePadPointer,
} from './inputController';

describe("Pickleball '86 v0.7 — Keyboard & Pointer Input Controller", () => {
  it('handles tap-to-move on player half and lets keyboard/joystick movement override it', () => {
    let state = createInitialInputState();

    state = setCourtTapTarget(state, { x: 1.2, y: -3.9 }, true);
    assert.deepEqual(state.tapMoveTarget, { x: 1.2, y: -3.9 });

    state = applyKeyboardKey(state, 'ArrowLeft', true, false);
    assert.equal(state.moveVector.x, -1);
    assert.equal(state.tapMoveTarget, null);
  });

  it('supports Space for serve or forward swing and B / PADDLE pad hold & release without extra hits', () => {
    let state = createInitialInputState();

    state = applyKeyboardKey(state, ' ', true, true);
    assert.equal(state.serveRequestedThisStep, true);
    assert.equal(state.swingTriggeredThisStep, false);

    state = beginInputFrame(state);
    assert.equal(state.serveRequestedThisStep, false);

    state = applyKeyboardKey(state, ' ', true, false);
    assert.equal(state.swingTriggeredThisStep, true);

    state = beginInputFrame(state);
    state = applyKeyboardKey(state, 'b', true, false);
    assert.equal(state.holdingBlock, true);
    assert.equal(state.swingTriggeredThisStep, false);

    state = applyKeyboardKey(state, 'b', false, false);
    assert.equal(state.holdingBlock, false);
    assert.equal(state.swingTriggeredThisStep, false);
  });

  it('tracks independent left MOVE and right PADDLE pointers and cancels cleanly', () => {
    let state = createInitialInputState();

    state = updatePadPointer(state, {
      pad: 'move',
      pointerId: 1,
      phase: 'down',
      normalizedDelta: { x: 0.7, y: 0.2 },
    });
    state = updatePadPointer(state, {
      pad: 'paddle',
      pointerId: 2,
      phase: 'move',
      normalizedDelta: { x: 0.5, y: 0.6 },
      flickSpeedMps: 8.0,
    });

    assert.equal(state.activeLeftPointerId, 1);
    assert.equal(state.activeRightPointerId, 2);
    assert.equal(state.swingTriggeredThisStep, true);
    assert.equal(state.gestureSpeedMps, 8.0);

    state = updatePadPointer(state, {
      pad: 'paddle',
      pointerId: 2,
      phase: 'cancel',
      normalizedDelta: { x: 0, y: 0 },
    });
    assert.equal(state.activeRightPointerId, null);
    assert.equal(state.swingTriggeredThisStep, false);
    assert.deepEqual(state.paddleReachOffset, { x: 0, y: 0 });
  });
});
