// Node Index: every unit you have found, plus rare Prime forms. Full pages pay Core once and give a title.
import { useEffect, useState } from 'react';
import { api, type IndexResponse } from './api';
import { UnitArt } from './art';
import { Sheet } from './chrome';
import { n } from './format';
import { centerOf, fx } from './fx';
import { useGame } from './game';
import { buzz, play } from './sfx';

function primeLine(p: IndexResponse['nextPrime']): string {
  if (!p) return 'No Prime strays in the next two weeks.';
  if (p.inDays === 0) return `Today: a Prime ${p.name} waits in zone ${p.zone} of the Wastes.`;
  return `Next Prime: ${p.name} in ${p.inDays === 1 ? '1 day' : `${p.inDays} days`}, zone ${p.zone}.`;
}

export function NodeIndexSheet({ onClose }: { onClose: () => void }) {
  const { me, refresh, say, go } = useGame();
  const [data, setData] = useState<IndexResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<IndexResponse>('GET', '/index')
      .then(setData)
      .catch((e: unknown) => say(e instanceof Error ? e.message : 'Could not load the Node Index.'));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function claim(id: string, e: React.MouseEvent) {
    const at = centerOf(e.currentTarget);
    setBusy(true);
    try {
      const r = await api<{ core: number; coreKept: number; title: string }>('POST', `/index/${id}/claim`, { revision: me?.player.revision });
      play('rank');
      buzz(40);
      fx.burst(at.x, at.y, '#ffd479', 24);
      fx.fly(at, centerOf(document.getElementById('stat-core')), '#f2b84b', 12);
      say(`Page complete: +${n(r.coreKept)} Core and the title ${r.title}.`);
      await Promise.all([refresh(), load()]);
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not take the reward.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="Node Index" onClose={onClose}>
      {!data ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <p className="muted small">
            Found {data.found} of {data.total}. Units come from strays in the Wastes and warden wins. Everything here is free to find.
          </p>
          <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={data.total} aria-valuenow={data.found} aria-label="Node Index progress">
            <div className="meter-fill core" style={{ width: `${(data.found / data.total) * 100}%` }} />
          </div>
          <button
            type="button"
            className={`ix-prime${data.nextPrime?.inDays === 0 ? ' today' : ''}`}
            onClick={() => {
              if (data.nextPrime?.inDays !== 0) return;
              onClose();
              go('world');
            }}
          >
            {data.nextPrime && <UnitArt kind={data.nextPrime.kind} prime />}
            <span>{primeLine(data.nextPrime)}</span>
          </button>
          {data.pages.map((p) => (
            <section key={p.id} className="ix-page" aria-label={p.name}>
              <h3>
                {p.name}
                <span className="muted small">
                  {' '}
                  {p.found}/{p.total}
                </span>
              </h3>
              <div className="ix-grid">
                {p.entries.map((e) => (
                  <div key={e.kind} className={`ix-cell${e.found ? '' : ' missing'}`} title={e.found ? e.name : 'Not found yet'}>
                    <UnitArt kind={e.kind} prime={p.prime && e.found} unfound={!e.found} form={p.prime ? 0 : (me?.units.find((u) => u.kind === e.kind)?.form ?? 0)} />
                    <span className="small">{e.found ? e.name : '???'}</span>
                  </div>
                ))}
              </div>
              {p.claimed ? (
                <p className="ix-done small">✓ {p.title}</p>
              ) : p.full ? (
                <button type="button" className="btn primary wide" disabled={busy} onClick={(e) => claim(p.id, e)}>
                  Take +{n(p.core)} Core and the title {p.title}
                </button>
              ) : (
                <p className="muted small">
                  Fill this page: +{n(p.core)} Core and the title <strong>{p.title}</strong>.
                </p>
              )}
            </section>
          ))}
          {data.titles.length > 0 && <p className="small">Your titles: {data.titles.join(', ')}. Your best one shows on the Rivals board.</p>}
        </>
      )}
    </Sheet>
  );
}

/** A button that opens the Node Index (used on the Squad card). */
export function NodeIndexButton() {
  const { me } = useGame();
  const [open, setOpen] = useState(false);
  if (!me) return null;
  return (
    <>
      <button type="button" className="btn wide ix-open" onClick={() => setOpen(true)}>
        📖 Node Index · {me.units.length}/8 units found
      </button>
      {open && <NodeIndexSheet onClose={() => setOpen(false)} />}
    </>
  );
}
