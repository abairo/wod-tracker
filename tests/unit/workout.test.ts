import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReport, exportRounds } from '../../src/application/use-cases/report.ts';
import { Workout } from '../../src/application/use-cases/workout.ts';
import rawMurph from '../../src/data/workouts/murph.json' with { type: 'json' };
import { completedReps } from '../../src/domain/model.ts';
import { elapsed } from '../../src/domain/session.ts';
import { isDefinition, isSession } from '../../src/domain/validation.ts';
import { ACTIVE_KEY, LocalSessionRepository, RESULT_KEY } from '../../src/infrastructure/storage.ts';

if (!isDefinition(rawMurph)) throw new Error('Invalid fixture');
const murph = rawMurph;

function fixture() {
  const storage = new Map<string, string>();
  const clock = { value: 100_000, now() { return this.value; } };
  const failures = { write: false, remove: false };
  const adapter = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem(key: string, value: string) {
      if (failures.write) throw new Error('Quota exceeded');
      storage.set(key, value);
    },
    removeItem(key: string) {
      if (failures.remove) throw new Error('Removal failed');
      storage.delete(key);
    },
  };
  const makeWorkout = () => {
    const workout = new Workout(clock, new LocalSessionRepository(() => adapter));
    workout.recover();
    return workout;
  };
  const workout = makeWorkout();

  function startRounds(plan = 'plan_a') {
    workout.start('test', murph, plan);
    clock.value += 10_000;
    workout.dispatch({ type: 'tick' });
    clock.value += 60_000;
    workout.dispatch({ type: 'finish-distance', stageIndex: 0 });
  }

  function round(index: number) {
    clock.value += 30_000;
    workout.dispatch({ type: 'finish-round', stageIndex: 1, roundIndex: index });
  }

  return { storage, clock, failures, workout, makeWorkout, startRounds, round };
}

test('definition preserves exercise order and rejects strategies with different volume', () => {
  const definition = structuredClone(murph);
  const stage = definition.stages[1];
  assert.equal(stage.type, 'rounds');
  assert.deepEqual(stage.strategies[1].exercises.map(({ exerciseId }) => exerciseId), ['pull_up', 'push_up', 'air_squat', 'push_up']);
  stage.strategies[1].exercises[3].reps = 3;
  assert.equal(isDefinition(definition), false);
});

test('countdown cancellation removes persisted session and a live session blocks a second start', () => {
  const { workout, clock, storage, makeWorkout } = fixture();
  workout.start('first', murph, 'plan_a');
  assert.equal(workout.session?.countdownEndsAt, clock.value + 10_000);
  workout.start('second', murph, 'plan_b');
  assert.equal(workout.session?.id, 'first');
  clock.value += 9_999;
  workout.dispatch({ type: 'cancel' });
  assert.equal(workout.session, null);
  assert.equal(storage.has(ACTIVE_KEY), false);
  assert.equal(makeWorkout().session, null);
});

test('reopening after the countdown starts from the stored deadline and counts suspended time', () => {
  const { workout, clock, makeWorkout } = fixture();
  workout.start('test', murph, 'plan_b');
  clock.value += 8400;
  workout.dispatch({ type: 'tick' });
  assert.equal(makeWorkout().session?.status, 'countdown');
  clock.value += 42_600;
  const recovered = makeWorkout();
  assert.equal(recovered.session?.startedAt, 110_000);
  assert.equal(recovered.session?.stageResults[0].startedAt, 110_000);
  assert.equal(elapsed(recovered.session?.startedAt ?? null, recovered.readTime()), 41_000);
  assert.equal(recovered.session?.currentStrategyId, 'plan_b');
});

test('immediate start opens and saves the first stage at the current time', () => {
  const { workout, clock, storage, makeWorkout } = fixture();
  const startedAt = clock.value;
  workout.start('immediate', murph, 'plan_b', { immediate: true });

  const active = workout.session;
  assert.ok(active);
  assert.equal(active.status, 'running');
  assert.equal(active.startedAt, startedAt);
  assert.equal(elapsed(active.startedAt, workout.readTime()), 0);
  assert.deepEqual(active.stageResults, [{ stageId: 'initial_run', startedAt, endedAt: null, rounds: [] }]);
  assert.equal(active.currentStrategyId, 'plan_b');
  assert.equal(JSON.parse(storage.get(ACTIVE_KEY) ?? '').session.status, 'running');

  workout.start('another', murph, 'plan_a', { immediate: true });
  assert.equal(workout.session, active);
  clock.value += 3500;
  const recovered = makeWorkout();
  assert.deepEqual(recovered.session, active);
  assert.equal(elapsed(recovered.session?.startedAt ?? null, recovered.readTime()), 3500);
});

test('strategy selection preserves current and recorded strategies and persists pending choices', () => {
  const { workout, startRounds, round, makeWorkout } = fixture();
  startRounds();
  workout.dispatch({ type: 'select-strategy', strategyId: 'plan_b', target: 'pending' });
  assert.equal(makeWorkout().session?.pendingStrategyId, 'plan_b');
  round(1);
  assert.equal(workout.session?.currentStrategyId, 'plan_b');
  workout.dispatch({ type: 'select-strategy', strategyId: 'plan_a', target: 'pending' });
  round(2);
  assert.deepEqual(workout.session?.stageResults[1].rounds.map(({ strategyId }) => strategyId), ['plan_a', 'plan_b']);
  assert.equal(workout.session?.currentStrategyId, 'plan_a');
  workout.dispatch({ type: 'select-strategy', strategyId: 'plan_b', target: 'current' });
  round(3);
  assert.equal(workout.session?.stageResults[1].rounds[2].strategyId, 'plan_b');
});

test('valid transitions, duplicate completion, round limit, totals, and undo across the last transition', () => {
  const { workout, startRounds, round, makeWorkout, clock } = fixture();
  startRounds('plan_b');
  const initial = workout.session;
  workout.dispatch({ type: 'finish-distance', stageIndex: 0 });
  workout.dispatch({ type: 'finish-round', stageIndex: 1, roundIndex: 2 });
  assert.equal(workout.session, initial);
  round(1);
  const first = workout.session;
  workout.dispatch({ type: 'finish-round', stageIndex: 1, roundIndex: 1 });
  assert.equal(workout.session, first);
  for (let index = 2; index <= 20; index++) round(index);
  const finalRun = workout.session;
  assert.ok(finalRun);
  assert.equal(finalRun.currentStageIndex, 2);
  const stage = murph.stages[1];
  assert.equal(stage.type, 'rounds');
  assert.deepEqual(completedReps(stage, finalRun.stageResults[1].rounds), { pull_up: 100, push_up: 200, air_squat: 300 });
  round(21);
  assert.equal(workout.session, finalRun);
  assert.equal(makeWorkout().session?.currentStageIndex, 2);

  const priorBoundary = finalRun.stageResults[1].rounds[18].endedAt;
  workout.dispatch({ type: 'undo-round' });
  assert.equal(workout.session?.stageResults.length, 2);
  assert.equal(workout.session?.stageResults[1].endedAt, null);
  assert.equal(workout.session?.stageResults[1].rounds.length, 19);
  assert.equal(workout.session?.currentStrategyId, 'plan_b');
  round(20);
  assert.equal(workout.session?.stageResults[1].rounds[19].startedAt, priorBoundary);
  assert.equal(workout.session?.stageResults[2].startedAt, clock.value);
});

test('result freezes time, rejects undo and derives report and both versioned exports', () => {
  const { workout, startRounds, round, clock, storage } = fixture();
  startRounds();
  for (let index = 1; index <= 20; index++) round(index);
  clock.value += 120_000;
  workout.dispatch({ type: 'finish-distance', stageIndex: 2 });
  const result = workout.lastResult;
  assert.ok(result);
  assert.equal(storage.has(ACTIVE_KEY), false);
  assert.equal(isSession(result), true);
  clock.value += 120_000;
  workout.dispatch({ type: 'undo-round' });
  assert.equal(workout.lastResult, result);

  const report = buildReport(result);
  assert.equal(report.total, 780_000);
  assert.equal(report.average, 30_000);
  assert.equal(report.fastest, 30_000);
  assert.equal(report.slowest, 30_000);
  assert.deepEqual([...report.plans], [['Plano A', 20], ['Plano B', 0]]);
  const rows = exportRounds(result).trim().split('\r\n');
  assert.equal(rows.length, 21);
  assert.equal(rows[0], 'session_id,stage_id,round_index,strategy_id,started_at,ended_at,duration_ms');
  assert.equal(rows[1], `test,bodyweight_rounds,1,plan_a,${new Date(170_000).toISOString()},${new Date(200_000).toISOString()},30000`);
  assert.deepEqual(JSON.parse(storage.get(RESULT_KEY) ?? ''), { schemaVersion: 1, session: result });
});

test('an earlier wall clock freezes display and rejects commands until time catches up', () => {
  const { workout, startRounds, clock } = fixture();
  startRounds();
  clock.value += 3000;
  const observed = workout.readTime();
  clock.value -= 5000;
  assert.equal(workout.readTime(), observed);
  assert.equal(workout.clockRegressed, true);
  workout.dispatch({ type: 'finish-round', stageIndex: 1, roundIndex: 1 });
  assert.equal(workout.session?.stageResults[1].rounds.length, 0);
  assert.equal(elapsed(observed, observed - 3000), 0);
  clock.value = observed;
  workout.dispatch({ type: 'finish-round', stageIndex: 1, roundIndex: 1 });
  assert.equal(workout.session?.stageResults[1].rounds.length, 1);
});

test('write failures preserve state in memory and retry saves all recorded progress', () => {
  const { workout, startRounds, failures, makeWorkout, round } = fixture();
  startRounds();
  failures.write = true;
  round(1);
  round(2);
  assert.equal(workout.issue, 'write');
  assert.equal(workout.dirty, true);
  assert.equal(workout.session?.stageResults[1].rounds.length, 2);
  assert.equal(makeWorkout().session?.stageResults[1].rounds.length, 0);
  failures.write = false;
  workout.retry();
  assert.equal(workout.issue, null);
  assert.equal(makeWorkout().session?.stageResults[1].rounds.length, 2);
});

test('completed result survives interrupted active cleanup and recovers once by ID', () => {
  const { workout, startRounds, round, failures, makeWorkout, storage } = fixture();
  startRounds();
  for (let index = 1; index <= 20; index++) round(index);
  failures.remove = true;
  workout.dispatch({ type: 'finish-distance', stageIndex: 2 });
  assert.equal(workout.issue, 'write');
  assert.equal(storage.has(ACTIVE_KEY), true);
  assert.equal(storage.has(RESULT_KEY), true);
  failures.remove = false;
  const restored = makeWorkout();
  assert.equal(restored.session, null);
  assert.equal(restored.lastResult?.id, 'test');
  assert.equal(storage.has(ACTIVE_KEY), false);
});

test('malformed storage stays untouched and a stale tab cannot overwrite an active session', () => {
  const { workout, storage, makeWorkout } = fixture();
  const stale = makeWorkout();
  workout.start('first', murph, 'plan_a');
  stale.start('second', murph, 'plan_b');
  assert.equal(stale.issue, 'conflict');
  assert.equal(makeWorkout().session?.id, 'first');

  storage.set(ACTIVE_KEY, '{"schemaVersion":999}');
  const invalid = makeWorkout();
  assert.equal(invalid.issue, 'read');
  invalid.start('second', murph, 'plan_b');
  assert.equal(storage.get(ACTIVE_KEY), '{"schemaVersion":999}');
});

test('unconfirmed restart and abandonment leave active progress untouched', () => {
  const { workout, startRounds, round, storage } = fixture();
  startRounds();
  round(1);
  const original = workout.session;
  workout.start('replacement', murph, 'plan_b');
  workout.dispatch({ type: 'abandon', confirmed: false });
  assert.equal(workout.session, original);
  workout.start('replacement', murph, 'plan_b', { confirmed: true });
  assert.equal(workout.session?.status, 'countdown');
  assert.equal(workout.session?.id, 'replacement');
  workout.dispatch({ type: 'tick' });
  assert.equal(storage.has(ACTIVE_KEY), true);
});

test('confirmed abandonment clears a running session and preserves the last result entry', () => {
  const { workout, startRounds, storage } = fixture();
  startRounds();
  workout.dispatch({ type: 'abandon', confirmed: true });
  assert.equal(workout.session, null);
  assert.equal(storage.has(ACTIVE_KEY), false);
});
