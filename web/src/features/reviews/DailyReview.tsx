import { useState, type FormEvent } from 'react';
import { setSearchParam, useLocation } from '../../app/router';
import { Icon } from '../../components/brand/Icon';
import { Button, IconButton } from '../../components/ui/Button';
import { Segmented } from '../../components/ui/Checkbox';
import { Dialog } from '../../components/ui/Dialog';
import { TextField } from '../../components/ui/Field';
import { ErrorState, SaveState, SkeletonRows } from '../../components/ui/Feedback';
import { Menu } from '../../components/ui/Menu';
import { FlowRibbon, NightHeader, Sheet } from '../../components/ui/Page';
import { useToast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { track } from '../../lib/analytics';
import { addDays, formatDate, isIsoDate, mondayOf } from '../../lib/dates';
import { byOrder, nextOrder } from '../../lib/planning';
import { blankDay, useCreate, useDayPatch, useRemove, useUpdate, useWeek } from '../../lib/queries';
import type { Activity, DailyPriority, Day, IsoDate, Mattered } from '../../lib/types';
import { useAutosave } from '../../lib/useAutosave';
import { useToday } from '../../lib/useNow';
import './reviews.css';

type Item = { kind: 'daily'; item: DailyPriority } | { kind: 'activity'; item: Activity };

function Question({ date, field, label, initial }: { date: IsoDate; field: 'wentWell' | 'improve' | 'learned'; label: string; initial: string }) {
  const patch = useDayPatch(date);
  const [text, setText] = useState(initial);
  const autosave = useAutosave((value: string) => patch.mutateAsync({ review: { [field]: value } }));
  const id = `day-${field}`;
  return (
    <div className="question">
      <div className="writing__head">
        <label className="question__label" htmlFor={id}>
          {label}
        </label>
        <SaveState status={autosave.status} onRetry={autosave.retry} />
      </div>
      <textarea
        id={id}
        className="saw__text"
        rows={3}
        maxLength={2000}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          autosave.schedule(event.target.value);
        }}
        onBlur={autosave.flush}
      />
    </div>
  );
}

function Reflection({ date, day }: { date: IsoDate; day: Day }) {
  const { t } = useI18n();
  const toast = useToast();
  const patch = useDayPatch(date);

  function close(completed: boolean) {
    patch.mutate(
      { completed },
      {
        onSuccess: () => {
          if (completed && !day.completed) {
            track('daily_review_completed', { mattered: day.review.mattered ?? 'unanswered' });
            toast.success(t('dailyReview.completed'));
          }
        },
      },
    );
  }

  return (
    <Sheet title={t('dailyReview.questions')} night className="reflection">
      <div className="reflection__grid">
        <Question date={date} field="wentWell" label={t('dailyReview.wentWell')} initial={day.review.wentWell} />
        <Question date={date} field="improve" label={t('dailyReview.improve')} initial={day.review.improve} />
        <Question date={date} field="learned" label={t('dailyReview.learned')} initial={day.review.learned} />
        <div className="question">
          <span className="question__label">{t('dailyReview.mattered')}</span>
          <Segmented<Mattered | ''>
            label={t('dailyReview.mattered')}
            value={day.review.mattered ?? ''}
            onChange={(value) => value && patch.mutate({ review: { mattered: value } })}
            options={(['yes', 'partly', 'no'] as const).map((value) => ({ value, label: t(`dailyReview.matteredOptions.${value}`) }))}
          />
        </div>
      </div>
      <div className="reflection__foot">
        {day.completed ? (
          <>
            <span className="reflection__done">
              <Icon name="check" size={16} />
              {t('dailyReview.completed')}
            </span>
            <Button variant="ghost" size="sm" onClick={() => close(false)}>
              {t('dailyReview.reopen')}
            </Button>
          </>
        ) : (
          <Button variant="night" icon="moon" busy={patch.isPending} onClick={() => close(true)}>
            {t('dailyReview.complete')}
          </Button>
        )}
      </div>
    </Sheet>
  );
}

function TomorrowPriorities({ tomorrow, items }: { tomorrow: IsoDate; items: DailyPriority[] }) {
  const { t } = useI18n();
  const create = useCreate('daily');
  const remove = useRemove('daily');
  const [text, setText] = useState('');
  const sorted = [...items].sort(byOrder);

  async function add(event: FormEvent) {
    event.preventDefault();
    const title = text.trim();
    if (!title) return;
    try {
      await create.mutateAsync({ date: tomorrow, title, order: nextOrder(sorted) });
      setText('');
    } catch {
      // the mutation shows the error
    }
  }

  return (
    <Sheet
      title={t('dailyReview.tomorrow')}
      meta={<span className="counter">{t('common.ratio', { done: sorted.length, total: 3 })}</span>}
      hint={t('dailyReview.tomorrowHint')}
      flush
    >
      {sorted.length > 0 && (
        <ol className="ruled">
          {sorted.map((item, i) => (
            <li key={item.id}>
              <span className="today-list__num" aria-hidden="true">
                {i + 1}
              </span>
              <span className="ruled__main">{item.title}</span>
              <IconButton icon="close" size="sm" label={`${t('daily.remove')}: ${item.title}`} onClick={() => remove.mutate(item.id)} />
            </li>
          ))}
        </ol>
      )}
      {sorted.length < 3 && (
        <div className="sheet__foot">
          <form className="inline-add" onSubmit={add}>
            <Icon name="plus" size={16} />
            <input
              className="inline-add__input"
              value={text}
              maxLength={200}
              placeholder={t('daily.placeholder')}
              aria-label={t('daily.add')}
              onChange={(event) => setText(event.target.value)}
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!text.trim()} busy={create.isPending}>
              {t('common.add')}
            </Button>
          </form>
        </div>
      )}
    </Sheet>
  );
}

export function DailyReview() {
  const { t, intl } = useI18n();
  const toast = useToast();
  const { today } = useToday();
  const { search } = useLocation();
  const param = search.get('date');
  const date = param && isIsoDate(param) ? param : today;
  const tomorrow = addDays(date, 1);
  const week = useWeek(mondayOf(date));
  const nextWeek = useWeek(mondayOf(tomorrow));
  const updateDaily = useUpdate('daily');
  const removeDaily = useRemove('daily');
  const updateActivity = useUpdate('activities');
  const [moving, setMoving] = useState<Item | null>(null);
  const [target, setTarget] = useState('');

  const setDate = (next: IsoDate) => setSearchParam('date', next === today ? null : next);
  const bundle = week.data;
  const day = bundle?.days.find((d) => d.date === date) ?? blankDay(date);
  const items: Item[] = [
    ...(bundle?.daily ?? []).filter((d) => d.date === date).sort(byOrder).map((item) => ({ kind: 'daily' as const, item })),
    ...(bundle?.activities ?? [])
      .filter((a) => a.date === date)
      .sort((a, b) => (a.start ?? '99:99').localeCompare(b.start ?? '99:99'))
      .map((item) => ({ kind: 'activity' as const, item })),
  ];
  const done = items.filter(({ item }) => item.done);
  const open = items.filter(({ item }) => !item.done);
  const tomorrowItems = (nextWeek.data?.daily ?? []).filter((d) => d.date === tomorrow);

  function moveTo(entry: Item, to: IsoDate) {
    const options = { onSuccess: () => toast.success(t('dailyReview.moved')) };
    if (entry.kind === 'daily') updateDaily.mutate({ id: entry.item.id, patch: { date: to } }, options);
    else updateActivity.mutate({ id: entry.item.id, patch: { date: to } }, options);
  }

  function letGo(entry: Item) {
    if (entry.kind === 'daily') removeDaily.mutate(entry.item.id);
    else updateActivity.mutate({ id: entry.item.id, patch: { date: null, start: null, end: null, weekStart: entry.item.weekStart } });
  }

  const row = (entry: Item) => (
    <li key={entry.item.id}>
      <span className={`review-kind review-kind--${entry.kind}`}>
        {entry.kind === 'daily' ? t('dailyReview.priority') : (entry.item as Activity).start ?? t('dailyReview.activity')}
      </span>
      <span className={`ruled__main ${entry.item.done ? 'is-done' : ''}`}>{entry.item.title}</span>
      {!entry.item.done && (
        <div className="ruled__actions">
          <Button size="sm" variant="secondary" onClick={() => moveTo(entry, tomorrow)}>
            {t('dailyReview.toTomorrow')}
          </Button>
          <Menu
            label={`${t('common.moreActions')}: ${entry.item.title}`}
            entries={[
              {
                label: t('dailyReview.toDay'),
                icon: 'calendar',
                onSelect: () => {
                  setTarget(addDays(date, 2));
                  setMoving(entry);
                },
              },
              entry.kind === 'daily'
                ? { label: t('dailyReview.letGo'), icon: 'close', danger: true, onSelect: () => letGo(entry) }
                : { label: t('dailyReview.backToTray'), icon: 'tray', onSelect: () => letGo(entry) },
            ]}
          />
        </div>
      )}
    </li>
  );

  return (
    <div className="page daily-review">
      <NightHeader
        eyebrow={`${t('nav.groups.reflect')} · ${formatDate(date, intl, { weekday: 'long' })}`}
        title={t('dailyReview.title')}
        lead={
          <>
            <span className="night-head__date">{formatDate(date, intl, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
            {t('dailyReview.lead')}
          </>
        }
        actions={
          <div className="week-nav">
            <IconButton icon="chevronLeft" label={t('dailyReview.prevDay')} bordered onClick={() => setDate(addDays(date, -1))} />
            <Button variant="secondary" disabled={date === today} onClick={() => setDate(today)}>
              {t('common.today')}
            </Button>
            <IconButton icon="chevronRight" label={t('dailyReview.nextDay')} bordered onClick={() => setDate(addDays(date, 1))} />
            <input
              type="date"
              className="field__control week-nav__date"
              aria-label={t('dailyReview.pickDay')}
              value={date}
              onChange={(event) => event.target.value && setDate(event.target.value)}
            />
          </div>
        }
      />
      <FlowRibbon current="daily" />

      {week.isPending ? (
        <div className="sheet">
          <SkeletonRows rows={5} />
        </div>
      ) : week.isError ? (
        <ErrorState error={week.error} onRetry={() => void week.refetch()} />
      ) : (
        <>
          <div className="review__columns">
            <Sheet title={t('dailyReview.done')} meta={<span className="counter">{done.length}</span>} flush>
              {done.length === 0 ? <p className="review__empty">{t('dailyReview.doneEmpty')}</p> : <ul className="ruled review-list">{done.map(row)}</ul>}
            </Sheet>
            <Sheet
              title={t('dailyReview.open')}
              meta={<span className="counter">{open.length}</span>}
              hint={open.length > 0 ? t('dailyReview.openHint') : undefined}
              flush
            >
              {open.length === 0 ? <p className="review__empty">{t('dailyReview.openEmpty')}</p> : <ul className="ruled review-list">{open.map(row)}</ul>}
            </Sheet>
          </div>
          <TomorrowPriorities tomorrow={tomorrow} items={tomorrowItems} />
          <Reflection key={date} date={date} day={day} />
        </>
      )}

      <Dialog
        open={moving !== null}
        onClose={() => setMoving(null)}
        title={t('dailyReview.moveTitle')}
        onSubmit={() => {
          if (moving && isIsoDate(target)) moveTo(moving, target);
          setMoving(null);
        }}
        footer={
          <>
            <Button variant="ghost" onClick={() => setMoving(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={!isIsoDate(target)}>
              {t('dailyReview.move')}
            </Button>
          </>
        }
      >
        <p className="dialog__message">{moving?.item.title}</p>
        <TextField label={t('dailyReview.moveDate')} type="date" value={target} onChange={(event) => setTarget(event.target.value)} />
      </Dialog>
    </div>
  );
}
