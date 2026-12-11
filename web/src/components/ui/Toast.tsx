import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { IconButton } from './Button';

type Kind = 'success' | 'error';

interface ToastItem {
  id: number;
  kind: Kind;
  message: string;
  action?: { label: string; onClick: () => void };
}

interface Toasts {
  success: (message: string, action?: ToastItem['action']) => void;
  error: (message: string, action?: ToastItem['action']) => void;
}

const ToastContext = createContext<Toasts | null>(null);

const DURATION: Record<Kind, number> = { success: 4000, error: 7000 };

/** Short confirmations and errors, announced politely to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((item) => item.id !== id)), []);

  const push = useCallback(
    (kind: Kind, message: string, action?: ToastItem['action']) => {
      const id = nextId.current++;
      // The same message twice in a row replaces the first one.
      setItems((list) => [...list.filter((item) => item.message !== message), { id, kind, message, action }].slice(-3));
      window.setTimeout(() => dismiss(id), DURATION[kind]);
    },
    [dismiss],
  );

  const api = useMemo<Toasts>(
    () => ({
      success: (message, action) => push('success', message, action),
      error: (message, action) => push('error', message, action),
    }),
    [push],
  );

  return (
    <ToastContext value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite" aria-relevant="additions">
        {items.map((item) => (
          <div key={item.id} className={`toast toast--${item.kind}`}>
            <span className="toast__text">{item.message}</span>
            {item.action && (
              <button
                type="button"
                className="toast__action"
                onClick={() => {
                  dismiss(item.id);
                  item.action?.onClick();
                }}
              >
                {item.action.label}
              </button>
            )}
            <IconButton icon="close" size="sm" label={t('common.close')} onClick={() => dismiss(item.id)} />
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export function useToast(): Toasts {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside <ToastProvider>');
  return value;
}
