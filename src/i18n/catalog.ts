// SPDX-License-Identifier: AGPL-3.0-only
// Keep exact lookups synchronous for routing, speech, and native callers.
// Literal requires let Metro include every locale offline without evaluating
// five complete dictionaries when only one language is active.
import type {Language} from './core';
import {createItalian} from './it';
import {interfaceMessages} from './interfaceMessages';
import {weatherMessages} from './weatherMessages';
import {mapMessages} from './mapMessages';
import {vehicleMessages} from './vehicleMessages';
import {insightMessages} from './insightMessages';
import {pluginMessages} from './pluginMessages';

type Locale = Exclude<Language, 'en'>;
const dictionaries: Record<Locale, () => Record<string, string>> = {
  it: createItalian,
  es: () => require('./es.json'),
  fr: () => require('./fr.json'),
  de: () => require('./de.json'),
  pt: () => require('./pt.json'),
};
function createCatalog(language: Locale) {
  const dictionary: Record<string, string> = Object.assign(
    Object.create(null),
    vehicleMessages[language],
    dictionaries[language](),
    pluginMessages[language],
    insightMessages[language],
    mapMessages[language],
    weatherMessages[language],
    interfaceMessages[language]
  );
  const templates = Object.entries(dictionary)
    .filter(([key]) => key.includes('{'))
    .map(([key, value]) => {
      const names: string[] = [];
      const pattern = key
        .split(/(\{[^}]+\})/)
        .map((part) => {
          if (part.startsWith('{') && part.endsWith('}')) {
            names.push(part.slice(1, -1));
            return '(.+?)';
          }
          return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        })
        .join('');
      return [
        {prefix: key.slice(0, key.indexOf('{')), regex: new RegExp('^' + pattern + '$'), names},
        value,
      ] as const;
    });
  return {dictionary, templates};
}

const catalogs: Partial<Record<Locale, ReturnType<typeof createCatalog>>> = {};
export function catalog(language: Locale) {
  return (catalogs[language] ??= createCatalog(language));
}
