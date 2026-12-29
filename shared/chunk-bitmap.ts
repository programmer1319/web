/**
 * Pure TypeScript bitset utilities for compact per-chunk transfer manifests.
 * 1 bit per chunk => 1,000 chunks occupy only 125 bytes in storage/manifests/.
 */
export function createEmptyBitmap(totalChunks: number): Uint8Array {
  const safeCount = Math.max(0, Math.floor(totalChunks));
  return new Uint8Array(Math.ceil(safeCount / 8));
}

interface NodeBufferLike {
  from(data: Uint8Array): { toString(encoding: 'base64'): string };
  from(data: string, encoding: 'base64'): Uint8Array;
}

function getNodeBuffer(): NodeBufferLike | null {
  const candidate = (globalThis as { Buffer?: unknown }).Buffer;
  return candidate && typeof candidate === 'object' ? (candidate as NodeBufferLike) : null;
}

export function bitmapToBase64(bitmap: Uint8Array): string {
  const nodeBuffer = getNodeBuffer();
  if (nodeBuffer) {
    return nodeBuffer.from(bitmap).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bitmap.length; i++) {
    binary += String.fromCharCode(bitmap[i] ?? 0);
  }
  return btoa(binary);
}

export function base64ToBitmap(base64: string, totalChunks: number): Uint8Array {
  const expectedLen = Math.ceil(Math.max(0, Math.floor(totalChunks)) / 8);
  let raw: Uint8Array;
  const nodeBuffer = getNodeBuffer();
  if (nodeBuffer) {
    raw = new Uint8Array(nodeBuffer.from(base64, 'base64'));
  } else {
    const bin = atob(base64);
    raw = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      raw[i] = bin.charCodeAt(i);
    }
  }

  if (raw.length === expectedLen) {
    return raw;
  }

  const normalized = new Uint8Array(expectedLen);
  normalized.set(raw.subarray(0, Math.min(raw.length, expectedLen)));
  return normalized;
}

export function isChunkCompleted(bitmap: Uint8Array, index: number): boolean {
  if (index < 0) return false;
  const byteIndex = Math.floor(index / 8);
  const bitMask = 1 << (index % 8);
  return ((bitmap[byteIndex] ?? 0) & bitMask) !== 0;
}

export function markChunkCompleted(bitmap: Uint8Array, index: number): boolean {
  if (index < 0) return false;
  const byteIndex = Math.floor(index / 8);
  if (byteIndex >= bitmap.length) return false;
  const bitMask = 1 << (index % 8);
  const prev = bitmap[byteIndex] ?? 0;
  const alreadySet = (prev & bitMask) !== 0;
  bitmap[byteIndex] = prev | bitMask;
  return !alreadySet;
}

export function countCompletedChunks(bitmap: Uint8Array, totalChunks: number): number {
  let count = 0;
  for (let i = 0; i < totalChunks; i++) {
    if (isChunkCompleted(bitmap, i)) count++;
  }
  return count;
}

export function getMissingChunkIndices(
  bitmap: Uint8Array,
  totalChunks: number,
  limit?: number,
): number[] {
  const missing: number[] = [];
  for (let i = 0; i < totalChunks; i++) {
    if (!isChunkCompleted(bitmap, i)) {
      missing.push(i);
      if (limit !== undefined && missing.length >= limit) {
        break;
      }
    }
  }
  return missing;
}

