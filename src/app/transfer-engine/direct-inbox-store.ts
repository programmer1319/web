import { DIRECT_SESSION_ID_PATTERN } from '@localshare/shared';

export type DirectStorageTier = 'opfs' | 'indexeddb';

export interface DirectInboxItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  senderName?: string;
  receivedAt: number;
  tier: DirectStorageTier;
}

export interface DirectReceiveWriter {
  readonly tier: DirectStorageTier;
  appendChunk(chunk: Uint8Array): Promise<void>;
  commit(): Promise<void>;
  discard(): Promise<void>;
}

const DIRECT_DB_NAME = 'localshare-direct';
const DIRECT_DB_VERSION = 1;
const INBOX_STORE = 'inbox';
const FILES_STORE = 'files';
const CHUNKS_STORE = 'chunks';
const OPFS_ROOT_DIR = 'localshare-inbox';
const OPFS_FILES_DIR = 'files';

type StorageWithDirectory = StorageManager & {
  getDirectory?: () => Promise<FileSystemDirectoryHandle>;
};

function assertSafeId(id: string): void {
  if (!DIRECT_SESSION_ID_PATTERN.test(id)) {
    throw new Error('Invalid direct transfer identifier');
  }
}

function opfsFileName(id: string): string {
  return `rx-${id}.bin`;
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotFoundError';
}

async function getOpfsDir(create: boolean): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === 'undefined') {
    return null;
  }
  const storageObj = navigator.storage as StorageWithDirectory | undefined;
  if (typeof storageObj?.getDirectory !== 'function') {
    return null;
  }
  try {
    const root = await storageObj.getDirectory();
    const inboxRoot = await root.getDirectoryHandle(OPFS_ROOT_DIR, { create });
    return await inboxRoot.getDirectoryHandle(OPFS_FILES_DIR, { create });
  } catch {
    return null;
  }
}

function openDirectDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this browser'));
  }
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DIRECT_DB_NAME, DIRECT_DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(INBOX_STORE)) {
        database.createObjectStore(INBOX_STORE, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(FILES_STORE)) {
        database.createObjectStore(FILES_STORE);
      }
      if (!database.objectStoreNames.contains(CHUNKS_STORE)) {
        database.createObjectStore(CHUNKS_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local inbox database'));
  });
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Local inbox database request failed'));
  });
}

function idbTransactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Local inbox database transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Local inbox database transaction aborted'));
  });
}

class OpfsDirectWriter implements DirectReceiveWriter {
  readonly tier: DirectStorageTier = 'opfs';
  private closed = false;

  private constructor(
    private readonly dir: FileSystemDirectoryHandle,
    private readonly fileName: string,
    private readonly writable: FileSystemWritableFileStream,
  ) {}

  static async tryCreate(id: string): Promise<OpfsDirectWriter | null> {
    try {
      const dir = await getOpfsDir(true);
      if (!dir) {
        return null;
      }
      const fileName = opfsFileName(id);
      const fileHandle = await dir.getFileHandle(fileName, { create: true });
      if (typeof fileHandle.createWritable !== 'function') {
        return null;
      }
      const writable = await fileHandle.createWritable();
      return new OpfsDirectWriter(dir, fileName, writable);
    } catch {
      return null;
    }
  }

  async appendChunk(chunk: Uint8Array): Promise<void> {
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    await this.writable.write(copy);
  }

  async commit(): Promise<void> {
    if (this.closed) {
      return;
    }
    await this.writable.close();
    this.closed = true;
  }

  async discard(): Promise<void> {
    if (!this.closed) {
      try {
        await this.writable.abort();
      } catch {
        // The stream may already be closed or aborted by the browser.
      }
      this.closed = true;
    }
    try {
      await this.dir.removeEntry(this.fileName);
    } catch (error) {
      if (!isNotFoundError(error)) {
        throw error;
      }
    }
  }
}

class IdbDirectWriter implements DirectReceiveWriter {
  readonly tier: DirectStorageTier = 'indexeddb';
  private seq = 0;
  private closed = false;

  private constructor(
    private readonly db: IDBDatabase,
    private readonly id: string,
  ) {}

  static async tryCreate(id: string): Promise<IdbDirectWriter | null> {
    try {
      const db = await openDirectDatabase();
      return new IdbDirectWriter(db, id);
    } catch {
      return null;
    }
  }

  private chunkKey(sequence: number): string {
    return `${this.id}:${String(sequence).padStart(8, '0')}`;
  }

  async appendChunk(chunk: Uint8Array): Promise<void> {
    if (this.closed) {
      throw new Error('Receive storage is already closed');
    }
    const copy = new Uint8Array(chunk.byteLength);
    copy.set(chunk);
    const tx = this.db.transaction(CHUNKS_STORE, 'readwrite');
    tx.objectStore(CHUNKS_STORE).put(copy, this.chunkKey(this.seq++));
    await idbTransactionDone(tx);
  }

  async commit(): Promise<void> {
    if (this.closed) {
      return;
    }
    const parts: BlobPart[] = [];
    const readTx = this.db.transaction(CHUNKS_STORE, 'readonly');
    const chunksStore = readTx.objectStore(CHUNKS_STORE);
    const requests: Array<Promise<Uint8Array | undefined>> = [];
    for (let i = 0; i < this.seq; i++) {
      requests.push(idbRequest<Uint8Array | undefined>(chunksStore.get(this.chunkKey(i))));
    }
    const chunks = await Promise.all(requests);
    for (const chunk of chunks) {
      if (!chunk) {
        throw new Error('Received file data is incomplete in local storage');
      }
      parts.push(new Uint8Array(chunk));
    }
    const blob = new Blob(parts);
    const writeTx = this.db.transaction([FILES_STORE, CHUNKS_STORE], 'readwrite');
    writeTx.objectStore(FILES_STORE).put(blob, this.id);
    const chunksWrite = writeTx.objectStore(CHUNKS_STORE);
    for (let i = 0; i < this.seq; i++) {
      chunksWrite.delete(this.chunkKey(i));
    }
    await idbTransactionDone(writeTx);
    this.closed = true;
  }

  async discard(): Promise<void> {
    const tx = this.db.transaction([FILES_STORE, CHUNKS_STORE], 'readwrite');
    tx.objectStore(FILES_STORE).delete(this.id);
    const chunksStore = tx.objectStore(CHUNKS_STORE);
    for (let i = 0; i < this.seq; i++) {
      chunksStore.delete(this.chunkKey(i));
    }
    await idbTransactionDone(tx);
    this.closed = true;
  }
}

/**
 * Persistent on-device storage for files received in PC-less Direct Mode.
 * File bytes live in OPFS when available, otherwise in IndexedDB; metadata lives in IndexedDB.
 */
export class DirectInboxStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = openDirectDatabase();
    }
    return this.dbPromise;
  }

  async createWriter(id: string): Promise<DirectReceiveWriter> {
    assertSafeId(id);
    const opfs = await OpfsDirectWriter.tryCreate(id);
    if (opfs) {
      return opfs;
    }
    const idb = await IdbDirectWriter.tryCreate(id);
    if (idb) {
      return idb;
    }
    throw new Error('This browser cannot store the received file. Open LocalShare over HTTPS in a modern browser.');
  }

  async addItem(item: DirectInboxItem): Promise<void> {
    assertSafeId(item.id);
    const db = await this.getDb();
    const tx = db.transaction(INBOX_STORE, 'readwrite');
    tx.objectStore(INBOX_STORE).put(item);
    await idbTransactionDone(tx);
  }

  async listItems(): Promise<DirectInboxItem[]> {
    const db = await this.getDb();
    const tx = db.transaction(INBOX_STORE, 'readonly');
    const items = await idbRequest<DirectInboxItem[]>(tx.objectStore(INBOX_STORE).getAll());
    return items.sort((a, b) => b.receivedAt - a.receivedAt);
  }

  async getFile(item: DirectInboxItem): Promise<File> {
    assertSafeId(item.id);
    if (item.tier === 'opfs') {
      const dir = await getOpfsDir(false);
      if (!dir) {
        throw new Error('Received file storage is not available on this device.');
      }
      let stored: File;
      try {
        const handle = await dir.getFileHandle(opfsFileName(item.id));
        stored = await handle.getFile();
      } catch (error) {
        if (isNotFoundError(error)) {
          throw new Error('Received file is no longer available in this browser.');
        }
        throw error;
      }
      return new File([stored], item.fileName, {
        type: item.mimeType,
        lastModified: item.receivedAt,
      });
    }

    const db = await this.getDb();
    const tx = db.transaction(FILES_STORE, 'readonly');
    const blob = await idbRequest<Blob | undefined>(tx.objectStore(FILES_STORE).get(item.id));
    if (!blob) {
      throw new Error('Received file is no longer available in this browser.');
    }
    return new File([blob], item.fileName, {
      type: item.mimeType,
      lastModified: item.receivedAt,
    });
  }

  async removeItem(item: DirectInboxItem): Promise<void> {
    assertSafeId(item.id);
    const db = await this.getDb();
    const tx = db.transaction(INBOX_STORE, 'readwrite');
    tx.objectStore(INBOX_STORE).delete(item.id);
    await idbTransactionDone(tx);
    await this.removeStoredBytes(item.id);
  }

  async clear(): Promise<void> {
    const items = await this.listItems();
    for (const item of items) {
      await this.removeItem(item);
    }
  }

  async estimateStorage(): Promise<{ usage: number | null; quota: number | null }> {
    if (typeof navigator === 'undefined' || typeof navigator.storage?.estimate !== 'function') {
      return { usage: null, quota: null };
    }
    try {
      const estimate = await navigator.storage.estimate();
      return { usage: estimate.usage ?? null, quota: estimate.quota ?? null };
    } catch {
      return { usage: null, quota: null };
    }
  }

  private async removeStoredBytes(id: string): Promise<void> {
    const dir = await getOpfsDir(false);
    if (dir) {
      try {
        await dir.removeEntry(opfsFileName(id));
      } catch (error) {
        if (!isNotFoundError(error)) {
          throw error;
        }
      }
    }
    if (typeof indexedDB === 'undefined') {
      return;
    }
    const db = await this.getDb();
    const tx = db.transaction([FILES_STORE, CHUNKS_STORE], 'readwrite');
    tx.objectStore(FILES_STORE).delete(id);
    tx.objectStore(CHUNKS_STORE).delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`));
    await idbTransactionDone(tx);
  }
}
