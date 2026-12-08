import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createInitialMachineGoalProgress,
  recordMachineGoalAttempt,
  selectMachineGoal,
} from './machineGoals';

describe("Pickleball '86 v0.7 — Ball Machine Goals", () => {
  it('completes the five-return goal and resets streak when a return misses the opposite half', () => {
    let state = createInitialMachineGoalProgress('five_returns');
    assert.equal(state.goalTargetCount, 5);
    assert.equal(state.goalCompleted, false);

    for (let i = 0; i < 3; i += 1) {
      state = recordMachineGoalAttempt(state, {
        landedInOppositeHalf: true,
        hitTargetZone: false,
      });
    }
    assert.equal(state.inCourtReturns, 3);
    assert.equal(state.currentStreak, 3);

    state = recordMachineGoalAttempt(state, {
      landedInOppositeHalf: false,
      hitTargetZone: false,
    });
    assert.equal(state.inCourtReturns, 3);
    assert.equal(state.currentStreak, 0);
    assert.equal(state.bestStreak, 3);

    state = recordMachineGoalAttempt(state, {
      landedInOppositeHalf: true,
      hitTargetZone: true,
    });
    state = recordMachineGoalAttempt(state, {
      landedInOppositeHalf: true,
      hitTargetZone: false,
    });
    assert.equal(state.inCourtReturns, 5);
    assert.equal(state.targetHits, 1);
    assert.equal(state.goalCompleted, true);
  });

  it('tracks and completes the three-target goal and supports switching goals', () => {
    let state = selectMachineGoal('three_targets');
    assert.equal(state.goalTargetCount, 3);

    state = recordMachineGoalAttempt(state, {
      landedInOppositeHalf: true,
      hitTargetZone: true,
    });
    state = recordMachineGoalAttempt(state, {
      landedInOppositeHalf: true,
      hitTargetZone: true,
    });
    assert.equal(state.goalCompleted, false);

    state = recordMachineGoalAttempt(state, {
      landedInOppositeHalf: true,
      hitTargetZone: true,
    });
    assert.equal(state.targetHits, 3);
    assert.equal(state.goalCompleted, true);
  });
});
