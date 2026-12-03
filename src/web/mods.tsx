// Node mods: pick one of two permanent upgrades at each new level of Raid Camp,
// Walls and Turrets. The server checks and stores every pick.
import { useState } from 'react';
import { BUILDING_NAMES, MODS, type ModBuilding } from '../game';
import { api } from './api';
import { BuildingIcon } from './art';
import { Sheet } from './chrome';
import { centerOf, fx } from './fx';
import { useGame } from './game';
import { buzz, play } from './sfx';

/** Picks the first waiting mod; stays open while more are waiting. */
export function ModPicker({ onClose }: { onClose: () => void }) {
  const { me, refresh, say } = useGame();
  const [busy, setBusy] = useState(false);
  const next = me?.mods.pending[0];
  if (!me || !next) return null;
  const options = MODS[next.building];
  async function pick(choice: 0 | 1, e: React.MouseEvent) {
    if (!next) return;
    setBusy(true);
    const at = centerOf(e.currentTarget);
    try {
      await api('POST', '/mods', { building: next.building, level: next.level, choice });
      play('rank');
      buzz(40);
      fx.burst(at.x, at.y, '#46d6b0', 22);
      fx.float(at.x, at.y - 30, options[choice].name, '#7ff5d6');
      fx.shake();
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not save that mod.');
    } finally {
      await refresh().catch(() => undefined);
      setBusy(false);
      if ((me?.mods.pending.length ?? 0) <= 1) onClose();
    }
  }
  return (
    <Sheet title={`Pick a mod: ${BUILDING_NAMES[next.building]} level ${next.level}`} onClose={onClose} popup>
      <div className="mod-head">
        <BuildingIcon type={next.building} size={42} />
        <p>Choose one. It is permanent and stacks with every mod you pick later.</p>
      </div>
      <div className="mod-options">
        {options.map((o, i) => (
          <button key={o.id} type="button" className="mod-card" disabled={busy} onClick={(e) => pick(i as 0 | 1, e)}>
            <strong>{o.name}</strong>
            <span>{o.text}</span>
          </button>
        ))}
      </div>
      {me.mods.pending.length > 1 && <p className="muted small">{me.mods.pending.length - 1} more waiting after this one.</p>}
    </Sheet>
  );
}

/** The mods already picked for one building, for its upgrade sheet. */
export function ModList({ building }: { building: ModBuilding }) {
  const { me } = useGame();
  if (!me) return null;
  const level = me.player.levels[building];
  const rows = [];
  for (let l = 2; l <= 8; l++) {
    const p = me.mods.picks.find((x) => x.building === building && x.level === l);
    rows.push(
      <li key={l} className={p ? 'picked' : l <= level ? 'waiting' : 'later'}>
        <span>Lv {l}</span>
        {p ? (
          <strong>{MODS[building][p.choice].name}</strong>
        ) : l <= level ? (
          <button type="button" className="link-btn" onClick={() => window.dispatchEvent(new Event('nodehold:mods'))}>
            Pick now
          </button>
        ) : (
          <span className="muted">Choose at level {l}: {MODS[building][0].name} or {MODS[building][1].name}</span>
        )}
      </li>,
    );
  }
  return (
    <div className="mod-list">
      <h3>Mods</h3>
      <ul>{rows}</ul>
    </div>
  );
}

/** Node power summary and a call to pick waiting mods. */
export function NodePower({ onPick }: { onPick: () => void }) {
  const { me } = useGame();
  if (!me) return null;
  const b = me.power;
  const pending = me.mods.pending.length;
  return (
    <div className="node-power">
      <h2 className="np-title">Bonuses</h2>
      <div className="np-row">
        <span>
          Attack <strong>+{b.attackPct.strike}% / +{b.attackPct.siege}% / +{b.attackPct.swarm}%</strong>
          <em className="muted small"> Sparks / Rams / Mites</em>
        </span>
        <span>Defense <strong>+{b.defensePct}%</strong></span>
        <span>Salvage <strong>+{b.salvagePct}%</strong></span>
        <span>Safe Core <strong>{me.player.vault.protectPct}%</strong></span>
      </div>
      <p className="muted small">From your node mods and the units in your squad.</p>
      {pending > 0 ? (
        <button type="button" className="btn primary wide mod-cta" onClick={onPick}>
          {pending === 1 ? 'A new mod is ready to pick' : `${pending} new mods are ready to pick`}
        </button>
      ) : (
        <p className="muted small">Upgrade Raid Camp, Walls or Turrets to unlock a mod choice at every level.</p>
      )}
    </div>
  );
}
