import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import {
  SOCKET_EVENTS,
  type SignalAnswerPayload,
  type SignalIcePayload,
  type SignalOfferPayload,
  type TransferFallbackSignalPayload,
  type TransferProgressSignalPayload,
} from '@localshare/shared';
import { Subject } from 'rxjs';
import { io, type Socket } from 'socket.io-client';
import { AuthService } from '../core/services/auth.service';
import { NetworkService } from '../core/services/network.service';

export interface IncomingTransferEvent {
  transferId: string;
  fileName: string;
  totalSizeBytes: number;
  senderDeviceId: string;
  senderDeviceName: string;
  mode: string;
}

export interface TransferStateEvent {
  transferId: string;
  status: string;
  mode?: string;
  hasPayloadReady?: boolean;
  completedChunksCount?: number;
  totalChunks?: number;
}

@Injectable({ providedIn: 'root' })
export class SignalingService implements OnDestroy {
  private readonly authService = inject(AuthService);
  private readonly networkService = inject(NetworkService);

  private socket: Socket | null = null;

  readonly connected = signal(false);

  readonly devicesUpdated$ = new Subject<{ deviceId: string; status: string }>();
  readonly transferIncoming$ = new Subject<IncomingTransferEvent>();
  readonly transferState$ = new Subject<TransferStateEvent>();
  readonly signalOffer$ = new Subject<SignalOfferPayload>();
  readonly signalAnswer$ = new Subject<SignalAnswerPayload>();
  readonly signalIce$ = new Subject<SignalIcePayload>();
  readonly transferProgress$ = new Subject<TransferProgressSignalPayload>();
  readonly transferFallback$ = new Subject<TransferFallbackSignalPayload>();

  connect(): void {
    const token = this.authService.token();
    if (!token || this.socket?.connected) {
      return;
    }

    this.disconnect();

    const custom = this.networkService.customServerUrl().trim().replace(/\/+$/, '');
    const namespaceUrl = custom ? `${custom}/realtime` : '/realtime';

    const socket = io(namespaceUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 8000,
    });

    socket.on('connect', () => {
      this.connected.set(true);
    });

    socket.on('disconnect', () => {
      this.connected.set(false);
    });

    socket.on(SOCKET_EVENTS.DEVICES_UPDATED, (payload: { deviceId: string; status: string }) => {
      this.devicesUpdated$.next(payload);
    });

    socket.on(SOCKET_EVENTS.TRANSFER_INCOMING, (payload: IncomingTransferEvent) => {
      this.transferIncoming$.next(payload);
    });

    socket.on(SOCKET_EVENTS.TRANSFER_STATE, (payload: TransferStateEvent) => {
      this.transferState$.next(payload);
    });

    socket.on(SOCKET_EVENTS.SIGNAL_OFFER, (payload: SignalOfferPayload) => {
      this.signalOffer$.next(payload);
    });

    socket.on(SOCKET_EVENTS.SIGNAL_ANSWER, (payload: SignalAnswerPayload) => {
      this.signalAnswer$.next(payload);
    });

    socket.on(SOCKET_EVENTS.SIGNAL_ICE, (payload: SignalIcePayload) => {
      this.signalIce$.next(payload);
    });

    socket.on(SOCKET_EVENTS.TRANSFER_PROGRESS, (payload: TransferProgressSignalPayload) => {
      this.transferProgress$.next(payload);
    });

    socket.on(SOCKET_EVENTS.TRANSFER_FALLBACK, (payload: TransferFallbackSignalPayload) => {
      this.transferFallback$.next(payload);
    });

    this.socket = socket;
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.connected.set(false);
  }

  emitOffer(payload: SignalOfferPayload): void {
    this.socket?.emit(SOCKET_EVENTS.SIGNAL_OFFER, payload);
  }

  emitAnswer(payload: SignalAnswerPayload): void {
    this.socket?.emit(SOCKET_EVENTS.SIGNAL_ANSWER, payload);
  }

  emitIce(payload: SignalIcePayload): void {
    this.socket?.emit(SOCKET_EVENTS.SIGNAL_ICE, payload);
  }

  emitProgress(payload: TransferProgressSignalPayload): void {
    this.socket?.emit(SOCKET_EVENTS.TRANSFER_PROGRESS, payload);
  }

  emitFallback(payload: TransferFallbackSignalPayload): void {
    this.socket?.emit(SOCKET_EVENTS.TRANSFER_FALLBACK, payload);
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
