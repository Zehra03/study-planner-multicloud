import { useState } from 'react';
import { setSearchParam, useLocation } from '../../app/router';
import { Icon } from '../../components/brand/Icon';
import { IconButton } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { ErrorState, SaveState, SkeletonRows } from '../../components/ui/Feedback';
import { PageHeader, Sheet } from '../../components/ui/Page';
import { RenewalQuarters } from '../../components/viz/RenewalQuarters';
import { useI18n } from '../../i18n';
import { formatDate, isIsoDate, isoWeek, mondayOf, weekDays } from '../../lib/dates';
import { useUpdate, useWeek, useWeekPatch } from '../../lib/queries';
import { DIMENSIONS, type Activity, type Dimension, type IsoDate } from '../../lib/types';
import { useAutosave } from '../../lib/useAutosave';
import { useToday } from '../../lib/useNow';
import { WeekNav } from '../planner/sections';
import { ActivityDialog, type ActivityDefaults } from '../shared/ActivityDialog';
import '../reviews/reviews.css';

function DimensionSheet({
  monday,
  dimension,
  initial,
  activities,
  onAdd,
  onOpen,
}: {
  monday: IsoDate;
  dimension: Dimension;
  initial: string;
  activities: Activity[];
  onAdd: () => void;
  onOpen: (a: Activity) => void;
}) {
  const { t, intl } = useI18n();
  const update = useUpdate('activities');
  const patch = useWeekPatch(monday);
  const [text, setText] = useState(initial);
  const autosave = useAutosave((value: string) => patch.mutateAsync({ saw: { [dimension]: value } }));
  const id = `saw-${dimension}`;

  const when = (a: Activity) =>
    a.date ? `${formatDate(a.date, intl, { weekday: 'short', day: 'numeric', month: 'short' })}${a.start ? ` · ${a.start}` : ''}` : t('renewal.inTray');

  return (
    <Sheet
      title={t(`dimensions.${dimension}`)}
      meta={<span className="counter">{t('common.ratio', { done: activities.filter((a) => a.done).length, total: activities.length })}</span>}
      className="dimension"
    >
      <p className="saw__hint">{t(`dimensions.hints.${dimension}`)}</p>
      <div className="writing__head">
        <label className="micro" htmlFor={id}>
          {t('renewal.intention')}
        </label>
        <SaveState status={autosave.status} onRetry={autosave.retry} />
      </div>
      <textarea
        id={id}
        className="saw__text"
        value={text}
        maxLength={500}
        rows={3}
        placeholder={t('planner.sawPlaceholder')}
        onChange={(event) => {
          setText(event.target.value);
          autosave.schedule(event.target.value);
        }}
        onBlur={autosave.flush}
      />
      <h3 className="micro dimension__label">{t('renewal.activities')}</h3>
      {activities.length === 0 ? (
        <p className="muted">{t('renewal.empty')}</p>
      ) : (
        <ul className="dimension__list">
          {activities.map((a) => (
            <li key={a.id}>
              <Checkbox checked={a.done} onChange={(done) => update.mutate({ id: a.id, patch: { done } })} label={a.title} />
              <span className="dimension__when">{when(a)}</span>
              <IconButton icon="edit" size="sm" label={`${t('activity.edit')}: ${a.title}`} onClick={() => onOpen(a)} />
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="rg__add" onClick={onAdd}>
        <Icon name="plus" size={14} />
        {t('renewal.add')}
      </button>
    </Sheet>
  );
}

export function Renewal() {
  const { t } = useI18n();
  const { today } = useToday();
  const { search } = useLocation();
  const currentMonday = mondayOf(today);
  const param = search.get('week');
  const monday = param && isIsoDate(param) ? mondayOf(param) : currentMonday;
  const days = weekDays(monday);
  const defaultDay = days.includes(today) ? today : monday;
  const week = useWeek(monday);
  const [dialog, setDialog] = useState<{ activity?: Activity; defaults?: ActivityDefaults } | null>(null);

  const bundle = week.data;
  const renewal = (bundle?.activities ?? []).filter((a) => a.category === 'renewal');

  return (
    <div className="page renewal">
      <PageHeader
        eyebrow={`${t('nav.groups.plan')} · ${t('time.week', { week: isoWeek(monday).week })}`}
        title={t('renewal.title')}
        lead={t('renewal.lead')}
        actions={
          <WeekNav monday={monday} current={currentMonday} onChange={(next) => setSearchParam('week', next === currentMonday ? null : next)} />
        }
        flow="renewal"
      />

      {week.isPending ? (
        <div className="sheet">
          <SkeletonRows rows={5} />
        </div>
      ) : week.isError || !bundle ? (
        <ErrorState error={week.error} onRetry={() => void week.refetch()} />
      ) : (
        <>
          <Sheet title={t('renewal.balance')} hint={t('renewal.balanceHint')}>
            <RenewalQuarters activities={renewal} />
          </Sheet>
          <div className="renewal__grid" key={monday}>
            {DIMENSIONS.map((d) => (
              <DimensionSheet
                key={d}
                monday={monday}
                dimension={d}
                initial={bundle.week.saw[d]}
                activities={renewal.filter((a) => a.dimension === d)}
                onAdd={() => setDialog({ defaults: { category: 'renewal', dimension: d, date: defaultDay, start: '18:00', end: '19:00' } })}
                onOpen={(activity) => setDialog({ activity })}
              />
            ))}
          </div>
        </>
      )}

      <ActivityDialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        weekStart={monday}
        activity={dialog?.activity}
        defaults={dialog?.defaults}
      />
    </div>
  );
}
