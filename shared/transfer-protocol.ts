import { TransferMode, TransferStatus } from './enums';

export interface InitiateChunkedUploadRequest {
  transferId: string;
  totalSizeBytes: number;
  chunkSizeBytes?: number;
  sha256Expected?: string;
}

export interface ChunkedUploadStatusResponse {
  transferId: string;
  totalSizeBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  completedChunksCount: number;
  completedBytes: number;
  missingChunkIndices: number[];
  completedBitmapBase64: string;
  sha256Expected: string | null;
  status: TransferStatus;
  mode: TransferMode;
}

export interface ChunkUploadAckResponse {
  transferId: string;
  chunkIndex: number;
  chunkSize: number;
  chunkSha256: string;
  completedChunksCount: number;
  totalChunks: number;
}

export interface CompleteChunkedUploadRequest {
  sha256Expected?: string;
}

export interface SignalOfferPayload {
  transferId: string;
  targetDeviceId: string;
  fromDeviceId?: string;
  sdp: { type: 'offer'; sdp?: string };
}

export interface SignalAnswerPayload {
  transferId: string;
  targetDeviceId: string;
  fromDeviceId?: string;
  sdp: { type: 'answer'; sdp?: string };
}

export interface SignalIcePayload {
  transferId: string;
  targetDeviceId: string;
  fromDeviceId?: string;
  candidate: {
    candidate?: string;
    sdpMid?: string | null;
    sdpMLineIndex?: number | null;
    usernameFragment?: string | null;
  };
}

export interface TransferProgressSignalPayload {
  transferId: string;
  bytesAcked: number;
  totalBytes: number;
  speedBytesPerSec: number;
  mode: TransferMode;
}

export interface TransferFallbackSignalPayload {
  transferId: string;
  reason: string;
}

/**
 * WebRTC DataChannel Control Messages (sent as JSON text frames on the data channel).
 * Binary data chunks are sent as ArrayBuffers with an 8-byte header:
 *   [0..3] uint32 big-endian chunkIndex
 *   [4..7] uint32 big-endian payloadLength
 *   [8.. ] raw chunk bytes
 */
export type DataChannelControlMessage =
  | {
      type: 'META';
      transferId: string;
      fileName: string;
      mimeType: string;
      totalSizeBytes: number;
      chunkSizeBytes: number;
      totalChunks: number;
      sha256Expected: string | null;
    }
  | {
      type: 'RESUME_BITMAP';
      transferId: string;
      completedBitmapBase64: string;
    }
  | {
      type: 'ACK';
      transferId: string;
      chunkIndex: number;
      bytesReceived: number;
    }
  | {
      type: 'NACK';
      transferId: string;
      chunkIndex: number;
      reason: string;
    }
  | {
      type: 'PAUSE';
      transferId: string;
    }
  | {
      type: 'RESUME';
      transferId: string;
    }
  | {
      type: 'ACCEPT';
      transferId: string;
    }
  | {
      type: 'REJECT';
      transferId: string;
      reason?: string;
    }
  | {
      type: 'COMPLETE';
      transferId: string;
      sha256Actual: string;
    }
  | {
      type: 'VERIFIED';
      transferId: string;
      ok: boolean;
      sha256Actual: string;
      error?: string;
    };

export const P2P_CHUNK_HEADER_BYTES = 8;

export function encodeP2pChunkFrame(chunkIndex: number, payload: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(P2P_CHUNK_HEADER_BYTES + payload.byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, chunkIndex, false);
  view.setUint32(4, payload.byteLength, false);
  new Uint8Array(buffer, P2P_CHUNK_HEADER_BYTES).set(payload);
  return buffer;
}

export function decodeP2pChunkFrame(buffer: ArrayBuffer): {
  chunkIndex: number;
  payload: Uint8Array;
} {
  if (buffer.byteLength < P2P_CHUNK_HEADER_BYTES) {
    throw new Error('Malformed P2P chunk frame: shorter than header');
  }
  const view = new DataView(buffer);
  const chunkIndex = view.getUint32(0, false);
  const payloadLen = view.getUint32(4, false);
  if (P2P_CHUNK_HEADER_BYTES + payloadLen !== buffer.byteLength) {
    throw new Error('Malformed P2P chunk frame: payload length mismatch');
  }
  return {
    chunkIndex,
    payload: new Uint8Array(buffer, P2P_CHUNK_HEADER_BYTES, payloadLen),
  };
}

