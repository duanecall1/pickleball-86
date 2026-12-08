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
  BALL_FLOOR_Z,
  GRAVITY,
  courtSideOf,
  cpuReturnTarget,
  judgeRallyBounce,
  judgeVolley,
  opponentOf,
  solveLaunch,
  startingPositions,
} from './rally';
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
  /** Shot number in the rally: 0 = serve, 1 = return, 2 = third shot. */
  shotIndex: number;
}

export type NetContact = 'clear' | 'cord' | 'rebound';

/** A ball crossing within this distance below the tape is a net cord that rolls over. */
export const NET_CORD_BAND_METERS = 0.06;

export { BALL_FLOOR_Z };

/** Seconds the CPU waits before serving. */
export const CPU_SERVE_DELAY_SECONDS = 1.2;

/** CPU footspeed and reach. Balls placed beyond these are winners. */
export const CPU_MOVE_SPEED_MPS = 4.0;
export const CPU_REACH_METERS = 0.9;

/** Player shot flight time is clamped to this range so arcs stay playable. */
export const PLAYER_SHOT_FLIGHT_RANGE: readonly [number, number] = [0.7, 1.6];

/** CPU return flight time. */
export const CPU_RETURN_FLIGHT_SECONDS = 1.15;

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
  cpuPosition: Vec2;
  /** Counts up while the CPU waits to serve. */
  cpuServeTimerSeconds: number;
  /** CPU returns this game, used to alternate placement. */
  cpuReturnCount: number;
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
    shotIndex: 0,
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
    ...(() => {
      const spots = startingPositions('player', 'right', bounds);
      return { playerPosition: spots.player, cpuPosition: spots.cpu };
    })(),
    cpuServeTimerSeconds: 0,
    cpuReturnCount: 0,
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
  const launch = solveLaunch({ x: startX, y: startY, z: startZ }, target, SERVE_FLIGHT_SECONDS);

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
      velocity: launch,
      isServe: true,
      bouncesOnCurrentSide: 0,
      elapsedUnreturnedSeconds: 0,
      lastHitter: 'player',
      netRebound: false,
      shotIndex: 0,
    },
    lastEventMessage: `Player served (${nextScore.serviceSide}).`,
  };
}

/** CPU serve, mirrored from the player's: CPU's right is -x. */
export function triggerCpuServe(
  state: PlayableCourtState,
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS
): PlayableCourtState {
  if (
    state.game.session.mode !== 'singles' ||
    state.game.score.phase !== 'awaiting_serve' ||
    state.game.score.server !== 'cpu'
  ) {
    return state;
  }

  const nextScore = beginSinglesServe(state.game.score);
  const sideSign = nextScore.serviceSide === 'right' ? -1 : 1;
  const start: Vec3 = { x: sideSign * 0.75, y: bounds.halfLength - 0.35, z: 0.95 };
  const target: Vec2 = {
    x: -sideSign * (bounds.halfWidth * 0.45),
    y: -(bounds.kitchenDepth + (bounds.halfLength - bounds.kitchenDepth) * 0.5),
  };

  return {
    ...state,
    game: {
      ...state.game,
      score: nextScore,
      session: { ...state.game.session, hasActiveBall: true },
      hasActiveBall: true,
    },
    cpuServeTimerSeconds: 0,
    ball: {
      active: true,
      position: start,
      velocity: solveLaunch(start, target, SERVE_FLIGHT_SECONDS),
      isServe: true,
      bouncesOnCurrentSide: 0,
      elapsedUnreturnedSeconds: 0,
      lastHitter: 'cpu',
      netRebound: false,
      shotIndex: 0,
    },
    lastEventMessage: `CPU served (${nextScore.serviceSide}). Let it bounce.`,
  };
}

/** Scores the rally, clears the ball, and sets both players for the next point. */
function endRally(
  state: PlayableCourtState,
  winner: Side,
  reason: string | undefined,
  bounds: CourtBounds
): PlayableCourtState {
  const score = resolveSinglesRallyOutcome(state.game.score, winner);
  const spots = startingPositions(score.server, score.serviceSide, bounds);
  return {
    ...state,
    game: {
      ...state.game,
      score,
      session: { ...state.game.session, hasActiveBall: false },
      hasActiveBall: false,
    },
    ball: createIdlePlayableBall(),
    playerPosition: spots.player,
    cpuPosition: spots.cpu,
    cpuServeTimerSeconds: 0,
    input: { ...state.input, tapMoveTarget: null },
    lastEventMessage: reason ? `${reason} ${score.lastCallout}` : score.lastCallout,
  };
}

export function stepPlayableCourt(
  state: PlayableCourtState,
  deltaSeconds: number,
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS
): PlayableCourtState {
  const dt = Math.max(0, Math.min(0.05, deltaSeconds));
  // One-frame presses (serve, swing, pause) are read from this frame's input,
  // then cleared for the next frame.
  const frame = state.input;
  let next: PlayableCourtState = {
    ...state,
    input: beginInputFrame(state.input),
  };

  if (frame.pauseToggledThisStep) {
    next = {
      ...next,
      game: {
        ...next.game,
        session: { ...next.game.session, paused: !next.game.session.paused },
      },
    };
  }

  if (frame.serveRequestedThisStep) {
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

  const inSinglesRally =
    next.game.session.mode === 'singles' && next.game.score.phase === 'in_rally';

  if (
    !next.ball.active &&
    next.game.session.mode === 'singles' &&
    next.game.score.phase === 'awaiting_serve' &&
    next.game.score.server === 'cpu'
  ) {
    const timer = next.cpuServeTimerSeconds + dt;
    next =
      timer >= CPU_SERVE_DELAY_SECONDS
        ? triggerCpuServe(next, bounds)
        : { ...next, cpuServeTimerSeconds: timer };
  }

  if (!next.ball.active) {
    return next;
  }

  const gravity = GRAVITY;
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
      if (inSinglesRally) {
        return endRally(next, opponentOf(next.ball.lastHitter), outcome.reason, bounds);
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

    if (inSinglesRally) {
      if (next.ball.isServe && bounces === 1) {
        const serveEval = evaluateServeLanding({
          server: next.game.score.server,
          serviceSide: next.game.score.serviceSide,
          landingPoint: { x: nextX, y: nextY },
          crossedNet: true,
          bounds,
        });
        if (!serveEval.legal) {
          return endRally(next, opponentOf(next.game.score.server), serveEval.reason, bounds);
        }
      } else {
        const ruling = judgeRallyBounce({
          hitter: next.ball.lastHitter,
          point: { x: nextX, y: nextY },
          bounceIndex: bounces,
          bounds,
        });
        if (ruling.rallyOver && ruling.loser) {
          return endRally(next, opponentOf(ruling.loser), ruling.reason, bounds);
        }
      }
    }
  }

  const canConnect =
    Math.hypot(
      nextX - (next.playerPosition.x + next.input.paddleReachOffset.x),
      nextY - (next.playerPosition.y + next.input.paddleReachOffset.y)
    ) <= 0.8 && Math.abs(nextZ - next.neutralPaddleHeightMeters) <= 0.65;

  const playerTriesToHit = next.input.holdingBlock || frame.swingTriggeredThisStep;
  if (canConnect && playerTriesToHit && next.ball.lastHitter !== 'player') {
    if (inSinglesRally && bounces === 0) {
      const volley = judgeVolley({
        hitter: 'player',
        incomingShotIndex: next.ball.shotIndex,
        hitterPosition: next.playerPosition,
        server: next.game.score.server,
        serviceSide: next.game.score.serviceSide,
        bounds,
      });
      if (volley.rallyOver) {
        return endRally(next, 'cpu', volley.reason, bounds);
      }
    }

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

    // Land on the target: flight time follows shot pace, clamped so soft
    // shots don't balloon and firm ones still clear the net.
    const dist = Math.max(0.1, Math.hypot(feel.targetPoint.x - nextX, feel.targetPoint.y - nextY));
    const [minFlight, maxFlight] = PLAYER_SHOT_FLIGHT_RANGE;
    const flightTime = Math.max(minFlight, Math.min(maxFlight, dist / feel.horizontalSpeedMps));
    const launch = solveLaunch({ x: nextX, y: nextY, z: nextZ }, feel.targetPoint, flightTime);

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
        velocity: launch,
        isServe: false,
        bouncesOnCurrentSide: 0,
        elapsedUnreturnedSeconds: 0,
        lastHitter: 'player',
        netRebound: false,
        shotIndex: next.ball.shotIndex + 1,
      },
      lastEventMessage: feel.feelSummary,
    };
  }

  // CPU: chase the ball once the player has hit it, return it after one bounce.
  if (inSinglesRally && next.ball.lastHitter === 'player' && !netRebound) {
    const home = bounds.halfLength - 0.4;
    const chase: Vec2 = {
      x: Math.max(-bounds.halfWidth, Math.min(bounds.halfWidth, nextX)),
      y: bounces >= 1 && courtSideOf(nextY) === 'cpu' ? Math.max(0.5, nextY) : home,
    };
    const toX = chase.x - next.cpuPosition.x;
    const toY = chase.y - next.cpuPosition.y;
    const gap = Math.hypot(toX, toY);
    const stride = Math.min(gap, CPU_MOVE_SPEED_MPS * dt);
    const cpuPosition: Vec2 =
      gap > 1e-6
        ? { x: next.cpuPosition.x + (toX / gap) * stride, y: next.cpuPosition.y + (toY / gap) * stride }
        : next.cpuPosition;
    next = { ...next, cpuPosition };

    const inReach =
      Math.hypot(nextX - cpuPosition.x, nextY - cpuPosition.y) <= CPU_REACH_METERS &&
      nextZ >= 0.15 &&
      nextZ <= 1.8;
    if (bounces === 1 && courtSideOf(nextY) === 'cpu' && inReach) {
      const contact: Vec3 = { x: nextX, y: nextY, z: Math.max(0.4, nextZ) };
      return {
        ...next,
        cpuReturnCount: next.cpuReturnCount + 1,
        ball: {
          active: true,
          position: contact,
          velocity: solveLaunch(
            contact,
            cpuReturnTarget(next.cpuReturnCount, bounds),
            CPU_RETURN_FLIGHT_SECONDS
          ),
          isServe: false,
          bouncesOnCurrentSide: 0,
          elapsedUnreturnedSeconds: 0,
          lastHitter: 'cpu',
          netRebound: false,
          shotIndex: next.ball.shotIndex + 1,
        },
        lastEventMessage: 'CPU returns.',
      };
    }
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
