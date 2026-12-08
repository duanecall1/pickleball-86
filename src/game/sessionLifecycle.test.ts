import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createInitialGameSession,
  handleCameraSelection,
  handleModeSelection,
  handleNewSinglesGame,
  handlePageLeaveAutoPause,
  handlePresetSelection,
  handleRepeatEasyFeedSelection,
  handleSessionReset,
} from './sessionLifecycle';

describe("Pickleball '86 v0.7 — Session Lifecycle & Auto-Pause", () => {
  it('pauses automatically on page leave and preserves camera changes without resetting', () => {
    let state = createInitialGameSession('friendly', 'three_quarter');
    state = { ...state, hasActiveBall: true };

    state = handleCameraSelection(state, 'overhead');
    assert.equal(state.session.camera, 'overhead');
    assert.equal(state.session.paused, false);
    assert.equal(state.hasActiveBall, true);

    state = handlePageLeaveAutoPause(state);
    assert.equal(state.session.paused, true);
    assert.equal(state.autoPausedOnLeaveCount, 1);
  });

  it('clears ball and scores, resets controls, and pauses when changing assistance preset', () => {
    let state = createInitialGameSession('friendly', 'three_quarter');
    state = {
      ...state,
      hasActiveBall: true,
      score: { ...state.score, playerScore: 6, cpuScore: 4 },
    };

    const updated = handlePresetSelection(state, 'competitive');
    assert.equal(updated.session.assistance, 'competitive');
    assert.equal(updated.session.paused, true);
    assert.equal(updated.hasActiveBall, false);
    assert.equal(updated.score.playerScore, 0);
    assert.equal(updated.score.cpuScore, 0);
    assert.equal(updated.controlsResetCount, 1);
  });

  it('supports Repeat easy feed (4 m/s, 3.5 s, centered flat) while keeping assistance and resetting scores', () => {
    let state = createInitialGameSession('club', 'three_quarter');
    state = {
      ...state,
      score: { ...state.score, playerScore: 8, cpuScore: 5 },
    };

    const feedState = handleRepeatEasyFeedSelection(state);
    assert.equal(feedState.session.mode, 'machine');
    assert.equal(feedState.session.assistance, 'club');
    assert.equal(feedState.session.machineSettings.paceMps, 4);
    assert.equal(feedState.session.machineSettings.intervalSeconds, 3.5);
    assert.equal(feedState.session.machineSettings.spin, 'flat');
    assert.equal(feedState.session.machineSettings.placement, 'center');
    assert.equal(feedState.score.playerScore, 0);
    assert.equal(feedState.score.cpuScore, 0);

    const resetState = handleSessionReset(feedState);
    assert.equal(resetState.session.mode, 'machine');
    assert.equal(resetState.session.assistance, 'club');

    const newGameState = handleNewSinglesGame(resetState);
    assert.equal(newGameState.session.mode, 'singles');
    assert.equal(newGameState.score.playerScore, 0);
    assert.equal(newGameState.score.cpuScore, 0);
    assert.equal(newGameState.score.server, 'player');

    const warmupState = handleModeSelection(newGameState, 'warmup');
    assert.equal(warmupState.session.mode, 'warmup');
    assert.equal(warmupState.session.paused, true);
  });
});
