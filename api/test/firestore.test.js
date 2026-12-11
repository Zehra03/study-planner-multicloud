import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose';
import { describe, expect, it, vi } from 'vitest';
import {
  DATASTORE_SCOPE,
  FirestoreError,
  TOKEN_URL,
  createFirestore,
  createTokenProvider,
  decodeFields,
  encodeFields,
} from '../src/lib/firestore.js';

const ROOT = 'https://firestore.googleapis.com/v1/projects/demo/databases/(default)/documents';

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, statusText: String(status), json: async () => body };
}

/** A fetch stand-in that answers from a queue and records every request. */
function fakeFetch(...responses) {
  const calls = [];
  const fetch = vi.fn(async (url, init) => {
    calls.push({ url: new URL(url), method: init.method, headers: init.headers, body: init.body && JSON.parse(init.body) });
    return responses.shift();
  });
  return { fetch, calls };
}

function client(fetch) {
  return createFirestore({ projectId: 'demo', getAccessToken: async () => 'token-1', fetch });
}

describe('Firestore values', () => {
  it('round-trips plain objects', () => {
    const data = { s: 'text', b: true, i: 42, d: 1.5, n: null, list: [1, 'two'], map: { nested: false } };
    expect(decodeFields(encodeFields(data))).toEqual(data);
  });

  it('encodes integers as strings and leaves undefined out', () => {
    expect(encodeFields({ i: 7, skip: undefined })).toEqual({ i: { integerValue: '7' } });
  });
});

describe('createFirestore', () => {
  it('creates a document under the given id', async () => {
    const { fetch, calls } = fakeFetch(
      response(200, { name: `${ROOT}/users/u1/tasks/t1`, fields: { title: { stringValue: 'Read' } } }),
    );
    const doc = await client(fetch).create('users/u1/tasks', 't1', { title: 'Read' });

    expect(doc).toEqual({ id: 't1', title: 'Read' });
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url.href).toBe(`${ROOT}/users/u1/tasks?documentId=t1`);
    expect(calls[0].headers.authorization).toBe('Bearer token-1');
    expect(calls[0].body).toEqual({ fields: { title: { stringValue: 'Read' } } });
  });

  it('updates only the given fields of an existing document', async () => {
    const { fetch, calls } = fakeFetch(
      response(200, { name: `${ROOT}/users/u1/tasks/t1`, fields: { done: { booleanValue: true } } }),
    );
    await client(fetch).update('users/u1/tasks/t1', { done: true, updatedAt: 'now' });

    const { url } = calls[0];
    expect(calls[0].method).toBe('PATCH');
    expect(url.searchParams.getAll('updateMask.fieldPaths')).toEqual(['done', 'updatedAt']);
    expect(url.searchParams.get('currentDocument.exists')).toBe('true');
  });

  it('reports missing documents instead of throwing', async () => {
    const notFound = () => response(404, { error: { code: 404, status: 'NOT_FOUND', message: 'No document' } });
    const { fetch } = fakeFetch(notFound(), notFound(), notFound());
    const db = client(fetch);

    expect(await db.get('users/u1/notes/n1')).toBeNull();
    expect(await db.update('users/u1/notes/n1', { status: 'processed' })).toBeNull();
    expect(await db.remove('users/u1/notes/n1')).toBe(false);
  });

  it('follows page tokens when listing a collection', async () => {
    const doc = (id) => ({ name: `${ROOT}/users/u1/tasks/${id}`, fields: {} });
    const { fetch, calls } = fakeFetch(
      response(200, { documents: [doc('a')], nextPageToken: 'p2' }),
      response(200, { documents: [doc('b')] }),
    );
    const docs = await client(fetch).list('users/u1/tasks');

    expect(docs.map((d) => d.id)).toEqual(['a', 'b']);
    expect(calls[1].url.searchParams.get('pageToken')).toBe('p2');
  });

  it('returns an empty list for an empty collection', async () => {
    const { fetch } = fakeFetch(response(200, {}));
    expect(await client(fetch).list('users/u1/tasks')).toEqual([]);
  });

  it('throws other API errors', async () => {
    const { fetch } = fakeFetch(response(403, { error: { status: 'PERMISSION_DENIED', message: 'denied' } }));
    await expect(client(fetch).list('users/u1/tasks')).rejects.toBeInstanceOf(FirestoreError);
  });

  it('upserts without requiring the document to exist', async () => {
    const { fetch, calls } = fakeFetch(
      response(200, { name: `${ROOT}/users/u1/weeks/2026-12-07`, fields: { saw: { mapValue: { fields: {} } } } }),
    );
    const doc = await client(fetch).upsert('users/u1/weeks/2026-12-07', { saw: {}, updatedAt: 'now' });

    expect(doc.id).toBe('2026-12-07');
    expect(calls[0].method).toBe('PATCH');
    expect(calls[0].url.searchParams.getAll('updateMask.fieldPaths')).toEqual(['saw', 'updatedAt']);
    expect(calls[0].url.searchParams.has('currentDocument.exists')).toBe(false);
  });

  it('refuses an update without fields, which would wipe the document', async () => {
    const { fetch } = fakeFetch();
    await expect(client(fetch).upsert('users/u1', {})).rejects.toThrow(/at least one field/);
    await expect(client(fetch).update('users/u1/tasks/t1', { skip: undefined })).rejects.toThrow(/at least one field/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('queries a subcollection with one equality filter', async () => {
    const { fetch, calls } = fakeFetch(
      response(200, [
        { document: { name: `${ROOT}/users/u1/priorities/p1`, fields: { weekStart: { stringValue: '2026-12-07' } } } },
        { readTime: '2026-12-11T10:00:00Z' },
      ]),
    );
    const docs = await client(fetch).query('users/u1', 'priorities', 'weekStart', '2026-12-07');

    expect(docs).toEqual([{ id: 'p1', weekStart: '2026-12-07' }]);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url.href).toBe(`${ROOT}/users/u1:runQuery`);
    expect(calls[0].body.structuredQuery).toEqual({
      from: [{ collectionId: 'priorities' }],
      where: { fieldFilter: { field: { fieldPath: 'weekStart' }, op: 'EQUAL', value: { stringValue: '2026-12-07' } } },
    });
  });

  it('returns nothing for a query without matches and reports query errors', async () => {
    const { fetch } = fakeFetch(
      response(200, [{ readTime: '2026-12-11T10:00:00Z' }]),
      response(400, [{ error: { status: 'INVALID_ARGUMENT', message: 'bad query' } }]),
    );
    const db = client(fetch);
    expect(await db.query('users/u1', 'daily', 'date', '2026-12-11')).toEqual([]);
    await expect(db.query('users/u1', 'daily', 'date', 1)).rejects.toThrow(/INVALID_ARGUMENT/);
  });
});

describe('createTokenProvider', () => {
  it('signs a JWT bearer assertion and caches the access token', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
    const credentials = {
      client_email: 'api@demo.iam.gserviceaccount.com',
      private_key_id: 'key-1',
      private_key: await exportPKCS8(privateKey),
    };

    let clock = Date.parse('2026-12-11T10:00:00Z');
    const fetch = vi.fn(async (url, init) => {
      expect(url).toBe(TOKEN_URL);
      const form = new URLSearchParams(init.body);
      expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
      const { payload, protectedHeader } = await jwtVerify(form.get('assertion'), publicKey, {
        issuer: credentials.client_email,
        audience: TOKEN_URL,
        currentDate: new Date(clock),
      });
      expect(payload.scope).toBe(DATASTORE_SCOPE);
      expect(protectedHeader.kid).toBe('key-1');
      return response(200, { access_token: `access-${fetch.mock.calls.length}`, expires_in: 3600 });
    });
    const loadCredentials = vi.fn(async () => credentials);
    const getAccessToken = createTokenProvider({ loadCredentials, fetch, now: () => clock });

    expect(await getAccessToken()).toBe('access-1');
    expect(await getAccessToken()).toBe('access-1');
    expect(fetch).toHaveBeenCalledTimes(1);

    clock += 56 * 60 * 1000; // within five minutes of expiry: refresh
    expect(await getAccessToken()).toBe('access-2');
  });

  it('fails clearly when Google rejects the assertion', async () => {
    const { privateKey } = await generateKeyPair('RS256', { extractable: true });
    const credentials = { client_email: 'x@demo.iam.gserviceaccount.com', private_key_id: 'k', private_key: await exportPKCS8(privateKey) };
    const fetch = async () => response(400, { error: 'invalid_grant' });
    const getAccessToken = createTokenProvider({ loadCredentials: async () => credentials, fetch });

    await expect(getAccessToken()).rejects.toThrow(/invalid_grant/);
  });
});
