import { beforeEach, describe, expect, it } from 'vitest';
import { createApiHandler } from '../src/app.js';
import { createStore } from '../src/lib/store.js';
import { routes } from '../src/routes/index.js';

/** An in-memory stand-in with the same contract as the Firestore client. */
function memoryDb() {
  const docs = new Map();
  const idOf = (path) => path.slice(path.lastIndexOf('/') + 1);
  const parentOf = (path) => path.slice(0, path.lastIndexOf('/'));
  return {
    docs,
    async list(collection) {
      return [...docs].filter(([path]) => parentOf(path) === collection).map(([path, d]) => ({ id: idOf(path), ...d }));
    },
    async get(path) {
      return docs.has(path) ? { id: idOf(path), ...docs.get(path) } : null;
    },
    async create(collection, id, data) {
      docs.set(`${collection}/${id}`, { ...data });
      return { id, ...data };
    },
    async update(path, data) {
      if (!docs.has(path)) return null;
      docs.set(path, { ...docs.get(path), ...data });
      return { id: idOf(path), ...docs.get(path) };
    },
    async remove(path) {
      return docs.delete(path);
    },
  };
}

let db;
let api;

beforeEach(() => {
  db = memoryDb();
  const store = createStore(db);
  // The bearer token names the user, so tests can act as different users.
  const authenticate = async (header) => ({ userId: header.replace('Bearer ', '') });
  const handler = createApiHandler({ routes, authenticate, getStore: () => store });

  api = async (method, path, { body, user = 'user-a' } = {}) => {
    const res = await handler({
      rawPath: path,
      requestContext: { http: { method } },
      headers: { authorization: `Bearer ${user}` },
      body: body && JSON.stringify(body),
    });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined };
  };
});

describe('task routes', () => {
  it('creates, lists, completes and deletes a task', async () => {
    const created = await api('POST', '/tasks', { body: { title: 'Lab 3', course: 'CSE415', dueDate: '2026-12-13' } });
    expect(created.status).toBe(201);
    const { id } = created.body;
    expect(db.docs.has(`users/user-a/tasks/${id}`)).toBe(true);

    const done = await api('PATCH', `/tasks/${id}`, { body: { done: true } });
    expect(done.body).toMatchObject({ id, title: 'Lab 3', done: true });

    expect((await api('GET', '/tasks')).body).toHaveLength(1);
    expect((await api('DELETE', `/tasks/${id}`)).status).toBe(204);
    expect((await api('DELETE', `/tasks/${id}`)).status).toBe(404);
  });

  it('keeps every user to their own tasks', async () => {
    const { body: task } = await api('POST', '/tasks', { body: { title: 'Mine', dueDate: '2026-12-20' } });

    expect((await api('GET', '/tasks', { user: 'user-b' })).body).toEqual([]);
    expect((await api('PATCH', `/tasks/${task.id}`, { user: 'user-b', body: { done: true } })).status).toBe(404);
    expect((await api('DELETE', `/tasks/${task.id}`, { user: 'user-b' })).status).toBe(404);
  });

  it('lists open tasks first, by due date', async () => {
    for (const [title, dueDate] of [['later', '2026-12-30'], ['sooner', '2026-12-12']]) {
      await api('POST', '/tasks', { body: { title, dueDate } });
    }
    expect((await api('GET', '/tasks')).body.map((t) => t.title)).toEqual(['sooner', 'later']);
  });
});

describe('note routes', () => {
  const noteId = '0f8fad5b-d9cb-469f-a165-70867728950e';

  beforeEach(() => {
    db.docs.set(`users/user-a/notes/${noteId}`, {
      fileName: 'week1.pdf',
      s3Key: `uploads/user-a/${noteId}/week1.pdf`,
      status: 'uploading',
      createdAt: '2026-12-11T09:00:00.000Z',
    });
  });

  it('never returns the S3 key', async () => {
    const { body } = await api('GET', '/notes');
    expect(body).toHaveLength(1);
    expect(body[0]).not.toHaveProperty('s3Key');
  });

  it('refuses to download a note that is not processed yet', async () => {
    expect((await api('GET', `/notes/${noteId}/download`)).status).toBe(409);
  });

  it('hides notes of other users', async () => {
    expect((await api('GET', `/notes/${noteId}/download`, { user: 'user-b' })).status).toBe(404);
  });
});
