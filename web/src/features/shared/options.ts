import type { Option } from '../../components/ui/Field';
import type { MessageKey, Vars } from '../../i18n';
import { formatDuration } from '../../lib/dates';
import { byOrder, longGoals, weekGoals } from '../../lib/planning';
import type { Goal, IsoDate, Quadrant, Role, Task } from '../../lib/types';
import { QUADRANTS } from '../../lib/types';

type T = (key: MessageKey, vars?: Vars) => string;

export function roleOptions(roles: Role[] | undefined, t: T): Option[] {
  return [
    { value: '', label: t('goals.noRole') },
    ...[...(roles ?? [])].sort(byOrder).map((role) => ({ value: role.id, label: role.name })),
  ];
}

/** This week's goals first, then long-term goals; narrowed to a role when one is chosen. */
export function goalOptions(goals: Goal[] | undefined, t: T, { roleId, weekStart }: { roleId?: string | null; weekStart?: IsoDate }): Option[] {
  const fits = (goal: Goal) => !roleId || goal.roleId === roleId;
  const weekly = weekStart ? weekGoals(goals, weekStart).filter(fits) : [];
  const long = longGoals(goals).filter(fits);
  return [
    { value: '', label: t('common.none') },
    ...weekly.map((goal) => ({ value: goal.id, label: goal.title })),
    ...long.map((goal) => ({ value: goal.id, label: `${goal.title} · ${t('goals.long')}` })),
  ];
}

export function quadrantOptions(t: T): Option[] {
  return [
    { value: '', label: t('quadrants.none') },
    ...QUADRANTS.map((q: Quadrant) => ({
      value: String(q),
      label: `${t(`quadrants.numeral.q${q}`)} · ${t(`quadrants.name.q${q}`)}`,
    })),
  ];
}

export function taskOptions(tasks: Task[] | undefined, t: T, keepId?: string | null): Option[] {
  return [
    { value: '', label: t('common.none') },
    ...(tasks ?? [])
      .filter((task) => !task.done || task.id === keepId)
      .map((task) => ({ value: task.id, label: task.title })),
  ];
}

export const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720];

export function durationOptions(t: T): Option[] {
  const units = { h: t('units.h'), min: t('units.min') };
  return DURATIONS.map((minutes) => ({ value: String(minutes), label: formatDuration(minutes, units) }));
}

/** Course codes already in use, for the course field's suggestions. */
export function courseList(...sources: ({ course?: string }[] | undefined)[]): string[] {
  const all = sources.flatMap((items) => (items ?? []).map((item) => item.course?.trim() ?? ''));
  return [...new Set(all.filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
