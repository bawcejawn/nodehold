// The raid sheet: see their base, drop your troops around it, then attack. The battle plays out on its own.
import { useEffect, useRef, useState } from 'react';
import { api, newIdempotencyKey, type MapBase, type RaidResponse } from './api';
import { type BattleSetup, type Drop, TROOP_INFO, TROOP_KINDS, type TroopKind, WANTED_SIGNAL_POINTS, autoDrops } from '../game';
import { Sheet } from './chrome';
import { localTime } from './format';
import { useGame } from './game';
import { PlanBoard, SQUAD, TroopPicker } from './battle';
import { play } from './sfx';

export type RaidBattle = { setup: BattleSetup; drops: Drop[] } | null;

export function RaidConfirm({
  target,
  raidsLeft,
  onClose,
  onDone,
}: {
  target: MapBase;
  raidsLeft: number;
  onClose: () => void;
  onDone: (r: RaidResponse['report'], refunded: boolean, battle: RaidBattle) => Promise<void>;
}) {
  const { say, me } = useGame();
  const [revenge, setRevenge] = useState(Boolean(target.revengeRaidId));
  const [setup, setSetup] = useState<BattleSetup | null>(null);
  const [drops, setDrops] = useState<Drop[]>([]);
  const [pick, setPick] = useState<TroopKind>('siege');
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());

  useEffect(() => {
    let live = true;
    api<{ setup: BattleSetup }>('GET', `/raids/plan/${target.id}${revenge && target.revengeRaidId ? '?revenge=1' : ''}`)
      .then((r) => live && setSetup(r.setup))
      .catch((e) => say(e instanceof Error ? e.message : 'Could not load their base.'));
    return () => {
      live = false;
    };
  }, [target.id, target.revengeRaidId, revenge, say]);

  const left = (k: TroopKind) => (setup ? setup.army[k].count - drops.filter((d) => d.kind === k).reduce((s, d) => s + d.n, 0) : 0);

  function drop(x: number, y: number) {
    if (!setup) return;
    let k = pick;
    if (left(k) <= 0) {
      const other = TROOP_KINDS.find((t) => left(t) > 0);
      if (!other) {
        say('Every troop is placed. Tap Attack!');
        return;
      }
      k = other;
      setPick(other);
    }
    setDrops((list) => [...list, { kind: k, x, y, n: Math.min(SQUAD[k], left(k)) }]);
    play('tap');
  }

  async function send() {
    if (!drops.length) return;
    setBusy(true);
    try {
      const res = await api<RaidResponse & { battle: RaidBattle }>('POST', '/raids', {
        defenderId: target.id,
        drops,
        revengeRaidId: revenge && target.revengeRaidId ? target.revengeRaidId : undefined,
        idempotencyKey: key.current,
      });
      if (res.bounty && res.bounty > 0) say(`Wanted bounty claimed! +${res.bounty} Core and +${WANTED_SIGNAL_POINTS} Signal Rating this week.`);
      window.dispatchEvent(new Event('nodehold:army'));
      await onDone(res.report, Boolean(res.refunded), res.battle ?? null);
    } catch (e) {
      say(e instanceof Error ? e.message : 'The raid could not be sent.');
      key.current = newIdempotencyKey();
      setBusy(false);
    }
  }

  const rookie = Boolean(me?.rookieUntil) && target.house;
  const firstTime = (() => {
    try {
      return localStorage.getItem('nodehold.firstAttack') !== '1';
    } catch {
      return true;
    }
  })();
  const placed = drops.reduce((s, d) => s + d.n, 0);
  return (
    <Sheet title={`Attack ${target.name}`} onClose={onClose}>
      {target.shielded && target.shieldEndsAt ? (
        <p className="note warn">This node is shielded until {localTime(target.shieldEndsAt)}.</p>
      ) : !setup ? (
        <p className="muted">Loading their base…</p>
      ) : (
        <>
          <p className="small">
            Pick a troop, then tap the edge around their base to drop a squad. Take half the base for ★, the Core for ★, everything for ★.
          </p>
          {TROOP_KINDS.every((k) => setup.army[k].count === 0) && (
            <p className="note warn">Your army is empty. Train troops in the Army Camp on your Base.</p>
          )}
          {firstTime && (
            <ol className="attack-guide" aria-label="How to attack">
              <li className={drops.length === 0 ? 'now' : 'done'}>1. Tap a glowing square around their base to drop {TROOP_INFO[pick].name}.</li>
              <li className={drops.length > 0 && TROOP_KINDS.some((k) => left(k) > 0) ? 'now' : drops.length > 0 ? 'done' : ''}>
                2. Pick the other troops above and drop them too. Different sides work well.
              </li>
              <li className={drops.length > 0 && TROOP_KINDS.every((k) => left(k) <= 0) ? 'now' : ''}>3. Tap Attack! and watch them fight.</li>
            </ol>
          )}
          <TroopPicker setup={setup} drops={drops} pick={pick} onPick={setPick} />
          <p className="muted small">{TROOP_INFO[pick].text} Turrets reach 3 tiles.</p>
          <PlanBoard setup={setup} drops={drops} onDrop={drop} />
          <div className="plan-tools">
            <button type="button" className="btn ghost" disabled={!drops.length} onClick={() => setDrops((l) => l.slice(0, -1))}>
              Undo
            </button>
            <button type="button" className="btn ghost" disabled={!drops.length} onClick={() => setDrops([])}>
              Clear
            </button>
            <button type="button" className="btn ghost" onClick={() => setDrops(autoDrops(setup, 'strike'))}>
              Quick plan
            </button>
          </div>
          {target.revengeRaidId && (
            <label className="check">
              <input type="checkbox" checked={revenge} onChange={(e) => setRevenge(e.target.checked)} /> Use Revenge (+10% troop power, once)
            </label>
          )}
          {rookie && <p className="muted small">New player: if you get no stars on an outpost, you get the attempt back.</p>}
          <button type="button" className="btn primary wide" disabled={!placed || busy || raidsLeft <= 0} onClick={() => void send()}>
            {raidsLeft <= 0 ? 'No raids left today' : placed ? `Attack! (${placed} troops, uses 1 attempt)` : 'Drop some troops first'}
          </button>
        </>
      )}
    </Sheet>
  );
}
