// Real CSV files in the browser's private folder for this app. Each device writes only
// its own files ("ticks-pc-1a2b.csv") and reads everyone's, so syncing cannot clash.
import { TABLES, toCsv, parseCsv, merge, isDataFile, tableOf, readTable, reconcile } from './csv.js';

const device = (() => {
  let id = localStorage.getItem('device');
  if (!id) {
    const kind = /Android/i.test(navigator.userAgent) ? 'phone' : 'pc';
    id = `${kind}-${crypto.randomUUID().slice(0, 4)}`;
    localStorage.setItem('device', id);
  }
  return id;
})();

const dir = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('csv', { create: true });

async function readFile(d, name) {
  try { return await (await (await d.getFileHandle(name)).getFile()).text(); }
  catch (e) { if (e.name === 'NotFoundError') return ''; throw e; }
}
async function writeFile(d, name, text) {
  const w = await (await d.getFileHandle(name, { create: true })).createWritable();
  await w.write(text);
  await w.close();
}
const lock = (fn) => navigator.locks.request('csv', fn);

/** Every table, merged across devices. */
export const load = () => lock(async () => {
  const d = await dir();
  const lists = Object.fromEntries(Object.keys(TABLES).map((t) => [t, []]));
  for await (const name of d.keys()) {
    if (isDataFile(name)) lists[tableOf(name)].push(parseCsv(await readFile(d, name)));
  }
  return Object.fromEntries(Object.entries(lists).map(([t, l]) => [t, merge(t, ...l)]));
});

/** Add or replace rows in this device's own file. */
export const save = (table, rows) => lock(async () => {
  const d = await dir();
  const name = `${table}-${device}.csv`;
  const updated_at = new Date().toISOString();
  const all = merge(table, parseCsv(await readFile(d, name)), rows.map((r) => ({ ...r, updated_at })));
  await writeFile(d, name, toCsv(TABLES[table].columns, all));
});

export const exportFiles = () => lock(async () => {
  const d = await dir();
  const out = [];
  for await (const name of d.keys()) if (isDataFile(name)) out.push({ name, text: await readFile(d, name) });
  return out;
});

/** Import exported files. Existing rows are kept unless the file has a newer version. */
export async function importFiles(files) {
  const good = [];
  for (const f of files) {
    const name = f.name.replace(/ \(\d+\)(?=\.csv$)/, ''); // "ticks-pc-1a2b (1).csv"
    good.push({ name, table: tableOf(name), rows: readTable(name, await f.text()) });
  }
  await lock(async () => {
    const d = await dir();
    for (const { name, table, rows } of good) {
      await writeFile(d, name, toCsv(TABLES[table].columns, merge(table, parseCsv(await readFile(d, name)), rows)));
    }
  });
}

/** Combine this device's files with Drive's. Returns true if anything here changed. */
export const syncWith = (drive) => navigator.locks.request('sync', async () => {
  const remote = await drive.download();
  // The files are only locked while merging, so ticking never waits for the network.
  const { writes, uploads } = await lock(async () => {
    const d = await dir();
    const local = new Map();
    for await (const name of d.keys()) if (isDataFile(name)) local.set(name, await readFile(d, name));
    const plan = reconcile(local, remote);
    for (const w of plan.writes) await writeFile(d, w.name, w.text);
    return plan;
  });
  await drive.upload(uploads);
  return writes.length > 0;
});
