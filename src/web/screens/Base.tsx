import { useCallback, useEffect, useState } from 'react';
import { ApiFailure, api, type BaseResponse, type BuildingType, type BuildingView } from '../api';
import { isModBuilding, levelUnlocks, nodeCoreLadder, suggestUpgrade, unlockTrack } from '../../game';
import { BuildingIcon } from '../art';
import { Sheet, TonightStrip, VaultWarning } from '../chrome';
import { MissionsCard, useCoachStep } from '../coach';
import { clock, duration, n } from '../format';
import { centerOf, fx } from '../fx';
import { buzz, play } from '../sfx';
import { useGame } from '../game';
import { ModList, NodePower } from '../mods';
import { Squad } from '../squad';
import { LayoutEditor } from '../layout';
import { LoopCard } from '../loop';
import { BaseScene } from '../basescene';
import { EventBanner } from '../events';
import { BaseNemesis } from '../rivals';
import { HardForkCard } from '../fork';
import { ArmyCard } from '../army';
import { ClimbCard } from '../goals';


/** Builders at work, with a countdown for each upgrade. Refreshes the base when one finishes. */
function BuildersStrip({ onDone }: { onDone: () => void }) {
  const { me, serverNow } = useGame();
  const [, setTick] = useState(0);
  const builds = me?.builders.builds ?? [];
  const first = builds[0]?.doneAt ?? null;
  useEffect(() => {
    if (first === null) return;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      if (serverNow() >= first) onDone();
    }, 1000);
    return () => window.clearInterval(id);
  }, [first, onDone, serverNow]);
  if (!me) return null;
  const b = me.builders;
  const now = serverNow();
  return (
    <div className="builders" aria-label="Builders">
      <span className="builders-count">
        🛠 Builders {b.total - b.busy}/{b.total} free
      </span>
      {b.builds.map((x) => (
        <span key={x.type} className="builder-job">
          <BuildingIcon type={x.type} size={18} /> to {x.level} · {clock(x.doneAt - now)}
        </span>
      ))}
      {b.nextAt && b.busy >= b.total && <span className="muted small">Another builder joins at Node Core {b.nextAt}.</span>}
    </div>
  );
}

/** A small countdown chip on a building that is being upgraded. */
function BuildTimer({ doneAt }: { doneAt: number }) {
  const { serverNow } = useGame();
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <span className="build-timer">{clock(doneAt - serverNow())}</span>;
}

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
      Overclock: collect +{n(me.overclock.core)} Core now{me.event?.id === 'surge' ? ' (Power Surge)' : ''}
    </button>
  );
}

/** The next upgrades that open something new, cheapest first. */
function UnlockTrack({ levels, core, onPick }: { levels: Record<BuildingType, number>; core: number; onPick: (t: BuildingType) => void }) {
  const steps = unlockTrack(levels);
  const [ladder, setLadder] = useState(false);
  const nc = levels.node_core;
  const next = nodeCoreLadder().find((r) => r.level > nc && r.brings.length > 1);
  return (
    <section className="unlock-track" aria-label="Unlock track">
      <h2 className="section-title">Coming up</h2>
      {next && (
        <button type="button" className="ut-row ut-ladder" onClick={() => setLadder(true)}>
          <BuildingIcon type="node_core" size={28} />
          <span className="ut-main">
            <strong>Node Core {next.level} brings</strong>
            <span className="small">{next.brings.filter((x) => !x.startsWith('Other buildings')).join(' · ')}</span>
          </span>
          <span className="ut-cost">All ›</span>
        </button>
      )}
      {ladder && (
        <Sheet title="Node Core unlocks" onClose={() => setLadder(false)}>
          <ol className="nc-ladder">
            {nodeCoreLadder().map((r) => (
              <li key={r.level} className={r.level <= nc ? 'done' : r.level === nc + 1 ? 'next' : ''}>
                <strong>
                  {r.level <= nc ? '✓ ' : ''}Level {r.level}
                </strong>
                <span className="small">{r.brings.join(' · ')}</span>
              </li>
            ))}
          </ol>
          <p className="muted small">Upgrade Node Core on your Base to climb. New troops show up in the Raid Camp, new defenses in your Base layout.</p>
          <button type="button" className="btn primary wide" onClick={() => setLadder(false)}>
            Got it
          </button>
        </Sheet>
      )}
      {steps.map((st) => (
        <button key={st.type} type="button" className={`ut-row${st.milestone ? ' ms' : ''}`} onClick={() => onPick(st.type)}>
          <BuildingIcon type={st.type} size={28} />
          <span className="ut-main">
            <strong>
              {st.name} level {st.level}
            </strong>
            <span className="small">{st.unlocks.join(' · ')}</span>
          </span>
          <span className={`ut-cost${core >= st.cost ? ' ok' : ''}`}>{n(st.cost)}</span>
        </button>
      ))}
    </section>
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
      const r = await api<{ milestone: { core: number; coreKept: number; pulse: number } | null; doneAt: number | null }>('POST', `/buildings/${b.type}/upgrade`, {
        revision: data.player.revision,
      });
      setSelected(null);
      const tile = document.querySelector(`.tile-${b.type}`);
      const at = centerOf(tile);
      play('upgrade');
      buzz(30);
      fx.burst(at.x, at.y, '#46d6b0', 22);
      fx.float(at.x, at.y - 20, r.doneAt ? `Building ${b.name} level ${b.level + 1}…` : `${b.name} level ${b.level + 1}!`, '#7ff5d6');
      if (r.milestone) {
        const m = r.milestone;
        window.setTimeout(() => {
          play('rank');
          fx.burst(at.x, at.y, '#ffd479', 30);
          fx.float(at.x, at.y - 50, `Milestone! +${n(m.coreKept)} Core +${m.pulse} Pulse`, '#ffd479');
          fx.fly(at, centerOf(document.getElementById('stat-core')), '#f2b84b', 12);
        }, 500);
        say(`${b.name} milestone: +${n(m.coreKept)} Core and +${m.pulse} Pulse.`);
      }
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

  // While the getting-started guide runs, keep Base to the guide and your buildings, so the tile it points at is on screen.
  const guiding = Boolean(coach && coach.id !== 'finish');

  return (
    <>
      {!guiding && <BaseNemesis />}
      {!guiding && <LoopCard />}
      {!guiding && <EventBanner />}
      {!guiding && <ClimbCard />}
      <VaultWarning />
      {!guiding && <TonightStrip />}
      {p && !guiding && (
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
          <BuildersStrip
            onDone={() => {
              void Promise.all([refresh(), load()]).catch(() => undefined);
            }}
          />
          <div id="yard">
            <BaseScene
              levels={data.player.levels}
              layout={me?.layout ?? { walls: [], turrets: [] }}
              ready={
                new Set(
                  data.buildings
                    .filter((b) => (b.canUpgrade && liveCore >= (b.nextCost ?? Infinity)) || coach?.building === b.type)
                    .map((b) => b.type),
                )
              }
              onBuilding={(type) => {
                play('tap');
                setSelected(type);
              }}
              overlay={{
                ...Object.fromEntries((me?.builders.builds ?? []).map((x) => [x.type, <BuildTimer key={x.type} doneAt={x.doneAt} />])),
                ...(me?.builders.builds.some((x) => x.type === 'generator') ? {} : { generator: <CollectBubble /> }),
              }}
            />
            <p className="muted small base-tip">Tap a building to upgrade it. Glowing ones are ready.</p>
          </div>
          {!guiding && <UnlockTrack levels={data.player.levels} core={liveCore} onPick={(t) => setSelected(t)} />}
          <MissionsCard />
        </>
      )}
      <ArmyCard />
      <NodePower onPick={() => window.dispatchEvent(new Event('nodehold:mods'))} />
      {!guiding && <Squad />}
      {!guiding && <LayoutEditor />}
      {!guiding && <HardForkCard />}
      {building && data && (
        <Sheet title={`${building.name} · level ${building.level}`} onClose={() => setSelected(null)}>
          <p>Now: {building.effect}</p>
          {isModBuilding(building.type) && <ModList building={building.type} />}
          {building.nextEffect && <p>Next level: {building.nextEffect}</p>}
          {building.level < 8 && levelUnlocks(building.type, building.level + 1).length > 0 && (
            <ul className="unlock-list">
              {levelUnlocks(building.type, building.level + 1).map((u) => (
                <li key={u} className={u.startsWith('Milestone') ? 'ms' : ''}>
                  {u}
                </li>
              ))}
            </ul>
          )}
          {building.upgrading ? (
            <p className="note">
              A builder is upgrading this to level {building.upgrading.level}. Ready in <BuildTimer doneAt={building.upgrading.doneAt} />.
            </p>
          ) : building.blockedBy === 'max_level' ? (
            <p className="note">This building is at the top level.</p>
          ) : (
            <>
              <p>
                Cost: <strong>{n(building.nextCost ?? 0)} Core</strong>
                {building.buildSeconds ? ` · takes ${clock(building.buildSeconds * 1000)}` : ' · instant'}
              </p>
              {!building.builderFree && <p className="note warn">All your builders are busy. Wait for one to finish.</p>}
              {building.blockedBy === 'node_core_gate' && <p className="note warn">Upgrade Node Core first.</p>}
              {building.blockedBy !== 'node_core_gate' && liveCore < (building.nextCost ?? 0) && (
                <p className="note">You need {n((building.nextCost ?? 0) - liveCore)} more Core.</p>
              )}
              <button
                type="button"
                className="btn primary wide"
                disabled={busy || !building.builderFree || building.blockedBy === 'node_core_gate' || liveCore < (building.nextCost ?? Infinity)}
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
