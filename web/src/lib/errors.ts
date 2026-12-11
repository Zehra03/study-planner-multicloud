import type { MessageKey } from '../i18n';
import { ApiError } from './api';

// The API answers in English; the interface shows its own words. Known
// messages map to their own text, the rest to a message for the status code.
const SERVER_MESSAGES: Record<string, MessageKey> = {
  'You can keep at most 7 roles': 'errors.roleLimit',
  'A week has room for at most 8 priorities': 'errors.priorityLimit',
  'A day has room for at most 3 priorities': 'errors.dailyLimit',
  'A week has room for at most 200 activities': 'errors.activityLimit',
  'An activity lasts from 15 minutes to 12 hours, and ends after it starts': 'errors.activityDuration',
  'Only unfinished goals and priorities of this week can be carried over': 'errors.carry',
  'Only PDF, PNG and JPEG files can be uploaded': 'errors.fileType',
  'The file must be between 1 byte and 10 MB': 'errors.fileSize',
  'The note is not ready yet': 'errors.noteNotReady',
};

export function errorKey(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return 'errors.server';
  const known = SERVER_MESSAGES[error.message];
  if (known) return known;
  if (error.status === 0) return 'errors.network';
  if (error.status === 401) return 'errors.session';
  if (error.status === 404) return 'errors.notFound';
  if (error.status === 409) return 'errors.conflict';
  if (error.status >= 400 && error.status < 500) return 'errors.invalid';
  return 'errors.server';
}
