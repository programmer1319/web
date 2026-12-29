import { IncrementalSha256 } from './incremental-sha256';

/**
 * Computes SHA-256 of a File/Blob incrementally in a dedicated Web Worker
 * (with graceful main-thread sliced fallback if Web Workers are unavailable).
 */
export async function computeFileSha256(
  file: Blob,
  onProgress?: (processedBytes: number, totalBytes: number) => void,
): Promise<string> {
  if (typeof Worker !== 'undefined') {
    return new Promise<string>((resolve, reject) => {
      const worker = new Worker(new URL('./sha256.worker', import.meta.url), {
        type: 'module',
      });
      const id = `${Date.now()}-${Math.random()}`;

      worker.onmessage = (event: MessageEvent<{
        id: string;
        type: 'progress' | 'done' | 'error';
        processedBytes?: number;
        totalBytes?: number;
        sha256?: string;
        error?: string;
      }>) => {
        const msg = event.data;
        if (msg.id !== id) return;
        if (msg.type === 'progress') {
          onProgress?.(msg.processedBytes ?? 0, msg.totalBytes ?? file.size);
        } else if (msg.type === 'done' && msg.sha256) {
          worker.terminate();
          resolve(msg.sha256);
        } else if (msg.type === 'error') {
          worker.terminate();
          reject(new Error(msg.error || 'SHA-256 worker failed'));
        }
      };

      worker.onerror = (err) => {
        worker.terminate();
        reject(new Error(err.message || 'SHA-256 worker error'));
      };

      worker.postMessage({ id, file });
    });
  }

  const hasher = new IncrementalSha256();
  const sliceSize = 2 * 1024 * 1024;
  let offset = 0;
  while (offset < file.size) {
    const end = Math.min(offset + sliceSize, file.size);
    const buf = await file.slice(offset, end).arrayBuffer();
    hasher.update(new Uint8Array(buf));
    offset = end;
    onProgress?.(offset, file.size);
  }
  return hasher.digestHex();
}
