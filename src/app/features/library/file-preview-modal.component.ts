import { Component, effect, inject, input, OnDestroy, output, signal } from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import type { PublicFileDto } from '@localshare/shared';
import { FileService } from '../../core/services/file.service';
import { formatBytes } from '../../shared/format.utils';

@Component({
  selector: 'app-file-preview-modal',
  standalone: true,
  template: `
    @if (file(); as target) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
        (click)="close.emit()"
      >
        <div
          class="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
          (click)="$event.stopPropagation()"
        >
          <!-- Header -->
          <div class="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <div class="min-w-0">
              <div class="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {{ target.originalName }}
              </div>
              <div class="text-xs text-slate-500 dark:text-slate-400">
                {{ target.category }} · {{ formatSize(target.sizeBytes) }} · {{ target.mimeType }}
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button
                type="button"
                (click)="fileService.downloadPublicFile(target)"
                class="rounded-lg bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
              >
                Download
              </button>
              <button
                type="button"
                (click)="close.emit()"
                class="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          <!-- Preview Body -->
          <div class="flex-1 overflow-auto p-5 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-center min-h-[320px]">
            @if (loading()) {
              <div class="text-sm text-slate-500 dark:text-slate-400">Loading safe preview…</div>
            } @else if (errorMsg(); as err) {
              <div class="max-w-md text-center space-y-2">
                <div class="text-sm font-medium text-rose-600 dark:text-rose-400">{{ err }}</div>
                <p class="text-xs text-slate-500 dark:text-slate-400">
                  Use the Download button above to save and open this file safely on your device.
                </p>
              </div>
            } @else if (target.previewKind === 'image' && rawObjectUrl()) {
              <img
                [src]="rawObjectUrl()"
                [alt]="target.originalName"
                class="max-h-[68vh] max-w-full rounded-lg object-contain shadow"
              />
            } @else if (target.previewKind === 'audio' && rawObjectUrl()) {
              <div class="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
                <div class="text-xs font-medium text-slate-600 dark:text-slate-300 truncate">
                  Audio Preview · {{ target.originalName }}
                </div>
                <audio [src]="rawObjectUrl()" controls class="w-full"></audio>
              </div>
            } @else if (target.previewKind === 'video' && rawObjectUrl()) {
              <video
                [src]="rawObjectUrl()"
                controls
                class="max-h-[68vh] max-w-full rounded-lg bg-black shadow"
              ></video>
            } @else if (target.previewKind === 'pdf' && safeResourceUrl()) {
              <iframe
                [src]="safeResourceUrl()"
                title="PDF Preview"
                class="w-full h-[68vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
              ></iframe>
            } @else if (target.previewKind === 'text' && textContent() !== null) {
              <pre
                class="w-full max-h-[68vh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words"
              >{{ textContent() }}</pre>
            } @else {
              <div class="text-center space-y-2">
                <div class="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No inline preview available for this file type
                </div>
                <p class="text-xs text-slate-500 dark:text-slate-400">
                  Executable, archive, and HTML/SVG files are never rendered inline for security.
                </p>
              </div>
            }
          </div>

          <!-- Footer Metadata -->
          <div class="border-t border-slate-200 dark:border-slate-800 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span class="font-mono">SHA-256: {{ target.sha256 }}</span>
            <span>Published by {{ target.uploadedByName ?? 'Local User' }}</span>
          </div>
        </div>
      </div>
    }
  `,
})
export class FilePreviewModalComponent implements OnDestroy {
  protected readonly fileService = inject(FileService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly file = input<PublicFileDto | null>(null);
  readonly close = output<void>();

  protected readonly loading = signal(false);
  protected readonly errorMsg = signal<string | null>(null);
  protected readonly rawObjectUrl = signal<string | null>(null);
  protected readonly safeResourceUrl = signal<SafeResourceUrl | null>(null);
  protected readonly textContent = signal<string | null>(null);

  protected readonly formatSize = formatBytes;

  constructor() {
    effect(() => {
      const target = this.file();
      this.cleanupObjectUrl();
      this.textContent.set(null);
      this.errorMsg.set(null);

      if (!target || target.previewKind === 'none') {
        this.loading.set(false);
        return;
      }

      this.loading.set(true);
      this.fileService.fetchPreviewBlob(target.id).subscribe({
        next: (blob) => {
          if (target.previewKind === 'text') {
            void blob
              .text()
              .then((text) => {
                this.textContent.set(text);
                this.loading.set(false);
              })
              .catch(() => {
                this.errorMsg.set('Unable to decode text file content.');
                this.loading.set(false);
              });
            return;
          }

          const url = URL.createObjectURL(blob);
          this.rawObjectUrl.set(url);
          if (target.previewKind === 'pdf') {
            this.safeResourceUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
          }
          this.loading.set(false);
        },
        error: () => {
          this.errorMsg.set('Preview could not be loaded for this file.');
          this.loading.set(false);
        },
      });
    });
  }

  ngOnDestroy(): void {
    this.cleanupObjectUrl();
  }

  private cleanupObjectUrl(): void {
    const existing = this.rawObjectUrl();
    if (existing) {
      URL.revokeObjectURL(existing);
      this.rawObjectUrl.set(null);
      this.safeResourceUrl.set(null);
    }
  }
}
