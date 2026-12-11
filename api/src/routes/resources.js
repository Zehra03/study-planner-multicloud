import { randomUUID } from 'node:crypto';
import { isMonday, mondayOf, toMinutes } from '../lib/dates.js';
import { HttpError, json, noContent } from '../lib/http.js';
import { nullable, optional, required, types as t, validate } from '../lib/validate.js';

// The planning data of Sevenly. Each resource is a Firestore subcollection
// under users/{userId}; this file turns a schema into its CRUD routes.

export const CATEGORIES = ['bigRock', 'study', 'personal', 'appointment', 'renewal'];
export const DIMENSIONS = ['physical', 'mental', 'spiritual', 'social'];

const title = () => required(t.text(200, { min: 1 }));
const ref = () => nullable(t.uuid());
const createdFirst = (a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || createdFirst(a, b);

/** Open tasks first, then by due date (tasks without one last), then oldest first. */
export function compareTasks(a, b) {
  if (Boolean(a.done) !== Boolean(b.done)) return a.done ? 1 : -1;
  if ((a.dueDate ?? null) !== (b.dueDate ?? null)) {
    if (!a.dueDate) return 1;
    if (!b.dueDate) return -1;
    return a.dueDate.localeCompare(b.dueDate);
  }
  return createdFirst(a, b);
}

/** Scheduled activities by day and start time; unscheduled ones last. */
export function compareActivities(a, b) {
  return (
    (a.date ?? '9999-99-99').localeCompare(b.date ?? '9999-99-99') ||
    (a.start ?? '99:99').localeCompare(b.start ?? '99:99') ||
    createdFirst(a, b)
  );
}

/**
 * Each resource: its accepted fields, the defaults of a new record, an
 * optional `derive` that checks cross-field rules and returns computed fields
 * (it sees the whole record, also on PATCH), an optional `limit` that keeps
 * the planner focused, and the list order.
 */
export const resources = {
  roles: {
    label: 'Role',
    fields: {
      name: required(t.text(60, { min: 1 })),
      description: optional(t.text(300)),
      order: optional(t.int(0, 99)),
    },
    defaults: { description: '', order: 0 },
    // Seven rows, like the paper worksheet: a few meaningful roles, not many.
    limit: { max: 7, message: 'You can keep at most 7 roles' },
    sort: byOrder,
    // Goals belong to their role, so they go with it.
    async afterDelete({ store, userId, id }) {
      const goals = await store.where(userId, 'goals', 'roleId', id);
      await Promise.all(goals.map((goal) => store.remove(userId, 'goals', goal.id)));
    },
  },

  goals: {
    label: 'Goal',
    fields: {
      roleId: ref(),
      title: title(),
      horizon: required(t.oneOf(['long', 'week'])),
      weekStart: nullable(t.monday()),
      parentId: ref(), // a weekly goal can serve a long-term goal
      done: optional(t.bool()),
    },
    defaults: { roleId: null, weekStart: null, parentId: null, done: false },
    weekField: 'weekStart',
    derive(goal) {
      if (goal.horizon === 'long') return { weekStart: null };
      if (!goal.weekStart) throw new HttpError(400, 'weekStart is required for a weekly goal');
      return {};
    },
    sort: createdFirst,
  },

  priorities: {
    label: 'Priority',
    fields: {
      weekStart: required(t.monday()),
      title: title(),
      roleId: ref(),
      goalId: ref(),
      done: optional(t.bool()),
      order: optional(t.int(0, 99)),
    },
    defaults: { roleId: null, goalId: null, done: false, order: 0 },
    weekField: 'weekStart',
    limit: { max: 8, scope: 'weekStart', message: 'A week has room for at most 8 priorities' },
    sort: byOrder,
  },

  daily: {
    label: 'Daily priority',
    fields: {
      date: required(t.date()),
      title: title(),
      roleId: ref(),
      goalId: ref(),
      priorityId: ref(),
      done: optional(t.bool()),
      order: optional(t.int(0, 99)),
    },
    defaults: { roleId: null, goalId: null, priorityId: null, done: false, order: 0 },
    weekField: 'weekStart',
    derive: (item) => ({ weekStart: mondayOf(item.date) }),
    limit: { max: 3, scope: 'date', message: 'A day has room for at most 3 priorities' },
    sort: (a, b) => a.date.localeCompare(b.date) || byOrder(a, b),
  },

  activities: {
    label: 'Activity',
    fields: {
      title: title(),
      category: required(t.oneOf(CATEGORIES)),
      weekStart: optional(t.monday()), // only for unscheduled activities
      date: nullable(t.date()),
      start: nullable(t.time()),
      end: nullable(t.time({ endOfDay: true })),
      durationMin: optional(t.int(15, 720)),
      roleId: ref(),
      goalId: ref(),
      taskId: ref(),
      course: optional(t.text(100)),
      dimension: nullable(t.oneOf(DIMENSIONS)),
      quadrant: nullable(t.int(1, 4)),
      done: optional(t.bool()),
    },
    defaults: {
      date: null,
      start: null,
      end: null,
      durationMin: 60,
      roleId: null,
      goalId: null,
      taskId: null,
      course: '',
      dimension: null,
      quadrant: null,
      done: false,
    },
    weekField: 'weekStart',
    derive(activity) {
      const { date, start, end } = activity;
      if (Boolean(start) !== Boolean(end)) throw new HttpError(400, 'start and end must be set together');
      if (start && !date) throw new HttpError(400, 'An activity needs a date to have a time');
      if (!date && !activity.weekStart) throw new HttpError(400, 'weekStart is required for an unscheduled activity');
      if (activity.category === 'renewal' && !activity.dimension) {
        throw new HttpError(400, 'A renewal activity needs a dimension');
      }

      const derived = { dimension: activity.category === 'renewal' ? activity.dimension : null };
      if (date) derived.weekStart = mondayOf(date);
      if (start) {
        const minutes = toMinutes(end) - toMinutes(start);
        if (minutes < 15 || minutes > 720) {
          throw new HttpError(400, 'An activity lasts from 15 minutes to 12 hours, and ends after it starts');
        }
        derived.durationMin = minutes;
      }
      return derived;
    },
    limit: { max: 200, scope: 'weekStart', message: 'A week has room for at most 200 activities' },
    sort: compareActivities,
  },

  tasks: {
    label: 'Task',
    fields: {
      title: title(),
      course: optional(t.text(100)),
      dueDate: nullable(t.date()),
      quadrant: nullable(t.int(1, 4)), // Time Management Matrix; null = not sorted yet
      roleId: ref(),
      goalId: ref(),
      notes: optional(t.text(1000)),
      done: optional(t.bool()),
    },
    defaults: { course: '', dueDate: null, quadrant: null, roleId: null, goalId: null, notes: '', done: false },
    sort: compareTasks,
  },
};

async function checkLimit(store, userId, name, def, record) {
  const { max, scope, message } = def.limit;
  const existing = scope ? await store.where(userId, name, scope, record[scope]) : await store.list(userId, name);
  if (existing.length >= max) throw new HttpError(409, message);
}

function routesFor(name, def) {
  const tracksDone = 'done' in def.fields;
  const notFound = () => new HttpError(404, `${def.label} not found`);

  async function list({ user, store, query }) {
    let items;
    if (def.weekField && query?.week !== undefined) {
      if (!isMonday(query.week)) throw new HttpError(400, 'week must be the Monday that starts a week (YYYY-MM-DD)');
      items = await store.where(user.userId, name, def.weekField, query.week);
    } else {
      items = await store.list(user.userId, name);
    }
    return json(200, items.sort(def.sort));
  }

  async function create({ user, store, body }) {
    const input = validate(def.fields, body);
    let record = { ...def.defaults, ...input };
    record = { ...record, ...def.derive?.(record) };
    if (def.limit) await checkLimit(store, user.userId, name, def, record);

    const now = new Date().toISOString();
    const created = await store.create(user.userId, name, {
      id: randomUUID(),
      ...record,
      ...(tracksDone ? { doneAt: record.done ? now : null } : {}),
      createdAt: now,
      updatedAt: now,
    });
    return json(201, created);
  }

  async function update({ user, store, body, params: [id] }) {
    const patch = validate(def.fields, body, { partial: true });
    if (Object.keys(patch).length === 0) throw new HttpError(400, 'Nothing to update');

    const current = await store.get(user.userId, name, id);
    if (!current) throw notFound();
    const changes = { ...patch, ...def.derive?.({ ...current, ...patch }) };

    // Moving an item into another week or day must respect that one's limit.
    const scope = def.limit?.scope;
    if (scope && scope in changes && changes[scope] !== current[scope]) {
      await checkLimit(store, user.userId, name, def, { ...current, ...changes });
    }

    const now = new Date().toISOString();
    if (tracksDone && 'done' in patch && patch.done !== Boolean(current.done)) {
      changes.doneAt = patch.done ? now : null;
    }
    const updated = await store.update(user.userId, name, id, { ...changes, updatedAt: now });
    if (!updated) throw notFound(); // deleted in the meantime
    return json(200, updated);
  }

  async function remove({ user, store, params: [id] }) {
    if (!(await store.remove(user.userId, name, id))) throw notFound();
    await def.afterDelete?.({ store, userId: user.userId, id });
    return noContent();
  }

  const ID = '([0-9a-fA-F-]{36})';
  return [
    { method: 'GET', pattern: new RegExp(`^/${name}$`), handler: list },
    { method: 'POST', pattern: new RegExp(`^/${name}$`), handler: create },
    { method: 'PATCH', pattern: new RegExp(`^/${name}/${ID}$`), handler: update },
    { method: 'DELETE', pattern: new RegExp(`^/${name}/${ID}$`), handler: remove },
  ];
}

export function resourceRoutes() {
  return Object.entries(resources).flatMap(([name, def]) => routesFor(name, def));
}
