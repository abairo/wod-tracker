import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';
import type { StartOptions, Workout } from '../application/use-cases/workout.ts';
import type { WorkoutDefinition } from '../domain/model.ts';
import type { WorkoutCommand } from '../domain/session.ts';

interface WorkoutStoreDependencies {
  workout: Workout;
  definition: WorkoutDefinition;
  withLock: <T>(callback: () => T) => Promise<T>;
}

export function createWorkoutStore({ workout, definition, withLock }: WorkoutStoreDependencies) {
  return defineStore('workout', () => {
    const session = shallowRef(workout.session);
    const lastResult = shallowRef(workout.lastResult);
    const issue = ref(workout.issue);
    const dirty = ref(workout.dirty);
    const clockRegressed = ref(false);
    const now = ref(workout.readTime());
    const busy = ref(false);
    const active = computed(() => session.value?.status === 'countdown' || session.value?.status === 'running');
    const blocked = computed(() => issue.value === 'read' || issue.value === 'conflict');

    function refresh() {
      now.value = workout.readTime();
      session.value = workout.session;
      lastResult.value = workout.lastResult;
      issue.value = workout.issue;
      dirty.value = workout.dirty;
      clockRegressed.value = workout.clockRegressed;
    }

    async function execute(callback: () => void): Promise<boolean> {
      if (busy.value) return false;
      busy.value = true;
      const previous = workout.session;
      try {
        await withLock(callback);
        return workout.session !== previous;
      } catch {
        workout.markConflict();
        return false;
      } finally {
        refresh();
        busy.value = false;
      }
    }

    function tick() {
      refresh();
      if (session.value?.status === 'countdown' && now.value >= session.value.countdownEndsAt &&
        !clockRegressed.value && !blocked.value) {
        return execute(() => workout.dispatch({ type: 'tick' }));
      }
      return Promise.resolve(false);
    }

    return {
      session, lastResult, issue, dirty, busy, now, active, blocked, clockRegressed,
      recover: () => execute(() => workout.recover()),
      start: (strategy: string | null, options?: StartOptions) =>
        execute(() => workout.start(crypto.randomUUID(), definition, strategy, options)),
      dispatch: (command: WorkoutCommand) => execute(() => workout.dispatch(command)),
      retry: () => execute(() => workout.retry()),
      conflict: () => { workout.markConflict(); refresh(); },
      tick,
    };
  });
}

export type WorkoutStore = ReturnType<ReturnType<typeof createWorkoutStore>>;
