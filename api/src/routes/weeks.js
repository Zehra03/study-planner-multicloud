import { randomUUID } from 'node:crypto';
import { addDays, isMonday } from '../lib/dates.js';
import { HttpError, json } from '../lib/http.js';
import { optional, types as t, validate } from '../lib/validate.js';
import { toDay } from './days.js';
import { DIMENSIONS, resources } from './resources.js';

// A week is named by its Monday. Its document (users/{userId}/weeks/{monday})
// keeps the weekly planning ritual, the four "sharpen the saw" intentions and
// the weekly review; everything else of the week is queried by weekStart.

export const RITUAL_STEPS = ['rolesReviewed', 'goalsSet', 'prioritiesSet', 'bigRocksPlaced', 'restArranged', 'reviewed'];
export const REVIEW_QUESTIONS = ['roles', 'quadrantTwo', 'completed', 'continuing', 'balance', 'intentional', 'improve'];

const fieldsOf = (keys, spec) => Object.fromEntries(keys.map((key) => [key, optional(spec)]));

const WEEK_FIELDS = {
  ritual: optional(t.object(fieldsOf(RITUAL_STEPS, t.bool()))),
  saw: optional(t.object(fieldsOf(DIMENSIONS, t.text(500)))),
  review: optional(
    t.object({
      answers: optional(t.object(fieldsOf(REVIEW_QUESTIONS, t.text(2000)))),
      completed: optional(t.bool()),
    }),
  ),
};

const CARRY_FIELDS = {
  goalIds: optional(t.list(t.uuid(), 20)),
  priorityIds: optional(t.list(t.uuid(), 8)),
};

function weekOf(raw) {
  if (!isMonday(raw)) throw new HttpError(400, 'A week is named by its Monday (YYYY-MM-DD)');
  return raw;
}

export function toWeek(weekStart, doc) {
  const blank = (keys, value) => Object.fromEntries(keys.map((key) => [key, value]));
  return {
    weekStart,
    planned: Boolean(doc),
    plannedAt: doc?.plannedAt ?? null,
    ritual: { ...blank(RITUAL_STEPS, false), ...doc?.ritual },
    saw: { ...blank(DIMENSIONS, ''), ...doc?.saw },
    review: {
      answers: { ...blank(REVIEW_QUESTIONS, ''), ...doc?.review?.answers },
      completed: Boolean(doc?.review?.completed),
      completedAt: doc?.review?.completedAt ?? null,
    },
  };
}

/** Everything the planner shows for one week, in one round trip. */
export async function getWeek({ user, store, params: [raw] }) {
  const weekStart = weekOf(raw);
  const { userId } = user;
  const [week, priorities, daily, activities, days] = await Promise.all([
    store.get(userId, 'weeks', weekStart),
    store.where(userId, 'priorities', 'weekStart', weekStart),
    store.where(userId, 'daily', 'weekStart', weekStart),
    store.where(userId, 'activities', 'weekStart', weekStart),
    store.where(userId, 'days', 'weekStart', weekStart),
  ]);
  return json(200, {
    week: toWeek(weekStart, week),
    priorities: priorities.sort(resources.priorities.sort),
    daily: daily.sort(resources.daily.sort),
    activities: activities.sort(resources.activities.sort),
    days: days.map(toDay).sort((a, b) => a.date.localeCompare(b.date)),
  });
}

/**
 * Saves part of the week document; nested maps are merged, so the client can
 * send one ritual step or one answer. The first save plans the week.
 */
export async function updateWeek({ user, store, body, params: [raw] }) {
  const weekStart = weekOf(raw);
  const patch = validate(WEEK_FIELDS, body, { partial: true });
  if (Object.keys(patch).length === 0) throw new HttpError(400, 'Nothing to update');

  const current = await store.get(user.userId, 'weeks', weekStart);
  const now = new Date().toISOString();
  const changes = { updatedAt: now };
  if (!current) Object.assign(changes, { weekStart, plannedAt: now, createdAt: now });
  if (patch.ritual) changes.ritual = { ...current?.ritual, ...patch.ritual };
  if (patch.saw) changes.saw = { ...current?.saw, ...patch.saw };
  if (patch.review) {
    const before = current?.review ?? {};
    const review = { ...before, ...patch.review, answers: { ...before.answers, ...patch.review.answers } };
    review.completedAt = review.completed ? (before.completedAt ?? now) : null;
    changes.review = review;
  }

  const saved = await store.upsert(user.userId, 'weeks', weekStart, changes);
  return json(current ? 200 : 201, { week: toWeek(weekStart, saved), created: !current });
}

/**
 * Copies the chosen unfinished goals and priorities of a week into the next
 * week. Nothing moves unless the user picked it; the originals stay where
 * they were, marked with carriedTo.
 */
export async function carryOver({ user, store, body, params: [raw] }) {
  const weekStart = weekOf(raw);
  const nextWeek = addDays(weekStart, 7);
  const { goalIds = [], priorityIds = [] } = validate(CARRY_FIELDS, body);
  if (goalIds.length + priorityIds.length === 0) throw new HttpError(400, 'Choose at least one item to carry over');

  const { userId } = user;
  const load = (name, ids) => Promise.all([...new Set(ids)].map((id) => store.get(userId, name, id)));
  const [goals, priorities] = await Promise.all([load('goals', goalIds), load('priorities', priorityIds)]);

  for (const item of [...goals, ...priorities]) {
    if (!item) throw new HttpError(404, 'Item not found');
    if (item.weekStart !== weekStart || item.done || item.carriedTo) {
      throw new HttpError(409, 'Only unfinished goals and priorities of this week can be carried over');
    }
  }
  let order = 0;
  if (priorities.length > 0) {
    const waiting = await store.where(userId, 'priorities', 'weekStart', nextWeek);
    if (waiting.length + priorities.length > resources.priorities.limit.max) {
      throw new HttpError(409, resources.priorities.limit.message);
    }
    order = waiting.length;
  }

  const now = new Date().toISOString();
  async function carry(name, item, extra = {}) {
    const { id, createdAt, updatedAt, done, doneAt, carriedFrom, carriedTo, ...fields } = item;
    const copy = await store.create(userId, name, {
      id: randomUUID(),
      ...fields,
      ...extra,
      weekStart: nextWeek,
      done: false,
      doneAt: null,
      carriedFrom: weekStart,
      createdAt: now,
      updatedAt: now,
    });
    await store.update(userId, name, id, { carriedTo: nextWeek, updatedAt: now });
    return copy;
  }

  const carriedGoals = await Promise.all(goals.map((goal) => carry('goals', goal)));
  // A carried priority keeps pointing at its goal: at the new copy if that goal came along too.
  const newGoalId = new Map(goals.map((goal, i) => [goal.id, carriedGoals[i].id]));
  const carriedPriorities = await Promise.all(
    priorities.map((priority, i) =>
      carry('priorities', priority, {
        order: order + i,
        goalId: newGoalId.get(priority.goalId) ?? priority.goalId ?? null,
      }),
    ),
  );
  return json(200, { weekStart: nextWeek, goals: carriedGoals, priorities: carriedPriorities });
}
