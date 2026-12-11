import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from '../brand/Icon';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'night';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'md' | 'sm';
  icon?: IconName;
  busy?: boolean;
  block?: boolean;
}

export function buttonClass(variant: Variant = 'secondary', size: 'md' | 'sm' = 'md', extra = '') {
  return ['btn', `btn--${variant}`, size === 'sm' && 'btn--sm', extra].filter(Boolean).join(' ');
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  busy = false,
  block = false,
  className = '',
  type = 'button',
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, `${block ? 'btn--block' : ''} ${className}`.trim())}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? <span className="btn__spinner" aria-hidden="true" /> : icon && <Icon name={icon} size={size === 'sm' ? 16 : 18} />}
      {children}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
  size?: 'md' | 'sm';
  bordered?: boolean;
}

/** A square button with only an icon; `label` becomes its accessible name and tooltip. */
export function IconButton({ icon, label, size = 'md', bordered = false, className = '', type = 'button', ...rest }: IconButtonProps) {
  const classes = ['icon-btn', size === 'sm' && 'icon-btn--sm', bordered && 'icon-btn--bordered', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classes} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={size === 'sm' ? 16 : 18} />
    </button>
  );
}
