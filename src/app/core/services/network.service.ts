import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import type {
  NetworkConnectionInfoResponse,
  NetworkDiagnosticCheck,
  NetworkDiagnosticsResponse,
  NetworkInterfacesResponse,
  NetworkStatusResponse,
} from '@localshare/shared';
import { catchError, forkJoin, of } from 'rxjs';

const STORAGE_SERVER_URL_KEY = 'localshare.customServerUrl';

export interface ClientCapabilities {
  isSecureContext: boolean;
  navigatorOnline: boolean;
  hasWebSocket: boolean;
  hasWebRTC: boolean;
  hasFileSystemAccess: boolean;
  hasOpfs: boolean;
  hasIndexedDb: boolean;
  hasServiceWorker: boolean;
  hasSubtleCrypto: boolean;
  currentOrigin: string;
}

@Injectable({ providedIn: 'root' })
export class NetworkService {
  private readonly http = inject(HttpClient);

  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly status = signal<NetworkStatusResponse | null>(null);
  readonly interfaces = signal<NetworkInterfacesResponse | null>(null);
  readonly connectionInfo = signal<NetworkConnectionInfoResponse | null>(null);
  readonly diagnostics = signal<NetworkDiagnosticsResponse | null>(null);
  readonly clientCapabilities = signal<ClientCapabilities>(this.detectClientCapabilities());
  readonly customServerUrl = signal<string>(this.readSavedServerUrl());
  readonly manualProbeResult = signal<{
    state: 'idle' | 'probing' | 'reachable' | 'unreachable';
    message: string;
  }>({ state: 'idle', message: '' });

  private readonly onlineHandler = (): void => {
    this.clientCapabilities.set(this.detectClientCapabilities());
    this.refreshAll();
  };

  private readonly offlineHandler = (): void => {
    this.clientCapabilities.set(this.detectClientCapabilities());
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onlineHandler);
      window.addEventListener('offline', this.offlineHandler);
    }
  }

  private readSavedServerUrl(): string {
    try {
      return localStorage.getItem(STORAGE_SERVER_URL_KEY) ?? '';
    } catch {
      return '';
    }
  }

  getApiBase(): string {
    const custom = this.customServerUrl().trim().replace(/\/+$/, '');
    return custom ? `${custom}/api/v1` : '/api/v1';
  }

  setCustomServerUrl(url: string): void {
    const normalized = url.trim().replace(/\/+$/, '');
    this.customServerUrl.set(normalized);
    try {
      if (normalized) {
        localStorage.setItem(STORAGE_SERVER_URL_KEY, normalized);
      } else {
        localStorage.removeItem(STORAGE_SERVER_URL_KEY);
      }
    } catch {
      // Ignore storage errors in restricted private browsing modes
    }
  }

  detectClientCapabilities(): ClientCapabilities {
    const hasWindow = typeof window !== 'undefined';
    const hasNavigator = typeof navigator !== 'undefined';
    const storageObj = hasNavigator
      ? (navigator.storage as StorageManager & { getDirectory?: unknown } | undefined)
      : undefined;

    return {
      isSecureContext: hasWindow ? Boolean(window.isSecureContext) : false,
      navigatorOnline: hasNavigator ? navigator.onLine : true,
      hasWebSocket: typeof WebSocket !== 'undefined',
      hasWebRTC: typeof RTCPeerConnection !== 'undefined',
      hasFileSystemAccess: hasWindow && 'showSaveFilePicker' in window,
      hasOpfs: Boolean(storageObj && typeof storageObj.getDirectory === 'function'),
      hasIndexedDb: typeof indexedDB !== 'undefined',
      hasServiceWorker: hasNavigator && 'serviceWorker' in navigator,
      hasSubtleCrypto: typeof crypto !== 'undefined' && Boolean(crypto.subtle),
      currentOrigin: hasWindow ? window.location.origin : '',
    };
  }

  buildClientDiagnosticChecks(): NetworkDiagnosticCheck[] {
    const caps = this.clientCapabilities();
    const checks: NetworkDiagnosticCheck[] = [];

    checks.push({
      id: 'browser-network',
      label: 'Device Network Link',
      status: caps.navigatorOnline ? 'pass' : 'fail',
      detail: caps.navigatorOnline
        ? 'Browser reports an active local network interface (note: internet is NOT required).'
        : 'Browser reports completely offline — check Wi-Fi or hotspot connection.',
      remediation: caps.navigatorOnline
        ? undefined
        : 'Join the same Wi-Fi router or mobile hotspot as the PC host.',
    });

    checks.push({
      id: 'secure-context',
      label: 'Browser Secure Context',
      status: caps.isSecureContext ? 'pass' : 'warn',
      detail: caps.isSecureContext
        ? `Origin ${caps.currentOrigin} is a Secure Context (PWA install, OPFS, WebCrypto available).`
        : `Origin ${caps.currentOrigin} is NOT a Secure Context. Browsers disable PWA install, OPFS, and crypto.subtle on non-localhost HTTP.`,
      remediation: caps.isSecureContext
        ? undefined
        : 'Enable Local HTTPS on the PC host (npm run certs:generate + HTTPS_ENABLED=true) and install the LocalShare Root CA on this device.',
    });

    checks.push({
      id: 'webrtc-api',
      label: 'WebRTC DataChannel Support',
      status: caps.hasWebRTC ? 'pass' : 'warn',
      detail: caps.hasWebRTC
        ? 'RTCPeerConnection is available for direct LAN P2P transfers.'
        : 'WebRTC is unavailable in this browser; transfers will automatically use the PC-hosted LAN relay.',
    });

    checks.push({
      id: 'websocket-api',
      label: 'WebSocket Signaling Support',
      status: caps.hasWebSocket ? 'pass' : 'fail',
      detail: caps.hasWebSocket
        ? 'WebSocket API is available for Socket.IO signaling and live presence.'
        : 'WebSocket API is unavailable in this browser.',
    });

    const storageMode = caps.hasFileSystemAccess
      ? 'File System Access API (direct disk streaming)'
      : caps.hasOpfs
        ? 'OPFS (Origin Private File System)'
        : caps.hasIndexedDb
          ? 'IndexedDB chunk buffer fallback'
          : 'In-memory Blob only (limited file size)';

    checks.push({
      id: 'storage-api',
      label: 'Browser Large-File Storage Capability',
      status: caps.hasFileSystemAccess || caps.hasOpfs ? 'pass' : 'warn',
      detail: `Best available receive storage: ${storageMode}.`,
      remediation:
        caps.hasFileSystemAccess || caps.hasOpfs
          ? undefined
          : 'Desktop Chrome/Edge over HTTPS/localhost provides direct disk streaming for multi-GB files.',
    });

    return checks;
  }

  refreshAll(): void {
    this.loading.set(true);
    this.error.set(null);
    this.clientCapabilities.set(this.detectClientCapabilities());
    const base = this.getApiBase();

    forkJoin({
      status: this.http.get<NetworkStatusResponse>(`${base}/network/status`),
      interfaces: this.http.get<NetworkInterfacesResponse>(`${base}/network/interfaces`),
      // Pairing QR/PIN are admin-only; guests and signed-out visitors still get status/diagnostics.
      connectionInfo: this.http
        .get<NetworkConnectionInfoResponse>(`${base}/network/connection-info`)
        .pipe(catchError(() => of(null))),
      diagnostics: this.http.get<NetworkDiagnosticsResponse>(`${base}/network/diagnostics`),
    })
      .pipe(
        catchError((err: unknown) => {
          this.error.set(
            err instanceof Error
              ? err.message
              : 'Unable to reach LocalShare server network endpoints. Check PC server status, LAN IP, and firewall.',
          );
          return of(null);
        }),
      )
      .subscribe((result) => {
        this.loading.set(false);
        if (!result) {
          return;
        }
        this.status.set(result.status);
        this.interfaces.set(result.interfaces);
        this.connectionInfo.set(result.connectionInfo);
        this.diagnostics.set(result.diagnostics);
      });
  }

  probeManualServer(rawUrl: string): void {
    const trimmed = rawUrl.trim().replace(/\/+$/, '');
    if (!trimmed) {
      this.setCustomServerUrl('');
      this.manualProbeResult.set({
        state: 'reachable',
        message: 'Reset to current origin.',
      });
      this.refreshAll();
      return;
    }

    let normalized = trimmed;
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `http://${normalized}`;
    }

    this.manualProbeResult.set({
      state: 'probing',
      message: `Testing reachability of ${normalized}...`,
    });

    this.http
      .get(`${normalized}/api/v1/health`)
      .pipe(
        catchError(() => {
          this.manualProbeResult.set({
            state: 'unreachable',
            message: `Could not reach ${normalized}/api/v1/health. Verify the PC server is running, both devices share the same Wi-Fi/hotspot, and firewall port is open (or check hotspot client isolation).`,
          });
          return of(null);
        }),
      )
      .subscribe((res) => {
        if (!res) return;
        this.setCustomServerUrl(normalized);
        this.manualProbeResult.set({
          state: 'reachable',
          message: `Connected to LocalShare host at ${normalized}.`,
        });
        this.refreshAll();
      });
  }
}
