import { ContactQuality, ShotKind } from './audioAndHaptics';
import { ActiveInputState, beginInputFrame } from './inputController';
import {
  CourtBounds,
  DEFAULT_COURT_BOUNDS,
  Vec2,
  Vec3,
  evaluateServeLanding,
} from './rules';
import { beginSinglesServe, resolveSinglesRallyOutcome } from './scoring';
import {
  FullGameSessionState,
  createInitialGameSession,
  handleCameraSelection,
  handleModeSelection,
  handleNewSinglesGame,
  handlePageLeaveAutoPause,
  handlePresetSelection,
  handleRepeatEasyFeedSelection,
  handleSessionReset,
} from './sessionLifecycle';
import { buildPlayerReturnFeel } from './shotFeel';

export interface PlayableBallState {
  active: boolean;
  position: Vec3;
  velocity: Vec3;
  isServe: boolean;
  bouncesOnCurrentSide: number;
  elapsedUnreturnedSeconds: number;
}

export interface PlayableLastShot {
  shotKind: ShotKind;
  contactQuality: Exclude<ContactQuality, 'miss'>;
  horizontalSpeedMps: number;
}

export interface PlayableCourtState {
  game: FullGameSessionState;
  input: ActiveInputState;
  ball: PlayableBallState;
  playerPosition: Vec2;
  neutralPaddleHeightMeters: number;
  warmupContacts: number;
  warmupCurrentRally: number;
  warmupBestRally: number;
  lastShot: PlayableLastShot | null;
  lastEventMessage: string | null;
}

export function createIdlePlayableBall(): PlayableBallState {
  return {
    active: false,
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    isServe: false,
    bouncesOnCurrentSide: 0,
    elapsedUnreturnedSeconds: 0,
  };
}

export function createPlayableCourtState(
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS
): PlayableCourtState {
  return {
    game: createInitialGameSession('friendly', 'three_quarter'),
    input: {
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
    },
    ball: createIdlePlayableBall(),
    playerPosition: { x: 0, y: -Math.min(4.3, bounds.halfLength - 1.2) },
    neutralPaddleHeightMeters: 0.92,
    warmupContacts: 0,
    warmupCurrentRally: 0,
    warmupBestRally: 0,
    lastShot: null,
    lastEventMessage: 'Ready — tap Serve or press Space when serving.',
  };
}

export function triggerPlayerServe(
  state: PlayableCourtState,
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS
): PlayableCourtState {
  if (
    state.game.session.mode !== 'singles' ||
    state.game.score.phase !== 'awaiting_serve' ||
    state.game.score.server !== 'player'
  ) {
    return state;
  }

  const nextScore = beginSinglesServe(state.game.score);
  const sideSign = nextScore.serviceSide === 'right' ? 1 : -1;
  const startY = -(bounds.halfLength - 0.35);
  const target: Vec2 = {
    x: -sideSign * (bounds.halfWidth * 0.45),
    y: bounds.kitchenDepth + (bounds.halfLength - bounds.kitchenDepth) * 0.5,
  };
  const speed = Math.min(7, Math.max(3, state.game.session.machineSettings.paceMps));
  const dy = target.y - startY;
  const dx = target.x - sideSign * 0.75;
  const dist2d = Math.max(0.1, Math.hypot(dx, dy));
  const vy = (dy / dist2d) * speed;
  const vx = (dx / dist2d) * speed;

  return {
    ...state,
    game: {
      ...state.game,
      score: nextScore,
      session: { ...state.game.session, paused: false, hasActiveBall: true },
      hasActiveBall: true,
    },
    ball: {
      active: true,
      position: { x: sideSign * 0.75, y: startY, z: 0.95 },
      velocity: { x: vx, y: vy, z: 2.2 },
      isServe: true,
      bouncesOnCurrentSide: 0,
      elapsedUnreturnedSeconds: 0,
    },
    lastEventMessage: `Player served (${nextScore.serviceSide}).`,
  };
}

export function stepPlayableCourt(
  state: PlayableCourtState,
  deltaSeconds: number,
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS
): PlayableCourtState {
  const dt = Math.max(0, Math.min(0.05, deltaSeconds));
  let next: PlayableCourtState = {
    ...state,
    input: beginInputFrame(state.input),
  };

  if (next.input.pauseToggledThisStep) {
    next = {
      ...next,
      game: {
        ...next.game,
        session: { ...next.game.session, paused: !next.game.session.paused },
      },
    };
  }

  if (next.input.serveRequestedThisStep) {
    next = triggerPlayerServe(next, bounds);
  }

  if (next.game.session.paused) {
    return next;
  }

  const moveSpeed = 5.4;
  let px = next.playerPosition.x;
  let py = next.playerPosition.y;
  const moveLen = Math.hypot(next.input.moveVector.x, next.input.moveVector.y);

  if (moveLen > 0.02) {
    const scale = Math.min(1, moveLen) / Math.max(1, moveLen);
    px += next.input.moveVector.x * scale * moveSpeed * dt;
    py += next.input.moveVector.y * scale * moveSpeed * dt;
  } else if (next.input.tapMoveTarget) {
    const toX = next.input.tapMoveTarget.x - px;
    const toY = next.input.tapMoveTarget.y - py;
    const dist = Math.hypot(toX, toY);
    const stepDist = moveSpeed * dt;
    if (dist <= stepDist || dist < 0.05) {
      px = next.input.tapMoveTarget.x;
      py = next.input.tapMoveTarget.y;
      next = { ...next, input: { ...next.input, tapMoveTarget: null } };
    } else {
      px += (toX / dist) * stepDist;
      py += (toY / dist) * stepDist;
    }
  }

  const maxX =
    next.game.session.mode === 'warmup' ? bounds.halfWidth + 1.2 : bounds.halfWidth - 0.25;
  const maxY =
    next.game.session.mode === 'warmup' ? bounds.halfLength + 1.2 : bounds.halfLength - 0.25;

  next.playerPosition = {
    x: Math.max(-maxX, Math.min(maxX, px)),
    y: Math.max(-maxY, Math.min(maxY, py)),
  };

  if (!next.ball.active) {
    return next;
  }

  const gravity = 9.81;
  const nextX = next.ball.position.x + next.ball.velocity.x * dt;
  const nextY = next.ball.position.y + next.ball.velocity.y * dt;
  let nextZ = next.ball.position.z + next.ball.velocity.z * dt - 0.5 * gravity * dt * dt;
  let nextVz = next.ball.velocity.z - gravity * dt;
  let bounces = next.ball.bouncesOnCurrentSide;

  if (nextZ <= 0.09) {
    nextZ = 0.09;
    nextVz = Math.abs(nextVz) * 0.76;
    bounces += 1;

    if (next.game.session.mode === 'singles' && next.ball.isServe && bounces === 1) {
      const serveEval = evaluateServeLanding({
        server: next.game.score.server,
        serviceSide: next.game.score.serviceSide,
        landingPoint: { x: nextX, y: nextY },
        crossedNet: true,
        bounds,
      });
      if (!serveEval.legal) {
        const rallyWinner = next.game.score.server === 'player' ? 'cpu' : 'player';
        const updatedScore = resolveSinglesRallyOutcome(next.game.score, rallyWinner);
        return {
          ...next,
          game: {
            ...next.game,
            score: updatedScore,
            session: { ...next.game.session, hasActiveBall: false },
            hasActiveBall: false,
          },
          ball: createIdlePlayableBall(),
          lastEventMessage: serveEval.reason ?? updatedScore.lastCallout,
        };
      }
    }
  }

  const canConnect =
    Math.hypot(
      nextX - (next.playerPosition.x + next.input.paddleReachOffset.x),
      nextY - (next.playerPosition.y + next.input.paddleReachOffset.y)
    ) <= 0.8 && Math.abs(nextZ - next.neutralPaddleHeightMeters) <= 0.65;

  if (canConnect && (next.input.holdingBlock || next.input.swingTriggeredThisStep)) {
    const shotKind: ShotKind = next.input.holdingBlock
      ? 'BLOCK'
      : next.input.gestureSpeedMps >= 7.2
        ? 'FIRM'
        : next.input.gestureSpeedMps >= 5.0
          ? 'MEDIUM'
          : 'SOFT';
    const quality: Exclude<ContactQuality, 'miss'> =
      Math.abs(nextX - next.playerPosition.x) <= 0.25 ? 'sweet' : 'edge';

    const feel = buildPlayerReturnFeel({
      preset: next.game.session.assistance,
      shotKind,
      contactQuality: quality,
      baseSpeedMps: next.input.gestureSpeedMps || 4.0,
      playerPosition: next.playerPosition,
      swipeDirection: next.input.paddleReachOffset,
      machineSpin: next.game.session.machineSettings.spin,
      bounds,
    });

    const dy = feel.targetPoint.y - nextY;
    const dx = feel.targetPoint.x - nextX;
    const dist = Math.max(0.1, Math.hypot(dx, dy));
    const flightTime = Math.max(0.25, dist / feel.horizontalSpeedMps);
    const vy = (dy / dist) * feel.horizontalSpeedMps;
    const vx = (dx / dist) * feel.horizontalSpeedMps;
    const vz = feel.loftArcMeters / flightTime + 0.5 * gravity * flightTime;

    const nextRally =
      next.game.session.mode === 'warmup' ? next.warmupCurrentRally + 1 : next.warmupCurrentRally;
    const nextBest =
      next.game.session.mode === 'warmup'
        ? Math.max(next.warmupBestRally, nextRally)
        : next.warmupBestRally;

    return {
      ...next,
      warmupContacts:
        next.game.session.mode === 'warmup'
          ? next.warmupContacts + 1
          : next.warmupContacts,
      warmupCurrentRally: nextRally,
      warmupBestRally: nextBest,
      lastShot: {
        shotKind,
        contactQuality: quality,
        horizontalSpeedMps: feel.horizontalSpeedMps,
      },
      ball: {
        active: true,
        position: { x: nextX, y: nextY, z: nextZ },
        velocity: { x: vx, y: vy, z: vz },
        isServe: false,
        bouncesOnCurrentSide: 0,
        elapsedUnreturnedSeconds: 0,
      },
      lastEventMessage: feel.feelSummary,
    };
  }

  return {
    ...next,
    ball: {
      ...next.ball,
      position: { x: nextX, y: nextY, z: nextZ },
      velocity: { x: next.ball.velocity.x, y: next.ball.velocity.y, z: nextVz },
      bouncesOnCurrentSide: bounces,
      elapsedUnreturnedSeconds: next.ball.elapsedUnreturnedSeconds + dt,
    },
  };
}

export {
  handleCameraSelection,
  handleModeSelection,
  handleNewSinglesGame,
  handlePageLeaveAutoPause,
  handlePresetSelection,
  handleRepeatEasyFeedSelection,
  handleSessionReset,
};
