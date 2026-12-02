// Hard Fork: restart your buildings for a permanent bonus. Shown once Node Core is close to the unlock.
import { useState } from 'react';
import { api } from './api';
import { Sheet } from './chrome';
import { n } from './format';
import { useGame } from './game';
import { play } from './sfx';

export function HardForkCard() {
  const { me, refresh, say } = useGame();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const f = me.fork;
  const nc = me.player.levels.node_core;
  if (f.forks === 0 && nc < f.unlockAt - 2) return null;
  const nextCorePct = (f.forks + 1) * 5;
  const nextAttackPct = (f.forks + 1) * 2;

  async function fork() {
    setBusy(true);
    try {
      const res = await api<{ badge: string }>('POST', '/fork', { revision: me!.player.revision });
      play('upgrade');
      setOpen(false);
      await refresh();
      say(`Hard Fork done. You are now ${res.badge}. Your buildings start again at level 1, with a 24-hour shield.`);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not Hard Fork.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card fork-card" aria-label="Hard Fork">
      <h2 className="section-title">
        Hard Fork {f.badge && <span className="rv-badge rv-fork">{f.badge}</span>}
      </h2>
      {f.forks > 0 && (
        <p className="small">
          Your forks give you +{f.coreBp / 100}% Core income and +{f.attackPct}% attack, for good.
        </p>
      )}
      {f.forks >= f.max ? (
        <p className="muted small">You have forked the most times ({f.max}). Your node is fully forked.</p>
      ) : (
        <>
          <p className="muted small">
            At Node Core {f.unlockAt}, restart every building at level 1 for a permanent +5% Core income and +2% attack per fork (up to {f.max}).
            You keep your units, Node Index, titles, skins and Pulse.
          </p>
          <button type="button" className="btn wide" disabled={!f.can} onClick={() => setOpen(true)}>
            {f.can ? 'Hard Fork…' : `Unlocks at Node Core ${f.unlockAt} (now ${nc})`}
          </button>
        </>
      )}
      {open && (
        <Sheet title="Hard Fork your node?" onClose={() => setOpen(false)}>
          <p>This cannot be undone.</p>
          <ul className="unlock-list">
            <li>Every building goes back to level 1.</li>
            <li>Your Core goes to {n(500)}. Your layout is cleared.</li>
            <li>You get a 24-hour shield to rebuild.</li>
            <li>Rewards you already collected (milestones, ranks) do not pay again.</li>
            <li className="ms">For good: +{nextCorePct}% Core income and +{nextAttackPct}% attack, and the Fork badge on Rivals.</li>
          </ul>
          <p className="muted small">You keep your units, Node Index, titles, skins and Pulse.</p>
          <button type="button" className="btn primary wide" disabled={busy} onClick={fork}>
            Yes, Hard Fork
          </button>{' '}
          <button type="button" className="btn ghost wide" onClick={() => setOpen(false)}>
            Not yet
          </button>
        </Sheet>
      )}
    </section>
  );
}
