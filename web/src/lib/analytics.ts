// Google Analytics 4 (gtag.js). The measurement id is public by design and is
// injected at build time (VITE_GA_ID). Events never carry titles, names,
// e-mails or file names: only the coarse parameters typed below. The user can
// turn analytics off in Settings; then gtag.js is not even loaded.

const GA_ID = import.meta.env.VITE_GA_ID;
const CONSENT_KEY = 'sevenly.analytics';

export interface AnalyticsEvents {
  login: { method: string };
  task_created: { quadrant: string; has_due_date: boolean };
  task_completed: { quadrant: string };
  study_session_created: { duration_min: number };
  weekly_plan_created: Record<string, never>;
  goal_created: { horizon: 'long' | 'week' };
  material_uploaded: { file_type: string; size_kb: number };
  daily_review_completed: { mattered: string };
  weekly_review_completed: Record<string, never>;
}

export const EVENT_NAMES = [
  'login',
  'task_created',
  'task_completed',
  'study_session_created',
  'weekly_plan_created',
  'goal_created',
  'material_uploaded',
  'daily_review_completed',
  'weekly_review_completed',
] as const satisfies readonly (keyof AnalyticsEvents)[];

export const analyticsAvailable = Boolean(GA_ID);

export function hasConsent(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) !== 'off';
  } catch {
    return true;
  }
}

function load(id: string) {
  window[`ga-disable-${id}`] = false;
  if (window.gtag) return;

  window.dataLayer = window.dataLayer ?? [];
  window.gtag = function gtag() {
    // gtag.js expects the arguments object itself, not an array copy.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', id);

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(script);
}

export function initAnalytics() {
  if (GA_ID && hasConsent()) load(GA_ID);
}

export function setConsent(on: boolean) {
  try {
    localStorage.setItem(CONSENT_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode without storage: the choice lasts for this page only.
  }
  if (!GA_ID) return;
  if (on) load(GA_ID);
  else window[`ga-disable-${GA_ID}`] = true; // gtag.js honours this flag
}

/** Sends a GA4 event; a no-op without a measurement id or consent. */
export function track<K extends keyof AnalyticsEvents>(name: K, ...params: AnalyticsEvents[K] extends Record<string, never> ? [] : [AnalyticsEvents[K]]) {
  if (!GA_ID || !hasConsent()) return;
  window.gtag?.('event', name, params[0] ?? {});
}

export const quadrantParam = (quadrant: number | null | undefined) => (quadrant ? `q${quadrant}` : 'none');
