import { useState, type DragEvent, type FormEvent } from 'react';
import { Icon } from '../../components/brand/Icon';
import { IconButton } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { useI18n } from '../../i18n';
import { formatDate, formatDuration, fromMinutes, toMinutes } from '../../lib/dates';
import { DAY_END, DAY_START, FULL_DAY_MINUTES, dayTotals, freeMinutes, isTimed } from '../../lib/planning';
import type { Activity, DailyPriority, IsoDate } from '../../lib/types';
import type { ActivityDefaults } from '../shared/ActivityDialog';
import { layoutDay, minuteAt } from './calendarLayout';
import { DRAG_TYPE, currentDrag, startDragging, stopDragging } from './drag';

const SLOT_MIN = 30;
const SLOT_PX = 22;
const PX_PER_MIN = SLOT_PX / SLOT_MIN;
const SLOTS = (DAY_END - DAY_START) / SLOT_MIN;
const HOURS = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, i) => DAY_START / 60 + i);

interface Props {
  days: IsoDate[];
  today: IsoDate;
  nowMinutes: number;
  activities: Activity[];
  daily: DailyPriority[];
  onCreate: (defaults: ActivityDefaults) => void;
  onOpen: (activity: Activity) => void;
  onMove: (activity: Activity, date: IsoDate, startMin: number) => void;
  onToggleDaily: (item: DailyPriority, done: boolean) => void;
  onAddDaily: (date: IsoDate, title: string) => Promise<unknown>;
  onRemoveDaily: (item: DailyPriority) => void;
}

function DailyCell({
  date,
  items,
  onToggle,
  onAdd,
  onRemove,
}: {
  date: IsoDate;
  items: DailyPriority[];
  onToggle: Props['onToggleDaily'];
  onAdd: Props['onAddDaily'];
  onRemove: Props['onRemoveDaily'];
}) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const title = text.trim();
    if (!title) return;
    setBusy(true);
    try {
      await onAdd(date, title);
      setText('');
      if (items.length + 1 >= 3) setAdding(false);
    } catch {
      // the mutation shows the error
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cal__daily">
      <ul>
        {items.map((item) => (
          <li key={item.id} className="cal__daily-item" title={item.title}>
            <Checkbox checked={item.done} onChange={(done) => onToggle(item, done)} label={item.title} />
            <IconButton icon="close" size="sm" label={`${t('daily.remove')}: ${item.title}`} onClick={() => onRemove(item)} />
          </li>
        ))}
      </ul>
      {items.length < 3 &&
        (adding ? (
          <form className="cal__daily-form" onSubmit={submit}>
            <input
              className="inline-add__input"
              value={text}
              maxLength={200}
              autoFocus
              disabled={busy}
              placeholder={t('daily.placeholder')}
              aria-label={t('daily.add')}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setText('');
                  setAdding(false);
                }
              }}
              onBlur={() => {
                if (!text.trim()) setAdding(false);
              }}
            />
          </form>
        ) : (
          <button type="button" className="cal__add" onClick={() => setAdding(true)}>
            <Icon name="plus" size={14} />
            <span className="visually-hidden">{t('daily.add')}</span>
          </button>
        ))}
    </div>
  );
}

function BandChip({ activity, onOpen }: { activity: Activity; onOpen: (a: Activity) => void }) {
  return (
    <button
      type="button"
      className={`band-chip band-chip--${activity.category} ${activity.done ? 'is-done' : ''}`}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(activity);
      }}
    >
      {activity.start && <span className="tabular">{activity.start}</span>}
      <span className="band-chip__title">{activity.title}</span>
    </button>
  );
}

export function WeekCalendar({
  days,
  today,
  nowMinutes,
  activities,
  daily,
  onCreate,
  onOpen,
  onMove,
  onToggleDaily,
  onAddDaily,
  onRemoveDaily,
}: Props) {
  const { t, intl } = useI18n();
  const [preview, setPreview] = useState<{ date: IsoDate; start: number; duration: number } | null>(null);
  const units = { h: t('units.h'), min: t('units.min') };

  const byDay = new Map(days.map((d) => [d, activities.filter((a) => a.date === d)]));
  const anyAllDay = activities.some((a) => a.date && days.includes(a.date) && !a.start);

  function startFor(event: DragEvent<HTMLElement>) {
    const info = currentDrag();
    if (!info) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    const raw = minuteAt(event.clientY - rect.top, PX_PER_MIN, DAY_START) - info.grabOffset;
    const snapped = Math.round(raw / 15) * 15;
    const start = Math.max(0, Math.min(24 * 60 - info.duration, snapped));
    return { start, duration: info.duration };
  }

  function onDragOver(event: DragEvent<HTMLDivElement>, date: IsoDate) {
    if (!currentDrag()) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const next = startFor(event);
    if (next && (preview?.date !== date || preview.start !== next.start)) setPreview({ date, ...next });
  }

  function onDrop(event: DragEvent<HTMLDivElement>, date: IsoDate) {
    event.preventDefault();
    const id = currentDrag()?.id ?? event.dataTransfer.getData(DRAG_TYPE);
    const next = startFor(event);
    setPreview(null);
    stopDragging();
    const activity = activities.find((a) => a.id === id);
    if (activity && next) onMove(activity, date, next.start);
  }

  function startDrag(event: DragEvent<HTMLElement>, activity: Activity, duration: number) {
    const rect = event.currentTarget.getBoundingClientRect();
    startDragging({ id: activity.id, duration, grabOffset: Math.max(0, (event.clientY - rect.top) / PX_PER_MIN) });
    event.dataTransfer.setData(DRAG_TYPE, activity.id);
    event.dataTransfer.setData('text/plain', activity.title);
    event.dataTransfer.effectAllowed = 'move';
  }

  const label = (key: Parameters<typeof t>[0]) => (
    <div className="cal__label">
      <span>{t(key)}</span>
    </div>
  );

  return (
    <div className="cal-scroll">
      <div className="cal" style={{ ['--days' as string]: days.length }}>
        {/* Day headers */}
        <div className="cal__corner" />
        {days.map((date) => {
          const isToday = date === today;
          return (
            <div key={date} className={`cal__head ${isToday ? 'is-today' : ''}`} aria-current={isToday ? 'date' : undefined}>
              <span className="micro">{formatDate(date, intl, { weekday: 'short' })}</span>
              <span className="cal__date">{formatDate(date, intl, { day: 'numeric' })}</span>
              <span className="cal__month">{isToday ? t('common.today') : formatDate(date, intl, { month: 'short' })}</span>
            </div>
          );
        })}

        {/* Priorities of the day: three lines, like the worksheet */}
        {label('daily.title')}
        {days.map((date) => (
          <DailyCell
            key={date}
            date={date}
            items={daily.filter((d) => d.date === date)}
            onToggle={onToggleDaily}
            onAdd={onAddDaily}
            onRemove={onRemoveDaily}
          />
        ))}

        {anyAllDay && (
          <>
            {label('planner.allDay')}
            {days.map((date) => (
              <div key={date} className="cal__band cal__band--allday">
                {(byDay.get(date) ?? [])
                  .filter((a) => !a.start)
                  .map((a) => (
                    <BandChip key={a.id} activity={a} onOpen={onOpen} />
                  ))}
              </div>
            ))}
          </>
        )}

        {/* Morning, before the ruled hours */}
        {label('planner.morning')}
        {days.map((date) => (
          <div
            key={date}
            className="cal__band cal__band--morning"
            onClick={() => onCreate({ date, start: '07:00', end: '08:00' })}
          >
            {(byDay.get(date) ?? [])
              .filter((a) => isTimed(a) && toMinutes(a.end) <= DAY_START)
              .map((a) => (
                <BandChip key={a.id} activity={a} onOpen={onOpen} />
              ))}
          </div>
        ))}

        {/* 08:00–20:00 */}
        <div className="cal__hours" style={{ height: SLOTS * SLOT_PX }} aria-hidden="true">
          {HOURS.map((hour) => (
            <span key={hour} className="cal__hour tabular" style={{ top: (hour * 60 - DAY_START) * PX_PER_MIN }}>
              {String(hour).padStart(2, '0')}:00
            </span>
          ))}
        </div>
        {days.map((date) => {
          const dayActivities = byDay.get(date) ?? [];
          const timed = dayActivities.filter(isTimed);
          const placements = layoutDay(
            timed.map((a) => ({ id: a.id, start: toMinutes(a.start), end: toMinutes(a.end) })),
            [DAY_START, DAY_END],
          );
          const showNow = date === today && nowMinutes >= DAY_START && nowMinutes <= DAY_END;
          return (
            <div
              key={date}
              className={`cal__col ${date === today ? 'is-today' : ''}`}
              style={{ height: SLOTS * SLOT_PX }}
              onDragOver={(event) => onDragOver(event, date)}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) setPreview(null);
              }}
              onDrop={(event) => onDrop(event, date)}
            >
              {Array.from({ length: SLOTS }, (_, i) => {
                const start = DAY_START + i * SLOT_MIN;
                return (
                  <div
                    key={i}
                    className={`cal__slot ${i % 2 === 1 ? 'cal__slot--half' : ''}`}
                    aria-hidden="true"
                    onClick={() => onCreate({ date, start: fromMinutes(start), end: fromMinutes(start + 60) })}
                  />
                );
              })}

              {placements.map((p) => {
                const a = timed.find((x) => x.id === p.id)!;
                const height = (p.bottom - p.top) * PX_PER_MIN - 2;
                const duration = toMinutes(a.end) - toMinutes(a.start);
                return (
                  <button
                    key={a.id}
                    type="button"
                    draggable
                    className={`event event--${a.category} ${a.done ? 'is-done' : ''} ${height < 30 ? 'is-compact' : ''}`}
                    style={{
                      top: (p.top - DAY_START) * PX_PER_MIN + 1,
                      height,
                      left: `calc(${(p.lane / p.lanes) * 100}% + 2px)`,
                      width: `calc(${100 / p.lanes}% - 4px)`,
                    }}
                    aria-label={`${a.title}, ${a.start}–${a.end}, ${t(`categories.${a.category}`)}${a.done ? `, ${t('activity.done')}` : ''}`}
                    title={`${a.title} · ${a.start}–${a.end}`}
                    onClick={() => onOpen(a)}
                    onDragStart={(event) => startDrag(event, a, duration)}
                    onDragEnd={() => {
                      stopDragging();
                      setPreview(null);
                    }}
                  >
                    {p.clippedStart && <span className="event__clip">↑ {a.start}</span>}
                    <span className="event__title">
                      {a.done && <Icon name="check" size={12} />}
                      {a.title}
                    </span>
                    {height >= 40 && (
                      <span className="event__time tabular">
                        {a.start}–{a.end}
                      </span>
                    )}
                    {height >= 58 && a.category === 'renewal' && a.dimension && (
                      <span className="event__meta">{t(`dimensions.${a.dimension}`)}</span>
                    )}
                    {p.clippedEnd && <span className="event__clip">↓ {a.end}</span>}
                  </button>
                );
              })}

              {preview?.date === date && (
                <div
                  className="cal__preview"
                  style={{
                    top: Math.max(0, (preview.start - DAY_START) * PX_PER_MIN),
                    height: Math.max(SLOT_PX / 2, preview.duration * PX_PER_MIN - 2),
                  }}
                  aria-hidden="true"
                >
                  <span className="tabular">{fromMinutes(preview.start)}</span>
                </div>
              )}

              {showNow && (
                <div className="now-line" style={{ top: (nowMinutes - DAY_START) * PX_PER_MIN }} title={t('time.now')} aria-hidden="true" />
              )}
            </div>
          );
        })}

        {/* Evening, in the night tone */}
        {label('planner.evening')}
        {days.map((date) => (
          <div key={date} className="cal__band cal__band--evening" onClick={() => onCreate({ date, start: '20:00', end: '21:00' })}>
            {(byDay.get(date) ?? [])
              .filter((a) => isTimed(a) && toMinutes(a.start) >= DAY_END)
              .map((a) => (
                <BandChip key={a.id} activity={a} onOpen={onOpen} />
              ))}
          </div>
        ))}

        {/* Free time and load */}
        <div className="cal__corner" />
        {days.map((date) => {
          const free = freeMinutes(activities, date);
          const { planned } = dayTotals(activities, date);
          const full = planned > FULL_DAY_MINUTES;
          return (
            <div key={date} className={`cal__foot ${full ? 'is-full' : ''}`}>
              <span>{t('planner.free', { time: formatDuration(free, units) })}</span>
              {full && (
                <span className="cal__full" title={t('planner.dayFull')}>
                  <Icon name="alert" size={14} />
                  <span className="visually-hidden">{t('planner.dayFull')}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
