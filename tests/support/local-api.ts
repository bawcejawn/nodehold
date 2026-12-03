// Runs the real Worker app in Node against a throwaway local D1 database
// (Miniflare, via wrangler's getPlatformProxy). Nothing leaves this machine.
import type { BattleSetup } from '../../src/game';
import { LOSING_DROPS, bestDrops } from './battles';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { app } from '../../src/worker/app';
import type { Env } from '../../src/worker/env';
import { randomId } from '../../src/worker/crypto';

export interface LocalApi {
  env: Env;
  db: D1Database;
  client(): Client;
  dispose(): Promise<void>;
}

export interface Client {
  call<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<{ status: number; body: T }>;
}

export async function startLocalApi(): Promise<LocalApi> {
  const proxy = await getPlatformProxy<Env>({ persist: false, environment: undefined });
  const db = proxy.env.DB;
  const dir = 'migrations';
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(dir, file), 'utf8');
    const statements = sql
      .split(/;\s*(?:\n|$)/)
      .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
      .filter((s) => s !== '');
    for (const s of statements) await db.prepare(s).run();
  }
  // A throwaway signing secret that exists only in memory for this test run.
  const env: Env = { ...proxy.env, SESSION_SECRET: randomId(32) };

  return {
    env,
    db,
    client(): Client {
      let cookie = '';
      return {
        async call(method, path, body) {
          // Older tests send a raid without drops: plan it with the best crew wave (or one lone Mite for { lose: true }).
          if (method === 'POST' && path === '/api/raids' && body && typeof body === 'object' && !('drops' in body)) {
            const b = body as { defenderId?: string; revengeRaidId?: string; lose?: boolean };
            const plan = await this.call<{ setup?: BattleSetup }>('GET', `/api/raids/plan/${b.defenderId}${b.revengeRaidId ? '?revenge=1' : ''}`);
            const drops = !plan.body.setup ? [] : b.lose ? LOSING_DROPS : bestDrops(plan.body.setup);
            body = { ...body, drops };
          }
          const headers: Record<string, string> = { 'content-type': 'application/json' };
          if (cookie) headers.cookie = cookie;
          const req = new Request(`https://nodehold.test${path}`, {
            method,
            headers,
            body: body === undefined ? undefined : JSON.stringify(body),
          });
          const res = await app.fetch(req, env);
          const setCookies = res.headers.getSetCookie?.() ?? [];
          for (const sc of setCookies) {
            const [pair] = sc.split(';');
            if (!pair) continue;
            const [name] = pair.split('=');
            const jar = new Map(cookie.split('; ').filter(Boolean).map((p) => [p.split('=')[0], p] as const));
            if (/max-age=0/i.test(sc) || /=;/.test(pair + ';')) jar.delete(name);
            else jar.set(name, pair);
            cookie = [...jar.values()].join('; ');
          }
          const text = await res.text();
          return { status: res.status, body: (text ? JSON.parse(text) : {}) as never };
        },
      };
    },
    dispose: () => proxy.dispose(),
  };
}
