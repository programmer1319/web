import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import {
  DeviceType,
  type AuthBootstrapStatusResponse,
  type AuthMeResponse,
  type AuthSessionResponse,
  type AuthUserDto,
  type DeviceClientMeta,
  type DeviceDto,
} from '@localshare/shared';
import { Observable, catchError, of, tap, throwError } from 'rxjs';
import { NetworkService } from './network.service';

const TOKEN_STORAGE_KEY = 'localshare.sessionToken';
const FINGERPRINT_STORAGE_KEY = 'localshare.deviceFingerprint';
const DEVICE_NAME_STORAGE_KEY = 'localshare.deviceName';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly networkService = inject(NetworkService);

  readonly token = signal<string | null>(this.readStorage(TOKEN_STORAGE_KEY));
  readonly user = signal<AuthUserDto | null>(null);
  readonly device = signal<DeviceDto | null>(null);
  readonly bootstrapStatus = signal<AuthBootstrapStatusResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly isAuthenticated = computed(() => Boolean(this.token() && this.user()));
  readonly isAdmin = computed(() => this.user()?.role === 'ADMIN');

  private readStorage(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string | null): void {
    try {
      if (value === null) {
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, value);
      }
    } catch {
      // Ignore private-mode storage quota errors
    }
  }

  getOrCreateDeviceFingerprint(): string {
    const existing = this.readStorage(FINGERPRINT_STORAGE_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `ls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    this.writeStorage(FINGERPRINT_STORAGE_KEY, generated);
    return generated;
  }

  detectDeviceMeta(customName?: string): DeviceClientMeta {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    let osName = 'Unknown OS';
    if (/Windows/i.test(ua)) osName = 'Windows';
    else if (/Android/i.test(ua)) osName = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) osName = 'iOS';
    else if (/Mac OS X/i.test(ua)) osName = 'macOS';
    else if (/Linux/i.test(ua)) osName = 'Linux';

    let browserName = 'Browser';
    if (/Edg\//i.test(ua)) browserName = 'Edge';
    else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browserName = 'Chrome';
    else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browserName = 'Safari';
    else if (/Firefox\//i.test(ua)) browserName = 'Firefox';

    let deviceType = DeviceType.DESKTOP;
    if (/iPad|Tablet/i.test(ua)) deviceType = DeviceType.TABLET;
    else if (/Mobile|Android|iPhone/i.test(ua)) deviceType = DeviceType.MOBILE;

    const savedName = this.readStorage(DEVICE_NAME_STORAGE_KEY);
    const deviceName = (customName?.trim() || savedName || `${osName} ${browserName}`).slice(0, 80);
    this.writeStorage(DEVICE_NAME_STORAGE_KEY, deviceName);

    return {
      deviceFingerprint: this.getOrCreateDeviceFingerprint(),
      deviceName,
      deviceType,
      osName,
      browserName,
    };
  }

  private extractErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as { message?: string } | null;
      if (body?.message) {
        return body.message;
      }
    }
    return err instanceof Error ? err.message : fallback;
  }

  private applySession(session: AuthSessionResponse): void {
    this.token.set(session.token);
    this.user.set(session.user);
    this.device.set(session.device);
    this.writeStorage(TOKEN_STORAGE_KEY, session.token);
    this.writeStorage(DEVICE_NAME_STORAGE_KEY, session.device.name);
    this.error.set(null);
  }

  clearLocalSession(): void {
    this.token.set(null);
    this.user.set(null);
    this.device.set(null);
    this.writeStorage(TOKEN_STORAGE_KEY, null);
  }

  checkBootstrapStatus(): void {
    const base = this.networkService.getApiBase();
    this.http
      .get<AuthBootstrapStatusResponse>(`${base}/auth/status`)
      .pipe(catchError(() => of(null)))
      .subscribe((res) => {
        if (res) {
          this.bootstrapStatus.set(res);
        }
      });
  }

  restoreSession(): void {
    this.checkBootstrapStatus();
    if (!this.token()) {
      return;
    }
    const base = this.networkService.getApiBase();
    this.http
      .get<AuthMeResponse>(`${base}/auth/me`)
      .pipe(
        catchError(() => {
          this.clearLocalSession();
          return of(null);
        }),
      )
      .subscribe((res) => {
        if (!res) return;
        this.user.set(res.user);
        this.device.set(res.device);
      });
  }

  setupAdmin(input: {
    username: string;
    displayName: string;
    password: string;
    deviceName?: string;
  }): Observable<AuthSessionResponse> {
    this.loading.set(true);
    this.error.set(null);
    const base = this.networkService.getApiBase();
    const meta = this.detectDeviceMeta(input.deviceName);

    return this.http
      .post<AuthSessionResponse>(`${base}/auth/setup-admin`, {
        username: input.username,
        displayName: input.displayName,
        password: input.password,
        ...meta,
      })
      .pipe(
        tap((session) => {
          this.loading.set(false);
          this.applySession(session);
          this.checkBootstrapStatus();
        }),
        catchError((err: unknown) => {
          this.loading.set(false);
          this.error.set(this.extractErrorMessage(err, 'Failed to create administrator account'));
          return throwError(() => err);
        }),
      );
  }

  login(input: {
    username: string;
    password: string;
    deviceName?: string;
  }): Observable<AuthSessionResponse> {
    this.loading.set(true);
    this.error.set(null);
    const base = this.networkService.getApiBase();
    const meta = this.detectDeviceMeta(input.deviceName);

    return this.http
      .post<AuthSessionResponse>(`${base}/auth/login`, {
        username: input.username,
        password: input.password,
        ...meta,
      })
      .pipe(
        tap((session) => {
          this.loading.set(false);
          this.applySession(session);
        }),
        catchError((err: unknown) => {
          this.loading.set(false);
          this.error.set(this.extractErrorMessage(err, 'Invalid credentials'));
          return throwError(() => err);
        }),
      );
  }

  join(input: {
    pin?: string;
    qrToken?: string;
    deviceName?: string;
  }): Observable<AuthSessionResponse> {
    this.loading.set(true);
    this.error.set(null);
    const base = this.networkService.getApiBase();
    const meta = this.detectDeviceMeta(input.deviceName);

    return this.http
      .post<AuthSessionResponse>(`${base}/auth/join`, {
        ...(input.pin ? { pin: input.pin.trim() } : {}),
        ...(input.qrToken ? { qrToken: input.qrToken.trim() } : {}),
        ...meta,
      })
      .pipe(
        tap((session) => {
          this.loading.set(false);
          this.applySession(session);
        }),
        catchError((err: unknown) => {
          this.loading.set(false);
          this.error.set(this.extractErrorMessage(err, 'Pairing PIN or QR token is invalid or expired'));
          return throwError(() => err);
        }),
      );
  }

  logout(): void {
    const base = this.networkService.getApiBase();
    if (!this.token()) {
      this.clearLocalSession();
      return;
    }
    this.http
      .post(`${base}/auth/logout`, {})
      .pipe(catchError(() => of(null)))
      .subscribe(() => {
        this.clearLocalSession();
      });
  }
}
