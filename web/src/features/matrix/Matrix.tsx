import { useState, type DragEvent } from 'react';
import { Icon } from '../../components/brand/Icon';
import { Button } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { ConfirmDialog } from '../../components/ui/Dialog';
import { ErrorState, SkeletonRows } from '../../components/ui/Feedback';
import { Menu, type MenuEntry } from '../../components/ui/Menu';
import { PageHeader, Sheet } from '../../components/ui/Page';
import { useI18n } from '../../i18n';
import { daysBetween, formatDate, formatHours, mondayOf } from '../../lib/dates';
import { quadrantMinutes } from '../../lib/planning';
import { useRemove, useTasks, useUpdate, useWeek } from '../../lib/queries';
import { QUADRANTS, type Quadrant, type Task } from '../../lib/types';
import { useToday } from '../../lib/useNow';
import { ActivityDialog, type ActivityDefaults } from '../shared/ActivityDialog';
import { TaskDialog } from '../shared/TaskDialog';
import '../../components/viz/viz.css';
import './matrix.css';

type Slot = Quadrant | 0; // 0 = not sorted yet
type DialogState = { kind: 'task'; task?: Task; quadrant?: Quadrant | null } | { kind: 'activity'; defaults: ActivityDefaults } | null;

const TASK_TYPE = 'application/x-sevenly-task';

function TaskRow({
  task,
  today,
  onEdit,
  onMove,
  onSchedule,
  onDelete,
}: {
  task: Task;
  today: string;
  onEdit: () => void;
  onMove: (slot: Slot) => void;
  onSchedule: () => void;
  onDelete: () => void;
}) {
  const { t, intl } = useI18n();
  const update = useUpdate('tasks');
  const slot: Slot = task.quadrant ?? 0;
  const late = !task.done && task.dueDate ? daysBetween(today, task.dueDate) < 0 : false;

  const moves: MenuEntry[] = [
    { heading: t('matrix.moveTo') },
    ...QUADRANTS.filter((q) => q !== slot).map((q) => ({
      label: `${t(`quadrants.numeral.q${q}`)} · ${t(`quadrants.name.q${q}`)}`,
      onSelect: () => onMove(q),
    })),
  ];

  return (
    <li
      className="task"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData(TASK_TYPE, task.id);
        event.dataTransfer.setData('text/plain', task.title);
        event.dataTransfer.effectAllowed = 'move';
      }}
    >
      <div className="ruled__main">
        <Checkbox checked={task.done} onChange={(done) => update.mutate({ id: task.id, patch: { done } })} label={task.title} />
        {(task.course || task.dueDate) && (
          <div className="chip-row">
            {task.course && <span className="chip">{task.course}</span>}
            {task.dueDate && (
              <span className={`chip ${late ? 'chip--warn' : 'chip--outline'}`}>
                <Icon name="clock" size={12} />
                {formatDate(task.dueDate, intl, { day: 'numeric', month: 'short' })}
                {late && ` · ${t('dashboard.overdue')}`}
              </span>
            )}
          </div>
        )}
      </div>
      <Menu
        label={`${t('common.moreActions')}: ${task.title}`}
        entries={[
          { label: t('common.edit'), icon: 'edit', onSelect: onEdit },
          { label: t('tasks.schedule'), icon: 'calendar', onSelect: onSchedule },
          'separator',
          ...moves,
          'separator',
          { label: t('tasks.remove'), icon: 'trash', danger: true, onSelect: onDelete },
        ]}
      />
    </li>
  );
}

export function Matrix() {
  const { t, intl } = useI18n();
  const { today } = useToday();
  const monday = mondayOf(today);
  const tasks = useTasks();
  const week = useWeek(monday);
  const update = useUpdate('tasks');
  const remove = useRemove('tasks');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [over, setOver] = useState<Slot | null>(null);
  const close = () => setDialog(null);

  const all = tasks.data ?? [];
  const doneCount = all.filter((task) => task.done).length;
  const visible = all.filter((task) => showDone || !task.done);
  const inSlot = (slot: Slot) => visible.filter((task) => (task.quadrant ?? 0) === slot);

  const move = (task: Task, slot: Slot) => update.mutate({ id: task.id, patch: { quadrant: slot === 0 ? null : slot } });

  const schedule = (task: Task) =>
    setDialog({
      kind: 'activity',
      defaults: {
        title: task.title,
        category: task.course ? 'study' : 'personal',
        taskId: task.id,
        roleId: task.roleId ?? null,
        goalId: task.goalId ?? null,
        course: task.course ?? '',
        quadrant: task.quadrant ?? null,
        date: today,
        start: '09:00',
        end: '10:00',
      },
    });

  function dropProps(slot: Slot) {
    return {
      onDragOver: (event: DragEvent) => {
        if (!event.dataTransfer.types.includes(TASK_TYPE)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (over !== slot) setOver(slot);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(null);
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        setOver(null);
        const task = all.find((item) => item.id === event.dataTransfer.getData(TASK_TYPE));
        if (task && (task.quadrant ?? 0) !== slot) move(task, slot);
      },
    };
  }

  const list = (slot: Slot) => {
    const items = inSlot(slot);
    if (items.length === 0) return <p className="quadrant__empty">{t('matrix.empty')}</p>;
    return (
      <ul className="ruled">
        {items.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            today={today}
            onEdit={() => setDialog({ kind: 'task', task })}
            onMove={(target) => move(task, target)}
            onSchedule={() => schedule(task)}
            onDelete={() => setDeleting(task)}
          />
        ))}
      </ul>
    );
  };

  const audit = quadrantMinutes(week.data?.activities ?? []);
  const sortedTotal = audit.total - audit.unsorted;
  const top = QUADRANTS.reduce<Quadrant>((best, q) => (audit.byQuadrant[q] > audit.byQuadrant[best] ? q : best), 2);
  const maxBar = Math.max(1, ...QUADRANTS.map((q) => audit.byQuadrant[q]));

  return (
    <div className="page matrix">
      <PageHeader
        eyebrow={t('nav.groups.plan')}
        title={t('matrix.title')}
        lead={t('matrix.lead')}
        actions={
          <>
            {doneCount > 0 && (
              <Button variant="ghost" onClick={() => setShowDone(!showDone)}>
                {showDone ? t('matrix.hideDone') : t('matrix.showDone', { count: doneCount })}
              </Button>
            )}
            <Button variant="primary" icon="plus" onClick={() => setDialog({ kind: 'task', quadrant: 2 })}>
              {t('matrix.add')}
            </Button>
          </>
        }
      />

      {tasks.isPending ? (
        <div className="sheet">
          <SkeletonRows rows={6} />
        </div>
      ) : tasks.isError ? (
        <ErrorState error={tasks.error} onRetry={() => void tasks.refetch()} />
      ) : (
        <>
          {inSlot(0).length > 0 && (
            <div className={`drop ${over === 0 ? 'is-over' : ''}`} {...dropProps(0)}>
              <Sheet title={t('matrix.unsorted')} hint={t('matrix.unsortedHint')} meta={<span className="counter">{inSlot(0).length}</span>} flush>
                {list(0)}
              </Sheet>
            </div>
          )}

          <div className="quadrants">
            {QUADRANTS.map((q) => (
              <section
                key={q}
                className={`quadrant quadrant--q${q} ${over === q ? 'is-over' : ''}`}
                aria-labelledby={`quadrant-${q}`}
                {...dropProps(q)}
              >
                <header className="quadrant__head">
                  <span className="quadrant__numeral" aria-hidden="true">
                    {t(`quadrants.numeral.q${q}`)}
                  </span>
                  <div className="quadrant__title">
                    <h2 id={`quadrant-${q}`}>{t(`quadrants.name.q${q}`)}</h2>
                    <p>{t(`quadrants.hint.q${q}`)}</p>
                  </div>
                  {q === 2 && <span className="chip chip--sage">{t('quadrants.focus')}</span>}
                </header>
                <div className="quadrant__body">{list(q)}</div>
                <footer className="quadrant__foot">
                  <button
                    type="button"
                    className="rg__add"
                    onClick={() => setDialog({ kind: 'task', quadrant: q })}
                    aria-label={t('matrix.addTo', { quadrant: t(`quadrants.numeral.q${q}`) })}
                  >
                    <Icon name="plus" size={14} />
                    {t('matrix.add')}
                  </button>
                </footer>
              </section>
            ))}
          </div>
        </>
      )}

      <Sheet title={t('matrix.audit')} hint={t('matrix.auditHint')}>
        {week.isPending ? (
          <SkeletonRows rows={4} />
        ) : sortedTotal === 0 ? (
          <p className="muted">{t('matrix.auditEmpty')}</p>
        ) : (
          <div className="audit">
            <ul className="bars">
              {QUADRANTS.map((q) => (
                <li key={q} className={`bar ${q === 2 ? 'bar--focus' : ''}`}>
                  <span className="bar__label">
                    <strong>{t(`quadrants.numeral.q${q}`)}</strong>
                    {t(`quadrants.name.q${q}`)}
                  </span>
                  <span className="bar__track" aria-hidden="true">
                    <span className="bar__fill" style={{ display: 'block', width: `${(audit.byQuadrant[q] / maxBar) * 100}%` }} />
                  </span>
                  <span className="bar__value tabular">
                    {formatHours(audit.byQuadrant[q], intl)} {t('units.h')}
                  </span>
                </li>
              ))}
            </ul>
            {audit.unsorted > 0 && <p className="muted">{t('matrix.auditUnsorted', { hours: formatHours(audit.unsorted, intl) })}</p>}
            <p className="audit__reflection">{t(`matrix.reflection.q${top}`)}</p>
          </div>
        )}
      </Sheet>

      <TaskDialog
        open={dialog?.kind === 'task'}
        onClose={close}
        task={dialog?.kind === 'task' ? dialog.task : undefined}
        quadrant={dialog?.kind === 'task' ? dialog.quadrant : undefined}
      />
      <ActivityDialog
        open={dialog?.kind === 'activity'}
        onClose={close}
        weekStart={monday}
        defaults={dialog?.kind === 'activity' ? dialog.defaults : undefined}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={t('tasks.remove')}
        message={deleting ? t('tasks.removeConfirm', { title: deleting.title }) : ''}
        confirmLabel={t('common.delete')}
        onConfirm={() => (deleting ? remove.mutateAsync(deleting.id) : undefined)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
