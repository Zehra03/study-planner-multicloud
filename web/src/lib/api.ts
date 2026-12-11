import { InteractionRequiredAuthError } from '@azure/msal-browser';
import { loginRequest, msalInstance } from '../auth/msal';
import type {
  Day,
  Draft,
  IsoDate,
  Note,
  PresignedPost,
  Profile,
  ResourceName,
  Resources,
  Week,
  WeekBundle,
} from './types';

const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/** An API failure. status 0 means the request never reached the API. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function accessToken(): Promise<string> {
  const account = msalInstance.getActiveAccount();
  if (!account) throw new ApiError(401, 'Not signed in');
  try {
    const { accessToken } = await msalInstance.acquireTokenSilent({ ...loginRequest, account });
    return accessToken;
  } catch (err) {
    if (err instanceof InteractionRequiredAuthError) {
      await msalInstance.acquireTokenRedirect({ ...loginRequest, account });
    }
    throw new ApiError(401, 'Session expired');
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

/** Calls the Sevenly API on AWS with the user's Entra access token. */
export async function request<T>(path: string, { method = 'GET', body, signal }: RequestOptions = {}): Promise<T> {
  const token = await accessToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Network error');
  }

  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: unknown } | null)?.error;
    throw new ApiError(res.status, typeof message === 'string' ? message : `Request failed (${res.status})`);
  }
  return data as T;
}

/**
 * Uploads a file straight to the private S3 bucket with a presigned POST.
 * XMLHttpRequest, unlike fetch, reports upload progress.
 */
export function uploadToS3(
  upload: PresignedPost,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(upload.fields)) form.append(name, value);
    form.append('file', file); // S3 requires the file to be the last field

    const xhr = new XMLHttpRequest();
    xhr.open('POST', upload.url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new ApiError(xhr.status, `Upload to storage failed (${xhr.status})`));
    xhr.onerror = () => reject(new ApiError(0, 'Network error'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(form);
  });
}

const weekQuery = (week?: IsoDate) => (week ? `?week=${week}` : '');

export const api = {
  profile: {
    get: () => request<Profile>('/profile'),
    update: (patch: Partial<Omit<Profile, 'updatedAt'>>) => request<Profile>('/profile', { method: 'PATCH', body: patch }),
  },

  list: <N extends ResourceName>(name: N, week?: IsoDate) => request<Resources[N][]>(`/${name}${weekQuery(week)}`),
  create: <N extends ResourceName>(name: N, draft: Draft<N>) =>
    request<Resources[N]>(`/${name}`, { method: 'POST', body: draft }),
  update: <N extends ResourceName>(name: N, id: string, patch: Draft<N>) =>
    request<Resources[N]>(`/${name}/${id}`, { method: 'PATCH', body: patch }),
  remove: (name: ResourceName, id: string) => request<void>(`/${name}/${id}`, { method: 'DELETE' }),

  week: {
    get: (monday: IsoDate, signal?: AbortSignal) => request<WeekBundle>(`/weeks/${monday}`, { signal }),
    update: (monday: IsoDate, patch: WeekPatch) =>
      request<{ week: Week; created: boolean }>(`/weeks/${monday}`, { method: 'PATCH', body: patch }),
    carry: (monday: IsoDate, body: { goalIds?: string[]; priorityIds?: string[] }) =>
      request<{ weekStart: IsoDate }>(`/weeks/${monday}/carry`, { method: 'POST', body }),
  },

  day: {
    update: (date: IsoDate, patch: DayPatch) =>
      request<{ day: Day; created: boolean }>(`/days/${date}`, { method: 'PATCH', body: patch }),
  },

  notes: {
    list: () => request<Note[]>('/notes'),
    create: (meta: { fileName: string; contentType: string; size: number; course: string }) =>
      request<{ note: Note; upload: PresignedPost }>('/notes', { method: 'POST', body: meta }),
    downloadUrl: (id: string) => request<{ url: string }>(`/notes/${id}/download`),
    remove: (id: string) => request<void>(`/notes/${id}`, { method: 'DELETE' }),
  },

  exportAll: () => request<Record<string, unknown>>('/export'),
};

export interface WeekPatch {
  ritual?: Partial<Week['ritual']>;
  saw?: Partial<Week['saw']>;
  review?: { answers?: Partial<Week['review']['answers']>; completed?: boolean };
}

export interface DayPatch {
  review?: Partial<Day['review']>;
  completed?: boolean;
}
