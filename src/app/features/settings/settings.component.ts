import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { DeviceService } from '../../core/services/device.service';
import { HealthService } from '../../core/services/health.service';
import { NotificationService } from '../../core/services/notification.service';
import { ThemeService, type ThemeMode } from '../../core/services/theme.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="space-y-6">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Appearance, connection, and account controls.
        </p>
      </div>

      <section
        class="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div class="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <h2 class="text-sm font-semibold text-slate-900 dark:text-white">Account</h2>
        </div>

        @if (authService.isAuthenticated()) {
          <div class="flex items-center gap-3 px-4 py-4">
            <span
              class="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white dark:bg-white dark:text-slate-900"
            >
              {{ userInitials() }}
            </span>
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {{ authService.device()?.name ?? 'This device' }}
              </div>
              <div class="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                {{ authService.user()?.displayName }} &middot; {{ authService.user()?.username }}
                @if (authService.isAdmin()) {
                  &middot; Admin
                }
              </div>
            </div>
          </div>
          <div class="flex gap-2 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
            <a
              routerLink="/devices"
              class="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Manage devices
            </a>
            <button
              type="button"
              (click)="signOut()"
              class="inline-flex min-h-11 items-center justify-center rounded-xl border border-rose-200 px-3 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        } @else {
          <div class="flex items-center justify-between gap-3 px-4 py-4">
            <div class="min-w-0">
              <div class="text-sm font-medium text-slate-900 dark:text-white">Not signed in</div>
              <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Sign in or pair with this PC to share files.
              </p>
            </div>
            <a
              routerLink="/devices"
              class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-medium text-white dark:bg-white dark:text-slate-900"
            >
              Sign in
            </a>
          </div>
        }
      </section>

      <section
        class="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div class="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <h2 class="text-sm font-semibold text-slate-900 dark:text-white">Appearance</h2>
        </div>
        <div class="grid grid-cols-3 gap-2 p-3">
          @for (option of themeOptions; track option.value) {
            <button
              type="button"
              (click)="setTheme(option.value)"
              [attr.aria-pressed]="themeService.mode() === option.value"
              class="min-h-11 rounded-xl border px-3 text-sm font-medium transition-colors cursor-pointer"
              [class]="themeOptionClass(option.value)"
            >
              {{ option.label }}
            </button>
          }
        </div>
      </section>

      <section
        class="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div class="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <h2 class="text-sm font-semibold text-slate-900 dark:text-white">Notifications</h2>
        </div>
        <div class="flex items-center justify-between gap-4 px-4 py-4">
          <div class="min-w-0">
            <div class="text-sm font-medium text-slate-900 dark:text-white">Browser alerts</div>
            <p class="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {{ notificationStatus() }}
            </p>
          </div>
          <button
            type="button"
            (click)="notificationService.toggleBrowserNotifications()"
            [disabled]="notificationService.permission() === 'denied'"
            class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            {{ notificationActionLabel() }}
          </button>
        </div>
      </section>

      <section
        class="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
      >
        <div class="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <h2 class="text-sm font-semibold text-slate-900 dark:text-white">Connection</h2>
        </div>
        <div class="divide-y divide-slate-100 dark:divide-slate-800">
          <a
            routerLink="/settings/network"
            class="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
          >
            <span
              class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-300"
            >
              <svg
                class="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
              </svg>
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm font-medium text-slate-900 dark:text-white">
                Network &amp; diagnostics
              </span>
              <span class="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                Pair with QR/PIN, connect manually, or check server health.
              </span>
            </span>
            <span class="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span class="h-2 w-2 rounded-full" [class]="healthDotClass()"></span>
              <span class="capitalize">{{ healthService.state() }}</span>
            </span>
            <svg
              class="h-4 w-4 shrink-0 text-slate-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
          </a>

          @if (authService.isAdmin()) {
            <a
              routerLink="/settings/admin"
              class="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
            >
              <span
                class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-300"
              >
                <svg
                  class="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3 4 7v5c0 5 3.4 8.2 8 9 4.6-.8 8-4 8-9V7l-8-4Z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium text-slate-900 dark:text-white">
                  Security &amp; administration
                </span>
                <span class="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                  Audit log, storage quotas, and host security policies.
                </span>
              </span>
              <svg
                class="h-4 w-4 shrink-0 text-slate-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </a>
          }
        </div>
      </section>

      <section
        class="rounded-2xl border border-slate-200 bg-white px-4 py-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 class="text-sm font-semibold text-slate-900 dark:text-white">About</h2>
        <p class="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          LocalShare is PC-hosted and offline-first. Files stay on your local network and are
          never uploaded to a cloud account.
        </p>
        @if (healthService.health(); as health) {
          <p class="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
            Server v{{ health.version }} &middot; {{ health.uptimeSeconds }}s uptime
          </p>
        }
      </section>
    </div>
  `,
})
export class SettingsComponent {
  protected readonly authService = inject(AuthService);
  protected readonly healthService = inject(HealthService);
  protected readonly notificationService = inject(NotificationService);
  protected readonly themeService = inject(ThemeService);
  private readonly deviceService = inject(DeviceService);

  protected readonly themeOptions: ReadonlyArray<{ value: ThemeMode; label: string }> = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];

  protected setTheme(mode: ThemeMode): void {
    this.themeService.setMode(mode);
  }

  protected themeOptionClass(mode: ThemeMode): string {
    return this.themeService.mode() === mode
      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800';
  }

  protected healthDotClass(): string {
    switch (this.healthService.state()) {
      case 'online':
        return 'bg-emerald-500';
      case 'offline':
        return 'bg-rose-500';
      default:
        return 'bg-amber-500';
    }
  }

  protected notificationStatus(): string {
    if (this.notificationService.permission() === 'denied') {
      return 'Blocked in browser settings.';
    }
    if (this.notificationService.permission() !== 'granted') {
      return 'Permission has not been requested yet.';
    }
    return this.notificationService.browserNotificationsEnabled()
      ? 'On for background transfers.'
      : 'Allowed, currently off.';
  }

  protected notificationActionLabel(): string {
    if (this.notificationService.permission() === 'denied') {
      return 'Blocked';
    }
    return this.notificationService.browserNotificationsEnabled() ? 'Turn off' : 'Turn on';
  }

  protected userInitials(): string {
    const source =
      this.authService.device()?.name ??
      this.authService.user()?.displayName ??
      this.authService.user()?.username ??
      '';
    const parts = source.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      return '?';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  protected signOut(): void {
    this.deviceService.stopHeartbeat();
    this.authService.logout();
  }
}
