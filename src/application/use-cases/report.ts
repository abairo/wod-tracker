import type { WorkoutSession } from '../../domain/model.ts';

export function buildReport(session: WorkoutSession) {
  const stages = session.stageResults.map((result) => {
    const definition = session.definitionSnapshot.stages.find(({ id }) => id === result.stageId);
    return {
      ...result,
      duration: (result.endedAt ?? result.startedAt) - result.startedAt,
      rounds: result.rounds.map((round) => ({
        ...round,
        duration: round.endedAt - round.startedAt,
        strategy: definition?.type === 'rounds'
          ? definition.strategies.find(({ id }) => id === round.strategyId)?.name ?? round.strategyId
          : round.strategyId,
      })),
    };
  });
  const rounds = stages.flatMap((stage) => stage.rounds);
  const durations = rounds.map(({ duration }) => duration);
  const plans = new Map<string, number>();
  for (const definition of session.definitionSnapshot.stages) {
    if (definition.type === 'rounds') {
      for (const plan of definition.strategies) plans.set(plan.name, 0);
    }
  }
  for (const { strategy } of rounds) plans.set(strategy, (plans.get(strategy) ?? 0) + 1);
  return {
    stages, rounds, plans,
    total: (session.endedAt ?? 0) - (session.startedAt ?? 0),
    average: durations.length ? durations.reduce((sum, duration) => sum + duration, 0) / durations.length : 0,
    fastest: durations.length ? Math.min(...durations) : 0,
    slowest: durations.length ? Math.max(...durations) : 0,
  };
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}

export function exportRounds(session: WorkoutSession): string {
  const rows = session.stageResults.flatMap(({ stageId, rounds }) => rounds.map((round) => [
    session.id, stageId, round.index, round.strategyId,
    new Date(round.startedAt).toISOString(), new Date(round.endedAt).toISOString(), round.endedAt - round.startedAt,
  ].map(csvCell).join(',')));
  return ['session_id,stage_id,round_index,strategy_id,started_at,ended_at,duration_ms', ...rows, ''].join('\r\n');
}
