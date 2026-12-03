// Raid Camp troops card: train troops with Core and see them get ready.
import { useCallback, useEffect, useState } from 'react';
import { TROOP_INFO, TROOP_KINDS, type TroopKind } from '../game';
import { api } from './api';
import { TROOP_COLORS } from './battle';
import { clock, n } from './format';
import { useGame } from './game';
import { play } from './sfx';

export interface ArmyView {
  troops: Record<TroopKind, number>;
  queue: { kind: TroopKind; at: number }[];
  capacity: number;
  used: number;
  kinds: Record<TroopKind, { space: number; seconds: number; core: number; unlockAt?: number; open?: boolean }>;
}

/** Your army, kept fresh when troops finish or get spent. */
export function useArmy(): ArmyView | null {
  const [army, setArmy] = useState<ArmyView | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => api<ArmyView>('GET', '/army').then((a) => live && setArmy(a)).catch(() => undefined);
    void load();
    window.addEventListener('nodehold:army', load);
    const id = window.setInterval(load, 30_000);
    return () => {
      live = false;
      window.removeEventListener('nodehold:army', load);
      window.clearInterval(id);
    };
  }, []);
  return army;
}

export function ArmyCard() {
  const { me, refresh, say, serverNow, liveCore } = useGame();
  const [army, setArmy] = useState<ArmyView | null>(null);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);
  const load = useCallback(() => api<ArmyView>('GET', '/army').then(setArmy).catch(() => undefined), []);
  useEffect(() => {
    void load();
    const on = () => void load();
    window.addEventListener('nodehold:army', on);
    return () => window.removeEventListener('nodehold:army', on);
  }, [load]);
  const now = serverNow();
  const nextAt = army?.queue[0]?.at ?? null;
  useEffect(() => {
    if (nextAt === null) return;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      if (serverNow() >= nextAt) void load();
    }, 1000);
    return () => window.clearInterval(id);
  }, [nextAt, load, serverNow]);
  if (!me || !army) return null;

  async function train(kind: TroopKind, count: number) {
    setBusy(true);
    try {
      const res = await api<ArmyView & { cost: number }>('POST', '/army/train', { kind, n: count });
      setArmy(res);
      play('upgrade');
      await refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not train.');
    } finally {
      setBusy(false);
    }
  }

  const free = army.capacity - army.used;
  const lastAt = army.queue.length ? army.queue[army.queue.length - 1]!.at : null;
  return (
    <section className="card army-card" id="army" aria-label="Raid Camp troops">
      <h2 className="section-title">Raid Camp · Train troops</h2>
      <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={army.capacity} aria-valuenow={army.used} aria-label="Camp space used">
        <div className="meter-fill" style={{ width: `${Math.min(100, (army.used / army.capacity) * 100)}%` }} />
      </div>
      <p className="muted small">
        Space {army.used} / {army.capacity}. Troops you drop in an attack are used up, so train more after.
      </p>
      <ul className="army-list">
        {TROOP_KINDS.map((k) => {
          const info = army.kinds[k];
          const training = army.queue.filter((q) => q.kind === k).length;
          const fits = Math.floor(free / info.space);
          if (info.open === false) {
            return (
              <li key={k} className="army-row locked">
                <span className="troop-dot" style={{ background: TROOP_COLORS[k], opacity: 0.4 }} />
                <div className="army-text">
                  <strong>🔒 {TROOP_INFO[k].name}</strong>
                  <span className="muted small"> Unlock at Node Core {info.unlockAt}. {TROOP_INFO[k].text}</span>
                </div>
              </li>
            );
          }
          return (
            <li key={k} className="army-row">
              <span className="troop-dot" style={{ background: TROOP_COLORS[k] }} />
              <div className="army-text">
                <strong>
                  {TROOP_INFO[k].name} ×{army.troops[k]}
                </strong>
                {training > 0 && <span className="small"> (+{training} training)</span>}
                <span className="muted small">
                  {' '}
                  {n(info.core)} Core · {info.seconds}s · {info.space} space
                </span>
              </div>
              <button type="button" className="btn small" disabled={busy || fits < 1 || liveCore < info.core} onClick={() => train(k, 1)}>
                +1
              </button>
              <button
                type="button"
                className="btn small"
                disabled={busy || fits < 2 || liveCore < info.core * Math.min(5, fits)}
                onClick={() => train(k, Math.min(5, fits))}
              >
                +{Math.max(2, Math.min(5, fits))}
              </button>
            </li>
          );
        })}
      </ul>
      {nextAt !== null && lastAt !== null && (
        <p className="small">
          Next troop ready in {clock(nextAt - now)}. All ready in {clock(lastAt - now)}.
        </p>
      )}
    </section>
  );
}
