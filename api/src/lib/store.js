import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { createFirestore, createTokenProvider } from './firestore.js';

/**
 * Data access for tasks and notes. Every user's documents live under
 * users/{userId}, so one user can never address another user's data.
 * `db` is the Firestore client (or an in-memory stand-in in tests).
 */
export function createStore(db) {
  const tasks = (userId) => `users/${userId}/tasks`;
  const notes = (userId) => `users/${userId}/notes`;

  return {
    listTasks: (userId) => db.list(tasks(userId)),
    createTask: (userId, { id, ...task }) => db.create(tasks(userId), id, task),
    updateTask: (userId, id, fields) => db.update(`${tasks(userId)}/${id}`, fields),
    deleteTask: (userId, id) => db.remove(`${tasks(userId)}/${id}`),

    listNotes: (userId) => db.list(notes(userId)),
    getNote: (userId, id) => db.get(`${notes(userId)}/${id}`),
    createNote: (userId, { id, ...note }) => db.create(notes(userId), id, note),
    updateNote: (userId, id, fields) => db.update(`${notes(userId)}/${id}`, fields),
    deleteNote: (userId, id) => db.remove(`${notes(userId)}/${id}`),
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
