import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, api, type BaseResponse, type BuildingType, type BuildingView } from '../api';
import { Sheet, TonightStrip } from '../chrome';
import { n } from '../format';
import { useGame } from '../game';

// Node Core in the middle, the others around it.
const LAYOUT: (BuildingType | null)[] = [
  'walls', 'raid_camp', 'turrets',
  'generator', 'node_core', 'vault',
  null, 'pulse_beacon', null,
];

const ICONS: Record<BuildingType, string> = {
  node_core: '⬢',
  generator: '⚡',
  vault: '▣',
  walls: '▤',
  turrets: '⌖',
  raid_camp: '⚑',
  pulse_beacon: '◉',
};

export function BaseScreen() {
  const { refresh, say, liveCore, me } = useGame();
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

  async function upgrade(b: BuildingView) {
    if (!data) return;
    setBusy(true);
    try {
      await api('POST', `/buildings/${b.type}/upgrade`, { revision: data.player.revision });
      say(`${b.name} is now level ${b.level + 1}.`);
      setSelected(null);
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
      <TonightStrip />
      <h1 className="screen-title">Your base</h1>
      {!data ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div className="yard" role="list" aria-label="Buildings">
            {LAYOUT.map((type, i) => {
              if (!type) return <div key={`empty-${i}`} className="yard-empty" aria-hidden="true" />;
              const b = data.buildings.find((x) => x.type === type)!;
              return (
                <button
                  key={type}
                  type="button"
                  role="listitem"
                  className={`tile tile-${type}${b.canUpgrade && liveCore >= (b.nextCost ?? Infinity) ? ' can' : ''}`}
                  onClick={() => setSelected(type)}
                  aria-label={`${b.name}, level ${b.level}. ${b.effect}. Open upgrade.`}
                >
                  <span className="tile-icon" aria-hidden="true">
                    {ICONS[type]}
                  </span>
                  <span className="tile-name">{b.name}</span>
                  <span className="tile-level">Lv {b.level}</span>
                  <span className="tile-effect">{b.effect}</span>
                </button>
              );
            })}
          </div>
          <p className="muted center">
            Vault holds {n(data.player.vault.capacity)} Core · {data.player.vault.protectPct}% is safe from raids
          </p>
        </>
      )}
      {building && data && (
        <Sheet title={`${building.name} · level ${building.level}`} onClose={() => setSelected(null)}>
          <p>Now: {building.effect}</p>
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
