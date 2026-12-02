import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, api, type BaseResponse, type BuildingType, type BuildingView } from '../api';
import { isModBuilding, suggestUpgrade } from '../../game';
import { BuildingIcon } from '../art';
import { Sheet, TonightStrip } from '../chrome';
import { MissionsCard, useCoachStep } from '../coach';
import { duration, n } from '../format';
import { centerOf, fx } from '../fx';
import { buzz, play } from '../sfx';
import { useGame } from '../game';
import { ModList, NodePower } from '../mods';
import { Squad } from '../squad';
import { LayoutEditor } from '../layout';
import { LoopCard } from '../loop';

// Node Core in the middle, the others around it.
const LAYOUT: (BuildingType | null)[] = [
  'walls', 'raid_camp', 'turrets',
  'generator', 'node_core', 'vault',
  null, 'pulse_beacon', null,
];

/** Core waiting at the Generator. Tap it to bank it with a burst of orbs. */
function CollectBubble() {
  const { me, liveCore, refresh, say } = useGame();
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const waiting = Math.max(0, liveCore - me.player.core);
  if (waiting < 5) return null;
  async function collect(e: React.MouseEvent | React.KeyboardEvent) {
    e.stopPropagation();
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const from = centerOf(e.currentTarget);
    try {
      await api('POST', '/base/collect');
      fx.fly(from, centerOf(document.getElementById('stat-core')), '#f2b84b', Math.min(14, 4 + Math.floor(waiting / 20)));
      fx.float(from.x, from.y - 10, `+${n(waiting)} Core`);
      play('collect');
      buzz(10);
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not collect.');
    } finally {
      await refresh().catch(() => undefined);
      setBusy(false);
    }
  }
  return (
    <span
      className="collect-bubble"
      role="button"
      tabIndex={0}
      aria-label={`Collect ${n(waiting)} Core`}
      onClick={collect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') void collect(e);
      }}
    >
      +{n(waiting)}
    </span>
  );
}

function OverclockButton() {
  const { me, refresh, say, serverNow } = useGame();
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const wait = me.overclock.readyAt - serverNow();
  async function go() {
    if (!me) return;
    setBusy(true);
    try {
      const r = await api<{ core: number; coreKept: number }>('POST', '/overclock', { revision: me.player.revision });
      say(r.coreKept < r.core ? `Overclock: +${n(r.coreKept)} Core (Vault full, ${n(r.core - r.coreKept)} lost).` : `Overclock: +${n(r.core)} Core.`);
      play('collect');
      fx.fly(centerOf(document.querySelector('.overclock')), centerOf(document.getElementById('stat-core')), '#f2b84b', 10);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Overclock failed.');
    } finally {
      await refresh().catch(() => undefined);
      setBusy(false);
    }
  }
  return wait > 0 ? (
    <p className="overclock muted small">Overclock ready in {duration(wait)}: collect an hour of Core at once.</p>
  ) : (
    <button type="button" className="btn primary wide overclock" disabled={busy} onClick={go}>
      Overclock: collect +{n(me.overclock.core)} Core now
    </button>
  );
}

export function BaseScreen() {
  const { refresh, say, liveCore, me } = useGame();
  const coach = useCoachStep();
  const [data, setData] = useState<BaseResponse | null>(null);
  const [selected, setSelected] = useState<BuildingType | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setData(await api<BaseResponse>('GET', '/base'));
  }, []);

  useEffect(() => {
    load().catch((e: unknown) => say(e instanceof Error ? e.message : 'Could not load your base.'));
  }, [load, say, me?.player.revision]);

  const building = data?.buildings.find((b) => b.type === selected) ?? null;
  const p = me?.player;
  const boostedPerHour = p ? Math.floor((p.corePerHour * (10000 + p.boostBp.totalBp)) / 10000) : 0;
  const cap = p?.vault.capacity ?? 1;
  const full = liveCore >= cap;
  const hint = p
    ? suggestUpgrade({ levels: p.levels, corePerHour: boostedPerHour, core: liveCore, vaultCapacity: cap })
    : null;

  async function upgrade(b: BuildingView) {
    if (!data) return;
    setBusy(true);
    try {
      await api('POST', `/buildings/${b.type}/upgrade`, { revision: data.player.revision });
      setSelected(null);
      const tile = document.querySelector(`.tile-${b.type}`);
      const at = centerOf(tile);
      play('upgrade');
      buzz(30);
      fx.burst(at.x, at.y, '#46d6b0', 22);
      fx.float(at.x, at.y - 20, `${b.name} level ${b.level + 1}!`, '#7ff5d6');
      tile?.classList.remove('just-upgraded');
      void (tile as HTMLElement | null)?.offsetWidth;
      tile?.classList.add('just-upgraded');
    } catch (e) {
      say(e instanceof Error ? e.message : 'Upgrade failed.');
      if (e instanceof ApiFailure && e.status === 409) setSelected(null);
    } finally {
      await Promise.all([refresh(), load()]).catch(() => undefined);
      setBusy(false);
    }
  }

  return (
    <>
      <LoopCard />
      <TonightStrip />
      {p && (
        <section id="vault" className={`vault-meter${full ? ' full' : ''}`} aria-label="Vault">
          <div className="vault-row">
            <strong>Vault</strong>
            <span>
              {n(liveCore)} / {n(cap)} Core
            </span>
          </div>
          <div className="meter big" role="progressbar" aria-valuemin={0} aria-valuemax={cap} aria-valuenow={liveCore} aria-label="Core in your Vault">
            <div className="meter-fill core" style={{ width: `${Math.min(100, (liveCore / cap) * 100)}%` }} />
            <div className="meter-safe" style={{ width: `${p.vault.protectPct}%` }} title="Safe from raids" />
          </div>
          <p className="muted small">
            +{n(boostedPerHour)} Core per hour ·{' '}
            {full ? (
              <span className="warn-text">Full. New Core is being lost. Spend it or upgrade the Vault.</span>
            ) : (
              <>full in {duration(((cap - liveCore) / Math.max(1, boostedPerHour)) * 3_600_000)}</>
            )}{' '}
            · the first {p.vault.protectPct}% is safe from raids
          </p>
          <OverclockButton />
        </section>
      )}
      <h1 className="screen-title">Your base</h1>
      {hint && !coach && (
        <button type="button" className="hint" onClick={() => setSelected(hint.type)}>
          <span className="hint-label">Suggested next</span>
          <span className="hint-main">
            <BuildingIcon type={hint.type} size={22} /> {data?.buildings.find((b) => b.type === hint.type)?.name}
          </span>
          <span className="muted small">{hint.reason}</span>
        </button>
      )}
      {!data ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div id="yard" className="yard" role="list" aria-label="Buildings">
            {LAYOUT.map((type, i) => {
              if (!type) return <div key={`empty-${i}`} className="yard-empty" aria-hidden="true" />;
              const b = data.buildings.find((x) => x.type === type)!;
              return (
                <button
                  key={type}
                  type="button"
                  role="listitem"
                  className={`tile tile-${type}${b.canUpgrade && liveCore >= (b.nextCost ?? Infinity) ? ' can' : ''}${coach?.building === type ? ' coach-target' : ''}`}
                  onClick={() => setSelected(type)}
                  aria-label={`${b.name}, level ${b.level}. ${b.effect}. Open upgrade.`}
                >
                  <span className="tile-icon" aria-hidden="true">
                    <BuildingIcon type={type} />
                  </span>
                  {type === 'generator' && <CollectBubble />}
                  <span className="tile-name">{b.name}</span>
                  <span className="tile-level">Lv {b.level}</span>
                  <span className="tile-effect">{b.effect}</span>
                </button>
              );
            })}
          </div>
          <MissionsCard />
        </>
      )}
      <NodePower onPick={() => window.dispatchEvent(new Event('nodehold:mods'))} />
      <Squad />
      <LayoutEditor />
      {building && data && (
        <Sheet title={`${building.name} · level ${building.level}`} onClose={() => setSelected(null)}>
          <p>Now: {building.effect}</p>
          {isModBuilding(building.type) && <ModList building={building.type} />}
          {building.nextEffect && <p>Next level: {building.nextEffect}</p>}
          {building.blockedBy === 'max_level' ? (
            <p className="note">This building is at the top level.</p>
          ) : (
            <>
              <p>
                Cost: <strong>{n(building.nextCost ?? 0)} Core</strong>
              </p>
              {building.blockedBy === 'node_core_gate' && <p className="note warn">Upgrade Node Core first.</p>}
              {building.blockedBy !== 'node_core_gate' && liveCore < (building.nextCost ?? 0) && (
                <p className="note">You need {n((building.nextCost ?? 0) - liveCore)} more Core.</p>
              )}
              <button
                type="button"
                className="btn primary wide"
                disabled={busy || building.blockedBy === 'node_core_gate' || liveCore < (building.nextCost ?? Infinity)}
                onClick={() => upgrade(building)}
              >
                Upgrade
              </button>
            </>
          )}
        </Sheet>
      )}
    </>
  );
}
