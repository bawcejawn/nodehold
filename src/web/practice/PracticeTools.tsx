import { useState } from 'react';
import { duration } from '../format';
import { useGame } from '../game';

/** Practice-only controls: skip time forward to test idle income, resets and shields. */
export function PracticeTools() {
  const { refresh, say } = useGame();
  const [confirm, setConfirm] = useState(false);
  const [offset, setOffset] = useState<number | null>(null);

  async function skip(ms: number, label: string) {
    const m = await import('./backend');
    m.skipAhead(ms);
    setOffset(m.clockOffsetMs());
    await refresh();
    say(`Skipped ahead ${label}.`);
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
