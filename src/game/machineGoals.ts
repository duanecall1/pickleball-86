export type MachinePracticeGoal = 'none' | 'five_returns' | 'three_targets';

export interface MachineGoalProgressState {
  activeGoal: MachinePracticeGoal;
  inCourtReturns: number;
  targetHits: number;
  currentStreak: number;
  bestStreak: number;
  goalTargetCount: number | null;
  goalCompleted: boolean;
  statusText: string;
}

export function getGoalTargetCount(goal: MachinePracticeGoal): number | null {
  if (goal === 'five_returns') {
    return 5;
  }
  if (goal === 'three_targets') {
    return 3;
  }
  return null;
}

function buildGoalStatusText(
  goal: MachinePracticeGoal,
  currentMetric: number,
  streak: number,
  targetCount: number | null,
  completed: boolean
): string {
  if (goal === 'none' || targetCount === null) {
    return `Free practice · Streak ${streak}`;
  }
  const label = goal === 'three_targets' ? '3 targets' : '5 returns';
  if (completed) {
    return `Goal complete (${label}): ${currentMetric}/${targetCount} · Streak ${streak}`;
  }
  return `Goal (${label}): ${currentMetric}/${targetCount} · Streak ${streak}`;
}

export function createInitialMachineGoalProgress(
  activeGoal: MachinePracticeGoal = 'five_returns'
): MachineGoalProgressState {
  const goalTargetCount = getGoalTargetCount(activeGoal);
  return {
    activeGoal,
    inCourtReturns: 0,
    targetHits: 0,
    currentStreak: 0,
    bestStreak: 0,
    goalTargetCount,
    goalCompleted: false,
    statusText: buildGoalStatusText(activeGoal, 0, 0, goalTargetCount, false),
  };
}

export function selectMachineGoal(
  goal: MachinePracticeGoal
): MachineGoalProgressState {
  return createInitialMachineGoalProgress(goal);
}

/**
 * Records a ball machine return attempt:
 * - Landing in the opposite half increments `inCourtReturns` and `currentStreak`.
 * - Missing the opposite half resets `currentStreak` to 0.
 * - Landing in a bright target zone increments `targetHits`.
 */
export function recordMachineGoalAttempt(
  state: MachineGoalProgressState,
  params: {
    landedInOppositeHalf: boolean;
    hitTargetZone: boolean;
  }
): MachineGoalProgressState {
  const nextInCourtReturns = params.landedInOppositeHalf
    ? state.inCourtReturns + 1
    : state.inCourtReturns;

  const nextTargetHits = params.hitTargetZone
    ? state.targetHits + 1
    : state.targetHits;

  const nextCurrentStreak = params.landedInOppositeHalf
    ? state.currentStreak + 1
    : 0;

  const nextBestStreak = Math.max(state.bestStreak, nextCurrentStreak);

  const currentMetric =
    state.activeGoal === 'three_targets' ? nextTargetHits : nextInCourtReturns;

  const goalCompleted =
    state.goalTargetCount !== null && currentMetric >= state.goalTargetCount;

  return {
    ...state,
    inCourtReturns: nextInCourtReturns,
    targetHits: nextTargetHits,
    currentStreak: nextCurrentStreak,
    bestStreak: nextBestStreak,
    goalCompleted,
    statusText: buildGoalStatusText(
      state.activeGoal,
      currentMetric,
      nextCurrentStreak,
      state.goalTargetCount,
      goalCompleted
    ),
  };
}
