import { HttpClient, HttpErrorResponse, HttpEventType, HttpHeaders } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import type {
  CreateFolderRequest,
  FileCategory,
  FolderBreadcrumbDto,
  FolderDto,
  PublicFileDto,
  PublicFileListResponse,
  StorageQuotaSummaryDto,
  UpdateFolderRequest,
  UpdatePublicFileRequest,
  ZipDownloadRequest,
} from '@localshare/shared';
import { Observable, catchError, of, tap, throwError } from 'rxjs';
import { NetworkService } from './network.service';

export interface ActiveUploadProgress {
  fileName: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
}

export interface LibraryFilterState {
  search?: string;
  category?: string;
  sort?: string;
  folderId?: string | null;
}

@Injectable({ providedIn: 'root' })
export class FileService {
  private readonly http = inject(HttpClient);
  private readonly networkService = inject(NetworkService);

  readonly publicFiles = signal<PublicFileDto[]>([]);
  readonly folders = signal<FolderDto[]>([]);
  readonly allFolders = signal<FolderDto[]>([]);
  readonly breadcrumbs = signal<FolderBreadcrumbDto[]>([]);
  readonly currentFolderId = signal<string | null>(null);
  readonly totalCount = signal(0);
  readonly totalBytes = signal(0);
  readonly quota = signal<StorageQuotaSummaryDto | null>(null);
  readonly loading = signal(false);
  readonly zipDownloading = signal(false);
  readonly error = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly uploadProgress = signal<ActiveUploadProgress | null>(null);

  refreshPublicFiles(filters?: LibraryFilterState): void {
    this.loading.set(true);
    this.error.set(null);

    const params = new URLSearchParams();
    if (filters?.search?.trim()) params.set('search', filters.search.trim());
    if (filters?.category && filters.category !== 'ALL') params.set('category', filters.category);
    if (filters?.sort) params.set('sort', filters.sort);
    if (filters?.folderId) params.set('folderId', filters.folderId);

    const qs = params.toString();
    const url = `${this.networkService.getApiBase()}/public/files${qs ? `?${qs}` : ''}`;

    this.http
      .get<PublicFileListResponse>(url)
      .pipe(
        catchError((err: unknown) => {
          this.error.set(this.extractMessage(err, 'Unable to load Public Local Library'));
          return of(null);
        }),
      )
      .subscribe((res) => {
        this.loading.set(false);
        if (!res) return;
        this.publicFiles.set(res.items);
        this.folders.set(res.folders);
        this.breadcrumbs.set(res.breadcrumbs);
        this.currentFolderId.set(res.currentFolderId);
        this.totalCount.set(res.total);
        this.totalBytes.set(res.totalBytes);
        this.quota.set(res.quota);
      });
  }

  refreshAllFolders(): void {
    const url = `${this.networkService.getApiBase()}/public/folders`;
    this.http
      .get<FolderDto[]>(url)
      .pipe(catchError(() => of([])))
      .subscribe((folders) => this.allFolders.set(folders));
  }

  createFolder(payload: CreateFolderRequest): Observable<FolderDto> {
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/public/folders`;
    return this.http.post<FolderDto>(url, payload).pipe(
      tap((created) => {
        if ((created.parentId ?? null) === this.currentFolderId()) {
          this.folders.update((list) =>
            [...list, created].sort((a, b) => a.name.localeCompare(b.name)),
          );
        }
        this.refreshAllFolders();
      }),
      catchError((err: unknown) => {
        this.error.set(this.extractMessage(err, 'Failed to create folder'));
        return throwError(() => err);
      }),
    );
  }

  updateFolder(folderId: string, payload: UpdateFolderRequest): Observable<FolderDto> {
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/public/folders/${encodeURIComponent(folderId)}`;
    return this.http.patch<FolderDto>(url, payload).pipe(
      tap(() => this.refreshAllFolders()),
      catchError((err: unknown) => {
        this.error.set(this.extractMessage(err, 'Failed to update folder'));
        return throwError(() => err);
      }),
    );
  }

  deleteFolder(
    folderId: string,
  ): Observable<{ deleted: boolean; deletedFilesCount: number; deletedFoldersCount: number }> {
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/public/folders/${encodeURIComponent(folderId)}`;
    return this.http
      .delete<{ deleted: boolean; deletedFilesCount: number; deletedFoldersCount: number }>(url)
      .pipe(
        tap(() => {
          this.folders.update((list) => list.filter((f) => f.id !== folderId));
          this.refreshAllFolders();
        }),
        catchError((err: unknown) => {
          this.error.set(this.extractMessage(err, 'Failed to delete folder'));
          return throwError(() => err);
        }),
      );
  }

  uploadToPublicLibrary(
    file: File,
    options?: { category?: FileCategory; folderId?: string | null },
  ): Observable<PublicFileDto | null> {
    this.error.set(null);
    this.notice.set(null);
    const startTime = performance.now();
    this.uploadProgress.set({
      fileName: file.name,
      loadedBytes: 0,
      totalBytes: file.size,
      percent: 0,
      speedBytesPerSec: 0,
    });

    let headers = new HttpHeaders({
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name),
      'X-File-Mime': file.type || 'application/octet-stream',
    });
    if (options?.category) {
      headers = headers.set('X-File-Category', options.category);
    }
    if (options?.folderId) {
      headers = headers.set('X-Folder-Id', options.folderId);
    }

    const url = `${this.networkService.getApiBase()}/public/files`;

    return new Observable<PublicFileDto | null>((subscriber) => {
      const sub = this.http
        .post<PublicFileDto>(url, file, {
          headers,
          observe: 'events',
          reportProgress: true,
        })
        .subscribe({
          next: (event) => {
            if (event.type === HttpEventType.UploadProgress) {
              const total = event.total ?? file.size;
              const elapsedSec = Math.max(0.05, (performance.now() - startTime) / 1000);
              this.uploadProgress.set({
                fileName: file.name,
                loadedBytes: event.loaded,
                totalBytes: total,
                percent: total > 0 ? Math.min(100, Math.round((event.loaded / total) * 100)) : 100,
                speedBytesPerSec: event.loaded / elapsedSec,
              });
            } else if (event.type === HttpEventType.Response) {
              this.uploadProgress.set(null);
              if (event.body) {
                if ((event.body.folderId ?? null) === this.currentFolderId()) {
                  this.publicFiles.update((list) => [event.body!, ...list]);
                  this.totalCount.update((c) => c + 1);
                  this.totalBytes.update((b) => b + event.body!.sizeBytes);
                }
                if (event.body.deduplicated) {
                  this.notice.set(
                    `Published "${event.body.originalName}" (disk space saved via SHA-256 deduplication).`,
                  );
                }
              }
              subscriber.next(event.body);
              subscriber.complete();
            }
          },
          error: (err: unknown) => {
            this.uploadProgress.set(null);
            this.error.set(this.extractMessage(err, `Failed to upload ${file.name}`));
            subscriber.error(err);
          },
        });

      return () => sub.unsubscribe();
    });
  }

  updatePublicFile(fileId: string, payload: UpdatePublicFileRequest): Observable<PublicFileDto> {
    this.error.set(null);
    const url = `${this.networkService.getApiBase()}/public/files/${encodeURIComponent(fileId)}`;
    return this.http.patch<PublicFileDto>(url, payload).pipe(
      tap((updated) => {
        if ((updated.folderId ?? null) !== this.currentFolderId()) {
          this.publicFiles.update((items) => items.filter((f) => f.id !== fileId));
          this.totalCount.update((c) => Math.max(0, c - 1));
          this.totalBytes.update((b) => Math.max(0, b - updated.sizeBytes));
        } else {
          this.publicFiles.update((items) =>
            items.map((f) => (f.id === fileId ? updated : f)),
          );
        }
      }),
      catchError((err: unknown) => {
        this.error.set(this.extractMessage(err, 'Failed to update file'));
        return throwError(() => err);
      }),
    );
  }

  fetchPreviewBlob(fileId: string): Observable<Blob> {
    const url = `${this.networkService.getApiBase()}/public/files/${encodeURIComponent(fileId)}/preview`;
    return this.http.get(url, { responseType: 'blob' }).pipe(
      catchError((err: unknown) => {
        this.error.set(this.extractMessage(err, 'Unable to load file preview'));
        return throwError(() => err);
      }),
    );
  }

  downloadPublicFile(file: PublicFileDto): void {
    const url = `${this.networkService.getApiBase()}/public/files/${encodeURIComponent(file.id)}/download`;
    this.error.set(null);

    this.http
      .get(url, { responseType: 'blob' })
      .pipe(
        catchError((err: unknown) => {
          this.error.set(this.extractMessage(err, `Failed to download ${file.originalName}`));
          return of(null);
        }),
      )
      .subscribe((blob) => {
        if (!blob) return;
        this.triggerBlobDownload(blob, file.originalName);
      });
  }

  downloadZip(payload: ZipDownloadRequest): void {
    this.error.set(null);
    this.zipDownloading.set(true);
    const url = `${this.networkService.getApiBase()}/public/files/zip`;
    const fileName = payload.archiveName?.trim()
      ? payload.archiveName.trim().endsWith('.zip')
        ? payload.archiveName.trim()
        : `${payload.archiveName.trim()}.zip`
      : 'localshare-selection.zip';

    this.http
      .post(url, payload, { responseType: 'blob' })
      .pipe(
        catchError((err: unknown) => {
          this.zipDownloading.set(false);
          this.error.set(this.extractMessage(err, 'Failed to build streaming ZIP archive'));
          return of(null);
        }),
      )
      .subscribe((blob) => {
        this.zipDownloading.set(false);
        if (!blob) return;
        this.triggerBlobDownload(blob, fileName);
      });
  }

  deletePublicFile(fileId: string): Observable<{ deleted: boolean }> {
    const url = `${this.networkService.getApiBase()}/public/files/${encodeURIComponent(fileId)}`;
    return this.http.delete<{ deleted: boolean }>(url).pipe(
      tap((res) => {
        if (res.deleted) {
          const target = this.publicFiles().find((f) => f.id === fileId);
          this.publicFiles.update((items) => items.filter((f) => f.id !== fileId));
          this.totalCount.update((c) => Math.max(0, c - 1));
          if (target) {
            this.totalBytes.update((b) => Math.max(0, b - target.sizeBytes));
          }
        }
      }),
      catchError((err: unknown) => {
        this.error.set(this.extractMessage(err, 'Failed to delete file'));
        return throwError(() => err);
      }),
    );
  }

  private triggerBlobDownload(blob: Blob, filename: string): void {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    }
  }

  private extractMessage(err: unknown, fallback: string): string {
    if (err instanceof HttpErrorResponse) {
      const body = err.error as { message?: string | string[] } | null;
      if (typeof body?.message === 'string') return body.message;
      if (Array.isArray(body?.message) && body.message.length > 0) return body.message[0];
    }
    return err instanceof Error ? err.message : fallback;
  }
}
