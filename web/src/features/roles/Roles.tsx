import { useState } from 'react';
import { Icon } from '../../components/brand/Icon';
import { Button, IconButton } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { EmptyState, ErrorState, ProgressBar, SkeletonRows } from '../../components/ui/Feedback';
import { Menu } from '../../components/ui/Menu';
import { PageHeader } from '../../components/ui/Page';
import { useI18n } from '../../i18n';
import { formatHours, mondayOf } from '../../lib/dates';
import { byOrder, longGoals, plannedMinutes, weekGoals } from '../../lib/planning';
import { useGoals, useRemove, useRoles, useUpdate, useWeek } from '../../lib/queries';
import { reorderPatches } from '../../lib/reorder';
import type { Activity, Goal, Role } from '../../lib/types';
import { useToday } from '../../lib/useNow';
import { GoalDialog, type GoalDefaults } from '../shared/GoalDialog';
import { RoleDialog } from '../shared/RoleDialog';
import './roles.css';

type DialogState = { kind: 'role'; role?: Role } | { kind: 'goal'; goal?: Goal; defaults?: GoalDefaults } | null;

function GoalList({
  goals,
  empty,
  onEdit,
}: {
  goals: Goal[];
  empty: string;
  onEdit: (goal: Goal) => void;
}) {
  const { t } = useI18n();
  const update = useUpdate('goals');
  if (goals.length === 0) return <p className="role-card__empty">{empty}</p>;
  return (
    <ul className="role-card__goals">
      {goals.map((goal) => (
        <li key={goal.id} className="rg__goal">
          <Checkbox checked={goal.done} onChange={(done) => update.mutate({ id: goal.id, patch: { done } })} label={goal.title} />
          <IconButton icon="edit" size="sm" label={`${t('goals.edit')}: ${goal.title}`} onClick={() => onEdit(goal)} />
        </li>
      ))}
    </ul>
  );
}

function RoleCard({
  role,
  index,
  count,
  goals,
  activities,
  monday,
  onDialog,
  onMove,
  onDelete,
}: {
  role: Role;
  index: number;
  count: number;
  goals: Goal[];
  activities: Activity[];
  monday: string;
  onDialog: (state: DialogState) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onDelete: (role: Role) => void;
}) {
  const { t, intl } = useI18n();
  const long = longGoals(goals);
  const week = weekGoals(goals, monday);
  const minutes = activities.reduce((sum, a) => sum + (a.date ? plannedMinutes(a) : 0), 0);

  return (
    <article className="role-card sheet" aria-labelledby={`role-${role.id}`}>
      <header className="role-card__head">
        <span className="role-card__num" aria-hidden="true">
          {index + 1}
        </span>
        <div className="role-card__title">
          <h2 id={`role-${role.id}`}>{role.name}</h2>
          {role.description && <p>{role.description}</p>}
        </div>
        <Menu
          size="md"
          label={`${t('common.moreActions')}: ${role.name}`}
          entries={[
            { label: t('roles.edit'), icon: 'edit', onSelect: () => onDialog({ kind: 'role', role }) },
            { label: t('common.moveUp'), icon: 'chevronUp', onSelect: () => onMove(index, -1), disabled: index === 0 },
            { label: t('common.moveDown'), icon: 'chevronDown', onSelect: () => onMove(index, 1), disabled: index === count - 1 },
            'separator',
            { label: t('roles.remove'), icon: 'trash', danger: true, onSelect: () => onDelete(role) },
          ]}
        />
      </header>
      <div className="role-card__body">
        <section className="role-card__col">
          <h3 className="micro">{t('roles.longGoals')}</h3>
          <GoalList goals={long} empty={t('roles.longGoalsEmpty')} onEdit={(goal) => onDialog({ kind: 'goal', goal })} />
          <button
            type="button"
            className="rg__add"
            onClick={() => onDialog({ kind: 'goal', defaults: { roleId: role.id, horizon: 'long' } })}
          >
            <Icon name="plus" size={14} />
            {t('roles.addLongGoal')}
          </button>
        </section>
        <section className="role-card__col">
          <h3 className="micro">{t('roles.weekGoals')}</h3>
          <GoalList goals={week} empty={t('roles.weekGoalsEmpty')} onEdit={(goal) => onDialog({ kind: 'goal', goal })} />
          {week.length > 2 && <p className="rg__warn">{t('roles.tooManyWeekGoals', { count: week.length })}</p>}
          <button
            type="button"
            className="rg__add"
            onClick={() => onDialog({ kind: 'goal', defaults: { roleId: role.id, horizon: 'week', weekStart: monday } })}
          >
            <Icon name="plus" size={14} />
            {t('roles.addWeekGoal')}
          </button>
        </section>
        <section className="role-card__col">
          <h3 className="micro">{t('roles.activities')}</h3>
          {activities.length === 0 ? (
            <p className="role-card__empty">{t('roles.activitiesEmpty')}</p>
          ) : (
            <p className="role-card__stat">{t('roles.activitiesSummary', { count: activities.length, hours: formatHours(minutes, intl) })}</p>
          )}
          {week.length > 0 && (
            <ProgressBar label={t('roles.weekGoals')} value={week.filter((g) => g.done).length} max={week.length} />
          )}
        </section>
      </div>
    </article>
  );
}

export function Roles() {
  const { t } = useI18n();
  const { today } = useToday();
  const monday = mondayOf(today);
  const roles = useRoles();
  const goals = useGoals();
  const week = useWeek(monday);
  const update = useUpdate('roles');
  const remove = useRemove('roles');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  const close = () => setDialog(null);

  const sorted = [...(roles.data ?? [])].sort(byOrder);
  const full = sorted.length >= 7;
  const goalsOf = (roleId: string) => (goals.data ?? []).filter((g) => g.roleId === roleId);
  const deletingGoals = deleting ? goalsOf(deleting.id).length : 0;

  function move(index: number, delta: -1 | 1) {
    for (const change of reorderPatches(sorted, index, delta)) update.mutate({ id: change.id, patch: { order: change.order } });
  }

  return (
    <div className="page roles">
      <PageHeader
        eyebrow={t('nav.groups.compass')}
        title={t('roles.title')}
        lead={t('roles.lead')}
        actions={
          <>
            <span className={`counter ${full ? 'counter--full' : ''}`}>{t('roles.count', { count: sorted.length })}</span>
            <Button variant="primary" icon="plus" disabled={full} onClick={() => setDialog({ kind: 'role' })}>
              {t('roles.add')}
            </Button>
          </>
        }
        flow="roles"
      />

      {full && <p className="muted">{t('roles.limitReached')}</p>}

      {roles.isPending ? (
        <div className="sheet">
          <SkeletonRows rows={4} height={28} />
        </div>
      ) : roles.isError ? (
        <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />
      ) : sorted.length === 0 ? (
        <div className="sheet">
          <EmptyState
            icon="roles"
            action={
              <Button variant="primary" icon="plus" onClick={() => setDialog({ kind: 'role' })}>
                {t('roles.add')}
              </Button>
            }
          >
            {t('roles.empty')}
          </EmptyState>
        </div>
      ) : (
        <div className="roles__list">
          {sorted.map((role, i) => (
            <RoleCard
              key={role.id}
              role={role}
              index={i}
              count={sorted.length}
              goals={goalsOf(role.id)}
              activities={(week.data?.activities ?? []).filter((a) => a.roleId === role.id)}
              monday={monday}
              onDialog={setDialog}
              onMove={move}
              onDelete={setDeleting}
            />
          ))}
        </div>
      )}

      <RoleDialog open={dialog?.kind === 'role'} onClose={close} role={dialog?.kind === 'role' ? dialog.role : undefined} />
      <GoalDialog
        open={dialog?.kind === 'goal'}
        onClose={close}
        goal={dialog?.kind === 'goal' ? dialog.goal : undefined}
        defaults={dialog?.kind === 'goal' ? dialog.defaults : undefined}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t('roles.remove')}
        message={
          deleting
            ? deletingGoals > 0
              ? t('roles.removeConfirm', { name: deleting.name, count: deletingGoals })
              : t('roles.removeConfirmEmpty', { name: deleting.name })
            : ''
        }
        confirmLabel={t('common.delete')}
        onConfirm={() => (deleting ? remove.mutateAsync(deleting.id) : undefined)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
