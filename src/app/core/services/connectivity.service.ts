import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { HealthService } from './health.service';

@Injectable({ providedIn: 'root' })
export class ConnectivityService implements OnDestroy {
  private readonly healthService = inject(HealthService);

  readonly browserOnline = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  readonly dismissed = signal(false);

  readonly isOffline = computed(
    () => !this.browserOnline() || this.healthService.state() === 'offline',
  );
  readonly showOfflineBanner = computed(() => this.isOffline() && !this.dismissed());

  private readonly handleOnline = (): void => {
    this.browserOnline.set(true);
    this.dismissed.set(false);
    this.healthService.refresh();
  };

  private readonly handleOffline = (): void => {
    this.browserOnline.set(false);
    this.dismissed.set(false);
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }
  }

  dismissBanner(): void {
    this.dismissed.set(true);
  }

  retry(): void {
    this.dismissed.set(false);
    this.browserOnline.set(typeof navigator === 'undefined' ? true : navigator.onLine);
    this.healthService.refresh();
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
  }
}
