import { ContactQuality, ShotKind } from './audioAndHaptics';
import { ActiveInputState, beginInputFrame } from './inputController';
import {
  CourtBounds,
  DEFAULT_COURT_BOUNDS,
  Vec2,
  Vec3,
  evaluateNetOutcome,
  evaluateServeLanding,
} from './rules';
import { Side, beginSinglesServe, resolveSinglesRallyOutcome } from './scoring';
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
  /** Side that last struck the ball. */
  lastHitter: Side;
  /** True after a low net impact sent the ball back toward the hitter. */
  netRebound: boolean;
}

export type NetContact = 'clear' | 'cord' | 'rebound';

/** A ball crossing within this distance below the tape is a net cord that rolls over. */
export const NET_CORD_BAND_METERS = 0.06;

/** Height above the court at which the ball counts as touching the floor. */
export const BALL_FLOOR_Z = 0.09;

/** Serve flight time from contact to first bounce. Keeps the arc well above the net. */
export const SERVE_FLIGHT_SECONDS = 1.0;

export function classifyNetCrossing(zAtNet: number, netHeight: number): NetContact {
  if (zAtNet >= netHeight) {
    return 'clear';
  }
  if (zAtNet >= netHeight - NET_CORD_BAND_METERS) {
    return 'cord';
  }
  return 'rebound';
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
    lastHitter: 'player',
    netRebound: false,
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
  // Solve the launch so the ball reaches the target at floor height after
  // SERVE_FLIGHT_SECONDS: horizontal velocity covers the distance, and vz
  // offsets gravity over the same time (z0 + vz*T - g*T^2/2 = floor).
  const startX = sideSign * 0.75;
  const startZ = 0.95;
  const gravity = 9.81;
  const t = SERVE_FLIGHT_SECONDS;
  const vx = (target.x - startX) / t;
  const vy = (target.y - startY) / t;
  const vz = (BALL_FLOOR_Z - startZ + 0.5 * gravity * t * t) / t;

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
      position: { x: startX, y: startY, z: startZ },
      velocity: { x: vx, y: vy, z: vz },
      isServe: true,
      bouncesOnCurrentSide: 0,
      elapsedUnreturnedSeconds: 0,
      lastHitter: 'player',
      netRebound: false,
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
  const prev = next.ball.position;
  let vx = next.ball.velocity.x;
  let vy = next.ball.velocity.y;
  let nextX = prev.x + vx * dt;
  let nextY = prev.y + vy * dt;
  let nextZ = prev.z + next.ball.velocity.z * dt - 0.5 * gravity * dt * dt;
  let nextVz = next.ball.velocity.z - gravity * dt;
  let bounces = next.ball.bouncesOnCurrentSide;
  let netRebound = next.ball.netRebound;

  // Net at y = 0. Interpolate the height where the ball crosses the plane.
  const crossesNet = prev.y !== 0 && Math.sign(prev.y) !== Math.sign(nextY);
  if (crossesNet && !netRebound) {
    const frac = prev.y / (prev.y - nextY);
    const zAtNet = prev.z + (nextZ - prev.z) * frac;
    const contact = classifyNetCrossing(zAtNet, bounds.netHeight);
    if (contact === 'cord') {
      // Clips the tape and rolls over, slowed, staying live.
      vx *= 0.7;
      vy *= 0.55;
      nextVz = Math.abs(nextVz) * 0.3;
    } else if (contact === 'rebound') {
      // Low impact: the ball comes back toward the hitter's side.
      nextX = prev.x + (nextX - prev.x) * frac;
      nextY = Math.sign(prev.y) * 0.05;
      nextZ = Math.max(BALL_FLOOR_Z, zAtNet);
      vx *= 0.5;
      vy = -vy * 0.25;
      nextVz = Math.min(0, nextVz);
      netRebound = true;
    }
  }

  if (nextZ <= BALL_FLOOR_Z) {
    nextZ = BALL_FLOOR_Z;
    nextVz = Math.abs(nextVz) * 0.76;
    bounces += 1;

    if (netRebound) {
      const outcome = evaluateNetOutcome({
        crossedNet: false,
        landedInOpponentCourt: false,
        reboundedTowardHitterSide: true,
      });
      if (next.game.session.mode === 'singles' && next.game.score.phase === 'in_rally') {
        const rallyWinner: Side = next.ball.lastHitter === 'player' ? 'cpu' : 'player';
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
          lastEventMessage: outcome.reason,
        };
      }
      return {
        ...next,
        game: {
          ...next.game,
          session: { ...next.game.session, hasActiveBall: false },
          hasActiveBall: false,
        },
        ball: createIdlePlayableBall(),
        lastEventMessage: outcome.reason,
      };
    }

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
        lastHitter: 'player',
        netRebound: false,
      },
      lastEventMessage: feel.feelSummary,
    };
  }

  return {
    ...next,
    ball: {
      ...next.ball,
      position: { x: nextX, y: nextY, z: nextZ },
      velocity: { x: vx, y: vy, z: nextVz },
      bouncesOnCurrentSide: bounces,
      netRebound,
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
