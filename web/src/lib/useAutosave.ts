import { useCallback, useEffect, useRef, useState } from 'react';
import type { SaveStatus } from '../components/ui/Feedback';

/**
 * Saves a value a moment after the user stops typing, and right away when the
 * component goes away with a change still pending. Reports the save state for
 * a quiet "Saved" line.
 */
export function useAutosave<V>(save: (value: V) => Promise<unknown>, delay = 800) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const saveRef = useRef(save);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<{ value: V } | null>(null);

  useEffect(() => {
    saveRef.current = save;
  });

  const run = useCallback(async () => {
    const job = pending.current;
    if (!job) return;
    pending.current = null;
    setStatus('saving');
    try {
      await saveRef.current(job.value);
      setStatus(pending.current ? 'saving' : 'saved');
    } catch {
      pending.current ??= job; // keep it for "try again"
      setStatus('error');
    }
  }, []);

  const schedule = useCallback(
    (value: V) => {
      pending.current = { value };
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void run(), delay);
    },
    [delay, run],
  );

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    void run();
  }, [run]);

  // Save what is left when the page or the week changes.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      const job = pending.current;
      if (job) void saveRef.current(job.value).catch(() => undefined);
    },
    [],
  );

  return { status, schedule, flush, retry: flush };
}
