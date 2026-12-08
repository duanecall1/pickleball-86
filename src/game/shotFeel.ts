import { ContactQuality, ShotKind } from './audioAndHaptics';
import { CourtBounds, DEFAULT_COURT_BOUNDS, Vec2 } from './rules';
import { AssistancePresetId } from './sessionLifecycle';

export type BallSpinType = 'flat' | 'topspin' | 'slice';

export interface ShotFeelPlan {
  shotKind: ShotKind;
  contactQuality: ContactQuality;
  horizontalSpeedMps: number;
  loftArcMeters: number;
  spin: BallSpinType;
  targetPoint: Vec2;
  feelSummary: string;
}

export function buildPlayerReturnFeel(params: {
  preset: AssistancePresetId;
  shotKind: ShotKind;
  contactQuality: Exclude<ContactQuality, 'miss'>;
  baseSpeedMps: number;
  playerPosition: Vec2;
  swipeDirection: Vec2;
  machineSpin?: BallSpinType;
  bounds?: CourtBounds;
}): ShotFeelPlan {
  const bounds = params.bounds ?? DEFAULT_COURT_BOUNDS;
  const isDeepCourt = Math.abs(params.playerPosition.y) >= bounds.halfLength * 0.62;

  const netClearanceHelp =
    params.preset === 'friendly' ? 0.28 : params.preset === 'club' ? 0.14 : 0;

  const friendlyDeepPaceBoost =
    params.preset === 'friendly' && isDeepCourt && params.shotKind !== 'BLOCK'
      ? 1.15
      : 0;

  const horizontalSpeedMps = Number(
    Math.max(2.8, Math.min(10.5, params.baseSpeedMps + friendlyDeepPaceBoost)).toFixed(2)
  );

  const baseLoft =
    params.shotKind === 'BLOCK'
      ? 0.92
      : params.shotKind === 'SOFT'
        ? 1.05
        : params.shotKind === 'MEDIUM'
          ? 0.72
          : 0.54;

  const loftArcMeters = Number(
    (baseLoft + netClearanceHelp * (isDeepCourt ? 1.0 : 0.5)).toFixed(2)
  );

  const steerX = Math.max(
    -1,
    Math.min(1, params.swipeDirection.x * 1.15 - params.playerPosition.x * 0.18)
  );
  const maxHalfX = Math.max(0.5, bounds.halfWidth - 0.35);
  const targetX = Number((steerX * maxHalfX).toFixed(2));

  const depthFraction =
    params.shotKind === 'FIRM'
      ? 0.82
      : params.shotKind === 'MEDIUM'
        ? 0.64
        : 0.46;
  const usableDepth = Math.max(1.2, bounds.halfLength - bounds.kitchenDepth - 0.3);
  const signY = params.playerPosition.y < 0 ? 1 : -1;
  const targetY = Number(
    (signY * (bounds.kitchenDepth + usableDepth * depthFraction)).toFixed(2)
  );

  const spin: BallSpinType = params.machineSpin ?? 'flat';

  return {
    shotKind: params.shotKind,
    contactQuality: params.contactQuality,
    horizontalSpeedMps,
    loftArcMeters,
    spin,
    targetPoint: { x: targetX, y: targetY },
    feelSummary: `${params.shotKind} · ${params.contactQuality} · ${horizontalSpeedMps.toFixed(1)} m/s · loft ${loftArcMeters.toFixed(2)}m`,
  };
}
