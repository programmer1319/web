import { Component, ElementRef, effect, input, signal, viewChild } from '@angular/core';
import * as QRCode from 'qrcode';

const QUIET_ZONE_MODULES = 4;
const TARGET_CANVAS_PX = 1024;
const QR_LIGHT_COLOR = '#ffffff';
const QR_DARK_COLOR = '#0f172a';

@Component({
  selector: 'app-direct-qr',
  standalone: true,
  host: { class: 'block w-full min-w-0' },
  template: `
    <div class="flex w-full flex-col items-center gap-2">
      <div
        class="w-full max-w-[340px] rounded-2xl bg-white p-1.5 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700"
      >
        <canvas
          #canvas
          class="block aspect-square h-auto w-full"
          role="img"
          [attr.aria-label]="label()"
        ></canvas>
      </div>
      @if (error()) {
        <p class="max-w-xs text-center text-xs leading-relaxed text-rose-600 dark:text-rose-400">
          {{ error() }}
        </p>
      }
    </div>
  `,
})
export class DirectQrCodeComponent {
  readonly value = input.required<string>();
  readonly label = input('Scannable QR code');

  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  protected readonly error = signal<string | null>(null);
  private renderSequence = 0;

  constructor() {
    effect(() => {
      const value = this.value();
      const canvas = this.canvasRef()?.nativeElement;
      if (!canvas) {
        return;
      }
      this.renderSequence += 1;
      this.render(canvas, value, this.renderSequence);
    });
  }

  private render(canvas: HTMLCanvasElement, value: string, sequence: number): void {
    try {
      const qr = QRCode.create(value, { errorCorrectionLevel: 'L' });
      if (sequence !== this.renderSequence) {
        return;
      }
      const moduleCount = qr.modules.size;
      const totalModules = moduleCount + QUIET_ZONE_MODULES * 2;
      const moduleScale = Math.max(2, Math.floor(TARGET_CANVAS_PX / totalModules));
      const canvasSize = totalModules * moduleScale;

      canvas.width = canvasSize;
      canvas.height = canvasSize;
      canvas.style.removeProperty('width');
      canvas.style.removeProperty('height');

      const context = canvas.getContext('2d');
      if (!context) {
        throw new Error('Canvas 2D context is unavailable.');
      }
      context.imageSmoothingEnabled = false;
      context.fillStyle = QR_LIGHT_COLOR;
      context.fillRect(0, 0, canvasSize, canvasSize);
      context.fillStyle = QR_DARK_COLOR;

      for (let row = 0; row < moduleCount; row++) {
        const y = (row + QUIET_ZONE_MODULES) * moduleScale;
        for (let column = 0; column < moduleCount; column++) {
          if (qr.modules.get(row, column)) {
            context.fillRect(
              (column + QUIET_ZONE_MODULES) * moduleScale,
              y,
              moduleScale,
              moduleScale,
            );
          }
        }
      }

      if (sequence === this.renderSequence) {
        this.error.set(null);
      }
    } catch {
      if (sequence === this.renderSequence) {
        this.error.set(
          'Could not fit the connection into a QR code. Try again; if it keeps failing, use a different browser.',
        );
      }
    }
  }
}
