/**
 * Moves the item at `index` one place up or down and returns the order
 * changes to save: only the items whose position number actually changed.
 */
export function reorderPatches<T extends { id: string; order?: number }>(
  items: T[],
  index: number,
  delta: -1 | 1,
): { id: string; order: number }[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [];
  const list = [...items];
  [list[index], list[target]] = [list[target], list[index]];
  return list.flatMap((item, i) => (item.order === i ? [] : [{ id: item.id, order: i }]));
}
