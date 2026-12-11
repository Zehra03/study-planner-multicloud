import { randomUUID } from 'node:crypto';
import { HttpError, json, noContent } from '../lib/http.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function validateTaskInput(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const course = typeof body?.course === 'string' ? body.course.trim() : '';
  const dueDate = body?.dueDate;

  if (!title || title.length > 200) throw new HttpError(400, 'title is required (at most 200 characters)');
  if (course.length > 100) throw new HttpError(400, 'course must be at most 100 characters');
  if (typeof dueDate !== 'string' || !ISO_DATE.test(dueDate) || Number.isNaN(Date.parse(dueDate))) {
    throw new HttpError(400, 'dueDate must be a date in YYYY-MM-DD format');
  }
  return { title, course, dueDate };
}

/** Open tasks first, each group ordered by due date. */
export function compareTasks(a, b) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  return a.dueDate.localeCompare(b.dueDate);
}

export async function listTasks({ user, store }) {
  const tasks = await store.listTasks(user.userId);
  return json(200, tasks.sort(compareTasks));
}

export async function createTask({ user, store, body }) {
  const input = validateTaskInput(body);
  const now = new Date().toISOString();
  const task = await store.createTask(user.userId, {
    id: randomUUID(),
    ...input,
    done: false,
    createdAt: now,
    updatedAt: now,
  });
  return json(201, task);
}

export async function updateTask({ user, store, body, params: [id] }) {
  if (typeof body?.done !== 'boolean') throw new HttpError(400, 'done must be true or false');

  const task = await store.updateTask(user.userId, id, { done: body.done, updatedAt: new Date().toISOString() });
  if (!task) throw new HttpError(404, 'Task not found');
  return json(200, task);
}

export async function deleteTask({ user, store, params: [id] }) {
  if (!(await store.deleteTask(user.userId, id))) throw new HttpError(404, 'Task not found');
  return noContent();
}
