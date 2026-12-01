// Producer VHP cache. Reads PUBLIC VHP balances from a Koinos RPC and keeps
// them in D1 for 15 minutes. Never stakes, swaps, or moves anyone's VHP.
// The producer list and the VHP contract id come from the environment
// (PRODUCERS_JSON, KOINOS_VHP_CONTRACT_ID), never from source code.

import { base58Decode } from './wallet';
import { toBase64url, fromBase64url } from './crypto';
import type { Env } from './env';

export const PRODUCER_CACHE_MS = 15 * 60_000;
const BALANCE_OF_ENTRY_POINT = 0x5c721497;
const VHP_DECIMALS = 100_000_000n;

export interface ProducerConfig {
  id: string;
  name: string;
  address: string;
}

export function parseProducers(json: string | undefined): ProducerConfig[] {
  if (!json || json.trim() === '') return [];
  try {
    const list = JSON.parse(json) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter(
        (p): p is ProducerConfig =>
          typeof p === 'object' &&
          p !== null &&
          typeof (p as ProducerConfig).id === 'string' &&
          typeof (p as ProducerConfig).name === 'string' &&
          typeof (p as ProducerConfig).address === 'string',
      )
      .slice(0, 100);
  } catch {
    return [];
  }
}

/** protobuf: balance_of_arguments { bytes owner = 1; } */
export function encodeBalanceOfArgs(ownerBytes: Uint8Array): string {
  const out = new Uint8Array(2 + ownerBytes.length);
  out[0] = 0x0a;
  out[1] = ownerBytes.length;
  out.set(ownerBytes, 2);
  return toBase64url(out);
}

/** protobuf: balance_of_result { uint64 value = 1; } -> bigint (0 when empty). */
export function decodeBalanceOfResult(b64: string | undefined): bigint {
  if (!b64) return 0n;
  const bytes = fromBase64url(b64);
  if (bytes.length === 0) return 0n;
  if (bytes[0] !== 0x08) throw new Error('unexpected balance_of result');
  let value = 0n;
  let shift = 0n;
  for (let i = 1; i < bytes.length; i++) {
    const b = bytes[i] as number;
    value |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7n;
  }
  return value;
}

async function readVhp(rpcUrl: string, contractId: string, address: string): Promise<number> {
  const owner = base58Decode(address);
  if (!owner) throw new Error('bad producer address in PRODUCERS_JSON');
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'chain.read_contract',
      params: { contract_id: contractId, entry_point: BALANCE_OF_ENTRY_POINT, args: encodeBalanceOfArgs(owner) },
    }),
  });
  if (!res.ok) throw new Error(`rpc http ${res.status}`);
  const body = (await res.json()) as { result?: { result?: string }; error?: unknown };
  if (body.error) throw new Error('rpc error');
  return Number(decodeBalanceOfResult(body.result?.result) / VHP_DECIMALS);
}

/**
 * Refresh the cache if it is older than 15 minutes. If the RPC fails the last
 * good values stay in place, and the UI shows "Producer stats as of [time]".
 */
export async function refreshProducers(env: Env, now: number, force = false): Promise<'skipped' | 'ok' | 'failed'> {
  const producers = parseProducers(env.PRODUCERS_JSON);
  if (!env.KOINOS_RPC_URL || !env.KOINOS_VHP_CONTRACT_ID || producers.length === 0) return 'skipped';
  const latest = await env.DB.prepare('SELECT MAX(updated_at) AS t FROM producers_cache').first<{ t: number | null }>();
  if (!force && latest?.t && now - latest.t < PRODUCER_CACHE_MS) return 'skipped';

  const sponsors = (env.SPONSOR_PRODUCER_NAMES ?? '').split(',').map((s) => s.trim());
  const statements: D1PreparedStatement[] = [];
  let failures = 0;
  for (const p of producers) {
    try {
      const vhp = await readVhp(env.KOINOS_RPC_URL, env.KOINOS_VHP_CONTRACT_ID, p.address);
      statements.push(
        env.DB.prepare(
          `INSERT INTO producers_cache (producer_id, display_name, vhp, updated_at, featured) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(producer_id) DO UPDATE SET display_name = excluded.display_name, vhp = excluded.vhp,
             updated_at = excluded.updated_at, featured = excluded.featured`,
        ).bind(p.id, p.name, vhp, now, sponsors.includes(p.name) ? 1 : 0),
      );
    } catch {
      failures++;
    }
  }
  if (statements.length > 0) await env.DB.batch(statements);
  return failures === producers.length ? 'failed' : 'ok';
}
