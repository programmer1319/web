import { HttpClient, HttpErrorResponse, HttpEventType, HttpHeaders } from '@angular/common/http';
import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import {
  TransferMode,
  type ChunkUploadAckResponse,
  type ChunkedUploadStatusResponse,
  type CreateTransferRequest,
  type TransferDto,
} from '@localshare/shared';
import { Subscription, catchError, firstValueFrom, of } from 'rxjs';
import { selectInitialChunkSize } from '../../transfer-engine/adaptive-controller';
import {
  type EngineProgressSnapshot,
  HybridTransferEngine,
  type RelayApiAdapter,
} from '../../transfer-engine/hybrid-transfer.engine';
import { SignalingService } from '../../transfer-engine/signaling.service';
import { WebRtcPeerSession } from '../../transfer-engine/webrtc-channel';
import { NetworkService } from './network.service';

@Injectable({ providedIn: 'root' })
export class TransferService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly networkService = inject(NetworkService);
  private readonly signaling = inject(SignalingService);

  readonly transfers = signal<TransferDto[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly activeProgress = signal<EngineProgressSnapshot | null>(null);
  readonly lastNotice = signal<string | null>(null);

  private readonly engine: HybridTransferEngine;
  private readonly incomingPeers = new Map<string, WebRtcPeerSession>();
  private readonly subs = new Subscription();

  constructor() {
    const relayAdapter: RelayApiAdapter = {
      initiateChunkedUpload: (payload) =>
        firstValueFrom(
          this.http.post<ChunkedUploadStatusResponse>(
            `${this.networkService.getApiBase()}/uploads/initiate`,
            payload,
          ),
        ),
      uploadChunk: (transferId, chunkIndex, chunkBlob, chunkSha256) =>
        firstValueFrom(
          this.http.put<ChunkUploadAckResponse>(
            `${this.networkService.getApiBase()}/uploads/${encodeURIComponent(transferId)}/chunks/${chunkIndex}`,
            chunkBlob,
            {
              headers: new HttpHeaders({
                'Content-Type': 'application/octet-stream',
                'X-Chunk-Sha256': chunkSha256,
              }),
            },
          ),
        ),
      completeChunkedUpload: (transferId, sha256Expected) =>
        firstValueFrom(
          this.http.post<TransferDto>(
            `${this.networkService.getApiBase()}/uploads/${encodeURIComponent(transferId)}/complete`,
            { sha256Expected },
          ),
        ),
      notifyFallback: (transferId, reason) => {
        this.lastNotice.set(`Switched to LAN Relay: ${reason}`);
        this.signaling.emitFallback({ transferId, reason });
      },
    };

    this.engine = new HybridTransferEngine(relayAdapter, {
      sendOffer: (p) => this.signaling.emitOffer(p),
      sendAnswer: (p) => this.signaling.emitAnswer(p),
      sendIce: (p) => this.signaling.emitIce(p),
    });

    this.bindSignalingEvents();
  }

  private bindSignalingEvents(): void {
    this.subs.add(
      this.signaling.transferIncoming$.subscribe(() => {
        this.refreshTransfers();
      }),
    );

    this.subs.add(
      this.signaling.transferState$.subscribe(() => {
        this.refreshTransfers();
      }),
    );

    this.subs.add(
      this.signaling.signalAnswer$.subscribe((payload) => {
        const peer = this.engine.getPeerSession(payload.transferId);
        if (peer) {
          void peer.handleRemoteAnswer(payload.sdp);
        }
      }),
    );

    this.subs.add(
      this.signaling.signalIce$.subscribe((payload) => {
        const senderPeer = this.engine.getPeerSession(payload.transferId);
        if (senderPeer) {
          void senderPeer.addRemoteIceCandidate(payload.candidate);
          return;
        }
        const receiverPeer = this.incomingPeers.get(payload.transferId);
        if (receiverPeer) {
          void receiverPeer.addRemoteIceCandidate(payload.candidate);
        }
      }),
    );

    this.subs.add(
      this.signaling.signalOffer$.subscribe((payload) => {
        if (!payload.fromDeviceId) return;
        const peer = new WebRtcPeerSession(payload.transferId, payload.fromDeviceId, {
          sendOffer: (p) => this.signaling.emitOffer(p),
          sendAnswer: (p) => this.signaling.emitAnswer(p),
          sendIce: (p) => this.signaling.emitIce(p),
        });
        this.incomingPeers.set(payload.transferId, peer);

        void peer
          .acceptOfferAndReceive(
            payload.sdp,
            (bytesReceived, totalBytes, speed) => {
              const remaining = Math.max(0, totalBytes - bytesReceived);
              this.activeProgress.set({
                transferId: payload.transferId,
                fileName: 'Incoming Direct P2P file',
                mode: TransferMode.DIRECT_P2P,
                phase: 'transferring',
                loadedBytes: bytesReceived,
                totalBytes,
                percent: totalBytes > 0 ? Math.min(100, Math.round((bytesReceived / totalBytes) * 100)) : 100,
                speedBytesPerSec: speed,
                etaSeconds: speed > 0 ? Math.ceil(remaining / speed) : null,
                completedChunks: 0,
                totalChunks: 1,
              });
            },
            ({ blob, fileName, sha256Actual }) => {
              peer.close();
              this.incomingPeers.delete(payload.transferId);
              this.activeProgress.set(null);
              this.triggerBrowserSave(blob, fileName);
              void firstValueFrom(
                this.http.post<TransferDto>(
                  `${this.networkService.getApiBase()}/transfers/${encodeURIComponent(payload.transferId)}/direct-complete`,
                  { sha256Actual },
                ),
              )
                .then((updated) => this.upsertTransfer(updated))
                .catch(() => this.refreshTransfers());
            },
            (err) => {
              peer.close();
              this.incomingPeers.delete(payload.transferId);
              this.activeProgress.set(null);
              this.error.set(err.message);
            },
          )
          .catch((err: unknown) => {
            peer.close();
            this.incomingPeers.delete(payload.transferId);
            this.error.set(err instanceof Error ? err.message : 'Failed to accept WebRTC offer');
          });
      }),
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    for (const peer of this.incomingPeers.values()) {
      peer.close();
    }
    this.incomingPeers.clear();
  }

  refreshTransfers(): void {
    this.loading.set(true);
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/transfers`;

    this.http
      .get<TransferDto[]>(url)
      .pipe(
        catchError((err: unknown) => {
          this.error.set(this.extractMessage(err, 'Unable to load private transfers'));
          return of(null);
        }),
      )
      .subscribe((list) => {
        this.loading.set(false);
        if (list) {
          this.transfers.set(list);
        }
      });
  }

  async sendPrivateFile(
    file: File,
    recipientDeviceIds: string[],
    preferDirectP2p = true,
  ): Promise<void> {
    this.error.set(null);
    this.lastNotice.set(null);
    const base = this.networkService.getApiBase();
    const createPayload: CreateTransferRequest = {
      recipientDeviceIds,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      totalSizeBytes: file.size,
      chunkSizeBytes: selectInitialChunkSize(file.size),
    };

    try {
      const created = await firstValueFrom(
        this.http.post<TransferDto>(`${base}/transfers`, createPayload),
      );
      this.upsertTransfer(created);

      const tryDirect =
        preferDirectP2p &&
        recipientDeviceIds.length === 1 &&
        this.signaling.connected();

      await this.engine.startSend({
        transfer: created,
        file,
        tryDirectP2p: tryDirect,
        peerDeviceId: recipientDeviceIds[0],
        onProgress: (snap) => {
          this.activeProgress.set(snap);
        },
      });

      this.activeProgress.set(null);
      this.refreshTransfers();
    } catch (err: unknown) {
      this.activeProgress.set(null);
      this.error.set(this.extractMessage(err, `Failed to send ${file.name}`));
      this.refreshTransfers();
    }
  }

  hasLocalFileForResume(transferId: string): boolean {
    return this.engine.hasLocalFileForResume(transferId);
  }

  pauseTransfer(transferId: string): void {
    this.engine.pause(transferId);
    this.runAction(transferId, 'pause');
  }

  async resumeTransfer(transferId: string, reselectedFile?: File): Promise<void> {
    this.error.set(null);
    try {
      await firstValueFrom(
        this.http.post<TransferDto>(
          `${this.networkService.getApiBase()}/transfers/${encodeURIComponent(transferId)}/resume`,
          {},
        ),
      );
      await this.engine.resumeRelaySend(
        transferId,
        (snap) => this.activeProgress.set(snap),
        reselectedFile,
      );
      this.activeProgress.set(null);
      this.refreshTransfers();
    } catch (err: unknown) {
      this.activeProgress.set(null);
      this.error.set(this.extractMessage(err, 'Failed to resume transfer'));
    }
  }

  retryTransfer(transferId: string, reselectedFile?: File): Promise<void> {
    return this.resumeTransfer(transferId, reselectedFile);
  }

  acceptTransfer(transferId: string): void {
    this.runAction(transferId, 'accept');
  }

  rejectTransfer(transferId: string): void {
    this.runAction(transferId, 'reject');
  }

  cancelTransfer(transferId: string): void {
    this.engine.cancel(transferId);
    this.activeProgress.set(null);
    this.runAction(transferId, 'cancel');
  }

  downloadTransfer(transfer: TransferDto): void {
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/transfers/${encodeURIComponent(transfer.id)}/download`;
    const startTime = performance.now();

    this.http
      .get(url, {
        responseType: 'blob',
        observe: 'events',
        reportProgress: true,
      })
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.DownloadProgress) {
            const total = event.total ?? transfer.totalSizeBytes;
            const elapsedSec = Math.max(0.05, (performance.now() - startTime) / 1000);
            const speed = event.loaded / elapsedSec;
            const remaining = Math.max(0, total - event.loaded);
            this.activeProgress.set({
              transferId: transfer.id,
              fileName: transfer.fileName,
              mode: TransferMode.LAN_RELAY,
              phase: 'transferring',
              loadedBytes: event.loaded,
              totalBytes: total,
              percent: total > 0 ? Math.min(100, Math.round((event.loaded / total) * 100)) : 100,
              speedBytesPerSec: speed,
              etaSeconds: speed > 0 ? Math.ceil(remaining / speed) : null,
              completedChunks: transfer.completedChunksCount,
              totalChunks: transfer.totalChunks,
            });
          } else if (event.type === HttpEventType.Response && event.body) {
            this.activeProgress.set(null);
            this.triggerBrowserSave(event.body, transfer.fileName);
            this.refreshTransfers();
          }
        },
        error: (err: unknown) => {
          this.activeProgress.set(null);
          this.error.set(this.extractMessage(err, `Failed to download ${transfer.fileName}`));
        },
      });
  }

  private triggerBrowserSave(blob: Blob, fileName: string): void {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  }

  private runAction(
    transferId: string,
    action: 'accept' | 'reject' | 'cancel' | 'pause',
  ): void {
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/transfers/${encodeURIComponent(transferId)}/${action}`;
    this.http
      .post<TransferDto>(url, {})
      .pipe(
        catchError((err: unknown) => {
          this.error.set(this.extractMessage(err, `Failed to ${action} transfer`));
          return of(null);
        }),
      )
      .subscribe((updated) => {
        if (updated) {
          this.upsertTransfer(updated);
        }
      });
  }

  private upsertTransfer(item: TransferDto): void {
    this.transfers.update((list) => {
      const idx = list.findIndex((t) => t.id === item.id);
      if (idx === -1) return [item, ...list];
      const next = [...list];
      next[idx] = item;
      return next;
    });
  }

  private extractMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as { message?: string } | null;
      if (body?.message) return body.message;
    }
    return err instanceof Error ? err.message : fallback;
  }
}
