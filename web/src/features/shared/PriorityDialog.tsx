import { useState } from 'react';
import { Checkbox } from '../../components/ui/Checkbox';
import { Dialog } from '../../components/ui/Dialog';
import { SelectField, TextField } from '../../components/ui/Field';
import { useI18n } from '../../i18n';
import { nextOrder } from '../../lib/planning';
import { useCreate, useGoals, useRemove, useRoles, useUpdate } from '../../lib/queries';
import type { IsoDate, Priority } from '../../lib/types';
import { FormFrame } from './FormFrame';
import { goalOptions, roleOptions } from './options';

function PriorityForm({
  priority,
  weekStart,
  existing,
  onDone,
}: {
  priority?: Priority;
  weekStart: IsoDate;
  existing: Priority[];
  onDone: () => void;
}) {
  const { t } = useI18n();
  const roles = useRoles();
  const goals = useGoals();
  const create = useCreate('priorities');
  const update = useUpdate('priorities');
  const remove = useRemove('priorities');
  const [title, setTitle] = useState(priority?.title ?? '');
  const [roleId, setRoleId] = useState(priority?.roleId ?? '');
  const [goalId, setGoalId] = useState(priority?.goalId ?? '');
  const [done, setDone] = useState(priority?.done ?? false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    const clean = title.trim();
    if (!clean) {
      setError(t('common.required'));
      return;
    }
    const fields = { title: clean, roleId: roleId || null, goalId: goalId || null };
    try {
      if (priority) await update.mutateAsync({ id: priority.id, patch: { ...fields, done } });
      else await create.mutateAsync({ ...fields, weekStart, order: nextOrder(existing) });
      onDone();
    } catch {
      // the mutation shows the error
    }
  }

  async function onDelete() {
    if (!priority) return;
    try {
      await remove.mutateAsync(priority.id);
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
      onDelete={priority ? onDelete : undefined}
      deleting={remove.isPending}
      deleteLabel={t('priorities.remove')}
      deleteConfirm={priority ? t('priorities.removeConfirm', { title: priority.title }) : undefined}
    >
      <TextField
        label={t('goals.title')}
        placeholder={t('priorities.placeholder')}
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
      {priority && <Checkbox checked={done} onChange={setDone} label={t('activity.done')} strike={false} />}
    </FormFrame>
  );
}

export function PriorityDialog({
  open,
  onClose,
  priority,
  weekStart,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  priority?: Priority;
  weekStart: IsoDate;
  existing: Priority[];
}) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={priority ? t('priorities.edit') : t('priorities.new')} bare>
      <PriorityForm priority={priority} weekStart={weekStart} existing={existing} onDone={onClose} />
    </Dialog>
  );
}
