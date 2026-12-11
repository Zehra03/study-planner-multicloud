export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_CONTENT_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg']);

const TURKISH_CHARS = { ı: 'i', İ: 'I', ş: 's', Ş: 'S', ğ: 'g', Ğ: 'G', ç: 'c', Ç: 'C', ö: 'o', Ö: 'O', ü: 'u', Ü: 'U' };

/**
 * Reduces a user-supplied file name to [A-Za-z0-9._-], so the S3 key never
 * needs escaping and cannot contain path segments.
 */
export function sanitizeFileName(name) {
  const base = String(name ?? '').split(/[\\/]/).pop();
  const ascii = base
    .replace(/[ıİşŞğĞçÇöÖüÜ]/g, (ch) => TURKISH_CHARS[ch])
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '');
  const cleaned = ascii
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+/, '');
  return cleaned.slice(-100) || 'file';
}

export function buildUploadKey(userId, noteId, fileName) {
  return `uploads/${userId}/${noteId}/${fileName}`;
}

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const UPLOAD_KEY = new RegExp(`^uploads/(${UUID})/(${UUID})/([A-Za-z0-9._-]+)$`);

/** Splits an upload key back into its parts; null if it is not one of ours. */
export function parseUploadKey(key) {
  const m = UPLOAD_KEY.exec(key);
  return m ? { userId: m[1], noteId: m[2], fileName: m[3] } : null;
}

/** S3 event notifications URL-encode object keys and turn spaces into '+'. */
export function decodeS3Key(rawKey) {
  return decodeURIComponent(String(rawKey).replace(/\+/g, ' '));
}
