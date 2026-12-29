import { Injectable, signal } from '@angular/core';
import {
  DirectInboxStore,
  type DirectInboxItem,
} from '../../transfer-engine/direct-inbox-store';
import { DirectTransferEngine } from '../../transfer-engine/direct-transfer.engine';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function triggerFileDownload(file: File): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.name;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

@Injectable({ providedIn: 'root' })
export class DirectInboxService {
  readonly store = new DirectInboxStore();
  readonly engine = new DirectTransferEngine(this.store);

  readonly items = signal<DirectInboxItem[]>([]);
  readonly loading = signal(false);
  readonly busyId = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);

  private readonly fileCache = new Map<string, File>();

  async refresh(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const items = await this.store.listItems();
      this.items.set(items);
      const liveIds = new Set(items.map((item) => item.id));
      for (const cachedId of Array.from(this.fileCache.keys())) {
        if (!liveIds.has(cachedId)) {
          this.fileCache.delete(cachedId);
        }
      }
      for (const item of items) {
        if (this.fileCache.has(item.id)) {
          continue;
        }
        try {
          this.fileCache.set(item.id, await this.store.getFile(item));
        } catch (error) {
          this.error.set(errorMessage(error));
        }
      }
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  async saveToDevice(item: DirectInboxItem): Promise<void> {
    this.busyId.set(item.id);
    this.error.set(null);
    this.notice.set(null);
    try {
      const file = await this.getFile(item);
      triggerFileDownload(file);
      this.notice.set(`Download started for ${item.fileName}.`);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busyId.set(null);
    }
  }

  async share(item: DirectInboxItem): Promise<void> {
    this.busyId.set(item.id);
    this.error.set(null);
    this.notice.set(null);
    try {
      const file = this.fileCache.get(item.id) ?? (await this.getFile(item));
      const nav = navigator as Navigator & {
        canShare?: (data?: ShareData) => boolean;
        share?: (data?: ShareData) => Promise<void>;
      };
      const canShareFiles =
        typeof nav.share === 'function' &&
        (typeof nav.canShare !== 'function' || nav.canShare({ files: [file] }));
      if (!canShareFiles) {
        triggerFileDownload(file);
        this.notice.set('Native sharing is unavailable here, so a download was started.');
        return;
      }
      await nav.share?.({ files: [file], title: item.fileName });
      this.notice.set('Share sheet opened.');
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        this.error.set(errorMessage(error));
      }
    } finally {
      this.busyId.set(null);
    }
  }

  async remove(item: DirectInboxItem): Promise<void> {
    this.busyId.set(item.id);
    this.error.set(null);
    this.notice.set(null);
    try {
      await this.store.removeItem(item);
      this.fileCache.delete(item.id);
      this.items.update((items) => items.filter((entry) => entry.id !== item.id));
      this.notice.set(`Removed ${item.fileName} from this device.`);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busyId.set(null);
    }
  }

  async clearAll(): Promise<void> {
    this.busyId.set('*');
    this.error.set(null);
    this.notice.set(null);
    try {
      await this.store.clear();
      this.fileCache.clear();
      this.items.set([]);
      this.notice.set('Inbox cleared.');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busyId.set(null);
    }
  }

  private async getFile(item: DirectInboxItem): Promise<File> {
    const cached = this.fileCache.get(item.id);
    if (cached) {
      return cached;
    }
    const file = await this.store.getFile(item);
    this.fileCache.set(item.id, file);
    return file;
  }
}
