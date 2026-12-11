import { describe, expect, it } from 'vitest';
import { en } from './en';
import { translate } from './index';
import { tr } from './tr';

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = `${prefix}${key}`;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of leaves(value, `${path}.`)) out.set(k, v);
  }
  return out;
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('dictionaries', () => {
  const trLeaves = leaves(tr as unknown as Tree);
  const enLeaves = leaves(en as unknown as Tree);

  it('have the same keys in Turkish and English', () => {
    expect([...enLeaves.keys()].sort()).toEqual([...trLeaves.keys()].sort());
  });

  it('use the same placeholders in both languages', () => {
    for (const [key, text] of trLeaves) {
      expect(placeholders(enLeaves.get(key) ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('have no empty messages', () => {
    for (const [key, text] of [...trLeaves, ...enLeaves]) expect(text.trim(), key).not.toBe('');
  });
});

describe('translate', () => {
  it('fills placeholders and formats numbers for the locale', () => {
    expect(translate('tr', 'roles.count', { count: 3 })).toBe('3/7 rol');
    expect(translate('en', 'dashboard.quadrantTwoValue', { hours: '4.5', total: 12 })).toBe('4.5 h of 12 h');
  });

  it('picks the plural form', () => {
    expect(translate('en', 'materials.pages', { count: 1 })).toBe('1 page');
    expect(translate('en', 'materials.pages', { count: 44 })).toBe('44 pages');
    expect(translate('tr', 'materials.pages', { count: 44 })).toBe('44 sayfa');
  });
});
