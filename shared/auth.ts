import { DeviceStatus, DeviceType, UserRole } from './enums';

export interface AuthUserDto {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
}

export interface DeviceDto {
  id: string;
  userId: string | null;
  deviceFingerprint: string;
  name: string;
  deviceType: DeviceType;
  osName: string | null;
  browserName: string | null;
  lastIp: string | null;
  isTrusted: boolean;
  isBlocked: boolean;
  autoAcceptFromTrusted: boolean;
  status: DeviceStatus;
  lastSeenAt: string;
  createdAt: string;
}

export interface AuthBootstrapStatusResponse {
  needsAdminSetup: boolean;
  guestAccessEnabled: boolean;
}

export interface DeviceClientMeta {
  deviceFingerprint: string;
  deviceName: string;
  deviceType: DeviceType;
  osName?: string;
  browserName?: string;
}

export interface SetupAdminRequest extends DeviceClientMeta {
  username: string;
  displayName: string;
  password: string;
}

export interface LoginRequest extends DeviceClientMeta {
  username: string;
  password: string;
}

export interface JoinRequest extends DeviceClientMeta {
  pin?: string;
  qrToken?: string;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  user: AuthUserDto;
  device: DeviceDto;
}

export interface AuthMeResponse {
  sessionId: string;
  expiresAt: string;
  user: AuthUserDto;
  device: DeviceDto;
}

export interface RegisterDeviceRequest {
  deviceFingerprint: string;
  name: string;
  deviceType: DeviceType;
  osName?: string;
  browserName?: string;
}

export interface UpdateDeviceRequest {
  name?: string;
  isTrusted?: boolean;
  isBlocked?: boolean;
  autoAcceptFromTrusted?: boolean;
}

export interface DeviceHeartbeatResponse {
  deviceId: string;
  status: DeviceStatus;
  lastSeenAt: string;
}

