import { useQueryClient, useMutation } from '@tanstack/react-query';
import { useId, useRef, useState, type DragEvent } from 'react';
import { Icon } from '../../components/brand/Icon';
import { Button, IconButton } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { EmptyState, ErrorState, SkeletonRows } from '../../components/ui/Feedback';
import { SelectField, TextField } from '../../components/ui/Field';
import { PageHeader, Sheet } from '../../components/ui/Page';
import { useToast } from '../../components/ui/Toast';
import { useI18n, type MessageKey, type Vars } from '../../i18n';
import { track } from '../../lib/analytics';
import { api, uploadToS3 } from '../../lib/api';
import { errorKey } from '../../lib/errors';
import { isNotePending, qk, useNotes } from '../../lib/queries';
import type { Note } from '../../lib/types';
import { useNow } from '../../lib/useNow';
import { courseList } from '../shared/options';
import './materials.css';

const FILE_TYPES: Record<string, string> = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPEG' };
const MAX_BYTES = 10 * 1024 * 1024;
const ALL = '__all__';
const NONE = '__none__';

interface Upload {
  key: string;
  name: string;
  state: 'queued' | 'uploading' | 'uploaded' | 'failed';
  pct: number;
  noteId?: string;
  error?: MessageKey;
}

type Status = { key: MessageKey; vars?: Vars; tone: 'busy' | 'ok' | 'error' | 'idle' };

/** What to show for a note: the server's status, refined by this tab's upload. */
function statusOf(note: Note, upload: Upload | undefined, now: number): Status {
  switch (note.status) {
    case 'processed':
      return { key: 'materials.status.processed', tone: 'ok' };
    case 'failed':
      return { key: 'materials.status.failed', tone: 'error' };
    case 'processing':
      return isNotePending(note, now) ? { key: 'materials.status.processing', tone: 'busy' } : { key: 'materials.status.stalled', tone: 'error' };
    default:
      if (upload?.state === 'uploading') return { key: 'materials.status.uploading', vars: { pct: upload.pct }, tone: 'busy' };
      if (upload?.state === 'failed') return { key: 'materials.status.failed', tone: 'error' };
      return isNotePending(note, now) ? { key: 'materials.status.uploaded', tone: 'busy' } : { key: 'materials.status.stalled', tone: 'error' };
  }
}

function useFormatSize() {
  const { intl } = useI18n();
  return (bytes: number) => {
    const fmt = new Intl.NumberFormat(intl, { maximumFractionDigits: 1 });
    if (bytes < 1024 * 1024) return `${fmt.format(Math.max(1, Math.round(bytes / 1024)))} KB`;
    return `${fmt.format(bytes / (1024 * 1024))} MB`;
  };
}

export function Materials() {
  const { t, intl } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const now = useNow();
  const notes = useNotes();
  const formatSize = useFormatSize();
  const input = useRef<HTMLInputElement>(null);
  const coursesId = useId();

  const [course, setCourse] = useState('');
  const [queue, setQueue] = useState<Upload[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [filter, setFilter] = useState(ALL);
  const [deleting, setDeleting] = useState<Note | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => api.notes.remove(id),
    onSuccess: () => toast.success(t('common.deleted')),
    onError: (error) => toast.error(t(errorKey(error))),
    onSettled: () => client.invalidateQueries({ queryKey: qk.notes }),
  });

  const patch = (key: string, change: Partial<Upload>) =>
    setQueue((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)));

  async function uploadAll(files: File[]) {
    if (files.length === 0) return;
    const jobs = files.map((file) => ({ file, key: crypto.randomUUID() }));
    setQueue((list) => [...jobs.map(({ file, key }) => ({ key, name: file.name, state: 'queued' as const, pct: 0 })), ...list]);
    const forCourse = course.trim();
    let uploaded = 0;

    // One file at a time keeps the progress honest and the bandwidth calm.
    for (const { file, key } of jobs) {
      if (!FILE_TYPES[file.type]) {
        patch(key, { state: 'failed', error: 'errors.fileType' });
        continue;
      }
      if (file.size > MAX_BYTES || file.size === 0) {
        patch(key, { state: 'failed', error: 'errors.fileSize' });
        continue;
      }
      try {
        patch(key, { state: 'uploading', pct: 0 });
        const { note, upload } = await api.notes.create({ fileName: file.name, contentType: file.type, size: file.size, course: forCourse });
        patch(key, { noteId: note.id });
        void client.invalidateQueries({ queryKey: qk.notes });
        let last = -1;
        await uploadToS3(upload, file, (fraction) => {
          const pct = Math.floor(fraction * 100);
          if (pct !== last) {
            last = pct;
            patch(key, { pct });
          }
        });
        patch(key, { state: 'uploaded', pct: 100 });
        track('material_uploaded', { file_type: FILE_TYPES[file.type], size_kb: Math.round(file.size / 1024) });
        uploaded += 1;
      } catch (error) {
        patch(key, { state: 'failed', error: errorKey(error) === 'errors.server' ? 'errors.upload' : errorKey(error) });
      } finally {
        void client.invalidateQueries({ queryKey: qk.notes });
      }
    }
    if (uploaded > 0) toast.success(t('materials.uploadedToast', { count: uploaded }));
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragOver(false);
    void uploadAll([...event.dataTransfer.files]);
  }

  async function download(note: Note) {
    try {
      const { url } = await api.notes.downloadUrl(note.id);
      window.location.assign(url);
    } catch (error) {
      toast.error(t(errorKey(error)));
    }
  }

  const all = notes.data ?? [];
  const courses = courseList(all);
  const shown = all.filter((note) => filter === ALL || (filter === NONE ? !note.course : note.course === filter));
  const byNoteId = new Map(queue.filter((u) => u.noteId).map((u) => [u.noteId!, u]));
  const finished = queue.filter((u) => u.state === 'uploaded' || u.state === 'failed');

  return (
    <div className="page materials">
      <PageHeader eyebrow={t('nav.groups.resources')} title={t('materials.title')} lead={t('materials.lead')} flow="none" />

      <div className="materials__upload">
        <div
          className={`dropzone ${dragOver ? 'is-over' : ''}`}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes('Files')) return;
            event.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
        >
          <Icon name="upload" size={28} />
          <p className="dropzone__title">{t('materials.drop')}</p>
          <Button variant="secondary" onClick={() => input.current?.click()}>
            {t('materials.choose')}
          </Button>
          <p className="dropzone__hint">{t('materials.dropHint')}</p>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              void uploadAll(files);
            }}
          />
        </div>
        <div className="materials__side">
          <TextField
            label={t('materials.course')}
            optional
            hint={t('materials.courseHint')}
            placeholder={t('materials.coursePlaceholder')}
            value={course}
            maxLength={100}
            list={coursesId}
            onChange={(event) => setCourse(event.target.value)}
          />
          <datalist id={coursesId}>
            {courses.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <p className="materials__how">
            <Icon name="shield" size={16} />
            {t('materials.how')}
          </p>
        </div>
      </div>

      {queue.length > 0 && (
        <Sheet
          title={t('materials.queue')}
          actions={
            finished.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setQueue((list) => list.filter((u) => !finished.includes(u)))}>
                {t('materials.clearDone')}
              </Button>
            )
          }
          flush
        >
          <ul className="ruled">
            {queue.map((u) => {
              const note = u.noteId ? all.find((n) => n.id === u.noteId) : undefined;
              const status: Status = note
                ? statusOf(note, u, now)
                : u.state === 'failed'
                  ? { key: 'materials.status.failed', tone: 'error' }
                  : u.state === 'uploading'
                    ? { key: 'materials.status.uploading', vars: { pct: u.pct }, tone: 'busy' }
                    : { key: 'materials.status.queued', tone: 'idle' };
              return (
                <li key={u.key} className="upload">
                  <div className="ruled__main">
                    <span className="upload__name">{u.name}</span>
                    {(u.state === 'uploading' || u.state === 'queued') && (
                      <span className="progress__track" role="progressbar" aria-label={u.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={u.pct}>
                        <span className="progress__bar" style={{ display: 'block', width: `${u.pct}%` }} />
                      </span>
                    )}
                    {u.error && <span className="field__error">{t(u.error)}</span>}
                  </div>
                  <span className={`status status--${status.tone}`}>{t(status.key, status.vars)}</span>
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}

      <Sheet
        title={t('materials.library')}
        meta={all.length > 0 && <span className="counter">{t('materials.count', { count: shown.length })}</span>}
        actions={
          courses.length > 0 && (
            <SelectField
              label={t('materials.course')}
              className="materials__filter"
              value={filter}
              options={[
                { value: ALL, label: t('materials.allCourses') },
                ...courses.map((c) => ({ value: c, label: c })),
                ...(all.some((n) => !n.course) ? [{ value: NONE, label: t('materials.noCourse') }] : []),
              ]}
              onChange={(event) => setFilter(event.target.value)}
            />
          )
        }
        flush
      >
        {notes.isPending ? (
          <SkeletonRows rows={3} />
        ) : notes.isError ? (
          <div style={{ padding: 16 }}>
            <ErrorState error={notes.error} onRetry={() => void notes.refetch()} />
          </div>
        ) : shown.length === 0 ? (
          <EmptyState icon="folder">{all.length === 0 ? t('materials.empty') : t('materials.emptyFiltered')}</EmptyState>
        ) : (
          <ul className="ruled library">
            {shown.map((note) => {
              const status = statusOf(note, byNoteId.get(note.id), now);
              return (
                <li key={note.id}>
                  <span className="library__icon" aria-hidden="true">
                    <Icon name={note.contentType === 'application/pdf' ? 'file' : 'image'} />
                  </span>
                  <div className="ruled__main">
                    <span className="library__name">{note.fileName}</span>
                    <span className="library__meta">
                      {note.course && <span className="chip">{note.course}</span>}
                      <span>{FILE_TYPES[note.contentType] ?? note.contentType}</span>
                      <span>{formatSize(note.sizeBytes)}</span>
                      {note.pageCount != null && <span>{t('materials.pages', { count: note.pageCount })}</span>}
                      <span>{new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(note.createdAt))}</span>
                    </span>
                  </div>
                  <span className={`status status--${status.tone}`}>{t(status.key, status.vars)}</span>
                  <div className="ruled__actions">
                    <IconButton
                      icon="download"
                      label={`${t('materials.download')}: ${note.fileName}`}
                      disabled={note.status !== 'processed'}
                      onClick={() => void download(note)}
                    />
                    <IconButton icon="trash" label={`${t('materials.remove')}: ${note.fileName}`} onClick={() => setDeleting(note)} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>

      <ConfirmDialog
        open={deleting !== null}
        title={t('materials.remove')}
        message={deleting ? t('materials.removeConfirm', { name: deleting.fileName }) : ''}
        confirmLabel={t('common.delete')}
        onConfirm={() => (deleting ? remove.mutateAsync(deleting.id) : undefined)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
