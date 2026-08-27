import type { Locale } from 'date-fns';
import {
  ca,
  de,
  enGB,
  enUS,
  es,
  fr,
  it,
  nb,
  nl,
  pl,
  ptBR,
  ru,
  uk,
} from 'date-fns/locale';

// Only bundle the locales for languages the app ships translations for.
// Importing the whole `date-fns/locale` namespace pulls hundreds of locales
// into every bundle that formats a date. Languages without a matching entry
// fall back to `enUS` below, exactly as they did before.
const locales: Record<string, Locale> = {
  ca,
  de,
  enGB,
  enUS,
  es,
  fr,
  it,
  nb,
  nl,
  pl,
  ptBR,
  ru,
  uk,
};

export function getLocale(language: string) {
  if (!language || typeof language !== 'string') {
    return locales.enUS;
  }

  let localeKey = language.replace('-', '');

  if (localeKey in locales) {
    return locales[localeKey];
  }

  //if language was not found with four letters, try with two
  localeKey = language.replace('-', '').substring(0, 2);

  if (localeKey in locales) {
    return locales[localeKey];
  }

  return locales.enUS;
}
