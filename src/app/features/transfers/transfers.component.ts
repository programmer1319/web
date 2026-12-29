import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TransferMode, type TransferDto } from '@localshare/shared';
import { AuthService } from '../../core/services/auth.service';
import { DeviceService } from '../../core/services/device.service';
import { TransferService } from '../../core/services/transfer.service';
import { formatBytes, formatSpeed } from '../../shared/format.utils';
import { SignalingService } from '../../transfer-engine/signaling.service';

@Component({
  selector: 'app-transfers',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Transfers
          </h1>
          <p class="text-sm text-slate-500 dark:text-slate-400">
            Send privately with direct P2P or PC relay.
          </p>
        </div>
        @if (authService.isAuthenticated()) {
          <div class="flex items-center gap-2">
            <span
              class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium"
              [class.border-emerald-200]="signaling.connected()"
              [class.bg-emerald-50]="signaling.connected()"
              [class.text-emerald-800]="signaling.connected()"
              [class.border-amber-200]="!signaling.connected()"
              [class.bg-amber-50]="!signaling.connected()"
              [class.text-amber-800]="!signaling.connected()"
            >
              <span
                class="h-2 w-2 rounded-full"
                [class.bg-emerald-500]="signaling.connected()"
                [class.bg-amber-500]="!signaling.connected()"
              ></span>
              {{ signaling.connected() ? 'Signaling Connected' : 'Signaling Reconnecting' }}
            </span>

            <button
              type="button"
              (click)="refresh()"
              class="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Refresh
            </button>
          </div>
        }
      </div>

      @if (!authService.isAuthenticated()) {
        <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <div class="text-base font-medium text-slate-900 dark:text-white">
            Sign in or pair this device to send and receive private transfers
          </div>
          <a
            routerLink="/devices"
            class="inline-flex rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-slate-900"
          >
            Go to Devices &amp; Sign In
          </a>
        </div>
      } @else {
        <!-- Send Private File Panel -->
        <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 sm:p-6">
          <div>
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">
              Send Private File
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Attempts Direct WebRTC DataChannel first for a single peer, with automatic resumable LAN Relay fallback.
            </p>
          </div>

          @if (peerDevices().length === 0) {
            <div class="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-4 text-xs text-slate-500 dark:text-slate-400">
              No other registered LAN devices found yet. Open <a routerLink="/network" class="underline font-medium">Network &amp; QR Setup</a> on another phone or laptop to pair a peer device.
            </div>
          } @else {
            <div class="flex flex-wrap gap-2">
              @for (dev of peerDevices(); track dev.id) {
                <button
                  type="button"
                  (click)="toggleRecipient(dev.id)"
                  class="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                  [class.border-slate-900]="isSelected(dev.id)"
                  [class.bg-slate-900]="isSelected(dev.id)"
                  [class.text-white]="isSelected(dev.id)"
                  [class.dark:border-white]="isSelected(dev.id)"
                  [class.dark:bg-white]="isSelected(dev.id)"
                  [class.dark:text-slate-900]="isSelected(dev.id)"
                  [class.border-slate-200]="!isSelected(dev.id)"
                  [class.dark:border-slate-700]="!isSelected(dev.id)"
                  [class.text-slate-700]="!isSelected(dev.id)"
                  [class.dark:text-slate-200]="!isSelected(dev.id)"
                >
                  <span
                    class="h-2 w-2 rounded-full"
                    [class.bg-emerald-500]="dev.status === 'ONLINE'"
                    [class.bg-slate-400]="dev.status !== 'ONLINE'"
                  ></span>
                  <span>{{ dev.name }}</span>
                </button>
              }
            </div>

            <div class="flex flex-wrap items-center gap-3">
              <label
                class="inline-flex items-center rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span>{{ selectedFile() ? selectedFile()!.name : 'Choose File...' }}</span>
                <input type="file" class="hidden" (change)="onFilePicked($event)" />
              </label>

              @if (selectedFile(); as f) {
                <span class="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {{ formatSize(f.size) }}
                </span>
              }

              <label class="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  [checked]="preferDirectP2p()"
                  (change)="preferDirectP2p.set(!preferDirectP2p())"
                  class="rounded border-slate-300"
                />
                Prefer Direct P2P
              </label>

              <button
                type="button"
                (click)="sendSelected()"
                [disabled]="!selectedFile() || selectedRecipientIds().length === 0 || sending()"
                class="rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                {{ sending() ? 'Transferring...' : 'Send Privately' }}
              </button>
            </div>
          }
        </section>

        @if (transferService.lastNotice(); as notice) {
          <div class="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200">
            {{ notice }}
          </div>
        }

        @if (transferService.activeProgress(); as prog) {
          <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <span class="rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-2 py-0.5 text-[11px] font-semibold">
                  {{ modeLabel(prog.mode) }}
                </span>
                <span class="font-semibold text-slate-900 dark:text-white truncate">
                  {{ prog.fileName }}
                </span>
              </div>
              <span class="font-mono text-slate-600 dark:text-slate-300">
                {{ prog.percent }}% · {{ formatSize(prog.loadedBytes) }} / {{ formatSize(prog.totalBytes) }}
                @if (prog.speedBytesPerSec > 0) {
                  · {{ formatRate(prog.speedBytesPerSec) }}
                }
                @if (prog.etaSeconds !== null && prog.etaSeconds > 0) {
                  · {{ prog.etaSeconds }}s left
                }
              </span>
            </div>

            <div class="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                class="h-full bg-slate-900 dark:bg-white transition-all"
                [style.width.%]="prog.percent"
              ></div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span class="text-slate-500 dark:text-slate-400">
                {{ prog.detailMessage ?? ('Chunks ' + prog.completedChunks + ' / ' + prog.totalChunks) }}
              </span>
              <div class="flex items-center gap-2">
                @if (prog.phase === 'transferring') {
                  <button
                    type="button"
                    (click)="transferService.pauseTransfer(prog.transferId)"
                    class="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Pause
                  </button>
                }
                @if (prog.phase === 'paused') {
                  <button
                    type="button"
                    (click)="resumeExisting(prog.transferId)"
                    class="rounded-md bg-slate-900 dark:bg-white px-2.5 py-1 text-xs font-medium text-white dark:text-slate-900 cursor-pointer"
                  >
                    Resume
                  </button>
                }
                <button
                  type="button"
                  (click)="transferService.cancelTransfer(prog.transferId)"
                  class="rounded-md border border-rose-200 dark:border-rose-900/60 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        }

        @if (transferService.error(); as err) {
          <div class="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
            {{ err }}
          </div>
        }

        <!-- Incoming & Outgoing Transfers History -->
        <section class="space-y-3">
          <h2 class="text-base font-semibold text-slate-900 dark:text-white">
            Transfer Activity &amp; History ({{ transferService.transfers().length }})
          </h2>

          @if (transferService.transfers().length === 0) {
            <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No private transfers yet.
            </div>
          } @else {
            <div class="space-y-3">
              @for (tr of transferService.transfers(); track tr.id) {
                <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div class="space-y-1 min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase"
                        [class.bg-sky-100]="tr.direction === 'incoming'"
                        [class.text-sky-800]="tr.direction === 'incoming'"
                        [class.bg-slate-100]="tr.direction === 'outgoing'"
                        [class.text-slate-700]="tr.direction === 'outgoing'"
                      >
                        {{ tr.direction }}
                      </span>
                      <span class="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {{ tr.fileName }}
                      </span>
                      <span class="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {{ formatSize(tr.totalSizeBytes) }}
                      </span>
                    </div>

                    <p class="text-xs text-slate-500 dark:text-slate-400">
                      @if (tr.direction === 'incoming') {
                        From <span class="font-medium text-slate-700 dark:text-slate-200">{{ tr.senderDeviceName }}</span>
                      } @else {
                        To
                        @for (rec of tr.recipients; track rec.id; let last = $last) {
                          <span class="font-medium text-slate-700 dark:text-slate-200">{{ rec.recipientDeviceName }}</span>
                          ({{ rec.status }})@if (!last) {, }
                        }
                      }
                      · Mode: <span class="font-medium">{{ modeLabel(tr.mode) }}</span>
                      · Status: <span class="font-medium">{{ tr.status }}</span>
                      · Chunks: <span class="font-mono">{{ tr.completedChunksCount }}/{{ tr.totalChunks }}</span>
                    </p>
                  </div>

                  <div class="flex flex-wrap items-center gap-2 shrink-0">
                    @if (tr.direction === 'outgoing' && (tr.status === 'PAUSED' || tr.status === 'FAILED')) {
                      @if (transferService.hasLocalFileForResume(tr.id)) {
                        <button
                          type="button"
                          (click)="resumeExisting(tr.id)"
                          class="rounded-lg bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 cursor-pointer"
                        >
                          Resume
                        </button>
                      } @else {
                        <label
                          class="rounded-lg bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 cursor-pointer"
                        >
                          <span>Reselect File to Resume</span>
                          <input type="file" class="hidden" (change)="onReselectResume(tr.id, $event)" />
                        </label>
                      }
                    }

                    @if (tr.direction === 'incoming') {
                      @if (myRecipientStatus(tr) === 'PENDING') {
                        <button
                          type="button"
                          (click)="transferService.acceptTransfer(tr.id)"
                          class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          (click)="transferService.rejectTransfer(tr.id)"
                          class="rounded-lg border border-rose-200 dark:border-rose-900/60 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 cursor-pointer"
                        >
                          Reject
                        </button>
                      }
                      @if ((myRecipientStatus(tr) === 'ACCEPTED' || myRecipientStatus(tr) === 'COMPLETED') && tr.hasPayloadReady) {
                        <button
                          type="button"
                          (click)="transferService.downloadTransfer(tr)"
                          class="rounded-lg bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                        >
                          Download
                        </button>
                      }
                    }

                    @if (tr.status === 'PENDING' || tr.status === 'ACCEPTED' || tr.status === 'TRANSFERRING' || tr.status === 'PAUSED') {
                      <button
                        type="button"
                        (click)="transferService.cancelTransfer(tr.id)"
                        class="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Cancel
                      </button>
                    }
                  </div>
                </div>
              }
            </div>
          }
        </section>
      }
    </div>
  `,
})
export class TransfersComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  protected readonly deviceService = inject(DeviceService);
  protected readonly transferService = inject(TransferService);
  protected readonly signaling = inject(SignalingService);

  protected readonly selectedRecipientIds = signal<string[]>([]);
  protected readonly selectedFile = signal<File | null>(null);
  protected readonly sending = signal(false);
  protected readonly preferDirectP2p = signal(true);

  protected readonly peerDevices = computed(() => {
    const myId = this.authService.device()?.id;
    return this.deviceService.devices().filter((d) => d.id !== myId && !d.isBlocked);
  });

  protected readonly formatSize = formatBytes;
  protected readonly formatRate = formatSpeed;

  ngOnInit(): void {
    if (this.authService.isAuthenticated()) {
      this.signaling.connect();
      this.refresh();
    }
  }

  protected refresh(): void {
    this.deviceService.refreshDevices();
    this.transferService.refreshTransfers();
  }

  protected toggleRecipient(deviceId: string): void {
    this.selectedRecipientIds.update((ids) =>
      ids.includes(deviceId) ? ids.filter((id) => id !== deviceId) : [...ids, deviceId],
    );
  }

  protected isSelected(deviceId: string): boolean {
    return this.selectedRecipientIds().includes(deviceId);
  }

  protected onFilePicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile.set(input.files?.[0] ?? null);
  }

  protected async sendSelected(): Promise<void> {
    const file = this.selectedFile();
    const recipients = this.selectedRecipientIds();
    if (!file || recipients.length === 0) return;

    this.sending.set(true);
    try {
      await this.transferService.sendPrivateFile(file, recipients, this.preferDirectP2p());
      this.selectedFile.set(null);
    } finally {
      this.sending.set(false);
    }
  }

  protected resumeExisting(transferId: string): void {
    void this.transferService.resumeTransfer(transferId);
  }

  protected onReselectResume(transferId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      void this.transferService.resumeTransfer(transferId, file);
    }
    input.value = '';
  }

  protected myRecipientStatus(tr: TransferDto): string {
    const myId = this.authService.device()?.id;
    return tr.recipients.find((r) => r.recipientDeviceId === myId)?.status ?? tr.status;
  }

  protected modeLabel(mode: TransferMode | string): string {
    if (mode === TransferMode.DIRECT_P2P) return 'Direct P2P';
    if (mode === TransferMode.NEGOTIATING) return 'Connecting';
    return 'LAN Relay';
  }
}
