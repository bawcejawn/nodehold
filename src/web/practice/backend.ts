// Practice mode: the whole game runs inside this browser tab. The real Worker
// code (src/worker) handles every request, with SQLite in the page instead of
// D1. Progress is saved in this browser only. Used for the GitHub Pages build.
import initSqlJs, { type Database } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import seed from '../../../scripts/seed-local.sql?raw';
import { Hono } from 'hono';
import { app } from '../../worker/app';
import type { AppEnv, Env } from '../../worker/env';

type PracticeEnv = Env & { __cookies: string[]; __cookieHeader: string };

// Browsers drop Set-Cookie from responses made in page code, so catch cookies
// as the server code sets them and keep them in our own jar.
const practiceApp = new Hono<AppEnv>();
practiceApp.use('*', async (c, next) => {
  const env = c.env as PracticeEnv;
  const sink = env.__cookies;
  // Browsers also refuse a Cookie header on requests made in page code, so hand
  // the server code a plain Headers object that carries it.
  const headers = new Headers(c.req.raw.headers);
  if (env.__cookieHeader) headers.set('cookie', env.__cookieHeader);
  Object.defineProperty(c.req.raw, 'headers', { value: headers });
  const original = c.header.bind(c);
  c.header = ((name: string, value?: string, options?: { append?: boolean }) => {
    if (name.toLowerCase() === 'set-cookie' && value) sink.push(value);
    return original(name, value as string, options);
  }) as typeof c.header;
  await next();
});
practiceApp.route('/', app);

const DB_KEY = 'nodehold.practice.db';
const COOKIE_KEY = 'nodehold.practice.cookies';
const SECRET_KEY = 'nodehold.practice.signing';
const CLOCK_KEY = 'nodehold.practice.clockOffsetMs';

const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage full or blocked: the game still works until the tab closes */
    }
  },
};

// ---------- practice clock (lets you skip ahead to test idle income and resets) ----------
const realNow = Date.now.bind(Date);
let clockOffset = Number(store.get(CLOCK_KEY) ?? '0') || 0;
Date.now = () => realNow() + clockOffset;

export function skipAhead(ms: number): void {
  clockOffset += ms;
  store.set(CLOCK_KEY, String(clockOffset));
}

export function clockOffsetMs(): number {
  return clockOffset;
}

export function resetPractice(): void {
  try {
    for (const k of [DB_KEY, COOKIE_KEY, CLOCK_KEY]) localStorage.removeItem(k);
    localStorage.removeItem('nodehold.howItWorksSeen');
  } catch {
    /* ignore */
  }
}

// ---------- database ----------
function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Every migration file, in name order, so new ones reach the practice build automatically.
const MIGRATIONS = Object.entries(
  import.meta.glob<string>('../../../migrations/*.sql', { query: '?raw', import: 'default', eager: true }),
)
  .map(([path, sql]) => ({ name: path.split('/').pop() as string, sql }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Apply migrations this database has not had yet, tracked in a small table. */
export function applyMigrations(db: Database): void {
  db.exec('CREATE TABLE IF NOT EXISTS _practice_migrations (name TEXT PRIMARY KEY)');
  const done = new Set<string>();
  const res = db.exec('SELECT name FROM _practice_migrations');
  for (const row of res[0]?.values ?? []) done.add(String(row[0]));
  // Saves made before this table existed already have the first schema.
  if (done.size === 0 && db.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'players'").length > 0) {
    const first = MIGRATIONS[0];
    if (first) {
      db.run('INSERT INTO _practice_migrations (name) VALUES (?)', [first.name]);
      done.add(first.name);
    }
  }
  for (const m of MIGRATIONS) {
    if (done.has(m.name)) continue;
    db.exec(m.sql);
    db.run('INSERT INTO _practice_migrations (name) VALUES (?)', [m.name]);
  }
}

let ready: Promise<Env> | null = null;

async function boot(): Promise<Env> {
  const { makeD1 } = await import('./d1');
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const saved = store.get(DB_KEY);
  let db: Database;
  if (saved) {
    db = new SQL.Database(fromB64(saved));
  } else {
    db = new SQL.Database();
    applyMigrations(db);
    db.exec(seed);
  }
  // A save from an older version gets any migrations it is missing.
  applyMigrations(db);
  let pending = false;
  const save = () => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      store.set(DB_KEY, toB64(db.export()));
    });
  };
  save();

  // A random signing value made in this browser. It only protects this
  // browser's own practice save; it is not a real server secret.
  let secret = store.get(SECRET_KEY);
  if (!secret) {
    const b = new Uint8Array(32);
    crypto.getRandomValues(b);
    secret = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    store.set(SECRET_KEY, secret);
  }
  return {
    DB: makeD1(db, save),
    SESSION_SECRET: secret,
    SEASON_ID: 'preseason',
    SPONSOR_PRODUCER_NAMES: 'Demo Harbor Node',
    VHP_PURCHASES_ENABLED: 'false',
    COSMETICS_PURCHASES_ENABLED: 'false',
    SEASON_PASS_ENABLED: 'false',
    WEEKLY_PRIZE_ENABLED: 'false',
  };
}

// ---------- cookies (kept in localStorage, standing in for the browser jar) ----------
function readJar(): Record<string, string> {
  try {
    return JSON.parse(store.get(COOKIE_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export async function practiceFetch(method: string, path: string, body?: string): Promise<Response> {
  ready ??= boot();
  const env = await ready;
  const jar = readJar();
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const cookie = Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  const reqEnv: PracticeEnv = { ...env, __cookies: [], __cookieHeader: cookie };
  const res = await practiceApp.fetch(new Request(`https://practice.local/api${path}`, { method, headers, body }), reqEnv);
  for (const sc of reqEnv.__cookies) {
    const [pair = ''] = sc.split(';');
    const i = pair.indexOf('=');
    const name = pair.slice(0, i);
    const value = pair.slice(i + 1);
    if (value === '' || /max-age=0/i.test(sc)) delete jar[name];
    else jar[name] = value;
  }
  store.set(COOKIE_KEY, JSON.stringify(jar));
  return res;
}
