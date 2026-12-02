import { useState } from 'react';
import { duration } from '../format';
import { useGame } from '../game';
import type { Report, Stance } from '../api';
import { strengthOf } from '../loop';
import { syncRivals } from '../welcome';
import { RaidResult } from '../screens/RaidResult';

/** Practice-only controls: skip time forward to test idle income, resets and shields. */
export function PracticeTools() {
  const { refresh, say, me } = useGame();
  const [demo, setDemo] = useState<Report | null>(null);

  /** A pretend raid on your base, only to see how defense replays look. Nothing is saved. */
  function demoRaid(stance: Stance, breach: boolean) {
    if (!me) return;
    const def = strengthOf(me).defense;
    setDemo({
      id: `demo-${Date.now()}`,
      unread: false,
      createdAt: Date.now(),
      revengeAvailable: false,
      role: 'defender',
      raidId: `demo-${stance}-${Date.now()}`,
      opponentId: 'demo',
      opponentName: 'Practice Raider',
      stance,
      revenge: false,
      winner: breach ? 'attacker' : 'defender',
      attack: breach ? Math.round(def * 1.3) : Math.round(def * 0.8),
      defense: def,
      lootCore: 0,
      lootPulse: 0,
      defenseRewardCore: 0,
      defenderShieldEndsAt: null,
      revengeUntil: null,
    });
  }
  const [confirm, setConfirm] = useState(false);
  const [offset, setOffset] = useState<number | null>(null);

  async function skip(ms: number, label: string) {
    const m = await import('./backend');
    m.skipAhead(ms);
    setOffset(m.clockOffsetMs());
    const raids = await syncRivals();
    await refresh();
    if (raids > 0) window.dispatchEvent(new Event('nodehold:raided'));
    say(raids > 0 ? `Skipped ahead ${label}. Rival crews raided you ${raids} time${raids === 1 ? '' : 's'}: see Rivals.` : `Skipped ahead ${label}.`);
  }

  async function reset() {
    const m = await import('./backend');
    m.resetPractice();
    window.location.reload();
  }

  return (
    <section className="card">
      <h2 className="section-title">Practice tools</h2>
      <p className="muted small">
        This practice version runs in your browser. Skip time ahead to see idle Core, shields and the daily reset without waiting.
        {offset !== null && offset > 0 ? ` You are ${duration(offset)} ahead of real time.` : ''}
      </p>
      <p className="muted small">Watch a pretend raid on your base (nothing is saved):</p>
      <div className="row-buttons">
        <button type="button" className="btn small" onClick={() => demoRaid('strike', false)}>
          Strike, held
        </button>
        <button type="button" className="btn small" onClick={() => demoRaid('siege', true)}>
          Siege, breached
        </button>
        <button type="button" className="btn small" onClick={() => demoRaid('swarm', true)}>
          Swarm, breached
        </button>
      </div>
      {demo && <RaidResult report={demo} onClose={() => setDemo(null)} />}
      <div className="row-buttons">
        <button type="button" className="btn small" onClick={() => skip(3_600_000, '1 hour')}>
          +1 hour
        </button>
        <button type="button" className="btn small" onClick={() => skip(8 * 3_600_000, '8 hours')}>
          +8 hours
        </button>
        <button type="button" className="btn small" onClick={() => skip(24 * 3_600_000, '1 day')}>
          +1 day
        </button>
      </div>
      {!confirm ? (
        <button type="button" className="btn ghost small" onClick={() => setConfirm(true)}>
          Start over
        </button>
      ) : (
        <div className="note warn">
          <p>Delete this practice base and start fresh?</p>
          <button type="button" className="btn small" onClick={reset}>
            Yes, start over
          </button>{' '}
          <button type="button" className="btn ghost small" onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}
