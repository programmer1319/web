import { RuntimeModeService } from './runtime-mode.service';

describe('RuntimeModeService', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('defaults to PC-less Direct Mode', () => {
    const service = new RuntimeModeService();
    expect(service.mode()).toBe('direct');
    expect(service.isDirect()).toBe(true);
    expect(service.isHosted()).toBe(false);
  });

  it('persists an optional switch to hosted mode', () => {
    const service = new RuntimeModeService();
    service.setMode('hosted');
    expect(service.isHosted()).toBe(true);
    expect(localStorage.getItem('localshare.runtimeMode')).toBe('hosted');

    const restored = new RuntimeModeService();
    expect(restored.mode()).toBe('hosted');
  });
});
