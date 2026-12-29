import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { FileCategory, type FolderDto, type PublicFileDto } from '@localshare/shared';
import { AuthService } from '../../core/services/auth.service';
import { FileService } from '../../core/services/file.service';
import { formatBytes, formatSpeed } from '../../shared/format.utils';
import { FilePreviewModalComponent } from './file-preview-modal.component';

@Component({
  selector: 'app-public-library',
  standalone: true,
  imports: [FormsModule, RouterLink, FilePreviewModalComponent],
  template: `
    <div class="space-y-6">
      <!-- Page Header -->
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Public Local Library
          </h1>
          <p class="text-sm text-slate-500 dark:text-slate-400">
            Files stored on this PC. Preview, download, or organize them.
          </p>
        </div>

        @if (authService.isAuthenticated()) {
          <div class="flex flex-wrap items-center gap-2">
            <label
              class="inline-flex items-center justify-center rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
            >
              <span>Publish Files</span>
              <input type="file" multiple class="hidden" (change)="onFilesSelected($event)" />
            </label>
            <button
              type="button"
              (click)="showNewFolderInput.set(!showNewFolderInput())"
              class="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              + New Folder
            </button>
            <button
              type="button"
              (click)="applyFilters()"
              class="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Refresh
            </button>
          </div>
        }
      </div>

      @if (!authService.isAuthenticated()) {
        <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <div class="text-base font-medium text-slate-900 dark:text-white">
            Sign in or pair this device to browse the Public Local Library
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Local network presence is not automatic authentication.
          </p>
          <a
            routerLink="/devices"
            class="inline-flex rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-slate-900"
          >
            Go to Devices &amp; Sign In
          </a>
        </div>
      } @else {
        <!-- Quota Bar (when configured) & Breadcrumbs -->
        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3">
          <nav class="flex flex-wrap items-center gap-1.5 text-sm">
            <button
              type="button"
              (click)="openFolder(null)"
              class="font-medium hover:underline cursor-pointer"
              [class.text-slate-900]="fileService.currentFolderId() === null"
              [class.dark:text-white]="fileService.currentFolderId() === null"
              [class.text-slate-500]="fileService.currentFolderId() !== null"
              [class.dark:text-slate-400]="fileService.currentFolderId() !== null"
            >
              Library Root
            </button>
            @for (crumb of fileService.breadcrumbs(); track crumb.id) {
              <span class="text-slate-400">/</span>
              <button
                type="button"
                (click)="openFolder(crumb.id)"
                class="font-medium hover:underline cursor-pointer"
                [class.text-slate-900]="crumb.id === fileService.currentFolderId()"
                [class.dark:text-white]="crumb.id === fileService.currentFolderId()"
                [class.text-slate-500]="crumb.id !== fileService.currentFolderId()"
                [class.dark:text-slate-400]="crumb.id !== fileService.currentFolderId()"
              >
                {{ crumb.name }}
              </button>
            }
          </nav>

          <div class="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>{{ fileService.folders().length }} folder(s) · {{ fileService.totalCount() }} file(s)</span>
            @if (fileService.quota(); as q) {
              <span class="font-mono">
                Used: {{ formatSize(q.usedBytes) }}
                @if (q.maxStorageBytes !== null) {
                  / {{ formatSize(q.maxStorageBytes) }}
                }
              </span>
            }
          </div>
        </div>

        <!-- Inline New Folder Bar -->
        @if (showNewFolderInput()) {
          <form
            (ngSubmit)="submitNewFolder()"
            class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5"
          >
            <input
              type="text"
              [(ngModel)]="newFolderName"
              name="newFolderName"
              placeholder="New folder name (e.g. Photos, Drivers, Docs)"
              class="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              required
            />
            <button
              type="submit"
              class="rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-slate-900 cursor-pointer"
            >
              Create
            </button>
            <button
              type="button"
              (click)="showNewFolderInput.set(false); newFolderName = ''"
              class="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
          </form>
        }

        <!-- Drag and drop publish zone -->
        <section
          (dragover)="onDragOver($event)"
          (dragleave)="dragging.set(false)"
          (drop)="onDrop($event)"
          class="rounded-2xl border-2 border-dashed p-5 text-center transition-colors"
          [class.border-slate-900]="dragging()"
          [class.dark:border-white]="dragging()"
          [class.bg-slate-100]="dragging()"
          [class.dark:bg-slate-800/60]="dragging()"
          [class.border-slate-300]="!dragging()"
          [class.dark:border-slate-700]="!dragging()"
          [class.bg-white/70]="!dragging()"
          [class.dark:bg-slate-900/60]="!dragging()"
        >
          <p class="text-sm font-medium text-slate-700 dark:text-slate-200">
            Drag and drop one or more files here to publish into
            <span class="font-semibold">{{ currentFolderLabel() }}</span>
          </p>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Files are streamed directly to disk with SHA-256 verification and automatic deduplication.
          </p>
        </section>

        @if (fileService.uploadProgress(); as prog) {
          <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium text-slate-900 dark:text-white truncate">
                Uploading {{ prog.fileName }}
              </span>
              <span class="font-mono text-slate-500 dark:text-slate-400">
                {{ prog.percent }}% · {{ formatRate(prog.speedBytesPerSec) }}
              </span>
            </div>
            <div class="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                class="h-full bg-slate-900 dark:bg-white transition-all"
                [style.width.%]="prog.percent"
              ></div>
            </div>
          </div>
        }

        @if (fileService.notice(); as msg) {
          <div class="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-700 dark:text-emerald-300">
            {{ msg }}
          </div>
        }

        @if (fileService.error(); as err) {
          <div class="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
            {{ err }}
          </div>
        }

        <!-- Toolbar: Search, Category, Sort, View Toggle -->
        <div class="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center">
          <input
            type="text"
            [(ngModel)]="searchQuery"
            (ngModelChange)="applyFilters()"
            placeholder="Search files & folders..."
            class="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
          />
          <div class="flex flex-wrap items-center gap-2">
            <select
              [(ngModel)]="selectedCategory"
              (ngModelChange)="applyFilters()"
              class="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="ALL">All Categories</option>
              @for (cat of categories; track cat) {
                <option [value]="cat">{{ cat }}</option>
              }
            </select>
            <select
              [(ngModel)]="selectedSort"
              (ngModelChange)="applyFilters()"
              class="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="name">Name (A-Z)</option>
              <option value="name_desc">Name (Z-A)</option>
              <option value="size">Largest First</option>
            </select>

            <!-- Grid / List Toggle -->
            <div class="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900">
              <button
                type="button"
                (click)="viewMode.set('list')"
                class="px-3 py-2 text-xs font-medium cursor-pointer"
                [class.bg-slate-900]="viewMode() === 'list'"
                [class.text-white]="viewMode() === 'list'"
                [class.dark:bg-white]="viewMode() === 'list'"
                [class.dark:text-slate-900]="viewMode() === 'list'"
                [class.text-slate-600]="viewMode() !== 'list'"
                [class.dark:text-slate-300]="viewMode() !== 'list'"
              >
                List
              </button>
              <button
                type="button"
                (click)="viewMode.set('grid')"
                class="px-3 py-2 text-xs font-medium cursor-pointer"
                [class.bg-slate-900]="viewMode() === 'grid'"
                [class.text-white]="viewMode() === 'grid'"
                [class.dark:bg-white]="viewMode() === 'grid'"
                [class.dark:text-slate-900]="viewMode() === 'grid'"
                [class.text-slate-600]="viewMode() !== 'grid'"
                [class.dark:text-slate-300]="viewMode() !== 'grid'"
              >
                Grid
              </button>
            </div>
          </div>
        </div>

        <!-- Multi-Select Action Bar -->
        @if (totalSelectedCount() > 0) {
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-slate-800 px-4 py-3 text-white">
            <div class="text-xs font-medium">
              Selected {{ selectedFileIds().size }} file(s) and {{ selectedFolderIds().size }} folder(s)
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                [disabled]="fileService.zipDownloading()"
                (click)="downloadSelectedZip()"
                class="rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {{ fileService.zipDownloading() ? 'Streaming ZIP…' : 'Download as ZIP' }}
              </button>
              <button
                type="button"
                (click)="clearSelection()"
                class="rounded-lg border border-white/30 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        }

        <!-- Empty State -->
        @if (
          fileService.folders().length === 0 &&
          fileService.publicFiles().length === 0 &&
          !fileService.loading()
        ) {
          <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            This folder is empty. Publish files or create a folder above.
          </div>
        } @else if (viewMode() === 'grid') {
          <!-- GRID VIEW -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            @for (folder of fileService.folders(); track folder.id) {
              <div
                class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      [checked]="selectedFolderIds().has(folder.id)"
                      (change)="toggleFolderSelection(folder.id)"
                      class="rounded border-slate-300"
                    />
                    <button
                      type="button"
                      (click)="openFolder(folder.id)"
                      class="text-left min-w-0 cursor-pointer"
                    >
                      <div class="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        📁 {{ folder.name }}
                      </div>
                      <div class="text-xs text-slate-500 dark:text-slate-400">
                        {{ folder.itemCount }} item(s)
                      </div>
                    </button>
                  </div>
                </div>
                <div class="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    (click)="openFolder(folder.id)"
                    class="rounded-md bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    (click)="downloadFolderZip(folder)"
                    class="rounded-md bg-slate-900 dark:bg-white px-2.5 py-1 text-xs font-medium text-white dark:text-slate-900 cursor-pointer"
                  >
                    ZIP
                  </button>
                  @if (canManageFolder(folder)) {
                    <button
                      type="button"
                      (click)="renameFolder(folder)"
                      class="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      (click)="deleteFolder(folder)"
                      class="rounded-md border border-rose-200 dark:border-rose-900/60 px-2 py-1 text-xs text-rose-700 dark:text-rose-300 cursor-pointer"
                    >
                      Delete
                    </button>
                  }
                </div>
              </div>
            }

            @for (file of fileService.publicFiles(); track file.id) {
              <div
                class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3 hover:border-slate-400 dark:hover:border-slate-600 transition-colors"
              >
                <div class="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    [checked]="selectedFileIds().has(file.id)"
                    (change)="toggleFileSelection(file.id)"
                    class="mt-1 rounded border-slate-300"
                  />
                  <div class="min-w-0 flex-1">
                    <div class="text-sm font-medium text-slate-900 dark:text-white truncate" [title]="file.originalName">
                      {{ file.originalName }}
                    </div>
                    <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span class="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-medium">
                        {{ file.category }}
                      </span>
                      <span class="font-mono">{{ formatSize(file.sizeBytes) }}</span>
                    </div>
                    <div class="mt-1 text-[11px] font-mono text-slate-400 truncate">
                      SHA-256: {{ file.sha256.slice(0, 12) }}…
                    </div>
                  </div>
                </div>

                <div class="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  @if (file.previewKind !== 'none') {
                    <button
                      type="button"
                      (click)="previewFile.set(file)"
                      class="rounded-md bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Preview
                    </button>
                  }
                  <button
                    type="button"
                    (click)="fileService.downloadPublicFile(file)"
                    class="rounded-md bg-slate-900 dark:bg-white px-2.5 py-1 text-xs font-medium text-white dark:text-slate-900 cursor-pointer"
                  >
                    Download
                  </button>
                  @if (canManageFile(file)) {
                    <button
                      type="button"
                      (click)="openMoveOrRename(file)"
                      class="rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      (click)="deleteFile(file)"
                      class="rounded-md border border-rose-200 dark:border-rose-900/60 px-2 py-1 text-xs text-rose-700 dark:text-rose-300 cursor-pointer"
                    >
                      Delete
                    </button>
                  }
                </div>
              </div>
            }
          </div>
        } @else {
          <!-- LIST VIEW -->
          <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="border-b border-slate-200 dark:border-slate-800 text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th class="px-4 py-3 w-10">
                      <input
                        type="checkbox"
                        [checked]="allVisibleSelected()"
                        (change)="toggleSelectAllVisible()"
                        class="rounded border-slate-300"
                      />
                    </th>
                    <th class="px-4 py-3 font-medium">Name</th>
                    <th class="px-4 py-3 font-medium">Category</th>
                    <th class="px-4 py-3 font-medium">Size</th>
                    <th class="px-4 py-3 font-medium">Published By</th>
                    <th class="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 dark:divide-slate-800/70">
                  @for (folder of fileService.folders(); track folder.id) {
                    <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td class="px-4 py-3">
                        <input
                          type="checkbox"
                          [checked]="selectedFolderIds().has(folder.id)"
                          (change)="toggleFolderSelection(folder.id)"
                          class="rounded border-slate-300"
                        />
                      </td>
                      <td class="px-4 py-3">
                        <button
                          type="button"
                          (click)="openFolder(folder.id)"
                          class="font-semibold text-slate-900 dark:text-white hover:underline cursor-pointer"
                        >
                          📁 {{ folder.name }}
                        </button>
                      </td>
                      <td class="px-4 py-3">
                        <span class="rounded-full bg-amber-100 dark:bg-amber-900/40 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200">
                          FOLDER
                        </span>
                      </td>
                      <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {{ folder.itemCount }} item(s)
                      </td>
                      <td class="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">—</td>
                      <td class="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          (click)="downloadFolderZip(folder)"
                          class="rounded-md bg-slate-900 dark:bg-white px-2.5 py-1.5 text-xs font-medium text-white dark:text-slate-900 cursor-pointer"
                        >
                          ZIP
                        </button>
                        @if (canManageFolder(folder)) {
                          <button
                            type="button"
                            (click)="renameFolder(folder)"
                            class="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            (click)="deleteFolder(folder)"
                            class="rounded-md border border-rose-200 dark:border-rose-900/60 px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            Delete
                          </button>
                        }
                      </td>
                    </tr>
                  }

                  @for (file of fileService.publicFiles(); track file.id) {
                    <tr class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td class="px-4 py-3">
                        <input
                          type="checkbox"
                          [checked]="selectedFileIds().has(file.id)"
                          (change)="toggleFileSelection(file.id)"
                          class="rounded border-slate-300"
                        />
                      </td>
                      <td class="px-4 py-3">
                        <div class="font-medium text-slate-900 dark:text-white">{{ file.originalName }}</div>
                        <div class="text-[11px] font-mono text-slate-400">
                          SHA-256: {{ file.sha256.slice(0, 12) }}…
                        </div>
                      </td>
                      <td class="px-4 py-3">
                        <span class="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                          {{ file.category }}
                        </span>
                      </td>
                      <td class="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {{ formatSize(file.sizeBytes) }}
                      </td>
                      <td class="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        {{ file.uploadedByName ?? 'Local User' }}
                      </td>
                      <td class="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        @if (file.previewKind !== 'none') {
                          <button
                            type="button"
                            (click)="previewFile.set(file)"
                            class="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            Preview
                          </button>
                        }
                        <button
                          type="button"
                          (click)="fileService.downloadPublicFile(file)"
                          class="rounded-md bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                        >
                          Download
                        </button>
                        @if (canManageFile(file)) {
                          <button
                            type="button"
                            (click)="openMoveOrRename(file)"
                            class="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Rename / Move
                          </button>
                          <button
                            type="button"
                            (click)="deleteFile(file)"
                            class="rounded-md border border-rose-200 dark:border-rose-900/60 px-2.5 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            Delete
                          </button>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        }
      }
    </div>

    <!-- Safe Inline Preview Modal -->
    <app-file-preview-modal
      [file]="previewFile()"
      (close)="previewFile.set(null)"
    />

    <!-- Rename / Move File Modal -->
    @if (editingFile(); as target) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
        (click)="editingFile.set(null)"
      >
        <form
          (ngSubmit)="submitFileEdit()"
          (click)="$event.stopPropagation()"
          class="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
        >
          <h2 class="text-base font-semibold text-slate-900 dark:text-white">
            Rename or Move File
          </h2>
          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-600 dark:text-slate-300">File Name</label>
            <input
              type="text"
              [(ngModel)]="editFileName"
              name="editFileName"
              required
              class="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div class="space-y-1">
            <label class="text-xs font-medium text-slate-600 dark:text-slate-300">Folder</label>
            <select
              [(ngModel)]="editFileFolderId"
              name="editFileFolderId"
              class="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="">Library Root</option>
              @for (folder of fileService.allFolders(); track folder.id) {
                <option [value]="folder.id">{{ folder.name }}</option>
              }
            </select>
          </div>
          <div class="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              (click)="editingFile.set(null)"
              class="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    }
  `,
})
export class PublicLibraryComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  protected readonly fileService = inject(FileService);

  protected readonly categories = Object.values(FileCategory);
  protected readonly dragging = signal(false);
  protected readonly viewMode = signal<'list' | 'grid'>('list');
  protected readonly showNewFolderInput = signal(false);
  protected readonly previewFile = signal<PublicFileDto | null>(null);
  protected readonly editingFile = signal<PublicFileDto | null>(null);

  protected readonly selectedFileIds = signal<Set<string>>(new Set());
  protected readonly selectedFolderIds = signal<Set<string>>(new Set());

  protected readonly totalSelectedCount = computed(
    () => this.selectedFileIds().size + this.selectedFolderIds().size,
  );

  protected readonly allVisibleSelected = computed(() => {
    const files = this.fileService.publicFiles();
    const folders = this.fileService.folders();
    if (files.length === 0 && folders.length === 0) return false;
    return (
      files.every((f) => this.selectedFileIds().has(f.id)) &&
      folders.every((d) => this.selectedFolderIds().has(d.id))
    );
  });

  protected readonly currentFolderLabel = computed(() => {
    const crumbs = this.fileService.breadcrumbs();
    return crumbs.length > 0 ? crumbs[crumbs.length - 1].name : 'Library Root';
  });

  protected searchQuery = '';
  protected selectedCategory = 'ALL';
  protected selectedSort = 'newest';
  protected newFolderName = '';
  protected editFileName = '';
  protected editFileFolderId = '';

  protected readonly formatSize = formatBytes;
  protected readonly formatRate = formatSpeed;

  ngOnInit(): void {
    if (this.authService.isAuthenticated()) {
      this.applyFilters();
      this.fileService.refreshAllFolders();
    }
  }

  protected applyFilters(): void {
    this.clearSelection();
    this.fileService.refreshPublicFiles({
      search: this.searchQuery,
      category: this.selectedCategory,
      sort: this.selectedSort,
      folderId: this.fileService.currentFolderId(),
    });
  }

  protected openFolder(folderId: string | null): void {
    this.clearSelection();
    this.fileService.currentFolderId.set(folderId);
    this.applyFilters();
  }

  protected submitNewFolder(): void {
    const name = this.newFolderName.trim();
    if (!name) return;
    this.fileService
      .createFolder({ name, parentId: this.fileService.currentFolderId() })
      .subscribe({
        next: () => {
          this.newFolderName = '';
          this.showNewFolderInput.set(false);
        },
        error: () => undefined,
      });
  }

  protected onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    if (files.length > 0) {
      this.uploadQueue(files);
    }
    input.value = '';
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      this.uploadQueue(files);
    }
  }

  private uploadQueue(files: File[]): void {
    const folderId = this.fileService.currentFolderId();
    const uploadNext = (idx: number) => {
      if (idx >= files.length) return;
      this.fileService.uploadToPublicLibrary(files[idx], { folderId }).subscribe({
        next: () => uploadNext(idx + 1),
        error: () => uploadNext(idx + 1),
      });
    };
    uploadNext(0);
  }

  protected toggleFileSelection(id: string): void {
    this.selectedFileIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleFolderSelection(id: string): void {
    this.selectedFolderIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleSelectAllVisible(): void {
    if (this.allVisibleSelected()) {
      this.clearSelection();
      return;
    }
    this.selectedFileIds.set(new Set(this.fileService.publicFiles().map((f) => f.id)));
    this.selectedFolderIds.set(new Set(this.fileService.folders().map((d) => d.id)));
  }

  protected clearSelection(): void {
    this.selectedFileIds.set(new Set());
    this.selectedFolderIds.set(new Set());
  }

  protected downloadSelectedZip(): void {
    this.fileService.downloadZip({
      fileIds: Array.from(this.selectedFileIds()),
      folderIds: Array.from(this.selectedFolderIds()),
      archiveName: this.currentFolderLabel().toLowerCase().replace(/\s+/g, '-'),
    });
  }

  protected downloadFolderZip(folder: FolderDto): void {
    this.fileService.downloadZip({
      folderIds: [folder.id],
      archiveName: folder.name,
    });
  }

  protected canManageFile(file: PublicFileDto): boolean {
    return (
      this.authService.isAdmin() ||
      (file.ownerUserId !== null && file.ownerUserId === this.authService.user()?.id)
    );
  }

  protected canManageFolder(folder: FolderDto): boolean {
    return (
      this.authService.isAdmin() ||
      (folder.ownerUserId !== null && folder.ownerUserId === this.authService.user()?.id)
    );
  }

  protected openMoveOrRename(file: PublicFileDto): void {
    this.fileService.refreshAllFolders();
    this.editingFile.set(file);
    this.editFileName = file.originalName;
    this.editFileFolderId = file.folderId ?? '';
  }

  protected submitFileEdit(): void {
    const target = this.editingFile();
    if (!target || !this.editFileName.trim()) return;
    this.fileService
      .updatePublicFile(target.id, {
        originalName: this.editFileName.trim(),
        folderId: this.editFileFolderId || null,
      })
      .subscribe({
        next: () => this.editingFile.set(null),
        error: () => undefined,
      });
  }

  protected renameFolder(folder: FolderDto): void {
    const nextName = window.prompt('Rename folder:', folder.name)?.trim();
    if (!nextName || nextName === folder.name) return;
    this.fileService.updateFolder(folder.id, { name: nextName }).subscribe({
      next: () => this.applyFilters(),
      error: () => undefined,
    });
  }

  protected deleteFolder(folder: FolderDto): void {
    if (!window.confirm(`Delete folder "${folder.name}" and all files inside it?`)) return;
    this.fileService.deleteFolder(folder.id).subscribe({
      next: () => this.applyFilters(),
      error: () => undefined,
    });
  }

  protected deleteFile(file: PublicFileDto): void {
    this.fileService.deletePublicFile(file.id).subscribe({
      error: () => undefined,
    });
  }
}
