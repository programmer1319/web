import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

type MediaListener = (event: { matches: boolean }) => void;

describe('ThemeService', () => {
  let listeners: MediaListener[] = [];
  let prefersDark = false;

  beforeEach(() => {
    localStorage.clear();
    listeners = [];
    prefersDark = false;
    document.documentElement.classList.remove('dark');
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: prefersDark,
        media: query,
        addEventListener: (_event: string, listener: MediaListener) => {
          listeners.push(listener);
        },
        removeEventListener: () => undefined,
      }),
    });
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  it('follows the system preference in the default system mode', () => {
    prefersDark = true;
    TestBed.configureTestingModule({});
    const service = TestBed.inject(ThemeService);
    TestBed.tick();
    expect(service.mode()).toBe('system');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    for (const listener of listeners) {
      listener({ matches: false });
    }
    TestBed.tick();
    expect(service.isDark()).toBe(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('persists explicit theme selections and overrides the system preference', () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(ThemeService);
    service.setMode('dark');
    TestBed.tick();
    expect(localStorage.getItem('localshare.theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    service.toggle();
    TestBed.tick();
    expect(service.mode()).toBe('light');
    expect(localStorage.getItem('localshare.theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });
});
