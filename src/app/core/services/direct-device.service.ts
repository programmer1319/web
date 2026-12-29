import { Injectable, signal } from '@angular/core';
import { sanitizeDirectDeviceName } from '@localshare/shared';

const DEVICE_NAME_STORAGE_KEY = 'localshare.directDeviceName';

function detectDefaultDeviceName(): string {
  if (typeof navigator === 'undefined') {
    return 'My device';
  }
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) {
    return 'iPhone';
  }
  if (/iPad/i.test(ua)) {
    return 'iPad';
  }
  if (/Android/i.test(ua)) {
    return 'Android phone';
  }
  return 'My device';
}

@Injectable({ providedIn: 'root' })
export class DirectDeviceService {
  readonly deviceName = signal<string>(this.readStoredName());

  setDeviceName(rawName: string): void {
    const next = sanitizeDirectDeviceName(rawName) ?? detectDefaultDeviceName();
    this.deviceName.set(next);
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(DEVICE_NAME_STORAGE_KEY, next);
    } catch {
      // Storage may be unavailable in private mode; the in-memory name still applies.
    }
  }

  private readStoredName(): string {
    if (typeof localStorage === 'undefined') {
      return detectDefaultDeviceName();
    }
    try {
      const stored = sanitizeDirectDeviceName(localStorage.getItem(DEVICE_NAME_STORAGE_KEY));
      if (stored) {
        return stored;
      }
    } catch {
      // Fall back to the detected device name.
    }
    return detectDefaultDeviceName();
  }
}
