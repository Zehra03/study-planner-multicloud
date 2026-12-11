import { toMinutes } from './dates';
import type { Activity, Goal, IsoDate, Quadrant, Role } from './types';

/** The ruled hours of the paper calendar: 08:00 to 20:00. */
export const DAY_START = 8 * 60;
export const DAY_END = 20 * 60;
/** Above this many planned hours a day gets a gentle warning. */
export const FULL_DAY_MINUTES = 9 * 60;

export const isTimed = (a: Activity): a is Activity & { date: IsoDate; start: string; end: string } =>
  Boolean(a.date && a.start && a.end);

export function span(a: Activity): [number, number] | null {
  return isTimed(a) ? [toMinutes(a.start), toMinutes(a.end)] : null;
}

/**
 * The Time Management Matrix quadrant of an activity. Big rocks and renewal
 * are Quadrant II by definition (important, not urgent) unless marked otherwise.
 */
export function quadrantOf(a: Pick<Activity, 'quadrant' | 'category'>): Quadrant | null {
  if (a.quadrant) return a.quadrant;
  return a.category === 'bigRock' || a.category === 'renewal' ? 2 : null;
}

/** Minutes an activity occupies on its day: its time span, or its planned duration. */
export const plannedMinutes = (a: Activity): number => {
  const s = span(a);
  return s ? s[1] - s[0] : a.durationMin;
};

export function onDay(activities: Activity[], date: IsoDate): Activity[] {
  return activities.filter((a) => a.date === date);
}

/** Minutes of the 08:00–20:00 window not covered by any timed activity. */
export function freeMinutes(activities: Activity[], date: IsoDate): number {
  const spans = onDay(activities, date)
    .map(span)
    .filter((s): s is [number, number] => s !== null)
    .map(([a, b]) => [Math.max(a, DAY_START), Math.min(b, DAY_END)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let covered = 0;
  let reach = DAY_START;
  for (const [a, b] of spans) {
    if (b <= reach) continue;
    covered += b - Math.max(a, reach);
    reach = b;
  }
  return DAY_END - DAY_START - covered;
}

/** Planned and completed minutes for one day (all activities with that date). */
export function dayTotals(activities: Activity[], date: IsoDate): { planned: number; done: number } {
  let planned = 0;
  let done = 0;
  for (const a of onDay(activities, date)) {
    const minutes = plannedMinutes(a);
    planned += minutes;
    if (a.done) done += minutes;
  }
  return { planned, done };
}

/** Hours per quadrant for the scheduled activities of a week. */
export function quadrantMinutes(activities: Activity[]): { byQuadrant: Record<Quadrant, number>; unsorted: number; total: number } {
  const byQuadrant: Record<Quadrant, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let unsorted = 0;
  let total = 0;
  for (const a of activities) {
    if (!a.date) continue;
    const minutes = plannedMinutes(a);
    total += minutes;
    const q = quadrantOf(a);
    if (q) byQuadrant[q] += minutes;
    else unsorted += minutes;
  }
  return { byQuadrant, unsorted, total };
}

export const nextOrder = (items: { order?: number }[]) => items.reduce((max, item) => Math.max(max, (item.order ?? 0) + 1), 0);

export const byOrder = <T extends { order?: number; createdAt?: string }>(a: T, b: T) =>
  (a.order ?? 0) - (b.order ?? 0) || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));

export function rolesById(roles: Role[] | undefined): Map<string, Role> {
  return new Map((roles ?? []).map((role) => [role.id, role]));
}

export function goalsById(goals: Goal[] | undefined): Map<string, Goal> {
  return new Map((goals ?? []).map((goal) => [goal.id, goal]));
}

/** The weekly goals of one week. */
export const weekGoals = (goals: Goal[] | undefined, monday: IsoDate) =>
  (goals ?? []).filter((goal) => goal.horizon === 'week' && goal.weekStart === monday);

export const longGoals = (goals: Goal[] | undefined) => (goals ?? []).filter((goal) => goal.horizon === 'long');
