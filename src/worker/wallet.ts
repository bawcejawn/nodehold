// Koinos wallet sign-in. The player signs a one-time message in their wallet
// (Kondor). The server recovers the public key from the signature and checks it
// matches the address. No private key, seed, or token ever reaches the server.

import * as secp from '@noble/secp256k1';
import { ripemd160 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fromBase64url } from './crypto';

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Encode(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) {
    out = B58[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out;
}

export function base58Decode(s: string): Uint8Array | null {
  let n = 0n;
  for (const ch of s) {
    const v = B58.indexOf(ch);
    if (v < 0) return null;
    n = n * 58n + BigInt(v);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n % 256n));
    n /= 256n;
  }
  for (const ch of s) {
    if (ch !== '1') break;
    bytes.unshift(0);
  }
  return new Uint8Array(bytes);
}

function checksum(payload: Uint8Array): Uint8Array {
  return sha256(sha256(payload)).slice(0, 4);
}

/** Koinos address: base58check(0x00 || ripemd160(sha256(compressed public key))). */
export function addressFromPublicKey(compressedPublicKey: Uint8Array): string {
  const payload = new Uint8Array(21);
  payload[0] = 0;
  payload.set(ripemd160(sha256(compressedPublicKey)), 1);
  const full = new Uint8Array(25);
  full.set(payload);
  full.set(checksum(payload), 21);
  return base58Encode(full);
}

/** True for a well-formed Koinos address (version byte 0 and a valid checksum). */
export function isValidAddress(address: unknown): address is string {
  if (typeof address !== 'string' || address.length < 26 || address.length > 40) return false;
  const bytes = base58Decode(address);
  if (!bytes || bytes.length !== 25 || bytes[0] !== 0) return false;
  const sum = checksum(bytes.slice(0, 21));
  return sum.every((b, i) => bytes[21 + i] === b);
}

export function shortAddress(address: string): string {
  return address.length <= 12 ? address : `${address.slice(0, 5)}…${address.slice(-4)}`;
}

export function challengeMessage(address: string, nonce: string, issuedAtIso: string): string {
  return [
    'Sign in to Nodehold',
    `Wallet: ${address}`,
    `Nonce: ${nonce}`,
    `Issued: ${issuedAtIso}`,
    'This only proves you own this wallet. It does not move any VHP or KOIN.',
  ].join('\n');
}

function decodeSignature(signature: string): Uint8Array | null {
  const s = signature.trim();
  if (/^(0x)?[0-9a-fA-F]{130}$/.test(s)) {
    const hex = s.replace(/^0x/, '');
    const out = new Uint8Array(65);
    for (let i = 0; i < 65; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  try {
    const bytes = fromBase64url(s);
    return bytes.length === 65 ? bytes : null;
  } catch {
    return null;
  }
}

/**
 * Verify a Koinos message signature (as made by koilib / Kondor signMessage):
 * sha256(message) signed with secp256k1; 65 bytes = [recovery + 31, r(32), s(32)].
 */
export function verifyKoinosSignature(message: string, signature: string, address: string): boolean {
  const sig = decodeSignature(signature);
  if (!sig) return false;
  const header = sig[0] as number;
  const recovery = header >= 31 ? header - 31 : header >= 27 ? header - 27 : header;
  if (recovery < 0 || recovery > 3) return false;
  const recovered = new Uint8Array(65);
  recovered[0] = recovery;
  recovered.set(sig.slice(1, 65), 1);
  try {
    const hash = sha256(new TextEncoder().encode(message));
    const pub = secp.recoverPublicKey(recovered, hash, { prehash: false });
    return addressFromPublicKey(pub) === address;
  } catch {
    return false;
  }
}
