import { parseRows } from './csv.js';

/** Uses the first row as field names. */
export function toRecords(text) {
  const [head, ...rows] = parseRows(text);
  if (!head) return [];
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
