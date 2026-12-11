import { describe, expect, it, vi } from 'vitest';
import { createApiHandler } from '../src/app.js';
import { HttpError, json } from '../src/lib/http.js';
import { compareActivities, compareTasks } from '../src/routes/resources.js';

const event = (method, path, extra = {}) => ({ rawPath: path, requestContext: { http: { method } }, headers: {}, ...extra });

function makeHandler(authenticate = vi.fn(async () => ({ userId: 'u1' }))) {
  const routes = [
    { method: 'GET', pattern: /^\/health$/, public: true, handler: async () => json(200, { ok: true }) },
    { method: 'GET', pattern: /^\/me$/, handler: async ({ user }) => json(200, user) },
    { method: 'POST', pattern: /^\/echo$/, handler: async ({ body }) => json(200, body) },
    { method: 'GET', pattern: /^\/boom$/, handler: async () => { throw new Error('secret detail'); } },
  ];
  return { handler: createApiHandler({ routes, authenticate }), authenticate };
}

describe('createApiHandler', () => {
  it('serves public routes without authentication', async () => {
    const { handler, authenticate } = makeHandler();
    const res = await handler(event('GET', '/health'));
    expect(res.statusCode).toBe(200);
    expect(authenticate).not.toHaveBeenCalled();
  });

  it('passes the authenticated user to protected routes', async () => {
    const { handler } = makeHandler();
    const res = await handler(event('GET', '/me', { headers: { authorization: 'Bearer x' } }));
    expect(JSON.parse(res.body)).toEqual({ userId: 'u1' });
  });

  it('returns the authenticator error status', async () => {
    const { handler } = makeHandler(async () => { throw new HttpError(401, 'Missing bearer token'); });
    const res = await handler(event('GET', '/me'));
    expect(res.statusCode).toBe(401);
  });

  it('returns 404 for unknown routes', async () => {
    const { handler } = makeHandler();
    expect((await handler(event('GET', '/nope'))).statusCode).toBe(404);
  });

  it('rejects malformed JSON with 400', async () => {
    const { handler } = makeHandler();
    const res = await handler(event('POST', '/echo', { body: '{not json' }));
    expect(res.statusCode).toBe(400);
  });

  it('decodes base64 bodies', async () => {
    const { handler } = makeHandler();
    const body = Buffer.from(JSON.stringify({ a: 1 })).toString('base64');
    const res = await handler(event('POST', '/echo', { body, isBase64Encoded: true }));
    expect(JSON.parse(res.body)).toEqual({ a: 1 });
  });

  it('hides unexpected errors behind a generic 500', async () => {
    const { handler } = makeHandler();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await handler(event('GET', '/boom'));
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('secret detail');
  });
});

describe('list order', () => {
  it('orders open tasks before done ones, then by due date, undated last', () => {
    const tasks = [
      { id: 'a', done: true, dueDate: '2026-12-01' },
      { id: 'b', done: false, dueDate: '2026-12-20' },
      { id: 'c', done: false, dueDate: '2026-12-11' },
      { id: 'd', done: false, dueDate: null },
    ];
    expect(tasks.sort(compareTasks).map((t) => t.id)).toEqual(['c', 'b', 'd', 'a']);
  });

  it('orders activities by day and start time, unscheduled last', () => {
    const activities = [
      { id: 'later', date: '2026-12-10', start: '14:00' },
      { id: 'tray', date: null, start: null },
      { id: 'first', date: '2026-12-08', start: '18:00' },
      { id: 'morning', date: '2026-12-10', start: '09:00' },
    ];
    expect(activities.sort(compareActivities).map((a) => a.id)).toEqual(['first', 'morning', 'later', 'tray']);
  });
});
