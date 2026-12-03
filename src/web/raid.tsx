// The raid sheet: see their base, drop your troops around it, then attack. The battle plays out on its own.
import { useEffect, useRef, useState } from 'react';
import { api, newIdempotencyKey, type MapBase, type RaidResponse } from './api';
import { type BattleSetup, type Boost, type Drop, TROOP_KINDS, WANTED_SIGNAL_POINTS, countOf } from '../game';
import { Sheet } from './chrome';
import { localTime } from './format';
import { useGame } from './game';
import { LiveBattle } from './battle';

/** Why a lost raid did not use the attempt: rookie retry, or today's second chance. */
export type Refund = 'rookie' | 'second' | null;

export type RaidBattle = { setup: BattleSetup; drops: Drop[]; boosts?: Boost[]; endAt?: number } | null;

export function RaidConfirm({
  target,
  raidsLeft,
  onClose,
  onDone,
}: {
  target: MapBase;
  raidsLeft: number;
  onClose: () => void;
  onDone: (r: RaidResponse['report'], refunded: Refund, battle: RaidBattle) => Promise<void>;
}) {
  const { say, me, go } = useGame();
  const [revenge, setRevenge] = useState(Boolean(target.revengeRaidId));
  const [setup, setSetup] = useState<BattleSetup | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());
  const control = useRef<{ started: boolean; end: () => void } | null>(null);

  useEffect(() => {
    let live = true;
    api<{ setup: BattleSetup }>('GET', `/raids/plan/${target.id}${revenge && target.revengeRaidId ? '?revenge=1' : ''}`)
      .then((r) => live && setSetup(r.setup))
      .catch((e) => say(e instanceof Error ? e.message : 'Could not load their base.'));
    return () => {
      live = false;
    };
  }, [target.id, target.revengeRaidId, revenge, say]);

  async function send(drops: Drop[], boosts: Boost[], endAt: number) {
    setBusy(true);
    try {
      const res = await api<RaidResponse & { battle: RaidBattle }>('POST', '/raids', {
        defenderId: target.id,
        drops,
        boosts,
        endAt,
        revengeRaidId: revenge && target.revengeRaidId ? target.revengeRaidId : undefined,
        idempotencyKey: key.current,
      });
      if (res.bounty && res.bounty > 0) say(`Wanted bounty claimed! +${res.bounty} Core and +${WANTED_SIGNAL_POINTS} Signal Rating this week.`);
      window.dispatchEvent(new Event('nodehold:army'));
      await onDone(res.report, res.refunded ? 'rookie' : res.secondChance ? 'second' : null, res.battle ?? null);
    } catch (e) {
      say(e instanceof Error ? e.message : 'The raid could not be sent.');
      key.current = newIdempotencyKey();
      setBusy(false);
      onClose();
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
  const empty = setup ? TROOP_KINDS.every((k) => countOf(setup, k) === 0) : false;
  return (
    <Sheet
      title={`Attack ${target.name}`}
      onClose={() => {
        if (control.current?.started) control.current.end();
        else onClose();
      }}
    >
      {target.shielded && target.shieldEndsAt ? (
        <p className="note warn">This node is shielded until {localTime(target.shieldEndsAt)}.</p>
      ) : raidsLeft <= 0 ? (
        <p className="note warn">No raids left today. They come back at the daily reset.</p>
      ) : !setup ? (
        <p className="muted">Loading their base…</p>
      ) : empty ? (
        <>
          <p className="note warn">Your army is empty. Troops you drop in a raid are used up. Train new ones in the Raid Camp card on your Base: they are ready in seconds.</p>
          <button
            type="button"
            className="btn primary wide"
            onClick={() => {
              onClose();
              go('base');
              window.setTimeout(() => document.getElementById('army')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
            }}
          >
            Train troops
          </button>
        </>
      ) : (
        <>
          {target.revengeRaidId && (
            <label className="check">
              <input type="checkbox" checked={revenge} onChange={(e) => setRevenge(e.target.checked)} /> Use Revenge (+10% troop power, once)
            </label>
          )}
          {rookie && <p className="muted small">New player: if you get no stars on an outpost, you get the attempt back.</p>}
          <LiveBattle key={`${revenge}`} setup={setup} busy={busy} control={control} onFinish={(d, b, at) => void send(d, b, at)} />
          {busy && <p className="muted small">Checking the result…</p>}
          {firstTime && (
            <ol className="attack-guide" aria-label="How to attack">
              <li className="now">1. Pick a troop below, then tap a glowing square around their base. The battle starts right away.</li>
              <li className="now">2. Keep dropping squads while it runs. Sparks hit anything, Rams go for turrets, Mites slip over walls.</li>
              <li className="now">3. Fire ⚡ Surge on your troops and ✺ EMP on turrets. Half the base is ★, the Core is ★, everything is ★.</li>
            </ol>
          )}

        </>
      )}
    </Sheet>
  );
}
