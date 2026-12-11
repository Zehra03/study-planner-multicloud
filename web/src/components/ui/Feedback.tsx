import type { CSSProperties, ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { errorKey } from '../../lib/errors';
import { Icon, type IconName } from '../brand/Icon';
import { Button } from './Button';

export function Skeleton({ width = '100%', height = 16, style }: { width?: number | string; height?: number | string; style?: CSSProperties }) {
  return <span className="skeleton" style={{ width, height, ...style }} aria-hidden="true" />;
}

/** A few placeholder rows while a list loads. */
export function SkeletonRows({ rows = 3, height = 20 }: { rows?: number; height?: number }) {
  const { t } = useI18n();
  return (
    <div style={{ display: 'grid', gap: 14, padding: 16 }} role="status" aria-label={t('common.loading')}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={height} width={`${92 - i * 17}%`} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
  center = false,
}: {
  icon?: IconName;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  center?: boolean;
}) {
  return (
    <div className={`empty ${center ? 'empty--center' : ''}`}>
      {icon && (
        <span className="empty__mark">
          <Icon name={icon} size={28} />
        </span>
      )}
      {title && <p className="empty__title">{title}</p>}
      <p className="empty__text">{children}</p>
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  const key = errorKey(error);
  return (
    <div className="error-state" role="alert">
      <span>
        <strong>{t('errors.loadFailed')}</strong> {key === 'errors.server' ? '' : t(key)}
      </span>
      {onRetry && (
        <Button size="sm" icon="repeat" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
}

export function Notice({ tone = 'info', children, icon }: { tone?: 'info' | 'warn'; children: ReactNode; icon?: IconName }) {
  return (
    <div className={`notice ${tone === 'warn' ? 'notice--warn' : ''}`}>
      <Icon name={icon ?? (tone === 'warn' ? 'alert' : 'info')} size={18} />
      <div className="notice__body">{children}</div>
    </div>
  );
}

export function ProgressBar({ value, max, label, valueText }: { value: number; max: number; label: ReactNode; valueText?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="progress">
      <div className="progress__label">
        <span>{label}</span>
        <span className="tabular">{valueText ?? `${value}/${max}`}</span>
      </div>
      <div
        className="progress__track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={valueText}
      >
        <div className="progress__bar" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export function SaveState({ status, onRetry }: { status: SaveStatus; onRetry?: () => void }) {
  const { t } = useI18n();
  if (status === 'idle') return <span className="save-state" aria-live="polite" />;
  return (
    <span className={`save-state ${status === 'error' ? 'save-state--error' : ''}`} aria-live="polite">
      {status === 'saving' && t('common.saving')}
      {status === 'saved' && (
        <>
          <Icon name="check" size={14} />
          {t('common.saved')}
        </>
      )}
      {status === 'error' && (
        <>
          <Icon name="alert" size={14} />
          {t('common.saveFailed')}
          {onRetry && (
            <button type="button" className="link-btn" onClick={onRetry}>
              {t('common.retry')}
            </button>
          )}
        </>
      )}
    </span>
  );
}
