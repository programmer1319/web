import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import type {
  AdminAuditLogsResponse,
  AdminDashboardResponse,
  AdminSettingsResponse,
  UpdateAdminSettingsRequest,
} from '@localshare/shared';
import { catchError, of } from 'rxjs';
import { NetworkService } from './network.service';

export interface AuditLogFilters {
  page?: number;
  pageSize?: number;
  action?: string;
  search?: string;
}

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly networkService = inject(NetworkService);

  readonly dashboard = signal<AdminDashboardResponse | null>(null);
  readonly settings = signal<AdminSettingsResponse | null>(null);
  readonly auditLogs = signal<AdminAuditLogsResponse | null>(null);
  readonly loadingDashboard = signal(false);
  readonly loadingSettings = signal(false);
  readonly loadingAuditLogs = signal(false);
  readonly savingSettings = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  refreshDashboard(): void {
    this.loadingDashboard.set(true);
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/admin/dashboard`;

    this.http
      .get<AdminDashboardResponse>(url)
      .pipe(
        catchError((err: unknown) => {
          this.error.set(this.extractMessage(err, 'Unable to load administration dashboard'));
          return of(null);
        }),
      )
      .subscribe((result) => {
        this.loadingDashboard.set(false);
        if (result) {
          this.dashboard.set(result);
        }
      });
  }

  refreshSettings(): void {
    this.loadingSettings.set(true);
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/admin/settings`;

    this.http
      .get<AdminSettingsResponse>(url)
      .pipe(
        catchError((err: unknown) => {
          this.error.set(this.extractMessage(err, 'Unable to load security settings'));
          return of(null);
        }),
      )
      .subscribe((result) => {
        this.loadingSettings.set(false);
        if (result) {
          this.settings.set(result);
        }
      });
  }

  saveSettings(payload: UpdateAdminSettingsRequest): void {
    this.savingSettings.set(true);
    this.error.set(null);
    this.notice.set(null);
    const url = `${this.networkService.getApiBase()}/admin/settings`;

    this.http.patch<AdminSettingsResponse>(url, payload).subscribe({
      next: (result) => {
        this.savingSettings.set(false);
        this.settings.set(result);
        this.notice.set('Security and storage settings saved.');
        this.refreshDashboard();
      },
      error: (err: unknown) => {
        this.savingSettings.set(false);
        this.error.set(this.extractMessage(err, 'Unable to save administration settings'));
      },
    });
  }

  refreshAuditLogs(filters: AuditLogFilters = {}): void {
    this.loadingAuditLogs.set(true);
    this.error.set(null);

    const params = new URLSearchParams();
    params.set('page', String(filters.page ?? 1));
    params.set('pageSize', String(filters.pageSize ?? 20));
    if (filters.action?.trim()) {
      params.set('action', filters.action.trim());
    }
    if (filters.search?.trim()) {
      params.set('search', filters.search.trim());
    }

    const url = `${this.networkService.getApiBase()}/admin/audit-logs?${params.toString()}`;
    this.http
      .get<AdminAuditLogsResponse>(url)
      .pipe(
        catchError((err: unknown) => {
          this.error.set(this.extractMessage(err, 'Unable to load audit logs'));
          return of(null);
        }),
      )
      .subscribe((result) => {
        this.loadingAuditLogs.set(false);
        if (result) {
          this.auditLogs.set(result);
        }
      });
  }

  private extractMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as { message?: string | string[] } | null;
      if (Array.isArray(body?.message)) {
        return body.message.join('; ');
      }
      if (typeof body?.message === 'string') {
        return body.message;
      }
    }
    return err instanceof Error ? err.message : fallback;
  }
}
