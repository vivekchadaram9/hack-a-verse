import type { ProctoringEventType, ProctoringSeverity } from '@signalbench/contracts';
import { candidateApi } from './api';

export interface PendingProctoringEvent {
  event_type: ProctoringEventType;
  severity: ProctoringSeverity;
  payload: Record<string, unknown>;
  occurred_at: string;
}

/**
 * Best-effort proctoring telemetry batcher.
 * Guarantees that blocked or failing telemetry requests NEVER interrupt or crash the exam.
 */
export class ProctoringReporter {
  private queue: PendingProctoringEvent[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private jwt: string;

  constructor(jwt: string) {
    this.jwt = jwt;
  }

  public updateToken(jwt: string) {
    this.jwt = jwt;
  }

  public record(
    eventType: ProctoringEventType,
    severity: ProctoringSeverity = 'INFO',
    payload: Record<string, unknown> = {}
  ): void {
    this.queue.push({
      event_type: eventType,
      severity,
      payload,
      occurred_at: new Date().toISOString(),
    });

    if (this.queue.length >= 5) {
      void this.flush();
      return;
    }

    if (!this.timer) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush();
      }, 3000);
    }
  }

  public async flush(): Promise<void> {
    if (this.queue.length === 0) return;
    const batch = this.queue.splice(0, 25);
    try {
      await candidateApi.sendProctoringEvents(this.jwt, { events: batch });
    } catch {
      // Best-effort invariant: re-queue up to 50 events silently without ever throwing
      this.queue = [...batch, ...this.queue].slice(0, 50);
    }
  }

  public dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    void this.flush();
  }
}
