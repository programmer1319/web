import { AdaptiveConcurrencyController, selectInitialChunkSize } from './adaptive-controller';

describe('AdaptiveConcurrencyController', () => {
  it('selects bounded initial chunk sizes based on file size', () => {
    expect(selectInitialChunkSize(512 * 1024)).toBe(256 * 1024);
    expect(selectInitialChunkSize(20 * 1024 * 1024)).toBe(1024 * 1024);
    expect(selectInitialChunkSize(500 * 1024 * 1024)).toBe(2 * 1024 * 1024);
    expect(selectInitialChunkSize(3 * 1024 * 1024 * 1024)).toBe(4 * 1024 * 1024);
  });

  it('scales concurrency up on fast ACKs and backs off on failures', () => {
    const ctrl = new AdaptiveConcurrencyController(1, 3, 1);
    expect(ctrl.getConcurrency()).toBe(1);

    for (let i = 0; i < 4; i++) {
      ctrl.recordChunkSuccess(1024 * 1024, 50); // 20 MB/s
    }
    expect(ctrl.getConcurrency()).toBe(2);

    ctrl.recordChunkFailure();
    expect(ctrl.getConcurrency()).toBe(1);
    expect(ctrl.getRetryDelayMs(0)).toBe(400);
    expect(ctrl.getRetryDelayMs(2)).toBe(1600);
  });
});
