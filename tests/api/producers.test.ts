import * as secp from '@noble/secp256k1';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { toBase64url } from '../../src/worker/crypto';
import { refreshProducers } from '../../src/worker/producers';
import { addressFromPublicKey } from '../../src/worker/wallet';
import { type LocalApi, startLocalApi } from '../support/local-api';

let api: LocalApi;
beforeAll(async () => {
  api = await startLocalApi();
});
afterAll(async () => {
  await api?.dispose();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// Throwaway values that exist only in memory during this test.
function testEnv() {
  const address = addressFromPublicKey(secp.Point.BASE.toBytes(true));
  return {
    ...api.env,
    KOINOS_RPC_URL: 'https://rpc.invalid/',
    KOINOS_VHP_CONTRACT_ID: 'test-contract',
    PRODUCERS_JSON: JSON.stringify([
      { id: 'p1', name: 'Test Producer One', address },
      { id: 'p2', name: 'Test Producer Two', address },
    ]),
  };
}

function balance(vhpWhole: number): string {
  let v = BigInt(vhpWhole) * 100_000_000n;
  const bytes = [0x08];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) b |= 0x80;
    bytes.push(b);
  } while (v > 0n);
  return toBase64url(new Uint8Array(bytes));
}

describe('producer cache', () => {
  it('reads public VHP from the RPC and caches it', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { result: balance(1234) } })));
    vi.stubGlobal('fetch', fetchMock);
    const t = Date.now();
    expect(await refreshProducers(testEnv(), t)).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const row = await api.db.prepare("SELECT vhp, updated_at FROM producers_cache WHERE producer_id = 'p1'").first<{ vhp: number; updated_at: number }>();
    expect(row).toEqual({ vhp: 1234, updated_at: t });
    // Within 15 minutes nothing is fetched again.
    expect(await refreshProducers(testEnv(), t + 60_000)).toBe('skipped');
  });

  it('keeps the last good numbers when the RPC is down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('down', { status: 503 })));
    const later = Date.now() + 3600_000;
    expect(await refreshProducers(testEnv(), later)).toBe('failed');
    const row = await api.db.prepare("SELECT vhp FROM producers_cache WHERE producer_id = 'p1'").first<{ vhp: number }>();
    expect(row?.vhp).toBe(1234);
  });

  it('shows how old the numbers are when they are stale', async () => {
    await api.db.prepare('UPDATE producers_cache SET updated_at = ?').bind(Date.now() - 3600_000).run();
    const client = api.client();
    await client.call('POST', '/api/auth/guest');
    const res = await client.call<{ stale: boolean; asOf: number }>('GET', '/api/producers');
    expect(res.body.stale).toBe(true);
    expect(res.body.asOf).toBeGreaterThan(0);
  });

  it('does nothing without RPC settings', async () => {
    expect(await refreshProducers(api.env, Date.now())).toBe('skipped');
  });
});
