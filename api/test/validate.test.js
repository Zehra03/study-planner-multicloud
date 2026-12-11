import { describe, expect, it } from 'vitest';
import { addDays, isIsoDate, isMonday, mondayOf, toMinutes } from '../src/lib/dates.js';
import { nullable, optional, required, types as t, validate } from '../src/lib/validate.js';

describe('dates', () => {
  it('finds the Monday of any day, across months and years', () => {
    expect(mondayOf('2026-12-07')).toBe('2026-12-07'); // Monday
    expect(mondayOf('2026-12-13')).toBe('2026-12-07'); // Sunday belongs to the week before
    expect(mondayOf('2027-01-01')).toBe('2026-12-28'); // Friday, new year
    expect(mondayOf('2026-03-01')).toBe('2026-02-23'); // Sunday, new month
  });

  it('validates calendar dates', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-2-3')).toBe(false);
    expect(isIsoDate(20261207)).toBe(false);
    expect(isMonday('2026-12-14')).toBe(true);
    expect(isMonday('2026-12-15')).toBe(false);
  });

  it('adds days and converts times', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(toMinutes('09:30')).toBe(570);
    expect(toMinutes('24:00')).toBe(1440);
  });
});

describe('validate', () => {
  const schema = {
    title: required(t.text(10, { min: 1 })),
    note: optional(t.text(20)),
    goalId: nullable(t.uuid()),
    start: optional(t.time()),
    end: optional(t.time({ endOfDay: true })),
    tags: optional(t.list(t.text(5, { min: 1 }), 2)),
    saw: optional(t.object({ physical: optional(t.text(5)) })),
  };

  it('trims text and keeps only the given fields', () => {
    expect(validate(schema, { title: '  Read  ', goalId: null })).toEqual({ title: 'Read', goalId: null });
  });

  it('requires required fields on create but not on update', () => {
    expect(() => validate(schema, { note: 'x' })).toThrow('title is required');
    expect(validate(schema, { note: 'x' }, { partial: true })).toEqual({ note: 'x' });
  });

  it('rejects unknown fields, also inside nested objects', () => {
    expect(() => validate(schema, { title: 'x', userId: 'u2' })).toThrow('Unknown field: userId');
    expect(() => validate(schema, { title: 'x', saw: { mental: 'x' } })).toThrow('Unknown field: saw.mental');
  });

  it('rejects null where it is not allowed, and bad values', () => {
    expect(() => validate(schema, { title: null })).toThrow('title must not be null');
    expect(() => validate(schema, { title: 'x'.repeat(11) })).toThrow('at most 10 characters');
    expect(() => validate(schema, { title: 'x', goalId: 'not-an-id' })).toThrow('goalId must be an id');
    expect(() => validate(schema, { title: 'x', tags: ['a', 'b', 'c'] })).toThrow('at most 2 items');
    expect(() => validate(schema, { title: 'x', tags: [''] })).toThrow('tags[0] must not be empty');
    expect(() => validate(schema, 'text')).toThrow('must be a JSON object');
  });

  it('accepts 24:00 only as an end time', () => {
    expect(validate(schema, { title: 'x', end: '24:00' }).end).toBe('24:00');
    expect(() => validate(schema, { title: 'x', start: '24:00' })).toThrow('start must be a time');
    expect(() => validate(schema, { title: 'x', start: '9:00' })).toThrow('start must be a time');
  });
});
