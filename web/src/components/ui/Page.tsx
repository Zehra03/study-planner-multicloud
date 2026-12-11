import type { ReactNode } from 'react';
import { isEnabled, Link, type RouteId } from '../../app/router';
import { useI18n, type MessageKey } from '../../i18n';

// Every planning page shows where it sits in Covey's flow, from mission to
// renewal; each step links to the page where it happens.

export type FlowStep = 'mission' | 'roles' | 'goals' | 'priorities' | 'calendar' | 'daily' | 'review' | 'renewal';

const FLOW: { step: FlowStep; label: MessageKey; to: string; route: RouteId }[] = [
  { step: 'mission', label: 'flow.mission', to: '/mission', route: 'mission' },
  { step: 'roles', label: 'flow.roles', to: '/roles', route: 'roles' },
  { step: 'goals', label: 'flow.goals', to: '/planner#roles-goals', route: 'planner' },
  { step: 'priorities', label: 'flow.priorities', to: '/planner#priorities', route: 'planner' },
  { step: 'calendar', label: 'flow.calendar', to: '/planner#calendar', route: 'planner' },
  { step: 'daily', label: 'flow.daily', to: '/daily', route: 'daily' },
  { step: 'review', label: 'flow.review', to: '/weekly-review', route: 'weeklyReview' },
  { step: 'renewal', label: 'flow.renewal', to: '/renewal', route: 'renewal' },
];

export function FlowRibbon({ current }: { current?: FlowStep }) {
  const { t } = useI18n();
  return (
    <nav className="flow" aria-label={t('flow.label')}>
      {FLOW.map((item, i) => (
        <span key={item.step} className="flow__item">
          {i > 0 && (
            <span className="flow__sep" aria-hidden="true">
              →
            </span>
          )}
          {isEnabled(item.route) ? (
            <Link to={item.to} className="flow__link" aria-current={item.step === current ? 'page' : undefined}>
              {t(item.label)}
            </Link>
          ) : (
            <span className="flow__link flow__link--soon" title={t('flow.soon')}>
              {t(item.label)}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}

interface PageHeaderProps {
  eyebrow?: ReactNode;
  title: string;
  lead?: ReactNode;
  actions?: ReactNode;
  flow?: FlowStep | 'none';
  children?: ReactNode;
}

export function PageHeader({ eyebrow, title, lead, actions, flow, children }: PageHeaderProps) {
  return (
    <header className="page-head">
      <div className="page-head__row">
        <div className="page-head__text">
          {eyebrow && <p className="micro">{eyebrow}</p>}
          <h1 className="page-head__title" id="page-title" tabIndex={-1}>
            {title}
          </h1>
          {lead && <p className="page-head__lead">{lead}</p>}
        </div>
        {actions && <div className="page-head__actions">{actions}</div>}
      </div>
      {children}
      {flow !== undefined && <FlowRibbon current={flow === 'none' ? undefined : flow} />}
    </header>
  );
}

/** The evening header of the reflection pages: the day is ivory, the review is night. */
export function NightHeader({
  eyebrow,
  title,
  lead,
  actions,
  children,
}: Omit<PageHeaderProps, 'flow'> & { children?: ReactNode }) {
  return (
    <header className="night-head">
      <div className="page-head__row">
        <div className="page-head__text">
          {eyebrow && <p className="micro night-head__eyebrow">{eyebrow}</p>}
          <h1 className="page-head__title" id="page-title" tabIndex={-1}>
            {title}
          </h1>
          {lead && <p className="night-head__lead">{lead}</p>}
        </div>
        {actions && <div className="page-head__actions">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

interface SheetProps {
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  night?: boolean;
  id?: string;
  className?: string;
  as?: 'section' | 'div';
}

/** A worksheet section: a grey title band, then ruled content. */
export function Sheet({ title, meta, actions, hint, children, flush, night, id, className = '', as: Tag = 'section' }: SheetProps) {
  return (
    <Tag className={`sheet ${night ? 'sheet--night' : ''} ${className}`} id={id} aria-labelledby={id ? `${id}-title` : undefined}>
      <div className="sheet__head">
        <h2 className="sheet__title" id={id ? `${id}-title` : undefined}>
          {title}
        </h2>
        {(meta || actions) && (
          <div className="sheet__meta">
            {meta}
            {actions}
          </div>
        )}
      </div>
      {hint && <p className="sheet__hint">{hint}</p>}
      <div className={`sheet__body ${flush ? 'sheet__body--flush' : ''}`}>{children}</div>
    </Tag>
  );
}
