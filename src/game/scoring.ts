export type Side = 'player' | 'cpu';
export type ServiceSide = 'right' | 'left';
export type MatchPhase = 'awaiting_serve' | 'in_rally' | 'game_over';

export interface SinglesScoreState {
  playerScore: number;
  cpuScore: number;
  server: Side;
  serviceSide: ServiceSide;
  phase: MatchPhase;
  winner: Side | null;
  lastCallout: string;
}

export function getServiceSideForScore(score: number): ServiceSide {
  return Math.abs(Math.trunc(score)) % 2 === 0 ? 'right' : 'left';
}

export function formatServerFirstCallout(state: SinglesScoreState): string {
  const serverScore =
    state.server === 'player' ? state.playerScore : state.cpuScore;
  const receiverScore =
    state.server === 'player' ? state.cpuScore : state.playerScore;
  const serverLabel = state.server === 'player' ? 'You' : 'CPU';
  return `${serverLabel} serving (${serverScore}–${receiverScore}, ${state.serviceSide})`;
}

export function createInitialSinglesScore(
  startingServer: Side = 'player'
): SinglesScoreState {
  const serviceSide = getServiceSideForScore(0);
  const base: SinglesScoreState = {
    playerScore: 0,
    cpuScore: 0,
    server: startingServer,
    serviceSide,
    phase: 'awaiting_serve',
    winner: null,
    lastCallout: '',
  };
  return {
    ...base,
    lastCallout: formatServerFirstCallout(base),
  };
}

export function resetSinglesGame(
  startingServer: Side = 'player'
): SinglesScoreState {
  return createInitialSinglesScore(startingServer);
}

export function beginSinglesServe(state: SinglesScoreState): SinglesScoreState {
  if (state.phase !== 'awaiting_serve') {
    return state;
  }
  return {
    ...state,
    phase: 'in_rally',
  };
}

/**
 * Resolves a rally outcome in computer singles:
 * - Only the server can score a point.
 * - If the receiver wins the rally, a side-out occurs and the server changes
 *   without adding points.
 * - Plays to 11 and must win by 2 (11–10 continues; 12–10 wins).
 */
export function resolveSinglesRallyOutcome(
  state: SinglesScoreState,
  rallyWinner: Side
): SinglesScoreState {
  if (state.phase === 'game_over') {
    return state;
  }

  // Receiver wins -> side-out (no point awarded)
  if (rallyWinner !== state.server) {
    const nextServer = state.server === 'player' ? 'cpu' : 'player';
    const nextServerScore =
      nextServer === 'player' ? state.playerScore : state.cpuScore;
    const nextSide = getServiceSideForScore(nextServerScore);
    const nextState: SinglesScoreState = {
      ...state,
      server: nextServer,
      serviceSide: nextSide,
      phase: 'awaiting_serve',
      lastCallout: '',
    };
    return {
      ...nextState,
      lastCallout: `Side-out · ${formatServerFirstCallout(nextState)}`,
    };
  }

  // Server wins -> server scores 1 point
  const nextPlayerScore =
    state.server === 'player' ? state.playerScore + 1 : state.playerScore;
  const nextCpuScore =
    state.server === 'cpu' ? state.cpuScore + 1 : state.cpuScore;

  const leaderScore = Math.max(nextPlayerScore, nextCpuScore);
  const trailerScore = Math.min(nextPlayerScore, nextCpuScore);
  const hasWon = leaderScore >= 11 && leaderScore - trailerScore >= 2;

  if (hasWon) {
    const winner: Side = nextPlayerScore > nextCpuScore ? 'player' : 'cpu';
    return {
      ...state,
      playerScore: nextPlayerScore,
      cpuScore: nextCpuScore,
      phase: 'game_over',
      winner,
      lastCallout:
        winner === 'player'
          ? `Game over — You win ${nextPlayerScore}–${nextCpuScore}`
          : `Game over — CPU wins ${nextCpuScore}–${nextPlayerScore}`,
    };
  }

  const nextServerScore =
    state.server === 'player' ? nextPlayerScore : nextCpuScore;
  const nextServiceSide = getServiceSideForScore(nextServerScore);
  const nextState: SinglesScoreState = {
    ...state,
    playerScore: nextPlayerScore,
    cpuScore: nextCpuScore,
    server: state.server,
    serviceSide: nextServiceSide,
    phase: 'awaiting_serve',
    lastCallout: '',
  };

  return {
    ...nextState,
    lastCallout: formatServerFirstCallout(nextState),
  };
}
