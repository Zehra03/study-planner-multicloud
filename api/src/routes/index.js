import { json } from '../lib/http.js';
import { updateDay } from './days.js';
import { exportData } from './export.js';
import { createNote, deleteNote, downloadNote, listNotes } from './notes.js';
import { getProfile, updateProfile } from './profile.js';
import { resourceRoutes } from './resources.js';
import { carryOver, getWeek, updateWeek } from './weeks.js';

const ID = '([0-9a-fA-F-]{36})';
const DATE = '(\\d{4}-\\d{2}-\\d{2})';

export const routes = [
  { method: 'GET', pattern: /^\/health$/, public: true, handler: async () => json(200, { ok: true }) },
  { method: 'GET', pattern: /^\/me$/, handler: async ({ user }) => json(200, user) },

  // Personal mission, values and settings
  { method: 'GET', pattern: /^\/profile$/, handler: getProfile },
  { method: 'PATCH', pattern: /^\/profile$/, handler: updateProfile },

  // roles, goals, priorities, daily, activities, tasks
  ...resourceRoutes(),

  // A week by its Monday: everything in it, its ritual and review, carry-over
  { method: 'GET', pattern: new RegExp(`^/weeks/${DATE}$`), handler: getWeek },
  { method: 'PATCH', pattern: new RegExp(`^/weeks/${DATE}$`), handler: updateWeek },
  { method: 'POST', pattern: new RegExp(`^/weeks/${DATE}/carry$`), handler: carryOver },

  // The daily review
  { method: 'PATCH', pattern: new RegExp(`^/days/${DATE}$`), handler: updateDay },

  { method: 'GET', pattern: /^\/export$/, handler: exportData },

  // Study materials (stored as "notes")
  { method: 'GET', pattern: /^\/notes$/, handler: listNotes },
  { method: 'POST', pattern: /^\/notes$/, handler: createNote },
  { method: 'GET', pattern: new RegExp(`^/notes/${ID}/download$`), handler: downloadNote },
  { method: 'DELETE', pattern: new RegExp(`^/notes/${ID}$`), handler: deleteNote },
];
