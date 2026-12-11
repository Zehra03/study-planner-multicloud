import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { setSearchParam, useLocation } from '../../app/router';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState, Skeleton } from '../../components/ui/Feedback';
import { PageHeader, Sheet } from '../../components/ui/Page';
import { useToast } from '../../components/ui/Toast';
import { useI18n } from '../../i18n';
import { addDays, formatDate, formatWeekRange, fromMinutes, isIsoDate, isoWeek, mondayOf, toMinutes, weekDays } from '../../lib/dates';
import { goalsById, isTimed, nextOrder, rolesById, weekGoals } from '../../lib/planning';
import { prefetchWeek, useCreate, useGoals, useRemove, useRoles, useUpdate, useWeek } from '../../lib/queries';
import { CATEGORIES, type Activity, type DailyPriority, type Goal, type IsoDate, type Priority } from '../../lib/types';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { useToday } from '../../lib/useNow';
import { ActivityDialog, type ActivityDefaults } from '../shared/ActivityDialog';
import { GoalDialog, type GoalDefaults } from '../shared/GoalDialog';
import { PriorityDialog } from '../shared/PriorityDialog';
import { BigRocks, Priorities, RolesGoals, Ritual, Saw, WeekNav, showTray } from './sections';
import { WeekCalendar } from './WeekCalendar';
import './planner.css';

type DialogState =
  | { kind: 'activity'; activity?: Activity; defaults?: ActivityDefaults }
  | { kind: 'goal'; goal?: Goal; defaults?: GoalDefaults }
  | { kind: 'priority'; priority: Priority }
  | null;

type ConfirmState = { title: string; message: string; run: () => Promise<unknown> } | null;

function PlannerSkeleton() {
  return (
    <div className="planner__skeleton" aria-hidden="true">
      <Skeleton height={56} />
      <div className="planner__top">
        <Skeleton height={260} />
        <Skeleton height={260} />
      </div>
      <Skeleton height={640} />
    </div>
  );
}

export function Planner() {
  const { t, intl } = useI18n();
  const client = useQueryClient();
  const toast = useToast();
  const { today, minutes } = useToday();
  const { search } = useLocation();

  const currentMonday = mondayOf(today);
  const param = search.get('week');
  const monday = param && isIsoDate(param) ? mondayOf(param) : currentMonday;
  const days = weekDays(monday);
  const defaultDay = days.includes(today) ? today : monday;

  const week = useWeek(monday);
  const roles = useRoles();
  const goals = useGoals();
  const updateActivity = useUpdate('activities');
  const removeActivity = useRemove('activities');
  const removePriority = useRemove('priorities');
  const createDaily = useCreate('daily');
  const updateDaily = useUpdate('daily');
  const removeDaily = useRemove('daily');

  const narrow = useMediaQuery('(max-width: 760px)');
  const [picked, setPicked] = useState<{ monday: IsoDate; day: IsoDate } | null>(null);
  const selectedDay = picked?.monday === monday ? picked.day : defaultDay;

  const [dialog, setDialog] = useState<DialogState>(null);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const close = () => setDialog(null);

  // The weeks on either side are one click away; load them in the background.
  useEffect(() => {
    void prefetchWeek(client, addDays(monday, 7));
    void prefetchWeek(client, addDays(monday, -7));
  }, [client, monday]);

  const setWeek = (next: IsoDate) => setSearchParam('week', next === currentMonday ? null : next);

  const bundle = week.data;
  const activities = bundle?.activities ?? [];
  const unscheduled = activities.filter((a) => !a.date);
  const bigRocksWaiting = unscheduled.filter((a) => a.category === 'bigRock').length;
  const roleMap = rolesById(roles.data);
  const goalMap = goalsById(goals.data);
  const newDay = narrow ? selectedDay : defaultDay;

  function moveActivity(activity: Activity, date: IsoDate, startMin: number) {
    const duration = isTimed(activity) ? toMinutes(activity.end) - toMinutes(activity.start) : activity.durationMin;
    const wasInTray = !activity.date;
    updateActivity.mutate(
      {
        id: activity.id,
        patch: { date, start: fromMinutes(startMin), end: fromMinutes(Math.min(24 * 60, startMin + duration)) },
      },
      { onSuccess: () => toast.success(wasInTray ? t('planner.placed') : t('planner.moved')) },
    );
  }

  function askDelete(title: string, message: string, run: () => Promise<unknown>) {
    setConfirm({ title, message, run });
  }

  function addDaily(date: IsoDate, title: string) {
    const sameDay = (bundle?.daily ?? []).filter((d) => d.date === date);
    return createDaily.mutateAsync({ date, title, order: nextOrder(sameDay) });
  }

  return (
    <div className="page planner">
      <PageHeader
        eyebrow={`${t('nav.groups.plan')} · ${t('time.week', { week: isoWeek(monday).week })}`}
        title={t('planner.title')}
        lead={
          <span className="planner__range">
            {formatWeekRange(monday, intl)}
            {monday === currentMonday && <span className="chip chip--sage">{t('time.current')}</span>}
          </span>
        }
        actions={<WeekNav monday={monday} current={currentMonday} onChange={setWeek} />}
        flow="calendar"
      />

      {week.isPending ? (
        <PlannerSkeleton />
      ) : week.isError || !bundle ? (
        <ErrorState error={week.error} onRetry={() => void week.refetch()} />
      ) : (
        <>
          <Ritual monday={monday} week={bundle.week} />

          <div className="planner__top">
            <RolesGoals
              roles={roles.data ?? []}
              goals={weekGoals(goals.data, monday)}
              onAddGoal={(roleId) => setDialog({ kind: 'goal', defaults: { roleId, horizon: 'week', weekStart: monday } })}
              onEditGoal={(goal) => setDialog({ kind: 'goal', goal })}
            />
            <div className="planner__stack">
              <Priorities
                monday={monday}
                priorities={bundle.priorities}
                roles={roleMap}
                goals={goalMap}
                onEdit={(priority) => setDialog({ kind: 'priority', priority })}
                onSchedule={(p) =>
                  setDialog({
                    kind: 'activity',
                    defaults: { title: p.title, category: 'bigRock', roleId: p.roleId, goalId: p.goalId, date: newDay, start: '09:00', end: '10:00' },
                  })
                }
                onDelete={(p) =>
                  askDelete(t('priorities.remove'), t('priorities.removeConfirm', { title: p.title }), () => removePriority.mutateAsync(p.id))
                }
              />
              <BigRocks
                items={unscheduled}
                onAdd={() => setDialog({ kind: 'activity', defaults: { category: 'bigRock', date: null, durationMin: 120 } })}
                onPlace={(a) =>
                  setDialog({
                    kind: 'activity',
                    activity: { ...a, date: newDay, start: '09:00', end: fromMinutes(Math.min(24 * 60, 540 + a.durationMin)) },
                  })
                }
                onEdit={(a) => setDialog({ kind: 'activity', activity: a })}
                onDelete={(a) =>
                  askDelete(t('activity.remove'), t('activity.removeConfirm', { title: a.title }), () => removeActivity.mutateAsync(a.id))
                }
              />
            </div>
          </div>

          <Sheet
            id="calendar"
            title={t('planner.calendar')}
            actions={
              <Button
                size="sm"
                variant="primary"
                icon="plus"
                onClick={() => setDialog({ kind: 'activity', defaults: { date: newDay, start: '09:00', end: '10:00' } })}
              >
                {t('planner.addActivity')}
              </Button>
            }
            flush
          >
            <div className="cal-toolbar">
              <ul className="legend" aria-label={t('planner.legend')}>
                {CATEGORIES.map((c) => (
                  <li key={c} className="legend__item">
                    <span className={`swatch swatch--${c}`} aria-hidden="true" />
                    {t(`categories.${c}`)}
                  </li>
                ))}
                <li className="legend__item">
                  <span className="swatch swatch--free" aria-hidden="true" />
                  {t('categories.free')}
                </li>
              </ul>
              <p className="cal-toolbar__hint">{t('planner.dragHint')}</p>
            </div>

            {narrow && (
              <div className="day-chips">
                {days.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="day-chip"
                    aria-pressed={d === selectedDay}
                    aria-label={t('planner.showDay', { day: formatDate(d, intl, { weekday: 'long', day: 'numeric', month: 'long' }) })}
                    onClick={() => setPicked({ monday, day: d })}
                  >
                    <span className="micro">{formatDate(d, intl, { weekday: 'short' })}</span>
                    <span className="day-chip__num">{formatDate(d, intl, { day: 'numeric' })}</span>
                    {d === today && <span className="day-chip__dot" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}

            <WeekCalendar
              days={narrow ? [selectedDay] : days}
              today={today}
              nowMinutes={minutes}
              activities={activities}
              daily={bundle.daily}
              onCreate={(defaults) => setDialog({ kind: 'activity', defaults })}
              onOpen={(activity) => setDialog({ kind: 'activity', activity })}
              onMove={moveActivity}
              onToggleDaily={(item: DailyPriority, done) => updateDaily.mutate({ id: item.id, patch: { done } })}
              onAddDaily={addDaily}
              onRemoveDaily={(item) => removeDaily.mutate(item.id)}
            />
          </Sheet>

          <Saw
            monday={monday}
            week={bundle.week}
            activities={activities}
            onAdd={(dimension) =>
              setDialog({ kind: 'activity', defaults: { category: 'renewal', dimension, date: newDay, start: '18:00', end: '19:00' } })
            }
            onOpen={(activity) => setDialog({ kind: 'activity', activity })}
          />
        </>
      )}

      <ActivityDialog
        open={dialog?.kind === 'activity'}
        onClose={close}
        weekStart={monday}
        activity={dialog?.kind === 'activity' ? dialog.activity : undefined}
        defaults={dialog?.kind === 'activity' ? dialog.defaults : undefined}
        bigRocksWaiting={bigRocksWaiting}
        onShowTray={() => {
          close();
          showTray();
        }}
      />
      <GoalDialog
        open={dialog?.kind === 'goal'}
        onClose={close}
        goal={dialog?.kind === 'goal' ? dialog.goal : undefined}
        defaults={dialog?.kind === 'goal' ? dialog.defaults : undefined}
      />
      <PriorityDialog
        open={dialog?.kind === 'priority'}
        onClose={close}
        priority={dialog?.kind === 'priority' ? dialog.priority : undefined}
        weekStart={monday}
        existing={bundle?.priorities ?? []}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ''}
        message={confirm?.message ?? ''}
        confirmLabel={t('common.delete')}
        onConfirm={() => confirm?.run()}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
