import { json } from '../lib/http.js';
import { toNoteDto } from './notes.js';
import { toProfile } from './profile.js';

const COLLECTIONS = ['roles', 'goals', 'priorities', 'daily', 'activities', 'tasks', 'weeks', 'days', 'notes'];

/** All of the caller's data as one JSON document (Settings → Download my data). */
export async function exportData({ user, store }) {
  const [profile, ...lists] = await Promise.all([
    store.getProfile(user.userId),
    ...COLLECTIONS.map((name) => store.list(user.userId, name)),
  ]);
  const data = Object.fromEntries(
    COLLECTIONS.map((name, i) => [name, name === 'notes' ? lists[i].map(toNoteDto) : lists[i]]),
  );
  return json(200, { app: 'Sevenly', exportedAt: new Date().toISOString(), profile: toProfile(profile), ...data });
}
