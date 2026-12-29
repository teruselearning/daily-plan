// Google Drive access. The drive.file permission only covers files this app created.
import { GOOGLE_CLIENT_ID } from './config.js';
import { isDataFile } from './csv.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'PersonalFitness';
const FOLDER_TYPE = 'application/vnd.google-apps.folder';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const TOKEN = 'fitness-drive-token', LINKED = 'fitness-drive-linked';

export const available = !!GOOGLE_CLIENT_ID;
export const linked = () => localStorage.getItem(LINKED) === 'yes';
const token = () => {
  const t = JSON.parse(localStorage.getItem(TOKEN) ?? 'null');
  return t && t.expires > Date.now() ? t.value : null;
};
export const signedIn = () => !!token();

// Loaded ahead of time: browsers only allow the sign-in window straight after a tap.
let script;
export const prepare = () => (script ??= new Promise((resolve, reject) => {
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client';
  s.onload = resolve;
  s.onerror = () => { script = null; s.remove(); reject(new Error('Could not reach Google. Check your connection.')); };
  document.head.append(s);
}));

export function signIn() {
  return new Promise((resolve, reject) => {
    if (!globalThis.google?.accounts?.oauth2) {
      prepare().catch(() => {});
      throw new Error('Google sign-in is still loading. Try again in a moment.');
    }
    google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      prompt: '',
      callback(r) {
        if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) {
          return reject(new Error('Google Drive access was not granted, so nothing was synced.'));
        }
        localStorage.setItem(TOKEN, JSON.stringify({ value: r.access_token, expires: Date.now() + (r.expires_in - 60) * 1000 }));
        localStorage.setItem(LINKED, 'yes');
        resolve();
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_failed_to_open'
        ? 'The Google window was blocked. Allow pop-ups for this app and try again.'
        : 'Google sign-in was closed before it finished.')),
    }).requestAccessToken();
  });
}

export function unlink() {
  localStorage.removeItem(TOKEN);
  localStorage.removeItem(LINKED);
}

async function call(url, options = {}) {
  let res;
  try {
    res = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token()}` }, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error('Could not reach Google Drive. Your entries are safe on this device.');
  }
  if (res.status === 401) {
    localStorage.removeItem(TOKEN);
    throw new Error('Google needs you to tap Sync again.');
  }
  if (!res.ok) {
    const why = await res.json().then((j) => j.error?.message, () => '');
    throw new Error(`Google Drive returned an error (${res.status}). ${why ?? ''}`);
  }
  return res;
}
const find = async (q) => (await (await call(`${API}?${new URLSearchParams({ q, fields: 'files(id,name)', orderBy: 'createdTime', pageSize: '1000' })}`)).json()).files;

export async function download() {
  const files = (await find(`trashed=false and mimeType!='${FOLDER_TYPE}'`)).filter((f) => isDataFile(f.name));
  return Promise.all(files.map(async (f) => ({ ...f, text: await (await call(`${API}/${f.id}?alt=media`)).text() })));
}

export async function upload(files) {
  let folder;
  for (const { id, name, text } of files) {
    if (id) {
      await call(`${UPLOAD}/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'text/csv' }, body: text });
      continue;
    }
    folder ??= (await find(`trashed=false and mimeType='${FOLDER_TYPE}' and name='${FOLDER}'`))[0]
      ?? await (await call(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: FOLDER_TYPE }) })).json();
    const edge = crypto.randomUUID();
    const meta = JSON.stringify({ name, mimeType: 'text/csv', parents: [folder.id] });
    await call(`${UPLOAD}?uploadType=multipart`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${edge}` },
      body: `--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${edge}\r\nContent-Type: text/csv; charset=UTF-8\r\n\r\n${text}\r\n--${edge}--`,
    });
  }
}
