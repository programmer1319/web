import { Component, OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  decodeDirectSignal,
  type DirectAnswerSignal,
  type DirectOfferSignal,
} from '@localshare/shared';
import { DirectDeviceService } from '../../core/services/direct-device.service';
import { DirectInboxService } from '../../core/services/direct-inbox.service';
import { formatBytes, formatDuration, formatSpeed } from '../../shared/format.utils';
import type { DirectInboxItem } from '../../transfer-engine/direct-inbox-store';
import type { DirectIncomingMeta } from '../../transfer-engine/direct-peer-session';
import type {
  DirectPhase,
  DirectProgressSnapshot,
  DirectReceiveOutcome,
  DirectReceiveSession,
  DirectSendSession,
} from '../../transfer-engine/direct-transfer.engine';
import { DirectQrCodeComponent } from './qr-code.component';
import { DirectQrScannerComponent } from './qr-scanner.component';

type DirectFlow = 'idle' | 'send' | 'receive';
type ScanTarget = 'offer' | 'answer';

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Component({
  selector: 'app-direct-home',
  standalone: true,
  imports: [RouterLink, DirectQrCodeComponent, DirectQrScannerComponent],
  templateUrl: './direct-home.component.html',
})
export class DirectHomeComponent implements OnDestroy {
  protected readonly inbox = inject(DirectInboxService);
  private readonly deviceService = inject(DirectDeviceService);

  protected readonly flow = signal<DirectFlow>('idle');
  protected readonly progress = signal<DirectProgressSnapshot | null>(null);
  protected readonly sendSession = signal<DirectSendSession | null>(null);
  protected readonly receiveSession = signal<DirectReceiveSession | null>(null);
  protected readonly pendingOffer = signal<DirectIncomingMeta | null>(null);
  protected readonly receivedItem = signal<DirectInboxItem | null>(null);
  protected readonly scanner = signal<ScanTarget | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly preparing = signal(false);
  protected readonly storageEstimate = signal<{ usage: number | null; quota: number | null }>({
    usage: null,
    quota: null,
  });

  protected readonly secureContext = signal(
    typeof window === 'undefined' ? true : window.isSecureContext,
  );
  protected readonly webRtcSupported = signal(typeof RTCPeerConnection !== 'undefined');

  protected readonly freeSpaceText = computed(() => {
    const estimate = this.storageEstimate();
    if (estimate.quota === null || estimate.usage === null) {
      return null;
    }
    return formatBytes(Math.max(0, estimate.quota - estimate.usage));
  });

  protected readonly hasEnoughSpace = computed(() => {
    const offer = this.pendingOffer();
    if (!offer) {
      return true;
    }
    const estimate = this.storageEstimate();
    if (estimate.quota === null || estimate.usage === null) {
      return true;
    }
    return estimate.quota - estimate.usage > offer.sizeBytes * 1.02;
  });

  private activeSessionId: string | null = null;
  private pendingAcceptResolver: ((accepted: boolean) => void) | null = null;
  private wakeLock: WakeLockSentinelLike | null = null;
  private wakeLockWanted = false;

  constructor() {
    void this.inbox.refresh();
    effect(() => {
      const phase = this.progress()?.phase;
      const active =
        this.flow() !== 'idle' &&
        (phase === 'connecting' ||
          phase === 'waiting-accept' ||
          phase === 'transferring' ||
          phase === 'verifying');
      if (active) {
        void this.acquireWakeLock();
      } else {
        this.releaseWakeLock();
      }
    });
  }

  ngOnDestroy(): void {
    this.sendSession()?.cancel();
    this.receiveSession()?.cancel();
    this.resolveAccept(false);
    this.releaseWakeLock();
  }

  protected phaseLabel(phase: DirectPhase | null | undefined): string {
    switch (phase) {
      case 'hashing':
        return 'Preparing file';
      case 'waiting-answer':
        return 'Waiting for answer code';
      case 'connecting':
        return 'Connecting directly';
      case 'waiting-accept':
        return 'Waiting for approval';
      case 'transferring':
        return 'Transferring';
      case 'verifying':
        return 'Verifying checksum';
      case 'completed':
        return 'Completed';
      case 'rejected':
        return 'Declined';
      case 'cancelled':
        return 'Cancelled';
      case 'failed':
        return 'Transfer failed';
      default:
        return 'Preparing';
    }
  }

  protected formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  protected formatRate(bytesPerSec: number): string {
    return formatSpeed(bytesPerSec);
  }

  protected formatEta(seconds: number | null): string {
    return seconds === null ? '' : formatDuration(seconds);
  }

  protected clearError(): void {
    this.error.set(null);
  }

  protected clearNotice(): void {
    this.notice.set(null);
  }

  protected onFilePicked(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (input) {
      input.value = '';
    }
    if (!file) {
      return;
    }
    if (this.flow() !== 'idle') {
      return;
    }
    void this.startSend(file);
  }

  protected scanOffer(): void {
    if (this.flow() !== 'idle') {
      return;
    }
    this.error.set(null);
    this.notice.set(null);
    this.scanner.set('offer');
  }

  protected scanAnswer(): void {
    if (!this.sendSession()) {
      return;
    }
    this.error.set(null);
    this.scanner.set('answer');
  }

  protected onScannerCancelled(): void {
    this.scanner.set(null);
  }

  protected onScanned(raw: string): void {
    const target = this.scanner();
    this.scanner.set(null);
    if (!target) {
      return;
    }
    let decoded: ReturnType<typeof decodeDirectSignal>;
    try {
      decoded = decodeDirectSignal(raw);
    } catch (error) {
      this.error.set(errorMessage(error));
      return;
    }
    if (target === 'offer') {
      if (decoded.k !== 'offer') {
        this.error.set(
          'That is an answer code. On the receiving phone, tap Receive and scan the code shown by the sending phone.',
        );
        return;
      }
      if (this.flow() !== 'idle') {
        return;
      }
      void this.startReceive(decoded);
      return;
    }
    if (decoded.k !== 'answer') {
      this.error.set(
        'That is an offer code. On the sending phone, tap "Scan answer code" and scan the code shown by the receiving phone.',
      );
      return;
    }
    void this.completeSend(decoded);
  }

  protected cancelActive(): void {
    this.sendSession()?.cancel();
    this.receiveSession()?.cancel();
    this.resolveAccept(false);
    this.resetToIdle();
  }

  protected done(): void {
    this.resetToIdle();
  }

  protected saveReceived(): void {
    const item = this.receivedItem();
    if (item) {
      void this.inbox.saveToDevice(item);
    }
  }

  protected shareReceived(): void {
    const item = this.receivedItem();
    if (item) {
      void this.inbox.share(item);
    }
  }

  private async startSend(file: File): Promise<void> {
    this.resetToIdle();
    this.error.set(null);
    this.notice.set(null);
    this.flow.set('send');
    this.preparing.set(true);
    try {
      const session = await this.inbox.engine.createSendSession(
        file,
        this.deviceService.deviceName(),
        {
          onProgress: (snapshot) => {
            if (this.flow() === 'send') {
              this.progress.set(snapshot);
            }
          },
        },
      );
      if (this.flow() !== 'send') {
        session.cancel();
        return;
      }
      this.activeSessionId = session.sessionId;
      this.sendSession.set(session);
      this.preparing.set(false);
    } catch (error) {
      if (this.flow() === 'send') {
        this.resetToIdle();
        this.error.set(errorMessage(error));
      }
    }
  }

  private async completeSend(answer: DirectAnswerSignal): Promise<void> {
    const session = this.sendSession();
    if (!session) {
      return;
    }
    if (answer.sid !== session.sessionId) {
      this.error.set(
        'That answer code belongs to a different transfer. Scan the code shown on the receiving phone.',
      );
      return;
    }
    this.error.set(null);
    try {
      await session.completeWithAnswer(answer);
    } catch (error) {
      if (this.flow() === 'send' && this.sendSession()?.sessionId === session.sessionId) {
        this.resetToIdle();
        this.error.set(errorMessage(error));
      }
    }
  }

  private async startReceive(offer: DirectOfferSignal): Promise<void> {
    this.resetToIdle();
    this.error.set(null);
    this.notice.set(null);
    this.flow.set('receive');
    this.preparing.set(true);
    this.activeSessionId = offer.sid;
    try {
      const session = await this.inbox.engine.createReceiveSession(offer, {
        onProgress: (snapshot) => {
          if (this.flow() === 'receive' && snapshot.sessionId === this.activeSessionId) {
            this.progress.set(snapshot);
          }
        },
        requestAccept: (meta) => this.requestAccept(meta),
      });
      if (this.flow() !== 'receive' || this.activeSessionId !== session.sessionId) {
        session.cancel();
        return;
      }
      this.receiveSession.set(session);
      this.preparing.set(false);
      void session.outcome.then(
        (outcome) => this.handleReceiveOutcome(session.sessionId, outcome),
        (error: unknown) => this.handleReceiveFailure(session.sessionId, error),
      );
    } catch (error) {
      if (this.flow() === 'receive' && this.activeSessionId === offer.sid) {
        this.resetToIdle();
        this.error.set(errorMessage(error));
      }
    }
  }

  private requestAccept(meta: DirectIncomingMeta): Promise<boolean> {
    this.pendingOffer.set(meta);
    void this.loadStorageEstimate(meta.transferId);
    return new Promise<boolean>((resolve) => {
      this.pendingAcceptResolver = resolve;
    });
  }

  private async loadStorageEstimate(sessionId: string): Promise<void> {
    const estimate = await this.inbox.store.estimateStorage();
    if (this.activeSessionId === sessionId && this.pendingOffer()) {
      this.storageEstimate.set(estimate);
    }
  }

  protected resolveAccept(accepted: boolean): void {
    const resolver = this.pendingAcceptResolver;
    this.pendingAcceptResolver = null;
    this.pendingOffer.set(null);
    this.storageEstimate.set({ usage: null, quota: null });
    resolver?.(accepted);
  }

  private handleReceiveOutcome(sessionId: string, outcome: DirectReceiveOutcome): void {
    if (this.activeSessionId !== sessionId) {
      return;
    }
    this.pendingAcceptResolver = null;
    if (outcome.status === 'completed') {
      this.pendingOffer.set(null);
      this.storageEstimate.set({ usage: null, quota: null });
      this.receivedItem.set(outcome.item);
      this.receiveSession.set(null);
      this.preparing.set(false);
      this.activeSessionId = null;
      void this.inbox.refresh();
      return;
    }
    this.resetToIdle();
    if (outcome.status === 'rejected') {
      this.notice.set('File declined. Nothing was saved.');
    }
  }

  private handleReceiveFailure(sessionId: string, error: unknown): void {
    if (this.activeSessionId !== sessionId) {
      return;
    }
    this.resetToIdle();
    this.error.set(errorMessage(error));
  }

  private resetToIdle(): void {
    this.pendingAcceptResolver = null;
    this.activeSessionId = null;
    this.pendingOffer.set(null);
    this.storageEstimate.set({ usage: null, quota: null });
    this.sendSession.set(null);
    this.receiveSession.set(null);
    this.progress.set(null);
    this.receivedItem.set(null);
    this.scanner.set(null);
    this.preparing.set(false);
    this.flow.set('idle');
  }

  private async acquireWakeLock(): Promise<void> {
    this.wakeLockWanted = true;
    if (
      this.wakeLock ||
      typeof navigator === 'undefined' ||
      typeof document === 'undefined' ||
      document.visibilityState !== 'visible'
    ) {
      return;
    }
    const nav = navigator as Navigator & {
      wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) {
      return;
    }
    try {
      const sentinel = await nav.wakeLock.request('screen');
      if (!this.wakeLockWanted) {
        void sentinel.release().catch(() => undefined);
        return;
      }
      this.wakeLock = sentinel;
    } catch {
      // Screen Wake Lock is an optional enhancement; the transfer still works while the screen stays on.
    }
  }

  private releaseWakeLock(): void {
    this.wakeLockWanted = false;
    const lock = this.wakeLock;
    this.wakeLock = null;
    if (lock) {
      void lock.release().catch(() => undefined);
    }
  }
}
