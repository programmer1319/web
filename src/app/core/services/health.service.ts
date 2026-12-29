import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import type { HealthResponse } from '@localshare/shared';
import { catchError, of } from 'rxjs';
import { NetworkService } from './network.service';

export type ServerConnectionState = 'checking' | 'online' | 'degraded' | 'offline';

@Injectable({ providedIn: 'root' })
export class HealthService {
  private readonly http = inject(HttpClient);
  private readonly networkService = inject(NetworkService);

  readonly state = signal<ServerConnectionState>('checking');
  readonly health = signal<HealthResponse | null>(null);
  readonly error = signal<string | null>(null);

  private monitorTimer: ReturnType<typeof setInterval> | null = null;

  startMonitoring(intervalMs = 20_000): void {
    if (this.monitorTimer) {
      return;
    }
    this.refresh();
    this.monitorTimer = setInterval(() => this.refresh(), intervalMs);
  }

  stopMonitoring(): void {
    if (this.monitorTimer) {
      clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
  }

  refresh(): void {
    this.error.set(null);

    this.http
      .get<HealthResponse>(`${this.networkService.getApiBase()}/health`)
      .pipe(
        catchError((err: unknown) => {
          this.state.set('offline');
          this.health.set(null);
          this.error.set(
            err instanceof Error ? err.message : 'Unable to reach LocalShare server',
          );
          return of(null);
        }),
      )
      .subscribe((res) => {
        if (!res) {
          return;
        }
        this.health.set(res);
        this.state.set(res.status === 'ok' ? 'online' : 'degraded');
      });
  }
}
