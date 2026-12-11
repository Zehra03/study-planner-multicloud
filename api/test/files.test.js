import { describe, expect, it } from 'vitest';
import { buildUploadKey, decodeS3Key, parseUploadKey, sanitizeFileName } from '../src/lib/files.js';

const userId = '33333333-3333-3333-3333-333333333333';
const noteId = '44444444-4444-4444-4444-444444444444';

describe('sanitizeFileName', () => {
  it('keeps safe names unchanged', () => {
    expect(sanitizeFileName('lecture-01_notes.pdf')).toBe('lecture-01_notes.pdf');
  });

  it('transliterates Turkish characters and replaces spaces', () => {
    expect(sanitizeFileName('Bulut Bilişim ödev çözümü.pdf')).toBe('Bulut_Bilisim_odev_cozumu.pdf');
  });

  it('drops directory parts so keys cannot escape their prefix', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('C:\\Users\\x\\week 3.pdf')).toBe('week_3.pdf');
  });

  it('never returns an empty name', () => {
    expect(sanitizeFileName('')).toBe('file');
    expect(sanitizeFileName('...')).toBe('file');
  });
});

describe('upload keys', () => {
  it('round-trips through build and parse', () => {
    const key = buildUploadKey(userId, noteId, 'week_3.pdf');
    expect(parseUploadKey(key)).toEqual({ userId, noteId, fileName: 'week_3.pdf' });
  });

  it('ignores keys outside the uploads layout', () => {
    expect(parseUploadKey('other/file.pdf')).toBeNull();
    expect(parseUploadKey(`uploads/${userId}/not-a-uuid/file.pdf`)).toBeNull();
  });

  it('decodes keys the way S3 event notifications encode them', () => {
    expect(decodeS3Key('uploads/a/b/my+file%28v2%29.pdf')).toBe('uploads/a/b/my file(v2).pdf');
  });
});
