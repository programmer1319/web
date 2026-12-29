import { formatBytes, formatDuration, formatRelativeTime, formatSpeed } from './format.utils';

describe('format utils', () => {
  it('formats byte counts using binary units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
  });

  it('formats transfer speeds', () => {
    expect(formatSpeed(0)).toBe('0 B/s');
    expect(formatSpeed(2 * 1024 * 1024)).toBe('2.0 MB/s');
  });

  it('formats durations across minute, hour, and day ranges', () => {
    expect(formatDuration(-5)).toBe('0s');
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(125)).toBe('2m 5s');
    expect(formatDuration(3660)).toBe('1h 1m');
    expect(formatDuration(90_000)).toBe('1d 1h');
  });

  it('formats relative timestamps', () => {
    const now = 1_800_000_000_000;
    expect(formatRelativeTime(now - 4_000, now)).toBe('just now');
    expect(formatRelativeTime(now - 30_000, now)).toBe('30s ago');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5m ago');
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe('3h ago');
    expect(formatRelativeTime(now - 2 * 86_400_000, now)).toBe('2d ago');
    expect(formatRelativeTime(now + 5_000, now)).toBe('just now');
  });
});
