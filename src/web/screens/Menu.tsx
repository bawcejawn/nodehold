import { isMuted, isMusicOn, play, setMuted, setMusicOn } from '../sfx';
import { useState } from 'react';
import { api } from '../api';
import { SMALL_PRINT } from '../copy';
import { duration } from '../format';
import { useGame } from '../game';
import { PRACTICE } from '../practice/mode';
import { PracticeTools } from '../practice/PracticeTools';
import { WALLET_OUTCOME_TEXT, walletSignIn } from '../wallet';
import { Achievements } from '../goals';

export function MenuScreen() {
  const { me, go, refresh, say, setShowHowItWorks, setSignedOut, serverNow } = useGame();
  const [busy, setBusy] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  if (!me) return null;
  const p = me.player;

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

  async function useShield() {
    setBusy(true);
    try {
      await api('POST', '/shields/streak', { revision: p.revision });
      await refresh();
      say('Streak shield is up for 8 hours. Sending a raid ends it.');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not use the shield.');
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await api('POST', '/auth/logout').catch(() => undefined);
    setSignedOut();
  }

  return (
    <>
      <h1 className="screen-title">Menu</h1>
      <ul className="menu-list">
        <li>
          <button type="button" className="btn wide" onClick={() => setShowHowItWorks(true)}>
            How it works
          </button>
        </li>
        <li>
          <button type="button" className="btn wide" onClick={() => go('shop')}>
            Skins
          </button>
        </li>
        <li>
          <SoundToggle />
        <MusicToggle />
        </li>
      </ul>

      <Achievements />

      <section className="card">
        <h2 className="section-title">Streak</h2>
        <p>
          {p.streak}-day streak. Missing one day a week does not break it. Every 7 days you earn a streak shield (you can hold 1).
        </p>
        <p>Streak shields saved: {p.streakShieldTokens}</p>
        {p.streakShieldTokens > 0 && (
          <button type="button" className="btn" disabled={busy || p.shieldEndsAt !== null} onClick={useShield}>
            {p.shieldEndsAt ? `Shield already up (${duration(p.shieldEndsAt - serverNow())})` : 'Use streak shield (8 hours)'}
          </button>
        )}
      </section>

      {PRACTICE && <PracticeTools />}

      <section className="card">
        <h2 className="section-title">Account</h2>
        {PRACTICE ? (
          <p>Practice game, saved in this browser only.</p>
        ) : p.wallet ? (
          <p>Saved to wallet {p.wallet}. Sign in with the same wallet on any device to open this base.</p>
        ) : (
          <>
            <p>Playing as a guest on this browser.</p>
            <p className="muted small">
              Save your base to a Koinos wallet (Kondor) so you can open it on another device. The wallet only signs a sign-in message.
              It never moves VHP or KOIN, and the game never sees your keys.
            </p>
            <button type="button" className="btn" disabled={busy} onClick={wallet}>
              Save to my wallet
            </button>
          </>
        )}
        <p className="muted small">Season: {me.seasonId}</p>
        {PRACTICE ? null : !confirmOut ? (
          <button type="button" className="btn ghost" onClick={() => setConfirmOut(true)}>
            Sign out
          </button>
        ) : (
          <div className="note warn">
            <p>
              {p.wallet
                ? 'Sign out of this browser? You can sign back in with your wallet.'
                : 'Sign out? This base is not saved to a wallet, so you would lose it.'}
            </p>
            <button type="button" className="btn" onClick={signOut}>
              Yes, sign out
            </button>{' '}
            <button type="button" className="btn ghost" onClick={() => setConfirmOut(false)}>
              Cancel
            </button>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="section-title">Free to play</h2>
        <p className="small-print">{SMALL_PRINT}</p>
        <p className="muted small">Clans are coming later.</p>
        <p className="muted small">Nodehold by Knode Games. Built on Koinos. Pulse is in-game Power, not VHP.</p>
      </section>
    </>
  );
}

function MusicToggle() {
  const [on, setOn] = useState(isMusicOn());
  return (
    <button
      type="button"
      className="btn wide"
      aria-pressed={on}
      onClick={() => {
        setMusicOn(!on);
        setOn(!on);
      }}
    >
      Music: {on ? 'on' : 'off'}
    </button>
  );
}

function SoundToggle() {
  const [off, setOff] = useState(isMuted());
  return (
    <button
      type="button"
      className="btn wide"
      aria-pressed={!off}
      onClick={() => {
        setMuted(!off);
        setOff(!off);
        window.dispatchEvent(new Event('nodehold:sound'));
        if (off) play('tap');
      }}
    >
      Sound: {off ? 'off' : 'on'}
    </button>
  );
}
