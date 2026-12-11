import { HttpError, json } from '../lib/http.js';
import { nullable, optional, required, types as t, validate } from '../lib/validate.js';

// The personal mission page and the user's settings, kept on the user
// document (users/{userId}) itself.

const FIELDS = {
  mission: optional(t.text(4000)),
  vision: optional(t.text(2000)),
  mattersMost: optional(t.text(2000)),
  values: optional(
    t.list(t.object({ name: required(t.text(40, { min: 1 })), note: optional(t.text(200)) }, { partial: false }), 12),
  ),
  principles: optional(t.list(t.text(200, { min: 1 }), 12)),
  locale: nullable(t.oneOf(['tr', 'en'])),
  onboardingDone: optional(t.bool()),
};

const EMPTY = {
  mission: '',
  vision: '',
  mattersMost: '',
  values: [],
  principles: [],
  locale: null,
  onboardingDone: false,
  updatedAt: null,
};

export function toProfile(doc) {
  const { id, ...fields } = doc ?? {};
  return { ...EMPTY, ...fields };
}

export async function getProfile({ user, store }) {
  return json(200, toProfile(await store.getProfile(user.userId)));
}

export async function updateProfile({ user, store, body }) {
  const patch = validate(FIELDS, body, { partial: true });
  if (Object.keys(patch).length === 0) throw new HttpError(400, 'Nothing to update');

  const saved = await store.saveProfile(user.userId, { ...patch, updatedAt: new Date().toISOString() });
  return json(200, toProfile(saved));
}
