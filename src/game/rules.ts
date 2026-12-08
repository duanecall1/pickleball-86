/**
 * COORDINATE SYSTEM (src/game/rules.ts):
 * - x: lateral court width (negative = left side, positive = right side, 0 = center line)
 * - y: court length along the playing axis (negative = player/bottom half, positive = opponent/top half, 0 = net)
 * - z: vertical height above the court surface (z = 0 at court floor, positive upward)
 *
 * LEGACY PROTOTYPE (legacy/index.html): net at y = 6.72, player on the high-y
 * side (serves from y = 13.75), CPU on the low-y side, z = height. Both systems
 * put the player's right (even) serve at +x, so x carries over unchanged:
 *   x_new = x_legacy,  y_new = 6.72 - y_legacy,  z_new = z_legacy
 * Use fromLegacyCourt / toLegacyCourt below rather than converting by hand.
 */

import { Side, ServiceSide } from './scoring';

export interface CourtBounds {
  halfWidth: number;
  halfLength: number;
  kitchenDepth: number;
  netHeight: number;
}

export const DEFAULT_COURT_BOUNDS: CourtBounds = {
  halfWidth: 3.05,
  halfLength: 6.72,
  kitchenDepth: 2.13,
  netHeight: 0.91,
};

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RallyOpeningState {
  server: Side;
  serviceSide: ServiceSide;
  serveLandedInBounds: boolean;
  serveClearedKitchen: boolean;
  serveCrossedNet: boolean;
  receiverLetServeBounce: boolean;
  serverLetReturnBounce: boolean;
}

export function createInitialRallyOpeningState(
  server: Side,
  serviceSide: ServiceSide
): RallyOpeningState {
  return {
    server,
    serviceSide,
    serveLandedInBounds: false,
    serveClearedKitchen: false,
    serveCrossedNet: false,
    receiverLetServeBounce: false,
    serverLetReturnBounce: false,
  };
}

/**
 * Checks whether a point is inside the outer singles boundary lines.
 * Per PRD: boundary lines other than the kitchen line on serve count as IN.
 */
export function isWithinOuterCourt(
  point: Vec2,
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS,
  epsilon = 0.02
): boolean {
  return (
    Math.abs(point.x) <= bounds.halfWidth + epsilon &&
    Math.abs(point.y) <= bounds.halfLength + epsilon
  );
}

/**
 * Feet touching the kitchen line count as being in the kitchen.
 */
export function isInKitchenOrOnLine(
  point: Vec2,
  bounds: CourtBounds = DEFAULT_COURT_BOUNDS,
  epsilon = 0.02
): boolean {
  return Math.abs(point.y) <= bounds.kitchenDepth + epsilon;
}

/**
 * Evaluates a serve landing point against diagonal placement, outer bounds,
 * and kitchen-line fault rules (kitchen line on serve is a fault; center line
 * and outer boundary lines are IN).
 */
export function evaluateServeLanding(params: {
  server: Side;
  serviceSide: ServiceSide;
  landingPoint: Vec2;
  crossedNet: boolean;
  bounds?: CourtBounds;
}): { legal: boolean; reason?: string } {
  const bounds = params.bounds ?? DEFAULT_COURT_BOUNDS;

  if (!params.crossedNet) {
    return { legal: false, reason: 'Serve failed to cross the net.' };
  }

  if (!isWithinOuterCourt(params.landingPoint, bounds)) {
    return { legal: false, reason: 'Serve landed out of bounds.' };
  }

  // Player serves from negative y toward positive y; CPU serves from positive y toward negative y.
  const landsOnReceiverHalf =
    params.server === 'player'
      ? params.landingPoint.y > 0
      : params.landingPoint.y < 0;

  if (!landsOnReceiverHalf) {
    return { legal: false, reason: 'Serve did not land in the opponent court.' };
  }

  // Kitchen line on serve is a fault (must be strictly past kitchenDepth).
  if (Math.abs(params.landingPoint.y) <= bounds.kitchenDepth + 0.02) {
    return {
      legal: false,
      reason: 'Serve fault: landed on or inside the non-volley zone (kitchen) line.',
    };
  }

  // Diagonal check with center line (x = 0) treated as IN:
  // Player serving from right (x >= 0, even score) targets left half (x <= 0).
  // Player serving from left (x <= 0, odd score) targets right half (x >= 0).
  const epsilonX = 0.02;
  if (params.server === 'player') {
    if (params.serviceSide === 'right' && params.landingPoint.x > epsilonX) {
      return {
        legal: false,
        reason: 'Serve fault: did not land in the diagonal service court.',
      };
    }
    if (params.serviceSide === 'left' && params.landingPoint.x < -epsilonX) {
      return {
        legal: false,
        reason: 'Serve fault: did not land in the diagonal service court.',
      };
    }
  } else {
    if (params.serviceSide === 'right' && params.landingPoint.x < -epsilonX) {
      return {
        legal: false,
        reason: 'Serve fault: did not land in the diagonal service court.',
      };
    }
    if (params.serviceSide === 'left' && params.landingPoint.x > epsilonX) {
      return {
        legal: false,
        reason: 'Serve fault: did not land in the diagonal service court.',
      };
    }
  }

  return { legal: true };
}

/**
 * Checks whether a volley is legal:
 * - Both opening bounces (serve bounce + return bounce) must have occurred.
 * - Hitter cannot be in the kitchen or touching the kitchen line when volleying.
 */
export function evaluateVolleyLegality(params: {
  opening: RallyOpeningState;
  hitterPosition: Vec2;
  bounds?: CourtBounds;
}): { legal: boolean; reason?: string } {
  const bounds = params.bounds ?? DEFAULT_COURT_BOUNDS;

  if (!params.opening.receiverLetServeBounce) {
    return {
      legal: false,
      reason: 'Fault: receiver must let the serve bounce before volleying.',
    };
  }

  if (!params.opening.serverLetReturnBounce) {
    return {
      legal: false,
      reason: 'Fault: server must let the return bounce before volleying.',
    };
  }

  if (isInKitchenOrOnLine(params.hitterPosition, bounds)) {
    return {
      legal: false,
      reason: 'Fault: volleyed while in or touching the kitchen line.',
    };
  }

  return { legal: true };
}

/**
 * Evaluates net cord and low-net rebound outcomes.
 * - Net cord that crosses and lands legally stays live (including serves).
 * - Low-net rebound that fails to land in the opponent's court loses the rally.
 */
export function evaluateNetOutcome(params: {
  crossedNet: boolean;
  landedInOpponentCourt: boolean;
  reboundedTowardHitterSide: boolean;
}): { rallyContinues: boolean; hitterLosesRally: boolean; reason: string } {
  if (params.reboundedTowardHitterSide || !params.landedInOpponentCourt) {
    return {
      rallyContinues: false,
      hitterLosesRally: true,
      reason: 'Net rebound failed to land in the opponent court — rally lost.',
    };
  }

  if (params.crossedNet && params.landedInOpponentCourt) {
    return {
      rallyContinues: true,
      hitterLosesRally: false,
      reason: 'Ball crossed and landed legally — play continues.',
    };
  }

  return {
    rallyContinues: false,
    hitterLosesRally: true,
    reason: 'Ball did not land legally in the opponent court — rally lost.',
  };
}

/** Net position along y in legacy/index.html coordinates. */
export const LEGACY_NET_Y = 6.72;

/** Converts a legacy/index.html court position into engine coordinates. */
export function fromLegacyCourt(point: Vec3): Vec3 {
  return { x: point.x, y: LEGACY_NET_Y - point.y, z: point.z };
}

/** Converts an engine court position into legacy/index.html coordinates. */
export function toLegacyCourt(point: Vec3): Vec3 {
  return { x: point.x, y: LEGACY_NET_Y - point.y, z: point.z };
}
