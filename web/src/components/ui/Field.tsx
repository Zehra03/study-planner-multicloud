import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { useI18n } from '../../i18n';
import { Icon } from '../brand/Icon';

interface ControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  aside?: ReactNode;
  className?: string;
  children: (control: ControlProps) => ReactNode;
}

/** A label, a control, a hint and an error, wired together for assistive tech. */
export function Field({ label, hint, error, optional, aside, className = '', children }: FieldProps) {
  const { t } = useI18n();
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field ${className}`}>
      <label className="field__label" htmlFor={id}>
        <span>
          {label}
          {optional && <span className="field__optional"> ({t('common.optional')})</span>}
        </span>
        {aside}
      </label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && (
        <p className="field__hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field__error" id={errorId}>
          <Icon name="alert" size={14} />
          {error}
        </p>
      )}
    </div>
  );
}

type Common = Omit<FieldProps, 'children'>;

export function TextField({ label, hint, error, optional, aside, className, ...input }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional} aside={aside} className={className}>
      {(control) => <input className="field__control" {...control} {...input} />}
    </Field>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  optional,
  aside,
  className,
  serif = false,
  ...input
}: Common & TextareaHTMLAttributes<HTMLTextAreaElement> & { serif?: boolean }) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional} aside={aside} className={className}>
      {(control) => <textarea className={`field__control ${serif ? 'field__control--serif' : ''}`} {...control} {...input} />}
    </Field>
  );
}

export interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}

export function SelectField({
  label,
  hint,
  error,
  optional,
  aside,
  className,
  options,
  ...select
}: Common & SelectHTMLAttributes<HTMLSelectElement> & { options: Option[] }) {
  return (
    <Field label={label} hint={hint} error={error} optional={optional} aside={aside} className={className}>
      {(control) => (
        <select className="field__control" {...control} {...select}>
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
