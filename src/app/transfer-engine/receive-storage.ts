export type ReceiveStorageTier = 'opfs' | 'indexeddb' | 'memory';

export interface ReceiveStorageSink {
  readonly tier: ReceiveStorageTier;
  appendChunk(chunk: Uint8Array): Promise<void>;
  finalize(mimeType: string): Promise<Blob>;
  cleanup(): Promise<void>;
}

/**
 * Tier 1: Origin Private File System (OPFS) disk-backed sink.
 * Prevents whole-file RAM buffering during multi-GB WebRTC P2P receives.
 */
class OpfsReceiveSink implements ReceiveStorageSink {
  readonly tier: ReceiveStorageTier = 'opfs';

  private constructor(
    private readonly dirHandle: FileSystemDirectoryHandle,
    private readonly fileName: string,
    private readonly fileHandle: FileSystemFileHandle,
    private readonly writable: FileSystemWritableFileStream,
  ) {}

  static async tryCreate(transferId: string): Promise<OpfsReceiveSink | null> {
    try {
      const storageObj = navigator.storage as StorageManager & {
        getDirectory?: () => Promise<FileSystemDirectoryHandle>;
      };
      if (typeof storageObj?.getDirectory !== 'function') {
        return null;
      }
      const root = await storageObj.getDirectory();
      const dir = await root.getDirectoryHandle('localshare-rx', { create: true });
      const fileName = `rx-${transferId}.bin`;
      const fileHandle = await dir.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      return new OpfsReceiveSink(dir, fileName, fileHandle, writable);
    } catch {
      return null;
    }
  }

  async appendChunk(chunk: Uint8Array): Promise<void> {
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    await this.writable.write(copy);
  }

  async finalize(mimeType: string): Promise<Blob> {
    await this.writable.close();
    const file = await this.fileHandle.getFile();
    return mimeType && file.type !== mimeType ? file.slice(0, file.size, mimeType) : file;
  }

  async cleanup(): Promise<void> {
    try {
      await this.writable.abort();
    } catch {
      // Already closed
    }
    try {
      await this.dirHandle.removeEntry(this.fileName);
    } catch {
      // Ignore if already removed
    }
  }
}

/**
 * Tier 2: IndexedDB chunk sink for non-OPFS contexts (e.g. HTTP LAN).
 */
class IndexedDbReceiveSink implements ReceiveStorageSink {
  readonly tier: ReceiveStorageTier = 'indexeddb';
  private seq = 0;

  private constructor(
    private readonly db: IDBDatabase,
    private readonly transferId: string,
  ) {}

  static async tryCreate(transferId: string): Promise<IndexedDbReceiveSink | null> {
    if (typeof indexedDB === 'undefined') {
      return null;
    }
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('localshare-rx-cache', 1);
        req.onupgradeneeded = () => {
          const database = req.result;
          if (!database.objectStoreNames.contains('chunks')) {
            database.createObjectStore('chunks');
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return new IndexedDbReceiveSink(db, transferId);
    } catch {
      return null;
    }
  }

  async appendChunk(chunk: Uint8Array): Promise<void> {
    const key = `${this.transferId}:${String(this.seq++).padStart(8, '0')}`;
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);

    await new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction('chunks', 'readwrite');
      tx.objectStore('chunks').put(copy, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async finalize(mimeType: string): Promise<Blob> {
    const parts: BlobPart[] = [];
    for (let i = 0; i < this.seq; i++) {
      const key = `${this.transferId}:${String(i).padStart(8, '0')}`;
      const chunk = await new Promise<Uint8Array | undefined>((resolve, reject) => {
        const tx = this.db.transaction('chunks', 'readonly');
        const req = tx.objectStore('chunks').get(key);
        req.onsuccess = () => resolve(req.result as Uint8Array | undefined);
        req.onerror = () => reject(req.error);
      });
      if (chunk) {
        parts.push(new Uint8Array(chunk));
      }
    }
    return new Blob(parts, { type: mimeType });
  }

  async cleanup(): Promise<void> {
    try {
      await new Promise<void>((resolve) => {
        const tx = this.db.transaction('chunks', 'readwrite');
        const store = tx.objectStore('chunks');
        for (let i = 0; i < this.seq; i++) {
          store.delete(`${this.transferId}:${String(i).padStart(8, '0')}`);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } finally {
      this.db.close();
    }
  }
}

/**
 * Tier 3: In-memory Blob fallback when neither OPFS nor IndexedDB is permitted.
 */
class MemoryReceiveSink implements ReceiveStorageSink {
  readonly tier: ReceiveStorageTier = 'memory';
  private parts: BlobPart[] = [];

  async appendChunk(chunk: Uint8Array): Promise<void> {
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    this.parts.push(copy);
  }

  async finalize(mimeType: string): Promise<Blob> {
    const blob = new Blob(this.parts, { type: mimeType });
    this.parts = [];
    return blob;
  }

  async cleanup(): Promise<void> {
    this.parts = [];
  }
}

export async function createReceiveStorageSink(transferId: string): Promise<ReceiveStorageSink> {
  const opfs = await OpfsReceiveSink.tryCreate(transferId);
  if (opfs) return opfs;

  const idb = await IndexedDbReceiveSink.tryCreate(transferId);
  if (idb) return idb;

  return new MemoryReceiveSink();
}
