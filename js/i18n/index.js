import ms from './ms.js';
import en from './en.js';

const DICTIONARIES = { ms, en };
let current = 'ms';

export const setLanguage = code => { current = DICTIONARIES[code] ? code : 'ms'; };
export const language = () => current;
export const locale = () => (current === 'en' ? 'en-MY' : 'ms-MY');

/** t('key', {n: 2}). When n is 1, "key.one" is preferred if it exists. */
export function t(key, vars = {}) {
  const dictionary = DICTIONARIES[current];
  const template = (vars.n === 1 && dictionary[`${key}.one`]) || dictionary[key] || ms[key] || key;
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}
