import { SessionConflict } from '../application/use-cases/workout.ts';
import type { SessionRepository, WorkoutSession } from '../domain/model.ts';
import { isSession } from '../domain/validation.ts';

export const ACTIVE_KEY = 'wod-tracker:active-session';
export const RESULT_KEY = 'wod-tracker:last-result';
export const SETTINGS_KEY = 'wod-tracker:settings';

export function sessionEnvelope(session: WorkoutSession): string {
  return JSON.stringify({ schemaVersion: 1, session }, null, 2);
}

function readSession(raw: string | null, completed: boolean): WorkoutSession | null {
  if (raw === null) return null;
  const data: unknown = JSON.parse(raw);
  if (!data || typeof data !== 'object' || !('schemaVersion' in data) || data.schemaVersion !== 1 ||
    !('session' in data) || !isSession(data.session) ||
    (completed ? data.session.status !== 'completed' : !['countdown', 'running'].includes(data.session.status))) {
    throw new Error('Invalid saved session');
  }
  return data.session;
}

export class LocalSessionRepository implements SessionRepository {
  private active: string | null = null;
  private result: string | null = null;

  private readonly storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

  constructor(storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {
    this.storage = storage;
  }

  findActive(): WorkoutSession | null {
    this.active = this.storage().getItem(ACTIVE_KEY);
    return readSession(this.active, false);
  }

  findLastResult(): WorkoutSession | null {
    this.result = this.storage().getItem(RESULT_KEY);
    return readSession(this.result, true);
  }

  save(session: WorkoutSession): void {
    this.assertUnchanged();
    const raw = sessionEnvelope(session);
    this.storage().setItem(ACTIVE_KEY, raw);
    this.active = raw;
  }

  saveLastResult(session: WorkoutSession): void {
    this.assertUnchanged();
    const raw = sessionEnvelope(session);
    this.storage().setItem(RESULT_KEY, raw);
    this.result = raw;
  }

  remove(): void {
    this.assertUnchanged();
    this.storage().removeItem(ACTIVE_KEY);
    this.active = null;
  }

  isUnchanged(): boolean {
    const storage = this.storage();
    return storage.getItem(ACTIVE_KEY) === this.active && storage.getItem(RESULT_KEY) === this.result;
  }

  private assertUnchanged(): void {
    if (!this.isUnchanged()) throw new SessionConflict('Session changed in another tab');
  }
}

export function withWorkoutLock<T>(callback: () => T | Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request('wod-tracker:session', callback) : Promise.resolve(callback());
}
