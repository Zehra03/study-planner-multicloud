// What is being dragged, shared by the Big Rocks tray and the calendar.
// Browsers hide dataTransfer contents until the drop, but the calendar needs
// the duration while hovering to draw where the activity would land.

export interface DragInfo {
  id: string;
  duration: number;
  /** Minutes between the activity's start and the point where it was grabbed. */
  grabOffset: number;
}

let current: DragInfo | null = null;

export const startDragging = (info: DragInfo) => {
  current = info;
};

export const stopDragging = () => {
  current = null;
};

export const currentDrag = (): DragInfo | null => current;

export const DRAG_TYPE = 'application/x-sevenly-activity';
