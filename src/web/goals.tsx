// League, Daily Star Bonus and achievements: reasons to come back every day and every week.
import { useEffect, useState } from 'react';
import { api } from './api';
import { Stars } from './battle';
import { n } from './format';
import { centerOf, fx } from './fx';
import { useGame } from './game';
import { play } from './sfx';

/** Your league and today's Star Bonus. */
export function ClimbCard() {
  const { me, refresh, say, go } = useGame();
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const L = me.league;
  const sb = me.starBonus;
  const span = L.next ? L.next.min : L.trophies || 1;
  async function claim(e: React.MouseEvent) {
    const from = centerOf(e.currentTarget);
    setBusy(true);
    try {
      const r = await api<{ core: number; pulse: number }>('POST', '/stars/bonus');
      play('rank');
      fx.burst(from.x, from.y, '#ffd479', 26);
      fx.float(from.x, from.y - 20, `+${n(r.core)} Core +${r.pulse} Pulse`, '#ffd479');
      await refresh();
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not claim.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card climb-card" aria-label="League and Star Bonus">
      <div className="climb-row">
        <div>
          <span className="climb-league">🏆 {n(L.trophies)}</span> <strong>{L.name}</strong>
          {L.bonusPct > 0 && <span className="muted small"> · +{L.bonusPct}% loot bonus</span>}
        </div>
      </div>
      {L.next && (
        <>
          <div className="meter" aria-hidden="true">
            <div className="meter-fill" style={{ width: `${Math.min(100, (L.trophies / span) * 100)}%` }} />
          </div>
          <p className="muted small">
            {n(L.next.min - L.trophies)} trophies to {L.next.name}. Stars win trophies; a failed attack or a lost defense costs a few.
          </p>
        </>
      )}
      <div className="climb-row star-bonus">
        <div>
          <strong>Daily Star Bonus</strong> <Stars n={Math.min(sb.goal, sb.stars)} of={sb.goal} />
          <p className="muted small">
            {sb.claimed
              ? 'Claimed today. Back after the daily reset.'
              : `Win ${sb.goal} stars in attacks today for ${n(sb.reward.core)} Core and ${sb.reward.pulse} Pulse.`}
          </p>
        </div>
        {sb.claimed ? null : sb.stars >= sb.goal ? (
          <button type="button" className="btn primary" disabled={busy} onClick={claim}>
            Claim
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => go('world')}>
            Attack
          </button>
        )}
      </div>
    </section>
  );
}

interface Ach {
  id: string;
  name: string;
  text: string;
  tier: number;
  goal: number;
  progress: number;
  ready: boolean;
  reward: { core: number; pulse: number } | null;
}

export function Achievements() {
  const { refresh, say } = useGame();
  const [list, setList] = useState<Ach[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api<{ achievements: Ach[] }>('GET', '/achievements').then((r) => setList(r.achievements));
  useEffect(() => {
    void load().catch(() => undefined);
  }, []);
  if (!list) return null;
  async function claim(a: Ach, e: React.MouseEvent) {
    const from = centerOf(e.currentTarget);
    setBusy(true);
    try {
      const r = await api<{ core: number; pulse: number }>('POST', `/achievements/${a.id}/claim`);
      play('rank');
      fx.burst(from.x, from.y, '#ffd479', 22);
      fx.float(from.x, from.y - 20, `+${n(r.core)} Core +${r.pulse} Pulse`, '#ffd479');
      await Promise.all([load(), refresh()]);
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not claim.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card" aria-label="Achievements">
      <h2 className="section-title">Achievements</h2>
      <ul className="ach-list">
        {list.map((a) => (
          <li key={a.id} className={`ach${a.ready ? ' ready' : ''}${a.tier >= 3 ? ' done' : ''}`}>
            <div className="ach-text">
              <strong>
                {a.name} <Stars n={a.tier} />
              </strong>
              <span className="small">{a.tier >= 3 ? 'All three tiers done.' : a.text}</span>
              {a.tier < 3 && (
                <div className="meter" aria-hidden="true">
                  <div className="meter-fill" style={{ width: `${Math.min(100, (a.progress / a.goal) * 100)}%` }} />
                </div>
              )}
              {a.tier < 3 && (
                <span className="muted small">
                  {n(Math.min(a.progress, a.goal))} / {n(a.goal)} · reward {n(a.reward!.core)} Core and {a.reward!.pulse} Pulse
                </span>
              )}
            </div>
            {a.ready && (
              <button type="button" className="btn primary" disabled={busy} onClick={(e) => claim(a, e)}>
                Claim
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
