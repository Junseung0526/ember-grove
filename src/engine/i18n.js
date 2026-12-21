// Tiny i18n: flat key maps, `{name}` interpolation, fallback to the other language, then to the key itself.
import ko from '../lang/ko.js';
import en from '../lang/en.js';

const DICTS = { ko, en };
let cur = typeof navigator !== 'undefined' && /^ko/i.test(navigator.language || '') ? 'ko' : 'en';

export function t(key, vars) {
  let s = DICTS[cur][key];
  if (s == null) s = DICTS[cur === 'ko' ? 'en' : 'ko'][key];
  if (s == null) return key;
  return vars ? String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m)) : s;
}
export function setLang(l) { if (DICTS[l]) cur = l; }
export function lang() { return cur; }
