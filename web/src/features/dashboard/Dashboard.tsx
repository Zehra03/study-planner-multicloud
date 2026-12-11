import { useMsal } from '@azure/msal-react';
import { useState, type FormEvent } from 'react';
import { isEnabled, Link } from '../../app/router';
import { Icon } from '../../components/brand/Icon';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { EmptyState, ErrorState, ProgressBar, Skeleton, SkeletonRows } from '../../components/ui/Feedback';
import { Menu } from '../../components/ui/Menu';
import { FlowRibbon, Sheet } from '../../components/ui/Page';
import { useToast } from '../../components/ui/Toast';
import { RenewalQuarters } from '../../components/viz/RenewalQuarters';
import { WeekPanes } from '../../components/viz/WeekPanes';
import { useI18n } from '../../i18n';
import { addDays, daysBetween, formatDate, formatHours, isoWeek, mondayOf, weekDays } from '../../lib/dates';
import { byOrder, dayTotals, goalsById, isTimed, nextOrder, quadrantMinutes, rolesById, weekGoals } from '../../lib/planning';
import { useCreate, useGoals, useProfile, useRoles, useTasks, useUpdate, useWeek } from '../../lib/queries';
import type { Activity, DailyPriority, IsoDate, Task } from '../../lib/types';
import { useToday } from '../../lib/useNow';
import { ActivityDialog, type ActivityDefaults } from '../shared/ActivityDialog';
import { GoalDialog } from '../shared/GoalDialog';
import { TaskDialog } from '../shared/TaskDialog';
import { Welcome } from './Welcome';
import './dashboard.css';

type DialogState =
  | { kind: 'task'; task?: Task }
  | { kind: 'activity'; activity?: Activity; defaults?: ActivityDefaults }
  | { kind: 'goal' }
  | null;

function greetingKey(hour: number) {
  if (hour >= 5 && hour < 12) return 'time.greeting.morning' as const;
  if (hour >= 12 && hour < 18) return 'time.greeting.day' as const;
  if (hour >= 18 && hour < 23) return 'time.greeting.evening' as const;
  return 'time.greeting.night' as const;
}

/** The first sentence of the mission, kept short for the header. */
function missionLine(mission: string) {
  const first = mission.trim().split(/(?<=[.!?])\s+/)[0] ?? '';
  return first.length > 220 ? `${first.slice(0, 217).trimEnd()}…` : first;
}

function TodayPriorities({ today, items }: { today: IsoDate; items: DailyPriority[] }) {
  const { t } = useI18n();
  const toast = useToast();
  const create = useCreate('daily');
  const update = useUpdate('daily');
  const roles = rolesById(useRoles().data);
  const goals = goalsById(useGoals().data);
  const [text, setText] = useState('');
  const sorted = [...items].sort(byOrder);

  async function add(event: FormEvent) {
    event.preventDefault();
    const title = text.trim();
    if (!title) return;
    try {
      await create.mutateAsync({ date: today, title, order: nextOrder(sorted) });
      setText('');
    } catch {
      // the mutation shows the error
    }
  }

  return (
    <Sheet
      title={t('dashboard.todayPriorities')}
      meta={<span className="counter">{t('common.ratio', { done: sorted.filter((d) => d.done).length, total: sorted.length })}</span>}
      flush
    >
      {sorted.length === 0 && <EmptyState>{t('dashboard.todayEmpty')}</EmptyState>}
      {sorted.length > 0 && (
        <ol className="ruled today-list">
          {sorted.map((item, i) => {
            const role = item.roleId ? roles.get(item.roleId) : undefined;
            const goal = item.goalId ? goals.get(item.goalId) : undefined;
            return (
              <li key={item.id}>
                <span className="today-list__num" aria-hidden="true">
                  {i + 1}
                </span>
                <div className="ruled__main">
                  <Checkbox checked={item.done} onChange={(done) => update.mutate({ id: item.id, patch: { done } })} label={item.title} />
                  {(role || goal) && (
                    <div className="chip-row">
                      {role && <span className="chip">{role.name}</span>}
                      {goal && (
                        <span className="chip chip--outline">
                          <Icon name="flag" size={12} />
                          {goal.title}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {!item.done && (
                  <Menu
                    label={`${t('common.moreActions')}: ${item.title}`}
                    entries={[
                      {
                        label: t('dashboard.moveTomorrow'),
                        icon: 'arrowRight',
                        onSelect: () =>
                          update.mutate(
                            { id: item.id, patch: { date: addDays(today, 1) } },
                            { onSuccess: () => toast.success(t('dashboard.movedTomorrow')) },
                          ),
                      },
                    ]}
                  />
                )}
              </li>
            );
          })}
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

function Timeline({
  items,
  minutes,
  onOpen,
}: {
  items: Activity[];
  minutes: number;
  onOpen: (a: Activity) => void;
}) {
  const { t } = useI18n();
  const timed = items.filter(isTimed).sort((a, b) => a.start.localeCompare(b.start));
  const loose = items.filter((a) => !a.start);
  const nowIndex = timed.findIndex((a) => Number(a.end.slice(0, 2)) * 60 + Number(a.end.slice(3)) > minutes);

  return (
    <Sheet
      title={t('dashboard.timeline')}
      actions={
        <Link to="/planner#calendar" className="btn btn--ghost btn--sm">
          {t('dashboard.openPlanner')}
        </Link>
      }
      flush
    >
      {timed.length + loose.length === 0 ? (
        <EmptyState>{t('dashboard.timelineEmpty')}</EmptyState>
      ) : (
        <ol className="timeline">
          {timed.map((a, i) => (
            <li key={a.id}>
              {i === nowIndex && (
                <div className="timeline__now" aria-hidden="true">
                  <span>{t('time.now')}</span>
                </div>
              )}
              <button type="button" className={`timeline__item ${a.done ? 'is-done' : ''}`} onClick={() => onOpen(a)}>
                <span className="timeline__time tabular">
                  {a.start}
                  <span>{a.end}</span>
                </span>
                <span className={`swatch swatch--${a.category}`} aria-hidden="true" />
                <span className="timeline__title">
                  {a.done && <Icon name="check" size={14} />}
                  {a.title}
                </span>
                <span className="timeline__cat">{t(`categories.${a.category}`)}</span>
              </button>
            </li>
          ))}
          {nowIndex === -1 && timed.length > 0 && (
            <li>
              <div className="timeline__now" aria-hidden="true">
                <span>{t('time.now')}</span>
              </div>
            </li>
          )}
          {loose.map((a) => (
            <li key={a.id}>
              <button type="button" className={`timeline__item ${a.done ? 'is-done' : ''}`} onClick={() => onOpen(a)}>
                <span className="timeline__time">{t('planner.allDay')}</span>
                <span className={`swatch swatch--${a.category}`} aria-hidden="true" />
                <span className="timeline__title">{a.title}</span>
                <span className="timeline__cat">{t(`categories.${a.category}`)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </Sheet>
  );
}

function Upcoming({
  today,
  tasks,
  appointments,
  onTask,
  onActivity,
}: {
  today: IsoDate;
  tasks: Task[];
  appointments: Activity[];
  onTask: (task: Task) => void;
  onActivity: (a: Activity) => void;
}) {
  const { t, intl } = useI18n();
  const horizon = addDays(today, 7);
  const due = tasks.filter((task) => !task.done && task.dueDate && task.dueDate <= horizon);
  const appts = appointments.filter((a) => a.date && a.date >= today && a.date <= horizon && !a.done);
  const rows: { key: string; date: IsoDate; task?: Task; activity?: Activity }[] = [
    ...due.map((task) => ({ key: task.id, date: task.dueDate!, task })),
    ...appts.map((a) => ({ key: a.id, date: a.date!, activity: a })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const when = (date: IsoDate) => {
    const diff = daysBetween(today, date);
    if (diff < 0) return { text: t('dashboard.overdue'), late: true };
    if (diff === 0) return { text: t('dashboard.dueToday'), late: false };
    if (diff === 1) return { text: t('common.tomorrow'), late: false };
    return { text: t('dashboard.dueIn', { count: diff }), late: false };
  };

  return (
    <Sheet title={t('dashboard.upcoming')} flush>
      {rows.length === 0 ? (
        <EmptyState>{t('dashboard.upcomingEmpty')}</EmptyState>
      ) : (
        <ul className="ruled upcoming">
          {rows.map((row) => {
            const w = when(row.date);
            return (
              <li key={row.key}>
                <span className={`upcoming__when ${w.late ? 'is-late' : ''}`}>
                  <span className="upcoming__date tabular">{formatDate(row.date, intl, { day: 'numeric', month: 'short' })}</span>
                  <span>{w.text}</span>
                </span>
                <button
                  type="button"
                  className="upcoming__title"
                  onClick={() => (row.task ? onTask(row.task) : row.activity && onActivity(row.activity))}
                >
                  {row.task ? row.task.title : row.activity?.title}
                </button>
                <span className="chip-row">
                  {row.activity && <span className="chip chip--outline">{t('dashboard.appointment')}</span>}
                  {row.activity?.start && <span className="chip">{row.activity.start}</span>}
                  {row.task?.course && <span className="chip">{row.task.course}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Sheet>
  );
}

export function Dashboard() {
  const { t, intl } = useI18n();
  const { instance, accounts } = useMsal();
  const { today, minutes, hour } = useToday();
  const monday = mondayOf(today);
  const profile = useProfile();
  const roles = useRoles();
  const goals = useGoals();
  const tasks = useTasks();
  const week = useWeek(monday);
  const nextWeek = useWeek(addDays(monday, 7));
  const [dialog, setDialog] = useState<DialogState>(null);
  const close = () => setDialog(null);

  const account = instance.getActiveAccount() ?? accounts[0];
  const firstName = (account?.name ?? '').split(/\s+/)[0];
  const bundle = week.data;
  const activities = bundle?.activities ?? [];
  const todayActivities = activities.filter((a) => a.date === today);
  const appointments = [...activities, ...(nextWeek.data?.activities ?? [])].filter((a) => a.category === 'appointment');
  const goalsThisWeek = weekGoals(goals.data, monday);
  const priorities = bundle?.priorities ?? [];
  const audit = quadrantMinutes(activities);
  const bigRocksWaiting = activities.filter((a) => !a.date && a.category === 'bigRock').length;
  const mission = profile.data?.mission ?? '';
  const roleList = [...(roles.data ?? [])].sort(byOrder);

  const showWelcome =
    profile.data && roles.data && !profile.data.onboardingDone && (roles.data.length === 0 || !profile.data.mission.trim());

  return (
    <div className="page dash">
      <header className="dash__hero">
        <div className="dash__date" aria-hidden="true">
          <span className="dash__day">{formatDate(today, intl, { day: 'numeric' })}</span>
          <span className="dash__date-text">
            <span>{formatDate(today, intl, { weekday: 'long' })}</span>
            <span className="micro">
              {formatDate(today, intl, { month: 'long', year: 'numeric' })} · {t('time.week', { week: isoWeek(today).week })}
            </span>
          </span>
        </div>
        <div className="dash__greet">
          <h1 className="dash__title" id="page-title" tabIndex={-1}>
            {t(greetingKey(hour))}
            {firstName && `, ${firstName}`}
          </h1>
          {profile.isPending ? (
            <Skeleton height={22} width="70%" />
          ) : mission.trim() ? (
            <blockquote className="dash__mission">
              <p>{missionLine(mission)}</p>
              <Link to="/mission" className="dash__mission-link">
                {t('nav.mission')}
                <Icon name="arrowRight" size={14} />
              </Link>
            </blockquote>
          ) : (
            <p className="dash__invite">
              {t('dashboard.missionInvite')} <Link to="/mission">{t('dashboard.writeMission')}</Link>
            </p>
          )}
        </div>
        <Link to="/planner" className="btn btn--primary dash__cta">
          <Icon name="calendar" size={18} />
          {t('dashboard.planWeek')}
        </Link>
      </header>

      <FlowRibbon />

      {showWelcome && <Welcome hasRoles={(roles.data?.length ?? 0) > 0} hasMission={Boolean(mission.trim())} />}

      <div className="dash__grid">
        <div className="dash__main">
          {week.isError ? (
            <ErrorState error={week.error} onRetry={() => void week.refetch()} />
          ) : week.isPending ? (
            <div className="sheet">
              <SkeletonRows rows={4} />
            </div>
          ) : (
            <>
              <TodayPriorities today={today} items={(bundle?.daily ?? []).filter((d) => d.date === today)} />
              <Timeline items={todayActivities} minutes={minutes} onOpen={(activity) => setDialog({ kind: 'activity', activity })} />
            </>
          )}
          <Upcoming
            today={today}
            tasks={tasks.data ?? []}
            appointments={appointments}
            onTask={(task) => setDialog({ kind: 'task', task })}
            onActivity={(activity) => setDialog({ kind: 'activity', activity })}
          />
        </div>

        <aside className="dash__side">
          <div className="quick" role="group" aria-label={t('dashboard.quickActions')}>
            <Button size="sm" icon="plus" onClick={() => setDialog({ kind: 'task' })}>
              {t('dashboard.quick.task')}
            </Button>
            <Button
              size="sm"
              icon="calendar"
              onClick={() => setDialog({ kind: 'activity', defaults: { date: today, start: '09:00', end: '10:00' } })}
            >
              {t('dashboard.quick.activity')}
            </Button>
            <Button size="sm" icon="flag" onClick={() => setDialog({ kind: 'goal' })}>
              {t('dashboard.quick.goal')}
            </Button>
            {isEnabled('daily') && (
              <Link to="/daily" className="btn btn--secondary btn--sm">
                <Icon name="moon" size={16} />
                {t('dashboard.quick.review')}
              </Link>
            )}
            {isEnabled('materials') && (
              <Link to="/materials" className="btn btn--secondary btn--sm">
                <Icon name="upload" size={16} />
                {t('dashboard.quick.material')}
              </Link>
            )}
          </div>

          <Sheet title={t('dashboard.weekWindow')} hint={t('dashboard.weekWindowHint')}>
            {week.isPending ? (
              <Skeleton height={190} />
            ) : (
              <WeekPanes today={today} days={weekDays(monday).map((date) => ({ date, ...dayTotals(activities, date) }))} />
            )}
          </Sheet>

          <Sheet
            title={t('dashboard.weekPriorities')}
            actions={
              <Link to="/planner#priorities" className="btn btn--ghost btn--sm">
                {t('common.open')}
              </Link>
            }
          >
            {priorities.length === 0 ? (
              <p className="muted">{t('dashboard.weekPrioritiesEmpty')}</p>
            ) : (
              <ProgressBar
                value={priorities.filter((p) => p.done).length}
                max={priorities.length}
                label={t('dashboard.completed')}
              />
            )}
          </Sheet>

          <Sheet title={t('dashboard.rolesProgress')}>
            {goalsThisWeek.length === 0 ? (
              <p className="muted">{t('dashboard.rolesProgressEmpty')}</p>
            ) : (
              <div className="stack">
                {roleList
                  .map((role) => ({ role, items: goalsThisWeek.filter((g) => g.roleId === role.id) }))
                  .filter(({ items }) => items.length > 0)
                  .map(({ role, items }) => (
                    <ProgressBar key={role.id} label={role.name} value={items.filter((g) => g.done).length} max={items.length} />
                  ))}
              </div>
            )}
          </Sheet>

          <Sheet title={t('dashboard.quadrantTwo')} hint={audit.total > 0 ? t('dashboard.quadrantTwoHint') : undefined}>
            {audit.total === 0 ? (
              <p className="muted">{t('dashboard.quadrantTwoEmpty')}</p>
            ) : (
              <ProgressBar
                label={t('quadrants.name.q2')}
                value={audit.byQuadrant[2]}
                max={audit.total}
                valueText={t('dashboard.quadrantTwoValue', {
                  hours: formatHours(audit.byQuadrant[2], intl),
                  total: formatHours(audit.total, intl),
                })}
              />
            )}
          </Sheet>

          <Sheet title={t('dashboard.renewalBalance')}>
            <RenewalQuarters activities={activities} />
          </Sheet>
        </aside>
      </div>

      <TaskDialog open={dialog?.kind === 'task'} onClose={close} task={dialog?.kind === 'task' ? dialog.task : undefined} />
      <ActivityDialog
        open={dialog?.kind === 'activity'}
        onClose={close}
        weekStart={dialog?.kind === 'activity' && dialog.activity?.weekStart ? dialog.activity.weekStart : monday}
        activity={dialog?.kind === 'activity' ? dialog.activity : undefined}
        defaults={dialog?.kind === 'activity' ? dialog.defaults : undefined}
        bigRocksWaiting={bigRocksWaiting}
      />
      <GoalDialog open={dialog?.kind === 'goal'} onClose={close} defaults={{ horizon: 'week', weekStart: monday }} />
    </div>
  );
}
