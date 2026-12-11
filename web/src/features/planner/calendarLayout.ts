// Lays out one day's timed activities in the calendar column. Overlapping
// activities sit side by side: each cluster of transitively overlapping items
// shares its width among as many lanes as it needs at its busiest moment.

export interface Span {
  id: string;
  start: number; // minutes since midnight
  end: number;
}

export interface Placement {
  id: string;
  /** Start and end clipped to the visible range. */
  top: number;
  bottom: number;
  lane: number;
  lanes: number;
  /** The activity starts before or ends after the visible range. */
  clippedStart: boolean;
  clippedEnd: boolean;
}

export function layoutDay(spans: Span[], range: [number, number]): Placement[] {
  const [from, to] = range;
  const visible = spans
    .filter((s) => s.end > from && s.start < to && s.end > s.start)
    .sort((a, b) => a.start - b.start || b.end - a.end || a.id.localeCompare(b.id));

  const placements: Placement[] = [];
  let cluster: { span: Span; lane: number }[] = [];
  let clusterEnd = -Infinity;

  const flush = () => {
    const lanes = cluster.reduce((max, item) => Math.max(max, item.lane + 1), 0);
    for (const { span, lane } of cluster) {
      placements.push({
        id: span.id,
        top: Math.max(span.start, from),
        bottom: Math.min(span.end, to),
        lane,
        lanes,
        clippedStart: span.start < from,
        clippedEnd: span.end > to,
      });
    }
    cluster = [];
  };

  for (const span of visible) {
    // Touching is not overlapping: 09:00–10:00 and 10:00–11:00 share a lane.
    if (span.start >= clusterEnd) flush();
    const laneEnds: number[] = [];
    for (const item of cluster) laneEnds[item.lane] = Math.max(laneEnds[item.lane] ?? -Infinity, item.span.end);
    let lane = laneEnds.findIndex((end) => end === undefined || end <= span.start);
    if (lane === -1) lane = laneEnds.length;
    cluster.push({ span, lane });
    clusterEnd = Math.max(clusterEnd, span.end);
  }
  flush();
  return placements;
}

/** The minute under a pointer at `offsetY` pixels into the grid, snapped to `step`. */
export function minuteAt(offsetY: number, pxPerMinute: number, rangeStart: number, step = 15): number {
  return rangeStart + Math.round(offsetY / pxPerMinute / step) * step;
}
