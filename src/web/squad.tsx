// Your squad: units found in the Wastes. Level them up and choose who fights.
import { useState } from 'react';
import { SQUAD_SLOTS } from '../game';
import { api } from './api';
import { UnitArt } from './art';
import { n } from './format';
import { centerOf, fx } from './fx';
import { useGame } from './game';
import { NodeIndexButton } from './nodeindex';
import { buzz, play } from './sfx';

export function Squad() {
  const { me, liveCore, refresh, say, go } = useGame();
  const [busy, setBusy] = useState<string | null>(null);
  if (!me) return null;
  const units = me.units;
  const used = (role: 'raider' | 'defender') => units.filter((u) => u.role === role && u.equipped).length;

  async function level(kind: string, e: React.MouseEvent) {
    setBusy(kind);
    const at = centerOf(e.currentTarget);
    try {
      const r = await api<{ evolved: string | null }>('POST', `/units/${kind}/level`, { revision: me?.player.revision });
      play(r.evolved ? 'rank' : 'upgrade');
      buzz(r.evolved ? 60 : 30);
      fx.burst(at.x, at.y, '#ffd479', r.evolved ? 32 : 18);
      fx.float(at.x, at.y - 24, r.evolved ? `Evolved into ${r.evolved}!` : 'Level up!', '#ffd479');
      if (r.evolved) say(`Your unit evolved into ${r.evolved}!`);
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not level up.');
    } finally {
      await refresh().catch(() => undefined);
      setBusy(null);
    }
  }
  async function equip(kind: string, equipped: boolean) {
    setBusy(kind);
    try {
      await api('POST', `/units/${kind}/equip`, { equipped });
      play('tap');
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not change your squad.');
    } finally {
      await refresh().catch(() => undefined);
      setBusy(null);
    }
  }

  return (
    <section className="squad" aria-label="Your squad">
      <h2>
        Squad · raiders {used('raider')}/{SQUAD_SLOTS} · defenders {used('defender')}/{SQUAD_SLOTS}
      </h2>
      {units.length === 0 ? (
        <p className="muted small">
          No units yet. Stray units wander the Wastes every day.{' '}
          <button type="button" className="linklike" onClick={() => go('world')}>
            Go explore
          </button>
        </p>
      ) : (
        <div className="squad-list">
          {units.map((u) => (
            <div key={u.kind} className={`unit-row${u.equipped ? ' in-squad' : ''}`}>
              <UnitArt kind={u.kind} form={u.form} />
              <div>
                <strong>
                  {u.formName} · Lv {u.level}
                  {u.form > 0 && <span className={`form-tag f${u.form}`}>Form {u.form + 1}</span>}
                </strong>
                <span className="small muted">{u.text}</span>
                <span className="small">
                  {u.role === 'raider' ? 'Raider' : 'Defender'}
                  {u.next ? ` · copies ${u.copies}/${u.next.copies}` : ' · top level'}
                  {u.level < 3 ? ' · new form at Lv 3' : u.level < 5 ? ' · final form at Lv 5' : ''}
                </span>
              </div>
              <div className="unit-actions">
                {u.next && (
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busy !== null || u.copies < u.next.copies || liveCore < u.next.core}
                    onClick={(e) => level(u.kind, e)}
                    title={u.copies < u.next.copies ? 'Find more of this unit in the Wastes' : undefined}
                  >
                    Lv up · {n(u.next.core)}
                  </button>
                )}
                <button type="button" className="btn" disabled={busy !== null} onClick={() => equip(u.kind, !u.equipped)}>
                  {u.equipped ? 'In squad ✓' : 'Add'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <NodeIndexButton />
      <p className="muted small">Only units in your squad add power. Find the same unit again to collect copies for leveling up.</p>
    </section>
  );
}
