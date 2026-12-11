import { useState } from 'react';
import { Checkbox, Segmented } from '../../components/ui/Checkbox';
import { Dialog } from '../../components/ui/Dialog';
import { SelectField, TextField } from '../../components/ui/Field';
import { useI18n } from '../../i18n';
import { formatWeekRange, isoWeek, mondayOf } from '../../lib/dates';
import { longGoals } from '../../lib/planning';
import { useCreate, useGoals, useRemove, useRoles, useUpdate } from '../../lib/queries';
import type { Goal, Horizon, IsoDate } from '../../lib/types';
import { useToday } from '../../lib/useNow';
import { FormFrame } from './FormFrame';
import { roleOptions } from './options';

export interface GoalDefaults {
  roleId?: string | null;
  horizon?: Horizon;
  weekStart?: IsoDate;
}

function GoalForm({ goal, defaults, onDone }: { goal?: Goal; defaults?: GoalDefaults; onDone: () => void }) {
  const { t, intl } = useI18n();
  const { today } = useToday();
  const roles = useRoles();
  const goals = useGoals();
  const create = useCreate('goals');
  const update = useUpdate('goals');
  const remove = useRemove('goals');

  const [title, setTitle] = useState(goal?.title ?? '');
  const [roleId, setRoleId] = useState(goal?.roleId ?? defaults?.roleId ?? '');
  const [horizon, setHorizon] = useState<Horizon>(goal?.horizon ?? defaults?.horizon ?? 'week');
  const [parentId, setParentId] = useState(goal?.parentId ?? '');
  const [done, setDone] = useState(goal?.done ?? false);
  const [error, setError] = useState<string | null>(null);

  const weekStart = goal?.weekStart ?? defaults?.weekStart ?? mondayOf(today);
  const parents = longGoals(goals.data).filter((g) => g.id !== goal?.id && (!roleId || g.roleId === roleId));

  async function submit() {
    const clean = title.trim();
    if (!clean) {
      setError(t('common.required'));
      return;
    }
    const fields = {
      title: clean,
      roleId: roleId || null,
      horizon,
      weekStart: horizon === 'week' ? weekStart : null,
      parentId: horizon === 'week' && parentId ? parentId : null,
    };
    try {
      if (goal) await update.mutateAsync({ id: goal.id, patch: { ...fields, done } });
      else await create.mutateAsync(fields);
      onDone();
    } catch {
      // the mutation shows the error
    }
  }

  async function onDelete() {
    if (!goal) return;
    try {
      await remove.mutateAsync(goal.id);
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
      onDelete={goal ? onDelete : undefined}
      deleting={remove.isPending}
      deleteLabel={t('goals.remove')}
      deleteConfirm={goal ? t('goals.removeConfirm', { title: goal.title }) : undefined}
    >
      <TextField
        label={t('goals.title')}
        placeholder={t('goals.titlePlaceholder')}
        value={title}
        maxLength={200}
        autoFocus
        error={error}
        onChange={(event) => {
          setTitle(event.target.value);
          setError(null);
        }}
      />
      <div className="field">
        <span className="field__label">{t('goals.horizon')}</span>
        <Segmented<Horizon>
          label={t('goals.horizon')}
          value={horizon}
          onChange={setHorizon}
          options={[
            { value: 'week', label: t('goals.week') },
            { value: 'long', label: t('goals.long') },
          ]}
        />
        {horizon === 'week' && (
          <p className="field__hint">
            {t('time.week', { week: isoWeek(weekStart).week })} · {formatWeekRange(weekStart, intl)}
          </p>
        )}
      </div>
      <SelectField
        label={t('goals.role')}
        value={roleId}
        options={roleOptions(roles.data, t)}
        onChange={(event) => {
          setRoleId(event.target.value);
          setParentId('');
        }}
      />
      {horizon === 'week' && parents.length > 0 && (
        <SelectField
          label={t('goals.parent')}
          optional
          value={parentId}
          options={[{ value: '', label: t('common.none') }, ...parents.map((g) => ({ value: g.id, label: g.title }))]}
          onChange={(event) => setParentId(event.target.value)}
        />
      )}
      {goal && <Checkbox checked={done} onChange={setDone} label={t('activity.done')} strike={false} />}
    </FormFrame>
  );
}

export function GoalDialog({
  open,
  onClose,
  goal,
  defaults,
}: {
  open: boolean;
  onClose: () => void;
  goal?: Goal;
  defaults?: GoalDefaults;
}) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onClose={onClose} title={goal ? t('goals.edit') : t('goals.new')} bare>
      <GoalForm goal={goal} defaults={defaults} onDone={onClose} />
    </Dialog>
  );
}
