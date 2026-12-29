export interface HealthResponse {
  status: 'ok' | 'degraded';
  version: string;
  uptimeSeconds: number;
  timestamp: string;
  checks: {
    database: {
      status: 'up' | 'down';
      journalMode?: string;
    };
    storage: {
      status: 'up' | 'down';
      directoriesReady: boolean;
    };
  };
}

export interface ApiErrorResponse {
  statusCode: number;
  error: string;
  code: string;
  message: string;
  timestamp: string;
  path: string;
}

export interface TransferChunkManifest {
  version: 1;
  transferId: string;
  totalSizeBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  sha256Expected: string | null;
  completedBitmapBase64: string;
  updatedAt: string;
}

export const SOCKET_EVENTS = {
  DEVICE_HEARTBEAT: 'v1:device:heartbeat',
  DEVICES_UPDATED: 'v1:devices:updated',
  SIGNAL_OFFER: 'v1:signal:offer',
  SIGNAL_ANSWER: 'v1:signal:answer',
  SIGNAL_ICE: 'v1:signal:ice',
  TRANSFER_INCOMING: 'v1:transfer:incoming',
  TRANSFER_STATE: 'v1:transfer:state',
  TRANSFER_PROGRESS: 'v1:transfer:progress',
  TRANSFER_FALLBACK: 'v1:transfer:fallback',
  NOTIFICATION_NEW: 'v1:notification:new',
} as const;

