import { useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { useToast } from '../components/ui/Toast';
import { useI18n } from '../i18n';
import { quadrantParam, track } from './analytics';
import { api, ApiError, type DayPatch, type WeekPatch } from './api';
import { errorKey } from './errors';
import { addDays, mondayOf } from './dates';
import type { Day, Draft, Goal, IsoDate, Note, Profile, ResourceName, Resources, Week, WeekBundle } from './types';

// Server state lives in TanStack Query. Checking things off and moving them
// update the cache at once (optimistic) and roll back if the API refuses.

export const qk = {
  profile: ['profile'] as const,
  notes: ['notes'] as const,
  weeks: ['week'] as const,
  week: (monday: IsoDate) => ['week', monday] as const,
  list: (name: ResourceName) => [name] as const,
};

const NO_RETRY = new Set([400, 401, 403, 404, 409]);

export function retryPolicy(failures: number, error: unknown) {
  if (error instanceof ApiError && NO_RETRY.has(error.status)) return false;
  return failures < 2;
}

export function useProfile() {
  return useQuery({ queryKey: qk.profile, queryFn: api.profile.get });
}

export const useRoles = () => useQuery({ queryKey: qk.list('roles'), queryFn: () => api.list('roles') });
export const useGoals = () => useQuery({ queryKey: qk.list('goals'), queryFn: () => api.list('goals') });
export const useTasks = () => useQuery({ queryKey: qk.list('tasks'), queryFn: () => api.list('tasks') });

export function useWeek(monday: IsoDate) {
  return useQuery({ queryKey: qk.week(monday), queryFn: ({ signal }) => api.week.get(monday, signal) });
}

export function prefetchWeek(client: QueryClient, monday: IsoDate) {
  return client.prefetchQuery({ queryKey: qk.week(monday), queryFn: ({ signal }) => api.week.get(monday, signal) });
}

const PENDING_WINDOW_MS = 2 * 60 * 1000;

/** True while S3 or the processing Lambda may still change the note. */
export function isNotePending(note: Note, now = Date.now()) {
  return (note.status === 'uploading' || note.status === 'processing') && now - Date.parse(note.createdAt) < PENDING_WINDOW_MS;
}

export function useNotes() {
  return useQuery({
    queryKey: qk.notes,
    queryFn: api.notes.list,
    // The S3-triggered Lambda updates a note a moment after its upload.
    refetchInterval: (query) => (query.state.data?.some((note) => isNotePending(note)) ? 3000 : false),
  });
}

// ---------- Mutations ----------

type WeekScoped = 'priorities' | 'daily' | 'activities';
const WEEK_SCOPED = new Set<ResourceName>(['priorities', 'daily', 'activities']);
const isWeekScoped = (name: ResourceName): name is WeekScoped => WEEK_SCOPED.has(name);

type Item = { id: string };

const cacheKey = (name: ResourceName): QueryKey => (isWeekScoped(name) ? qk.weeks : qk.list(name));

function patchCaches(client: QueryClient, name: ResourceName, change: (items: Item[]) => Item[]) {
  if (isWeekScoped(name)) {
    client.setQueriesData<WeekBundle>({ queryKey: qk.weeks }, (bundle) =>
      bundle ? ({ ...bundle, [name]: change(bundle[name]) } as WeekBundle) : bundle,
    );
  } else {
    client.setQueryData<Item[]>(qk.list(name), (items) => (items ? change(items) : items));
  }
}

function snapshot(client: QueryClient, name: ResourceName) {
  return client.getQueriesData({ queryKey: cacheKey(name) });
}

function restore(client: QueryClient, saved: [QueryKey, unknown][] | undefined) {
  saved?.forEach(([key, data]) => client.setQueryData(key, data));
}

function findItem(client: QueryClient, name: ResourceName, id: string): Item | undefined {
  for (const [, data] of snapshot(client, name)) {
    const items = isWeekScoped(name) ? (data as WeekBundle | undefined)?.[name] : (data as Item[] | undefined);
    const found = items?.find((item) => item.id === id);
    if (found) return found;
  }
  return undefined;
}

/**
 * The first thing saved into a week plans it: the week document is created
 * and GA4 receives weekly_plan_created once per week.
 */
async function markPlanned(client: QueryClient, monday: IsoDate) {
  if (client.getQueryData<WeekBundle>(qk.week(monday))?.week.planned) return;
  try {
    const { week, created } = await api.week.update(monday, { ritual: {} });
    if (created) track('weekly_plan_created');
    client.setQueryData<WeekBundle>(qk.week(monday), (bundle) => (bundle ? { ...bundle, week } : bundle));
  } catch {
    // Not essential: the item itself is saved.
  }
}

function useErrorToast() {
  const toast = useToast();
  const { t } = useI18n();
  return (error: unknown) => toast.error(t(errorKey(error)));
}

function trackCreated(name: ResourceName, created: Item) {
  if (name === 'tasks') {
    const task = created as Resources['tasks'];
    track('task_created', { quadrant: quadrantParam(task.quadrant), has_due_date: Boolean(task.dueDate) });
  } else if (name === 'goals') {
    track('goal_created', { horizon: (created as Goal).horizon });
  } else if (name === 'activities') {
    const activity = created as Resources['activities'];
    if (activity.category === 'study') track('study_session_created', { duration_min: activity.durationMin });
  }
}

export function useCreate<N extends ResourceName>(name: N) {
  const client = useQueryClient();
  const onError = useErrorToast();
  return useMutation({
    mutationFn: (draft: Draft<N>) => api.create(name, draft),
    onSuccess: (created) => {
      const item = created as Resources[N] & Item;
      if (isWeekScoped(name)) {
        const monday = (item as unknown as { weekStart: IsoDate }).weekStart;
        client.setQueryData<WeekBundle>(qk.week(monday), (bundle) =>
          bundle ? ({ ...bundle, [name]: [...bundle[name], item] } as WeekBundle) : bundle,
        );
        void markPlanned(client, monday);
      } else {
        client.setQueryData<Item[]>(qk.list(name), (items) => (items ? [...items, item] : items));
        const goal = item as unknown as Goal;
        if (name === 'goals' && goal.horizon === 'week' && goal.weekStart) void markPlanned(client, goal.weekStart);
      }
      trackCreated(name, item);
    },
    onError,
    onSettled: () => client.invalidateQueries({ queryKey: cacheKey(name) }),
  });
}

export function useUpdate<N extends ResourceName>(name: N) {
  const client = useQueryClient();
  const onError = useErrorToast();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Draft<N> }) => api.update(name, id, patch),
    onMutate: async ({ id, patch }) => {
      await client.cancelQueries({ queryKey: cacheKey(name) });
      const saved = snapshot(client, name);
      const before = findItem(client, name, id) as (Item & { done?: boolean }) | undefined;
      patchCaches(client, name, (items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
      return { saved, wasDone: Boolean(before?.done) };
    },
    onError: (error, _vars, context) => {
      restore(client, context?.saved);
      onError(error);
    },
    onSuccess: (updated, { patch }, context) => {
      const item = updated as Resources[N] & Item;
      patchCaches(client, name, (items) => items.map((existing) => (existing.id === item.id ? item : existing)));
      if (name === 'tasks' && (patch as { done?: boolean }).done === true && !context?.wasDone) {
        track('task_completed', { quadrant: quadrantParam((item as Resources['tasks']).quadrant) });
      }
    },
    onSettled: () => client.invalidateQueries({ queryKey: cacheKey(name) }),
  });
}

export function useRemove(name: ResourceName) {
  const client = useQueryClient();
  const onError = useErrorToast();
  const toast = useToast();
  const { t } = useI18n();
  return useMutation({
    mutationFn: (id: string) => api.remove(name, id),
    onMutate: async (id) => {
      await client.cancelQueries({ queryKey: cacheKey(name) });
      const saved = snapshot(client, name);
      patchCaches(client, name, (items) => items.filter((item) => item.id !== id));
      return { saved };
    },
    onError: (error, _id, context) => {
      restore(client, context?.saved);
      onError(error);
    },
    onSuccess: () => toast.success(t('common.deleted')),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: cacheKey(name) });
      // Deleting a role deletes its goals on the server too.
      if (name === 'roles') void client.invalidateQueries({ queryKey: qk.list('goals') });
    },
  });
}

function mergeWeek(week: Week, patch: WeekPatch): Week {
  return {
    ...week,
    ritual: { ...week.ritual, ...patch.ritual },
    saw: { ...week.saw, ...patch.saw },
    review: {
      ...week.review,
      ...(patch.review?.completed === undefined ? {} : { completed: patch.review.completed }),
      answers: { ...week.review.answers, ...patch.review?.answers },
    },
  };
}

/** Saves part of a week document (ritual steps, saw intentions, review). */
export function useWeekPatch(monday: IsoDate) {
  const client = useQueryClient();
  const onError = useErrorToast();
  return useMutation({
    mutationFn: (patch: WeekPatch) => api.week.update(monday, patch),
    onMutate: async (patch) => {
      await client.cancelQueries({ queryKey: qk.week(monday) });
      const saved = client.getQueriesData({ queryKey: qk.week(monday) });
      client.setQueryData<WeekBundle>(qk.week(monday), (bundle) =>
        bundle ? { ...bundle, week: mergeWeek(bundle.week, patch) } : bundle,
      );
      return { saved };
    },
    onError: (error, _patch, context) => {
      restore(client, context?.saved);
      onError(error);
    },
    onSuccess: ({ week, created }) => {
      if (created) track('weekly_plan_created');
      client.setQueryData<WeekBundle>(qk.week(monday), (bundle) => (bundle ? { ...bundle, week } : bundle));
    },
  });
}

export function useProfilePatch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<Omit<Profile, 'updatedAt'>>) => api.profile.update(patch),
    onSuccess: (profile) => client.setQueryData(qk.profile, profile),
  });
}

function mergeDay(day: Day, patch: DayPatch): Day {
  return {
    ...day,
    review: { ...day.review, ...patch.review },
    ...(patch.completed === undefined ? {} : { completed: patch.completed }),
  };
}

export function blankDay(date: IsoDate): Day {
  return {
    date,
    weekStart: mondayOf(date),
    review: { wentWell: '', improve: '', learned: '', mattered: null },
    completed: false,
    completedAt: null,
  };
}

/** Saves part of a day's review; the day lives in its week's bundle. */
export function useDayPatch(date: IsoDate) {
  const client = useQueryClient();
  const onError = useErrorToast();
  const key = qk.week(mondayOf(date));
  const write = (change: (day: Day) => Day) =>
    client.setQueryData<WeekBundle>(key, (bundle) => {
      if (!bundle) return bundle;
      const current = bundle.days.find((d) => d.date === date) ?? blankDay(date);
      return { ...bundle, days: [...bundle.days.filter((d) => d.date !== date), change(current)] };
    });
  return useMutation({
    mutationFn: (patch: DayPatch) => api.day.update(date, patch),
    onMutate: async (patch) => {
      await client.cancelQueries({ queryKey: key });
      const saved = client.getQueriesData({ queryKey: key });
      write((day) => mergeDay(day, patch));
      return { saved };
    },
    onError: (error, _patch, context) => {
      restore(client, context?.saved);
      onError(error);
    },
    onSuccess: ({ day }) => write(() => day),
  });
}

/** Copies chosen unfinished goals and priorities of a week into the next one. */
export function useCarry(monday: IsoDate) {
  const client = useQueryClient();
  const onError = useErrorToast();
  return useMutation({
    mutationFn: (body: { goalIds: string[]; priorityIds: string[] }) => api.week.carry(monday, body),
    onError,
    onSettled: () => {
      void client.invalidateQueries({ queryKey: qk.list('goals') });
      void client.invalidateQueries({ queryKey: qk.week(monday) });
      void client.invalidateQueries({ queryKey: qk.week(addDays(monday, 7)) });
    },
  });
}
