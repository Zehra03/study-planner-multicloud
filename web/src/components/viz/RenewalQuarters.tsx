import { useI18n } from '../../i18n';
import { DIMENSIONS, type Activity, type Dimension } from '../../lib/types';
import './viz.css';

/**
 * The renewal balance: the four dimensions of "sharpen the saw" as four
 * labelled quarters in one hue. Each shows how many renewal activities are
 * planned and done this week; position and label carry the identity.
 */
export function RenewalQuarters({ activities }: { activities: Activity[] }) {
  const { t } = useI18n();
  const renewal = activities.filter((a) => a.category === 'renewal' && a.dimension);
  const count = (d: Dimension) => {
    const items = renewal.filter((a) => a.dimension === d);
    return { planned: items.length, done: items.filter((a) => a.done).length };
  };
  const max = Math.max(1, ...DIMENSIONS.map((d) => count(d).planned));

  return (
    <ul className="quarters">
      {DIMENSIONS.map((d) => {
        const { planned, done } = count(d);
        return (
          <li key={d} className={`quarter ${planned === 0 ? 'is-empty' : ''}`}>
            <span className="quarter__name">{t(`dimensions.${d}`)}</span>
            <span className="quarter__value tabular">{t('common.ratio', { done, total: planned })}</span>
            <span
              className="quarter__track"
              role="progressbar"
              aria-label={t(`dimensions.${d}`)}
              aria-valuemin={0}
              aria-valuemax={max}
              aria-valuenow={planned}
              aria-valuetext={t('common.ratio', { done, total: planned })}
            >
              <span className="quarter__planned" style={{ width: `${(planned / max) * 100}%` }} />
              <span className="quarter__done" style={{ width: `${(done / max) * 100}%` }} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
