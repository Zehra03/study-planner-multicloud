import { createHash } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { decodeS3Key, parseUploadKey } from '../lib/files.js';
import { readObject } from '../lib/s3.js';
import { getDefaultStore } from '../lib/store.js';

/**
 * Triggered by S3 ObjectCreated events under uploads/. Reads the new file,
 * extracts its metadata and marks the note as processed in Firestore (GCP).
 *
 * A file that cannot be read or parsed marks the note as failed. A Firestore
 * error is rethrown so that Lambda retries the event (updates are idempotent).
 */
export const handler = async (event) => {
  const store = getDefaultStore();

  for (const record of event.Records ?? []) {
    const bucket = record.s3.bucket.name;
    const key = decodeS3Key(record.s3.object.key);
    const parsed = parseUploadKey(key);
    if (!parsed) {
      console.warn(JSON.stringify({ msg: 'skipping unexpected key', key }));
      continue;
    }
    const { userId, noteId } = parsed;

    let metadata;
    try {
      metadata = await extractMetadata(await readObject({ bucket, key }));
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
