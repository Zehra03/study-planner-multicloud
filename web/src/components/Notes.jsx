import { useCallback, useEffect, useRef, useState } from 'react';
import { track } from '../analytics.js';
import { api } from '../api.js';

const FILE_TYPES = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPEG' };
const MAX_BYTES = 10 * 1024 * 1024;
const POLL_MS = 3000;
const POLL_WINDOW_MS = 2 * 60 * 1000;

const STATUS_LABELS = { uploading: 'Processing…', processed: 'Processed', failed: 'Failed' };

function formatSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Notes() {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [course, setCourse] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef(null);

  const load = useCallback(async () => {
    try {
      setNotes(await api.listNotes());
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // The S3-triggered Lambda updates a note in Cosmos DB a moment after the
  // upload; poll until it is done (for at most two minutes per note).
  const waiting = notes.some(
    (n) => n.status === 'uploading' && Date.now() - Date.parse(n.createdAt) < POLL_WINDOW_MS,
  );
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, load]);

  async function upload(e) {
    e.preventDefault();
    if (!file) return;
    if (!FILE_TYPES[file.type]) {
      setError('Only PDF, PNG and JPEG files can be uploaded.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('The file is larger than 10 MB.');
      return;
    }

    setUploading(true);
    setError('');
    try {
      const { upload: presigned } = await api.createNote({
        fileName: file.name,
        contentType: file.type,
        size: file.size,
        course,
      });
      await api.uploadToS3(presigned, file);
      track('upload_note', { file_type: FILE_TYPES[file.type], size_kb: Math.round(file.size / 1024) });

      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function download(note) {
    try {
      const { url } = await api.noteDownloadUrl(note.id);
      window.location.assign(url);
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeNote(note) {
    if (!window.confirm(`Delete "${note.fileName}"?`)) return;
    try {
      await api.deleteNote(note.id);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="card">
      <h2>Lecture notes</h2>

      <form className="stack-form" onSubmit={upload}>
        <div className="row">
          <input placeholder="Course, e.g. CSE415" value={course} maxLength={100} onChange={(e) => setCourse(e.target.value)} />
        </div>
        <div className="row">
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            aria-label="Note file"
          />
          <button type="submit" className="primary" disabled={!file || uploading}>
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </div>
      </form>
      <p className="hint">
        PDF, PNG or JPEG, up to 10 MB. The file goes straight to a private S3 bucket; a function then reads it and
        records its size and page count.
      </p>

      {error && <p className="error">{error}</p>}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : notes.length === 0 ? (
        <p className="muted">No notes yet. Upload a lecture PDF to try it.</p>
      ) : (
        <ul className="list">
          {notes.map((note) => (
            <li key={note.id}>
              <div className="note-main">
                <span className="title">{note.fileName}</span>
                <div className="meta">
                  {note.course && <span className="badge">{note.course}</span>}
                  <span className={`status ${note.status}`}>{STATUS_LABELS[note.status] ?? note.status}</span>
                  <span>{formatSize(note.sizeBytes)}</span>
                  {note.pageCount != null && (
                    <span>
                      {note.pageCount} page{note.pageCount === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="ghost"
                  disabled={note.status !== 'processed'}
                  onClick={() => download(note)}
                >
                  Download
                </button>
                <button type="button" className="icon" title="Delete note" onClick={() => removeNote(note)}>
                  ✕
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
