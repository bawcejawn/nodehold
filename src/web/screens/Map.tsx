import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, newIdempotencyKey, type MapBase, type MapResponse, type RaidResponse, type Stance } from '../api';
import { attackPower, defensePower, stancePct } from '../../game';
import { PowerPreview } from '../art';
import { Sheet } from '../chrome';
import { STANCE_LINES } from '../copy';
import { MIX_NAMES, STANCE_NAMES, localTime } from '../format';
import { useGame } from '../game';
import { RaidResult } from './RaidResult';

const SIZES = [18, 28, 40];

export function MapScreen() {
  const { refresh, say, me } = useGame();
  const [map, setMap] = useState<MapResponse | null>(null);
  const [zoom, setZoom] = useState(1);
  const [target, setTarget] = useState<MapBase | null>(null);
  const [result, setResult] = useState<RaidResponse['report'] | null>(null);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const centered = useRef(false);

  const load = useCallback(async () => {
    const m = await api<MapResponse>('GET', '/map');
    setMap(m);
    return m;
  }, []);

  useEffect(() => {
    load().catch((e: unknown) => say(e instanceof Error ? e.message : 'Could not load the map.'));
  }, [load, say]);

  const tile = SIZES[zoom] as number;

  // Center on the scout the first time, and after zooming.
  useEffect(() => {
    if (!map || !scroller.current) return;
    const el = scroller.current;
    el.scrollLeft = map.scout.x * tile - el.clientWidth / 2 + tile / 2;
    el.scrollTop = map.scout.y * tile - el.clientHeight / 2 + tile / 2;
    centered.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map?.sectorId, tile]);

  async function move(dir: 'n' | 's' | 'e' | 'w') {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api<{ scouted: string[] }>('POST', '/scout/move', { dir });
      await load();
      await refresh();
      if (res.scouted.length > 0) say(`Scouted ${res.scouted.length} base${res.scouted.length > 1 ? 's' : ''}. Intel lasts 6 hours.`);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not move.');
    } finally {
      setBusy(false);
    }
  }

  function tap(x: number, y: number) {
    if (!map) return;
    const base = map.bases.find((b) => b.x === x && b.y === y);
    const dx = x - map.scout.x;
    const dy = y - map.scout.y;
    if (base && !base.isYou && base.inRange) {
      setTarget(base);
      return;
    }
    if (Math.abs(dx) + Math.abs(dy) === 1) {
      if (map.scout.movesLeft <= 0) {
        say('Your scout is out of moves until the daily reset (midnight UTC).');
        return;
      }
      void move(dx === 1 ? 'e' : dx === -1 ? 'w' : dy === 1 ? 's' : 'n');
      return;
    }
    if (base?.isYou) {
      say('This is your home node.');
      return;
    }
    say('Move closer.');
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const dirs: Record<string, 'n' | 's' | 'e' | 'w'> = { ArrowUp: 'n', ArrowDown: 's', ArrowLeft: 'w', ArrowRight: 'e' };
    const d = dirs[e.key];
    if (d && e.target === e.currentTarget) {
      e.preventDefault();
      void move(d);
    }
  }

  if (!map || !me) return <p className="muted">Loading the map…</p>;

  const byTile = new Map(map.bases.map((b) => [`${b.x},${b.y}`, b]));
  const landmarkAt = new Map(map.landmarks.map((l) => [`${l.x},${l.y}`, l]));
  const cells = [];
  for (let y = 0; y < map.size; y++) {
    for (let x = 0; x < map.size; x++) {
      const b = byTile.get(`${x},${y}`);
      const l = landmarkAt.get(`${x},${y}`);
      const isScout = map.scout.x === x && map.scout.y === y;
      const adjacent = Math.abs(map.scout.x - x) + Math.abs(map.scout.y - y) === 1;
      const cls = ['cell'];
      if (b?.isYou) cls.push('home');
      else if (b) cls.push(b.shielded ? 'base shielded' : 'base');
      if (b?.inRange) cls.push('in-range');
      if (b?.revengeRaidId) cls.push('revenge');
      if (l) cls.push('landmark');
      if (adjacent && map.scout.movesLeft > 0) cls.push('step');
      let label = `Tile ${x}, ${y}`;
      if (b) label = b.isYou ? 'Your home node' : `${b.name}${b.shielded ? ', shielded' : ''}${b.inRange ? ', in range' : ''}${b.revengeRaidId ? ', Revenge available' : ''}`;
      if (l) label = `${l.name}, featured producer landmark`;
      if (isScout) label += ', your scout is here';
      cells.push(
        <button
          key={`${x},${y}`}
          type="button"
          className={cls.join(' ')}
          style={{ width: tile, height: tile }}
          onClick={() => tap(x, y)}
          aria-label={label}
          tabIndex={b || adjacent ? 0 : -1}
        >
          {b && <span className="node-mark" aria-hidden="true" />}
          {l && !b && <span className="landmark-mark" aria-hidden="true">★</span>}
          {isScout && <span className="scout-mark" aria-hidden="true" />}
        </button>,
      );
    }
  }

  return (
    <>
      <div className="map-head">
        <h1 className="screen-title">Sector {map.sectorId}</h1>
        <p className="muted">
          Scout moves left: <strong>{map.scout.movesLeft}</strong>/8 · Raid range: <strong>{map.range}</strong> · Raids left:{' '}
          <strong>{map.raidsLeft}</strong>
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
          <button type="button" className="btn small" onClick={() => setZoom((z) => Math.min(SIZES.length - 1, z + 1))} disabled={zoom === SIZES.length - 1} aria-label="Zoom in">+</button>
        </div>
      </div>
      <div
        className="map-scroll"
        ref={scroller}
        tabIndex={0}
        onKeyDown={onKey}
        aria-label="Sector map. Use the arrow keys to move your scout."
      >
        <div className="map-grid" style={{ gridTemplateColumns: `repeat(${map.size}, ${tile}px)` }}>
          {cells}
        </div>
      </div>
      <ul className="legend" aria-label="Map legend">
        <li><span className="lg home" /> You</li>
        <li><span className="lg scout" /> Scout</li>
        <li><span className="lg base" /> Neighbor</li>
        <li><span className="lg shielded" /> Shielded</li>
        <li><span className="lg landmark">★</span> Sponsor landmark</li>
        <li><span className="lg revenge" /> Revenge</li>
      </ul>
      <p className="muted small">Tap a tile next to your scout to move. Tap a base in range to raid it.</p>
      {target && (
        <RaidConfirm
          target={target}
          raidsLeft={map.raidsLeft}
          onClose={() => setTarget(null)}
          onDone={async (report) => {
            setTarget(null);
            setResult(report);
            await Promise.all([load(), refresh()]).catch(() => undefined);
          }}
        />
      )}
      {result && <RaidResult report={result} onClose={() => setResult(null)} />}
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
  onDone: (r: RaidResponse['report']) => Promise<void>;
}) {
  const { say, me } = useGame();
  const [stance, setStance] = useState<Stance | null>(null);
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
      await onDone(res.report);
    } catch (e) {
      say(e instanceof Error ? e.message : 'The raid could not be sent.');
      key.current = newIdempotencyKey();
      setBusy(false);
    }
  }

  const hint = stance && target.intel ? target.intel.hint.find((h) => h.stance === stance)?.strength : null;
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
                onClick={() => setStance(s)}
              >
                <strong>{STANCE_NAMES[s]}</strong>
                <span>{STANCE_LINES[s]}</span>
              </button>
            ))}
          </fieldset>
          {target.intel && me && (
            <PowerPreview
              defense={defensePower(target.intel.walls, target.intel.turrets)}
              rows={(['strike', 'siege', 'swarm'] as const).map((s) => {
                const mix = target.intel!.mix;
                return {
                  stance: s,
                  attack: attackPower(me.player.levels.raid_camp, stancePct(s, mix, revenge && Boolean(target.revengeRaidId))),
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
          <button type="button" className="btn primary wide" disabled={!stance || busy || raidsLeft <= 0} onClick={send}>
            {raidsLeft <= 0 ? 'No raids left today' : 'Send raid (uses 1 attempt)'}
          </button>
        </>
      )}
    </Sheet>
  );
}
