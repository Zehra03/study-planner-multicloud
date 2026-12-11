import { json } from '../lib/http.js';
import { createNote, deleteNote, downloadNote, listNotes } from './notes.js';
import { createTask, deleteTask, listTasks, updateTask } from './tasks.js';

const ID = '([0-9a-fA-F-]{36})';

export const routes = [
  { method: 'GET', pattern: /^\/health$/, public: true, handler: async () => json(200, { ok: true }) },
  { method: 'GET', pattern: /^\/me$/, handler: async ({ user }) => json(200, user) },

  { method: 'GET', pattern: /^\/tasks$/, handler: listTasks },
  { method: 'POST', pattern: /^\/tasks$/, handler: createTask },
  { method: 'PATCH', pattern: new RegExp(`^/tasks/${ID}$`), handler: updateTask },
  { method: 'DELETE', pattern: new RegExp(`^/tasks/${ID}$`), handler: deleteTask },

  { method: 'GET', pattern: /^\/notes$/, handler: listNotes },
  { method: 'POST', pattern: /^\/notes$/, handler: createNote },
  { method: 'GET', pattern: new RegExp(`^/notes/${ID}/download$`), handler: downloadNote },
  { method: 'DELETE', pattern: new RegExp(`^/notes/${ID}$`), handler: deleteNote },
];
