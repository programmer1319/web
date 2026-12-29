import { Injectable, computed, effect, signal } from '@angular/core';

export type ThemeMode = 'light' | 'dark' | 'system';

const THEME_STORAGE_KEY = 'localshare.theme';
const THEME_COLORS: Record<'light' | 'dark', string> = {
  light: '#f8fafc',
  dark: '#0f172a',
};

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly mediaQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

  readonly mode = signal<ThemeMode>(this.readStoredMode());
  readonly systemPrefersDark = signal(this.mediaQuery?.matches ?? false);

  readonly isDark = computed(() => {
    const mode = this.mode();
    return mode === 'system' ? this.systemPrefersDark() : mode === 'dark';
  });

  constructor() {
    this.mediaQuery?.addEventListener('change', (event) => {
      this.systemPrefersDark.set(event.matches);
    });

    effect(() => {
      this.applyTheme(this.isDark());
    });
  }

  setMode(mode: ThemeMode): void {
    this.mode.set(mode);
    this.persist(mode);
  }

  toggle(): void {
    this.setMode(this.isDark() ? 'light' : 'dark');
  }

  private applyTheme(dark: boolean): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    themeColorMeta?.setAttribute('content', dark ? THEME_COLORS.dark : THEME_COLORS.light);
  }

  private readStoredMode(): ThemeMode {
    if (typeof localStorage === 'undefined') {
      return 'system';
    }
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'system') {
        return stored;
      }
    } catch {
      // Storage can be unavailable (private mode); fall back to the system preference.
    }
    return 'system';
  }

  private persist(mode: ThemeMode): void {
    if (typeof localStorage === 'undefined') {
      return;
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // Ignore storage failures; the selected theme still applies for this session.
    }
  }
}
