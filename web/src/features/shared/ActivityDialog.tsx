import { useId, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Checkbox, Segmented } from '../../components/ui/Checkbox';
import { Dialog } from '../../components/ui/Dialog';
import { SelectField, TextField } from '../../components/ui/Field';
import { Notice } from '../../components/ui/Feedback';
import { useI18n } from '../../i18n';
import { formatDate, fromMinutes, toMinutes, weekDays } from '../../lib/dates';
import { useCreate, useGoals, useRemove, useRoles, useTasks, useUpdate } from '../../lib/queries';
import {
  CATEGORIES,
  DIMENSIONS,
  type Activity,
  type Category,
  type Dimension,
  type Draft,
  type IsoDate,
  type Quadrant,
} from '../../lib/types';
import { FormFrame } from './FormFrame';
import { courseList, durationOptions, goalOptions, quadrantOptions, roleOptions, taskOptions } from './options';

export type ActivityDefaults = Partial<
  Pick<Activity, 'title' | 'category' | 'date' | 'start' | 'end' | 'durationMin' | 'roleId' | 'goalId' | 'taskId' | 'course' | 'quadrant' | 'dimension'>
>;

interface FormProps {
  weekStart: IsoDate;
  activity?: Activity;
  defaults?: ActivityDefaults;
  bigRocksWaiting: number;
  onShowTray?: () => void;
  onDone: () => void;
}

function ActivityForm({ weekStart, activity, defaults, bigRocksWaiting, onShowTray, onDone }: FormProps) {
  const { t, intl } = useI18n();
  const roles = useRoles();
  const goals = useGoals();
  const tasks = useTasks();
  const create = useCreate('activities');
  const update = useUpdate('activities');
  const remove = useRemove('activities');
  const coursesId = useId();

  const initial = { ...defaults, ...activity };
  const initialStart = initial.start ?? '09:00';
  const [title, setTitle] = useState(initial.title ?? '');
  const [category, setCategory] = useState<Category>(initial.category ?? 'bigRock');
  const [day, setDay] = useState<string>(initial.date ?? '');
  const [timed, setTimed] = useState(activity ? Boolean(activity.start) : true);
  const [start, setStart] = useState(initialStart);
  const [end, setEnd] = useState(initial.end ?? fromMinutes(toMinutes(initialStart) + (initial.durationMin ?? 60)));
  const [duration, setDuration] = useState(String(initial.durationMin ?? 60));
  const [roleId, setRoleId] = useState(initial.roleId ?? '');
  const [goalId, setGoalId] = useState(initial.goalId ?? '');
  const [taskId, setTaskId] = useState(initial.taskId ?? '');
  const [course, setCourse] = useState(initial.course ?? '');
  const [dimension, setDimension] = useState<string>(initial.dimension ?? '');
  const [quadrant, setQuadrant] = useState(initial.quadrant ? String(initial.quadrant) : '');
  const [done, setDone] = useState(activity?.done ?? false);
  const [errors, setErrors] = useState<{ title?: string; time?: string; dimension?: string }>({});

  const days = weekDays(weekStart);
  const dayOptions = [
    ...(day && !days.includes(day) ? [day] : []),
    ...days,
  ].map((d) => ({ value: d, label: formatDate(d, intl, { weekday: 'long', day: 'numeric', month: 'long' }) }));
  dayOptions.push({ value: '', label: t('activity.unscheduled') });

  const showRocksFirst = !activity && category !== 'bigRock' && bigRocksWaiting > 0;

  function validate() {
    const next: typeof errors = {};
    if (!title.trim()) next.title = t('activity.titleRequired');
    if (day && timed) {
      const minutes = toMinutes(end) - toMinutes(start);
      if (minutes < 15) next.time = t('activity.endAfterStart');
      else if (minutes > 720) next.time = t('activity.tooLong');
    }
    if (category === 'renewal' && !dimension) next.dimension = t('activity.dimensionRequired');
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit() {
    if (!validate()) return;
    const withTime = Boolean(day) && timed;
    const fields: Draft<'activities'> = {
      title: title.trim(),
      category,
      date: day || null,
      start: withTime ? start : null,
      end: withTime ? end : null,
      roleId: roleId || null,
      goalId: goalId || null,
      taskId: taskId || null,
      course: course.trim(),
      dimension: category === 'renewal' ? (dimension as Dimension) : null,
      quadrant: quadrant ? (Number(quadrant) as Quadrant) : null,
    };
    if (!withTime) fields.durationMin = Number(duration);
    if (!day) fields.weekStart = weekStart;
    try {
      if (activity) await update.mutateAsync({ id: activity.id, patch: { ...fields, done } });
      else await create.mutateAsync(fields);
      onDone();
    } catch {
      // the mutation shows the error
    }
  }

  async function onDelete() {
    if (!activity) return;
    try {
      await remove.mutateAsync(activity.id);
      onDone();
    } catch {
      // the mutation shows the error
    }
  }

  return (
    <FormFrame
      onSubmit={submit}
      onCancel={onDone}
      busy={create.isPending || update.isPending}
      onDelete={activity ? onDelete : undefined}
      deleting={remove.isPending}
      deleteLabel={t('activity.remove')}
      deleteConfirm={activity ? t('activity.removeConfirm', { title: activity.title }) : undefined}
    >
      <TextField
        label={t('activity.title')}
        placeholder={t('activity.titlePlaceholder')}
        value={title}
        maxLength={200}
        autoFocus
        error={errors.title}
        onChange={(event) => setTitle(event.target.value)}
      />

      <div className="field">
        <span className="field__label">{t('categories.label')}</span>
        <Segmented<Category>
          label={t('categories.label')}
          value={category}
          onChange={setCategory}
          options={CATEGORIES.map((c) => ({
            value: c,
            label: (
              <>
                <span className={`swatch swatch--${c}`} aria-hidden="true" />
                {t(`categories.${c}`)}
              </>
            ),
          }))}
        />
      </div>

      {showRocksFirst && (
        <Notice icon="rock">
          <span>{t('activity.bigRocksFirst', { count: bigRocksWaiting })}</span>
          {onShowTray && (
            <Button size="sm" variant="secondary" onClick={onShowTray}>
              {t('planner.bigRocks')}
            </Button>
          )}
        </Notice>
      )}

      <div className="field-row">
        <SelectField label={t('activity.day')} value={day} options={dayOptions} onChange={(event) => setDay(event.target.value)} />
        {day ? (
          <div className="field field--check">
            <Checkbox checked={timed} onChange={setTimed} label={t('activity.timed')} strike={false} />
          </div>
        ) : (
          <SelectField
            label={t('activity.duration')}
            value={duration}
            options={durationOptions(t)}
            onChange={(event) => setDuration(event.target.value)}
          />
        )}
      </div>

      {day &&
        (timed ? (
          <div className="field-row">
            <TextField
              label={t('activity.start')}
              type="time"
              step={900}
              value={start}
              error={errors.time}
              onChange={(event) => setStart(event.target.value)}
            />
            <TextField label={t('activity.end')} type="time" step={900} value={end} onChange={(event) => setEnd(event.target.value)} />
          </div>
        ) : (
          <SelectField
            label={t('activity.duration')}
            value={duration}
            options={durationOptions(t)}
            onChange={(event) => setDuration(event.target.value)}
          />
        ))}

      {category === 'renewal' && (
        <SelectField
          label={t('dimensions.label')}
          value={dimension}
          error={errors.dimension}
          options={[
            { value: '', label: '—', disabled: true },
            ...DIMENSIONS.map((d) => ({ value: d, label: `${t(`dimensions.${d}`)} · ${t(`dimensions.hints.${d}`)}` })),
          ]}
          onChange={(event) => setDimension(event.target.value)}
        />
      )}

      <div className="field-row">
        <SelectField
          label={t('activity.role')}
          optional
          value={roleId}
          options={roleOptions(roles.data, t)}
          onChange={(event) => {
            setRoleId(event.target.value);
            setGoalId('');
          }}
        />
        <SelectField
          label={t('activity.goal')}
          optional
          value={goalId}
          options={goalOptions(goals.data, t, { roleId: roleId || null, weekStart })}
          onChange={(event) => setGoalId(event.target.value)}
        />
      </div>

      <div className="field-row">
        <SelectField
          label={t('activity.task')}
          optional
          value={taskId}
          options={taskOptions(tasks.data, t, activity?.taskId)}
          onChange={(event) => setTaskId(event.target.value)}
        />
        <TextField
          label={t('activity.course')}
          optional
          placeholder={t('activity.coursePlaceholder')}
          value={course}
          maxLength={100}
          list={coursesId}
          onChange={(event) => setCourse(event.target.value)}
        />
        <datalist id={coursesId}>
          {courseList(tasks.data).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>

      <SelectField
        label={t('quadrants.label')}
        optional
        value={quadrant}
        options={quadrantOptions(t)}
        hint={category === 'bigRock' || category === 'renewal' ? t('activity.quadrantHint') : undefined}
        onChange={(event) => setQuadrant(event.target.value)}
      />

      {activity && <Checkbox checked={done} onChange={setDone} label={t('activity.done')} strike={false} />}
    </FormFrame>
  );
}

export function ActivityDialog({
  open,
  onClose,
  ...form
}: Omit<FormProps, 'onDone' | 'bigRocksWaiting'> & { open: boolean; onClose: () => void; bigRocksWaiting?: number }) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={form.activity ? t('activity.edit') : t('activity.new')} bare wide>
      <ActivityForm {...form} bigRocksWaiting={form.bigRocksWaiting ?? 0} onDone={onClose} />
    </Dialog>
  );
}
