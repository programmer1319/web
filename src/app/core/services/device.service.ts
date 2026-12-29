import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import type {
  DeviceDto,
  DeviceHeartbeatResponse,
  UpdateDeviceRequest,
} from '@localshare/shared';
import { catchError, of } from 'rxjs';
import { AuthService } from './auth.service';
import { NetworkService } from './network.service';

@Injectable({ providedIn: 'root' })
export class DeviceService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly networkService = inject(NetworkService);
  private readonly authService = inject(AuthService);

  readonly devices = signal<DeviceDto[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  startHeartbeat(): void {
    if (this.heartbeatTimer) {
      return;
    }
    this.sendHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.authService.isAuthenticated()) {
        this.sendHeartbeat();
      }
    }, 30_000);
  }

  stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  ngOnDestroy(): void {
    this.stopHeartbeat();
  }

  sendHeartbeat(): void {
    if (!this.authService.token()) {
      return;
    }
    const base = this.networkService.getApiBase();
    this.http
      .post<DeviceHeartbeatResponse>(`${base}/devices/heartbeat`, {})
      .pipe(catchError(() => of(null)))
      .subscribe();
  }

  refreshDevices(): void {
    if (!this.authService.token()) {
      this.devices.set([]);
      return;
    }

    this.loading.set(true);
    this.error.set(null);
    const base = this.networkService.getApiBase();

    this.http
      .get<DeviceDto[]>(`${base}/devices`)
      .pipe(
        catchError((err: unknown) => {
          this.error.set(
            err instanceof HttpErrorResponse && err.error?.message
              ? String(err.error.message)
              : 'Failed to load LAN devices',
          );
          return of(null);
        }),
      )
      .subscribe((list) => {
        this.loading.set(false);
        if (list) {
          this.devices.set(list);
        }
      });
  }

  updateDevice(deviceId: string, patch: UpdateDeviceRequest): void {
    const base = this.networkService.getApiBase();
    this.error.set(null);

    this.http
      .patch<DeviceDto>(`${base}/devices/${encodeURIComponent(deviceId)}`, patch)
      .pipe(
        catchError((err: unknown) => {
          this.error.set(
            err instanceof HttpErrorResponse && err.error?.message
              ? String(err.error.message)
              : 'Failed to update device',
          );
          return of(null);
        }),
      )
      .subscribe((updated) => {
        if (!updated) return;
        this.devices.update((items) =>
          items.map((item) => (item.id === updated.id ? updated : item)),
        );
        if (this.authService.device()?.id === updated.id) {
          this.authService.device.set(updated);
        }
      });
  }

  deleteDevice(deviceId: string): void {
    const base = this.networkService.getApiBase();
    this.error.set(null);

    this.http
      .delete<{ deleted: boolean }>(`${base}/devices/${encodeURIComponent(deviceId)}`)
      .pipe(
        catchError((err: unknown) => {
          this.error.set(
            err instanceof HttpErrorResponse && err.error?.message
              ? String(err.error.message)
              : 'Failed to remove device',
          );
          return of(null);
        }),
      )
      .subscribe((res) => {
        if (res?.deleted) {
          this.devices.update((items) => items.filter((item) => item.id !== deviceId));
        }
      });
  }
}
