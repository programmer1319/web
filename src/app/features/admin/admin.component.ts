import { Component, OnInit, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  QuotaScope,
  UserRole,
  type AdminDashboardResponse,
  type AdminSettingsResponse,
  type UpdateAdminSettingsRequest,
} from '@localshare/shared';
import { AdminService } from '../../core/services/admin.service';
import { AuthService } from '../../core/services/auth.service';
import { formatBytes } from '../../shared/format.utils';

interface QuotaDraft {
  scope: QuotaScope;
  role: UserRole | null;
  maxStorageGb: number;
  maxFileSizeGb: number;
}

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Security &amp; Administration
          </h1>
          <p class="text-sm text-slate-500 dark:text-slate-400">
            Host health, quotas, security policies, and audit trail.
          </p>
        </div>
        @if (authService.isAdmin()) {
          <button
            type="button"
            (click)="refreshAll()"
            class="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Refresh Admin Data
          </button>
        }
      </div>

      @if (!authService.isAdmin()) {
        <div class="mx-auto max-w-lg rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-6 text-center space-y-3">
          <h2 class="text-lg font-semibold text-amber-900 dark:text-amber-100">
            Administrator Access Required
          </h2>
          <p class="text-sm text-amber-800 dark:text-amber-200">
            Sign in with the local administrator account on the PC host to manage security policies and audit logs.
          </p>
          <a
            routerLink="/devices"
            class="inline-flex rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-slate-900"
          >
            Go to Sign In
          </a>
        </div>
      } @else {
        @if (adminService.error(); as error) {
          <div class="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
            {{ error }}
          </div>
        }
        @if (adminService.notice(); as notice) {
          <div class="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
            {{ notice }}
          </div>
        }

        @if (adminService.dashboard(); as dashboard) {
          <section class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div class="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">PC Host Uptime</div>
              <div class="mt-2 text-lg font-semibold text-slate-900 dark:text-white">{{ formatUptime(dashboard.uptimeSeconds) }}</div>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">LocalShare v{{ dashboard.version }}</p>
            </div>
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div class="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">LAN Devices</div>
              <div class="mt-2 text-lg font-semibold text-slate-900 dark:text-white">{{ dashboard.devices.online }} online / {{ dashboard.devices.total }} total</div>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ dashboard.devices.trusted }} trusted &middot; {{ dashboard.devices.blocked }} blocked</p>
            </div>
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div class="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Local Accounts</div>
              <div class="mt-2 text-lg font-semibold text-slate-900 dark:text-white">{{ dashboard.users.total }} accounts</div>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ dashboard.users.admins }} admin &middot; {{ dashboard.users.regularUsers }} users &middot; {{ dashboard.users.guests }} guests</p>
            </div>
            <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div class="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Transfers</div>
              <div class="mt-2 text-lg font-semibold text-slate-900 dark:text-white">{{ dashboard.transfers.active }} active / {{ dashboard.transfers.queued }} queued</div>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">{{ dashboard.transfers.completed }} completed &middot; {{ dashboard.transfers.failed }} failed</p>
            </div>
          </section>

          <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 class="text-base font-semibold text-slate-900 dark:text-white">Host Storage &amp; Disk Space</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">
                  Physical bucket usage on the host PC, independent of SQLite metadata.
                </p>
              </div>
              @if (dashboard.storage.disk; as disk) {
                <p class="text-xs text-slate-500 dark:text-slate-400">
                  {{ formatSize(disk.availableBytes) }} available of {{ formatSize(disk.totalBytes) }}
                </p>
              }
            </div>

            @if (dashboard.storage.disk; as disk) {
              <div class="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  class="h-full rounded-full bg-slate-900 dark:bg-white transition-all"
                  [style.width.%]="storagePercent(dashboard)"
                ></div>
              </div>
            }

            <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div class="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-3">
                <div class="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Public</div>
                <div class="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{{ formatSize(dashboard.storage.publicBytes) }}</div>
                <p class="text-xs text-slate-500 dark:text-slate-400">{{ dashboard.storage.trackedPublicFiles }} tracked files</p>
              </div>
              <div class="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-3">
                <div class="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Private</div>
                <div class="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{{ formatSize(dashboard.storage.privateBytes) }}</div>
                <p class="text-xs text-slate-500 dark:text-slate-400">{{ dashboard.storage.trackedPrivateFiles }} tracked files</p>
              </div>
              <div class="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-3">
                <div class="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Incomplete</div>
                <div class="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{{ formatSize(dashboard.storage.incompleteBytes) }}</div>
              </div>
              <div class="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-3">
                <div class="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Temporary</div>
                <div class="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{{ formatSize(dashboard.storage.temporaryBytes) }}</div>
              </div>
              <div class="rounded-lg bg-slate-50 dark:bg-slate-950/60 p-3">
                <div class="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Manifests</div>
                <div class="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{{ formatSize(dashboard.storage.manifestsBytes) }}</div>
              </div>
            </div>
          </section>
        } @else if (adminService.loadingDashboard()) {
          <div class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-sm text-slate-500 dark:text-slate-400">
            Loading host metrics...
          </div>
        }

        <section class="grid gap-6 xl:grid-cols-2">
          <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div>
              <h2 class="text-base font-semibold text-slate-900 dark:text-white">Security &amp; File Policy</h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                Applied to public library uploads, private transfer creation, and relay uploads.
              </p>
            </div>

            @if (formError(); as error) {
              <div class="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {{ error }}
              </div>
            }

            <label class="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3">
              <input
                type="checkbox"
                name="guestAccessEnabled"
                [(ngModel)]="settingsForm.guestAccessEnabled"
                class="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-700"
              />
              <span>
                <span class="block text-sm font-medium text-slate-900 dark:text-white">Allow guest PIN/QR pairing</span>
                <span class="block text-xs text-slate-500 dark:text-slate-400">Disabling this blocks new guest sessions while preserving existing users and devices.</span>
              </span>
            </label>

            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">Maximum file size (GB)</label>
                <input
                  type="number"
                  name="maxFileSizeGb"
                  min="0"
                  step="0.1"
                  [(ngModel)]="settingsForm.maxFileSizeGb"
                  [disabled]="settingsForm.unlimitedFileSize"
                  class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white disabled:opacity-50"
                />
                <label class="mt-2 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    name="unlimitedFileSize"
                    [(ngModel)]="settingsForm.unlimitedFileSize"
                    class="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  Unlimited per-file size
                </label>
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">Blocked extensions</label>
                <input
                  type="text"
                  name="blockedExtensions"
                  [(ngModel)]="settingsForm.blockedExtensionsText"
                  placeholder="bat, cmd, ps1"
                  class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
                <p class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Comma or space separated. Active OS script types are blocked by default.</p>
              </div>
            </div>

            <div>
              <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">Allowed MIME types</label>
              <textarea
                name="allowedMimeTypes"
                rows="2"
                [(ngModel)]="settingsForm.allowedMimeTypesText"
                placeholder="Leave empty to allow all MIME types, or enter image/*, application/pdf"
                class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              ></textarea>
              <p class="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Supports exact MIME types and family wildcards such as <code>image/*</code>.</p>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
              <p class="text-xs text-slate-500 dark:text-slate-400">
                HTTP rate limit: {{ adminService.settings()?.rateLimit?.limit ?? 0 }} requests / {{ ((adminService.settings()?.rateLimit?.ttlMs ?? 60000) / 1000) }}s per IP
              </p>
              <button
                type="button"
                (click)="saveSettings()"
                [disabled]="adminService.savingSettings()"
                class="rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {{ adminService.savingSettings() ? 'Saving...' : 'Save Security Settings' }}
              </button>
            </div>
          </div>

          <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div class="flex items-start justify-between gap-3">
              <div>
                <h2 class="text-base font-semibold text-slate-900 dark:text-white">Role-Scoped Storage Quotas</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">Most-specific matching quota wins. No matching row means unlimited storage.</p>
              </div>
              <button
                type="button"
                (click)="addQuota()"
                class="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Add Quota
              </button>
            </div>

            @if (quotaDraft.length === 0) {
              <div class="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-sm text-slate-500 dark:text-slate-400">
                No quota rows configured. Public and private storage are currently unlimited.
              </div>
            } @else {
              <div class="space-y-3">
                @for (quota of quotaDraft; track $index) {
                  <div class="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-3">
                    <div class="flex items-center justify-between gap-2">
                      <div class="grid flex-1 grid-cols-2 gap-2">
                        <select
                          [name]="'quotaScope' + $index"
                          [(ngModel)]="quota.scope"
                          class="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                        >
                          @for (scope of quotaScopes; track scope) {
                            <option [ngValue]="scope">{{ scope }}</option>
                          }
                        </select>
                        <select
                          [name]="'quotaRole' + $index"
                          [(ngModel)]="quota.role"
                          class="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                        >
                          @for (role of quotaRoles; track role.label) {
                            <option [ngValue]="role.value">{{ role.label }}</option>
                          }
                        </select>
                      </div>
                      <button
                        type="button"
                        (click)="removeQuota($index)"
                        class="rounded-lg border border-rose-200 dark:border-rose-900/60 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                      <label class="block text-[11px] text-slate-500 dark:text-slate-400">
                        Max total storage (GB)
                        <input
                          type="number"
                          [name]="'quotaStorage' + $index"
                          min="0.1"
                          step="0.1"
                          [(ngModel)]="quota.maxStorageGb"
                          class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                        />
                      </label>
                      <label class="block text-[11px] text-slate-500 dark:text-slate-400">
                        Max single file (GB)
                        <input
                          type="number"
                          [name]="'quotaFile' + $index"
                          min="0.1"
                          step="0.1"
                          [(ngModel)]="quota.maxFileSizeGb"
                          class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                        />
                      </label>
                    </div>
                  </div>
                }
              </div>
            }

            <div class="flex justify-end border-t border-slate-200 dark:border-slate-800 pt-4">
              <button
                type="button"
                (click)="saveSettings()"
                [disabled]="adminService.savingSettings()"
                class="rounded-lg bg-slate-900 dark:bg-white px-4 py-2 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {{ adminService.savingSettings() ? 'Saving...' : 'Save Quotas & Settings' }}
              </button>
            </div>
          </div>
        </section>

        <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div class="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
            <div>
              <h2 class="text-base font-semibold text-slate-900 dark:text-white">Audit Log</h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">Immutable login, device, transfer, file, auth, and administration events.</p>
            </div>
            <div class="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                name="auditAction"
                [(ngModel)]="auditAction"
                placeholder="Action contains..."
                class="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <input
                type="text"
                name="auditSearch"
                [(ngModel)]="auditSearch"
                placeholder="Resource, IP, or details..."
                class="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              <button
                type="button"
                (click)="applyAuditFilters()"
                class="rounded-lg bg-slate-900 dark:bg-white px-3 py-1.5 text-xs font-medium text-white dark:text-slate-900 cursor-pointer"
              >
                Filter
              </button>
              <button
                type="button"
                (click)="loadAuditPage(adminService.auditLogs()?.page ?? 1)"
                class="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Reload
              </button>
            </div>
          </div>

          @if (adminService.auditLogs(); as logs) {
            <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table class="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-xs">
                <thead class="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th class="px-3 py-2.5 font-medium">Time</th>
                    <th class="px-3 py-2.5 font-medium">Action</th>
                    <th class="px-3 py-2.5 font-medium">Actor</th>
                    <th class="px-3 py-2.5 font-medium">Resource</th>
                    <th class="px-3 py-2.5 font-medium">IP</th>
                    <th class="px-3 py-2.5 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
                  @for (log of logs.items; track log.id) {
                    <tr class="align-top text-slate-700 dark:text-slate-300">
                      <td class="whitespace-nowrap px-3 py-2.5">{{ formatTimestamp(log.createdAt) }}</td>
                      <td class="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-slate-900 dark:text-white">{{ log.action }}</td>
                      <td class="px-3 py-2.5">
                        <div>{{ log.actorUserName ?? 'System' }}</div>
                        @if (log.actorDeviceName) {
                          <div class="text-[11px] text-slate-500 dark:text-slate-400">{{ log.actorDeviceName }}</div>
                        }
                      </td>
                      <td class="px-3 py-2.5">
                        <div>{{ log.resourceType ?? '-' }}</div>
                        @if (log.resourceId) {
                          <div class="max-w-[14rem] truncate font-mono text-[11px] text-slate-500 dark:text-slate-400" [title]="log.resourceId">{{ log.resourceId }}</div>
                        }
                      </td>
                      <td class="whitespace-nowrap px-3 py-2.5 font-mono">{{ log.ipAddress ?? '-' }}</td>
                      <td class="max-w-xs px-3 py-2.5">
                        <span class="block max-w-xs truncate font-mono text-[11px]" [title]="formatDetails(log.details)">{{ formatDetails(log.details) }}</span>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="6" class="px-3 py-8 text-center text-slate-500 dark:text-slate-400">No audit events match these filters.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>

            <div class="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>Page {{ logs.page }} of {{ logs.totalPages }} &middot; {{ logs.total }} events</span>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="loadAuditPage(logs.page - 1)"
                  [disabled]="logs.page <= 1 || adminService.loadingAuditLogs()"
                  class="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  (click)="loadAuditPage(logs.page + 1)"
                  [disabled]="logs.page >= logs.totalPages || adminService.loadingAuditLogs()"
                  class="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          } @else if (adminService.loadingAuditLogs()) {
            <div class="py-8 text-center text-sm text-slate-500 dark:text-slate-400">Loading audit events...</div>
          }
        </section>
      }
    </div>
  `,
})
export class AdminComponent implements OnInit {
  protected readonly adminService = inject(AdminService);
  protected readonly authService = inject(AuthService);

  protected readonly formError = signal<string | null>(null);
  protected readonly quotaScopes = Object.values(QuotaScope);
  protected readonly quotaRoles: Array<{ value: UserRole | null; label: string }> = [
    { value: null, label: 'All roles' },
    { value: UserRole.ADMIN, label: 'ADMIN' },
    { value: UserRole.USER, label: 'USER' },
    { value: UserRole.GUEST, label: 'GUEST' },
  ];

  protected settingsForm = {
    guestAccessEnabled: true,
    maxFileSizeGb: 8,
    unlimitedFileSize: false,
    blockedExtensionsText: '',
    allowedMimeTypesText: '',
  };
  protected quotaDraft: QuotaDraft[] = [];
  protected auditAction = '';
  protected auditSearch = '';

  protected readonly formatSize = formatBytes;

  constructor() {
    effect(() => {
      const settings = this.adminService.settings();
      if (settings) {
        this.populateSettings(settings);
      }
    });
  }

  ngOnInit(): void {
    if (this.authService.isAdmin()) {
      this.refreshAll();
    }
  }

  protected refreshAll(): void {
    this.adminService.refreshDashboard();
    this.adminService.refreshSettings();
    this.loadAuditPage(1);
  }

  protected saveSettings(): void {
    this.formError.set(null);
    const quotas = this.quotaDraft.map((quota) => ({
      scope: quota.scope,
      role: quota.role,
      maxStorageBytes: Math.round(Number(quota.maxStorageGb) * 1024 * 1024 * 1024),
      maxFileSizeBytes: Math.round(Number(quota.maxFileSizeGb) * 1024 * 1024 * 1024),
    }));

    const seen = new Set<string>();
    for (const quota of quotas) {
      const key = `${quota.scope}:${quota.role ?? 'ALL'}`;
      if (seen.has(key)) {
        this.formError.set(`Duplicate quota entry for ${key}.`);
        return;
      }
      seen.add(key);
      if (
        !Number.isFinite(quota.maxStorageBytes) ||
        !Number.isFinite(quota.maxFileSizeBytes) ||
        quota.maxStorageBytes <= 0 ||
        quota.maxFileSizeBytes <= 0
      ) {
        this.formError.set('Quota limits must be positive numbers.');
        return;
      }
      if (quota.maxFileSizeBytes > quota.maxStorageBytes) {
        this.formError.set(`Quota ${key} cannot allow a file larger than total storage.`);
        return;
      }
    }

    const maxFileSizeBytes = this.settingsForm.unlimitedFileSize
      ? null
      : Math.round(Number(this.settingsForm.maxFileSizeGb) * 1024 * 1024 * 1024);
    if (maxFileSizeBytes !== null && (!Number.isFinite(maxFileSizeBytes) || maxFileSizeBytes < 0)) {
      this.formError.set('Maximum file size must be a non-negative number.');
      return;
    }

    const payload: UpdateAdminSettingsRequest = {
      guestAccessEnabled: this.settingsForm.guestAccessEnabled,
      filePolicy: {
        allowedMimeTypes: this.parseList(this.settingsForm.allowedMimeTypesText),
        blockedExtensions: this.parseList(this.settingsForm.blockedExtensionsText),
        maxFileSizeBytes,
      },
      quotas,
    };
    this.adminService.saveSettings(payload);
  }

  protected addQuota(): void {
    const existing = new Set(this.quotaDraft.map((quota) => `${quota.scope}:${quota.role ?? 'ALL'}`));
    for (const scope of [QuotaScope.PUBLIC, QuotaScope.PRIVATE, QuotaScope.GLOBAL]) {
      for (const role of [null, UserRole.GUEST, UserRole.USER, UserRole.ADMIN]) {
        const key = `${scope}:${role ?? 'ALL'}`;
        if (!existing.has(key)) {
          this.quotaDraft = [
            ...this.quotaDraft,
            { scope, role, maxStorageGb: 10, maxFileSizeGb: 1 },
          ];
          return;
        }
      }
    }
    this.formError.set('All quota combinations are already configured.');
  }

  protected removeQuota(index: number): void {
    this.quotaDraft = this.quotaDraft.filter((_, itemIndex) => itemIndex !== index);
  }

  protected applyAuditFilters(): void {
    this.loadAuditPage(1);
  }

  protected loadAuditPage(page: number): void {
    this.adminService.refreshAuditLogs({
      page: Math.max(1, page),
      pageSize: 20,
      action: this.auditAction,
      search: this.auditSearch,
    });
  }

  protected storagePercent(dashboard: AdminDashboardResponse): number {
    const disk = dashboard.storage.disk;
    if (!disk || disk.totalBytes <= 0) return 0;
    const usedBytes =
      dashboard.storage.publicBytes +
      dashboard.storage.privateBytes +
      dashboard.storage.incompleteBytes +
      dashboard.storage.temporaryBytes +
      dashboard.storage.manifestsBytes;
    return Math.min(100, Math.round((usedBytes / disk.totalBytes) * 100));
  }

  protected formatUptime(totalSeconds: number): string {
    const days = Math.floor(totalSeconds / 86_400);
    const hours = Math.floor((totalSeconds % 86_400) / 3_600);
    const minutes = Math.floor((totalSeconds % 3_600) / 60);
    if (days > 0) return `${days}d ${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  }

  protected formatTimestamp(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
  }

  protected formatDetails(details: Record<string, unknown> | null): string {
    if (!details) return '-';
    const serialized = JSON.stringify(details);
    return serialized.length > 120 ? `${serialized.slice(0, 117)}...` : serialized;
  }

  private populateSettings(settings: AdminSettingsResponse): void {
    this.settingsForm = {
      guestAccessEnabled: settings.guestAccessEnabled,
      maxFileSizeGb:
        settings.filePolicy.maxFileSizeBytes === null
          ? 0
          : Number((settings.filePolicy.maxFileSizeBytes / (1024 * 1024 * 1024)).toFixed(2)),
      unlimitedFileSize: settings.filePolicy.maxFileSizeBytes === null,
      blockedExtensionsText: settings.filePolicy.blockedExtensions.join(', '),
      allowedMimeTypesText: settings.filePolicy.allowedMimeTypes.join(', '),
    };
    this.quotaDraft = settings.quotas.map((quota) => ({
      scope: quota.scope,
      role: quota.role,
      maxStorageGb: Number((quota.maxStorageBytes / (1024 * 1024 * 1024)).toFixed(2)),
      maxFileSizeGb: Number((quota.maxFileSizeBytes / (1024 * 1024 * 1024)).toFixed(2)),
    }));
  }

  private parseList(value: string): string[] {
    return Array.from(
      new Set(
        value
          .split(/[\s,]+/)
          .map((item) => item.trim())
          .filter((item) => item.length > 0),
      ),
    );
  }
}
