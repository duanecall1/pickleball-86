import {
  DoublesSeat,
  MatchFormat,
  MatchInviteContract,
  RatingFilter,
  RulesMode,
  StakeType,
  canJoinMatchByRating,
} from './multiplayerContracts';

export interface LobbySeat {
  seat: DoublesSeat;
  label: 'Bottom-Left' | 'Bottom-Right' | 'Top-Left' | 'Top-Right';
  occupantId: string | null;
  isBot: boolean;
  rating: number | null;
  ready: boolean;
}

export interface MatchLobbyState {
  contract: MatchInviteContract;
  seats: Record<DoublesSeat, LobbySeat>;
  status: 'WAITING' | 'READY_TO_START';
}

export function createMatchLobby(params: {
  inviteCode: string;
  hostId: string;
  hostRating?: number;
  format?: MatchFormat;
  mode?: RulesMode;
  ratingFilter?: RatingFilter;
  stakeType?: StakeType;
  tokenCost?: number;
}): MatchLobbyState {
  const format = params.format ?? '1V1';
  const hostRating = params.hostRating ?? 3.0;
  const contract: MatchInviteContract = {
    inviteCode: params.inviteCode,
    format,
    mode: params.mode ?? 'HANDICAP',
    ratingFilter: params.ratingFilter ?? 'OPEN',
    stakeType: params.stakeType ?? 'SPLIT',
    tokenCost: Math.max(0, params.tokenCost ?? 1),
    hostRating,
  };

  return {
    contract,
    status: 'WAITING',
    seats: {
      0: {
        seat: 0,
        label: 'Bottom-Left',
        occupantId: params.hostId,
        isBot: false,
        rating: hostRating,
        ready: true,
      },
      1: {
        seat: 1,
        label: 'Bottom-Right',
        occupantId: null,
        isBot: false,
        rating: null,
        ready: false,
      },
      2: {
        seat: 2,
        label: 'Top-Left',
        occupantId: null,
        isBot: false,
        rating: null,
        ready: false,
      },
      3: {
        seat: 3,
        label: 'Top-Right',
        occupantId: null,
        isBot: false,
        rating: null,
        ready: false,
      },
    },
  };
}

export function claimLobbySeat(
  lobby: MatchLobbyState,
  seat: DoublesSeat,
  playerId: string,
  playerRating: number
): { ok: boolean; reason?: string; lobby: MatchLobbyState } {
  const activeSeats: DoublesSeat[] =
    lobby.contract.format === '1V1' ? [0, 2] : [0, 1, 2, 3];

  if (!activeSeats.includes(seat)) {
    return { ok: false, reason: 'Seat is not active for this match format.', lobby };
  }

  if (!canJoinMatchByRating(lobby.contract, playerRating)) {
    return {
      ok: false,
      reason: 'Player rating is outside the ±0.5 match rating filter.',
      lobby,
    };
  }

  const target = lobby.seats[seat];
  if (target.occupantId && !target.isBot) {
    return { ok: false, reason: 'Seat is already occupied by a player.', lobby };
  }

  const nextSeats: Record<DoublesSeat, LobbySeat> = {
    ...lobby.seats,
    [seat]: {
      ...target,
      occupantId: playerId,
      isBot: false,
      rating: playerRating,
      ready: true,
    },
  };

  return {
    ok: true,
    lobby: {
      ...lobby,
      seats: nextSeats,
    },
  };
}

export function fillRemainingLobbySeatsWithBots(
  lobby: MatchLobbyState
): MatchLobbyState {
  const activeSeats: DoublesSeat[] =
    lobby.contract.format === '1V1' ? [0, 2] : [0, 1, 2, 3];
  const botRating = lobby.contract.hostRating;
  const nextSeats: Record<DoublesSeat, LobbySeat> = { ...lobby.seats };

  for (const s of activeSeats) {
    if (!nextSeats[s].occupantId) {
      nextSeats[s] = {
        ...nextSeats[s],
        occupantId: `BOT_${s}`,
        isBot: true,
        rating: botRating,
        ready: true,
      };
    }
  }

  return {
    ...lobby,
    seats: nextSeats,
    status: 'READY_TO_START',
  };
}
