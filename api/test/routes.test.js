import { beforeEach, describe, expect, it } from 'vitest';
import { createApiHandler } from '../src/app.js';
import { createStore } from '../src/lib/store.js';
import { routes } from '../src/routes/index.js';

/** An in-memory stand-in with the same contract as the Firestore client. */
function memoryDb() {
  const docs = new Map();
  const idOf = (path) => path.slice(path.lastIndexOf('/') + 1);
  const parentOf = (path) => path.slice(0, path.lastIndexOf('/'));
  const read = (path) => ({ id: idOf(path), ...docs.get(path) });
  return {
    docs,
    async list(collection) {
      return [...docs.keys()].filter((path) => parentOf(path) === collection).map(read);
    },
    async query(parent, collectionId, field, value) {
      return (await this.list(`${parent}/${collectionId}`)).filter((doc) => doc[field] === value);
    },
    async get(path) {
      return docs.has(path) ? read(path) : null;
    },
    async create(collection, id, data) {
      docs.set(`${collection}/${id}`, { ...data });
      return read(`${collection}/${id}`);
    },
    async update(path, data) {
      if (!docs.has(path)) return null;
      docs.set(path, { ...docs.get(path), ...data });
      return read(path);
    },
    async upsert(path, data) {
      docs.set(path, { ...docs.get(path), ...data });
      return read(path);
    },
    async remove(path) {
      return docs.delete(path);
    },
  };
}

const WEEK = '2026-12-07'; // a Monday
const NEXT_WEEK = '2026-12-14';

let db;
let api;

beforeEach(() => {
  db = memoryDb();
  const store = createStore(db);
  // The bearer token names the user, so tests can act as different users.
  const authenticate = async (header) => ({ userId: header.replace('Bearer ', '') });
  const handler = createApiHandler({ routes, authenticate, getStore: () => store });

  api = async (method, path, { body, query, user = 'user-a' } = {}) => {
    const res = await handler({
      rawPath: path,
      requestContext: { http: { method } },
      headers: { authorization: `Bearer ${user}` },
      queryStringParameters: query,
      body: body && JSON.stringify(body),
    });
    return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : undefined };
  };
});

const post = async (path, body) => {
  const res = await api('POST', path, { body });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body;
};

describe('tasks', () => {
  it('creates, lists, completes and deletes a task', async () => {
    const { id } = await post('/tasks', { title: 'Lab 3', course: 'CSE415', dueDate: '2026-12-13' });
    expect(db.docs.has(`users/user-a/tasks/${id}`)).toBe(true);

    const done = await api('PATCH', `/tasks/${id}`, { body: { done: true } });
    expect(done.body).toMatchObject({ id, title: 'Lab 3', done: true });
    expect(done.body.doneAt).toEqual(expect.any(String));

    expect((await api('GET', '/tasks')).body).toHaveLength(1);
    expect((await api('DELETE', `/tasks/${id}`)).status).toBe(204);
    expect((await api('DELETE', `/tasks/${id}`)).status).toBe(404);
  });

  it('keeps every user to their own tasks', async () => {
    const task = await post('/tasks', { title: 'Mine', dueDate: '2026-12-20' });

    expect((await api('GET', '/tasks', { user: 'user-b' })).body).toEqual([]);
    expect((await api('PATCH', `/tasks/${task.id}`, { user: 'user-b', body: { done: true } })).status).toBe(404);
    expect((await api('DELETE', `/tasks/${task.id}`, { user: 'user-b' })).status).toBe(404);
  });

  it('lists open tasks first, by due date, undated ones last', async () => {
    await post('/tasks', { title: 'someday' });
    await post('/tasks', { title: 'later', dueDate: '2026-12-30' });
    await post('/tasks', { title: 'sooner', dueDate: '2026-12-12' });
    expect((await api('GET', '/tasks')).body.map((t) => t.title)).toEqual(['sooner', 'later', 'someday']);
  });

  it('moves a task between quadrants and clears doneAt when reopened', async () => {
    const task = await post('/tasks', { title: 'Plan the term', quadrant: 1 });
    expect((await api('PATCH', `/tasks/${task.id}`, { body: { quadrant: 2 } })).body.quadrant).toBe(2);

    await api('PATCH', `/tasks/${task.id}`, { body: { done: true } });
    const reopened = await api('PATCH', `/tasks/${task.id}`, { body: { done: false } });
    expect(reopened.body).toMatchObject({ done: false, doneAt: null, title: 'Plan the term' });
  });

  it('rejects fields the API does not accept and invalid values', async () => {
    expect((await api('POST', '/tasks', { body: { title: 'x', userId: 'someone-else' } })).status).toBe(400);
    expect((await api('POST', '/tasks', { body: { title: 'x', quadrant: 5 } })).status).toBe(400);
    expect((await api('POST', '/tasks', { body: { title: '   ' } })).status).toBe(400);
    expect((await api('POST', '/tasks', { body: { title: 'x', dueDate: '13.12.2026' } })).status).toBe(400);
  });
});

describe('roles and goals', () => {
  it('keeps at most seven roles', async () => {
    for (let i = 0; i < 7; i += 1) await post('/roles', { name: `Role ${i}`, order: i });
    const eighth = await api('POST', '/roles', { body: { name: 'One too many' } });
    expect(eighth.status).toBe(409);
  });

  it('deletes the goals of a deleted role', async () => {
    const role = await post('/roles', { name: 'Student' });
    const other = await post('/roles', { name: 'Athlete' });
    await post('/goals', { roleId: role.id, title: 'Finish the algorithms revision', horizon: 'long' });
    const kept = await post('/goals', { roleId: other.id, title: 'Run 5 km', horizon: 'long' });

    expect((await api('DELETE', `/roles/${role.id}`)).status).toBe(204);
    expect((await api('GET', '/goals')).body.map((g) => g.id)).toEqual([kept.id]);
  });

  it('needs a week for a weekly goal and drops it for a long-term one', async () => {
    expect((await api('POST', '/goals', { body: { title: 'Review DP', horizon: 'week' } })).status).toBe(400);
    expect((await api('POST', '/goals', { body: { title: 'x', horizon: 'week', weekStart: '2026-12-09' } })).status).toBe(400);

    const weekly = await post('/goals', { title: 'Review DP', horizon: 'week', weekStart: WEEK });
    const long = await api('PATCH', `/goals/${weekly.id}`, { body: { horizon: 'long' } });
    expect(long.body.weekStart).toBeNull();
  });

  it('filters goals by week', async () => {
    await post('/goals', { title: 'This week', horizon: 'week', weekStart: WEEK });
    await post('/goals', { title: 'Next week', horizon: 'week', weekStart: NEXT_WEEK });
    const { body } = await api('GET', '/goals', { query: { week: WEEK } });
    expect(body.map((g) => g.title)).toEqual(['This week']);
  });
});

describe('weekly and daily priorities', () => {
  it('keeps at most eight priorities a week, filtered by week', async () => {
    for (let i = 0; i < 8; i += 1) await post('/priorities', { weekStart: WEEK, title: `P${i}`, order: i });
    expect((await api('POST', '/priorities', { body: { weekStart: WEEK, title: 'P8' } })).status).toBe(409);
    await post('/priorities', { weekStart: NEXT_WEEK, title: 'Next' });

    const { body } = await api('GET', '/priorities', { query: { week: WEEK } });
    expect(body.map((p) => p.title)).toEqual(['P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7']);
    expect((await api('GET', '/priorities', { query: { week: '2026-12-08' } })).status).toBe(400);
  });

  it('files a daily priority under the Monday of its week', async () => {
    const sunday = await post('/daily', { date: '2026-12-13', title: 'Read chapter 4' });
    expect(sunday.weekStart).toBe(WEEK);
  });

  it('keeps at most three priorities a day, also when moving one', async () => {
    for (let i = 0; i < 3; i += 1) await post('/daily', { date: '2026-12-10', title: `D${i}` });
    expect((await api('POST', '/daily', { body: { date: '2026-12-10', title: 'D3' } })).status).toBe(409);

    const elsewhere = await post('/daily', { date: '2026-12-11', title: 'Move me' });
    expect((await api('PATCH', `/daily/${elsewhere.id}`, { body: { date: '2026-12-10' } })).status).toBe(409);
    const moved = await api('PATCH', `/daily/${elsewhere.id}`, { body: { date: '2026-12-15' } });
    expect(moved.body).toMatchObject({ date: '2026-12-15', weekStart: NEXT_WEEK });
  });
});

describe('activities', () => {
  it('derives the week and the duration of a scheduled activity', async () => {
    const study = await post('/activities', {
      title: 'Algorithms revision',
      category: 'study',
      date: '2026-12-10',
      start: '14:00',
      end: '15:30',
      course: 'CSE331',
    });
    expect(study).toMatchObject({ weekStart: WEEK, durationMin: 90, done: false });
  });

  it('places an unscheduled big rock later and keeps its length when unscheduled again', async () => {
    const rock = await post('/activities', { title: 'Project milestone', category: 'bigRock', weekStart: WEEK });
    expect(rock).toMatchObject({ date: null, durationMin: 60 });

    const placed = await api('PATCH', `/activities/${rock.id}`, {
      body: { date: '2026-12-15', start: '09:00', end: '11:00' },
    });
    expect(placed.body).toMatchObject({ weekStart: NEXT_WEEK, durationMin: 120 });

    const unplaced = await api('PATCH', `/activities/${rock.id}`, { body: { date: null, start: null, end: null } });
    expect(unplaced.body).toMatchObject({ date: null, weekStart: NEXT_WEEK, durationMin: 120 });
  });

  it('checks times, dates and renewal dimensions', async () => {
    const base = { title: 'x', category: 'personal', date: '2026-12-10' };
    expect((await api('POST', '/activities', { body: { ...base, start: '15:00', end: '14:00' } })).status).toBe(400);
    expect((await api('POST', '/activities', { body: { ...base, start: '15:00' } })).status).toBe(400);
    expect((await api('POST', '/activities', { body: { title: 'x', category: 'study', start: '09:00', end: '10:00' } })).status).toBe(400);
    expect((await api('POST', '/activities', { body: { title: 'x', category: 'bigRock' } })).status).toBe(400);
    expect((await api('POST', '/activities', { body: { ...base, category: 'renewal' } })).status).toBe(400);

    const evening = await post('/activities', { ...base, category: 'renewal', dimension: 'physical', start: '22:30', end: '24:00' });
    expect(evening.durationMin).toBe(90);
  });
});

describe('profile', () => {
  it('starts empty and saves partial updates', async () => {
    expect((await api('GET', '/profile')).body).toMatchObject({ mission: '', values: [], locale: null });

    await api('PATCH', '/profile', { body: { mission: '  Learn deeply, help generously.  ' } });
    await api('PATCH', '/profile', { body: { values: [{ name: 'Curiosity' }], locale: 'tr' } });
    const { body } = await api('GET', '/profile');
    expect(body).toMatchObject({ mission: 'Learn deeply, help generously.', values: [{ name: 'Curiosity' }], locale: 'tr' });
    expect(body).not.toHaveProperty('id');
  });

  it('rejects a value without a name', async () => {
    expect((await api('PATCH', '/profile', { body: { values: [{ note: 'no name' }] } })).status).toBe(400);
  });
});

describe('weeks', () => {
  it('returns everything of one week in one bundle', async () => {
    await post('/priorities', { weekStart: WEEK, title: 'Mine' });
    await post('/priorities', { weekStart: NEXT_WEEK, title: 'Not this week' });
    await post('/daily', { date: '2026-12-09', title: 'Today' });
    await post('/activities', { title: 'Gym', category: 'renewal', dimension: 'physical', date: '2026-12-08', start: '07:00', end: '08:00' });

    const { status, body } = await api('GET', `/weeks/${WEEK}`);
    expect(status).toBe(200);
    expect(body.week).toMatchObject({ weekStart: WEEK, planned: false, ritual: { goalsSet: false } });
    expect(body.priorities.map((p) => p.title)).toEqual(['Mine']);
    expect(body.daily).toHaveLength(1);
    expect(body.activities).toHaveLength(1);
    expect((await api('GET', '/weeks/2026-12-09')).status).toBe(400);
  });

  it('plans a week on the first save and merges later ones', async () => {
    const first = await api('PATCH', `/weeks/${WEEK}`, { body: { ritual: { rolesReviewed: true } } });
    expect(first.status).toBe(201);
    expect(first.body.created).toBe(true);

    const second = await api('PATCH', `/weeks/${WEEK}`, { body: { ritual: { goalsSet: true }, saw: { physical: 'Run twice' } } });
    expect(second.body.created).toBe(false);
    expect(second.body.week.ritual).toMatchObject({ rolesReviewed: true, goalsSet: true, bigRocksPlaced: false });
    expect(second.body.week.saw.physical).toBe('Run twice');
  });

  it('stamps the weekly review once when it is completed', async () => {
    await api('PATCH', `/weeks/${WEEK}`, { body: { review: { answers: { improve: 'Sleep earlier' } } } });
    const done = await api('PATCH', `/weeks/${WEEK}`, { body: { review: { completed: true } } });
    const { completedAt } = done.body.week.review;
    expect(completedAt).toEqual(expect.any(String));
    expect(done.body.week.review.answers.improve).toBe('Sleep earlier');

    const again = await api('PATCH', `/weeks/${WEEK}`, { body: { review: { answers: { roles: 'Mostly' } } } });
    expect(again.body.week.review.completedAt).toBe(completedAt);
  });

  it('carries chosen unfinished items into the next week', async () => {
    const goal = await post('/goals', { title: 'Finish lab report', horizon: 'week', weekStart: WEEK });
    const priority = await post('/priorities', { weekStart: WEEK, title: 'Write the report', goalId: goal.id });
    const { status, body } = await api('POST', `/weeks/${WEEK}/carry`, {
      body: { goalIds: [goal.id], priorityIds: [priority.id] },
    });

    expect(status).toBe(200);
    const [newGoal] = body.goals;
    expect(newGoal).toMatchObject({ weekStart: NEXT_WEEK, carriedFrom: WEEK, done: false, title: 'Finish lab report' });
    expect(body.priorities[0]).toMatchObject({ weekStart: NEXT_WEEK, goalId: newGoal.id });
    expect((await api('GET', '/goals', { query: { week: WEEK } })).body[0].carriedTo).toBe(NEXT_WEEK);

    // Already carried (or done) items cannot be carried again.
    expect((await api('POST', `/weeks/${WEEK}/carry`, { body: { goalIds: [goal.id] } })).status).toBe(409);
  });
});

describe('days', () => {
  it('saves the daily review under its week', async () => {
    const first = await api('PATCH', '/days/2026-12-11', {
      body: { review: { wentWell: 'Deep work in the morning', mattered: 'yes' }, completed: true },
    });
    expect(first.status).toBe(201);
    expect(first.body.day).toMatchObject({ date: '2026-12-11', weekStart: WEEK, completed: true });

    const { body } = await api('GET', `/weeks/${WEEK}`);
    expect(body.days.map((d) => d.date)).toEqual(['2026-12-11']);
    expect(body.days[0].review).toMatchObject({ wentWell: 'Deep work in the morning', mattered: 'yes', improve: '' });
  });
});

describe('export', () => {
  it('returns all of the caller data without storage keys', async () => {
    await post('/roles', { name: 'Student' });
    await api('PATCH', '/profile', { body: { mission: 'Be useful.' } });
    db.docs.set('users/user-a/notes/0f8fad5b-d9cb-469f-a165-70867728950e', { fileName: 'a.pdf', s3Key: 'secret/key' });

    const { body } = await api('GET', '/export');
    expect(body.profile.mission).toBe('Be useful.');
    expect(body.roles).toHaveLength(1);
    expect(body.notes[0]).not.toHaveProperty('s3Key');
    expect((await api('GET', '/export', { user: 'user-b' })).body.roles).toEqual([]);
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
