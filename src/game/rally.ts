/**
 * Rally flow for computer singles: who may hit, how shots are launched,
 * and when a bounce or volley ends the rally. Pure functions, no DOM.
 * Coordinates follow rules.ts (x width, y length with net at 0, z height).
 */

import {
  CourtBounds,
  DEFAULT_COURT_BOUNDS,
  Vec2,
  Vec3,
  createInitialRallyOpeningState,
  evaluateVolleyLegality,
  isWithinOuterCourt,
} from './rules';
import { ServiceSide, Side } from './scoring';

export const GRAVITY = 9.81;

/** Height above the court at which the ball counts as touching the floor. */
export const BALL_FLOOR_Z = 0.09;

export function opponentOf(side: Side): Side {
  return side === 'player' ? 'cpu' : 'player';
}

/** The player's half is y < 0; the CPU's half is y > 0. */
export function courtSideOf(y: number): Side {
  return y < 0 ? 'player' : 'cpu';
}

/**
 * Launch velocity that carries the ball from `start` to `target` at floor
 * height after `flightSeconds`: z0 + vz*T - g*T^2/2 = floor.
 */
export function solveLaunch(start: Vec3, target: Vec2, flightSeconds: number): Vec3 {
  const t = Math.max(0.1, flightSeconds);
  return {
    x: (target.x - start.x) / t,
    y: (target.y - start.y) / t,
    z: (BALL_FLOOR_Z - start.z + 0.5 * GRAVITY * t * t) / t,
  };
}

export interface RallyRuling {
  rallyOver: boolean;
  loser?: Side;
  reason?: string;
}


/**
 * Judges a bounce after a rally shot (or the second bounce after a serve).
 * `bounceIndex` counts bounces since the last hit: 1 is the first.
 * - First bounce on the hitter's own side: hitter loses.
 * - First bounce outside the outer lines: hitter loses (lines are in).
 * - Second bounce: the receiver failed to return it and loses.
 */
export function judgeRallyBounce(params: {
  hitter: Side;
  point: Vec2;
  bounceIndex: number;
  bounds?: CourtBounds;
}): RallyRuling {
  const bounds = params.bounds ?? DEFAULT_COURT_BOUNDS;
  const receiver = opponentOf(params.hitter);

  if (params.bounceIndex <= 1) {
    if (courtSideOf(params.point.y) === params.hitter) {
      return {
        rallyOver: true,
        loser: params.hitter,
        reason:
          params.hitter === 'player'
            ? 'Your shot landed on your own side.'
            : 'CPU shot landed on its own side.',
      };
    }
    if (!isWithinOuterCourt(params.point, bounds)) {
      return {
        rallyOver: true,
        loser: params.hitter,
        reason: params.hitter === 'player' ? 'Your shot landed out.' : 'CPU shot landed out.',
      };
    }
    return { rallyOver: false };
  }

  return {
    rallyOver: true,
    loser: receiver,
    reason:
      receiver === 'player'
        ? 'Two bounces: you did not get it back.'
        : 'Two bounces: CPU did not get it back.',
  };
}

/**
 * Judges a volley (contact before the ball bounces).
 * `incomingShotIndex` is the shot being struck: 0 = serve, 1 = return.
 * Volleying either is a two-bounce fault; after that, volleys are legal
 * except from the kitchen or its line.
 */
export function judgeVolley(params: {
  hitter: Side;
  incomingShotIndex: number;
  hitterPosition: Vec2;
  server: Side;
  serviceSide: ServiceSide;
  bounds?: CourtBounds;
}): RallyRuling {
  const opening = {
    ...createInitialRallyOpeningState(params.server, params.serviceSide),
    receiverLetServeBounce: params.incomingShotIndex >= 1,
    serverLetReturnBounce: params.incomingShotIndex >= 2,
  };
  const ruling = evaluateVolleyLegality({
    opening,
    hitterPosition: params.hitterPosition,
    bounds: params.bounds,
  });
  return ruling.legal
    ? { rallyOver: false }
    : { rallyOver: true, loser: params.hitter, reason: ruling.reason };
}

/** Where each side stands to start a point, by who serves and from which side. */
export function startingPositions(
  server: Side,
  serviceSide: ServiceSide,
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS
): { player: Vec2; cpu: Vec2 } {
  // Player's right is +x; CPU faces the other way, so its right is -x.
  const serverX = (server === 'player' ? 1 : -1) * (serviceSide === 'right' ? 1 : -1) * 1.2;
  const receiverX = -serverX;
  const baseline = bounds.halfLength - 0.4;
  return server === 'player'
    ? { player: { x: serverX, y: -baseline }, cpu: { x: receiverX, y: baseline } }
    : { player: { x: receiverX, y: -baseline }, cpu: { x: serverX, y: baseline } };
}

/** CPU return target on the player's half, alternating wide left and right. */
export function cpuReturnTarget(
  returnCount: number,
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS
): Vec2 {
  const side = returnCount % 2 === 0 ? 1 : -1;
  return {
    x: side * bounds.halfWidth * 0.5,
    y: -(bounds.kitchenDepth + (bounds.halfLength - bounds.kitchenDepth) * 0.55),
  };
}
