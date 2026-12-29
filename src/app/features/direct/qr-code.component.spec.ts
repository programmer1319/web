import { TestBed } from '@angular/core/testing';
import { DirectQrCodeComponent } from './qr-code.component';

describe('DirectQrCodeComponent', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws a square QR canvas without inline pixel dimensions', () => {
    const fillRect = vi.fn();
    const context = {
      imageSmoothingEnabled: true,
      fillStyle: '',
      fillRect,
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);

    TestBed.configureTestingModule({ imports: [DirectQrCodeComponent] });
    const fixture = TestBed.createComponent(DirectQrCodeComponent);
    fixture.componentRef.setInput('value', 'LS1:{"v":1,"k":"offer"}');
    fixture.detectChanges();
    TestBed.tick();

    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.width).toBeGreaterThan(0);
    expect(canvas.width).toBe(canvas.height);
    expect(canvas.style.width).toBe('');
    expect(canvas.style.height).toBe('');
    expect(fillRect.mock.calls.length).toBeGreaterThan(2);
    expect(fixture.nativeElement.classList.contains('block')).toBe(true);
  });
});
