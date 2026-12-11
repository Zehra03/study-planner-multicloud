import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Icon, type IconName } from '../brand/Icon';

export type MenuEntry =
  | { label: string; icon?: IconName; onSelect: () => void; danger?: boolean; disabled?: boolean }
  | { heading: string }
  | 'separator';

interface MenuProps {
  label: string;
  entries: MenuEntry[];
  icon?: IconName;
  size?: 'md' | 'sm';
}

/** An actions menu behind an icon button: arrow keys move, Esc closes. */
export function Menu({ label, entries, icon = 'more', size = 'sm' }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [upward, setUpward] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    list.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function toggle() {
    if (!open && button.current) {
      const rect = button.current.getBoundingClientRect();
      setUpward(window.innerHeight - rect.bottom < 280 && rect.top > 280);
    }
    setOpen(!open);
  }

  function close(refocus = true) {
    setOpen(false);
    if (refocus) button.current?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      close(false);
    }
  }

  return (
    <div className="menu" ref={root}>
      <button
        ref={button}
        type="button"
        className={`icon-btn ${size === 'sm' ? 'icon-btn--sm' : ''}`}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggle}
      >
        <Icon name={icon} size={size === 'sm' ? 16 : 18} />
      </button>
      {open && (
        <div
          ref={list}
          id={menuId}
          role="menu"
          aria-label={label}
          className={`menu__list ${upward ? 'menu__list--up' : ''}`}
          onKeyDown={onKeyDown}
        >
          {entries.map((entry, i) => {
            if (entry === 'separator') return <div key={i} className="menu__sep" role="separator" />;
            if ('heading' in entry) {
              return (
                <div key={i} className="menu__label micro" role="presentation">
                  {entry.heading}
                </div>
              );
            }
            return (
              <button
                key={i}
                type="button"
                role="menuitem"
                className={`menu__item ${entry.danger ? 'menu__item--danger' : ''}`}
                disabled={entry.disabled}
                onClick={() => {
                  close();
                  entry.onSelect();
                }}
              >
                {entry.icon && <Icon name={entry.icon} size={16} />}
                {entry.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
