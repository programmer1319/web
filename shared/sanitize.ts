const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\x00-\x1F]/g;
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

/**
 * Sanitizes a user-supplied filename for safe display and Content-Disposition headers.
 * Never use the returned value directly as a filesystem path; always store files under opaque IDs.
 */
export function sanitizeFilename(rawName: string, fallback = 'unnamed-file'): string {
  const base = rawName.split(/[\\/]/).pop() ?? '';
  let cleaned = base
    .replace(INVALID_FILENAME_CHARS, '_')
    .replace(/\.\.+/g, '.')
    .trim()
    .replace(/^\.+/, '')
    .replace(/\.+$/, '');

  if (!cleaned || WINDOWS_RESERVED_NAMES.test(cleaned)) {
    cleaned = fallback;
  }

  if (cleaned.length > 200) {
    const extIdx = cleaned.lastIndexOf('.');
    if (extIdx > 0 && cleaned.length - extIdx <= 20) {
      const ext = cleaned.slice(extIdx);
      cleaned = cleaned.slice(0, 200 - ext.length) + ext;
    } else {
      cleaned = cleaned.slice(0, 200);
    }
  }

  return cleaned;
}

