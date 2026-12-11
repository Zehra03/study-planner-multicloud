import { useState, type FormEvent } from 'react';
import { isEnabled, Link, navigate } from '../../app/router';
import { Icon } from '../../components/brand/Icon';
import { Button, IconButton } from '../../components/ui/Button';
import { Checkbox } from '../../components/ui/Checkbox';
import { EmptyState, SaveState } from '../../components/ui/Feedback';
import { Menu } from '../../components/ui/Menu';
import { Sheet } from '../../components/ui/Page';
import { useI18n } from '../../i18n';
import { addDays, formatDuration, mondayOf } from '../../lib/dates';
import { byOrder, nextOrder } from '../../lib/planning';
import { useCreate, useUpdate, useWeekPatch } from '../../lib/queries';
import { reorderPatches } from '../../lib/reorder';
import { useAutosave } from '../../lib/useAutosave';
import {
  DIMENSIONS,
  RITUAL_STEPS,
  type Activity,
  type Dimension,
  type Goal,
  type IsoDate,
  type Priority,
  type RitualStep,
  type Role,
  type Week,
} from '../../lib/types';
import { DRAG_TYPE, startDragging, stopDragging } from './drag';

// ---------- Week navigation ----------

export function WeekNav({ monday, current, onChange }: { monday: IsoDate; current: IsoDate; onChange: (monday: IsoDate) => void }) {
  const { t } = useI18n();
  return (
    <div className="week-nav">
      <IconButton icon="chevronLeft" label={t('time.prevWeek')} bordered onClick={() => onChange(addDays(monday, -7))} />
      <Button variant="secondary" disabled={monday === current} onClick={() => onChange(current)}>
        {t('time.thisWeek')}
      </Button>
      <IconButton icon="chevronRight" label={t('time.nextWeek')} bordered onClick={() => onChange(addDays(monday, 7))} />
      <input
        type="date"
        className="field__control week-nav__date"
        aria-label={t('time.pickWeek')}
        title={t('time.pickWeek')}
        value={monday}
        onChange={(event) => {
          if (event.target.value) onChange(mondayOf(event.target.value));
        }}
      />
    </div>
  );
}

// ---------- Planning ritual ----------

const STEP_TARGET: Record<RitualStep, string | null> = {
  rolesReviewed: '#roles-goals',
  goalsSet: '#roles-goals',
  prioritiesSet: '#priorities',
  bigRocksPlaced: '#big-rocks',
  restArranged: '#calendar',
  reviewed: null,
};

export function Ritual({ monday, week }: { monday: IsoDate; week: Week }) {
  const { t } = useI18n();
  const patch = useWeekPatch(monday);
  const done = RITUAL_STEPS.filter((step) => week.ritual[step]).length;
  const reviewTarget = isEnabled('weeklyReview') ? `/weekly-review?week=${monday}` : null;

  return (
    <section className="ritual" aria-labelledby="ritual-title">
      <div className="ritual__head">
        <h2 className="micro" id="ritual-title">
          {t('ritual.title')}
        </h2>
        <span className="counter">{t('ritual.progress', { done })}</span>
      </div>
      <ol className="ritual__steps">
        {RITUAL_STEPS.map((step, i) => {
          const target = step === 'reviewed' ? reviewTarget : STEP_TARGET[step];
          return (
            <li key={step} className={`ritual__step ${week.ritual[step] ? 'is-done' : ''}`}>
              <Checkbox
                checked={week.ritual[step]}
                onChange={(checked) => patch.mutate({ ritual: { [step]: checked } })}
                label={t(`ritual.${step}`)}
                hideLabel
                strike={false}
              />
              <span className="ritual__num" aria-hidden="true">
                {i + 1}
              </span>
              {target ? (
                <Link to={target} className="ritual__link" title={t('ritual.goTo')}>
                  {t(`ritual.${step}`)}
                </Link>
              ) : (
                <span className="ritual__link">{t(`ritual.${step}`)}</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---------- Roles and this week's goals ----------

export function RolesGoals({
  roles,
  goals,
  onAddGoal,
  onEditGoal,
}: {
  roles: Role[];
  goals: Goal[];
  onAddGoal: (roleId: string | null) => void;
  onEditGoal: (goal: Goal) => void;
}) {
  const { t } = useI18n();
  const update = useUpdate('goals');
  const sorted = [...roles].sort(byOrder);
  const roleIds = new Set(roles.map((r) => r.id));
  const loose = goals.filter((g) => !g.roleId || !roleIds.has(g.roleId));

  const goalItem = (goal: Goal) => (
    <li key={goal.id} className="rg__goal">
      <Checkbox checked={goal.done} onChange={(done) => update.mutate({ id: goal.id, patch: { done } })} label={goal.title} />
      {goal.carriedFrom && <span className="chip chip--outline">{t('goals.carried')}</span>}
      <IconButton icon="edit" size="sm" label={`${t('goals.edit')}: ${goal.title}`} onClick={() => onEditGoal(goal)} />
    </li>
  );

  const row = (key: string, name: string, items: Goal[], roleId: string | null) => (
    <li key={key} className="rg__row">
      <div className="rg__role">
        <span className="rg__name">{name}</span>
        {items.length > 2 && <span className="rg__warn">{t('roles.tooManyWeekGoals', { count: items.length })}</span>}
      </div>
      <div className="rg__goals">
        {items.length > 0 && <ul>{items.map(goalItem)}</ul>}
        <button type="button" className="rg__add" onClick={() => onAddGoal(roleId)}>
          <Icon name="plus" size={14} />
          {t('roles.addWeekGoal')}
        </button>
      </div>
    </li>
  );

  return (
    <Sheet
      id="roles-goals"
      title={t('planner.rolesGoals')}
      meta={<span className="counter">{t('common.ratio', { done: goals.filter((g) => g.done).length, total: goals.length })}</span>}
      flush
    >
      {roles.length === 0 ? (
        <EmptyState icon="roles" action={<Link to="/roles" className="btn btn--secondary btn--sm">{t('planner.goRoles')}</Link>}>
          {t('planner.rolesEmpty')}
        </EmptyState>
      ) : (
        <ul className="rg">
          {sorted.map((role) =>
            row(
              role.id,
              role.name,
              goals.filter((g) => g.roleId === role.id),
              role.id,
            ),
          )}
          {loose.length > 0 && row('loose', t('goals.noRole'), loose, null)}
        </ul>
      )}
    </Sheet>
  );
}

// ---------- Weekly priorities (at most eight) ----------

export function Priorities({
  monday,
  priorities,
  roles,
  goals,
  onEdit,
  onSchedule,
  onDelete,
}: {
  monday: IsoDate;
  priorities: Priority[];
  roles: Map<string, Role>;
  goals: Map<string, Goal>;
  onEdit: (p: Priority) => void;
  onSchedule: (p: Priority) => void;
  onDelete: (p: Priority) => void;
}) {
  const { t } = useI18n();
  const create = useCreate('priorities');
  const update = useUpdate('priorities');
  const [text, setText] = useState('');
  const sorted = [...priorities].sort(byOrder);
  const full = sorted.length >= 8;

  async function add(event: FormEvent) {
    event.preventDefault();
    const title = text.trim();
    if (!title || full) return;
    try {
      await create.mutateAsync({ weekStart: monday, title, order: nextOrder(sorted) });
      setText('');
    } catch {
      // the mutation shows the error
    }
  }

  function move(index: number, delta: -1 | 1) {
    for (const change of reorderPatches(sorted, index, delta)) {
      update.mutate({ id: change.id, patch: { order: change.order } });
    }
  }

  return (
    <Sheet
      id="priorities"
      title={t('priorities.title')}
      meta={<span className={`counter ${full ? 'counter--full' : ''}`}>{t('common.ratio', { done: sorted.length, total: 8 })}</span>}
      hint={sorted.length === 0 ? undefined : t('priorities.hint')}
      flush
    >
      {sorted.length === 0 && <EmptyState>{t('priorities.empty')}</EmptyState>}
      {sorted.length > 0 && (
        <ol className="ruled priorities">
          {sorted.map((p, i) => {
            const role = p.roleId ? roles.get(p.roleId) : undefined;
            const goal = p.goalId ? goals.get(p.goalId) : undefined;
            return (
              <li key={p.id}>
                <span className="priorities__num" aria-hidden="true">
                  {i + 1}
                </span>
                <div className="ruled__main">
                  <Checkbox checked={p.done} onChange={(done) => update.mutate({ id: p.id, patch: { done } })} label={p.title} />
                  {(p.roleId || p.goalId || p.carriedFrom) && (
                    <div className="chip-row">
                      {p.roleId && <span className={`chip ${role ? '' : 'chip--muted'}`}>{role?.name ?? t('common.unlinked')}</span>}
                      {p.goalId && (
                        <span className={`chip chip--outline ${goal ? '' : 'chip--muted'}`}>
                          <Icon name="flag" size={12} />
                          {goal?.title ?? t('common.unlinked')}
                        </span>
                      )}
                      {p.carriedFrom && <span className="chip chip--outline">{t('goals.carried')}</span>}
                    </div>
                  )}
                </div>
                <div className="ruled__actions">
                  <IconButton icon="calendar" size="sm" label={`${t('priorities.schedule')}: ${p.title}`} onClick={() => onSchedule(p)} />
                  <Menu
                    label={`${t('common.moreActions')}: ${p.title}`}
                    entries={[
                      { label: t('common.edit'), icon: 'edit', onSelect: () => onEdit(p) },
                      { label: t('priorities.schedule'), icon: 'calendar', onSelect: () => onSchedule(p) },
                      { label: t('common.moveUp'), icon: 'chevronUp', onSelect: () => move(i, -1), disabled: i === 0 },
                      { label: t('common.moveDown'), icon: 'chevronDown', onSelect: () => move(i, 1), disabled: i === sorted.length - 1 },
                      'separator',
                      { label: t('priorities.remove'), icon: 'trash', danger: true, onSelect: () => onDelete(p) },
                    ]}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className="sheet__foot">
        {full ? (
          <p className="muted">{t('priorities.limit')}</p>
        ) : (
          <form className="inline-add" onSubmit={add}>
            <Icon name="plus" size={16} />
            <input
              className="inline-add__input"
              value={text}
              maxLength={200}
              placeholder={t('priorities.placeholder')}
              aria-label={t('priorities.add')}
              disabled={create.isPending}
              onChange={(event) => setText(event.target.value)}
            />
            <Button type="submit" size="sm" variant="secondary" disabled={!text.trim()} busy={create.isPending}>
              {t('common.add')}
            </Button>
          </form>
        )}
      </div>
    </Sheet>
  );
}

// ---------- Big rocks tray: important work not yet on the calendar ----------

export function BigRocks({
  items,
  onAdd,
  onPlace,
  onEdit,
  onDelete,
}: {
  items: Activity[];
  onAdd: () => void;
  onPlace: (a: Activity) => void;
  onEdit: (a: Activity) => void;
  onDelete: (a: Activity) => void;
}) {
  const { t } = useI18n();
  const units = { h: t('units.h'), min: t('units.min') };
  const sorted = [...items].sort((a, b) => Number(b.category === 'bigRock') - Number(a.category === 'bigRock'));

  return (
    <Sheet
      id="big-rocks"
      title={
        <>
          <Icon name="rock" size={16} />
          {t('planner.bigRocks')}
        </>
      }
      actions={
        <Button size="sm" variant="ghost" icon="plus" onClick={onAdd}>
          {t('planner.addBigRock')}
        </Button>
      }
      hint={sorted.length > 0 ? t('planner.bigRocksHint') : undefined}
      flush
    >
      {sorted.length === 0 ? (
        <EmptyState>{t('planner.bigRocksEmpty')}</EmptyState>
      ) : (
        <ul className="tray">
          {sorted.map((a) => (
            <li
              key={a.id}
              className={`tray__item tray__item--${a.category}`}
              draggable
              onDragStart={(event) => {
                startDragging({ id: a.id, duration: a.durationMin, grabOffset: 0 });
                event.dataTransfer.setData(DRAG_TYPE, a.id);
                event.dataTransfer.setData('text/plain', a.title);
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={stopDragging}
            >
              <span className="tray__grip" aria-hidden="true">
                <Icon name="grip" size={16} />
              </span>
              <span className={`swatch swatch--${a.category}`} aria-hidden="true" />
              <span className="tray__main">
                <span className="tray__title">{a.title}</span>
                <span className="tray__meta">
                  {t(`categories.${a.category}`)} · {formatDuration(a.durationMin, units)}
                </span>
              </span>
              <Button size="sm" variant="secondary" onClick={() => onPlace(a)}>
                {t('planner.place')}
              </Button>
              <Menu
                label={`${t('common.moreActions')}: ${a.title}`}
                entries={[
                  { label: t('common.edit'), icon: 'edit', onSelect: () => onEdit(a) },
                  'separator',
                  { label: t('activity.remove'), icon: 'trash', danger: true, onSelect: () => onDelete(a) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

// ---------- Sharpen the saw: four dimensions of renewal ----------

function SawBox({
  monday,
  dimension,
  initial,
  activities,
  onAdd,
  onOpen,
}: {
  monday: IsoDate;
  dimension: Dimension;
  initial: string;
  activities: Activity[];
  onAdd: () => void;
  onOpen: (a: Activity) => void;
}) {
  const { t } = useI18n();
  const patch = useWeekPatch(monday);
  const [text, setText] = useState(initial);
  const autosave = useAutosave((value: string) => patch.mutateAsync({ saw: { [dimension]: value } }));

  return (
    <div className="saw__box">
      <div className="saw__head">
        <h3 className="micro">{t(`dimensions.${dimension}`)}</h3>
        <SaveState status={autosave.status} onRetry={autosave.retry} />
      </div>
      <p className="saw__hint">{t(`dimensions.hints.${dimension}`)}</p>
      <textarea
        className="saw__text"
        value={text}
        maxLength={500}
        rows={3}
        placeholder={t('planner.sawPlaceholder')}
        aria-label={`${t('planner.saw')}: ${t(`dimensions.${dimension}`)}`}
        onChange={(event) => {
          setText(event.target.value);
          autosave.schedule(event.target.value);
        }}
        onBlur={autosave.flush}
      />
      <ul className="saw__list">
        {activities.map((a) => (
          <li key={a.id}>
            <button type="button" className={`band-chip band-chip--renewal ${a.done ? 'is-done' : ''}`} onClick={() => onOpen(a)}>
              {a.done && <Icon name="check" size={12} />}
              <span className="band-chip__title">{a.title}</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="rg__add" onClick={onAdd}>
        <Icon name="plus" size={14} />
        {t('planner.addActivity')}
      </button>
    </div>
  );
}

export function Saw({
  monday,
  week,
  activities,
  onAdd,
  onOpen,
}: {
  monday: IsoDate;
  week: Week;
  activities: Activity[];
  onAdd: (dimension: Dimension) => void;
  onOpen: (a: Activity) => void;
}) {
  const { t } = useI18n();
  const renewal = activities.filter((a) => a.category === 'renewal');
  return (
    <Sheet
      id="saw"
      title={
        <>
          <Icon name="renewal" size={16} />
          {t('planner.saw')}
        </>
      }
      meta={<span className="counter">{t('planner.renewalCount', { count: renewal.length })}</span>}
      hint={t('planner.sawHint')}
      flush
    >
      <div className="saw" key={monday}>
        {DIMENSIONS.map((d) => (
          <SawBox
            key={d}
            monday={monday}
            dimension={d}
            initial={week.saw[d]}
            activities={renewal.filter((a) => a.dimension === d)}
            onAdd={() => onAdd(d)}
            onOpen={onOpen}
          />
        ))}
      </div>
    </Sheet>
  );
}

/** Scrolls the page to the Big Rocks tray (used from the activity dialog). */
export const showTray = () => navigate('#big-rocks');
