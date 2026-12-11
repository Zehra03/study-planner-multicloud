import { useSyncExternalStore } from 'react';
import { toIsoDate } from './dates';
import type { IsoDate } from './types';

// One shared clock for the whole app, precise to the minute. Components read
// the time through it instead of calling Date.now() while rendering, so a
// render stays pure and every "today" and "now" line agrees.

const minute = () => Math.floor(Date.now() / 60_000) * 60_000;

let now = minute();
let timer: number | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (timer === undefined) {
    now = minute();
    timer = window.setInterval(() => {
      const next = minute();
      if (next !== now) {
        now = next;
        listeners.forEach((notify) => notify());
      }
    }, 15_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.clearInterval(timer);
      timer = undefined;
    }
  };
}

const getSnapshot = () => now;

/** Milliseconds since the epoch, updated once a minute. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Today's local date and the minutes since local midnight. */
export function useToday(): { today: IsoDate; minutes: number; hour: number } {
  const date = new Date(useNow());
  return { today: toIsoDate(date), minutes: date.getHours() * 60 + date.getMinutes(), hour: date.getHours() };
}
