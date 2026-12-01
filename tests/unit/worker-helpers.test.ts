import { describe, expect, it } from 'vitest';
import * as secp from '@noble/secp256k1';
import { coreEarned, consumedCoreMs, consumedPulseMs, pulseEarned } from '../../src/game';
import { DEFAULT_FLAGS, readFlags, seasonId } from '../../src/worker/flags';
import { decodeBalanceOfResult, encodeBalanceOfArgs, parseProducers } from '../../src/worker/producers';
import { addressFromPublicKey, base58Decode, base58Encode, isValidAddress, verifyKoinosSignature } from '../../src/worker/wallet';
import { toBase64url } from '../../src/worker/crypto';

describe('feature flags', () => {
  it('all four money flags default to false', () => {
    expect(DEFAULT_FLAGS).toEqual({
      VHP_PURCHASES_ENABLED: false,
      COSMETICS_PURCHASES_ENABLED: false,
      SEASON_PASS_ENABLED: false,
      WEEKLY_PRIZE_ENABLED: false,
    });
    expect(readFlags({})).toEqual(DEFAULT_FLAGS);
    expect(readFlags({ VHP_PURCHASES_ENABLED: 'yes', WEEKLY_PRIZE_ENABLED: '1' })).toEqual(DEFAULT_FLAGS);
  });

  it('only the exact string "true" turns a flag on', () => {
    expect(readFlags({ SEASON_PASS_ENABLED: 'true' }).SEASON_PASS_ENABLED).toBe(true);
  });

  it('season defaults to preseason', () => {
    expect(seasonId({})).toBe('preseason');
    expect(seasonId({ SEASON_ID: '1' })).toBe('1');
  });
});

describe('leftover time carries over between ticks', () => {
  it('splitting a span into many ticks never loses Core', () => {
    const rate = 180;
    const boost = 350;
    const total = 7 * 3_600_000 + 12_345;
    let t = 0;
    let core = 0;
    for (let now = 37_000; now <= total; now += 37_000) {
      const earned = coreEarned(rate, now - t, boost);
      t += consumedCoreMs(rate, earned, boost, now - t);
      core += earned;
    }
    core += coreEarned(rate, total - t, boost);
    expect(core).toBe(coreEarned(rate, total, boost));
  });

  it('same for Pulse', () => {
    const total = 5 * 3_600_000;
    let t = 0;
    let pulse = 0;
    for (let now = 600_000; now <= total; now += 600_000) {
      const earned = pulseEarned(1, now - t);
      t += consumedPulseMs(1, earned, now - t);
      pulse += earned;
    }
    expect(pulse).toBe(pulseEarned(1, total));
  });
});

describe('Koinos wallet helpers', () => {
  // The secp256k1 generator point is a public constant, used here only to derive a
  // throwaway address in memory. No address is written into this repository.
  const G = secp.Point.BASE.toBytes(true);

  it('derives a valid base58check address from a public key', () => {
    const address = addressFromPublicKey(G);
    expect(isValidAddress(address)).toBe(true);
    expect(address.startsWith('1')).toBe(true);
    const bytes = base58Decode(address)!;
    expect(base58Encode(bytes)).toBe(address);
  });

  it('rejects a corrupted address', () => {
    const address = addressFromPublicKey(G);
    const last = address.slice(-1) === '2' ? '3' : '2';
    expect(isValidAddress(address.slice(0, -1) + last)).toBe(false);
    expect(isValidAddress('hello')).toBe(false);
    expect(isValidAddress(42)).toBe(false);
  });

  it('rejects malformed or wrong signatures', () => {
    const address = addressFromPublicKey(G);
    expect(verifyKoinosSignature('msg', 'not-a-signature', address)).toBe(false);
    expect(verifyKoinosSignature('msg', toBase64url(new Uint8Array(65).fill(7)), address)).toBe(false);
  });
});

describe('producer RPC encoding', () => {
  it('encodes balance_of arguments and decodes the result', () => {
    const owner = new Uint8Array(25).fill(1);
    expect(encodeBalanceOfArgs(owner)).toBe(toBase64url(new Uint8Array([0x0a, 25, ...owner])));
    // 300 = 0xAC 0x02 as a varint
    expect(decodeBalanceOfResult(toBase64url(new Uint8Array([0x08, 0xac, 0x02])))).toBe(300n);
    expect(decodeBalanceOfResult(undefined)).toBe(0n);
  });

  it('parses a producer list and ignores junk', () => {
    expect(parseProducers('')).toEqual([]);
    expect(parseProducers('not json')).toEqual([]);
    expect(parseProducers('[{"id":"a","name":"A","address":"x"},{"id":1}]')).toEqual([{ id: 'a', name: 'A', address: 'x' }]);
  });
});
