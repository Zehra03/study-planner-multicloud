import { InteractionRequiredAuthError } from '@azure/msal-browser';
import { loginRequest, msalInstance } from './auth/msal.js';

const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

async function getAccessToken() {
  const account = msalInstance.getActiveAccount();
  if (!account) throw new Error('You are not signed in.');

  try {
    const { accessToken } = await msalInstance.acquireTokenSilent({ ...loginRequest, account });
    return accessToken;
  } catch (err) {
    if (err instanceof InteractionRequiredAuthError) {
      await msalInstance.acquireTokenRedirect({ ...loginRequest, account });
    }
    throw err;
  }
}

/** Calls the AWS API with the user's Entra access token. */
async function apiFetch(path, { method = 'GET', body } = {}) {
  const token = await getAccessToken();
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

/** Uploads straight to the private S3 bucket with the presigned POST from the API. */
async function uploadToS3(upload, file) {
  const form = new FormData();
  for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
  form.append('file', file); // S3 requires the file to be the last field

  const res = await fetch(upload.url, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Upload to storage failed (${res.status})`);
}

export const api = {
  listTasks: () => apiFetch('/tasks'),
  createTask: (task) => apiFetch('/tasks', { method: 'POST', body: task }),
  setTaskDone: (id, done) => apiFetch(`/tasks/${id}`, { method: 'PATCH', body: { done } }),
  deleteTask: (id) => apiFetch(`/tasks/${id}`, { method: 'DELETE' }),

  listNotes: () => apiFetch('/notes'),
  createNote: (meta) => apiFetch('/notes', { method: 'POST', body: meta }),
  noteDownloadUrl: (id) => apiFetch(`/notes/${id}/download`),
  deleteNote: (id) => apiFetch(`/notes/${id}`, { method: 'DELETE' }),
  uploadToS3,
};
