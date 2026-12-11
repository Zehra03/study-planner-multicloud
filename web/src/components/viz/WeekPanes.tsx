import { useI18n } from '../../i18n';
import { formatDate, formatHours } from '../../lib/dates';
import type { IsoDate } from '../../lib/types';
import './viz.css';

export interface PaneDay {
  date: IsoDate;
  planned: number; // minutes
  done: number; // minutes
}

/**
 * "A window on the week": seven arched panes, one per day. A pane fills up
 * with the hours planned that day (light) and, inside that, the hours done
 * (sage). The scale is shared, at least eight hours, so a light day looks light.
 */
export function WeekPanes({ days, today }: { days: PaneDay[]; today: IsoDate }) {
  const { t, intl } = useI18n();
  const scale = Math.max(8 * 60, ...days.map((d) => d.planned));
  const hours = (minutes: number) => formatHours(minutes, intl);

  return (
    <figure className="panes">
      <ul className="panes__row">
        {days.map((day) => {
          const label = formatDate(day.date, intl, { weekday: 'long', day: 'numeric', month: 'long' });
          const summary = `${label} · ${t('dashboard.planned')} ${hours(day.planned)} ${t('units.h')} · ${t('dashboard.completed')} ${hours(day.done)} ${t('units.h')}`;
          return (
            <li
              key={day.date}
              className={`pane tooltip-host ${day.date === today ? 'is-today' : ''}`}
              tabIndex={0}
              role="img"
              aria-label={summary}
            >
              <span className="pane__frame">
                <span className="pane__planned" style={{ height: `${(day.planned / scale) * 100}%` }} />
                <span className="pane__done" style={{ height: `${(day.done / scale) * 100}%` }} />
              </span>
              <span className="pane__day micro">{formatDate(day.date, intl, { weekday: 'narrow' })}</span>
              <span className="pane__hours tabular">{day.planned > 0 ? hours(day.planned) : '–'}</span>
              <span className="tooltip" aria-hidden="true">
                {summary}
              </span>
            </li>
          );
        })}
      </ul>
      <figcaption className="legend">
        <span className="legend__item">
          <span className="swatch pane-swatch--planned" aria-hidden="true" />
          {t('dashboard.planned')} ({t('units.h')})
        </span>
        <span className="legend__item">
          <span className="swatch pane-swatch--done" aria-hidden="true" />
          {t('dashboard.completed')}
        </span>
      </figcaption>
    </figure>
  );
}
