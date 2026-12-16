import type { StageResult, WorkoutDefinition, WorkoutSession } from './model.ts';
import { isDefinition } from './validation.ts';

export type WorkoutCommand =
  | { type: 'tick' }
  | { type: 'cancel' }
  | { type: 'finish-distance'; stageIndex: number }
  | { type: 'finish-round'; stageIndex: number; roundIndex: number }
  | { type: 'undo-round' }
  | { type: 'select-strategy'; strategyId: string; target: 'current' | 'pending' }
  | { type: 'abandon'; confirmed: boolean };

function beginStage(stageId: string, startedAt: number): StageResult {
  return { stageId, startedAt, endedAt: null, rounds: [] };
}

function beginWorkout(session: WorkoutSession): WorkoutSession {
  const startedAt = session.countdownEndsAt;
  return {
    ...session, status: 'running', startedAt, updatedAt: startedAt,
    stageResults: [beginStage(session.definitionSnapshot.stages[0].id, startedAt)],
  };
}

export function startSession(id: string, definition: WorkoutDefinition, strategyId: string | null, now: number, immediate = false): WorkoutSession {
  if (!isDefinition(definition)) throw new Error('Invalid workout definition');
  const rounds = definition.stages.find((stage) => stage.type === 'rounds');
  if (rounds ? !rounds.strategies.some((item) => item.id === strategyId) : strategyId !== null) {
    throw new Error('Invalid initial strategy');
  }
  const session: WorkoutSession = {
    id, definitionSnapshot: structuredClone(definition), status: 'countdown', countdownEndsAt: immediate ? now : now + 10_000,
    startedAt: null, endedAt: null, updatedAt: now, currentStageIndex: 0, stageResults: [],
    currentStrategyId: strategyId, pendingStrategyId: null,
  };
  return immediate ? beginWorkout(session) : session;
}

function closeStage(session: WorkoutSession, result: StageResult, now: number): WorkoutSession {
  const stageResults = [...session.stageResults.slice(0, -1), { ...result, endedAt: now }];
  const next = session.definitionSnapshot.stages[session.currentStageIndex + 1];
  if (!next) {
    return { ...session, status: 'completed', endedAt: now, updatedAt: now, stageResults, currentStrategyId: null, pendingStrategyId: null };
  }
  const nextRounds = session.definitionSnapshot.stages.slice(session.currentStageIndex + 1).find((stage) => stage.type === 'rounds');
  const keepSelected = session.definitionSnapshot.stages[session.currentStageIndex].type === 'distance' &&
    nextRounds?.strategies.some(({ id }) => id === session.currentStrategyId);
  const currentStrategyId = keepSelected ? session.currentStrategyId : nextRounds?.defaultStrategyId ?? null;
  return {
    ...session, currentStageIndex: session.currentStageIndex + 1, updatedAt: now, currentStrategyId,
    pendingStrategyId: null, stageResults: [...stageResults, beginStage(next.id, now)],
  };
}

export function transition(session: WorkoutSession, command: WorkoutCommand, now: number): WorkoutSession | null {
  if (now < session.updatedAt) return session;
  if (session.status === 'countdown') {
    if (now < session.countdownEndsAt) return command.type === 'cancel' ? null : session;
    return beginWorkout(session);
  }
  if (session.status !== 'running') return session;
  const index = session.currentStageIndex;
  const stage = session.definitionSnapshot.stages[index];
  const result = session.stageResults[index];

  switch (command.type) {
    case 'finish-distance':
      return stage.type === 'distance' && command.stageIndex === index ? closeStage(session, result, now) : session;
    case 'select-strategy':
      if (stage.type !== 'rounds' || !stage.strategies.some(({ id }) => id === command.strategyId)) return session;
      if (command.target === 'pending') {
        if (result.rounds.length + 1 >= stage.targetRounds) return session;
        return { ...session, updatedAt: now, pendingStrategyId: command.strategyId };
      }
      return { ...session, updatedAt: now, currentStrategyId: command.strategyId };
    case 'finish-round': {
      const roundIndex = result.rounds.length + 1;
      if (stage.type !== 'rounds' || command.stageIndex !== index || command.roundIndex !== roundIndex ||
        roundIndex > stage.targetRounds || !session.currentStrategyId) return session;
      const round = {
        index: roundIndex, strategyId: session.currentStrategyId,
        startedAt: result.rounds.at(-1)?.endedAt ?? result.startedAt, endedAt: now,
      };
      const updatedResult = { ...result, rounds: [...result.rounds, round] };
      if (roundIndex === stage.targetRounds) return closeStage(session, updatedResult, now);
      return {
        ...session, updatedAt: now, currentStrategyId: session.pendingStrategyId ?? session.currentStrategyId,
        pendingStrategyId: null, stageResults: [...session.stageResults.slice(0, -1), updatedResult],
      };
    }
    case 'undo-round': {
      const roundsIndex = stage.type === 'rounds' ? index : index - 1;
      const previous = session.stageResults[roundsIndex];
      const removed = previous?.rounds.at(-1);
      if (!removed || session.definitionSnapshot.stages[roundsIndex]?.type !== 'rounds') return session;
      return {
        ...session, updatedAt: now, currentStageIndex: roundsIndex, currentStrategyId: removed.strategyId,
        pendingStrategyId: null,
        stageResults: [...session.stageResults.slice(0, roundsIndex), { ...previous, endedAt: null, rounds: previous.rounds.slice(0, -1) }],
      };
    }
    case 'abandon':
      return command.confirmed ? { ...session, status: 'aborted', updatedAt: now, endedAt: now } : session;
    default:
      return session;
  }
}

export function elapsed(startedAt: number | null, now: number): number {
  return startedAt === null ? 0 : Math.max(0, now - startedAt);
}
