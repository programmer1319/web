/// <reference lib="webworker" />

import { IncrementalSha256 } from './incremental-sha256';

interface HashFileMessage {
  id: string;
  file: Blob;
  sliceBytes?: number;
}

addEventListener('message', async ({ data }: MessageEvent<HashFileMessage>) => {
  const { id, file, sliceBytes = 2 * 1024 * 1024 } = data;
  try {
    const hasher = new IncrementalSha256();
    let offset = 0;
    while (offset < file.size) {
      const end = Math.min(offset + sliceBytes, file.size);
      const buf = await file.slice(offset, end).arrayBuffer();
      hasher.update(new Uint8Array(buf));
      offset = end;
      postMessage({ id, type: 'progress', processedBytes: offset, totalBytes: file.size });
    }
    const sha256 = hasher.digestHex();
    postMessage({ id, type: 'done', sha256 });
  } catch (error) {
    postMessage({
      id,
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
