import {
  encodeDirectSignal,
  type DirectAnswerSignal,
  type DirectOfferSignal,
} from '@localshare/shared';
import {
  DirectInboxStore,
  type DirectInboxItem,
  type DirectStorageTier,
} from './direct-inbox-store';
import {
  DIRECT_P2P_CHUNK_SIZE,
  DIRECT_RECEIVER_OPEN_TIMEOUT_MS,
  DIRECT_SENDER_OPEN_TIMEOUT_MS,
  DirectPeerSession,
  type DirectIncomingMeta,
} from './direct-peer-session';
import { computeFileSha256 } from './hash-client';

export type DirectDirection = 'send' | 'receive';

export type DirectPhase =
  | 'hashing'
  | 'waiting-answer'
  | 'connecting'
  | 'waiting-accept'
  | 'transferring'
  | 'verifying'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'failed';

export interface DirectProgressSnapshot {
  sessionId: string;
  fileName: string;
  direction: DirectDirection;
  phase: DirectPhase;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  completedChunks: number;
  totalChunks: number;
  detailMessage?: string;
}

export type DirectProgressCallback = (snapshot: DirectProgressSnapshot) => void;

export interface DirectSendCallbacks {
  onProgress: DirectProgressCallback;
}

export interface DirectReceiveCallbacks {
  onProgress: DirectProgressCallback;
  requestAccept: (meta: DirectIncomingMeta) => Promise<boolean>;
}

export interface DirectSendSession {
  readonly sessionId: string;
  readonly file: File;
  readonly offer: DirectOfferSignal;
  readonly qrText: string;
  readonly expiresAt: number;
  completeWithAnswer(answer: DirectAnswerSignal): Promise<void>;
  cancel(): void;
}

export type DirectReceiveOutcome =
  | { status: 'completed'; item: DirectInboxItem }
  | { status: 'rejected' }
  | { status: 'cancelled' };

export interface DirectReceiveSession {
  readonly sessionId: string;
  readonly answer: DirectAnswerSignal;
  readonly qrText: string;
  readonly expiresAt: number;
  readonly senderName?: string;
  readonly outcome: Promise<DirectReceiveOutcome>;
  cancel(): void;
}

function createDirectSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const randomPart = (): string => Math.random().toString(36).slice(2, 12).padEnd(10, '0');
  return `${Date.now().toString(36)}-${randomPart()}-${randomPart()}`;
}

function chunkCountFor(totalBytes: number): number {
  return Math.max(1, Math.ceil(totalBytes / DIRECT_P2P_CHUNK_SIZE));
}

function buildProgress(
  base: {
    sessionId: string;
    fileName: string;
    direction: DirectDirection;
    phase: DirectPhase;
    loadedBytes: number;
    totalBytes: number;
    speedBytesPerSec: number;
    totalChunks: number;
    detailMessage?: string;
  },
): DirectProgressSnapshot {
  const totalChunks = Math.max(1, base.totalChunks);
  const completedChunks = Math.min(
    totalChunks,
    base.phase === 'completed'
      ? totalChunks
      : Math.floor(base.loadedBytes / DIRECT_P2P_CHUNK_SIZE),
  );
  const remaining = Math.max(0, base.totalBytes - base.loadedBytes);
  const percent =
    base.phase === 'completed'
      ? 100
      : base.totalBytes > 0
        ? Math.min(100, Math.round((base.loadedBytes / base.totalBytes) * 100))
        : 0;
  return {
    sessionId: base.sessionId,
    fileName: base.fileName,
    direction: base.direction,
    phase: base.phase,
    loadedBytes: base.loadedBytes,
    totalBytes: base.totalBytes,
    percent,
    speedBytesPerSec: base.speedBytesPerSec,
    etaSeconds:
      base.speedBytesPerSec > 0 && remaining > 0
        ? Math.ceil(remaining / base.speedBytesPerSec)
        : base.phase === 'completed'
          ? 0
          : null,
    completedChunks,
    totalChunks,
    ...(base.detailMessage ? { detailMessage: base.detailMessage } : {}),
  };
}

/**
 * UI-independent engine for PC-less Direct Mode.
 * Uses QR-exchanged WebRTC offers/answers, streams files over an ordered DataChannel,
 * verifies SHA-256 on both phones, and stores received files in the persistent local Inbox.
 */
export class DirectTransferEngine {
  constructor(private readonly inbox: DirectInboxStore) {}

  async createSendSession(
    file: File,
    senderName: string,
    callbacks: DirectSendCallbacks,
  ): Promise<DirectSendSession> {
    const sessionId = createDirectSessionId();
    const totalChunks = chunkCountFor(file.size);
    const emit = (
      phase: DirectPhase,
      loadedBytes: number,
      speedBytesPerSec: number,
      detailMessage?: string,
      totalBytes: number = file.size,
    ): void => {
      callbacks.onProgress(
        buildProgress({
          sessionId,
          fileName: file.name,
          direction: 'send',
          phase,
          loadedBytes,
          totalBytes,
          speedBytesPerSec,
          totalChunks,
          ...(detailMessage ? { detailMessage } : {}),
        }),
      );
    };

    emit('hashing', 0, 0, 'Computing SHA-256 checksum on this phone...');
    const sha256 = await computeFileSha256(file, (processed, total) => {
      emit('hashing', processed, 0, 'Computing SHA-256 checksum on this phone...', total);
    });

    const peer = new DirectPeerSession(sessionId);
    let offer: DirectOfferSignal;
    let qrText: string;
    try {
      emit('connecting', 0, 0, 'Preparing secure connection QR code...');
      offer = await peer.createOffer(senderName);
      qrText = encodeDirectSignal(offer);
    } catch (error) {
      peer.close();
      throw error;
    }

    let cancelled = false;
    let completed = false;
    emit('waiting-answer', 0, 0, 'Show this QR code to the receiving phone.');

    return {
      sessionId,
      file,
      offer,
      qrText,
      expiresAt: offer.exp,
      completeWithAnswer: async (answer: DirectAnswerSignal): Promise<void> => {
        if (cancelled) {
          throw new Error('Transfer cancelled');
        }
        if (answer.k !== 'answer') {
          throw new Error('Scan the answer QR code shown on the receiving phone.');
        }
        if (answer.sid !== sessionId) {
          throw new Error('That answer QR belongs to a different transfer. Scan the code on the receiving phone.');
        }
        try {
          await peer.applyAnswer(answer);
          emit('connecting', 0, 0, 'Connecting directly to the other phone...');
          await peer.waitForChannel(DIRECT_SENDER_OPEN_TIMEOUT_MS);
          await peer.sendFile(file, sha256, {
            onWaitingForAccept: () =>
              emit('waiting-accept', 0, 0, 'Waiting for the receiving phone to accept...'),
            onVerifying: () =>
              emit('verifying', file.size, 0, 'Waiting for the receiving phone to verify the file...'),
            onProgress: (ackedBytes, totalBytes, speedBytesPerSec) =>
              emit('transferring', ackedBytes, speedBytesPerSec, undefined, totalBytes),
            isCancelled: () => cancelled,
          });
          completed = true;
          emit('completed', file.size, 0, 'File sent and verified on the receiving phone.');
        } catch (error) {
          if (cancelled) {
            emit('cancelled', 0, 0, 'Transfer cancelled.');
            return;
          }
          const failure = error instanceof Error ? error.message : String(error);
          emit('failed', 0, 0, failure);
          throw error;
        } finally {
          peer.close();
        }
      },
      cancel: (): void => {
        if (cancelled || completed) {
          return;
        }
        cancelled = true;
        peer.close();
        emit('cancelled', 0, 0, 'Transfer cancelled.');
      },
    };
  }

  async createReceiveSession(
    offer: DirectOfferSignal,
    callbacks: DirectReceiveCallbacks,
  ): Promise<DirectReceiveSession> {
    if (offer.k !== 'offer') {
      throw new Error('Scan the offer QR code shown on the sending phone.');
    }
    const sessionId = offer.sid;
    const peer = new DirectPeerSession(sessionId);
    let answer: DirectAnswerSignal;
    let qrText: string;
    try {
      answer = await peer.acceptOffer(offer);
      qrText = encodeDirectSignal(answer);
    } catch (error) {
      peer.close();
      throw error;
    }

    let cancelled = false;
    let finished = false;
    const received: { meta: DirectIncomingMeta | null; item: DirectInboxItem | null } = {
      meta: null,
      item: null,
    };

    const emit = (
      phase: DirectPhase,
      loadedBytes: number,
      speedBytesPerSec: number,
      detailMessage?: string,
      totalOverride?: number,
    ): void => {
      const totalBytes = totalOverride ?? received.meta?.sizeBytes ?? 0;
      callbacks.onProgress(
        buildProgress({
          sessionId,
          fileName: received.meta?.fileName ?? 'Incoming file',
          direction: 'receive',
          phase,
          loadedBytes,
          totalBytes,
          speedBytesPerSec,
          totalChunks: totalBytes > 0 ? chunkCountFor(totalBytes) : 1,
          ...(detailMessage ? { detailMessage } : {}),
        }),
      );
    };

    const outcome = (async (): Promise<DirectReceiveOutcome> => {
      try {
        await peer.waitForChannel(DIRECT_RECEIVER_OPEN_TIMEOUT_MS);
        emit('connecting', 0, 0, 'Connected. Waiting for file details...');
        const result = await peer.receiveFile({
          requestAccept: (meta: DirectIncomingMeta): Promise<boolean> => {
            received.meta = meta;
            emit(
              'waiting-accept',
              0,
              0,
              'Review the file and choose Accept or Decline.',
              meta.sizeBytes,
            );
            return callbacks.requestAccept(meta);
          },
          createWriter: (id: string) => this.inbox.createWriter(id),
          commitReceived: async (
            meta: DirectIncomingMeta,
            tier: DirectStorageTier,
            sha256Actual: string,
          ): Promise<void> => {
            const item: DirectInboxItem = {
              id: meta.transferId,
              fileName: meta.fileName,
              mimeType: meta.mimeType,
              sizeBytes: meta.sizeBytes,
              sha256: sha256Actual,
              ...(offer.name ? { senderName: offer.name } : {}),
              receivedAt: Date.now(),
              tier,
            };
            await this.inbox.addItem(item);
            received.item = item;
          },
          onProgress: (bytesReceived: number, totalBytes: number, speedBytesPerSec: number) => {
            emit('transferring', bytesReceived, speedBytesPerSec, undefined, totalBytes);
          },
          isCancelled: () => cancelled,
        });

        if (result === 'completed') {
          const completedMeta = received.meta;
          const completedItem = received.item;
          if (!completedItem || !completedMeta) {
            throw new Error('Received file could not be committed to the Inbox.');
          }
          emit(
            'completed',
            completedMeta.sizeBytes,
            0,
            'File verified and saved to Inbox.',
            completedMeta.sizeBytes,
          );
          return { status: 'completed', item: completedItem };
        }
        if (result === 'rejected') {
          emit('rejected', 0, 0, 'File declined.', received.meta?.sizeBytes ?? 0);
          return { status: 'rejected' };
        }
        emit('cancelled', 0, 0, 'Transfer cancelled.', received.meta?.sizeBytes ?? 0);
        return { status: 'cancelled' };
      } catch (error) {
        if (cancelled) {
          emit('cancelled', 0, 0, 'Transfer cancelled.', received.meta?.sizeBytes ?? 0);
          return { status: 'cancelled' };
        }
        const failure = error instanceof Error ? error.message : String(error);
        emit('failed', 0, 0, failure, received.meta?.sizeBytes ?? 0);
        throw error;
      } finally {
        finished = true;
        peer.close();
      }
    })();
    outcome.catch(() => undefined);

    return {
      sessionId,
      answer,
      qrText,
      expiresAt: answer.exp,
      ...(offer.name ? { senderName: offer.name } : {}),
      outcome,
      cancel: (): void => {
        if (cancelled || finished) {
          return;
        }
        cancelled = true;
        peer.close();
      },
    };
  }
}
