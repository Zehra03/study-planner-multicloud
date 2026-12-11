import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { en } from './en';
import { tr } from './tr';

export type Locale = 'tr' | 'en';
export const LOCALES: Locale[] = ['tr', 'en'];

type Plural = { one: string; other: string };
export type Dictionary = typeof tr;

type Paths<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string | Plural ? `${P}${K}` : Paths<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Every message key, e.g. "planner.title"; a typo does not compile. */
export type MessageKey = Paths<Dictionary>;
export type Vars = Record<string, string | number>;

const dictionaries: Record<Locale, Dictionary> = { tr, en };

/** The BCP 47 tag used for dates and numbers. en-GB keeps 24-hour times and Monday weeks. */
export const intlLocale = (locale: Locale) => (locale === 'tr' ? 'tr-TR' : 'en-GB');

function lookup(dict: Dictionary, key: string): string | Plural | undefined {
  let node: unknown = dict;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' || (node !== null && typeof node === 'object' && 'other' in node)
    ? (node as string | Plural)
    : undefined;
}

export function translate(locale: Locale, key: MessageKey, vars?: Vars): string {
  const entry = lookup(dictionaries[locale], key) ?? lookup(tr, key) ?? key;
  const tag = intlLocale(locale);
  let text: string;
  if (typeof entry === 'string') {
    text = entry;
  } else {
    const count = Number(vars?.count ?? 0);
    text = new Intl.PluralRules(tag).select(count) === 'one' ? entry.one : entry.other;
  }
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    if (value === undefined) return match;
    return typeof value === 'number' ? new Intl.NumberFormat(tag).format(value) : value;
  });
}

const STORAGE_KEY = 'sevenly.locale';

export function storedLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'tr' || saved === 'en') return saved;
  } catch {
    // no storage (private mode): use the default
  }
  return 'tr';
}

export function storeLocale(locale: Locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // the choice still applies to this page
  }
}

interface I18n {
  locale: Locale;
  /** BCP 47 tag for Intl formatting. */
  intl: string;
  t: (key: MessageKey, vars?: Vars) => string;
  setLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({
  locale,
  setLocale,
  children,
}: {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  children: ReactNode;
}) {
  // <html lang> drives hyphenation, screen-reader voices and the Turkish
  // dotted/dotless i in CSS text-transform.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18n>(
    () => ({ locale, intl: intlLocale(locale), t: (key, vars) => translate(locale, key, vars), setLocale }),
    [locale, setLocale],
  );
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error('useI18n must be used inside <I18nProvider>');
  return value;
}
