import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import type { DeviceDto } from '@localshare/shared';
import { AuthService } from '../../core/services/auth.service';
import { DeviceService } from '../../core/services/device.service';

@Component({
  selector: 'app-devices',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Devices
          </h1>
          <p class="text-sm text-slate-500 dark:text-slate-400">
            Sign in, pair with a PIN, or manage trusted devices.
          </p>
        </div>

        @if (authService.isAuthenticated()) {
          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="deviceService.refreshDevices()"
              class="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Refresh Devices
            </button>
            <button
              type="button"
              (click)="signOut()"
              class="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-sm font-medium text-rose-700 dark:text-rose-300 hover:opacity-90 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        }
      </div>

      @if (!authService.isAuthenticated()) {
        <!-- Unauthenticated Onboarding / Auth Card -->
        <div class="mx-auto max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-5 sm:p-6">
          @if (authService.bootstrapStatus()?.needsAdminSetup) {
            <div>
              <span class="inline-flex rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                First-Time PC Host Setup
              </span>
              <h2 class="mt-2 text-lg font-semibold text-slate-900 dark:text-white">
                Create Local Administrator Account
              </h2>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
                All credentials stay strictly in the local SQLite database on this PC — no cloud account required.
              </p>
            </div>

            <form (ngSubmit)="submitAdminSetup()" class="space-y-3.5">
              <div>
                <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">Username</label>
                <input
                  type="text"
                  name="setupUsername"
                  [(ngModel)]="setupForm.username"
                  required
                  placeholder="admin"
                  class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">Display Name</label>
                <input
                  type="text"
                  name="setupDisplayName"
                  [(ngModel)]="setupForm.displayName"
                  required
                  placeholder="Host Admin"
                  class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">Password (min 8 chars)</label>
                <input
                  type="password"
                  name="setupPassword"
                  [(ngModel)]="setupForm.password"
                  required
                  minlength="8"
                  class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">This Device Name</label>
                <input
                  type="text"
                  name="setupDeviceName"
                  [(ngModel)]="deviceNameInput"
                  required
                  class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              @if (authService.error(); as err) {
                <div class="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {{ err }}
                </div>
              }

              <button
                type="submit"
                [disabled]="authService.loading()"
                class="w-full rounded-lg bg-slate-900 dark:bg-white py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {{ authService.loading() ? 'Creating Account...' : 'Initialize LocalShare Admin' }}
              </button>
            </form>
          } @else {
            <!-- Sign In vs Join via PIN/QR tabs -->
            <div class="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 text-xs font-medium">
              <button
                type="button"
                (click)="authTab.set('login')"
                class="flex-1 rounded-md py-1.5 transition-colors cursor-pointer"
                [class.bg-white]="authTab() === 'login'"
                [class.dark:bg-slate-900]="authTab() === 'login'"
                [class.text-slate-900]="authTab() === 'login'"
                [class.dark:text-white]="authTab() === 'login'"
                [class.text-slate-500]="authTab() !== 'login'"
              >
                Local Account Sign In
              </button>
              <button
                type="button"
                (click)="authTab.set('join')"
                class="flex-1 rounded-md py-1.5 transition-colors cursor-pointer"
                [class.bg-white]="authTab() === 'join'"
                [class.dark:bg-slate-900]="authTab() === 'join'"
                [class.text-slate-900]="authTab() === 'join'"
                [class.dark:text-white]="authTab() === 'join'"
                [class.text-slate-500]="authTab() !== 'join'"
              >
                Join with Pairing PIN / QR
              </button>
            </div>

            @if (authTab() === 'login') {
              <form (ngSubmit)="submitLogin()" class="space-y-3.5">
                <div>
                  <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">Username</label>
                  <input
                    type="text"
                    name="loginUsername"
                    [(ngModel)]="loginForm.username"
                    required
                    class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">Password</label>
                  <input
                    type="password"
                    name="loginPassword"
                    [(ngModel)]="loginForm.password"
                    required
                    class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">This Device Name</label>
                  <input
                    type="text"
                    name="loginDeviceName"
                    [(ngModel)]="deviceNameInput"
                    required
                    class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                @if (authService.error(); as err) {
                  <div class="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-700 dark:text-rose-300">
                    {{ err }}
                  </div>
                }

                <button
                  type="submit"
                  [disabled]="authService.loading()"
                  class="w-full rounded-lg bg-slate-900 dark:bg-white py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {{ authService.loading() ? 'Signing In...' : 'Sign In & Register Device' }}
                </button>
              </form>
            } @else {
              <form (ngSubmit)="submitJoin()" class="space-y-3.5">
                @if (joinForm.qrToken) {
                  <div class="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                    Short-lived QR pairing token detected. Confirm your device name to join.
                  </div>
                } @else {
                  <div>
                    <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">6-Digit Pairing PIN</label>
                    <input
                      type="text"
                      name="joinPin"
                      [(ngModel)]="joinForm.pin"
                      maxlength="6"
                      placeholder="123456"
                      class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tracking-widest text-slate-900 dark:text-white"
                    />
                  </div>
                }

                <div>
                  <label class="block text-xs font-medium text-slate-700 dark:text-slate-300">This Device Name</label>
                  <input
                    type="text"
                    name="joinDeviceName"
                    [(ngModel)]="deviceNameInput"
                    required
                    class="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>

                @if (authService.error(); as err) {
                  <div class="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-3 text-xs text-rose-700 dark:text-rose-300">
                    {{ err }}
                  </div>
                }

                <button
                  type="submit"
                  [disabled]="authService.loading()"
                  class="w-full rounded-lg bg-slate-900 dark:bg-white py-2.5 text-sm font-medium text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {{ authService.loading() ? 'Joining...' : 'Join LocalShare' }}
                </button>
              </form>
            }
          }
        </div>
      } @else {
        <!-- Signed-in Current Device Card -->
        @if (authService.device(); as me) {
          <section class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <span class="h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
                <span class="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  This Device · {{ authService.user()?.role }}
                </span>
              </div>
              <div class="text-lg font-semibold text-slate-900 dark:text-white">
                {{ me.name }}
              </div>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                Signed in as <span class="font-medium text-slate-700 dark:text-slate-200">{{ authService.user()?.displayName }}</span>
                ({{ authService.user()?.username }}) · {{ me.osName ?? 'Unknown OS' }} / {{ me.browserName ?? 'Browser' }}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-3">
              <label class="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  [checked]="me.autoAcceptFromTrusted"
                  (change)="toggleAutoAccept(me)"
                  class="rounded border-slate-300"
                />
                Auto-accept from trusted devices
              </label>

              <div class="flex items-center gap-1.5">
                <input
                  type="text"
                  [(ngModel)]="renameInput"
                  placeholder="Rename device"
                  class="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white w-40"
                />
                <button
                  type="button"
                  (click)="renameCurrentDevice(me.id)"
                  class="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Save
                </button>
              </div>
            </div>
          </section>
        }

        @if (deviceService.error(); as err) {
          <div class="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
            {{ err }}
          </div>
        }

        <!-- Known & Nearby LAN Devices Grid -->
        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-base font-semibold text-slate-900 dark:text-white">
              Registered LAN Devices ({{ deviceService.devices().length }})
            </h2>
            <span class="text-xs text-slate-500 dark:text-slate-400">
              Heartbeat active every 30s
            </span>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            @for (dev of deviceService.devices(); track dev.id) {
              <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
                <div class="space-y-2">
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <span
                        class="h-2.5 w-2.5 rounded-full shrink-0"
                        [class.bg-emerald-500]="dev.status === 'ONLINE' && !dev.isBlocked"
                        [class.bg-slate-400]="dev.status === 'OFFLINE' && !dev.isBlocked"
                        [class.bg-rose-500]="dev.isBlocked"
                      ></span>
                      <span class="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {{ dev.name }}
                      </span>
                    </div>
                    <span class="text-[11px] font-medium uppercase text-slate-500 dark:text-slate-400 shrink-0">
                      {{ dev.deviceType }}
                    </span>
                  </div>

                  <div class="flex flex-wrap gap-1.5">
                    @if (dev.id === authService.device()?.id) {
                      <span class="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        This Device
                      </span>
                    }
                    @if (dev.isTrusted) {
                      <span class="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[11px] font-medium">
                        Trusted
                      </span>
                    }
                    @if (dev.isBlocked) {
                      <span class="rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[11px] font-medium">
                        Blocked
                      </span>
                    }
                  </div>

                  <p class="text-xs text-slate-500 dark:text-slate-400">
                    {{ dev.osName ?? 'Unknown OS' }} · {{ dev.browserName ?? 'Browser' }}
                    @if (dev.lastIp) {
                      · <span class="font-mono">{{ dev.lastIp }}</span>
                    }
                  </p>
                  <p class="text-[11px] text-slate-400">
                    Last seen: {{ formatDate(dev.lastSeenAt) }}
                  </p>
                </div>

                @if (authService.isAdmin() && dev.id !== authService.device()?.id) {
                  <div class="flex flex-wrap gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      (click)="deviceService.updateDevice(dev.id, { isTrusted: !dev.isTrusted })"
                      class="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {{ dev.isTrusted ? 'Untrust' : 'Trust' }}
                    </button>
                    <button
                      type="button"
                      (click)="deviceService.updateDevice(dev.id, { isBlocked: !dev.isBlocked })"
                      class="rounded-md border border-amber-200 dark:border-amber-900/60 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                    >
                      {{ dev.isBlocked ? 'Unblock' : 'Block' }}
                    </button>
                    <button
                      type="button"
                      (click)="deviceService.deleteDevice(dev.id)"
                      class="rounded-md border border-rose-200 dark:border-rose-900/60 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                }
              </div>
            }
          </div>
        </section>
      }
    </div>
  `,
})
export class DevicesComponent implements OnInit {
  protected readonly authService = inject(AuthService);
  protected readonly deviceService = inject(DeviceService);
  private readonly route = inject(ActivatedRoute);

  protected readonly authTab = signal<'login' | 'join'>('login');
  protected deviceNameInput = '';
  protected renameInput = '';

  protected setupForm = {
    username: 'admin',
    displayName: 'Host Admin',
    password: '',
  };

  protected loginForm = {
    username: '',
    password: '',
  };

  protected joinForm = {
    pin: '',
    qrToken: '',
  };

  ngOnInit(): void {
    const meta = this.authService.detectDeviceMeta();
    this.deviceNameInput = meta.deviceName;
    this.renameInput = this.authService.device()?.name ?? meta.deviceName;

    const qrToken = this.route.snapshot.queryParamMap.get('joinToken');
    if (qrToken) {
      this.joinForm.qrToken = qrToken;
      this.authTab.set('join');
    }

    this.authService.checkBootstrapStatus();
    if (this.authService.isAuthenticated()) {
      this.deviceService.startHeartbeat();
      this.deviceService.refreshDevices();
    }
  }

  protected submitAdminSetup(): void {
    this.authService
      .setupAdmin({
        ...this.setupForm,
        deviceName: this.deviceNameInput,
      })
      .subscribe({
        next: (session) => {
          this.renameInput = session.device.name;
          this.deviceService.startHeartbeat();
          this.deviceService.refreshDevices();
        },
        error: () => undefined,
      });
  }

  protected submitLogin(): void {
    this.authService
      .login({
        ...this.loginForm,
        deviceName: this.deviceNameInput,
      })
      .subscribe({
        next: (session) => {
          this.renameInput = session.device.name;
          this.deviceService.startHeartbeat();
          this.deviceService.refreshDevices();
        },
        error: () => undefined,
      });
  }

  protected submitJoin(): void {
    this.authService
      .join({
        pin: this.joinForm.pin || undefined,
        qrToken: this.joinForm.qrToken || undefined,
        deviceName: this.deviceNameInput,
      })
      .subscribe({
        next: (session) => {
          this.renameInput = session.device.name;
          this.deviceService.startHeartbeat();
          this.deviceService.refreshDevices();
        },
        error: () => undefined,
      });
  }

  protected signOut(): void {
    this.deviceService.stopHeartbeat();
    this.authService.logout();
  }

  protected renameCurrentDevice(deviceId: string): void {
    const nextName = this.renameInput.trim();
    if (nextName) {
      this.deviceService.updateDevice(deviceId, { name: nextName });
    }
  }

  protected toggleAutoAccept(device: DeviceDto): void {
    this.deviceService.updateDevice(device.id, {
      autoAcceptFromTrusted: !device.autoAcceptFromTrusted,
    });
  }

  protected formatDate(iso: string): string {
    try {
      return new Date(iso).toLocaleTimeString();
    } catch {
      return iso;
    }
  }
}
