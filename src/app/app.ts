import { Component, OnDestroy, OnInit, computed, effect, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { Subscription, filter } from 'rxjs';
import { AuthService } from './core/services/auth.service';
import { ConnectivityService } from './core/services/connectivity.service';
import { DeviceService } from './core/services/device.service';
import { HealthService, type ServerConnectionState } from './core/services/health.service';
import {
  NotificationService,
  type AppNotificationLevel,
} from './core/services/notification.service';
import { ThemeService } from './core/services/theme.service';
import { RuntimeModeService } from './core/services/runtime-mode.service';
import { NotificationCenterComponent } from './shared/notification-center.component';
import { SignalingService } from './transfer-engine/signaling.service';

interface NavItem {
  path: string;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NotificationCenterComponent],
  template: `
    <div
      class="flex min-h-screen min-h-dvh flex-col"
      [attr.data-theme]="themeService.isDark() ? 'dark' : 'light'"
    >
      <header
        class="sticky top-0 z-40 border-b border-slate-200 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/90"
      >
        <div class="mx-auto flex h-14 w-full max-w-3xl items-center justify-between gap-3 px-4">
          <a
            routerLink="/"
            aria-label="LocalShare home"
            class="flex min-w-0 items-center gap-2 font-semibold tracking-tight text-slate-900 dark:text-white"
          >
            <span
              class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-[11px] font-bold text-white dark:bg-white dark:text-slate-900"
            >
              LS
            </span>
            <span class="truncate">LocalShare</span>
          </a>

          <div class="flex items-center gap-1.5">
            @if (runtimeMode.isHosted()) {
              <a
                routerLink="/settings/network"
                class="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
                [attr.aria-label]="'Server connection: ' + healthService.state()"
                [title]="'Server connection: ' + healthService.state()"
              >
                <span
                  class="h-2.5 w-2.5 rounded-full"
                  [class.bg-emerald-500]="healthService.state() === 'online'"
                  [class.bg-amber-500]="healthService.state() === 'degraded' || healthService.state() === 'checking'"
                  [class.bg-rose-500]="healthService.state() === 'offline'"
                ></span>
              </a>

              <app-notification-center />

              <a
                routerLink="/settings"
                class="inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-full border border-slate-200 px-1.5 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 sm:pr-3"
                aria-label="Open settings"
              >
                @if (authService.isAuthenticated()) {
                  <span
                    class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold uppercase text-white dark:bg-white dark:text-slate-900"
                  >
                    {{ userInitials() }}
                  </span>
                  <span class="hidden max-w-28 truncate text-xs font-medium sm:block">
                    {{ authService.device()?.name ?? authService.user()?.displayName }}
                  </span>
                } @else {
                  <svg
                    class="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="8" r="4" />
                    <path d="M4 21a8 8 0 0 1 16 0" />
                  </svg>
                  <span class="text-xs font-medium">Sign in</span>
                }
              </a>
            } @else {
              <span
                class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
              >
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                Direct
              </span>
              <a
                routerLink="/settings"
                class="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
                aria-label="Open settings"
              >
                <svg
                  class="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9.1a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.04A1.7 1.7 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
                </svg>
              </a>
            }
          </div>
        </div>
      </header>

      @if (runtimeMode.isHosted() && connectivityService.showOfflineBanner()) {
        <div class="border-b border-amber-200 bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/50">
          <div
            class="mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
          >
            <div class="flex items-start gap-2 text-amber-900 dark:text-amber-100 sm:items-center">
              <span class="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-amber-500 sm:mt-0"></span>
              <span>
                @if (!connectivityService.browserOnline()) {
                  This device is offline. Cached pages stay available; transfers resume when the connection returns.
                } @else {
                  Cannot reach the LocalShare server. Make sure the PC host is running on your network.
                }
              </span>
            </div>
            <div class="flex shrink-0 items-center gap-2 pl-4 sm:pl-0">
              <button
                type="button"
                (click)="connectivityService.retry()"
                class="min-h-9 rounded-lg bg-amber-600 px-3 font-medium text-white hover:bg-amber-700 cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                (click)="connectivityService.dismissBanner()"
                class="min-h-9 rounded-lg px-3 font-medium text-amber-900 hover:bg-amber-100 dark:text-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      }

      <main
        class="mx-auto w-full max-w-3xl flex-1 px-4 pb-[calc(env(safe-area-inset-bottom)+6.5rem)] pt-5 sm:pt-6"
      >
        <router-outlet />
      </main>

      <nav
        class="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/95"
        aria-label="Primary"
      >
        <div
          class="mx-auto grid w-full max-w-3xl gap-1 px-2 py-1.5"
          [class.grid-cols-3]="runtimeMode.isDirect()"
          [class.grid-cols-5]="runtimeMode.isHosted()"
        >
          @for (item of navItems(); track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white"
              [routerLinkActiveOptions]="{ exact: item.path === '/' }"
              class="flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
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
                <path [attr.d]="item.icon" />
              </svg>
              <span>{{ item.label }}</span>
            </a>
          }
        </div>
      </nav>

      <div
        class="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] z-50 flex flex-col items-center gap-2 px-4"
      >
        @for (toast of notificationService.toasts(); track toast.id) {
          <div
            class="pointer-events-auto w-full max-w-sm rounded-2xl border px-4 py-3 shadow-lg backdrop-blur"
            [class]="toastClass(toast.level)"
          >
            <div class="flex items-start gap-3">
              <span class="mt-1.5 h-2 w-2 shrink-0 rounded-full" [class]="toastDotClass(toast.level)"></span>
              <div class="min-w-0 flex-1">
                <div class="text-xs font-semibold">{{ toast.title }}</div>
                <p class="mt-0.5 text-[11px] leading-relaxed opacity-80">{{ toast.message }}</p>
              </div>
              <button
                type="button"
                (click)="notificationService.dismissToast(toast.id)"
                aria-label="Dismiss notification"
                class="shrink-0 opacity-60 hover:opacity-100 cursor-pointer"
              >
                &times;
              </button>
            </div>
          </div>
        }
      </div>
    </div>
  `,
})
export class App implements OnInit, OnDestroy {
  protected readonly authService = inject(AuthService);
  protected readonly healthService = inject(HealthService);
  protected readonly connectivityService = inject(ConnectivityService);
  protected readonly notificationService = inject(NotificationService);
  protected readonly themeService = inject(ThemeService);
  protected readonly deviceService = inject(DeviceService);
  protected readonly runtimeMode = inject(RuntimeModeService);
  private readonly signaling = inject(SignalingService);
  private readonly swUpdate = inject(SwUpdate, { optional: true });
  private readonly subs = new Subscription();
  private lastConnectionState: ServerConnectionState | null = null;

  protected readonly navItems = computed<ReadonlyArray<NavItem>>(() => {
    if (this.runtimeMode.isDirect()) {
      return [
        {
          path: '/',
          label: 'Share',
          icon: 'M7 7h11m0 0-4-4m4 4-4 4M17 17H6m0 0 4 4m-4-4 4-4',
        },
        {
          path: '/inbox',
          label: 'Inbox',
          icon: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm0 9h4l2 3h4l2-3h4',
        },
        {
          path: '/settings',
          label: 'Settings',
          icon: 'M4 7h10m4 0h2M4 17h2m4 0h10M14 4v6M8 14v6',
        },
      ];
    }
    return [
      {
        path: '/',
        label: 'Home',
        icon: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1v-9.5Z',
      },
      {
        path: '/transfers',
        label: 'Transfers',
        icon: 'M7 7h11m0 0-4-4m4 4-4 4M17 17H6m0 0 4 4m-4-4 4-4',
      },
      {
        path: '/library',
        label: 'Library',
        icon: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z',
      },
      {
        path: '/devices',
        label: 'Devices',
        icon: 'M7 4h10a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm3 13h4',
      },
      {
        path: '/settings',
        label: 'Settings',
        icon: 'M4 7h10m4 0h2M4 17h2m4 0h10M14 4v6M8 14v6',
      },
    ];
  });

  constructor() {
    effect(() => {
      if (this.runtimeMode.isHosted() && this.authService.isAuthenticated()) {
        this.signaling.connect();
        this.notificationService.startRealtime();
        this.deviceService.startHeartbeat();
      } else {
        this.signaling.disconnect();
        this.deviceService.stopHeartbeat();
      }
    });

    effect(() => {
      if (this.runtimeMode.isHosted()) {
        this.healthService.startMonitoring();
      } else {
        this.healthService.stopMonitoring();
      }
    });

    effect(() => {
      if (this.runtimeMode.isDirect()) {
        this.lastConnectionState = null;
        return;
      }
      const state = this.healthService.state();
      const previous = this.lastConnectionState;
      this.lastConnectionState = state;
      if (previous === null || previous === state) {
        return;
      }
      if (state === 'offline') {
        this.notificationService.push({
          title: 'Server unreachable',
          message: 'Lost connection to the PC host. LocalShare will reconnect automatically.',
          level: 'warning',
          category: 'system',
        });
      } else if (previous === 'offline' && state === 'online') {
        this.notificationService.push({
          title: 'Reconnected',
          message: 'The connection to the LocalShare server is back.',
          level: 'success',
          category: 'system',
        });
      }
    });
  }

  ngOnInit(): void {
    if (this.runtimeMode.isHosted()) {
      this.authService.restoreSession();
    }
    this.watchForUpdates();
  }

  ngOnDestroy(): void {
    this.healthService.stopMonitoring();
    this.deviceService.stopHeartbeat();
    this.subs.unsubscribe();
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

  protected toastClass(level: AppNotificationLevel): string {
    switch (level) {
      case 'success':
        return 'border-emerald-200 bg-emerald-50/95 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/95 dark:text-emerald-50';
      case 'warning':
        return 'border-amber-200 bg-amber-50/95 text-amber-950 dark:border-amber-800 dark:bg-amber-950/95 dark:text-amber-50';
      case 'error':
        return 'border-rose-200 bg-rose-50/95 text-rose-950 dark:border-rose-800 dark:bg-rose-950/95 dark:text-rose-50';
      default:
        return 'border-sky-200 bg-sky-50/95 text-sky-950 dark:border-sky-800 dark:bg-sky-950/95 dark:text-sky-50';
    }
  }

  protected toastDotClass(level: AppNotificationLevel): string {
    switch (level) {
      case 'success':
        return 'bg-emerald-500';
      case 'warning':
        return 'bg-amber-500';
      case 'error':
        return 'bg-rose-500';
      default:
        return 'bg-sky-500';
    }
  }

  private watchForUpdates(): void {
    if (!this.swUpdate?.isEnabled) {
      return;
    }
    this.subs.add(
      this.swUpdate.versionUpdates
        .pipe(filter((event) => event.type === 'VERSION_READY'))
        .subscribe(() => {
          this.notificationService.push({
            title: 'Update ready',
            message: 'A new LocalShare version is available. Reload the app to apply it.',
            level: 'info',
            category: 'system',
          });
        }),
    );
  }
}
