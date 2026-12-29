import { Component, ElementRef, effect, input, signal, viewChild } from '@angular/core';
import * as QRCode from 'qrcode';

@Component({
  selector: 'app-direct-qr',
  standalone: true,
  template: `
    <div class="flex w-full flex-col items-center gap-2">
      <div class="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200 dark:ring-slate-700">
        <canvas
          #canvas
          class="block h-auto w-[260px] max-w-full sm:w-[300px]"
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
      const sequence = ++this.renderSequence;
      void this.render(canvas, value, sequence);
    });
  }

  private async render(canvas: HTMLCanvasElement, value: string, sequence: number): Promise<void> {
    try {
      await QRCode.toCanvas(canvas, value, {
        errorCorrectionLevel: 'L',
        margin: 2,
        width: 600,
        color: { dark: '#0f172a', light: '#ffffff' },
      });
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
