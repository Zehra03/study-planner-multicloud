import { useMemo, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';
import type { IconName } from '../components/brand/Icon';
import type { MessageKey } from '../i18n';

// A small router on the History API. Firebase Hosting already rewrites every
// path to index.html, so deep links and reloads work without extra setup.

export type RouteId =
  | 'dashboard'
  | 'mission'
  | 'roles'
  | 'planner'
  | 'matrix'
  | 'renewal'
  | 'daily'
  | 'weeklyReview'
  | 'materials'
  | 'settings';

export type NavGroup = 'compass' | 'plan' | 'reflect' | 'resources';

export interface RouteDef {
  id: RouteId;
  path: string;
  label: MessageKey;
  icon: IconName;
  group: NavGroup | null;
  /** A module can be switched off; it then stays out of the navigation and the flow links. */
  enabled: boolean;
}

export const ROUTES: RouteDef[] = [
  { id: 'dashboard', path: '/', label: 'nav.dashboard', icon: 'compass', group: 'compass', enabled: true },
  { id: 'mission', path: '/mission', label: 'nav.mission', icon: 'mission', group: 'compass', enabled: true },
  { id: 'roles', path: '/roles', label: 'nav.roles', icon: 'roles', group: 'compass', enabled: true },
  { id: 'planner', path: '/planner', label: 'nav.planner', icon: 'calendar', group: 'plan', enabled: true },
  { id: 'matrix', path: '/matrix', label: 'nav.matrix', icon: 'matrix', group: 'plan', enabled: true },
  { id: 'renewal', path: '/renewal', label: 'nav.renewal', icon: 'renewal', group: 'plan', enabled: true },
  { id: 'daily', path: '/daily', label: 'nav.daily', icon: 'moon', group: 'reflect', enabled: true },
  { id: 'weeklyReview', path: '/weekly-review', label: 'nav.weeklyReview', icon: 'book', group: 'reflect', enabled: true },
  { id: 'materials', path: '/materials', label: 'nav.materials', icon: 'folder', group: 'resources', enabled: true },
  { id: 'settings', path: '/settings', label: 'nav.settings', icon: 'settings', group: null, enabled: true },
];

export const routeById = (id: RouteId): RouteDef => ROUTES.find((route) => route.id === id)!;
export const isEnabled = (id: RouteId) => routeById(id).enabled;

const NAVIGATE = 'sevenly:navigate';

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE, onChange);
  };
}

const snapshot = () => window.location.pathname + window.location.search + window.location.hash;

/** Scrolls to #id once the element exists (sections render after their data loads). */
function scrollToHash(hash: string) {
  const id = decodeURIComponent(hash.slice(1));
  const deadline = performance.now() + 3000;
  const attempt = () => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    } else if (performance.now() < deadline) {
      requestAnimationFrame(attempt);
    }
  };
  requestAnimationFrame(attempt);
}

export function navigate(to: string, { replace = false } = {}) {
  const url = new URL(to, window.location.href);
  const samePage = url.pathname === window.location.pathname;
  if (replace) window.history.replaceState(null, '', url);
  else window.history.pushState(null, '', url);
  window.dispatchEvent(new Event(NAVIGATE));
  if (url.hash) scrollToHash(url.hash);
  else if (!samePage) window.scrollTo({ top: 0 });
}

export interface Location {
  path: string;
  search: URLSearchParams;
  hash: string;
}

export function useLocation(): Location {
  const current = useSyncExternalStore(subscribe, snapshot, () => '/');
  return useMemo(() => {
    const url = new URL(current, 'https://sevenly.local');
    return { path: url.pathname, search: url.searchParams, hash: url.hash };
  }, [current]);
}

export function matchRoute(path: string): RouteDef | null {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return ROUTES.find((route) => route.path === clean && route.enabled) ?? null;
}

/** Replaces one query parameter, keeping the rest of the address. */
export function setSearchParam(name: string, value: string | null, { replace = false } = {}) {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
  navigate(url.pathname + url.search, { replace });
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string };

/** An <a> that navigates without reloading; modified clicks still open new tabs. */
export function Link({ to, onClick, children, ...rest }: LinkProps) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      rest.target === '_blank'
    ) {
      return;
    }
    event.preventDefault();
    navigate(to);
  }
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
