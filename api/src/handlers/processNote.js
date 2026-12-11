import { createHash } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { decodeS3Key, parseUploadKey } from '../lib/files.js';
import { readObject } from '../lib/s3.js';
import { getDefaultStore } from '../lib/store.js';

/**
 * Triggered by S3 ObjectCreated events under uploads/. Marks the note as
 * processing, reads the new file, extracts its metadata and marks the note as
 * processed in Firestore (GCP), so the app shows the real progress.
 *
 * A file that cannot be read or parsed marks the note as failed. A Firestore
 * error is rethrown so that Lambda retries the event (updates are idempotent).
 */
export function createNoteProcessor({ getStore = getDefaultStore, read = readObject } = {}) {
  return async function processNotes(event) {
    const store = getStore();

    for (const record of event.Records ?? []) {
      const bucket = record.s3.bucket.name;
      const key = decodeS3Key(record.s3.object.key);
      const parsed = parseUploadKey(key);
      if (!parsed) {
        console.warn(JSON.stringify({ msg: 'skipping unexpected key', key }));
        continue;
      }
      const { userId, noteId } = parsed;

      if (!(await store.updateNote(userId, noteId, { status: 'processing' }))) {
        console.warn(JSON.stringify({ msg: 'note was deleted before processing started', noteId }));
        continue;
      }

      let metadata;
      try {
        metadata = await extractMetadata(await read({ bucket, key }));
      } catch (err) {
        console.error(JSON.stringify({ msg: 'note processing failed', noteId, error: err.message }));
        await store.updateNote(userId, noteId, { status: 'failed', error: String(err.message).slice(0, 200) });
        continue;
      }

      const note = await store.updateNote(userId, noteId, {
        status: 'processed',
        ...metadata,
        processedAt: new Date().toISOString(),
      });
      if (note) {
        console.log(JSON.stringify({ msg: 'note processed', noteId, ...metadata }));
      } else {
        console.warn(JSON.stringify({ msg: 'note was deleted before processing finished', noteId }));
      }
    }
  };
}

export const handler = createNoteProcessor();

export async function extractMetadata({ bytes, contentType }) {
  const metadata = {
    sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    pageCount: null,
  };
  if (contentType === 'application/pdf') {
    const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    metadata.pageCount = pdf.getPageCount();
  }
  return metadata;
}
