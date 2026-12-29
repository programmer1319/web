import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { formatBytes } from '../../shared/format.utils';
import { SignalingService } from '../../transfer-engine/signaling.service';

export type AppNotificationLevel = 'info' | 'success' | 'warning' | 'error';
export type AppNotificationCategory = 'transfer' | 'system' | 'device';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  level: AppNotificationLevel;
  category: AppNotificationCategory;
  createdAt: number;
  read: boolean;
}

export interface NotificationToast {
  id: string;
  title: string;
  message: string;
  level: AppNotificationLevel;
}

export interface PushNotificationInput {
  title: string;
  message: string;
  level?: AppNotificationLevel;
  category?: AppNotificationCategory;
  silent?: boolean;
}

const MAX_NOTIFICATIONS = 50;
const MAX_PERSISTED_NOTIFICATIONS = 25;
const MAX_TOASTS = 4;
const TOAST_DURATION_MS = 6000;
const STORAGE_NOTIFICATIONS_KEY = 'localshare.notifications';
const STORAGE_BROWSER_NOTIFY_KEY = 'localshare.browserNotifications';

@Injectable({ providedIn: 'root' })
export class NotificationService implements OnDestroy {
  private readonly signaling = inject(SignalingService);

  readonly notifications = signal<AppNotification[]>(this.readStoredNotifications());
  readonly toasts = signal<NotificationToast[]>([]);
  readonly panelOpen = signal(false);
  readonly browserNotificationsEnabled = signal(this.readBrowserPreference());
  readonly permission = signal<NotificationPermission>(this.readPermission());

  readonly unreadCount = computed(
    () => this.notifications().filter((item) => !item.read).length,
  );

  private readonly subs = new Subscription();
  private readonly toastTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly seenEvents = new Set<string>();
  private started = false;

  startRealtime(): void {
    if (this.started) {
      return;
    }
    this.started = true;

    this.subs.add(
      this.signaling.transferIncoming$.subscribe((event) => {
        if (!this.markSeen('incoming:' + event.transferId)) {
          return;
        }
        this.push({
          title: 'Incoming file',
          message:
            event.senderDeviceName +
            ' wants to send "' +
            event.fileName +
            '" (' +
            formatBytes(event.totalSizeBytes) +
            ').',
          level: 'info',
          category: 'transfer',
        });
      }),
    );

    this.subs.add(
      this.signaling.transferState$.subscribe((event) => {
        if (event.status !== 'COMPLETED' && event.status !== 'FAILED') {
          return;
        }
        if (!this.markSeen('state:' + event.transferId + ':' + event.status)) {
          return;
        }
        const shortId = event.transferId.slice(0, 8);
        if (event.status === 'COMPLETED') {
          this.push({
            title: 'Transfer completed',
            message: 'Transfer ' + shortId + ' finished and passed integrity verification.',
            level: 'success',
            category: 'transfer',
          });
        } else {
          this.push({
            title: 'Transfer failed',
            message: 'Transfer ' + shortId + ' failed. Open Transfers to inspect and retry.',
            level: 'error',
            category: 'transfer',
          });
        }
      }),
    );
  }

  push(input: PushNotificationInput): void {
    const item: AppNotification = {
      id: this.createId(),
      title: input.title,
      message: input.message,
      level: input.level ?? 'info',
      category: input.category ?? 'system',
      createdAt: Date.now(),
      read: false,
    };
    this.notifications.update((items) => [item, ...items].slice(0, MAX_NOTIFICATIONS));
    this.persistNotifications();

    if (!input.silent) {
      this.showToast(item);
      this.maybeShowSystemNotification(item);
    }
  }

  markAllRead(): void {
    this.notifications.update((items) => items.map((item) => ({ ...item, read: true })));
    this.persistNotifications();
  }

  markRead(id: string): void {
    this.notifications.update((items) =>
      items.map((item) => (item.id === id ? { ...item, read: true } : item)),
    );
    this.persistNotifications();
  }

  remove(id: string): void {
    this.notifications.update((items) => items.filter((item) => item.id !== id));
    this.persistNotifications();
  }

  clearAll(): void {
    this.notifications.set([]);
    this.persistNotifications();
  }

  dismissToast(id: string): void {
    this.toasts.update((items) => items.filter((item) => item.id !== id));
    const timer = this.toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.toastTimers.delete(id);
    }
  }

  togglePanel(): void {
    this.panelOpen.update((open) => !open);
  }

  closePanel(): void {
    this.panelOpen.set(false);
  }

  async toggleBrowserNotifications(): Promise<void> {
    if (typeof Notification === 'undefined') {
      this.push({
        title: 'System notifications unavailable',
        message: 'This browser does not support the Notification API.',
        level: 'warning',
        category: 'system',
      });
      return;
    }

    if (Notification.permission === 'denied') {
      this.push({
        title: 'Notifications blocked',
        message: 'Allow notifications for this site in browser settings to enable alerts.',
        level: 'warning',
        category: 'system',
      });
      return;
    }

    if (Notification.permission === 'granted') {
      const next = !this.browserNotificationsEnabled();
      this.browserNotificationsEnabled.set(next);
      this.persistBrowserPreference(next);
      return;
    }

    const permission = await Notification.requestPermission();
    this.permission.set(permission);
    const enabled = permission === 'granted';
    this.browserNotificationsEnabled.set(enabled);
    this.persistBrowserPreference(enabled);
    if (enabled) {
      this.push({
        title: 'Browser notifications enabled',
        message: 'You will be alerted about incoming transfers while this tab is in the background.',
        level: 'success',
        category: 'system',
      });
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    for (const timer of this.toastTimers.values()) {
      clearTimeout(timer);
    }
    this.toastTimers.clear();
  }

  private markSeen(tag: string): boolean {
    if (this.seenEvents.has(tag)) {
      return false;
    }
    this.seenEvents.add(tag);
    if (this.seenEvents.size > 200) {
      const oldest = this.seenEvents.values().next().value;
      if (oldest) {
        this.seenEvents.delete(oldest);
      }
    }
    return true;
  }

  private showToast(item: AppNotification): void {
    const toast: NotificationToast = {
      id: item.id,
      title: item.title,
      message: item.message,
      level: item.level,
    };
    this.toasts.update((items) => [...items, toast].slice(-MAX_TOASTS));
    const timer = setTimeout(() => this.dismissToast(item.id), TOAST_DURATION_MS);
    this.toastTimers.set(item.id, timer);
  }

  private maybeShowSystemNotification(item: AppNotification): void {
    if (
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted' ||
      !this.browserNotificationsEnabled() ||
      typeof document === 'undefined' ||
      !document.hidden
    ) {
      return;
    }
    try {
      const notification = new Notification(item.title, { body: item.message, tag: item.id });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch {
      // Some browsers reject direct Notification construction; in-app toasts remain available.
    }
  }

  private createId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'notification-' + Date.now() + '-' + Math.random().toString(16).slice(2);
  }

  private readPermission(): NotificationPermission {
    if (typeof Notification === 'undefined') {
      return 'denied';
    }
    return Notification.permission;
  }

  private readBrowserPreference(): boolean {
    if (typeof localStorage === 'undefined') {
      return false;
    }
    try {
      return localStorage.getItem(STORAGE_BROWSER_NOTIFY_KEY) === 'true';
    } catch {
      return false;
    }
  }

  private persistBrowserPreference(enabled: boolean): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(STORAGE_BROWSER_NOTIFY_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage failures; the preference still applies for this session.
    }
  }

  private readStoredNotifications(): AppNotification[] {
    if (typeof localStorage === 'undefined') {
      return [];
    }
    try {
      const raw = localStorage.getItem(STORAGE_NOTIFICATIONS_KEY);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed
        .filter((item): item is AppNotification => this.isNotification(item))
        .slice(0, MAX_PERSISTED_NOTIFICATIONS);
    } catch {
      return [];
    }
  }

  private isNotification(value: unknown): value is AppNotification {
    if (!value || typeof value !== 'object') {
      return false;
    }
    const candidate = value as Record<string, unknown>;
    return (
      typeof candidate['id'] === 'string' &&
      typeof candidate['title'] === 'string' &&
      typeof candidate['message'] === 'string' &&
      typeof candidate['createdAt'] === 'number' &&
      typeof candidate['read'] === 'boolean' &&
      ['info', 'success', 'warning', 'error'].includes(String(candidate['level'])) &&
      ['transfer', 'system', 'device'].includes(String(candidate['category']))
    );
  }

  private persistNotifications(): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(
        STORAGE_NOTIFICATIONS_KEY,
        JSON.stringify(this.notifications().slice(0, MAX_PERSISTED_NOTIFICATIONS)),
      );
    } catch {
      // Ignore storage failures; notifications remain in memory.
    }
  }
}
