import { exerciseTotals, type Strategy, type WorkoutDefinition, type WorkoutSession, type WorkoutStage } from './model.ts';

type Fields = Record<string, unknown>;

function record(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function integer(value: unknown, minimum = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}

function timestamp(value: unknown): value is number {
  return integer(value) && value <= 8_640_000_000_000_000;
}

function unique(values: { id: string }[]): boolean {
  return new Set(values.map(({ id }) => id)).size === values.length;
}

function strategy(value: unknown): value is Strategy {
  return record(value) && text(value.id) && text(value.name) &&
    Array.isArray(value.exercises) && value.exercises.length > 0 &&
    value.exercises.every((item: unknown) => record(item) && text(item.exerciseId) && integer(item.reps, 1));
}

function stage(value: unknown): value is WorkoutStage {
  if (!record(value) || !text(value.id)) return false;
  if (value.type === 'distance') return text(value.exerciseId) && integer(value.distanceMeters, 1);
  if (value.type !== 'rounds' || !integer(value.targetRounds, 1) || !Array.isArray(value.strategies) ||
    !value.strategies.length || !value.strategies.every(strategy) || !unique(value.strategies) ||
    !value.strategies.some(({ id }) => id === value.defaultStrategyId)) return false;

  const volume = (plan: Strategy) => JSON.stringify(Object.entries(exerciseTotals(plan)).sort());
  return value.strategies.every((plan, _, plans) => volume(plan) === volume(plans[0]));
}

export function isDefinition(value: unknown): value is WorkoutDefinition {
  return record(value) && text(value.id) && text(value.name) && value.type === 'for_time' &&
    integer(value.version, 1) && Array.isArray(value.stages) && value.stages.length > 0 &&
    value.stages.every(stage) && unique(value.stages);
}

export function isSession(value: unknown): value is WorkoutSession {
  if (!record(value) || !text(value.id) || !isDefinition(value.definitionSnapshot) ||
    !timestamp(value.countdownEndsAt) || !timestamp(value.updatedAt) ||
    !integer(value.currentStageIndex) || !Array.isArray(value.stageResults)) return false;

  const { definitionSnapshot, currentStageIndex, stageResults, status, updatedAt } = value;
  const currentStage = definitionSnapshot.stages[currentStageIndex];
  if (!currentStage) return false;
  const strategyStage = definitionSnapshot.stages.slice(currentStageIndex).find((item) => item.type === 'rounds');
  const validStrategy = (id: unknown) => strategyStage?.strategies.some((plan) => plan.id === id) ?? id === null;
  if (status === 'completed' ? value.currentStrategyId !== null : !validStrategy(value.currentStrategyId)) return false;
  if (value.pendingStrategyId !== null && (currentStage.type !== 'rounds' || !validStrategy(value.pendingStrategyId))) return false;

  if (status === 'countdown') {
    return currentStageIndex === 0 && stageResults.length === 0 && value.startedAt === null && value.endedAt === null &&
      value.pendingStrategyId === null && value.countdownEndsAt - updatedAt === 10_000;
  }
  if (status !== 'running' && status !== 'completed' && status !== 'aborted') return false;
  if (value.startedAt !== value.countdownEndsAt || stageResults.length !== currentStageIndex + 1) return false;
  const completed = status === 'completed';
  if (completed && currentStageIndex !== definitionSnapshot.stages.length - 1) return false;

  let expectedStart = value.countdownEndsAt;
  for (const [index, entry] of stageResults.entries()) {
    const definition = definitionSnapshot.stages[index];
    const closed = index < currentStageIndex || completed;
    if (!record(entry) || entry.stageId !== definition.id || entry.startedAt !== expectedStart ||
      !Array.isArray(entry.rounds) || (closed ? !timestamp(entry.endedAt) : entry.endedAt !== null)) return false;
    let boundary = expectedStart;
    if (definition.type === 'distance' && entry.rounds.length !== 0) return false;
    if (definition.type === 'rounds') {
      if (closed ? entry.rounds.length !== definition.targetRounds : entry.rounds.length >= definition.targetRounds) return false;
      for (const [roundIndex, round] of entry.rounds.entries()) {
        if (!record(round) || round.index !== roundIndex + 1 || round.startedAt !== boundary ||
          !timestamp(round.endedAt) || round.endedAt < boundary ||
          !definition.strategies.some(({ id }) => id === round.strategyId)) return false;
        boundary = round.endedAt;
      }
      if (closed && entry.endedAt !== boundary) return false;
    }
    if (boundary > updatedAt) return false;
    if (timestamp(entry.endedAt)) {
      if (entry.endedAt < boundary || entry.endedAt > updatedAt) return false;
      expectedStart = entry.endedAt;
    }
  }
  if (completed) return value.endedAt === expectedStart && updatedAt === expectedStart;
  return status === 'running' ? value.endedAt === null : value.endedAt === updatedAt;
}
