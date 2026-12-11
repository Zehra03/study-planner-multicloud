import { useId, type ReactNode } from 'react';
import { Icon } from '../brand/Icon';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  /** Hide the label visually (it still names the checkbox). */
  hideLabel?: boolean;
  /** Strike the label through when checked, like a finished task. */
  strike?: boolean;
  disabled?: boolean;
  className?: string;
}

/** A square worksheet checkbox around a native input. */
export function Checkbox({ checked, onChange, label, hideLabel, strike = true, disabled, className = '' }: CheckboxProps) {
  const id = useId();
  return (
    <label className={`check ${strike && checked ? 'check--done' : ''} ${className}`} htmlFor={id}>
      <input
        id={id}
        className="check__input"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="check__box" aria-hidden="true">
        <Icon name="check" size={14} />
      </span>
      <span className={hideLabel ? 'visually-hidden' : 'check__label'}>{label}</span>
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="switch">
      <input
        className="switch__input"
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export function Segmented<V extends string>({
  label,
  value,
  options,
  onChange,
  hideLegend = true,
}: {
  label: string;
  value: V;
  options: { value: V; label: ReactNode }[];
  onChange: (value: V) => void;
  hideLegend?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="segmented-field" style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <legend className={hideLegend ? 'visually-hidden' : 'field__label'}>{label}</legend>
      <div className="segmented">
        {options.map((option) => (
          <label key={option.value} className="segmented__option">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
