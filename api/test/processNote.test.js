import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNoteProcessor } from '../src/handlers/processNote.js';

const USER = '11111111-1111-4111-8111-111111111111';
const NOTE = '22222222-2222-4222-8222-222222222222';
const event = { Records: [{ s3: { bucket: { name: 'notes' }, object: { key: `uploads/${USER}/${NOTE}/week1.pdf` } } }] };

async function onePagePdf() {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  return Buffer.from(await pdf.save());
}

let updates;
let store;

beforeEach(() => {
  updates = [];
  store = {
    updateNote: vi.fn(async (userId, noteId, fields) => {
      updates.push(fields);
      return { id: noteId, ...fields };
    }),
  };
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('process-note', () => {
  it('marks the note as processing, then records its metadata', async () => {
    const bytes = await onePagePdf();
    const read = vi.fn(async () => ({ bytes, contentType: 'application/pdf' }));
    await createNoteProcessor({ getStore: () => store, read })(event);

    expect(read).toHaveBeenCalledWith({ bucket: 'notes', key: `uploads/${USER}/${NOTE}/week1.pdf` });
    expect(updates.map((u) => u.status)).toEqual(['processing', 'processed']);
    expect(updates[1]).toMatchObject({ pageCount: 1, sizeBytes: bytes.length, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
  });

  it('marks a file it cannot parse as failed', async () => {
    const read = async () => ({ bytes: Buffer.from('not a pdf'), contentType: 'application/pdf' });
    await createNoteProcessor({ getStore: () => store, read })(event);
    expect(updates.map((u) => u.status)).toEqual(['processing', 'failed']);
  });

  it('skips a note that was deleted before processing started', async () => {
    store.updateNote = vi.fn(async () => null);
    const read = vi.fn();
    await createNoteProcessor({ getStore: () => store, read })(event);
    expect(read).not.toHaveBeenCalled();
  });

  it('ignores keys outside the upload layout', async () => {
    const read = vi.fn();
    const stray = { Records: [{ s3: { bucket: { name: 'notes' }, object: { key: 'other/file.pdf' } } }] };
    await createNoteProcessor({ getStore: () => store, read })(stray);
    expect(store.updateNote).not.toHaveBeenCalled();
  });
});
