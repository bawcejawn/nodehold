// Wallet sign-in with the Kondor browser extension. The wallet signs a short
// message; no key, seed or password ever leaves the wallet or reaches the game.
import { api } from './api';

function toBase64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signatureToString(sig: unknown): string {
  if (typeof sig === 'string') return sig;
  if (sig instanceof Uint8Array) return toBase64url(sig);
  if (Array.isArray(sig)) return toBase64url(new Uint8Array(sig as number[]));
  if (sig && typeof sig === 'object') return toBase64url(new Uint8Array(Object.values(sig as Record<string, number>)));
  throw new Error('The wallet returned an unexpected signature.');
}

export type WalletOutcome = 'signed_in' | 'linked' | 'created';

export async function walletSignIn(): Promise<{ outcome: WalletOutcome; wallet: string }> {
  const kondor = await import('kondor-js');
  let accounts: { address: string; name: string }[];
  try {
    accounts = await Promise.race([
      kondor.getAccounts(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 60_000)),
    ]);
  } catch {
    throw new Error('Kondor did not answer. Install the Kondor wallet extension, unlock it, and try again.');
  }
  const account = accounts[0];
  if (!account) throw new Error('No wallet account was shared. Pick an account in Kondor and try again.');
  const { message } = await api<{ message: string }>('POST', '/auth/wallet/challenge', { address: account.address });
  const signer = kondor.getSigner(account.address);
  const signature = await signer.signMessage(message);
  return api<{ outcome: WalletOutcome; wallet: string }>('POST', '/auth/wallet/verify', {
    address: account.address,
    signature: signatureToString(signature),
  });
}

export const WALLET_OUTCOME_TEXT: Record<WalletOutcome, string> = {
  signed_in: 'Signed in. This is the base saved to your wallet.',
  linked: 'Saved. This base now belongs to your wallet, so you can open it on any device.',
  created: 'Your wallet is ready. A new base was made for it.',
};
