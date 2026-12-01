import { useCallback, useEffect, useState } from 'react';
import { api, type LeadersResponse, type ProducersResponse } from '../api';
import { DELEGATION_NOTE, PULSE_NOTE } from '../copy';
import { localTime, n, pct } from '../format';
import { useGame } from '../game';

type Board = 'pulse' | 'season' | 'producer';

export function PulseScreen() {
  const { me, livePulse, refresh, say } = useGame();
  const [producers, setProducers] = useState<ProducersResponse | null>(null);
  const [board, setBoard] = useState<Board>('pulse');
  const [leaders, setLeaders] = useState<LeadersResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const loadProducers = useCallback(async () => setProducers(await api<ProducersResponse>('GET', '/producers')), []);
  useEffect(() => {
    loadProducers().catch((e: unknown) => say(e instanceof Error ? e.message : 'Could not load producers.'));
  }, [loadProducers, say]);
  useEffect(() => {
    setLeaders(null);
    api<LeadersResponse>('GET', `/leaders?board=${board}`)
      .then(setLeaders)
      .catch((e: unknown) => say(e instanceof Error ? e.message : 'Could not load the board.'));
  }, [board, say]);

  if (!me) return null;
  const p = me.player;
  const adopted = producers?.producers.find((x) => x.id === p.adoptedProducerId) ?? null;

  async function adopt(id: string) {
    setBusy(true);
    try {
      await api('POST', `/producers/${encodeURIComponent(id)}/adopt`, { revision: p.revision });
      await refresh();
      say('Producer adopted. Your Core boost is updated.');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not adopt.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="screen-title">Pulse</h1>
      <section className="card">
        <p className="big-number">
          {n(livePulse)} <span>Pulse</span>
        </p>
        <p className="muted">Season ({me.seasonId}): {n(p.seasonPulse)} Pulse · +{p.pulsePerHour} Pulse/hour from your Beacon</p>
        <p>
          Adopted producer: <strong>{adopted ? adopted.name : 'none yet'}</strong>
        </p>
        <p>
          Core boost: producer {pct(p.boostBp.producerBp)} + Beacon {pct(p.boostBp.beaconBp)} = <strong>{pct(p.boostBp.totalBp)}</strong>{' '}
          <span className="muted">(capped at 8%)</span>
        </p>
        <p className="note">{PULSE_NOTE}</p>
      </section>

      <h2 className="section-title">Adopt a producer</h2>
      <p className="muted small">
        A real Koinos block producer's public VHP gives you a 1% to 5% Core boost. You can change once per daily reset. This only reads
        public numbers; nothing is staked or moved.
      </p>
      {producers?.stale && producers.asOf && (
        <p className="note warn">Producer stats as of {localTime(producers.asOf)}. Boosts will update when the network is reachable.</p>
      )}
      {!producers ? (
        <p className="muted">Loading…</p>
      ) : producers.producers.length === 0 ? (
        <p className="note">The producer list is not set up yet. Check back soon.</p>
      ) : (
        <ul className="producer-list">
          {producers.producers.map((x) => (
            <li key={x.id} className="producer">
              <div>
                <strong>{x.name}</strong> {x.featured && <span className="tag">Featured</span>}
                <div className="muted small">
                  {n(x.vhp)} public VHP · {pct(x.boostBp)} boost
                </div>
              </div>
              {x.id === p.adoptedProducerId ? (
                <span className="tag ok">Adopted</span>
              ) : (
                <button type="button" className="btn small" disabled={busy || !p.canChangeProducer} onClick={() => adopt(x.id)}>
                  Adopt
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!p.canChangeProducer && <p className="muted small">You changed producers today. You can change again after the daily reset.</p>}
      {producers?.asOf && !producers.stale && <p className="muted small">Producer stats updated {localTime(producers.asOf)}.</p>}
      <p className="muted small">{DELEGATION_NOTE}</p>

      <h2 className="section-title">Leaderboards</h2>
      <div className="tabs" role="tablist" aria-label="Leaderboards">
        {(
          [
            ['pulse', 'Players'],
            ['season', 'Season'],
            ['producer', 'Producers'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={board === id} className={`tab${board === id ? ' active' : ''}`} onClick={() => setBoard(id)}>
            {label}
          </button>
        ))}
      </div>
      {!leaders ? (
        <p className="muted">Loading…</p>
      ) : leaders.rows.length === 0 ? (
        <p className="muted">No one on this board yet.</p>
      ) : (
        <ol className="board">
          {leaders.rows.map((r) => (
            <li key={r.id} className={r.you ? 'you' : undefined}>
              <span className="rank">{r.rank}</span>
              <span className="who">
                {r.name}
                {r.you ? ' (you)' : ''}
                {r.adopters !== undefined ? <span className="muted small"> · {r.adopters} adopters</span> : null}
              </span>
              <span className="score">{n(r.pulse)}</span>
            </li>
          ))}
        </ol>
      )}
      {!me.flags.WEEKLY_PRIZE_ENABLED && (
        <p className="muted small">
          A free weekly prize, funded by Knode or a sponsor, may come later. There is no entry fee, and player VHP is never taken to fund it.
        </p>
      )}
    </>
  );
}
