import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  TransferMode,
  TransferStatus,
  type DeviceStatus,
  type TransferDto,
} from '@localshare/shared';
import { AuthService } from '../../core/services/auth.service';
import { DeviceService } from '../../core/services/device.service';
import { FileService } from '../../core/services/file.service';
import { NotificationService } from '../../core/services/notification.service';
import { TransferService } from '../../core/services/transfer.service';
import { formatBytes, formatDuration, formatSpeed } from '../../shared/format.utils';
import type { EngineProgressSnapshot } from '../../transfer-engine/hybrid-transfer.engine';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="space-y-5">
      <div class="flex items-center justify-between gap-4">
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-[0.16em] text-sky-600 dark:text-sky-400">
            LocalShare
          </p>
          <h1 class="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {{ authService.isAuthenticated() ? 'Share files' : 'Welcome' }}
          </h1>
          <p class="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {{ authService.isAuthenticated() ? 'Send privately or publish to this PC.' : 'Local sharing, no internet needed.' }}
          </p>
        </div>
        <button
          type="button"
          (click)="refresh()"
          aria-label="Refresh home"
          title="Refresh"
          class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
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
            <path d="M20 6v5h-5M4 18v-5h5" />
            <path d="M6.1 9a7 7 0 0 1 11.6-2.6L20 11M4 13l2.3 4.6A7 7 0 0 0 18 15" />
          </svg>
        </button>
      </div>

      @if (transferService.activeProgress(); as progress) {
        <section
          class="space-y-3 rounded-2xl border border-sky-200 bg-white p-4 dark:border-sky-900/60 dark:bg-slate-900"
        >
          <div class="flex items-start justify-between gap-4">
            <div class="min-w-0">
              <div class="text-[11px] font-medium uppercase tracking-wider text-sky-600 dark:text-sky-400">
                {{ phaseLabel(progress.phase) }}
              </div>
              <div class="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-white">
                {{ progress.fileName }}
              </div>
              <div class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {{ modeLabel(progress.mode) }} &middot;
                {{ formatSize(progress.loadedBytes) }} / {{ formatSize(progress.totalBytes) }}
                @if (progress.totalChunks > 0) {
                  &middot; {{ progress.completedChunks }}/{{ progress.totalChunks }} chunks
                }
              </div>
            </div>
            <div class="shrink-0 text-right">
              <div class="text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                {{ progress.percent }}%
              </div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400">
                {{ formatSpeedValue(progress.speedBytesPerSec) }}
                @if (progress.etaSeconds !== null) {
                  &middot; ETA {{ formatDurationValue(progress.etaSeconds) }}
                }
              </div>
            </div>
          </div>
          <div class="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              class="h-full rounded-full bg-sky-500 transition-all duration-300"
              [style.width.%]="progress.percent"
            ></div>
          </div>
        </section>
      }

      @if (incomingPending().length > 0) {
        <section
          class="flex items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900/60 dark:bg-sky-950/30"
        >
          <div class="min-w-0 flex-1">
            <div class="text-sm font-semibold text-sky-900 dark:text-sky-100">
              {{ incomingPending().length }} incoming request{{ incomingPending().length === 1 ? '' : 's' }}
            </div>
            <p class="mt-0.5 truncate text-xs text-sky-700 dark:text-sky-300">
              {{ incomingPending()[0]?.fileName }} from {{ incomingPending()[0]?.senderDeviceName }}
            </p>
          </div>
          <a
            routerLink="/transfers"
            class="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-700"
          >
            Review
          </a>
        </section>
      }

      <section
        (dragover)="onDragOver($event)"
        (dragleave)="onDragLeave($event)"
        (drop)="onDrop($event)"
        class="relative overflow-hidden rounded-3xl border-2 border-dashed px-5 py-7 text-center transition-colors duration-200 sm:px-7 sm:py-9"
        [class.border-sky-500]="dragging()"
        [class.bg-sky-50]="dragging()"
        [class.dark:bg-sky-950/40]="dragging()"
        [class.border-slate-200]="!dragging()"
        [class.dark:border-slate-800]="!dragging()"
        [class.bg-white]="!dragging()"
        [class.dark:bg-slate-900]="!dragging()"
      >
        <div class="mx-auto flex max-w-md flex-col items-center">
          <div
            class="relative inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950 dark:text-sky-300"
            aria-hidden="true"
          >
            <span
              class="absolute inset-0 rounded-2xl border border-sky-400/30"
              [class.animate-ping]="dragging()"
            ></span>
            <svg
              class="h-7 w-7"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M12 16V4" />
              <path d="m7 9 5-5 5 5" />
              <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
            </svg>
          </div>

          @if (!authService.isAuthenticated()) {
            <h2 class="mt-4 text-lg font-semibold text-slate-900 dark:text-white">Quick Share</h2>
            <p class="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Sign in or pair this device to send files over your local network.
            </p>
            <a
              routerLink="/devices"
              class="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-slate-900"
            >
              Sign in or pair device
            </a>
          } @else {
            <h2 class="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
              {{ dragging() ? 'Release to share' : 'Quick Share' }}
            </h2>
            <p class="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Publish a file to this PC's Public Library, or pick a private transfer below.
            </p>

            @if (fileService.uploadProgress(); as upload) {
              <div class="mt-4 w-full space-y-1.5">
                <div class="flex items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                  <span class="truncate font-medium">{{ upload.fileName }}</span>
                  <span class="shrink-0 tabular-nums">
                    {{ upload.percent }}% &middot; {{ formatSpeedValue(upload.speedBytesPerSec) }}
                  </span>
                </div>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    class="h-full rounded-full bg-sky-500 transition-all duration-200"
                    [style.width.%]="upload.percent"
                  ></div>
                </div>
              </div>
            }

            <input #fileInput type="file" class="hidden" (change)="onFileSelected($event)" />
            <button
              type="button"
              (click)="fileInput.click()"
              class="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-slate-900 px-5 text-sm font-medium text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-slate-900 cursor-pointer"
            >
              Choose file
            </button>

            <div class="mt-2 grid w-full grid-cols-2 gap-2">
              <a
                routerLink="/transfers"
                class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Private
                <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {{ peerDevices().length }}
                </span>
              </a>
              <a
                routerLink="/library"
                class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Library
                <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {{ fileService.totalCount() }}
                </span>
              </a>
            </div>
          }
        </div>
      </section>

      @if (authService.isAuthenticated()) {
        <section
          class="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <div class="flex items-center justify-between gap-3">
            <div>
              <h2 class="text-sm font-semibold text-slate-900 dark:text-white">Nearby devices</h2>
              <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {{ onlinePeerCount() }} online &middot; {{ peerDevices().length }} paired
              </p>
            </div>
            <a
              routerLink="/devices"
              class="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-medium text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/40"
            >
              Manage
            </a>
          </div>

          @if (peerDevices().length === 0) {
            <div class="mt-3 flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-3 dark:bg-slate-800/60">
              <p class="text-xs text-slate-500 dark:text-slate-400">
                No other devices paired yet.
              </p>
              <a
                routerLink="/devices"
                class="shrink-0 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                Pair one
              </a>
            </div>
          } @else {
            <div
              class="mt-3 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              @for (device of peerDevices(); track device.id; let index = $index) {
                <a
                  routerLink="/transfers"
                  class="flex w-20 shrink-0 flex-col items-center gap-1.5 rounded-2xl p-2 text-center transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                  [title]="'Send a private file to ' + device.name"
                >
                  <span
                    class="relative inline-flex h-12 w-12 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm"
                    [class]="avatarClass(index)"
                  >
                    {{ deviceInitials(device.name) }}
                    <span
                      class="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white dark:border-slate-900"
                      [class.bg-emerald-500]="device.status === 'ONLINE'"
                      [class.bg-slate-400]="device.status !== 'ONLINE'"
                    ></span>
                  </span>
                  <span class="w-full truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    {{ device.name }}
                  </span>
                  <span class="text-[10px] text-slate-400 dark:text-slate-500">
                    {{ device.status === 'ONLINE' ? 'Send' : deviceStatusLabel(device.status) }}
                  </span>
                </a>
              }
            </div>
          }
        </section>

        <section
          class="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        >
          <div class="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <h2 class="text-sm font-semibold text-slate-900 dark:text-white">Recent transfers</h2>
            <a
              routerLink="/transfers"
              class="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-medium text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950/40"
            >
              View all
            </a>
          </div>

          @if (recentTransfers().length === 0) {
            <p class="px-4 py-5 text-xs text-slate-500 dark:text-slate-400">
              No private transfers yet.
            </p>
          } @else {
            <ul class="divide-y divide-slate-100 dark:divide-slate-800">
              @for (transfer of recentTransfers(); track transfer.id) {
                <li class="flex items-center gap-3 px-4 py-3">
                  <span
                    class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                    [class]="directionClass(transfer.direction)"
                  >
                    {{ transfer.direction === 'incoming' ? '&darr;' : '&uarr;' }}
                  </span>
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-xs font-medium text-slate-900 dark:text-white">
                      {{ transfer.fileName }}
                    </div>
                    <div class="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {{ transfer.direction === 'incoming' ? 'From ' + transfer.senderDeviceName : 'To ' + recipientSummary(transfer) }} &middot; {{ formatSize(transfer.totalSizeBytes) }}
                    </div>
                  </div>
                  <span
                    class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                    [class]="statusClass(transfer.status)"
                  >
                    {{ transfer.status }}
                  </span>
                </li>
              }
            </ul>
          }
        </section>
      }
    </div>
  `,
})
export class DashboardComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  protected readonly deviceService = inject(DeviceService);
  protected readonly fileService = inject(FileService);
  protected readonly transferService = inject(TransferService);
  private readonly notificationService = inject(NotificationService);

  protected readonly dragging = signal(false);
  protected readonly formatSize = formatBytes;
  protected readonly formatSpeedValue = formatSpeed;
  protected readonly formatDurationValue = formatDuration;

  protected readonly peerDevices = computed(() => {
    const myId = this.authService.device()?.id;
    return this.deviceService.devices().filter((device) => device.id !== myId && !device.isBlocked);
  });

  protected readonly onlinePeerCount = computed(
    () => this.peerDevices().filter((device) => device.status === 'ONLINE').length,
  );

  protected readonly incomingPending = computed(() =>
    this.transferService
      .transfers()
      .filter(
        (transfer) =>
          transfer.direction === 'incoming' &&
          transfer.recipients.some((recipient) => recipient.status === 'PENDING'),
      ),
  );

  protected readonly recentTransfers = computed(() => this.transferService.transfers().slice(0, 3));

  private readonly avatarClasses = [
    'bg-sky-500',
    'bg-emerald-500',
    'bg-violet-500',
    'bg-amber-500',
    'bg-rose-500',
  ];

  ngOnInit(): void {
    this.refresh();
  }

  protected refresh(): void {
    if (this.authService.isAuthenticated()) {
      this.deviceService.refreshDevices();
      this.fileService.refreshPublicFiles();
      this.transferService.refreshTransfers();
    }
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (this.authService.isAuthenticated()) {
      this.dragging.set(true);
    }
  }

  protected onDragLeave(event: DragEvent): void {
    const related = event.relatedTarget as Node | null;
    const current = event.currentTarget as Node | null;
    if (related && current?.contains(related)) {
      return;
    }
    this.dragging.set(false);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      this.publishFile(file);
    }
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      this.publishFile(file);
    }
  }

  protected phaseLabel(phase: EngineProgressSnapshot['phase']): string {
    switch (phase) {
      case 'hashing':
        return 'Hashing file';
      case 'negotiating':
        return 'Negotiating channel';
      case 'transferring':
        return 'Transferring';
      case 'paused':
        return 'Paused';
      case 'verifying':
        return 'Verifying integrity';
      case 'completed':
        return 'Completed';
      case 'failed':
        return 'Failed';
      default:
        return 'Preparing';
    }
  }

  protected modeLabel(mode: TransferMode): string {
    switch (mode) {
      case TransferMode.DIRECT_P2P:
        return 'Direct P2P';
      case TransferMode.LAN_RELAY:
        return 'LAN Relay';
      default:
        return 'Negotiating';
    }
  }

  protected deviceInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      return '?';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  protected avatarClass(index: number): string {
    return this.avatarClasses[index % this.avatarClasses.length];
  }

  protected deviceStatusLabel(status: DeviceStatus): string {
    return status === 'ONLINE' ? 'Send' : 'Offline';
  }

  protected directionClass(direction: 'incoming' | 'outgoing'): string {
    return direction === 'incoming'
      ? 'bg-sky-100 text-sky-600 dark:bg-sky-950 dark:text-sky-300'
      : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-300';
  }

  protected statusClass(status: TransferStatus): string {
    switch (status) {
      case TransferStatus.COMPLETED:
        return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300';
      case TransferStatus.FAILED:
      case TransferStatus.REJECTED:
      case TransferStatus.CANCELLED:
      case TransferStatus.EXPIRED:
        return 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300';
      case TransferStatus.PENDING:
      case TransferStatus.ACCEPTED:
      case TransferStatus.TRANSFERRING:
      case TransferStatus.PAUSED:
      case TransferStatus.VERIFYING:
        return 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300';
      default:
        return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
    }
  }

  protected recipientSummary(transfer: TransferDto): string {
    const names = transfer.recipients.map((recipient) => recipient.recipientDeviceName);
    if (names.length === 0) {
      return 'no recipients';
    }
    if (names.length === 1) {
      return names[0];
    }
    return names[0] + ' +' + (names.length - 1);
  }

  private publishFile(file: File): void {
    if (!this.authService.isAuthenticated()) {
      return;
    }
    this.fileService.uploadToPublicLibrary(file).subscribe({
      next: (uploaded) => {
        if (!uploaded) {
          return;
        }
        this.notificationService.push({
          title: 'Published to Public Library',
          message: uploaded.deduplicated
            ? '"' + uploaded.originalName + '" already existed; reused the stored copy.'
            : '"' + uploaded.originalName + '" (' + formatBytes(uploaded.sizeBytes) + ') is now in the Public Library.',
          level: 'success',
          category: 'transfer',
        });
      },
      error: () => undefined,
    });
  }
}
