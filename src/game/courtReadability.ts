import { ContactQuality, ShotKind } from './audioAndHaptics';
import { Vec2, Vec3 } from './rules';
import { AssistancePresetId } from './sessionLifecycle';

export interface MissedSwingNote {
  reasonCategory: 'height_or_reach' | 'no_contact';
  detail: string;
}

export interface CourtReadabilitySnapshot {
  preset: AssistancePresetId;
  heightAssistanceMode: 'assisted_visible' | 'limited_assisted' | 'fixed_neutral';
  paddleHeightMeters: number;
  predictedFirstBounce: Vec2 | null;
  lastActualLanding: Vec2 | null;
  ballHeightMeters: number | null;
  reachAlignmentSummary: string;
  missNote: MissedSwingNote | null;
}

export function buildCourtReadabilitySnapshot(params: {
  preset: AssistancePresetId;
  guidesEnabled: boolean;
  neutralPaddleHeightMeters: number;
  contactRadiusMeters: number;
  ballPosition: Vec3 | null;
  distanceToBallMeters: number;
  predictedFirstBounce: Vec2 | null;
  lastActualLanding: Vec2 | null;
  lastContactQuality: ContactQuality | null;
  lastShotKind: ShotKind | null;
}): CourtReadabilitySnapshot {
  const heightAssistanceMode =
    params.preset === 'friendly'
      ? 'assisted_visible'
      : params.preset === 'club'
        ? 'limited_assisted'
        : 'fixed_neutral';

  const ballZ = params.ballPosition ? params.ballPosition.z : null;
  const heightFactor =
    params.preset === 'friendly' ? 0.65 : params.preset === 'club' ? 0.25 : 0;

  const paddleHeightMeters =
    params.preset === 'competitive' || ballZ === null
      ? params.neutralPaddleHeightMeters
      : Number(
          (
            params.neutralPaddleHeightMeters +
            (ballZ - params.neutralPaddleHeightMeters) * heightFactor
          ).toFixed(2)
        );

  const inReach = params.distanceToBallMeters <= params.contactRadiusMeters;
  const reachAlignmentSummary = inReach
    ? `In reach (${params.distanceToBallMeters.toFixed(2)}m / ${params.contactRadiusMeters.toFixed(2)}m zone)`
    : `Outside zone (${params.distanceToBallMeters.toFixed(2)}m away — move feet or reach)`;

  let missNote: MissedSwingNote | null = null;
  if (params.lastContactQuality === 'miss' && ballZ !== null) {
    if (!inReach) {
      missNote = {
        reasonCategory: 'height_or_reach',
        detail: `Ball was ${params.distanceToBallMeters.toFixed(2)}m away (outside ${params.contactRadiusMeters.toFixed(2)}m reach).`,
      };
    } else if (Math.abs(ballZ - paddleHeightMeters) > 0.35) {
      missNote = {
        reasonCategory: 'height_or_reach',
        detail: `Ball height (${ballZ.toFixed(2)}m) differed from paddle height (${paddleHeightMeters.toFixed(2)}m).`,
      };
    } else {
      missNote = {
        reasonCategory: 'no_contact',
        detail: 'Swing did not connect with the ball.',
      };
    }
  }

  return {
    preset: params.preset,
    heightAssistanceMode,
    paddleHeightMeters,
    predictedFirstBounce: params.guidesEnabled ? params.predictedFirstBounce : null,
    lastActualLanding: params.guidesEnabled ? params.lastActualLanding : null,
    ballHeightMeters: ballZ,
    reachAlignmentSummary,
    missNote,
  };
}
