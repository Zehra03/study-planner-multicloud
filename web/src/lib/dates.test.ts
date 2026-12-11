import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  formatDuration,
  formatWeekRange,
  fromMinutes,
  isIsoDate,
  isMonday,
  isoWeek,
  mondayOf,
  snapMinutes,
  toIsoDate,
  toMinutes,
  weekDays,
  weekdayIndex,
} from './dates';

describe('weeks start on Monday', () => {
  it('maps every day of a week to its Monday', () => {
    expect(mondayOf('2026-12-07')).toBe('2026-12-07'); // Monday
    expect(mondayOf('2026-12-11')).toBe('2026-12-07'); // Friday
    expect(mondayOf('2026-12-13')).toBe('2026-12-07'); // Sunday belongs to the week before
  });

  it('crosses month and year boundaries', () => {
    expect(mondayOf('2026-11-01')).toBe('2026-10-26');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
    expect(mondayOf('2024-03-01')).toBe('2024-02-26'); // leap year
  });

  it('numbers weekdays from Monday', () => {
    expect(weekdayIndex('2026-12-07')).toBe(0);
    expect(weekdayIndex('2026-12-13')).toBe(6);
  });

  it('lists the seven days of a week', () => {
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });

  it('recognises Mondays and real dates only', () => {
    expect(isMonday('2026-12-07')).toBe(true);
    expect(isMonday('2026-12-08')).toBe(false);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-1-5')).toBe(false);
  });
});

describe('date arithmetic', () => {
  it('adds days across months, years and daylight-saving changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // EU clocks change on 29 March 2026
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26');
  });

  it('counts the days between two dates', () => {
    expect(daysBetween('2026-12-11', '2026-12-18')).toBe(7);
    expect(daysBetween('2026-12-18', '2026-12-11')).toBe(-7);
  });

  it('formats a Date as its local calendar day', () => {
    expect(toIsoDate(new Date(2026, 11, 11, 23, 59))).toBe('2026-12-11');
  });
});

describe('ISO week numbers', () => {
  it('follows the first-Thursday rule at year ends', () => {
    expect(isoWeek('2026-12-11')).toEqual({ year: 2026, week: 50 });
    expect(isoWeek('2026-12-28')).toEqual({ year: 2026, week: 53 }); // 2026 has 53 weeks
    expect(isoWeek('2027-01-03')).toEqual({ year: 2026, week: 53 });
    expect(isoWeek('2027-01-04')).toEqual({ year: 2027, week: 1 });
    expect(isoWeek('2025-12-29')).toEqual({ year: 2026, week: 1 });
  });
});

describe('times', () => {
  it('converts between "HH:MM" and minutes', () => {
    expect(toMinutes('08:30')).toBe(510);
    expect(toMinutes('24:00')).toBe(1440);
    expect(fromMinutes(510)).toBe('08:30');
    expect(fromMinutes(1500)).toBe('24:00');
    expect(fromMinutes(-5)).toBe('00:00');
  });

  it('snaps to quarter hours', () => {
    expect(snapMinutes(517)).toBe(510);
    expect(snapMinutes(523)).toBe(525);
    expect(snapMinutes(523, 30)).toBe(510);
  });

  it('formats durations', () => {
    const units = { h: 'sa', min: 'dk' };
    expect(formatDuration(45, units)).toBe('45 dk');
    expect(formatDuration(120, units)).toBe('2 sa');
    expect(formatDuration(90, units)).toBe('1 sa 30 dk');
  });

  it('formats a week as a date range', () => {
    // ICU versions differ in the (thin) spaces around the dash, so compare without them.
    const tidy = (text: string) => text.replace(/\s*–\s*/g, '–').replace(/\s+/g, ' ');
    expect(tidy(formatWeekRange('2026-12-07', 'en-GB'))).toBe('7–13 December 2026');
    expect(tidy(formatWeekRange('2026-12-28', 'en-GB'))).toBe('28 December 2026–3 January 2027');
    expect(tidy(formatWeekRange('2026-12-07', 'tr-TR'))).toBe('7–13 Aralık 2026');
  });
});
