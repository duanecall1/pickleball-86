import { Side, ServiceSide } from './scoring';

export interface CourtBounds {
  halfWidth: number;
  halfLength: number;
  kitchenDepth: number;
  netHeight: number;
}

export const DEFAULT_COURT_BOUNDS: CourtBounds = {
  halfWidth: 3.05,
  halfLength: 6.7,
  kitchenDepth: 2.13,
  netHeight: 0.91,
};

export interface Vec2 {
  x: number;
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
    Math.abs(point.z) <= bounds.halfLength + epsilon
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
  return Math.abs(point.z) <= bounds.kitchenDepth + epsilon;
}

/**
 * Evaluates a serve landing point against diagonal placement, outer bounds,
 * and kitchen-line fault rules (kitchen line on serve is a fault).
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

  // Player serves from +z toward -z; CPU serves from -z toward +z.
  const landsOnReceiverHalf =
    params.server === 'player'
      ? params.landingPoint.z < 0
      : params.landingPoint.z > 0;

  if (!landsOnReceiverHalf) {
    return { legal: false, reason: 'Serve did not land in the opponent court.' };
  }

  // Kitchen line on serve is a fault (must be strictly past kitchenDepth).
  if (Math.abs(params.landingPoint.z) <= bounds.kitchenDepth + 0.02) {
    return {
      legal: false,
      reason: 'Serve fault: landed on or inside the non-volley zone (kitchen) line.',
    };
  }

  // Diagonal check: right/even serves crosscourt; left/odd serves crosscourt.
  const expectedTargetSignX =
    params.server === 'player'
      ? params.serviceSide === 'right'
        ? -1
        : 1
      : params.serviceSide === 'right'
        ? 1
        : -1;

  const actualSignX = params.landingPoint.x >= 0 ? 1 : -1;
  if (actualSignX !== expectedTargetSignX) {
    return {
      legal: false,
      reason: 'Serve fault: did not land in the diagonal service court.',
    };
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
