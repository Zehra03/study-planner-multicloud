import { useId, useState } from 'react';
import { Checkbox } from '../../components/ui/Checkbox';
import { Dialog } from '../../components/ui/Dialog';
import { SelectField, TextAreaField, TextField } from '../../components/ui/Field';
import { useI18n } from '../../i18n';
import { useCreate, useGoals, useRemove, useRoles, useTasks, useUpdate } from '../../lib/queries';
import type { Quadrant, Task } from '../../lib/types';
import { useToday } from '../../lib/useNow';
import { FormFrame } from './FormFrame';
import { courseList, goalOptions, quadrantOptions, roleOptions } from './options';
import { mondayOf } from '../../lib/dates';

function TaskForm({ task, quadrant, onDone }: { task?: Task; quadrant?: Quadrant | null; onDone: () => void }) {
  const { t } = useI18n();
  const { today } = useToday();
  const roles = useRoles();
  const goals = useGoals();
  const tasks = useTasks();
  const create = useCreate('tasks');
  const update = useUpdate('tasks');
  const remove = useRemove('tasks');
  const coursesId = useId();

  const [title, setTitle] = useState(task?.title ?? '');
  const [course, setCourse] = useState(task?.course ?? '');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '');
  const [q, setQ] = useState(String(task?.quadrant ?? quadrant ?? ''));
  const [roleId, setRoleId] = useState(task?.roleId ?? '');
  const [goalId, setGoalId] = useState(task?.goalId ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [done, setDone] = useState(task?.done ?? false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const clean = title.trim();
    if (!clean) {
      setError(t('common.required'));
      return;
    }
    const fields = {
      title: clean,
      course: course.trim(),
      dueDate: dueDate || null,
      quadrant: q ? (Number(q) as Quadrant) : null,
      roleId: roleId || null,
      goalId: goalId || null,
      notes: notes.trim(),
    };
    try {
      if (task) await update.mutateAsync({ id: task.id, patch: { ...fields, done } });
      else await create.mutateAsync(fields);
      onDone();
    } catch {
      // the mutation shows the error
    }
  }

  async function onDelete() {
    if (!task) return;
    try {
      await remove.mutateAsync(task.id);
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
      onDelete={task ? onDelete : undefined}
      deleting={remove.isPending}
      deleteLabel={t('tasks.remove')}
      deleteConfirm={task ? t('tasks.removeConfirm', { title: task.title }) : undefined}
    >
      <TextField
        label={t('tasks.title')}
        placeholder={t('tasks.titlePlaceholder')}
        value={title}
        maxLength={200}
        autoFocus
        error={error}
        onChange={(event) => {
          setTitle(event.target.value);
          setError(null);
        }}
      />
      <div className="field-row">
        <TextField
          label={t('tasks.course')}
          optional
          placeholder={t('activity.coursePlaceholder')}
          value={course}
          maxLength={100}
          list={coursesId}
          onChange={(event) => setCourse(event.target.value)}
        />
        <TextField
          label={t('tasks.dueDate')}
          optional
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
        />
      </div>
      <datalist id={coursesId}>
        {courseList(tasks.data).map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <SelectField label={t('quadrants.label')} value={q} options={quadrantOptions(t)} onChange={(event) => setQ(event.target.value)} />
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
          options={goalOptions(goals.data, t, { roleId: roleId || null, weekStart: mondayOf(today) })}
          onChange={(event) => setGoalId(event.target.value)}
        />
      </div>
      <TextAreaField
        label={t('tasks.notes')}
        optional
        value={notes}
        maxLength={1000}
        rows={3}
        onChange={(event) => setNotes(event.target.value)}
      />
      {task && <Checkbox checked={done} onChange={setDone} label={t('activity.done')} strike={false} />}
    </FormFrame>
  );
}

export function TaskDialog({
  open,
  onClose,
  task,
  quadrant,
}: {
  open: boolean;
  onClose: () => void;
  task?: Task;
  quadrant?: Quadrant | null;
}) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={task ? t('tasks.edit') : t('tasks.new')} bare>
      <TaskForm task={task} quadrant={quadrant} onDone={onClose} />
    </Dialog>
  );
}
