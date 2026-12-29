import {
  decodeP2pChunkFrame,
  encodeP2pChunkFrame,
  type DataChannelControlMessage,
  type SignalAnswerPayload,
  type SignalIcePayload,
  type SignalOfferPayload,
} from '@localshare/shared';
import { IncrementalSha256 } from './incremental-sha256';
import { createReceiveStorageSink, type ReceiveStorageSink } from './receive-storage';

const BUFFER_LOW_THRESHOLD = 256 * 1024; // 256 KB
const BUFFER_HIGH_WATERMARK = 1024 * 1024; // 1 MB
const P2P_SUBCHUNK_SIZE = 64 * 1024; // 64 KB safe SCTP message size across Chrome/Firefox/Safari
const P2P_CONNECT_TIMEOUT_MS = 7000;

export interface WebRtcSignalAdapter {
  sendOffer(payload: SignalOfferPayload): void;
  sendAnswer(payload: SignalAnswerPayload): void;
  sendIce(payload: SignalIcePayload): void;
}

export interface P2pSendCallbacks {
  onProgress: (ackedBytes: number, totalBytes: number, speedBytesPerSec: number) => void;
  isPaused: () => boolean;
  isCancelled: () => boolean;
}

/**
 * UI-independent WebRTC DataChannel peer session for Direct LAN P2P.
 * Configured with empty iceServers (host LAN candidates only) so offline Wi-Fi/hotspots
 * negotiate immediately without public STUN stalls.
 */
export class WebRtcPeerSession {
  private readonly pc: RTCPeerConnection;
  private channel: RTCDataChannel | null = null;
  private closed = false;

  constructor(
    private readonly transferId: string,
    private readonly peerDeviceId: string,
    private readonly signal: WebRtcSignalAdapter,
  ) {
    this.pc = new RTCPeerConnection({ iceServers: [] });

    this.pc.onicecandidate = (event) => {
      if (event.candidate && !this.closed) {
        this.signal.sendIce({
          transferId: this.transferId,
          targetDeviceId: this.peerDeviceId,
          candidate: event.candidate.toJSON(),
        });
      }
    };
  }

  async addRemoteIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (this.closed) return;
    try {
      await this.pc.addIceCandidate(candidate);
    } catch {
      // Ignore late or duplicate ICE candidates during state transitions
    }
  }

  async handleRemoteAnswer(sdp: RTCSessionDescriptionInit): Promise<void> {
    if (this.closed) return;
    await this.pc.setRemoteDescription(sdp);
  }

  /**
   * Sender side: creates DataChannel, sends offer, waits up to 7s for direct LAN channel open.
   */
  async connectAsSender(): Promise<RTCDataChannel> {
    const channel = this.pc.createDataChannel(`localshare-${this.transferId}`, {
      ordered: true,
    });
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = BUFFER_LOW_THRESHOLD;
    this.channel = channel;

    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);

    this.signal.sendOffer({
      transferId: this.transferId,
      targetDeviceId: this.peerDeviceId,
      sdp: { type: 'offer', sdp: offer.sdp },
    });

    return new Promise<RTCDataChannel>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.close();
        reject(new Error('Direct WebRTC P2P connection timed out on LAN'));
      }, P2P_CONNECT_TIMEOUT_MS);

      channel.onopen = () => {
        clearTimeout(timer);
        resolve(channel);
      };

      channel.onerror = () => {
        clearTimeout(timer);
        this.close();
        reject(new Error('WebRTC DataChannel error'));
      };

      this.pc.onconnectionstatechange = () => {
        if (this.pc.connectionState === 'failed' || this.pc.connectionState === 'disconnected') {
          clearTimeout(timer);
          this.close();
          reject(new Error(`WebRTC peer state: ${this.pc.connectionState}`));
        }
      };
    });
  }

  /**
   * Sender side: streams a File over the open DataChannel respecting bufferedAmount backpressure.
   */
  async sendFileOverChannel(
    channel: RTCDataChannel,
    file: File,
    expectedSha256: string,
    callbacks: P2pSendCallbacks,
  ): Promise<void> {
    const totalChunks = Math.max(1, Math.ceil(file.size / P2P_SUBCHUNK_SIZE));
    const startTime = performance.now();

    const metaMsg: DataChannelControlMessage = {
      type: 'META',
      transferId: this.transferId,
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      totalSizeBytes: file.size,
      chunkSizeBytes: P2P_SUBCHUNK_SIZE,
      totalChunks,
      sha256Expected: expectedSha256,
    };
    channel.send(JSON.stringify(metaMsg));

    let verifiedResolve: (() => void) | null = null;
    let verifiedReject: ((err: Error) => void) | null = null;
    const verifiedPromise = new Promise<void>((res, rej) => {
      verifiedResolve = res;
      verifiedReject = rej;
    });

    channel.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      if (typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data) as DataChannelControlMessage;
        if (msg.type === 'ACK') {
          const elapsed = Math.max(0.05, (performance.now() - startTime) / 1000);
          callbacks.onProgress(msg.bytesReceived, file.size, msg.bytesReceived / elapsed);
        } else if (msg.type === 'VERIFIED') {
          if (msg.ok) {
            verifiedResolve?.();
          } else {
            verifiedReject?.(new Error(msg.error || 'Receiver reported SHA-256 mismatch'));
          }
        }
      } catch {
        // Ignore malformed control frames
      }
    };

    for (let idx = 0; idx < totalChunks; idx++) {
      while (callbacks.isPaused() && !callbacks.isCancelled()) {
        await new Promise((r) => setTimeout(r, 200));
      }
      if (callbacks.isCancelled() || channel.readyState !== 'open') {
        throw new Error('Transfer cancelled or DataChannel closed');
      }

      if (channel.bufferedAmount >= BUFFER_HIGH_WATERMARK) {
        await new Promise<void>((resolve) => {
          const onLow = () => {
            channel.removeEventListener('bufferedamountlow', onLow);
            resolve();
          };
          channel.addEventListener('bufferedamountlow', onLow);
        });
      }

      const start = idx * P2P_SUBCHUNK_SIZE;
      const end = Math.min(start + P2P_SUBCHUNK_SIZE, file.size);
      const sliceBuf = await file.slice(start, end).arrayBuffer();
      const frame = encodeP2pChunkFrame(idx, new Uint8Array(sliceBuf));
      channel.send(frame);
    }

    const completeMsg: DataChannelControlMessage = {
      type: 'COMPLETE',
      transferId: this.transferId,
      sha256Actual: expectedSha256,
    };
    channel.send(JSON.stringify(completeMsg));

    await verifiedPromise;
  }

  /**
   * Receiver side: answers remote offer, receives framed binary chunks, verifies SHA-256 incrementally,
   * and returns the verified Blob for saving.
   */
  async acceptOfferAndReceive(
    offer: RTCSessionDescriptionInit,
    onProgress: (bytesReceived: number, totalBytes: number, speedBytesPerSec: number) => void,
    onComplete: (result: { blob: Blob; fileName: string; sha256Actual: string }) => void,
    onError: (err: Error) => void,
  ): Promise<void> {
    await this.pc.setRemoteDescription(offer);

    this.pc.ondatachannel = (event) => {
      const channel = event.channel;
      channel.binaryType = 'arraybuffer';
      this.channel = channel;

      const hasher = new IncrementalSha256();
      const sinkPromise: Promise<ReceiveStorageSink> = createReceiveStorageSink(this.transferId);
      let writeQueue: Promise<void> = Promise.resolve();
      let meta: Extract<DataChannelControlMessage, { type: 'META' }> | null = null;
      let bytesReceived = 0;
      const startTime = performance.now();

      channel.onmessage = (msgEvent: MessageEvent<string | ArrayBuffer>) => {
        if (typeof msgEvent.data === 'string') {
          const ctrl = JSON.parse(msgEvent.data) as DataChannelControlMessage;
          if (ctrl.type === 'META') {
            meta = ctrl;
          } else if (ctrl.type === 'COMPLETE') {
            writeQueue = writeQueue.then(async () => {
              const sink = await sinkPromise;
              const actualSha = hasher.digestHex();
              const expected = meta?.sha256Expected ?? ctrl.sha256Actual;
              const ok = !expected || actualSha === expected.toLowerCase();

              const reply: DataChannelControlMessage = {
                type: 'VERIFIED',
                transferId: this.transferId,
                ok,
                sha256Actual: actualSha,
                error: ok ? undefined : 'SHA-256 mismatch on receiver',
              };
              channel.send(JSON.stringify(reply));

              if (ok && meta) {
                const blob = await sink.finalize(meta.mimeType);
                onComplete({ blob, fileName: meta.fileName, sha256Actual: actualSha });
                setTimeout(() => void sink.cleanup(), 5000);
              } else {
                await sink.cleanup();
                onError(new Error('Direct P2P SHA-256 integrity verification failed'));
              }
            });
          }
          return;
        }

        const { chunkIndex, payload } = decodeP2pChunkFrame(msgEvent.data);
        const copy = new Uint8Array(payload.byteLength);
        copy.set(payload);
        hasher.update(copy);
        bytesReceived += copy.byteLength;

        writeQueue = writeQueue.then(async () => {
          const sink = await sinkPromise;
          await sink.appendChunk(copy);
        });

        const elapsed = Math.max(0.05, (performance.now() - startTime) / 1000);
        const total = meta?.totalSizeBytes ?? bytesReceived;
        onProgress(bytesReceived, total, bytesReceived / elapsed);

        if (chunkIndex % 4 === 0 || bytesReceived >= total) {
          const ack: DataChannelControlMessage = {
            type: 'ACK',
            transferId: this.transferId,
            chunkIndex,
            bytesReceived,
          };
          channel.send(JSON.stringify(ack));
        }
      };

      channel.onerror = () => {
        void sinkPromise.then((s) => s.cleanup());
        onError(new Error('WebRTC DataChannel receive error'));
      };
    };

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);

    this.signal.sendAnswer({
      transferId: this.transferId,
      targetDeviceId: this.peerDeviceId,
      sdp: { type: 'answer', sdp: answer.sdp },
    });
  }

  close(): void {
    this.closed = true;
    try {
      this.channel?.close();
    } catch {
      // ignore
    }
    try {
      this.pc.close();
    } catch {
      // ignore
    }
    this.channel = null;
  }
}
