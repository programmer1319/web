import { QuotaScope, UserRole } from './enums';

export interface AdminFilePolicyDto {
  allowedMimeTypes: string[];
  blockedExtensions: string[];
  maxFileSizeBytes: number | null;
}

export interface AdminQuotaDto {
  id: string | null;
  scope: QuotaScope;
  role: UserRole | null;
  maxStorageBytes: number;
  maxFileSizeBytes: number;
}

export interface AdminRateLimitDto {
  limit: number;
  ttlMs: number;
}

export interface AdminSettingsResponse {
  guestAccessEnabled: boolean;
  filePolicy: AdminFilePolicyDto;
  quotas: AdminQuotaDto[];
  rateLimit: AdminRateLimitDto;
  updatedAt: string | null;
}

export interface UpdateAdminFilePolicyRequest {
  allowedMimeTypes?: string[];
  blockedExtensions?: string[];
  maxFileSizeBytes?: number | null;
}

export interface UpdateAdminQuotaRequest {
  scope: QuotaScope;
  role?: UserRole | null;
  maxStorageBytes: number;
  maxFileSizeBytes: number;
}

export interface UpdateAdminSettingsRequest {
  guestAccessEnabled?: boolean;
  filePolicy?: UpdateAdminFilePolicyRequest;
  quotas?: UpdateAdminQuotaRequest[];
}

export interface AdminDashboardResponse {
  generatedAt: string;
  uptimeSeconds: number;
  version: string;
  devices: {
    total: number;
    online: number;
    offline: number;
    blocked: number;
    trusted: number;
  };
  users: {
    total: number;
    admins: number;
    regularUsers: number;
    guests: number;
  };
  transfers: {
    total: number;
    active: number;
    queued: number;
    paused: number;
    completed: number;
    failed: number;
    cancelled: number;
  };
  storage: {
    publicBytes: number;
    privateBytes: number;
    incompleteBytes: number;
    temporaryBytes: number;
    manifestsBytes: number;
    trackedPublicFiles: number;
    trackedPrivateFiles: number;
    disk: {
      totalBytes: number;
      freeBytes: number;
      availableBytes: number;
    } | null;
  };
}

export interface AdminAuditLogDto {
  id: string;
  actorUserId: string | null;
  actorUserName: string | null;
  actorDeviceId: string | null;
  actorDeviceName: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  ipAddress: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface AdminAuditLogsResponse {
  items: AdminAuditLogDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

