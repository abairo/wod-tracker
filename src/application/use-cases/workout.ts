import type { Clock, SessionRepository, WorkoutDefinition, WorkoutSession } from '../../domain/model.ts';
import { startSession, transition, type WorkoutCommand } from '../../domain/session.ts';

export class SessionConflict extends Error {}

export interface StartOptions {
  confirmed?: boolean;
  immediate?: boolean;
}

export class Workout {
  session: WorkoutSession | null = null;
  lastResult: WorkoutSession | null = null;
  issue: 'read' | 'write' | 'conflict' | null = null;
  dirty = false;
  clockRegressed = false;
  private latestTime = 0;

  private readonly clock: Clock;
  private readonly repository: SessionRepository;

  constructor(clock: Clock, repository: SessionRepository) {
    this.clock = clock;
    this.repository = repository;
  }

  get blocked(): boolean {
    return this.issue === 'read' || this.issue === 'conflict';
  }

  recover(): void {
    try {
      const active = this.repository.findActive();
      this.session = active;
      this.lastResult = this.repository.findLastResult();
      this.issue = null;
      this.latestTime = active?.updatedAt ?? 0;
      if (active && active.id === this.lastResult?.id) {
        this.session = null;
        this.dirty = true;
        this.retry();
      }
      this.dispatch({ type: 'tick' });
    } catch {
      this.issue = 'read';
    }
  }

  readTime(): number {
    const now = this.clock.now();
    if (this.session?.status === 'running' || this.session?.status === 'countdown') {
      this.clockRegressed = now < this.latestTime;
      this.latestTime = Math.max(this.latestTime, now);
      return this.latestTime;
    }
    this.clockRegressed = false;
    this.latestTime = now;
    return now;
  }

  start(id: string, definition: WorkoutDefinition, strategyId: string | null, { confirmed, immediate }: StartOptions = {}): void {
    if (this.blocked || (this.dirty && this.session?.status === 'completed') ||
      (this.session && this.session.status !== 'completed' && !confirmed)) return;
    const now = this.clock.now();
    this.session = startSession(id, definition, strategyId, now, immediate);
    this.latestTime = now;
    this.commit();
  }

  dispatch(command: WorkoutCommand): void {
    if (!this.session || this.blocked) return;
    const now = this.readTime();
    if (this.clockRegressed) return;
    const next = transition(this.session, command, now);
    if (next === this.session) return;
    this.session = next?.status === 'aborted' ? null : next;
    if (next?.status === 'completed') this.lastResult = next;
    this.commit();
  }

  retry(): void {
    if (!this.dirty || this.blocked) return;
    try {
      if (this.session?.status === 'completed') {
        this.repository.saveLastResult(this.session);
        this.repository.remove();
      } else if (this.session) {
        this.repository.save(this.session);
      } else {
        this.repository.remove();
      }
      this.issue = null;
      this.dirty = false;
    } catch (error) {
      this.issue = error instanceof SessionConflict ? 'conflict' : 'write';
    }
  }

  markConflict(): void {
    this.issue = 'conflict';
  }

  private commit(): void {
    this.dirty = true;
    this.retry();
  }
}
