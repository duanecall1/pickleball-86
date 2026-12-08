export type DoublesSeat = 0 | 1 | 2 | 3;
export type MatchFormat = '1V1' | '2V2';
export type RulesMode = 'HANDICAP' | 'SCRATCH';
export type StakeType = 'SPLIT' | 'HOST_COVERS' | 'LOSER_PAYS' | 'POT';
export type RatingFilter = 'OPEN' | 'WITHIN_0_5';

export const RESTRICTED_SKILL_GAMING_STATES = [
  'AZ',
  'AR',
  'CT',
  'DE',
  'LA',
  'MT',
  'SC',
  'SD',
  'TN',
] as const;

export interface MatchInviteContract {
  inviteCode: string;
  format: MatchFormat;
  mode: RulesMode;
  ratingFilter: RatingFilter;
  stakeType: StakeType;
  tokenCost: number;
  hostRating: number;
}

export interface HandicapTuning {
  sweetSpotScale: number;
  courtMagnetism: number;
  incomingSpeedScale: number;
}

export function canJoinMatchByRating(
  contract: MatchInviteContract,
  challengerRating: number
): boolean {
  if (contract.ratingFilter === 'OPEN') {
    return true;
  }
  return Math.abs(challengerRating - contract.hostRating) <= 0.5;
}

export function isRestrictedTournamentState(stateCode: string): boolean {
  return (RESTRICTED_SKILL_GAMING_STATES as readonly string[]).includes(
    stateCode.trim().toUpperCase()
  );
}

export function calculateHandicapTuning(
  mode: RulesMode,
  playerRating: number,
  opponentRating: number
): HandicapTuning {
  if (mode === 'SCRATCH') {
    return {
      sweetSpotScale: 1.0,
      courtMagnetism: 0.0,
      incomingSpeedScale: 1.0,
    };
  }

  const p = Math.max(2.0, Math.min(5.5, playerRating));
  const o = Math.max(2.0, Math.min(5.5, opponentRating));
  const gap = Math.max(0, o - p);
  const t = Math.min(1, gap / 1.5);

  return {
    sweetSpotScale: Number((1.0 + t * 0.8).toFixed(2)),
    courtMagnetism: Number((t * 0.5).toFixed(2)),
    incomingSpeedScale: Number((1.0 - t * 0.25).toFixed(2)),
  };
}
