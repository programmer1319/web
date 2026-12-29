import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { DirectDeviceService } from '../../core/services/direct-device.service';
import { DirectInboxService } from '../../core/services/direct-inbox.service';
import { RuntimeModeService, type RuntimeMode } from '../../core/services/runtime-mode.service';
import { ThemeService, type ThemeMode } from '../../core/services/theme.service';
import { formatBytes } from '../../shared/format.utils';

interface CapabilityRow {
  label: string;
  detail: string;
  ok: boolean;
}

@Component({
  selector: 'app-direct-settings',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './direct-settings.component.html',
})
export class DirectSettingsComponent implements OnInit {
  protected readonly runtimeMode = inject(RuntimeModeService);
  protected readonly deviceService = inject(DirectDeviceService);
  protected readonly inbox = inject(DirectInboxService);
  protected readonly themeService = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  protected readonly nameDraft = signal(this.deviceService.deviceName());
  protected readonly notice = signal<string | null>(null);
  protected readonly storageSummary = signal<string | null>(null);
  protected readonly standalone = signal(this.detectStandalone());
  protected readonly platform = signal(this.detectPlatform());
  protected readonly themeOptions: ReadonlyArray<{ value: ThemeMode; label: string }> = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
  ];
  protected readonly capabilities: ReadonlyArray<CapabilityRow> = this.detectCapabilities();

  ngOnInit(): void {
    void this.loadStorageSummary();
  }

  protected onNameInput(event: Event): void {
    this.nameDraft.set((event.target as HTMLInputElement).value);
  }

  protected saveName(): void {
    this.deviceService.setDeviceName(this.nameDraft());
    this.nameDraft.set(this.deviceService.deviceName());
    this.notice.set('Device name saved. It is shown to the other phone when you send a file.');
  }

  protected setTheme(mode: ThemeMode): void {
    this.themeService.setMode(mode);
  }

  protected switchMode(mode: RuntimeMode): void {
    if (this.runtimeMode.mode() === mode) {
      return;
    }
    this.runtimeMode.setMode(mode);
    if (mode === 'hosted') {
      this.authService.restoreSession();
    }
    void this.router.navigateByUrl('/');
  }

  protected clearInbox(): void {
    void this.inbox.clearAll();
  }

  protected themeOptionClass(mode: ThemeMode): string {
    return this.themeService.mode() === mode
      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
  }

  private async loadStorageSummary(): Promise<void> {
    const estimate = await this.inbox.store.estimateStorage();
    if (estimate.usage === null || estimate.quota === null) {
      this.storageSummary.set('Storage estimate is not available in this browser.');
      return;
    }
    this.storageSummary.set(
      `${formatBytes(estimate.usage)} used of ${formatBytes(estimate.quota)} available to this app.`,
    );
  }

  private detectStandalone(): boolean {
    if (typeof window === 'undefined') {
      return false;
    }
    const nav = navigator as Navigator & { standalone?: boolean };
    return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
  }

  private detectPlatform(): 'ios' | 'android' | 'other' {
    if (typeof navigator === 'undefined') {
      return 'other';
    }
    if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      return 'ios';
    }
    if (/Android/i.test(navigator.userAgent)) {
      return 'android';
    }
    return 'other';
  }

  private detectCapabilities(): CapabilityRow[] {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
      return [];
    }
    const storageObj = navigator.storage as StorageManager & {
      getDirectory?: () => Promise<FileSystemDirectoryHandle>;
    };
    const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
    return [
      {
        label: 'Secure context (HTTPS)',
        detail: window.isSecureContext
          ? 'Enabled. Camera, offline install, and private storage are available.'
          : 'Unavailable. Open LocalShare from its HTTPS address.',
        ok: window.isSecureContext,
      },
      {
        label: 'Direct WebRTC DataChannel',
        detail:
          typeof RTCPeerConnection !== 'undefined'
            ? 'Supported. Transfers run phone to phone without a server.'
            : 'Not supported by this browser.',
        ok: typeof RTCPeerConnection !== 'undefined',
      },
      {
        label: 'Camera QR scanning',
        detail:
          typeof navigator.mediaDevices?.getUserMedia === 'function'
            ? 'Supported. Used only while scanning a code.'
            : 'Not available. Camera permission and HTTPS are required.',
        ok: typeof navigator.mediaDevices?.getUserMedia === 'function',
      },
      {
        label: 'Private file storage (OPFS)',
        detail:
          typeof storageObj?.getDirectory === 'function'
            ? 'Supported. Received files are stored privately on this phone.'
            : 'Unavailable. IndexedDB fallback will be used when possible.',
        ok: typeof storageObj?.getDirectory === 'function',
      },
      {
        label: 'Offline app shell (Service Worker)',
        detail:
          'serviceWorker' in navigator
            ? 'Supported. Install the app once, then use it without internet.'
            : 'Not supported. Offline app launch is unavailable.',
        ok: 'serviceWorker' in navigator,
      },
      {
        label: 'Native file sharing',
        detail:
          typeof nav.canShare === 'function'
            ? 'Supported. Share received files to Files or other apps.'
            : 'Unavailable. Use Download to save received files.',
        ok: typeof nav.canShare === 'function',
      },
    ];
  }
}
