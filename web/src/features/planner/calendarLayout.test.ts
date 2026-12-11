import { describe, expect, it } from 'vitest';
import { layoutDay, minuteAt, type Span } from './calendarLayout';

const RANGE: [number, number] = [480, 1200]; // 08:00–20:00
const at = (id: string, start: string, end: string): Span => {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return { id, start: m(start), end: m(end) };
};
const lanesOf = (placements: ReturnType<typeof layoutDay>) =>
  Object.fromEntries(placements.map((p) => [p.id, `${p.lane}/${p.lanes}`]));

describe('layoutDay', () => {
  it('gives separate activities the full width', () => {
    const result = layoutDay([at('a', '09:00', '10:00'), at('b', '11:00', '12:00')], RANGE);
    expect(lanesOf(result)).toEqual({ a: '0/1', b: '0/1' });
  });

  it('does not treat touching activities as overlapping', () => {
    const result = layoutDay([at('a', '09:00', '10:00'), at('b', '10:00', '11:00')], RANGE);
    expect(lanesOf(result)).toEqual({ a: '0/1', b: '0/1' });
  });

  it('puts overlapping activities side by side', () => {
    const result = layoutDay([at('a', '09:00', '11:00'), at('b', '10:00', '12:00')], RANGE);
    expect(lanesOf(result)).toEqual({ a: '0/2', b: '1/2' });
  });

  it('reuses a free lane within a chain of overlaps', () => {
    // a overlaps b, b overlaps c, a and c do not: two lanes for all three.
    const result = layoutDay([at('a', '09:00', '10:00'), at('b', '09:30', '11:00'), at('c', '10:00', '10:30')], RANGE);
    expect(lanesOf(result)).toEqual({ a: '0/2', b: '1/2', c: '0/2' });
  });

  it('uses as many lanes as the busiest moment needs', () => {
    const result = layoutDay(
      [at('a', '09:00', '12:00'), at('b', '09:00', '10:00'), at('c', '09:30', '10:30'), at('d', '13:00', '14:00')],
      RANGE,
    );
    expect(lanesOf(result)).toEqual({ a: '0/3', b: '1/3', c: '2/3', d: '0/1' });
  });

  it('clips activities to the visible range and drops the ones outside it', () => {
    const result = layoutDay([at('early', '06:00', '07:00'), at('cross', '07:30', '08:30'), at('late', '19:30', '21:00')], RANGE);
    expect(result.map((p) => p.id)).toEqual(['cross', 'late']);
    expect(result[0]).toMatchObject({ top: 480, bottom: 510, clippedStart: true, clippedEnd: false });
    expect(result[1]).toMatchObject({ top: 1170, bottom: 1200, clippedStart: false, clippedEnd: true });
  });
});

describe('minuteAt', () => {
  it('snaps a pointer position to the quarter hour', () => {
    // 1px per minute, grid starting at 08:00
    expect(minuteAt(0, 1, 480)).toBe(480);
    expect(minuteAt(67, 1, 480)).toBe(540 + 0); // 08:00 + 67 min -> 09:07 -> 09:00
    expect(minuteAt(68, 1, 480)).toBe(555); // 09:08 -> 09:15
    expect(minuteAt(90, 1.5, 480)).toBe(540); // 60 min at 1.5px/min
  });
});
