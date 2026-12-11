import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { createFirestore, createTokenProvider } from './firestore.js';

/**
 * Data access. Every user's data lives under users/{userId}: the document
 * itself holds the profile (mission, values, settings) and its
 * subcollections hold roles, goals, priorities, daily priorities, activities,
 * tasks, weeks, days and notes. The userId always comes from the verified
 * token, so one user can never address another user's data.
 * `db` is the Firestore client (or an in-memory stand-in in tests).
 */
export function createStore(db) {
  const userDoc = (userId) => `users/${userId}`;
  const collection = (userId, name) => `users/${userId}/${name}`;
  const doc = (userId, name, id) => `users/${userId}/${name}/${id}`;

  return {
    list: (userId, name) => db.list(collection(userId, name)),
    where: (userId, name, field, value) => db.query(userDoc(userId), name, field, value),
    get: (userId, name, id) => db.get(doc(userId, name, id)),
    create: (userId, name, { id, ...data }) => db.create(collection(userId, name), id, data),
    update: (userId, name, id, fields) => db.update(doc(userId, name, id), fields),
    upsert: (userId, name, id, fields) => db.upsert(doc(userId, name, id), fields),
    remove: (userId, name, id) => db.remove(doc(userId, name, id)),

    getProfile: (userId) => db.get(userDoc(userId)),
    saveProfile: (userId, fields) => db.upsert(userDoc(userId), fields),

    // Study materials ("notes"); the S3-triggered processor uses updateNote.
    listNotes: (userId) => db.list(collection(userId, 'notes')),
    getNote: (userId, id) => db.get(doc(userId, 'notes', id)),
    createNote: (userId, { id, ...note }) => db.create(collection(userId, 'notes'), id, note),
    updateNote: (userId, id, fields) => db.update(doc(userId, 'notes', id), fields),
    deleteNote: (userId, id) => db.remove(doc(userId, 'notes', id)),
  };
}

let defaultStore;
let credentialsPromise;

/**
 * The store the Lambdas use: Firestore in Google Cloud, reached with a
 * service account key kept in AWS Secrets Manager. Only the secret's ARN is in
 * the environment; the key is read on first use, once per Lambda container.
 */
export function getDefaultStore() {
  defaultStore ??= createStore(
    createFirestore({
      projectId: requireEnv('GCP_PROJECT_ID'),
      getAccessToken: createTokenProvider({ loadCredentials: loadServiceAccountKey }),
    }),
  );
  return defaultStore;
}

function loadServiceAccountKey() {
  credentialsPromise ??= readServiceAccountKey().catch((err) => {
    credentialsPromise = undefined; // retry on the next request
    throw err;
  });
  return credentialsPromise;
}

async function readServiceAccountKey() {
  const secrets = new SecretsManagerClient({});
  const { SecretString } = await secrets.send(
    new GetSecretValueCommand({ SecretId: requireEnv('GCP_CREDENTIALS_SECRET_ARN') }),
  );
  return JSON.parse(SecretString);
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
