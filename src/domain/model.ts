export interface ExercisePrescription {
  exerciseId: string;
  reps: number;
}

export interface Strategy {
  id: string;
  name: string;
  exercises: ExercisePrescription[];
}

export interface DistanceStage {
  id: string;
  type: 'distance';
  exerciseId: string;
  distanceMeters: number;
}

export interface RoundsStage {
  id: string;
  type: 'rounds';
  targetRounds: number;
  defaultStrategyId: string;
  strategies: Strategy[];
}

export type WorkoutStage = DistanceStage | RoundsStage;

export interface WorkoutDefinition {
  id: string;
  name: string;
  version: number;
  type: 'for_time';
  stages: WorkoutStage[];
}

export interface RoundResult {
  index: number;
  strategyId: string;
  startedAt: number;
  endedAt: number;
}

export interface StageResult {
  stageId: string;
  startedAt: number;
  endedAt: number | null;
  rounds: RoundResult[];
}

export interface WorkoutSession {
  id: string;
  definitionSnapshot: WorkoutDefinition;
  status: 'countdown' | 'running' | 'completed' | 'aborted';
  countdownEndsAt: number;
  startedAt: number | null;
  endedAt: number | null;
  updatedAt: number;
  currentStageIndex: number;
  stageResults: StageResult[];
  currentStrategyId: string | null;
  pendingStrategyId: string | null;
}

export interface Clock {
  now(): number;
}

export interface SessionRepository {
  findActive(): WorkoutSession | null;
  findLastResult(): WorkoutSession | null;
  save(session: WorkoutSession): void;
  saveLastResult(session: WorkoutSession): void;
  remove(): void;
}

export function exerciseTotals(strategy: Strategy): Record<string, number> {
  const totals = new Map<string, number>();
  for (const exercise of strategy.exercises) {
    totals.set(exercise.exerciseId, (totals.get(exercise.exerciseId) ?? 0) + exercise.reps);
  }
  return Object.fromEntries(totals);
}

export function completedReps(stage: RoundsStage, rounds: RoundResult[]): Record<string, number> {
  const totals = new Map<string, number>();
  for (const round of rounds) {
    const strategy = stage.strategies.find(({ id }) => id === round.strategyId);
    if (!strategy) throw new Error('Invalid recorded strategy');
    for (const [id, reps] of Object.entries(exerciseTotals(strategy))) {
      totals.set(id, (totals.get(id) ?? 0) + reps);
    }
  }
  return Object.fromEntries(totals);
}
