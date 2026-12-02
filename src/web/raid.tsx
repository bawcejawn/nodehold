// The raid sheet: pick a stance, compare your attack with their defense per stance, send the raid.
import { useRef, useState } from 'react';
import { api, newIdempotencyKey, type MapBase, type RaidResponse, type Stance } from './api';
import { WANTED_SIGNAL_POINTS, attackPower, boosted, defensePower, stancePct } from '../game';
import { PowerPreview } from './art';
import { Sheet } from './chrome';
import { STANCE_LINES } from './copy';
import { MIX_NAMES, STANCE_NAMES, localTime } from './format';
import { useGame } from './game';

export function RaidConfirm({
  target,
  raidsLeft,
  onClose,
  onDone,
}: {
  target: MapBase;
  raidsLeft: number;
  onClose: () => void;
  onDone: (r: RaidResponse['report'], refunded: boolean) => Promise<void>;
}) {
  const { say, me } = useGame();
  const [stance, setStance] = useState<Stance | null>(null);
  const [confirmLoss, setConfirmLoss] = useState(false);
  const [revenge, setRevenge] = useState(Boolean(target.revengeRaidId));
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());

  async function send() {
    if (!stance) return;
    setBusy(true);
    try {
      const res = await api<RaidResponse>('POST', '/raids', {
        defenderId: target.id,
        stance,
        revengeRaidId: revenge && target.revengeRaidId ? target.revengeRaidId : undefined,
        idempotencyKey: key.current,
      });
      if (res.bounty && res.bounty > 0) say(`Wanted bounty claimed! +${res.bounty} Core and +${WANTED_SIGNAL_POINTS} Signal Rating this week.`);
      await onDone(res.report, Boolean(res.refunded));
    } catch (e) {
      say(e instanceof Error ? e.message : 'The raid could not be sent.');
      key.current = newIdempotencyKey();
      setBusy(false);
    }
  }

  const hint = stance && target.intel ? target.intel.hint.find((h) => h.stance === stance)?.strength : null;
  const withRevenge = revenge && Boolean(target.revengeRaidId);
  const sureLoss =
    stance !== null &&
    target.intel !== null &&
    me !== null &&
    boosted(attackPower(me.player.levels.raid_camp, stancePct(stance, target.intel.mix, withRevenge)), me.power.attackPct[stance]) <=
      boosted(defensePower(target.intel.walls, target.intel.turrets), target.intel.defenseBonusPct + target.intel.layoutPct[stance]);
  const rookie = Boolean(me?.rookieUntil) && target.house;
  return (
    <Sheet title={`Raid ${target.name}`} onClose={onClose}>
      {target.shielded && target.shieldEndsAt ? (
        <p className="note warn">This node is shielded until {localTime(target.shieldEndsAt)}.</p>
      ) : (
        <>
          {target.intel ? (
            <p>
              Their defense: <strong>{MIX_NAMES[target.intel.mix]}</strong> (Walls {target.intel.walls}, Turrets{' '}
              {target.intel.turrets}, Node Core {target.intel.nodeCore}). Stockpile looks {target.intel.stockpile}.
            </p>
          ) : (
            <p className="note">Scout this base first: move your scout onto or next to it to see its defense mix.</p>
          )}
          <fieldset className="stances">
            <legend>Pick a stance</legend>
            {(['strike', 'siege', 'swarm'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`btn stance${stance === s ? ' selected' : ''}`}
                aria-pressed={stance === s}
                onClick={() => {
                  setStance(s);
                  setConfirmLoss(false);
                }}
              >
                <strong>{STANCE_NAMES[s]}</strong>
                <span>{STANCE_LINES[s]}</span>
              </button>
            ))}
          </fieldset>
          {target.intel && me && (
            <PowerPreview
              defense={boosted(defensePower(target.intel.walls, target.intel.turrets), target.intel.defenseBonusPct)}
              rows={(['strike', 'siege', 'swarm'] as const).map((s) => {
                const mix = target.intel!.mix;
                return {
                  stance: s,
                  attack: boosted(attackPower(me.player.levels.raid_camp, stancePct(s, mix, withRevenge)), me.power.attackPct[s]),
                  defense: boosted(defensePower(target.intel!.walls, target.intel!.turrets), target.intel!.defenseBonusPct + target.intel!.layoutPct[s]),
                  best: stancePct(s, mix) >= 115,
                };
              })}
            />
          )}
          {hint && <p>Your camp looks {hint === 'even' ? 'even with' : `${hint} than`} their last-known defense.</p>}
          {hint === 'weaker' && <p className="muted small">A tie or weaker attack is held off. Upgrade your Raid Camp to win more raids.</p>}
          {target.revengeRaidId && (
            <label className="check">
              <input type="checkbox" checked={revenge} onChange={(e) => setRevenge(e.target.checked)} /> Use Revenge (+10% stance bonus,
              once)
            </label>
          )}
          {sureLoss && (
            <p className="note warn">
              Your attack with this stance is not higher than their last-known defense, so this raid will fail
              {rookie ? '. As a new player you get the attempt back when you lose to an outpost.' : ' and use an attempt.'} Try another
              stance, or upgrade your Raid Camp first.
            </p>
          )}
          {!target.intel && <p className="note warn">You have not scouted this base, so you cannot see if you will win.</p>}
          <button
            type="button"
            className="btn primary wide"
            disabled={!stance || busy || raidsLeft <= 0}
            onClick={() => {
              if (sureLoss && !confirmLoss) {
                setConfirmLoss(true);
                return;
              }
              void send();
            }}
          >
            {raidsLeft <= 0 ? 'No raids left today' : sureLoss && confirmLoss ? 'Send anyway' : sureLoss ? 'Send raid (likely to fail)' : 'Send raid (uses 1 attempt)'}
          </button>
        </>
      )}
    </Sheet>
  );
}
