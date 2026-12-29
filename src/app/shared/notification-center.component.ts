import { Component, inject } from '@angular/core';
import {
  NotificationService,
  type AppNotificationLevel,
} from '../core/services/notification.service';
import { formatRelativeTime } from './format.utils';

@Component({
  selector: 'app-notification-center',
  standalone: true,
  template: `
    <div class="relative">
      <button
        type="button"
        (click)="notificationService.togglePanel()"
        [attr.aria-expanded]="notificationService.panelOpen()"
        aria-label="Notifications"
        class="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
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
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
          <path d="M13.7 20a2 2 0 0 1-3.4 0" />
        </svg>
        @if (notificationService.unreadCount() > 0) {
          <span
            class="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold leading-none text-white"
          >
            {{ notificationService.unreadCount() > 9 ? '9+' : notificationService.unreadCount() }}
          </span>
        }
      </button>

      @if (notificationService.panelOpen()) {
        <button
          type="button"
          class="fixed inset-0 z-30 cursor-default"
          aria-label="Close notifications"
          (click)="notificationService.closePanel()"
        ></button>
        <div
          class="fixed inset-x-4 top-[calc(env(safe-area-inset-top)+4.25rem)] z-40 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900 sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80"
        >
          <div
            class="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3"
          >
            <div>
              <div class="text-sm font-semibold text-slate-900 dark:text-white">Notifications</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400">
                {{ notificationService.unreadCount() }} unread
              </div>
            </div>
            <div class="flex items-center gap-1">
              @if (notificationService.unreadCount() > 0) {
                <button
                  type="button"
                  (click)="notificationService.markAllRead()"
                  class="rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Mark all read
                </button>
              }
              @if (notificationService.notifications().length > 0) {
                <button
                  type="button"
                  (click)="notificationService.clearAll()"
                  class="rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Clear
                </button>
              }
            </div>
          </div>

          <div class="border-b border-slate-200 dark:border-slate-800 px-4 py-2.5">
            <div class="flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Background alerts
                </div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">
                  @switch (notificationService.permission()) {
                    @case ('granted') {
                      Browser notifications allowed
                    }
                    @case ('denied') {
                      Blocked in browser settings
                    }
                    @default {
                      Permission not requested
                    }
                  }
                </div>
              </div>
              <button
                type="button"
                (click)="notificationService.toggleBrowserNotifications()"
                class="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {{ notificationService.browserNotificationsEnabled() ? 'Disable' : 'Enable' }}
              </button>
            </div>
          </div>

          <div class="max-h-80 overflow-y-auto">
            @if (notificationService.notifications().length === 0) {
              <div class="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No notifications yet. Incoming transfers and connection changes appear here.
              </div>
            } @else {
              @for (item of notificationService.notifications(); track item.id) {
                <div
                  class="flex gap-3 border-b border-slate-100 dark:border-slate-800/70 px-4 py-3 last:border-b-0"
                  [class.bg-sky-50]="!item.read"
                  [class.dark:bg-sky-950]="!item.read"
                >
                  <span
                    class="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                    [class]="dotClass(item.level)"
                  ></span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-start justify-between gap-2">
                      <div class="text-xs font-semibold text-slate-900 dark:text-white">
                        {{ item.title }}
                      </div>
                      <button
                        type="button"
                        (click)="notificationService.remove(item.id)"
                        aria-label="Dismiss notification"
                        class="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <svg
                          class="h-3.5 w-3.5"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2"
                          stroke-linecap="round"
                        >
                          <path d="M6 6l12 12M18 6 6 18" />
                        </svg>
                      </button>
                    </div>
                    <p class="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {{ item.message }}
                    </p>
                    <div class="mt-1 flex items-center gap-2">
                      <span class="text-[10px] text-slate-400 dark:text-slate-500">
                        {{ relativeTime(item.createdAt) }}
                      </span>
                      @if (!item.read) {
                        <button
                          type="button"
                          (click)="notificationService.markRead(item.id)"
                          class="text-[10px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          Mark read
                        </button>
                      }
                    </div>
                  </div>
                </div>
              }
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class NotificationCenterComponent {
  protected readonly notificationService = inject(NotificationService);
  protected readonly relativeTime = formatRelativeTime;

  protected dotClass(level: AppNotificationLevel): string {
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
}
