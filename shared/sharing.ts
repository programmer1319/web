import {
  FileCategory,
  FileScope,
  RecipientStatus,
  TransferMode,
  TransferStatus,
} from './enums';

export type PreviewKind = 'image' | 'pdf' | 'audio' | 'video' | 'text' | 'none';

export interface FolderDto {
  id: string;
  name: string;
  scope: FileScope;
  parentId: string | null;
  ownerUserId: string | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FolderBreadcrumbDto {
  id: string;
  name: string;
}

export interface StorageQuotaSummaryDto {
  usedBytes: number;
  maxStorageBytes: number | null;
  maxFileSizeBytes: number | null;
  remainingBytes: number | null;
}

export interface PublicFileDto {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  category: FileCategory;
  scope: FileScope;
  folderId: string | null;
  ownerUserId: string | null;
  uploadedByDeviceId: string | null;
  uploadedByName: string | null;
  previewKind: PreviewKind;
  deduplicated?: boolean;
  createdAt: string;
}

export interface PublicFileListResponse {
  items: PublicFileDto[];
  folders: FolderDto[];
  breadcrumbs: FolderBreadcrumbDto[];
  currentFolderId: string | null;
  total: number;
  totalBytes: number;
  page: number;
  pageSize: number;
  quota: StorageQuotaSummaryDto;
}

export interface CreateFolderRequest {
  name: string;
  parentId?: string | null;
}

export interface UpdateFolderRequest {
  name?: string;
  parentId?: string | null;
}

export interface UpdatePublicFileRequest {
  originalName?: string;
  folderId?: string | null;
  category?: FileCategory;
}

export interface ZipDownloadRequest {
  fileIds?: string[];
  folderIds?: string[];
  archiveName?: string;
}

export function inferPreviewKind(mimeType: string, fileName: string): PreviewKind {
  const mime = (mimeType || '').toLowerCase();
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  // Never preview SVG or HTML inline (XSS / script execution risk)
  if (
    mime === 'image/svg+xml' ||
    ext === 'svg' ||
    mime === 'text/html' ||
    ext === 'html' ||
    ext === 'htm' ||
    ext === 'xhtml'
  ) {
    return 'none';
  }

  if (
    ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp', 'image/avif'].includes(mime) ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'].includes(ext)
  ) {
    return 'image';
  }

  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }

  if (
    ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/flac'].includes(mime) ||
    ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus'].includes(ext)
  ) {
    return 'audio';
  }

  if (
    ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'].includes(mime) ||
    ['mp4', 'webm', 'ogv', 'm4v'].includes(ext)
  ) {
    return 'video';
  }

  if (
    mime === 'text/plain' ||
    mime === 'text/markdown' ||
    mime === 'text/csv' ||
    mime === 'application/json' ||
    ['txt', 'md', 'csv', 'json', 'log', 'yaml', 'yml', 'ini', 'toml', 'ts', 'js', 'css', 'sql', 'sh', 'ps1'].includes(ext)
  ) {
    return 'text';
  }

  return 'none';
}

export interface TransferRecipientDto {
  id: string;
  recipientDeviceId: string;
  recipientDeviceName: string;
  status: RecipientStatus;
  bytesReceived: number;
  acceptedAt: string | null;
  completedAt: string | null;
}

export interface TransferDto {
  id: string;
  senderDeviceId: string;
  senderDeviceName: string;
  fileName: string;
  mimeType: string;
  totalSizeBytes: number;
  sha256Expected: string | null;
  chunkSizeBytes: number;
  totalChunks: number;
  completedChunksCount: number;
  mode: TransferMode;
  status: TransferStatus;
  hasPayloadReady: boolean;
  errorMessage: string | null;
  expiresAt: string;
  createdAt: string;
  completedAt: string | null;
  direction: 'outgoing' | 'incoming';
  recipients: TransferRecipientDto[];
}

export interface CreateTransferRequest {
  recipientDeviceIds: string[];
  fileName: string;
  mimeType: string;
  totalSizeBytes: number;
  sha256Expected?: string;
  chunkSizeBytes?: number;
}

export function inferFileCategory(mimeType: string, fileName: string): FileCategory {
  const mime = (mimeType || '').toLowerCase();
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'heic'].includes(ext)) {
    return FileCategory.IMAGES;
  }
  if (mime.startsWith('video/') || ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v'].includes(ext)) {
    return FileCategory.VIDEOS;
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'opus'].includes(ext)) {
    return FileCategory.AUDIO;
  }
  if (
    ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz'].includes(ext) ||
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('compressed')
  ) {
    return FileCategory.ARCHIVES;
  }
  if (['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'appimage', 'apk', 'iso'].includes(ext)) {
    return FileCategory.SOFTWARE;
  }
  if (
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'json', 'xml', 'rtf', 'odt'].includes(ext)
  ) {
    return FileCategory.DOCUMENTS;
  }

  return FileCategory.OTHER;
}

