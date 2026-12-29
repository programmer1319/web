/**
 * Adaptive chunk sizing and bounded concurrency controller for LAN transfers.
 * Starting chunk sizes are conservative engineering defaults bounded by 256 KB - 4 MB.
 */
export function selectInitialChunkSize(totalSizeBytes: number): number {
  if (totalSizeBytes <= 2 * 1024 * 1024) {
    return 256 * 1024; // 256 KB for small files / quick responsiveness
  }
  if (totalSizeBytes <= 100 * 1024 * 1024) {
    return 1024 * 1024; // 1 MB for standard Wi-Fi transfers
  }
  if (totalSizeBytes <= 1024 * 1024 * 1024) {
    return 2 * 1024 * 1024; // 2 MB for large files (100 MB - 1 GB)
  }
  return 4 * 1024 * 1024; // 4 MB cap for multi-GB files
}

export class AdaptiveConcurrencyController {
  private currentConcurrency: number;
  private consecutiveFastAcks = 0;

  constructor(
    private readonly minConcurrency = 1,
    private readonly maxConcurrency = 3,
    initialConcurrency = 2,
  ) {
    this.currentConcurrency = Math.max(
      minConcurrency,
      Math.min(maxConcurrency, initialConcurrency),
    );
  }

  getConcurrency(): number {
    return this.currentConcurrency;
  }

  recordChunkSuccess(chunkBytes: number, durationMs: number): void {
    const throughputMBps = durationMs > 0 ? chunkBytes / (1024 * 1024) / (durationMs / 1000) : 0;
    if (throughputMBps >= 8) {
      this.consecutiveFastAcks++;
      if (this.consecutiveFastAcks >= 4 && this.currentConcurrency < this.maxConcurrency) {
        this.currentConcurrency++;
        this.consecutiveFastAcks = 0;
      }
    } else if (throughputMBps < 1.5 && this.currentConcurrency > this.minConcurrency) {
      this.currentConcurrency--;
      this.consecutiveFastAcks = 0;
    } else {
      this.consecutiveFastAcks = 0;
    }
  }

  recordChunkFailure(): void {
    this.consecutiveFastAcks = 0;
    if (this.currentConcurrency > this.minConcurrency) {
      this.currentConcurrency--;
    }
  }

  getRetryDelayMs(attempt: number): number {
    const clamped = Math.max(0, Math.min(5, attempt));
    return Math.min(8000, 400 * Math.pow(2, clamped));
  }
}
