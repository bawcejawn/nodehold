// Isometric (2.5D) sector map, drawn as SVG on a flat 32x32 grid. Original art:
// a circuit-board world with node towers. The grid rules are unchanged; this is
// only a new way to draw it. Everything runs in the player's browser.
import { type KeyboardEvent, type PointerEvent, type ReactElement, useEffect, useMemo, useRef } from 'react';
import type { MapBase, MapResponse } from './api';

export const ZOOMS = [40, 60, 84];

export interface Tile {
  x: number;
  y: number;
}

export interface IsoMapProps {
  map: MapResponse;
  zoom: number;
  /** Tiles of a planned walk, drawn as a dotted path. */
  path: Tile[];
  /** Signal caches still on the map today. */
  caches: Tile[];
  /** 0 = bright day, 1 = deepest night. */
  night: number;
  onTile: (t: Tile) => void;
  onBase: (b: MapBase) => void;
  onKey: (e: KeyboardEvent<HTMLDivElement>) => void;
}

/** Small integer hash so decoration is the same on every visit. */
function hash(x: number, y: number, s: number): number {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export function IsoMap({ map, zoom, path, caches, night, onTile, onBase, onKey }: IsoMapProps) {
  const TW = ZOOMS[zoom] as number;
  const TH = TW / 2;
  const N = map.size;
  const PAD_TOP = TH * 4;
  const ox = (N * TW) / 2;
  const oy = PAD_TOP;
  const width = N * TW;
  const height = N * TH + PAD_TOP + TH;
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; sl: number; st: number; moved: boolean } | null>(null);

  const center = (x: number, y: number) => ({ cx: ox + ((x - y) * TW) / 2, cy: oy + ((x + y) * TH) / 2 + TH / 2 });
  const diamond = (x: number, y: number, s = 1) => {
    const { cx, cy } = center(x, y);
    const w = (TW / 2) * s;
    const h = (TH / 2) * s;
    return `M${cx} ${cy - h}L${cx + w} ${cy}L${cx} ${cy + h}L${cx - w} ${cy}Z`;
  };

  // Keep the scout in view: center on first load, after zooming, and when it nears an edge.
  const centeredFor = useRef<string>('');
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const { cx, cy } = center(map.scout.x, map.scout.y);
    const key = `${map.sectorId}:${zoom}`;
    const sx = cx - el.scrollLeft;
    const sy = cy - el.scrollTop;
    const nearEdge = sx < 60 || sy < 60 || sx > el.clientWidth - 60 || sy > el.clientHeight - 60;
    if (centeredFor.current !== key || nearEdge) {
      el.scrollTo({ left: cx - el.clientWidth / 2, top: cy - el.clientHeight / 2, behavior: centeredFor.current === key ? 'smooth' : 'auto' });
      centeredFor.current = key;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.sectorId, zoom, map.scout.x, map.scout.y]);

  const ground = useMemo(() => {
    const out = [];
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const h = hash(x, y, map.sectorId);
        const { cx, cy } = center(x, y);
        out.push(<path key={`g${x},${y}`} d={diamond(x, y)} className={`iso-tile${(x + y) % 2 ? ' alt' : ''}`} />);
        if (h % 7 === 0) {
          // a short circuit trace along one tile axis
          const dir = h % 2 === 0 ? 1 : -1;
          out.push(
            <path
              key={`t${x},${y}`}
              d={`M${cx - (TW / 4) * dir} ${cy - TH / 4}L${cx + (TW / 4) * dir} ${cy + TH / 4}`}
              className="iso-trace"
            />,
            <circle key={`p${x},${y}`} cx={cx + (TW / 4) * dir} cy={cy + TH / 4} r={TW / 22} className="iso-pad" />,
          );
        } else if (h % 29 === 3) {
          out.push(<path key={`c${x},${y}`} d={diamond(x, y, 0.42)} className="iso-chip" />);
        }
      }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [N, TW, map.sectorId]);

  const step = (x: number, y: number) =>
    map.scout.movesLeft > 0 && Math.abs(map.scout.x - x) + Math.abs(map.scout.y - y) === 1;
  const reach = (x: number, y: number) => Math.abs(map.scout.x - x) + Math.abs(map.scout.y - y) <= map.scout.movesLeft;

  // Objects drawn back to front (by x + y) so nearer things cover farther ones.
  type Obj = { depth: number; el: ReactElement };
  const objs: Obj[] = [];

  for (const l of map.landmarks) {
    const { cx, cy } = center(l.x, l.y);
    objs.push({
      depth: l.x + l.y,
      el: (
        <g key={`l${l.x},${l.y}`} className="iso-relay" role="img" aria-label={`${l.name}, a producer relay tower`}>
          <ellipse cx={cx} cy={cy} rx={TW * 0.32} ry={TH * 0.32} className="relay-ring" />
          <path d={`M${cx - TW * 0.08} ${cy}L${cx} ${cy - TH * 3.2}L${cx + TW * 0.08} ${cy}Z`} className="relay-mast" />
          <circle cx={cx} cy={cy - TH * 3.2} r={TW * 0.07} className="relay-light" />
          {zoom > 0 && (
            <text x={cx} y={cy + TH * 0.9} textAnchor="middle" className="iso-label landmark">
              {l.name}
            </text>
          )}
        </g>
      ),
    });
  }

  for (const c of caches) {
    const { cx, cy } = center(c.x, c.y);
    objs.push({
      depth: c.x + c.y,
      el: (
        <g key={`k${c.x},${c.y}`} className="iso-cache" aria-hidden="true">
          <ellipse cx={cx} cy={cy} rx={TW * 0.16} ry={TH * 0.16} className="cache-shadow" />
          <path
            className="cache-gem"
            d={`M${cx} ${cy - TH * 1.1}L${cx + TW * 0.11} ${cy - TH * 0.7}L${cx} ${cy - TH * 0.3}L${cx - TW * 0.11} ${cy - TH * 0.7}Z`}
          />
        </g>
      ),
    });
  }

  for (const b of map.bases) {
    const { cx, cy } = center(b.x, b.y);
    const lvl = b.isYou ? 3 : (b.intel?.nodeCore ?? 2);
    const h = TH * (0.7 + 0.28 * lvl);
    const w = TW * 0.3;
    const d = TH * 0.3;
    const kind = b.isYou ? 'you' : b.house ? 'house' : 'player';
    const label = b.isYou
      ? 'Your home node'
      : `${b.name}${b.shielded ? ', shielded' : ''}${b.inRange ? ', in range: tap to raid' : ''}${b.revengeRaidId ? ', Revenge available' : ''}${b.intel ? `, last seen Walls ${b.intel.walls} Turrets ${b.intel.turrets}` : ', not scouted'}`;
    objs.push({
      depth: b.x + b.y + 0.5,
      el: (
        <g
          key={`b${b.id}`}
          className={`iso-base ${kind}${b.inRange ? ' in-range' : ''}${b.revengeRaidId ? ' revenge' : ''}${b.shielded ? ' shielded' : ''}`}
          role="button"
          tabIndex={b.isYou || b.inRange ? 0 : -1}
          aria-label={label}
          onClick={(e) => {
            e.stopPropagation();
            if (drag.current?.moved) return;
            onBase(b);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onBase(b);
            }
          }}
        >
          {(b.inRange || b.revengeRaidId) && <ellipse cx={cx} cy={cy} rx={TW * 0.46} ry={TH * 0.46} className="base-ring" />}
          <path d={`M${cx - w} ${cy}L${cx} ${cy + d}L${cx} ${cy + d - h}L${cx - w} ${cy - h}Z`} className="face-l" />
          <path d={`M${cx + w} ${cy}L${cx} ${cy + d}L${cx} ${cy + d - h}L${cx + w} ${cy - h}Z`} className="face-r" />
          <path d={`M${cx} ${cy - h - d}L${cx + w} ${cy - h}L${cx} ${cy - h + d}L${cx - w} ${cy - h}Z`} className="face-t" />
          <circle cx={cx} cy={cy - h} r={TW * 0.06} className="base-core" />
          {b.shielded && <ellipse cx={cx} cy={cy - h * 0.45} rx={TW * 0.42} ry={h * 0.85} className="base-dome" />}
          {(zoom > 0 || b.isYou) && (
            <text x={cx} y={cy + TH * 0.85} textAnchor="middle" className={`iso-label${b.isYou ? ' you' : ''}`}>
              {b.isYou ? 'You' : b.name}
            </text>
          )}
        </g>
      ),
    });
  }

  const scoutC = center(map.scout.x, map.scout.y);
  objs.push({
    depth: map.scout.x + map.scout.y + 0.9,
    el: (
      <g key="scout" className="iso-scout" style={{ transform: `translate(${scoutC.cx}px, ${scoutC.cy}px)` }} aria-hidden="true">
        <ellipse cx={0} cy={0} rx={TW * 0.14} ry={TH * 0.14} className="scout-shadow" />
        <g className="scout-bob">
          <path d={`M0 ${-TH * 1.25}L${TW * 0.13} ${-TH * 0.95}L0 ${-TH * 0.65}L${-TW * 0.13} ${-TH * 0.95}Z`} className="scout-body" />
          <circle cx={0} cy={-TH * 0.95} r={TW * 0.035} className="scout-eye" />
        </g>
      </g>
    ),
  });
  objs.sort((a, b) => a.depth - b.depth);

  const pathD =
    path.length > 0
      ? `M${scoutC.cx} ${scoutC.cy}` + path.map((t) => `L${center(t.x, t.y).cx} ${center(t.x, t.y).cy}`).join('')
      : '';

  function tileAt(clientX: number, clientY: number, svg: SVGSVGElement): Tile | null {
    const r = svg.getBoundingClientRect();
    const a = (clientX - r.left - ox) / (TW / 2);
    const b = (clientY - r.top - oy) / (TH / 2);
    const x = Math.floor((a + b) / 2);
    const y = Math.floor((b - a) / 2);
    if (x < 0 || y < 0 || x >= N || y >= N) return null;
    return { x, y };
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || !scroller.current) return;
    drag.current = { x: e.clientX, y: e.clientY, sl: scroller.current.scrollLeft, st: scroller.current.scrollTop, moved: false };
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || !scroller.current) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    d.moved = true;
    scroller.current.scrollLeft = d.sl - dx;
    scroller.current.scrollTop = d.st - dy;
  }
  function onPointerUp() {
    // Let the click handler see `moved`, then clear.
    window.setTimeout(() => (drag.current = null), 0);
  }

  return (
    <div
      className={`iso-scroll${drag.current?.moved ? ' dragging' : ''}`}
      ref={scroller}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
      aria-label="Sector map. Use the arrow keys to move your scout, or Tab to a base."
    >
      <svg
        width={width}
        height={height}
        className="iso-map"
        onClick={(e) => {
          if (drag.current?.moved) return;
          const t = tileAt(e.clientX, e.clientY, e.currentTarget);
          if (t) onTile(t);
        }}
      >
        <defs>
          <radialGradient id="iso-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#46d6b0" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#46d6b0" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g className="iso-ground">{ground}</g>
        <g className="iso-marks" aria-hidden="true">
          {Array.from({ length: N * N }, (_, i) => {
            const x = i % N;
            const y = Math.floor(i / N);
            if (step(x, y)) return <path key={`s${i}`} d={diamond(x, y, 0.92)} className="iso-step" />;
            if (reach(x, y) && !(x === map.scout.x && y === map.scout.y))
              return <circle key={`r${i}`} cx={center(x, y).cx} cy={center(x, y).cy} r={TW / 28} className="iso-reach" />;
            return null;
          })}
          <ellipse cx={scoutC.cx} cy={scoutC.cy} rx={TW * (map.range + 0.5)} ry={TH * (map.range + 0.5)} className="iso-range" />
          {pathD && <path d={pathD} className="iso-path" />}
        </g>
        <g className="iso-objects">{objs.map((o) => o.el)}</g>
        <rect width={width} height={height} className="iso-night" style={{ opacity: 0.45 * night }} pointerEvents="none" />
      </svg>
    </div>
  );
}

/** A four-direction path from (sx, sy) to (tx, ty): across first, then down. */
export function walkPath(sx: number, sy: number, tx: number, ty: number): Tile[] {
  const out: Tile[] = [];
  let x = sx;
  let y = sy;
  while (x !== tx) {
    x += tx > x ? 1 : -1;
    out.push({ x, y });
  }
  while (y !== ty) {
    y += ty > y ? 1 : -1;
    out.push({ x, y });
  }
  return out;
}

/** How dark the map is, from the time left until the daily reset (midnight UTC). */
export function nightLevel(msUntilReset: number): number {
  const h = msUntilReset / 3_600_000; // 24 at the start of the window, 0 at the reset
  // Darkest in the last 3 hours and first 2 hours of a window, brightest mid-window.
  const dist = Math.min(Math.abs(h - 0), Math.abs(24 - h));
  return Math.max(0, Math.min(1, 1 - (dist - 2) / 6));
}
