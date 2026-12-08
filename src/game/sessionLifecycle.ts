import { SinglesScoreState, resetSinglesGame } from './scoring';

export type AssistancePresetId = 'friendly' | 'club' | 'competitive';
export type GameModeId = 'singles' | 'warmup' | 'machine';
export type CameraPresetId = 'three_quarter' | 'overhead' | 'baseline';

export interface MachineFeedSettings {
  paceMps: number;
  intervalSeconds: number;
  spin: 'flat' | 'topspin' | 'slice';
  placement: 'center' | 'alternating' | 'wide';
}

export interface SessionModeState {
  mode: GameModeId;
  assistance: AssistancePresetId;
  camera: CameraPresetId;
  paused: boolean;
  hasActiveBall: boolean;
  machineSettings: MachineFeedSettings;
}

export interface FullGameSessionState {
  score: SinglesScoreState;
  session: SessionModeState;
  hasActiveBall: boolean;
  controlsResetCount: number;
  autoPausedOnLeaveCount: number;
}

export const DEFAULT_MACHINE_SETTINGS: MachineFeedSettings = {
  paceMps: 4.5,
  intervalSeconds: 3.5,
  spin: 'flat',
  placement: 'alternating',
};

export function createInitialGameSession(
  initialPreset: AssistancePresetId = 'friendly',
  initialCamera: CameraPresetId = 'three_quarter'
): FullGameSessionState {
  return {
    score: resetSinglesGame('player'),
    session: {
      mode: 'singles',
      assistance: initialPreset,
      camera: initialCamera,
      paused: false,
      hasActiveBall: false,
      machineSettings: { ...DEFAULT_MACHINE_SETTINGS },
    },
    hasActiveBall: false,
    controlsResetCount: 0,
    autoPausedOnLeaveCount: 0,
  };
}

export function handlePageLeaveAutoPause(
  state: FullGameSessionState
): FullGameSessionState {
  if (state.session.paused) {
    return state;
  }
  return {
    ...state,
    session: {
      ...state.session,
      paused: true,
    },
    autoPausedOnLeaveCount: state.autoPausedOnLeaveCount + 1,
  };
}

export function handleSessionReset(
  state: FullGameSessionState
): FullGameSessionState {
  return {
    ...state,
    score: resetSinglesGame('player'),
    session: {
      ...state.session,
      hasActiveBall: false,
    },
    hasActiveBall: false,
  };
}

export function handleNewSinglesGame(
  state: FullGameSessionState
): FullGameSessionState {
  return {
    ...state,
    score: resetSinglesGame('player'),
    session: {
      ...state.session,
      mode: 'singles',
      paused: false,
      hasActiveBall: false,
    },
    hasActiveBall: false,
  };
}

/**
 * Changing assistance presets clears ball and scores, resets controls, and pauses.
 * Does not persist across reloads per PRD.
 */
export function handlePresetSelection(
  state: FullGameSessionState,
  nextPreset: AssistancePresetId
): FullGameSessionState {
  return {
    ...state,
    score: resetSinglesGame('player'),
    session: {
      ...state.session,
      assistance: nextPreset,
      paused: true,
      hasActiveBall: false,
    },
    hasActiveBall: false,
    controlsResetCount: state.controlsResetCount + 1,
  };
}

/**
 * Changing game modes clears ball and scores and pauses.
 */
export function handleModeSelection(
  state: FullGameSessionState,
  nextMode: GameModeId
): FullGameSessionState {
  return {
    ...state,
    score: resetSinglesGame('player'),
    session: {
      ...state.session,
      mode: nextMode,
      paused: true,
      hasActiveBall: false,
    },
    hasActiveBall: false,
  };
}

/**
 * Camera preset changes do not reset gameplay or pause.
 */
export function handleCameraSelection(
  state: FullGameSessionState,
  nextCamera: CameraPresetId
): FullGameSessionState {
  return {
    ...state,
    session: {
      ...state.session,
      camera: nextCamera,
    },
  };
}

/**
 * Repeat easy feed starts a centered flat machine feed at 4 m/s and 3.5 s interval,
 * resetting scores while retaining the current assistance level.
 */
export function handleRepeatEasyFeedSelection(
  state: FullGameSessionState
): FullGameSessionState {
  return {
    ...state,
    score: resetSinglesGame('player'),
    session: {
      ...state.session,
      mode: 'machine',
      paused: false,
      hasActiveBall: false,
      machineSettings: {
        paceMps: 4,
        intervalSeconds: 3.5,
        spin: 'flat',
        placement: 'center',
      },
    },
    hasActiveBall: false,
  };
}
