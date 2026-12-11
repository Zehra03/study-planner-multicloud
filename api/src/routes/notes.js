import { randomUUID } from 'node:crypto';
import { ALLOWED_CONTENT_TYPES, MAX_UPLOAD_BYTES, buildUploadKey, sanitizeFileName } from '../lib/files.js';
import { HttpError, json, noContent } from '../lib/http.js';
import { deleteObject, presignDownload, presignUpload } from '../lib/s3.js';

const bucket = () => process.env.NOTES_BUCKET;

export function validateNoteInput(body) {
  const contentType = body?.contentType;
  if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
    throw new HttpError(400, 'Only PDF, PNG and JPEG files can be uploaded');
  }
  const size = body?.size;
  if (!Number.isInteger(size) || size < 1 || size > MAX_UPLOAD_BYTES) {
    throw new HttpError(400, 'The file must be between 1 byte and 10 MB');
  }
  const course = typeof body?.course === 'string' ? body.course.trim() : '';
  if (course.length > 100) throw new HttpError(400, 'course must be at most 100 characters');

  return { contentType, size, course, fileName: sanitizeFileName(body?.fileName) };
}

/** The S3 key stays internal; clients address notes by id. */
export function toNoteDto({ s3Key, ...note }) {
  return note;
}

async function readOwnNote(store, userId, id) {
  const note = await store.getNote(userId, id);
  if (!note) throw new HttpError(404, 'Note not found');
  return note;
}

export async function listNotes({ user, store }) {
  const notes = await store.listNotes(user.userId);
  notes.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return json(200, notes.map(toNoteDto));
}

/** Creates the note record, then returns a presigned POST for the browser upload. */
export async function createNote({ user, store, body }) {
  const input = validateNoteInput(body);
  const id = randomUUID();
  const note = await store.createNote(user.userId, {
    id,
    fileName: input.fileName,
    course: input.course,
    contentType: input.contentType,
    sizeBytes: input.size,
    s3Key: buildUploadKey(user.userId, id, input.fileName),
    status: 'uploading',
    createdAt: new Date().toISOString(),
  });

  const upload = await presignUpload({ bucket: bucket(), key: note.s3Key, contentType: note.contentType });
  return json(201, { note: toNoteDto(note), upload });
}

export async function downloadNote({ user, store, params: [id] }) {
  const note = await readOwnNote(store, user.userId, id);
  if (note.status !== 'processed') throw new HttpError(409, 'The note is not ready yet');

  const url = await presignDownload({ bucket: bucket(), key: note.s3Key, fileName: note.fileName });
  return json(200, { url });
}

export async function deleteNote({ user, store, params: [id] }) {
  const note = await readOwnNote(store, user.userId, id);
  await deleteObject({ bucket: bucket(), key: note.s3Key });
  await store.deleteNote(user.userId, id);
  return noContent();
}
