import { Vec2 } from './rules';

export interface ActiveInputState {
  moveVector: Vec2;
  tapMoveTarget: Vec2 | null;
  holdingBlock: boolean;
  swingTriggeredThisStep: boolean;
  serveRequestedThisStep: boolean;
  pauseToggledThisStep: boolean;
  paddleReachOffset: Vec2;
  gestureSpeedMps: number;
  activeLeftPointerId: number | null;
  activeRightPointerId: number | null;
}

export function createInitialInputState(): ActiveInputState {
  return {
    moveVector: { x: 0, y: 0 },
    tapMoveTarget: null,
    holdingBlock: false,
    swingTriggeredThisStep: false,
    serveRequestedThisStep: false,
    pauseToggledThisStep: false,
    paddleReachOffset: { x: 0, y: 0 },
    gestureSpeedMps: 0,
    activeLeftPointerId: null,
    activeRightPointerId: null,
  };
}

export function beginInputFrame(state: ActiveInputState): ActiveInputState {
  return {
    ...state,
    swingTriggeredThisStep: false,
    serveRequestedThisStep: false,
    pauseToggledThisStep: false,
  };
}

export function applyKeyboardKey(
  state: ActiveInputState,
  key: string,
  isDown: boolean,
  canServeNow: boolean
): ActiveInputState {
  const normalized = key.toLowerCase();

  if (normalized === 'p') {
    return {
      ...state,
      pauseToggledThisStep: isDown ? true : state.pauseToggledThisStep,
    };
  }

  if (normalized === 'b') {
    return {
      ...state,
      holdingBlock: isDown,
      gestureSpeedMps: isDown ? Math.max(state.gestureSpeedMps, 3.6) : 0,
      swingTriggeredThisStep: false,
    };
  }

  if (key === ' ' || normalized === 'spacebar') {
    if (!isDown) {
      return state;
    }
    return {
      ...state,
      serveRequestedThisStep: canServeNow,
      swingTriggeredThisStep: !canServeNow,
      gestureSpeedMps: !canServeNow ? Math.max(state.gestureSpeedMps, 6.2) : 0,
    };
  }

  let dx = state.moveVector.x;
  let dy = state.moveVector.y;

  if (normalized === 'w' || key === 'ArrowUp') {
    dy = isDown ? 1 : dy === 1 ? 0 : dy;
  } else if (normalized === 's' || key === 'ArrowDown') {
    dy = isDown ? -1 : dy === -1 ? 0 : dy;
  } else if (normalized === 'a' || key === 'ArrowLeft') {
    dx = isDown ? -1 : dx === -1 ? 0 : dx;
  } else if (normalized === 'd' || key === 'ArrowRight') {
    dx = isDown ? 1 : dx === 1 ? 0 : dx;
  } else {
    return state;
  }

  const hasDirectionalInput = dx !== 0 || dy !== 0;
  return {
    ...state,
    moveVector: { x: dx, y: dy },
    tapMoveTarget: hasDirectionalInput ? null : state.tapMoveTarget,
  };
}

export function setCourtTapTarget(
  state: ActiveInputState,
  target: Vec2,
  isOnPlayerHalf: boolean
): ActiveInputState {
  if (!isOnPlayerHalf) {
    return state;
  }
  return {
    ...state,
    tapMoveTarget: { x: target.x, y: target.y },
  };
}

export function updatePadPointer(
  state: ActiveInputState,
  params: {
    pad: 'move' | 'paddle';
    pointerId: number;
    phase: 'down' | 'move' | 'up' | 'cancel';
    normalizedDelta: Vec2;
    flickSpeedMps?: number;
  }
): ActiveInputState {
  if (params.pad === 'move') {
    if (params.phase === 'up' || params.phase === 'cancel') {
      const isSamePointer =
        state.activeLeftPointerId === null ||
        state.activeLeftPointerId === params.pointerId;
      return {
        ...state,
        activeLeftPointerId: isSamePointer ? null : state.activeLeftPointerId,
        moveVector: isSamePointer ? { x: 0, y: 0 } : state.moveVector,
      };
    }

    const clampedX = Math.max(-1, Math.min(1, params.normalizedDelta.x));
    const clampedY = Math.max(-1, Math.min(1, params.normalizedDelta.y));
    const moved = Math.hypot(clampedX, clampedY) > 0.05;

    return {
      ...state,
      activeLeftPointerId: params.pointerId,
      moveVector: { x: clampedX, y: clampedY },
      tapMoveTarget: moved ? null : state.tapMoveTarget,
    };
  }

  if (params.phase === 'up' || params.phase === 'cancel') {
    const isSamePointer =
      state.activeRightPointerId === null ||
      state.activeRightPointerId === params.pointerId;
    return {
      ...state,
      activeRightPointerId: isSamePointer ? null : state.activeRightPointerId,
      holdingBlock: isSamePointer ? false : state.holdingBlock,
      swingTriggeredThisStep: false,
      paddleReachOffset: isSamePointer ? { x: 0, y: 0 } : state.paddleReachOffset,
      gestureSpeedMps: isSamePointer ? 0 : state.gestureSpeedMps,
    };
  }

  const reachX = Math.max(-0.8, Math.min(0.8, params.normalizedDelta.x * 0.8));
  const reachY = Math.max(-0.8, Math.min(0.8, params.normalizedDelta.y * 0.8));
  const speed = Math.max(
    3.5,
    Math.min(9.5, params.flickSpeedMps ?? (params.phase === 'down' ? 3.6 : 5.8))
  );

  return {
    ...state,
    activeRightPointerId: params.pointerId,
    holdingBlock: params.phase === 'down' && (params.flickSpeedMps ?? 0) < 4.5,
    swingTriggeredThisStep: params.phase === 'move' && (params.flickSpeedMps ?? 0) >= 4.5,
    paddleReachOffset: { x: reachX, y: reachY },
    gestureSpeedMps: speed,
  };
}
