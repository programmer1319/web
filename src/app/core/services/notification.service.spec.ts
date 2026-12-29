import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SignalingService } from '../../transfer-engine/signaling.service';
import { NotificationService } from './notification.service';

describe('NotificationService', () => {
  let service: NotificationService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(NotificationService);
  });

  afterEach(() => {
    service.ngOnDestroy();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('pushes notifications, tracks unread counts, and persists them', () => {
    service.push({ title: 'First', message: 'Hello', level: 'success', category: 'transfer' });
    service.push({ title: 'Second', message: 'World' });

    expect(service.notifications()).toHaveLength(2);
    expect(service.unreadCount()).toBe(2);
    expect(service.notifications()[0].title).toBe('Second');
    expect(service.toasts()).toHaveLength(2);
    const stored = JSON.parse(localStorage.getItem('localshare.notifications') ?? '[]') as unknown[];
    expect(stored).toHaveLength(2);

    service.markRead(service.notifications()[0].id);
    expect(service.unreadCount()).toBe(1);

    service.markAllRead();
    expect(service.unreadCount()).toBe(0);

    service.clearAll();
    expect(service.notifications()).toHaveLength(0);
  });

  it('caps notifications and auto-dismisses toasts', () => {
    vi.useFakeTimers();
    for (let index = 0; index < 55; index++) {
      service.push({ title: 'Item ' + index, message: 'Body', silent: index > 0 });
    }
    expect(service.notifications()).toHaveLength(50);
    expect(service.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(6000);
    expect(service.toasts()).toHaveLength(0);

    const stored = JSON.parse(localStorage.getItem('localshare.notifications') ?? '[]') as unknown[];
    expect(stored).toHaveLength(25);
  });

  it('creates deduplicated realtime notifications for incoming and finished transfers', () => {
    const signaling = TestBed.inject(SignalingService);
    service.startRealtime();

    const incoming = {
      transferId: 'transfer-1',
      fileName: 'photo.jpg',
      totalSizeBytes: 2048,
      senderDeviceId: 'device-1',
      senderDeviceName: 'Pixel 9',
      mode: 'DIRECT_P2P',
    };
    signaling.transferIncoming$.next(incoming);
    signaling.transferIncoming$.next(incoming);
    expect(service.notifications()).toHaveLength(1);
    expect(service.notifications()[0].title).toBe('Incoming file');

    signaling.transferState$.next({ transferId: 'transfer-1', status: 'COMPLETED' });
    signaling.transferState$.next({ transferId: 'transfer-1', status: 'COMPLETED' });
    expect(service.notifications()).toHaveLength(2);
    expect(service.notifications()[0].title).toBe('Transfer completed');

    signaling.transferState$.next({ transferId: 'transfer-2', status: 'FAILED' });
    expect(service.notifications()[0].title).toBe('Transfer failed');
  });
});
