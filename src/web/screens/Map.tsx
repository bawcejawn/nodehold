import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, newIdempotencyKey, type MapBase, type MapResponse, type RaidResponse, type Stance } from '../api';
import { attackPower, boosted, defensePower, stancePct } from '../../game';
import { PowerPreview } from '../art';
import { Sheet } from '../chrome';
import { STANCE_LINES } from '../copy';
import { MIX_NAMES, STANCE_NAMES, localTime, n } from '../format';
import { useGame } from '../game';
import { IsoMap, type Tile, ZOOMS, nightLevel, walkPath } from '../iso';
import { RaidResult } from './RaidResult';

type Dir = 'n' | 's' | 'e' | 'w';

interface MoveResponse {
  scout: { x: number; y: number; movesLeft: number };
  newlyScouted: number;
  cache: { core: number; coreKept: number; pulse: number } | null;
}

function dirTo(a: Tile, b: Tile): Dir {
  if (b.x > a.x) return 'e';
  if (b.x < a.x) return 'w';
  return b.y > a.y ? 's' : 'n';
}

export function MapScreen() {
  const { refresh, say, me, serverNow } = useGame();
  const [map, setMap] = useState<MapResponse | null>(null);
  const [zoom, setZoom] = useState(1);
  const [target, setTarget] = useState<MapBase | null>(null);
  const [result, setResult] = useState<{ report: RaidResponse['report']; refunded: boolean } | null>(null);
  const [plan, setPlan] = useState<Tile[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const m = await api<MapResponse>('GET', '/map');
    setMap(m);
    return m;
  }, []);

  useEffect(() => {
    load().catch((e: unknown) => say(e instanceof Error ? e.message : 'Could not load the map.'));
  }, [load, say]);

  /** Walk a list of tiles one move at a time, so the scout glides across the map. */
  async function walk(tiles: Tile[]) {
    if (!map || busy || tiles.length === 0) return;
    setBusy(true);
    setPlan([]);
    let from: Tile = { x: map.scout.x, y: map.scout.y };
    let scouted = 0;
    let core = 0;
    let lost = 0;
    let pulse = 0;
    let caches = 0;
    try {
      for (const t of tiles) {
        const res = await api<MoveResponse>('POST', '/scout/move', { dir: dirTo(from, t) });
        from = t;
        scouted += res.newlyScouted;
        if (res.cache) {
          caches += 1;
          core += res.cache.coreKept;
          lost += res.cache.core - res.cache.coreKept;
          pulse += res.cache.pulse;
        }
        setMap((m) =>
          m
            ? {
                ...m,
                scout: res.scout,
                caches: m.caches.filter((c) => !(c.x === t.x && c.y === t.y)),
              }
            : m,
        );
      }
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not move.');
    } finally {
      await Promise.all([load(), refresh()]).catch(() => undefined);
      setBusy(false);
    }
    const bits: string[] = [];
    if (caches > 0) bits.push(`Picked up ${caches} signal cache${caches > 1 ? 's' : ''}: +${n(core)} Core, +${pulse} Pulse${lost > 0 ? ` (${n(lost)} Core lost, Vault full)` : ''}.`);
    if (scouted > 0) bits.push(`Scouted ${scouted} base${scouted > 1 ? 's' : ''}. Intel lasts 6 hours.`);
    if (bits.length > 0) say(bits.join(' '));
  }

  function planTo(dest: Tile, stopShort: boolean) {
    if (!map) return;
    let path = walkPath(map.scout.x, map.scout.y, dest.x, dest.y);
    if (stopShort) path = path.slice(0, -1);
    if (path.length === 0) return;
    if (path.length === 1 && !stopShort) {
      if (map.scout.movesLeft <= 0) say('Your scout is out of moves until the daily reset (midnight UTC).');
      else void walk(path);
      return;
    }
    setPlan(path);
  }

  function onTile(t: Tile) {
    if (!map || busy) return;
    const base = map.bases.find((b) => b.x === t.x && b.y === t.y);
    if (base) return onBase(base);
    if (t.x === map.scout.x && t.y === map.scout.y) {
      setPlan([]);
      return;
    }
    planTo(t, false);
  }

  function onBase(b: MapBase) {
    if (!map || busy) return;
    if (b.isYou) {
      say('This is your home node.');
      return;
    }
    if (b.inRange) {
      setPlan([]);
      setTarget(b);
      return;
    }
    planTo(b, true);
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const dirs: Record<string, Dir> = { ArrowUp: 'n', ArrowDown: 's', ArrowLeft: 'w', ArrowRight: 'e' };
    const d = dirs[e.key];
    if (d && e.target === e.currentTarget && map) {
      e.preventDefault();
      move(d);
    }
  }

  function move(d: Dir) {
    if (!map) return;
    const t = { x: map.scout.x + (d === 'e' ? 1 : d === 'w' ? -1 : 0), y: map.scout.y + (d === 's' ? 1 : d === 'n' ? -1 : 0) };
    if (t.x < 0 || t.y < 0 || t.x >= map.size || t.y >= map.size) {
      say('That is the edge of the sector.');
      return;
    }
    if (map.scout.movesLeft <= 0) {
      say('Your scout is out of moves until the daily reset (midnight UTC).');
      return;
    }
    void walk([t]);
  }

  if (!map || !me) return <p className="muted">Loading the map…</p>;

  const tooFar = plan.length > map.scout.movesLeft;
  return (
    <>
      <div className="map-head">
        <h1 className="screen-title">Sector {map.sectorId}</h1>
        <p className="muted">
          Scout moves left: <strong>{map.scout.movesLeft}</strong>/8 · Raid range: <strong>{map.range}</strong> · Raids left:{' '}
          <strong>{map.raidsLeft}</strong> · Caches: <strong>{map.caches.length}</strong>
        </p>
      </div>
      <div className="map-tools">
        <div className="dpad" role="group" aria-label="Move scout">
          <button type="button" className="btn small" onClick={() => move('n')} disabled={busy} aria-label="Move scout north">↑</button>
          <button type="button" className="btn small" onClick={() => move('w')} disabled={busy} aria-label="Move scout west">←</button>
          <button type="button" className="btn small" onClick={() => move('e')} disabled={busy} aria-label="Move scout east">→</button>
          <button type="button" className="btn small" onClick={() => move('s')} disabled={busy} aria-label="Move scout south">↓</button>
        </div>
        <div className="zoom" role="group" aria-label="Zoom">
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="Zoom out">−</button>
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in">+</button>
        </div>
      </div>
      <div className="iso-wrap">
        <IsoMap
          map={map}
          zoom={zoom}
          path={plan}
          caches={map.caches}
          night={nightLevel(me.resetAt - serverNow())}
          onTile={onTile}
          onBase={onBase}
          onKey={onKey}
        />
        {plan.length > 0 && (
          <div className="walk-bar" role="group" aria-label="Planned walk">
            <span>
              {tooFar
                ? `${plan.length} steps away. You have ${map.scout.movesLeft} moves left today.`
                : `Walk ${plan.length} tile${plan.length > 1 ? 's' : ''} (uses ${plan.length} of ${map.scout.movesLeft} moves)`}
            </span>
            <div className="row-buttons">
              <button type="button" className="btn small" onClick={() => setPlan([])}>
                Cancel
              </button>
              <button type="button" className="btn small primary" disabled={tooFar || busy} onClick={() => walk(plan)}>
                Walk
              </button>
            </div>
          </div>
        )}
      </div>
      <ul className="legend" aria-label="Map legend">
        <li><span className="lg home" /> You</li>
        <li><span className="lg scout" /> Scout</li>
        <li><span className="lg base" /> Neighbor</li>
        <li><span className="lg house" /> Outpost (computer)</li>
        <li><span className="lg in-range" /> In range</li>
        <li><span className="lg shielded" /> Shielded</li>
        <li><span className="lg revenge" /> Revenge</li>
        <li><span className="lg cache" /> Signal cache (+{n(map.cacheRewardCore)} Core)</li>
        <li><span className="lg landmark" /> Relay tower</li>
      </ul>
      <p className="muted small">
        Tap any tile to plan a walk, then tap Walk. Walking next to a base scouts it. Tap a base with a gold ring to raid it. Drag or
        swipe to look around.
      </p>
      {target && (
        <RaidConfirm
          target={target}
          raidsLeft={map.raidsLeft}
          onClose={() => setTarget(null)}
          onDone={async (report, refunded) => {
            setTarget(null);
            setResult({ report, refunded });
            await Promise.all([load(), refresh()]).catch(() => undefined);
          }}
        />
      )}
      {result && <RaidResult report={result.report} refunded={result.refunded} onClose={() => setResult(null)} />}
    </>
  );
}

function RaidConfirm({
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
              Last-known defense: <strong>{MIX_NAMES[target.intel.mix]}</strong> (Walls {target.intel.walls}, Turrets{' '}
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
