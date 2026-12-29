export const DIRECT_SIGNAL_VERSION = 1 as const;
export const DIRECT_QR_PREFIX = 'LS1:';
export const DIRECT_SIGNAL_TTL_MS = 10 * 60 * 1000;
export const DIRECT_SIGNAL_MAX_TTL_MS = 24 * 60 * 60 * 1000;
export const DIRECT_SIGNAL_MAX_FUTURE_SKEW_MS = 2 * 60 * 1000;
export const DIRECT_SIGNAL_MAX_LENGTH = 24_000;
export const DIRECT_SDP_MAX_LENGTH = 20_000;
export const DIRECT_DEVICE_NAME_MAX_LENGTH = 48;
export const DIRECT_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export type DirectSignalErrorCode =
  | 'malformed'
  | 'unsupported_version'
  | 'invalid_field'
  | 'expired'
  | 'too_large';

export class DirectSignalError extends Error {
  constructor(
    readonly code: DirectSignalErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DirectSignalError';
  }
}

export interface DirectOfferSignal {
  v: typeof DIRECT_SIGNAL_VERSION;
  k: 'offer';
  sid: string;
  sdp: string;
  name?: string;
  iat: number;
  exp: number;
}

export interface DirectAnswerSignal {
  v: typeof DIRECT_SIGNAL_VERSION;
  k: 'answer';
  sid: string;
  sdp: string;
  iat: number;
  exp: number;
}

export type DirectSignalPayload = DirectOfferSignal | DirectAnswerSignal;

export function sanitizeDirectDeviceName(raw: string | null | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, DIRECT_DEVICE_NAME_MAX_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

export function createDirectOfferSignal(input: {
  sid: string;
  sdp: string;
  name?: string;
  now?: number;
  ttlMs?: number;
}): DirectOfferSignal {
  const iat = input.now ?? Date.now();
  const ttlMs = input.ttlMs ?? DIRECT_SIGNAL_TTL_MS;
  const name = sanitizeDirectDeviceName(input.name);
  return {
    v: DIRECT_SIGNAL_VERSION,
    k: 'offer',
    sid: input.sid,
    sdp: input.sdp,
    ...(name ? { name } : {}),
    iat,
    exp: iat + ttlMs,
  };
}

export function createDirectAnswerSignal(input: {
  sid: string;
  sdp: string;
  now?: number;
  ttlMs?: number;
}): DirectAnswerSignal {
  const iat = input.now ?? Date.now();
  const ttlMs = input.ttlMs ?? DIRECT_SIGNAL_TTL_MS;
  return {
    v: DIRECT_SIGNAL_VERSION,
    k: 'answer',
    sid: input.sid,
    sdp: input.sdp,
    iat,
    exp: iat + ttlMs,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateSdp(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new DirectSignalError('invalid_field', 'LocalShare QR code is missing session data.');
  }
  if (raw.length > DIRECT_SDP_MAX_LENGTH) {
    throw new DirectSignalError('too_large', 'LocalShare QR code is too large to process.');
  }
  if (!raw.startsWith('v=0') || !raw.includes('m=application')) {
    throw new DirectSignalError('invalid_field', 'LocalShare QR code contains invalid session data.');
  }
  return raw;
}

function validateTimestamp(raw: unknown, field: string): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    throw new DirectSignalError('invalid_field', `LocalShare QR code has an invalid ${field}.`);
  }
  return raw;
}

export function validateDirectSignal(
  payload: unknown,
  nowMs: number = Date.now(),
): DirectSignalPayload {
  if (!isRecord(payload)) {
    throw new DirectSignalError('malformed', 'That QR code is not a LocalShare code.');
  }
  if (payload['v'] !== DIRECT_SIGNAL_VERSION) {
    throw new DirectSignalError(
      'unsupported_version',
      'This LocalShare QR code was created by an unsupported app version.',
    );
  }
  const kind = payload['k'];
  if (kind !== 'offer' && kind !== 'answer') {
    throw new DirectSignalError('malformed', 'That QR code is not a LocalShare handshake code.');
  }
  const sid = payload['sid'];
  if (typeof sid !== 'string' || !DIRECT_SESSION_ID_PATTERN.test(sid)) {
    throw new DirectSignalError('invalid_field', 'LocalShare QR code has an invalid session id.');
  }
  const sdp = validateSdp(payload['sdp']);
  const iat = validateTimestamp(payload['iat'], 'start time');
  const exp = validateTimestamp(payload['exp'], 'expiry');
  if (exp <= iat || exp - iat > DIRECT_SIGNAL_MAX_TTL_MS) {
    throw new DirectSignalError('invalid_field', 'LocalShare QR code has an invalid validity window.');
  }
  if (iat > nowMs + DIRECT_SIGNAL_MAX_FUTURE_SKEW_MS) {
    throw new DirectSignalError('invalid_field', 'LocalShare QR code has a future start time.');
  }
  if (nowMs > exp) {
    throw new DirectSignalError('expired', 'This QR code has expired. Generate a fresh code and try again.');
  }

  if (kind === 'offer') {
    if (payload['name'] !== undefined && typeof payload['name'] !== 'string') {
      throw new DirectSignalError('invalid_field', 'LocalShare QR code has an invalid device name.');
    }
    const name = sanitizeDirectDeviceName(payload['name'] as string | undefined);
    return {
      v: DIRECT_SIGNAL_VERSION,
      k: 'offer',
      sid,
      sdp,
      ...(name ? { name } : {}),
      iat,
      exp,
    };
  }

  return {
    v: DIRECT_SIGNAL_VERSION,
    k: 'answer',
    sid,
    sdp,
    iat,
    exp,
  };
}

export function encodeDirectSignal(payload: DirectSignalPayload): string {
  const referenceTime = Number.isFinite(payload.iat) ? payload.iat : Date.now();
  const validated = validateDirectSignal(payload, referenceTime);
  const encoded = `${DIRECT_QR_PREFIX}${JSON.stringify(validated)}`;
  if (encoded.length > DIRECT_SIGNAL_MAX_LENGTH) {
    throw new DirectSignalError('too_large', 'LocalShare QR code is too large.');
  }
  return encoded;
}

export function decodeDirectSignal(raw: string, nowMs: number = Date.now()): DirectSignalPayload {
  if (typeof raw !== 'string') {
    throw new DirectSignalError('malformed', 'That QR code is not a LocalShare code.');
  }
  const trimmed = raw.trim();
  if (trimmed.length > DIRECT_SIGNAL_MAX_LENGTH) {
    throw new DirectSignalError('too_large', 'LocalShare QR code is too large to process.');
  }
  if (!trimmed.startsWith(DIRECT_QR_PREFIX)) {
    throw new DirectSignalError('malformed', 'That QR code is not a LocalShare code.');
  }
  const json = trimmed.slice(DIRECT_QR_PREFIX.length);
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new DirectSignalError('malformed', 'LocalShare QR code could not be read. Please try again.');
  }
  return validateDirectSignal(parsed, nowMs);
}

