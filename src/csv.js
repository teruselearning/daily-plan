// Reading, writing and merging the CSV files.
// added: columns that older files don't have, which are read as blank.
export const TABLES = {
  ticks: { columns: ['updated_at', 'date', 'item', 'result', 'target'], key: (r) => `${r.date}|${r.item}` },
  food: { columns: ['updated_at', 'id', 'date', 'description', 'grams', 'kcal', 'source', 'deleted', 'protein'], added: ['protein'], key: (r) => r.id },
  weight: { columns: ['updated_at', 'date', 'kg'], key: (r) => r.date },
  settings: { columns: ['updated_at', 'key', 'value'], key: (r) => r.key },
};

const quote = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export const toCsv = (columns, rows) =>
  [columns, ...rows.map((r) => columns.map((c) => r[c]))].map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head = [], ...body] = rows;
  return body.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/** Newest edit of each row wins, whichever device made it. */
export function merge(table, ...lists) {
  const { key, added = [] } = TABLES[table];
  const out = new Map();
  for (const row of lists.flat()) {
    const old = out.get(key(row));
    if (old && row.updated_at < old.updated_at) continue;
    // An older app version drops added columns, so for the same edit a filled value beats a blank.
    const kept = old?.updated_at === row.updated_at ? added.filter((c) => old[c] && !row[c]).map((c) => [c, old[c]]) : [];
    out.set(key(row), kept.length ? { ...row, ...Object.fromEntries(kept) } : row);
  }
  return [...out.values()];
}

const FILE = /^(ticks|food|weight|settings)-[\w-]+\.csv$/;
export const isDataFile = (name) => FILE.test(name);
export const tableOf = (name) => name.split('-')[0];

/** Parse one of the app's files, refusing anything with missing columns. */
export function readTable(name, text) {
  if (!isDataFile(name)) throw new Error(`${name} is not one of this app’s files.`);
  const { columns, added = [] } = TABLES[tableOf(name)];
  const rows = parseCsv(text);
  if (rows.some((r) => columns.some((c) => !(c in r) && !added.includes(c)))) throw new Error(`${name} is missing some columns.`);
  return rows;
}

/** The same rows always give the same text, so unchanged files are easy to spot. */
function tidy(name, ...lists) {
  const table = tableOf(name), { columns, key } = TABLES[table];
  const order = (r) => `${r.updated_at} ${key(r)}`;
  return toCsv(columns, merge(table, ...lists).sort((a, b) => (order(a) < order(b) ? -1 : 1)));
}

/**
 * Work out what to change so that this device and Drive hold the same rows.
 * local: Map of name to text. remote: [{ id, name, text }], possibly with duplicate names.
 */
export function reconcile(local, remote) {
  const writes = [], uploads = [];
  for (const name of new Set([...local.keys(), ...remote.map((f) => f.name)])) {
    const copies = remote.filter((f) => f.name === name);
    const mine = local.has(name) ? readTable(name, local.get(name)) : null;
    const theirs = copies.map((f) => readTable(name, f.text));
    const text = tidy(name, ...(mine ? [mine] : []), ...theirs);
    if (!mine || tidy(name, mine) !== text) writes.push({ name, text });
    if (!copies.length || tidy(name, theirs[0]) !== text) uploads.push({ id: copies[0]?.id, name, text });
  }
  return { writes, uploads };
}
