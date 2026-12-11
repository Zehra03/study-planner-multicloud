import { useState, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { useI18n } from '../../i18n';

interface FormFrameProps {
  onSubmit: () => void;
  onCancel: () => void;
  busy?: boolean;
  submitLabel?: string;
  children: ReactNode;
  /** Shows a delete button that asks inline before it runs. */
  onDelete?: () => void;
  deleting?: boolean;
  deleteLabel?: string;
  deleteConfirm?: string;
}

/** The body and footer of a dialog form, with an inline delete confirmation. */
export function FormFrame({
  onSubmit,
  onCancel,
  busy,
  submitLabel,
  children,
  onDelete,
  deleting,
  deleteLabel,
  deleteConfirm,
}: FormFrameProps) {
  const { t } = useI18n();
  const [confirming, setConfirming] = useState(false);

  return (
    <form
      className="dialog__form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="dialog__body">
        <div className="form">{children}</div>
      </div>
      <div className="dialog__foot">
        {onDelete && confirming ? (
          <div className="confirm-inline" role="alert">
            <span>{deleteConfirm}</span>
            <span className="confirm-inline__actions">
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={deleting}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" variant="danger" icon="trash" busy={deleting} onClick={onDelete}>
                {t('common.delete')}
              </Button>
            </span>
          </div>
        ) : (
          <>
            {onDelete && (
              <Button className="dialog__foot-start" variant="danger" icon="trash" onClick={() => setConfirming(true)}>
                {deleteLabel ?? t('common.delete')}
              </Button>
            )}
            <Button variant="ghost" onClick={onCancel}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              {submitLabel ?? t('common.save')}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
