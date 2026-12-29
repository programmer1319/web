import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NetworkService } from '../../core/services/network.service';

@Component({
  selector: 'app-network-setup',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Network
          </h1>
          <p class="text-sm text-slate-500 dark:text-slate-400">
            Connect nearby devices over Wi-Fi or mobile hotspots via QR, PIN, or manual IP — no internet required.
          </p>
        </div>
        <button
          type="button"
          (click)="networkService.refreshAll()"
          [disabled]="networkService.loading()"
          class="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {{ networkService.loading() ? 'Refreshing...' : 'Re-run Diagnostics' }}
        </button>
      </div>

      @if (networkService.error(); as err) {
        <div class="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-800 dark:text-rose-200">
          <div class="font-medium">Server Unreachable</div>
          <p class="mt-1">{{ err }}</p>
        </div>
      }

      <!-- QR + Pairing PIN & Manual IP Connect -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-5 sm:p-6">
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 class="text-base font-semibold text-slate-900 dark:text-white">
                Connect Another Device (QR &amp; PIN)
              </h2>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Scan from a phone or tablet on the same Wi-Fi or hotspot. QR codes contain only a short-lived token — never permanent credentials.
              </p>
            </div>
            @if (networkService.status(); as st) {
              <span
                class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium"
                [class.bg-emerald-100]="st.httpsEnabled"
                [class.text-emerald-800]="st.httpsEnabled"
                [class.bg-amber-100]="!st.httpsEnabled"
                [class.text-amber-800]="!st.httpsEnabled"
              >
                {{ st.protocol.toUpperCase() }} :{{ st.port }}
              </span>
            }
          </div>

          @if (networkService.connectionInfo(); as info) {
            <div class="flex flex-col sm:flex-row items-center gap-6">
              <div class="rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2.5 shrink-0">
                <img
                  [src]="info.qrDataUrl"
                  alt="LocalShare connection QR code"
                  class="w-44 h-44 block"
                />
              </div>

              <div class="space-y-3 w-full">
                <div>
                  <div class="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Primary LAN URL
                  </div>
                  <div class="mt-1 flex items-center gap-2">
                    <code class="text-sm font-mono font-semibold text-slate-900 dark:text-white break-all">
                      {{ info.serverUrl }}
                    </code>
                    <button
                      type="button"
                      (click)="copyText(info.serverUrl, 'url')"
                      class="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    >
                      {{ copiedKey() === 'url' ? 'Copied' : 'Copy' }}
                    </button>
                  </div>
                </div>

                <div>
                  <div class="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Short-Lived Pairing PIN
                  </div>
                  <div class="mt-1 flex items-center gap-2">
                    <span class="text-2xl font-mono font-bold tracking-[0.25em] text-slate-900 dark:text-white">
                      {{ info.pairingPin }}
                    </span>
                    <button
                      type="button"
                      (click)="copyText(info.pairingPin, 'pin')"
                      class="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {{ copiedKey() === 'pin' ? 'Copied' : 'Copy' }}
                    </button>
                  </div>
                  <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Expires at {{ formatTime(info.pairingExpiresAt) }}
                  </p>
                </div>

                @if (info.alternateUrls.length > 0) {
                  <div>
                    <div class="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Other Detected LAN URLs
                    </div>
                    <div class="mt-1 flex flex-wrap gap-1.5">
                      @for (alt of info.alternateUrls; track alt) {
                        <code class="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-mono text-slate-700 dark:text-slate-300">
                          {{ alt }}
                        </code>
                      }
                    </div>
                  </div>
                }
              </div>
            </div>
          } @else {
            <div
              class="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-3"
            >
              <div class="text-sm font-medium text-slate-700 dark:text-slate-200">
                Sign in as administrator on the PC host to show the pairing QR &amp; PIN
              </div>
              <p class="mx-auto max-w-md text-xs text-slate-500 dark:text-slate-400">
                For safety, pairing credentials are only issued to an authenticated administrator session on this host.
                Open Devices on the PC host and sign in with your admin account.
              </p>
              <a
                routerLink="/devices"
                class="inline-flex rounded-lg bg-slate-900 dark:bg-white px-3.5 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90"
              >
                Go to Devices &amp; Sign In
              </a>
            </div>
          }
        </section>

        <!-- Manual IP Connection & Host Probe -->
        <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-5 sm:p-6">
          <div>
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">
              Manual Server IP Connection
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Connect to a specific LocalShare PC host IP and port (e.g., <code class="font-mono">http://192.168.1.42:4201</code>). Leave blank to use the current origin.
            </p>
          </div>

          <form (ngSubmit)="testManualConnection()" class="space-y-3">
            <label class="block text-xs font-medium text-slate-600 dark:text-slate-300">
              PC Server URL
            </label>
            <div class="flex gap-2">
              <input
                type="text"
                name="manualUrl"
                [(ngModel)]="manualUrlInput"
                placeholder="http://192.168.x.x:4201"
                class="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-400"
              />
              <button
                type="submit"
                class="rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
              >
                Test &amp; Connect
              </button>
            </div>
          </form>

          @if (networkService.manualProbeResult().state !== 'idle') {
            <div
              class="rounded-lg p-3 text-xs border"
              [class.bg-emerald-50]="networkService.manualProbeResult().state === 'reachable'"
              [class.border-emerald-200]="networkService.manualProbeResult().state === 'reachable'"
              [class.text-emerald-800]="networkService.manualProbeResult().state === 'reachable'"
              [class.bg-rose-50]="networkService.manualProbeResult().state === 'unreachable'"
              [class.border-rose-200]="networkService.manualProbeResult().state === 'unreachable'"
              [class.text-rose-800]="networkService.manualProbeResult().state === 'unreachable'"
              [class.bg-slate-50]="networkService.manualProbeResult().state === 'probing'"
              [class.border-slate-200]="networkService.manualProbeResult().state === 'probing'"
            >
              {{ networkService.manualProbeResult().message }}
            </div>
          }

          @if (networkService.connectionInfo(); as info) {
            <div class="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
              <div class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Hotspot &amp; Router Guidance
              </div>
              <ul class="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                @for (tip of info.hotspotTips; track tip) {
                  <li>{{ tip }}</li>
                }
              </ul>
            </div>
          }
        </section>
      </div>

      <!-- Unified Server + Client Diagnostics -->
      <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 sm:p-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">
              Connectivity &amp; Capability Diagnostics
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Combines live PC host checks with this browser's actual API and secure-context capabilities.
            </p>
          </div>
          @if (networkService.diagnostics(); as diag) {
            <span class="text-xs text-slate-500 dark:text-slate-400">
              Client IP seen by server: <code class="font-mono">{{ diag.clientObservedIp ?? 'unknown' }}</code>
            </span>
          }
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          @for (check of allDiagnosticChecks(); track check.id) {
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-sm font-medium text-slate-900 dark:text-white">
                  {{ check.label }}
                </span>
                <span
                  class="rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase"
                  [class.bg-emerald-100]="check.status === 'pass'"
                  [class.text-emerald-800]="check.status === 'pass'"
                  [class.bg-amber-100]="check.status === 'warn'"
                  [class.text-amber-800]="check.status === 'warn'"
                  [class.bg-rose-100]="check.status === 'fail'"
                  [class.text-rose-800]="check.status === 'fail'"
                  [class.bg-slate-100]="check.status === 'info'"
                  [class.text-slate-700]="check.status === 'info'"
                >
                  {{ check.status }}
                </span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-300">{{ check.detail }}</p>
              @if (check.remediation) {
                <p class="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-md px-2.5 py-1.5 mt-1">
                  Action: {{ check.remediation }}
                </p>
              }
            </div>
          }
        </div>
      </section>

      <!-- Firewall & Local HTTPS Setup -->
      @if (networkService.connectionInfo(); as info) {
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">
              Firewall Guidance ({{ info.firewallGuidance.platform }})
            </h2>
            <p class="text-xs text-slate-600 dark:text-slate-300">
              {{ info.firewallGuidance.summary }}
            </p>
            @for (cmd of info.firewallGuidance.commands; track cmd) {
              <div class="rounded-lg bg-slate-950 text-slate-100 p-3 font-mono text-xs overflow-x-auto flex items-start justify-between gap-2">
                <span>{{ cmd }}</span>
                <button
                  type="button"
                  (click)="copyText(cmd, cmd)"
                  class="rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800 shrink-0 cursor-pointer"
                >
                  {{ copiedKey() === cmd ? 'Copied' : 'Copy' }}
                </button>
              </div>
            }
          </section>

          <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">
              Local HTTPS &amp; Root CA
            </h2>
            <p class="text-xs text-slate-600 dark:text-slate-300">
              {{ info.httpsGuidance.summary }}
            </p>
            @if (info.httpsGuidance.caDownloadPath) {
              <a
                [href]="info.httpsGuidance.caDownloadPath"
                class="inline-flex items-center rounded-lg bg-slate-900 dark:bg-white px-3.5 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90"
              >
                Download LocalShare Root CA (.pem)
              </a>
            } @else {
              <div class="rounded-lg bg-slate-950 text-slate-100 p-3 font-mono text-xs">
                npm run certs:generate
              </div>
            }
          </section>
        </div>
      }

      <!-- Detected PC Network Interfaces -->
      @if (networkService.interfaces(); as ifaces) {
        <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <h2 class="text-base font-semibold text-slate-900 dark:text-white">
            Detected PC Network Interfaces
          </h2>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th class="py-2 pr-4 font-medium">Interface</th>
                  <th class="py-2 pr-4 font-medium">Type</th>
                  <th class="py-2 pr-4 font-medium">Address</th>
                  <th class="py-2 pr-4 font-medium">Family</th>
                  <th class="py-2 font-medium">Role</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800/70">
                @for (item of ifaces.interfaces; track item.name + item.address) {
                  <tr>
                    <td class="py-2 pr-4 font-medium text-slate-900 dark:text-white">{{ item.name }}</td>
                    <td class="py-2 pr-4 capitalize text-slate-600 dark:text-slate-300">{{ item.kind }}</td>
                    <td class="py-2 pr-4 font-mono text-slate-700 dark:text-slate-200">{{ item.address }}</td>
                    <td class="py-2 pr-4 text-slate-600 dark:text-slate-300">{{ item.family }}</td>
                    <td class="py-2">
                      @if (item.isPrimaryCandidate) {
                        <span class="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[11px] font-medium">
                          Primary LAN
                        </span>
                      } @else if (item.internal) {
                        <span class="text-slate-400">Loopback</span>
                      } @else {
                        <span class="text-slate-500 dark:text-slate-400">Secondary</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    </div>
  `,
})
export class NetworkSetupComponent implements OnInit {
  protected readonly networkService = inject(NetworkService);
  protected readonly copiedKey = signal<string | null>(null);
  protected manualUrlInput = '';

  protected readonly allDiagnosticChecks = computed(() => {
    const serverChecks = this.networkService.diagnostics()?.checks ?? [];
    const clientChecks = this.networkService.buildClientDiagnosticChecks();
    return [...serverChecks, ...clientChecks];
  });

  ngOnInit(): void {
    this.manualUrlInput = this.networkService.customServerUrl();
    this.networkService.refreshAll();
  }

  protected testManualConnection(): void {
    this.networkService.probeManualServer(this.manualUrlInput);
  }

  protected copyText(value: string, key: string): void {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value).then(() => {
        this.copiedKey.set(key);
        setTimeout(() => {
          if (this.copiedKey() === key) {
            this.copiedKey.set(null);
          }
        }, 1800);
      });
    }
  }

  protected formatTime(iso: string): string {
    try {
      return new Date(iso).toLocaleTimeString();
    } catch {
      return iso;
    }
  }
}
