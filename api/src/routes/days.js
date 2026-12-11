import { isIsoDate, mondayOf } from '../lib/dates.js';
import { HttpError, json } from '../lib/http.js';
import { nullable, optional, types as t, validate } from '../lib/validate.js';

// The daily review: users/{userId}/days/{YYYY-MM-DD}. It only records the
// reflection; moving unfinished items is done on the items themselves, so a
// daily change never silently edits the weekly goals.

const FIELDS = {
  review: optional(
    t.object({
      wentWell: optional(t.text(2000)),
      improve: optional(t.text(2000)),
      learned: optional(t.text(2000)),
      mattered: nullable(t.oneOf(['yes', 'partly', 'no'])),
    }),
  ),
  completed: optional(t.bool()),
};

export function toDay(doc) {
  return {
    date: doc.date ?? doc.id,
    weekStart: doc.weekStart,
    review: { wentWell: '', improve: '', learned: '', mattered: null, ...doc.review },
    completed: Boolean(doc.completed),
    completedAt: doc.completedAt ?? null,
  };
}

export async function updateDay({ user, store, body, params: [date] }) {
  if (!isIsoDate(date)) throw new HttpError(400, 'A day is named by its date (YYYY-MM-DD)');
  const patch = validate(FIELDS, body, { partial: true });
  if (Object.keys(patch).length === 0) throw new HttpError(400, 'Nothing to update');

  const current = await store.get(user.userId, 'days', date);
  const now = new Date().toISOString();
  const changes = { updatedAt: now };
  if (!current) Object.assign(changes, { date, weekStart: mondayOf(date), createdAt: now });
  if (patch.review) changes.review = { ...current?.review, ...patch.review };
  if ('completed' in patch) {
    changes.completed = patch.completed;
    changes.completedAt = patch.completed ? (current?.completedAt ?? now) : null;
  }

  const saved = await store.upsert(user.userId, 'days', date, changes);
  return json(current ? 200 : 201, { day: toDay(saved), created: !current });
}
