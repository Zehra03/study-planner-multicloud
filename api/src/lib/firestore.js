import { SignJWT, importPKCS8 } from 'jose';

// A small client for the Firestore REST API (v1). The Lambdas only need
// document reads and writes plus single-field equality queries, so this
// avoids bundling the gRPC-based Google SDK.

const API_ROOT = 'https://firestore.googleapis.com/v1';
export const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const DATASTORE_SCOPE = 'https://www.googleapis.com/auth/datastore';

export class FirestoreError extends Error {
  constructor(httpStatus, status, message) {
    super(`Firestore ${httpStatus} ${status}: ${message}`);
    this.httpStatus = httpStatus;
    this.status = status;
  }
}

// ---- Values ----------------------------------------------------------------

export function encodeValue(value) {
  if (value === null) return { nullValue: null };
  switch (typeof value) {
    case 'string':
      return { stringValue: value };
    case 'boolean':
      return { booleanValue: value };
    case 'number':
      return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
    case 'object':
      return Array.isArray(value)
        ? { arrayValue: { values: value.map(encodeValue) } }
        : { mapValue: { fields: encodeFields(value) } };
    default:
      throw new TypeError(`Cannot store a ${typeof value} in Firestore`);
  }
}

/** Encodes a plain object; keys whose value is undefined are left out. */
export function encodeFields(object) {
  const fields = {};
  for (const [key, value] of Object.entries(object)) {
    if (value !== undefined) fields[key] = encodeValue(value);
  }
  return fields;
}

export function decodeValue(value) {
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields);
  return Object.values(value)[0]; // bytes, reference, geo point: not used by this app
}

export function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));
}

/** A REST document as a plain object; `id` is the last segment of its name. */
export function fromDocument(doc) {
  return { id: doc.name.slice(doc.name.lastIndexOf('/') + 1), ...decodeFields(doc.fields) };
}

// ---- Documents -------------------------------------------------------------

/**
 * Paths are relative to the database root, e.g. "users/<uid>/tasks" for a
 * collection or "users/<uid>/tasks/<id>" for a document.
 */
export function createFirestore({ projectId, databaseId = '(default)', getAccessToken, fetch = globalThis.fetch }) {
  const root = `${API_ROOT}/projects/${projectId}/databases/${databaseId}/documents`;

  // `action` is a custom method such as ":runQuery", appended after the path.
  async function call(method, path, { query = [], body, action = '' } = {}) {
    const segments = path ? `/${path.split('/').map(encodeURIComponent).join('/')}` : '';
    const url = new URL(`${root}${segments}${action}`);
    for (const [key, value] of query) url.searchParams.append(key, value);

    const headers = { authorization: `Bearer ${await getAccessToken()}` };
    if (body) headers['content-type'] = 'application/json';

    const res = await fetch(url, { method, headers, body: body && JSON.stringify(body) });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      // runQuery reports errors inside a one-element array.
      const error = (Array.isArray(payload) ? payload[0]?.error : payload.error) ?? {};
      throw new FirestoreError(res.status, error.status ?? 'UNKNOWN', error.message ?? res.statusText);
    }
    return payload;
  }

  const isMissing = (err) => err instanceof FirestoreError && err.httpStatus === 404;

  // A PATCH without an update mask would replace the whole document, so an
  // update must always name at least one field.
  function updateMask(fields) {
    const keys = Object.keys(fields);
    if (keys.length === 0) throw new Error('A Firestore update needs at least one field');
    return keys.map((key) => ['updateMask.fieldPaths', key]);
  }

  return {
    async list(collection) {
      const documents = [];
      let pageToken;
      do {
        const query = [['pageSize', '300']];
        if (pageToken) query.push(['pageToken', pageToken]);
        const page = await call('GET', collection, { query });
        documents.push(...(page.documents ?? []).map(fromDocument));
        pageToken = page.nextPageToken;
      } while (pageToken);
      return documents;
    },

    /** The document, or null when it does not exist. */
    async get(path) {
      try {
        return fromDocument(await call('GET', path));
      } catch (err) {
        if (isMissing(err)) return null;
        throw err;
      }
    },

    /** Creates a document with the given id; fails with 409 if it exists. */
    async create(collection, id, data) {
      const doc = await call('POST', collection, {
        query: [['documentId', id]],
        body: { fields: encodeFields(data) },
      });
      return fromDocument(doc);
    },

    /** Sets the given fields of an existing document; null when it does not exist. */
    async update(path, data) {
      const fields = encodeFields(data);
      const query = [...updateMask(fields), ['currentDocument.exists', 'true']];
      try {
        return fromDocument(await call('PATCH', path, { query, body: { fields } }));
      } catch (err) {
        if (isMissing(err)) return null;
        throw err;
      }
    },

    /** Sets the given fields, creating the document if it does not exist yet. */
    async upsert(path, data) {
      const fields = encodeFields(data);
      return fromDocument(await call('PATCH', path, { query: updateMask(fields), body: { fields } }));
    },

    /**
     * Documents of the subcollection `collectionId` under the document
     * `parent` (e.g. "users/<uid>") whose `field` equals `value`. A single
     * equality filter is served by Firestore's automatic single-field
     * indexes, so no composite index has to be created.
     */
    async query(parent, collectionId, field, value) {
      const rows = await call('POST', parent, {
        action: ':runQuery',
        body: {
          structuredQuery: {
            from: [{ collectionId }],
            where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: encodeValue(value) } },
          },
        },
      });
      // A query without results still returns one row that only has readTime.
      return rows.filter((row) => row.document).map((row) => fromDocument(row.document));
    },

    /** Deletes a document; false when it did not exist. */
    async remove(path) {
      try {
        await call('DELETE', path, { query: [['currentDocument.exists', 'true']] });
        return true;
      } catch (err) {
        if (isMissing(err)) return false;
        throw err;
      }
    },
  };
}

// ---- Access tokens ---------------------------------------------------------

/**
 * Exchanges a JWT signed with a service account key for an OAuth access token
 * (the JWT bearer grant) and caches it until shortly before it expires.
 * `loadCredentials` returns the parsed key file of the service account.
 */
export function createTokenProvider({ loadCredentials, fetch = globalThis.fetch, now = Date.now }) {
  let cached;
  let pending;

  async function requestToken() {
    const credentials = await loadCredentials();
    const key = await importPKCS8(credentials.private_key, 'RS256');
    const issuedAt = Math.floor(now() / 1000);
    const assertion = await new SignJWT({ scope: DATASTORE_SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: credentials.private_key_id })
      .setIssuer(credentials.client_email)
      .setAudience(TOKEN_URL)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + 3600)
      .sign(key);

    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) {
      throw new Error(`Google token request failed (${res.status}): ${body.error ?? 'no access token'}`);
    }
    cached = { token: body.access_token, expiresAt: now() + (body.expires_in ?? 3600) * 1000 };
    return cached.token;
  }

  return async function getAccessToken() {
    if (cached && now() < cached.expiresAt - 5 * 60 * 1000) return cached.token;
    pending ??= requestToken().finally(() => {
      pending = undefined;
    });
    return pending;
  };
}
