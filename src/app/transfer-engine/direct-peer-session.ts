import {
  DIRECT_SESSION_ID_PATTERN,
  createDirectAnswerSignal,
  createDirectOfferSignal,
  decodeP2pChunkFrame,
  encodeP2pChunkFrame,
  sanitizeFilename,
  type DataChannelControlMessage,
  type DirectAnswerSignal,
  type DirectOfferSignal,
} from '@localshare/shared';
import type { DirectReceiveWriter, DirectStorageTier } from './direct-inbox-store';
import { IncrementalSha256 } from './incremental-sha256';

export const DIRECT_P2P_CHUNK_SIZE = 64 * 1024;
export const DIRECT_MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024 * 1024;
export const DIRECT_RECEIVER_OPEN_TIMEOUT_MS = 10 * 60 * 1000;
export const DIRECT_SENDER_OPEN_TIMEOUT_MS = 20_000;
export const DIRECT_ACCEPT_TIMEOUT_MS = 180_000;
export const DIRECT_VERIFY_TIMEOUT_MS = 120_000;
export const DIRECT_META_TIMEOUT_MS = 30_000;
const ICE_GATHERING_TIMEOUT_MS = 3_000;
const BUFFER_LOW_THRESHOLD = 256 * 1024;
const BUFFER_HIGH_WATERMARK = 1024 * 1024;
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;

export interface DirectIncomingMeta {
  transferId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  sha256Expected: string;
}

export interface DirectSendFileCallbacks {
  onWaitingForAccept: () => void;
  onVerifying?: () => void;
  onProgress: (ackedBytes: number, totalBytes: number, speedBytesPerSec: number) => void;
  isCancelled: () => boolean;
}

export interface DirectReceiveFileOptions {
  requestAccept: (meta: DirectIncomingMeta) => Promise<boolean>;
  createWriter: (transferId: string) => Promise<DirectReceiveWriter>;
  commitReceived: (
    meta: DirectIncomingMeta,
    tier: DirectStorageTier,
    sha256Actual: string,
  ) => Promise<void>;
  onProgress: (bytesReceived: number, totalBytes: number, speedBytesPerSec: number) => void;
  isCancelled: () => boolean;
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForIceGatheringComplete(
  pc: RTCPeerConnection,
  timeoutMs = ICE_GATHERING_TIMEOUT_MS,
): Promise<void> {
  if (pc.iceGatheringState === 'complete') {
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', checkState);
      resolve();
    };
    const checkState = (): void => {
      if (pc.iceGatheringState === 'complete') {
        finish();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', checkState);
    checkState();
  });
}

function validateIncomingMeta(
  message: Extract<DataChannelControlMessage, { type: 'META' }>,
  sessionId: string,
): DirectIncomingMeta {
  if (message.transferId !== sessionId) {
    throw new Error('Sender proposed a mismatched transfer session.');
  }
  if (
    !Number.isInteger(message.totalSizeBytes) ||
    message.totalSizeBytes < 0 ||
    message.totalSizeBytes > DIRECT_MAX_FILE_SIZE_BYTES
  ) {
    throw new Error('Sender proposed an unsupported file size.');
  }
  if (
    !Number.isInteger(message.chunkSizeBytes) ||
    message.chunkSizeBytes < 1024 ||
    message.chunkSizeBytes > 1024 * 1024
  ) {
    throw new Error('Sender proposed an invalid chunk size.');
  }
  const expectedChunks = Math.max(1, Math.ceil(message.totalSizeBytes / message.chunkSizeBytes));
  if (!Number.isInteger(message.totalChunks) || message.totalChunks !== expectedChunks) {
    throw new Error('Sender proposed an invalid chunk count.');
  }
  if (typeof message.sha256Expected !== 'string' || !SHA256_PATTERN.test(message.sha256Expected)) {
    throw new Error('Sender did not include a valid SHA-256 checksum.');
  }
  const mimeType =
    typeof message.mimeType === 'string' && message.mimeType.length > 0 && message.mimeType.length <= 255
      ? message.mimeType
      : 'application/octet-stream';
  return {
    transferId: message.transferId,
    fileName: sanitizeFilename(message.fileName || '', 'received-file'),
    mimeType,
    sizeBytes: message.totalSizeBytes,
    chunkSizeBytes: message.chunkSizeBytes,
    totalChunks: message.totalChunks,
    sha256Expected: message.sha256Expected.toLowerCase(),
  };
}

/**
 * UI-independent WebRTC DataChannel session for PC-less Direct Mode.
 * Signaling is carried entirely by two QR codes (offer and answer); no server is involved.
 * WebRTC DTLS encrypts transport and the QR-exchanged SDP fingerprints authenticate the peer.
 */
export class DirectPeerSession {
  private readonly pc: RTCPeerConnection;
  private channel: RTCDataChannel | null = null;
  private openPromise: Promise<RTCDataChannel> | null = null;
  private resolveOpen: ((channel: RTCDataChannel) => void) | null = null;
  private messageHandler: ((data: string | ArrayBuffer) => void) | null = null;
  private pendingMessages: Array<string | ArrayBuffer> = [];
  private closed = false;
  private readonly closedPromise: Promise<never>;
  private rejectClosed: (error: Error) => void = () => undefined;

  constructor(readonly sessionId: string) {
    if (!DIRECT_SESSION_ID_PATTERN.test(sessionId)) {
      throw new Error('Invalid direct session identifier');
    }
    this.pc = new RTCPeerConnection({ iceServers: [] });
    this.closedPromise = new Promise<never>((_, reject) => {
      this.rejectClosed = reject;
    });
    this.closedPromise.catch(() => undefined);
    this.pc.onconnectionstatechange = () => {
      if (this.closed) {
        return;
      }
      if (this.pc.connectionState === 'failed') {
        this.failSession('Direct connection failed. Check that both phones are on the same Wi-Fi or hotspot.');
      } else if (this.pc.connectionState === 'closed') {
        this.failSession('Direct connection closed.');
      }
    };
  }

  async createOffer(senderName: string): Promise<DirectOfferSignal> {
    const channel = this.pc.createDataChannel(`localshare-direct-${this.sessionId}`, {
      ordered: true,
    });
    this.adoptChannel(channel);
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await waitForIceGatheringComplete(this.pc);
    const sdp = this.pc.localDescription?.sdp;
    if (!sdp) {
      throw new Error('Could not create a direct connection offer.');
    }
    return createDirectOfferSignal({ sid: this.sessionId, sdp, name: senderName });
  }

  async acceptOffer(offer: DirectOfferSignal): Promise<DirectAnswerSignal> {
    if (offer.sid !== this.sessionId) {
      throw new Error('Offer does not match this direct session.');
    }
    this.pc.ondatachannel = (event) => {
      this.adoptChannel(event.channel);
    };
    await this.pc.setRemoteDescription({ type: 'offer', sdp: offer.sdp });
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await waitForIceGatheringComplete(this.pc);
    const sdp = this.pc.localDescription?.sdp;
    if (!sdp) {
      throw new Error('Could not create a direct connection answer.');
    }
    return createDirectAnswerSignal({ sid: this.sessionId, sdp });
  }

  async applyAnswer(answer: DirectAnswerSignal): Promise<void> {
    if (answer.sid !== this.sessionId) {
      throw new Error('That answer QR belongs to a different transfer. Scan the code on the receiving phone.');
    }
    await this.pc.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
  }

  waitForChannel(timeoutMs: number): Promise<RTCDataChannel> {
    if (this.channel?.readyState === 'open') {
      return Promise.resolve(this.channel);
    }
    if (!this.openPromise) {
      this.openPromise = new Promise<RTCDataChannel>((resolve) => {
        this.resolveOpen = resolve;
      });
    }
    return this.raceWithAbort(
      this.openPromise,
      timeoutMs,
      'Direct connection timed out. Keep both phones on the same Wi-Fi or hotspot and try again.',
    );
  }

  private adoptChannel(channel: RTCDataChannel): void {
    if (this.closed) {
      channel.close();
      return;
    }
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = BUFFER_LOW_THRESHOLD;
    channel.onopen = () => {
      this.resolveOpen?.(channel);
    };
    channel.onclose = () => {
      if (!this.closed) {
        this.failSession('The other phone disconnected before the transfer completed.');
      }
    };
    channel.onerror = () => {
      if (!this.closed) {
        this.failSession('WebRTC DataChannel error. Check Wi-Fi or hotspot connectivity.');
      }
    };
    channel.onmessage = (event: MessageEvent) => {
      this.dispatchMessage(event.data as string | ArrayBuffer);
    };
    if (channel.readyState === 'open') {
      this.resolveOpen?.(channel);
    }
  }

  private dispatchMessage(data: string | ArrayBuffer): void {
    if (this.messageHandler) {
      this.messageHandler(data);
    } else {
      this.pendingMessages.push(data);
    }
  }

  private setMessageHandler(handler: (data: string | ArrayBuffer) => void): void {
    this.messageHandler = handler;
    const queued = this.pendingMessages;
    this.pendingMessages = [];
    for (const data of queued) {
      handler(data);
    }
  }

  private raceWithAbort<T>(
    promise: Promise<T>,
    timeoutMs: number | null,
    timeoutMessage: string,
    isCancelled?: () => boolean,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let poll: ReturnType<typeof setInterval> | null = null;
      const cleanup = (): void => {
        if (timer) {
          clearTimeout(timer);
        }
        if (poll) {
          clearInterval(poll);
        }
      };
      const finish = (fn: () => void): void => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        fn();
      };
      promise.then(
        (value) => finish(() => resolve(value)),
        (error: unknown) => finish(() => reject(toError(error))),
      );
      this.closedPromise.catch((error: unknown) => finish(() => reject(toError(error))));
      if (timeoutMs !== null) {
        timer = setTimeout(() => finish(() => reject(new Error(timeoutMessage))), timeoutMs);
      }
      if (isCancelled) {
        poll = setInterval(() => {
          if (isCancelled()) {
            finish(() => reject(new Error('Transfer cancelled')));
          }
        }, 100);
      }
    });
  }

  private failSession(message: string): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    const error = new Error(message);
    try {
      this.channel?.close();
    } catch {
      // Channel may already be closed.
    }
    try {
      this.pc.close();
    } catch {
      // Peer connection may already be closed.
    }
    this.rejectClosed(error);
  }

  private sendControl(channel: RTCDataChannel, message: DataChannelControlMessage): void {
    if (this.closed || channel.readyState !== 'open') {
      throw new Error('Direct connection is not open.');
    }
    channel.send(JSON.stringify(message));
  }

  private trySendControl(message: DataChannelControlMessage): void {
    const channel = this.channel;
    if (!channel || channel.readyState !== 'open') {
      return;
    }
    try {
      channel.send(JSON.stringify(message));
    } catch {
      // Best-effort notification after a failure; the original error is reported to the user.
    }
  }

  async sendFile(file: File, sha256: string, callbacks: DirectSendFileCallbacks): Promise<void> {
    const channel = this.channel;
    if (!channel || channel.readyState !== 'open') {
      throw new Error('Direct connection is not open.');
    }
    const totalChunks = Math.max(1, Math.ceil(file.size / DIRECT_P2P_CHUNK_SIZE));
    const meta: DataChannelControlMessage = {
      type: 'META',
      transferId: this.sessionId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      totalSizeBytes: file.size,
      chunkSizeBytes: DIRECT_P2P_CHUNK_SIZE,
      totalChunks,
      sha256Expected: sha256,
    };

    let acceptResolve: ((accepted: boolean) => void) | null = null;
    let acceptReject: ((error: Error) => void) | null = null;
    const acceptPromise = new Promise<boolean>((resolve, reject) => {
      acceptResolve = resolve;
      acceptReject = reject;
    });
    let rejectReason = '';
    let verifiedResolve: (() => void) | null = null;
    let verifiedReject: ((error: Error) => void) | null = null;
    const verifiedPromise = new Promise<void>((resolve, reject) => {
      verifiedResolve = resolve;
      verifiedReject = reject;
    });
    let transferStart = 0;
    let ackedBytes = 0;

    this.setMessageHandler((data) => {
      if (typeof data !== 'string') {
        return;
      }
      let message: DataChannelControlMessage;
      try {
        message = JSON.parse(data) as DataChannelControlMessage;
      } catch {
        const error = new Error('The other phone sent an invalid control message.');
        acceptReject?.(error);
        verifiedReject?.(error);
        this.failSession(error.message);
        return;
      }
      if (!message || typeof message !== 'object' || message.transferId !== this.sessionId) {
        return;
      }
      if (message.type === 'ACCEPT') {
        acceptResolve?.(true);
      } else if (message.type === 'REJECT') {
        rejectReason = typeof message.reason === 'string' ? message.reason : '';
        acceptResolve?.(false);
      } else if (message.type === 'ACK') {
        if (!Number.isFinite(message.bytesReceived) || message.bytesReceived < 0) {
          return;
        }
        ackedBytes = Math.max(ackedBytes, Math.min(message.bytesReceived, file.size));
        const elapsed = Math.max(
          0.05,
          (performance.now() - (transferStart || performance.now())) / 1000,
        );
        callbacks.onProgress(ackedBytes, file.size, ackedBytes / elapsed);
      } else if (message.type === 'VERIFIED') {
        if (message.ok) {
          verifiedResolve?.();
        } else {
          verifiedReject?.(
            new Error(message.error || 'The receiving phone reported a checksum mismatch.'),
          );
        }
      }
    });

    callbacks.onWaitingForAccept();
    this.sendControl(channel, meta);
    const accepted = await this.raceWithAbort(
      acceptPromise,
      DIRECT_ACCEPT_TIMEOUT_MS,
      'The receiving phone did not respond in time.',
      callbacks.isCancelled,
    );
    if (!accepted) {
      throw new Error(rejectReason || 'The receiving phone declined the file.');
    }

    transferStart = performance.now();
    for (let idx = 0; idx < totalChunks; idx++) {
      if (callbacks.isCancelled()) {
        throw new Error('Transfer cancelled');
      }
      while (channel.bufferedAmount >= BUFFER_HIGH_WATERMARK) {
        if (callbacks.isCancelled()) {
          throw new Error('Transfer cancelled');
        }
        if (this.closed || channel.readyState !== 'open') {
          throw new Error('Connection closed while sending.');
        }
        await sleep(25);
      }
      if (this.closed || channel.readyState !== 'open') {
        throw new Error('Connection closed while sending.');
      }
      const start = idx * DIRECT_P2P_CHUNK_SIZE;
      const end = Math.min(start + DIRECT_P2P_CHUNK_SIZE, file.size);
      const slice = await file.slice(start, end).arrayBuffer();
      channel.send(encodeP2pChunkFrame(idx, new Uint8Array(slice)));
    }

    this.sendControl(channel, {
      type: 'COMPLETE',
      transferId: this.sessionId,
      sha256Actual: sha256,
    });
    callbacks.onVerifying?.();
    await this.raceWithAbort(
      verifiedPromise,
      DIRECT_VERIFY_TIMEOUT_MS,
      'Timed out waiting for the receiving phone to verify the file.',
      callbacks.isCancelled,
    );
  }

  private waitForMeta(isCancelled: () => boolean): Promise<DirectIncomingMeta> {
    let resolveMeta: ((meta: DirectIncomingMeta) => void) | null = null;
    let rejectMeta: ((error: Error) => void) | null = null;
    const metaPromise = new Promise<DirectIncomingMeta>((resolve, reject) => {
      resolveMeta = resolve;
      rejectMeta = reject;
    });
    let settled = false;
    this.setMessageHandler((data) => {
      if (settled) {
        return;
      }
      if (typeof data !== 'string') {
        settled = true;
        rejectMeta?.(new Error('Received unexpected binary data before file information.'));
        return;
      }
      let message: DataChannelControlMessage;
      try {
        message = JSON.parse(data) as DataChannelControlMessage;
      } catch {
        settled = true;
        rejectMeta?.(new Error('Sender sent an invalid control message.'));
        return;
      }
      if (message.type !== 'META') {
        settled = true;
        rejectMeta?.(new Error('Sender did not start with file information.'));
        return;
      }
      try {
        const meta = validateIncomingMeta(message, this.sessionId);
        settled = true;
        resolveMeta?.(meta);
      } catch (error) {
        settled = true;
        rejectMeta?.(toError(error));
      }
    });
    return this.raceWithAbort(
      metaPromise,
      DIRECT_META_TIMEOUT_MS,
      'Sender did not send file information in time.',
      isCancelled,
    );
  }

  async receiveFile(options: DirectReceiveFileOptions): Promise<'completed' | 'rejected' | 'cancelled'> {
    const channel = this.channel;
    if (!channel) {
      throw new Error('Direct connection is not open.');
    }

    let meta: DirectIncomingMeta;
    try {
      meta = await this.waitForMeta(options.isCancelled);
    } catch (error) {
      const failure = toError(error);
      this.trySendControl({ type: 'REJECT', transferId: this.sessionId, reason: failure.message });
      throw failure;
    }

    let accepted = false;
    try {
      accepted = await this.raceWithAbort(
        options.requestAccept(meta),
        null,
        '',
        options.isCancelled,
      );
    } catch (error) {
      if (options.isCancelled()) {
        this.trySendControl({ type: 'REJECT', transferId: this.sessionId, reason: 'Cancelled by receiver' });
        return 'cancelled';
      }
      throw toError(error);
    }
    if (!accepted || options.isCancelled()) {
      this.trySendControl({ type: 'REJECT', transferId: this.sessionId, reason: 'Declined by receiver' });
      return 'rejected';
    }

    let writer: DirectReceiveWriter;
    try {
      writer = await options.createWriter(this.sessionId);
    } catch (error) {
      const failure = toError(error);
      this.trySendControl({ type: 'REJECT', transferId: this.sessionId, reason: failure.message });
      throw failure;
    }

    try {
      this.sendControl(channel, { type: 'ACCEPT', transferId: this.sessionId });
    } catch (error) {
      try {
        await writer.discard();
      } catch {
        // Preserve the connection failure that prevented accepting.
      }
      throw toError(error);
    }

    let resolveComplete: (() => void) | null = null;
    let rejectComplete: ((error: Error) => void) | null = null;
    const completionPromise = new Promise<void>((resolve, reject) => {
      resolveComplete = resolve;
      rejectComplete = reject;
    });
    const hasher = new IncrementalSha256();
    let writeQueue: Promise<void> = Promise.resolve();
    let writeError: Error | null = null;
    let bytesReceived = 0;
    let nextChunkIndex = 0;
    let completeSeen = false;
    const startTime = performance.now();
    const failReceive = (error: Error): void => {
      if (!writeError) {
        writeError = error;
      }
      rejectComplete?.(error);
    };

    this.setMessageHandler((data) => {
      if (typeof data === 'string') {
        let message: DataChannelControlMessage;
        try {
          message = JSON.parse(data) as DataChannelControlMessage;
        } catch {
          failReceive(new Error('Sender sent an invalid control message.'));
          return;
        }
        if (message.transferId !== this.sessionId || message.type !== 'COMPLETE' || completeSeen) {
          return;
        }
        completeSeen = true;
        writeQueue = writeQueue
          .then(async () => {
            if (writeError) {
              return;
            }
            try {
              if (bytesReceived !== meta.sizeBytes) {
                throw new Error('Received byte count does not match the declared file size.');
              }
              const actual = hasher.digestHex();
              if (actual !== meta.sha256Expected) {
                this.trySendControl({
                  type: 'VERIFIED',
                  transferId: this.sessionId,
                  ok: false,
                  sha256Actual: actual,
                  error: 'SHA-256 mismatch on receiver',
                });
                await writer.discard();
                failReceive(new Error('File integrity check failed. The received file was discarded.'));
                return;
              }
              await writer.commit();
              await options.commitReceived(meta, writer.tier, actual);
              this.trySendControl({
                type: 'VERIFIED',
                transferId: this.sessionId,
                ok: true,
                sha256Actual: actual,
              });
              resolveComplete?.();
            } catch (error) {
              const failure = toError(error);
              try {
                await writer.discard();
              } catch {
                // Keep the original failure for the user.
              }
              this.trySendControl({
                type: 'VERIFIED',
                transferId: this.sessionId,
                ok: false,
                sha256Actual: '',
                error: failure.message,
              });
              failReceive(failure);
            }
          })
          .catch((error: unknown) => failReceive(toError(error)));
        return;
      }

      if (writeError) {
        return;
      }
      let frame: { chunkIndex: number; payload: Uint8Array };
      try {
        frame = decodeP2pChunkFrame(data);
      } catch (error) {
        failReceive(toError(error));
        return;
      }
      if (frame.chunkIndex !== nextChunkIndex) {
        failReceive(new Error('Received file chunks out of order.'));
        return;
      }
      nextChunkIndex++;
      const copy = new Uint8Array(frame.payload.byteLength);
      copy.set(frame.payload);
      hasher.update(copy);
      bytesReceived += copy.byteLength;
      if (bytesReceived > meta.sizeBytes) {
        failReceive(new Error('Sender sent more data than declared.'));
        return;
      }

      const bytesAtReceive = bytesReceived;
      const chunkIndex = frame.chunkIndex;
      writeQueue = writeQueue
        .then(async () => {
          if (writeError) {
            return;
          }
          await writer.appendChunk(copy);
          if (chunkIndex % 4 === 0 || bytesAtReceive >= meta.sizeBytes) {
            this.sendControl(channel, {
              type: 'ACK',
              transferId: this.sessionId,
              chunkIndex,
              bytesReceived: bytesAtReceive,
            });
          }
        })
        .catch((error: unknown) => failReceive(toError(error)));

      const elapsed = Math.max(0.05, (performance.now() - startTime) / 1000);
      options.onProgress(bytesReceived, meta.sizeBytes, bytesReceived / elapsed);
    });

    try {
      await this.raceWithAbort(completionPromise, null, '', options.isCancelled);
    } catch (error) {
      try {
        await writer.discard();
      } catch {
        // Preserve the original transfer failure.
      }
      if (options.isCancelled()) {
        return 'cancelled';
      }
      throw toError(error);
    }
    return 'completed';
  }

  close(): void {
    this.failSession('Direct transfer cancelled.');
  }
}
