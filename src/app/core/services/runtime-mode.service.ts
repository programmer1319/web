import { Injectable, computed, signal } from '@angular/core';

export type RuntimeMode = 'direct' | 'hosted';

const RUNTIME_MODE_STORAGE_KEY = 'localshare.runtimeMode';

function readStoredMode(): RuntimeMode {
  if (typeof localStorage === 'undefined') {
    return 'direct';
  }
  try {
    const stored = localStorage.getItem(RUNTIME_MODE_STORAGE_KEY);
    return stored === 'hosted' ? 'hosted' : 'direct';
  } catch {
    return 'direct';
  }
}

@Injectable({ providedIn: 'root' })
export class RuntimeModeService {
  readonly mode = signal<RuntimeMode>(readStoredMode());
  readonly isDirect = computed(() => this.mode() === 'direct');
  readonly isHosted = computed(() => this.mode() === 'hosted');

  setMode(mode: RuntimeMode): void {
    this.mode.set(mode);
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(RUNTIME_MODE_STORAGE_KEY, mode);
    } catch {
      // Storage may be unavailable in private mode; the in-memory mode still applies.
    }
  }
}
