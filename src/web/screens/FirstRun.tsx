import { useState } from 'react';
import { api } from '../api';
import { HowItWorks } from '../chrome';
import { SMALL_PRINT, TAGLINE } from '../copy';
import { useGame } from '../game';
import { PRACTICE } from '../practice/mode';
import { WALLET_OUTCOME_TEXT, walletSignIn } from '../wallet';

export function FirstRun() {
  const { refresh, say } = useGame();
  const [busy, setBusy] = useState(false);
  const [showHow, setShowHow] = useState(false);

  async function playFree() {
    setBusy(true);
    try {
      await api('POST', '/auth/guest');
      await refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not start.');
    } finally {
      setBusy(false);
    }
  }

  async function wallet() {
    setBusy(true);
    try {
      const res = await walletSignIn();
      await refresh();
      say(WALLET_OUTCOME_TEXT[res.outcome]);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Wallet sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="first-run">
      <div className="logo" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="72" height="72">
          <path d="M32 6l22 12v28L32 58 10 46V18z" fill="none" stroke="var(--accent)" strokeWidth="4" />
          <circle cx="32" cy="32" r="8" fill="var(--core)" />
        </svg>
      </div>
      <h1>Nodehold</h1>
      <p className="tagline">{TAGLINE}</p>
      <div className="stack">
        <button type="button" className="btn primary wide" onClick={playFree} disabled={busy}>
          Play free
        </button>
        <button type="button" className="btn wide" onClick={() => setShowHow(true)}>
          How it works
        </button>
        {!PRACTICE && (
          <button type="button" className="btn ghost wide" onClick={wallet} disabled={busy}>
            Sign in with a Koinos wallet
          </button>
        )}
      </div>
      <p className="small-print">{SMALL_PRINT}</p>
      {PRACTICE && (
        <p className="note">
          Practice version: the whole game runs in this browser and saves here only. You raid computer-run bases. Playing with other
          people and wallet sign-in come with the online version.
        </p>
      )}
      <p className="small-print">
        A wallet is optional. It only saves your base so you can open it on another device. Signing in never moves VHP or KOIN.
      </p>
      {showHow && <HowItWorks onClose={() => setShowHow(false)} />}
    </main>
  );
}
