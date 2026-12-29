import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import jsQR from 'jsqr';

const SCAN_INTERVAL_MS = 160;
const MAX_CROP_DIMENSION = 960;
const MAX_FULL_FRAME_DIMENSION = 720;

@Component({
  selector: 'app-direct-qr-scanner',
  standalone: true,
  template: `
    <div class="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white" role="dialog" aria-modal="true" aria-label="Scan QR code">
      <div class="flex items-center justify-between gap-3 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-3">
        <div>
          <h2 class="text-base font-semibold">Scan QR code</h2>
          <p class="mt-0.5 text-xs text-slate-300">Point the camera at the code on the other phone</p>
        </div>
        <button
          type="button"
          (click)="cancel()"
          class="inline-flex h-10 min-w-10 items-center justify-center rounded-full bg-white/10 px-3 text-sm font-medium hover:bg-white/20 cursor-pointer"
        >
          Close
        </button>
      </div>

      <div class="relative mx-auto flex w-full max-w-md flex-1 items-center justify-center px-4 pb-6">
        <div class="relative aspect-square w-full overflow-hidden rounded-3xl bg-black ring-1 ring-white/20">
          <video
            #video
            class="h-full w-full object-cover"
            autoplay
            playsinline
            muted
          ></video>
          <div class="pointer-events-none absolute inset-6 rounded-2xl border-2 border-white/60"></div>
          @if (scanning()) {
            <div class="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 animate-pulse bg-emerald-400"></div>
          }
          @if (error()) {
            <div class="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/85 p-6 text-center">
              <p class="text-sm leading-relaxed text-slate-100">{{ error() }}</p>
              <button
                type="button"
                (click)="startCamera()"
                class="min-h-11 rounded-xl bg-white px-4 text-sm font-medium text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                Try again
              </button>
            </div>
          }
        </div>
      </div>

      <div class="px-6 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] text-center text-xs leading-relaxed text-slate-400">
        Only scan QR codes shown by another LocalShare phone for this transfer. Codes from strangers can connect you to the wrong device.
      </div>
    </div>
  `,
})
export class DirectQrScannerComponent implements AfterViewInit, OnDestroy {
  readonly scanned = output<string>();
  readonly cancelled = output<void>();

  private readonly videoRef = viewChild<ElementRef<HTMLVideoElement>>('video');
  protected readonly scanning = signal(false);
  protected readonly error = signal<string | null>(null);

  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly canvas = document.createElement('canvas');
  private frameCounter = 0;
  private finished = false;

  ngAfterViewInit(): void {
    void this.startCamera();
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  protected async startCamera(): Promise<void> {
    if (this.finished) {
      return;
    }
    this.stopCamera();
    this.error.set(null);
    this.scanning.set(false);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      this.error.set('Camera scanning requires HTTPS. Open LocalShare from its secure web address.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.error.set('This browser cannot access the camera for QR scanning.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      if (this.finished) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      const video = this.videoRef()?.nativeElement;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        this.error.set('Camera preview is unavailable.');
        return;
      }
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      this.scanning.set(true);
      this.timer = setInterval(() => this.scanFrame(), SCAN_INTERVAL_MS);
    } catch (error) {
      this.error.set(this.describeCameraError(error));
    }
  }

  protected cancel(): void {
    this.finished = true;
    this.stopCamera();
    this.cancelled.emit();
  }

  private scanFrame(): void {
    if (this.finished) {
      return;
    }
    const video = this.videoRef()?.nativeElement;
    if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }
    this.frameCounter += 1;
    const image =
      this.frameCounter % 2 === 1
        ? this.captureCenterSquare(video)
        : this.captureFullFrame(video);
    if (!image) {
      return;
    }
    const result = jsQR(image.data, image.width, image.height, {
      inversionAttempts: 'dontInvert',
    });
    if (!result?.data) {
      return;
    }
    this.finished = true;
    this.stopCamera();
    this.scanned.emit(result.data);
  }

  private captureCenterSquare(video: HTMLVideoElement): ImageData | null {
    const side = Math.min(video.videoWidth, video.videoHeight);
    const scale = Math.min(1, MAX_CROP_DIMENSION / side);
    const size = Math.max(1, Math.round(side * scale));
    const context = this.prepareCanvas(size, size);
    if (!context) {
      return null;
    }
    const sx = Math.floor((video.videoWidth - side) / 2);
    const sy = Math.floor((video.videoHeight - side) / 2);
    context.drawImage(video, sx, sy, side, side, 0, 0, size, size);
    return context.getImageData(0, 0, size, size);
  }

  private captureFullFrame(video: HTMLVideoElement): ImageData | null {
    const scale = Math.min(
      1,
      MAX_FULL_FRAME_DIMENSION / Math.max(video.videoWidth, video.videoHeight),
    );
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = this.prepareCanvas(width, height);
    if (!context) {
      return null;
    }
    context.drawImage(video, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  }

  private prepareCanvas(width: number, height: number): CanvasRenderingContext2D | null {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const context = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      this.error.set('This browser cannot read camera frames for QR scanning.');
      this.finished = true;
      this.stopCamera();
      return null;
    }
    context.imageSmoothingEnabled = true;
    return context;
  }

  private stopCamera(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.scanning.set(false);
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    const video = this.videoRef()?.nativeElement;
    if (video) {
      video.srcObject = null;
    }
  }

  private describeCameraError(error: unknown): string {
    if (error instanceof DOMException) {
      if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
        return 'Camera permission was denied. Allow camera access for LocalShare in your browser settings, then try again.';
      }
      if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') {
        return 'No usable camera was found on this device.';
      }
      if (error.name === 'NotReadableError') {
        return 'The camera is busy in another app. Close it and try again.';
      }
    }
    return error instanceof Error ? error.message : 'Could not start the camera.';
  }
}
