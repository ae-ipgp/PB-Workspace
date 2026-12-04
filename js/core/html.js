// Tagged template that escapes every interpolated value unless it is itself `html` output.
export class Safe {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ENTITIES[ch]);
export const raw = value => new Safe(String(value));

function toMarkup(value) {
  if (value === null || value === undefined || value === false || value === true) return '';
  if (value instanceof Safe) return value.value;
  if (Array.isArray(value)) return value.map(toMarkup).join('');
  return esc(value);
}

export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((value, i) => { out += toMarkup(value) + strings[i + 1]; });
  return new Safe(out);
}
