import {
  TransferMode,
  type ChunkUploadAckResponse,
  type ChunkedUploadStatusResponse,
  type TransferDto,
} from '@localshare/shared';
import {
  AdaptiveConcurrencyController,
  selectInitialChunkSize,
} from './adaptive-controller';
import { computeFileSha256 } from './hash-client';
import { sha256Hex } from './incremental-sha256';
import { WebRtcPeerSession, type WebRtcSignalAdapter } from './webrtc-channel';

export interface EngineProgressSnapshot {
  transferId: string;
  fileName: string;
  mode: TransferMode;
  phase: 'hashing' | 'negotiating' | 'transferring' | 'paused' | 'verifying' | 'completed' | 'failed';
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  completedChunks: number;
  totalChunks: number;
  detailMessage?: string;
}

export interface RelayApiAdapter {
  initiateChunkedUpload(payload: {
    transferId: string;
    totalSizeBytes: number;
    chunkSizeBytes: number;
    sha256Expected: string;
  }): Promise<ChunkedUploadStatusResponse>;
  uploadChunk(
    transferId: string,
    chunkIndex: number,
    chunkBlob: Blob,
    chunkSha256: string,
  ): Promise<ChunkUploadAckResponse>;
  completeChunkedUpload(transferId: string, sha256Expected: string): Promise<TransferDto>;
  notifyFallback(transferId: string, reason: string): void;
}

interface TransferRunControl {
  paused: boolean;
  cancelled: boolean;
  file: File;
  sha256: string;
  chunkSizeBytes: number;
  peerSession?: WebRtcPeerSession;
}

/**
 * UI-independent Hybrid Transfer Engine.
 * Orchestrates:
 *   1. Incremental SHA-256 source hashing in a Web Worker.
 *   2. Direct WebRTC DataChannel negotiation on single-recipient LAN transfers.
 *   3. Automatic fallback to PC-hosted chunked resumable LAN Relay with per-chunk SHA-256
 *      verification, pause/resume, missing-chunk skipping, and final integrity verification.
 */
export class HybridTransferEngine {
  private readonly runs = new Map<string, TransferRunControl>();

  constructor(
    private readonly relayApi: RelayApiAdapter,
    private readonly signalAdapter: WebRtcSignalAdapter,
  ) {}

  getPeerSession(transferId: string): WebRtcPeerSession | undefined {
    return this.runs.get(transferId)?.peerSession;
  }

  pause(transferId: string): void {
    const run = this.runs.get(transferId);
    if (run) {
      run.paused = true;
    }
  }

  cancel(transferId: string): void {
    const run = this.runs.get(transferId);
    if (run) {
      run.cancelled = true;
      run.peerSession?.close();
      this.runs.delete(transferId);
    }
  }

  hasLocalFileForResume(transferId: string): boolean {
    return this.runs.has(transferId);
  }

  async startSend(options: {
    transfer: TransferDto;
    file: File;
    tryDirectP2p: boolean;
    peerDeviceId?: string;
    onProgress: (snapshot: EngineProgressSnapshot) => void;
  }): Promise<{ mode: TransferMode; sha256: string }> {
    const { transfer, file, tryDirectP2p, peerDeviceId, onProgress } = options;
    const chunkSizeBytes = transfer.chunkSizeBytes || selectInitialChunkSize(file.size);

    // 1. Compute incremental SHA-256 in Web Worker before marking any completion
    onProgress({
      transferId: transfer.id,
      fileName: file.name,
      mode: TransferMode.NEGOTIATING,
      phase: 'hashing',
      loadedBytes: 0,
      totalBytes: file.size,
      percent: 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      completedChunks: 0,
      totalChunks: transfer.totalChunks,
      detailMessage: 'Computing incremental SHA-256 checksum in background worker...',
    });

    const sha256 = await computeFileSha256(file, (processed, total) => {
      onProgress({
        transferId: transfer.id,
        fileName: file.name,
        mode: TransferMode.NEGOTIATING,
        phase: 'hashing',
        loadedBytes: processed,
        totalBytes: total,
        percent: total > 0 ? Math.round((processed / total) * 100) : 100,
        speedBytesPerSec: 0,
        etaSeconds: null,
        completedChunks: 0,
        totalChunks: transfer.totalChunks,
        detailMessage: 'Hashing source file (SHA-256)...',
      });
    });

    const control: TransferRunControl = {
      paused: false,
      cancelled: false,
      file,
      sha256,
      chunkSizeBytes,
    };
    this.runs.set(transfer.id, control);

    // 2. Attempt Direct WebRTC DataChannel P2P when single recipient & browser supports WebRTC
    if (tryDirectP2p && peerDeviceId && typeof RTCPeerConnection !== 'undefined') {
      onProgress({
        transferId: transfer.id,
        fileName: file.name,
        mode: TransferMode.NEGOTIATING,
        phase: 'negotiating',
        loadedBytes: 0,
        totalBytes: file.size,
        percent: 0,
        speedBytesPerSec: 0,
        etaSeconds: null,
        completedChunks: 0,
        totalChunks: transfer.totalChunks,
        detailMessage: 'Negotiating Direct LAN WebRTC DataChannel...',
      });

      const peerSession = new WebRtcPeerSession(transfer.id, peerDeviceId, this.signalAdapter);
      control.peerSession = peerSession;

      try {
        const channel = await peerSession.connectAsSender();
        await peerSession.sendFileOverChannel(channel, file, sha256, {
          isPaused: () => control.paused,
          isCancelled: () => control.cancelled,
          onProgress: (ackedBytes, totalBytes, speed) => {
            const remaining = Math.max(0, totalBytes - ackedBytes);
            onProgress({
              transferId: transfer.id,
              fileName: file.name,
              mode: TransferMode.DIRECT_P2P,
              phase: control.paused ? 'paused' : 'transferring',
              loadedBytes: ackedBytes,
              totalBytes,
              percent: totalBytes > 0 ? Math.min(100, Math.round((ackedBytes / totalBytes) * 100)) : 100,
              speedBytesPerSec: speed,
              etaSeconds: speed > 0 ? Math.ceil(remaining / speed) : null,
              completedChunks: Math.floor(ackedBytes / chunkSizeBytes),
              totalChunks: transfer.totalChunks,
            });
          },
        });

        peerSession.close();
        this.runs.delete(transfer.id);
        onProgress({
          transferId: transfer.id,
          fileName: file.name,
          mode: TransferMode.DIRECT_P2P,
          phase: 'completed',
          loadedBytes: file.size,
          totalBytes: file.size,
          percent: 100,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          completedChunks: transfer.totalChunks,
          totalChunks: transfer.totalChunks,
        });
        return { mode: TransferMode.DIRECT_P2P, sha256 };
      } catch (err) {
        peerSession.close();
        control.peerSession = undefined;
        if (control.cancelled) {
          throw err;
        }
        const reason = err instanceof Error ? err.message : 'Direct P2P unavailable';
        this.relayApi.notifyFallback(transfer.id, reason);
      }
    }

    // 3. Automatic Fallback: PC-Hosted Chunked Resumable LAN Relay
    await this.runChunkedRelayLoop(transfer.id, control, onProgress);
    return { mode: TransferMode.LAN_RELAY, sha256 };
  }

  async resumeRelaySend(
    transferId: string,
    onProgress: (snapshot: EngineProgressSnapshot) => void,
    reselectedFile?: File,
  ): Promise<void> {
    let control = this.runs.get(transferId);
    if (!control) {
      if (!reselectedFile) {
        throw new Error('Original file handle is no longer available; please reselect the file to resume');
      }
      const sha256 = await computeFileSha256(reselectedFile);
      control = {
        paused: false,
        cancelled: false,
        file: reselectedFile,
        sha256,
        chunkSizeBytes: selectInitialChunkSize(reselectedFile.size),
      };
      this.runs.set(transferId, control);
    }

    control.paused = false;
    control.cancelled = false;
    await this.runChunkedRelayLoop(transferId, control, onProgress);
  }

  private async runChunkedRelayLoop(
    transferId: string,
    control: TransferRunControl,
    onProgress: (snapshot: EngineProgressSnapshot) => void,
  ): Promise<void> {
    const { file, sha256, chunkSizeBytes } = control;

    const status = await this.relayApi.initiateChunkedUpload({
      transferId,
      totalSizeBytes: file.size,
      chunkSizeBytes,
      sha256Expected: sha256,
    });

    const missingQueue = [...status.missingChunkIndices];
    let ackedBytes = status.completedBytes;
    let completedChunks = status.completedChunksCount;
    const startTime = performance.now();
    const initialAcked = ackedBytes;
    const concurrencyCtrl = new AdaptiveConcurrencyController(1, 3, 2);
    const maxRetriesPerChunk = 3;

    let fatalError: Error | null = null;
    const inFlight = new Set<Promise<void>>();

    const uploadOneChunk = async (chunkIndex: number): Promise<void> => {
      const start = chunkIndex * status.chunkSizeBytes;
      const end = Math.min(start + status.chunkSizeBytes, file.size);
      const chunkBlob = file.slice(start, end);
      const chunkBytes = new Uint8Array(await chunkBlob.arrayBuffer());
      const chunkSha256 = sha256Hex(chunkBytes);

      for (let attempt = 0; attempt <= maxRetriesPerChunk; attempt++) {
        if (control.cancelled || control.paused) return;
        const t0 = performance.now();
        try {
          const ack = await this.relayApi.uploadChunk(transferId, chunkIndex, chunkBlob, chunkSha256);
          concurrencyCtrl.recordChunkSuccess(ack.chunkSize, performance.now() - t0);
          ackedBytes += ack.chunkSize;
          completedChunks = Math.max(completedChunks, ack.completedChunksCount);

          const elapsedSec = Math.max(0.05, (performance.now() - startTime) / 1000);
          const sessionBytes = Math.max(0, ackedBytes - initialAcked);
          const speed = sessionBytes / elapsedSec;
          const remaining = Math.max(0, file.size - ackedBytes);

          onProgress({
            transferId,
            fileName: file.name,
            mode: TransferMode.LAN_RELAY,
            phase: 'transferring',
            loadedBytes: ackedBytes,
            totalBytes: file.size,
            percent: file.size > 0 ? Math.min(100, Math.round((ackedBytes / file.size) * 100)) : 100,
            speedBytesPerSec: speed,
            etaSeconds: speed > 0 ? Math.ceil(remaining / speed) : null,
            completedChunks,
            totalChunks: status.totalChunks,
          });
          return;
        } catch (err) {
          concurrencyCtrl.recordChunkFailure();
          if (attempt >= maxRetriesPerChunk) {
            throw err instanceof Error ? err : new Error(String(err));
          }
          await new Promise((r) => setTimeout(r, concurrencyCtrl.getRetryDelayMs(attempt)));
        }
      }
    };

    while (missingQueue.length > 0 || inFlight.size > 0) {
      if (fatalError) {
        throw fatalError;
      }
      if (control.cancelled) {
        await Promise.allSettled(inFlight);
        this.runs.delete(transferId);
        return;
      }
      if (control.paused) {
        await Promise.allSettled(inFlight);
        onProgress({
          transferId,
          fileName: file.name,
          mode: TransferMode.LAN_RELAY,
          phase: 'paused',
          loadedBytes: ackedBytes,
          totalBytes: file.size,
          percent: file.size > 0 ? Math.round((ackedBytes / file.size) * 100) : 100,
          speedBytesPerSec: 0,
          etaSeconds: null,
          completedChunks,
          totalChunks: status.totalChunks,
          detailMessage: `Paused at ${completedChunks}/${status.totalChunks} chunks`,
        });
        return;
      }

      while (missingQueue.length > 0 && inFlight.size < concurrencyCtrl.getConcurrency()) {
        const nextIndex = missingQueue.shift()!;
        const task = uploadOneChunk(nextIndex)
          .catch((err: unknown) => {
            if (!fatalError) {
              fatalError = err instanceof Error ? err : new Error(String(err));
            }
          })
          .finally(() => {
            inFlight.delete(task);
          });
        inFlight.add(task);
      }

      if (inFlight.size > 0) {
        await Promise.race(inFlight);
      }
    }

    if (fatalError) {
      throw fatalError;
    }

    onProgress({
      transferId,
      fileName: file.name,
      mode: TransferMode.LAN_RELAY,
      phase: 'verifying',
      loadedBytes: file.size,
      totalBytes: file.size,
      percent: 100,
      speedBytesPerSec: 0,
      etaSeconds: 0,
      completedChunks: status.totalChunks,
      totalChunks: status.totalChunks,
      detailMessage: 'Verifying final SHA-256 checksum on PC host...',
    });

    await this.relayApi.completeChunkedUpload(transferId, sha256);
    this.runs.delete(transferId);

    onProgress({
      transferId,
      fileName: file.name,
      mode: TransferMode.LAN_RELAY,
      phase: 'completed',
      loadedBytes: file.size,
      totalBytes: file.size,
      percent: 100,
      speedBytesPerSec: 0,
      etaSeconds: 0,
      completedChunks: status.totalChunks,
      totalChunks: status.totalChunks,
    });
  }
}
