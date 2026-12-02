// Your base as a place: a top-down view you watch grow.
// The Node Core sits in the middle, your Walls and Turrets stand where your layout puts them,
// and the other buildings hold the corners. Each building changes look as it levels up.
// The same scene plays back raids on your base (defense replays).
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { BASE_LANES, FIELD, LAYOUT_CENTER, type Layout, type ReplayScript, type Stance, buildReplay, unitDistance, wallIndex } from '../game';
import type { BuildingType } from './api';
import { n } from './format';
import { fx } from './fx';
import { play } from './sfx';

const N = 11; // tiles across
const S = 32; // tile size
const W = N * S;
const C = W / 2; // centre in px
const OFF = (N - 7) / 2; // layout grid offset in tiles

/** Corner spots for the buildings that are not the core. */
const CORNERS: Record<Exclude<BuildingType, 'node_core'>, { x: number; y: number }> = {
  raid_camp: { x: 0, y: 0 },
  walls: { x: 3, y: 0 },
  turrets: { x: 6, y: 0 },
  pulse_beacon: { x: 9, y: 0 },
  generator: { x: 0, y: 9 },
  vault: { x: 9, y: 9 },
};

const tier = (level: number) => (level >= 6 ? 3 : level >= 3 ? 2 : 1);

/** Centre of a layout cell in scene pixels. */
function cellPx(c: { x: number; y: number }) {
  return { x: (c.x + OFF) * S + S / 2, y: (c.y + OFF) * S + S / 2 };
}

function angleOf(c: { x: number; y: number }) {
  return Math.atan2(c.y - LAYOUT_CENTER, c.x - LAYOUT_CENTER);
}

/** Replay distance (FIELD units) to scene pixels from the centre. */
const scale = (d: number) => (d / FIELD.spawn) * (C - 6);
const at = (angle: number, d: number) => ({ x: C + Math.cos(angle) * scale(d), y: C + Math.sin(angle) * scale(d) });

/** Ground shadow and a raised plinth every corner building stands on. */
function Plinth() {
  return (
    <>
      <ellipse cx="32" cy="56" rx="26" ry="5" className="bs-shadow" />
      <path d="M6 46h52v6a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" className="bs-plinth-front" />
      <rect x="6" y="40" width="52" height="8" rx="3" className="bs-plinth-top" />
    </>
  );
}

function Building({ type, level }: { type: BuildingType; level: number }): ReactElement {
  const t = tier(level);
  switch (type) {
    case 'generator':
      return (
        <g className={`bs-gen t${t}`}>
          <Plinth />
          <rect x="10" y="22" width="44" height="22" rx="4" fill="url(#bs-g-metal)" className="bs-edge" />
          <rect x="10" y="38" width="44" height="6" rx="2" className="bs-face-dark" />
          {[0, 1, 2].map((i) => (
            <rect key={i} x={16 + i * 12} y="30" width="7" height="4" rx="1" className="bs-window" />
          ))}
          {Array.from({ length: t + 1 }, (_, i) => {
            const x = 14 + i * (36 / (t + 1));
            const h = 10 + t * 3;
            return (
              <g key={i}>
                <rect x={x} y={22 - h} width="9" height={h} rx="2" fill="url(#bs-g-gold)" className="bs-edge" />
                <ellipse cx={x + 4.5} cy={22 - h} rx="4.5" ry="1.8" className="bs-coil-top" />
                <path d={`M${x + 2} ${22 - h + 4}h5M${x + 2} ${22 - h + 8}h5`} className="bs-coil-line" />
              </g>
            );
          })}
          <path d="M34 25l-7 9h6l-3 8 8-10h-6z" className="bs-bolt" />
          {t === 3 && <circle cx="32" cy="30" r="27" className="bs-aura" />}
        </g>
      );
    case 'vault':
      return (
        <g className={`bs-vault t${t}`}>
          <Plinth />
          <rect x="10" y="12" width="44" height="32" rx="4" fill="url(#bs-g-metal)" className="bs-edge" />
          <rect x="10" y="38" width="44" height="6" rx="2" className="bs-face-dark" />
          {t >= 2 && <rect x="10" y="16" width="44" height="3" fill="url(#bs-g-gold)" />}
          {t >= 3 && <rect x="10" y="33" width="44" height="3" fill="url(#bs-g-gold)" />}
          <circle cx="32" cy="27" r={7 + t * 2} className="bs-door" />
          <circle cx="32" cy="27" r={4 + t} className="bs-door-inner" />
          {Array.from({ length: 6 }, (_, i) => {
            const a = (i / 6) * Math.PI * 2;
            const r = 7 + t * 2 - 2.5;
            return <circle key={i} cx={32 + Math.cos(a) * r} cy={27 + Math.sin(a) * r} r="1.1" className="bs-rivet" />;
          })}
          <path d="M32 22v10M27 27h10" className="bs-door-spoke" />
        </g>
      );
    case 'raid_camp':
      return (
        <g className={`bs-camp t${t}`}>
          <Plinth />
          <path d="M8 44V30a24 18 0 0 1 48 0v14z" fill="url(#bs-g-orange)" className="bs-edge" />
          <path d="M14 44V32a18 13 0 0 1 36 0" className="bs-rib" />
          <path d="M23 44V34a9 7 0 0 1 18 0v10z" className="bs-door-dark" />
          <path d="M25 44h14" className="bs-hazard" />
          {Array.from({ length: t }, (_, i) => {
            const x = 14 + i * 16;
            const y = 6 + (i % 2) * 3;
            return (
              <g key={i} className="bs-drone-g" style={{ animationDelay: `${i * 0.3}s` }}>
                <ellipse cx={x + 4} cy={y + 14} rx="4" ry="1.2" className="bs-drone-shadow" />
                <path d={`M${x} ${y}l8 3-8 3-2-3z`} className="bs-drone" />
              </g>
            );
          })}
        </g>
      );
    case 'pulse_beacon':
      return (
        <g className={`bs-beacon t${t}`}>
          <Plinth />
          <path d={`M22 44L28 ${28 - t * 5}h8l6 ${16 + t * 5}z`} fill="url(#bs-g-metal)" className="bs-edge" />
          <path d={`M32 ${28 - t * 5}V44`} className="bs-rib" />
          {Array.from({ length: t + 1 }, (_, i) => (
            <path key={i} d={`M${25 + i * 1.5} ${40 - i * 7}h${14 - i * 3}`} className="bs-coil-line" />
          ))}
          <circle cx="32" cy={24 - t * 5} r={4 + t} fill="url(#bs-g-purple)" className="bs-pulse" />
          {Array.from({ length: t }, (_, i) => (
            <circle key={i} cx="32" cy={24 - t * 5} r={10 + i * 6} className="bs-ring" style={{ animationDelay: `${i * 0.4}s` }} />
          ))}
        </g>
      );
    case 'walls':
      return (
        <g className={`bs-wallshop t${t}`}>
          <Plinth />
          {Array.from({ length: 2 + t }, (_, i) => {
            const w = 44 / (2 + t) - 2;
            const x = 10 + i * (44 / (2 + t));
            const top = 22 - t * 3;
            return (
              <g key={i}>
                <rect x={x} y={top} width={w} height={44 - top} rx="2" fill="url(#bs-g-blue)" className="bs-edge" />
                <rect x={x} y={top} width={w} height="4" rx="2" className="bs-block-top" />
                <path d={`M${x + 2} ${top + 10}h${w - 4}M${x + 2} ${top + 16}h${w - 4}`} className="bs-pins" />
              </g>
            );
          })}
        </g>
      );
    case 'turrets':
      return (
        <g className={`bs-turretshop t${t}`}>
          <Plinth />
          <ellipse cx="32" cy="38" rx={16 + t * 2} ry="7" className="bs-face-dark" />
          <ellipse cx="32" cy="35" rx={16 + t * 2} ry="7" fill="url(#bs-g-orange)" className="bs-edge" />
          {Array.from({ length: t }, (_, i) => {
            const a = -Math.PI / 2 + (i - (t - 1) / 2) * 0.45;
            return <path key={i} d={`M32 28l${Math.cos(a) * 22} ${Math.sin(a) * 18}`} className="bs-barrel" />;
          })}
          <path d="M20 31a12 10 0 0 1 24 0z" fill="url(#bs-g-metal)" className="bs-edge" />
          <circle cx="32" cy="26" r="3.5" className="bs-turret-eye" />
        </g>
      );
    default:
      return <g />;
  }
}

export interface BaseSceneProps {
  levels: Record<BuildingType, number>;
  layout: Layout;
  /** Buildings you can afford to upgrade now (they glow). */
  ready?: ReadonlySet<BuildingType>;
  onBuilding?: (type: BuildingType) => void;
  /** Extra content drawn over a building (for example the Collect bubble). */
  overlay?: Partial<Record<BuildingType, ReactElement>>;
  /** Play back a raid on this base. */
  replay?: { attack: number; defense: number; stance: Stance; breached: boolean; seed: string };
  onReplayEnd?: () => void;
}

export function BaseScene(p: BaseSceneProps) {
  const r = p.replay;
  const script = useMemo<ReplayScript | null>(
    () =>
      r
        ? buildReplay({ attack: r.attack, defense: r.defense, stance: r.stance, breached: r.breached, seed: r.seed, lane: BASE_LANES[r.stance] })
        : null,
    // Rebuild only when the raid itself changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [r?.attack, r?.defense, r?.stance, r?.breached, r?.seed],
  );
  const [t, setT] = useState(0);
  const heard = useRef({ shot: -1, walls: new Set<number>(), core: false });
  const ended = useRef(false);
  const raf = useRef(0);

  useEffect(() => {
    if (!script) return;
    ended.current = false;
    heard.current = { shot: -1, walls: new Set(), core: false };
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setT(script.duration);
      return;
    }
    const start = performance.now();
    const tick = (now: number) => {
      const next = Math.min(script.duration, now - start);
      setT(next);
      if (next < script.duration) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [script]);

  useEffect(() => {
    if (!script) return;
    const h = heard.current;
    script.shots.forEach((s, i) => {
      if (i > h.shot && s.at <= t) {
        h.shot = i;
        play('zap');
      }
    });
    for (const w of script.walls) {
      if (w.breaksAt !== null && w.breaksAt <= t && !h.walls.has(w.id)) {
        h.walls.add(w.id);
        play('boom');
      }
    }
    if (script.coreFallsAt !== null && script.coreFallsAt <= t && !h.core) {
      h.core = true;
      play('boom');
      fx.shake();
    }
    if (t >= script.duration && !ended.current) {
      ended.current = true;
      p.onReplayEnd?.();
    }
  }, [t, script, p]);

  const segs = script?.walls.length ?? 0;
  const wallBroken = (c: { x: number; y: number }) => {
    if (!script) return false;
    const w = script.walls[wallIndex(angleOf(c), segs)];
    return Boolean(w && w.breaksAt !== null && t >= w.breaksAt);
  };
  const wallHit = (c: { x: number; y: number }) => {
    if (!script) return false;
    const idx = wallIndex(angleOf(c), segs);
    return script.units.some((u) => {
      const d = unitDistance(script, u, t);
      return d !== null && d <= FIELD.wall + 7 && (u.diesAt === null || t < u.diesAt) && wallIndex(u.angle, segs) === idx;
    });
  };
  // Map the script's turrets onto your real turrets by angle; with none, shots come from the core.
  const turretPx = (id: number) => {
    const tr = script?.turrets[id];
    if (!tr || p.layout.turrets.length === 0) return { x: C, y: C };
    let best = p.layout.turrets[0]!;
    let bestD = Infinity;
    for (const c of p.layout.turrets) {
      const d = Math.abs(Math.atan2(Math.sin(angleOf(c) - tr.angle), Math.cos(angleOf(c) - tr.angle)));
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return cellPx(best);
  };
  const coreDown = script?.coreFallsAt != null && t >= script.coreFallsAt;
  const core = p.levels.node_core;
  const coreR = 11 + core * 0.9;
  const wallT = tier(p.levels.walls);
  const turT = tier(p.levels.turrets);
  const lanes = p.replay ? BASE_LANES[p.replay.stance] : null;

  return (
    <div className={`base-scene${script ? ' replaying' : ''}`}>
      <svg viewBox={`0 0 ${W} ${W}`} role="img" aria-label="Your base">
        <defs>
          <pattern id="bs-grid" width={S * 2} height={S * 2} patternUnits="userSpaceOnUse">
            <path d={`M${S * 2} 0H0V${S * 2}`} className="bs-gridline" />
            <path d="M0 14h18l6 6h16M44 0v10l6 6v20M10 64V46l8-8h10M64 52H50l-6-6" className="bs-trace" />
            <circle cx="40" cy="20" r="2" className="bs-via" />
            <circle cx="50" cy="36" r="2" className="bs-via" />
            <circle cx="28" cy="38" r="2" className="bs-via" />
            <rect x="20" y="50" width="10" height="6" rx="1" className="bs-chip" />
          </pattern>
          {(
            [
              ['metal', '#4a5d75', '#1a2431'],
              ['gold', '#ffe29a', '#b3832a'],
              ['orange', '#7a4a32', '#2e1c14'],
              ['purple', '#e0ccff', '#7a4fd8'],
              ['blue', '#4f8fd6', '#1d3f6a'],
              ['core', '#3fd6b4', '#0f4a42'],
            ] as const
          ).map(([id, a, b]) => (
            <linearGradient key={id} id={`bs-g-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={a} />
              <stop offset="1" stopColor={b} />
            </linearGradient>
          ))}
          <radialGradient id="bs-glow">
            <stop offset="0" stopColor="#46d6b0" stopOpacity="0.32" />
            <stop offset="1" stopColor="#46d6b0" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width={W} height={W} className="bs-ground" />
        <rect width={W} height={W} fill="url(#bs-grid)" />
        {/* Attack lanes: Strike from the west, Siege from the south. */}
        <path d={`M0 ${C}H${C - 30}`} className="bs-lane strike" />
        <path d={`M${C} ${W}V${C + 30}`} className="bs-lane siege" />
        <circle cx={C} cy={C} r={W * 0.36} fill="url(#bs-glow)" />
        <rect x={OFF * S} y={OFF * S} width={7 * S} height={7 * S} rx="10" className="bs-yard" />
        {/* Power conduits: every building feeds the core. */}
        {(Object.values(CORNERS) as { x: number; y: number }[]).map((c, i) => (
          <path key={`cd${i}`} d={`M${c.x * S + S} ${c.y * S + S}L${C} ${C}`} className="bs-conduit" style={{ animationDelay: `${i * 0.35}s` }} />
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <circle key={`mote${i}`} cx={40 + ((i * 53) % (W - 80))} cy={W - 30 - ((i * 37) % 90)} r="1.6" className="bs-mote" style={{ animationDelay: `${i * 1.1}s` }} />
        ))}
        {/* Walls and Turrets, where your layout puts them. */}
        {p.layout.walls.map((c) => {
          const q = cellPx(c);
          const broken = wallBroken(c);
          return (
            <g key={`w${c.x},${c.y}`} className={`bs-wall t${wallT}${broken ? ' broken' : ''}${!broken && wallHit(c) ? ' hitting' : ''}`}>
              <rect x={q.x - 13} y={q.y - 9} width="26" height="24" rx="3" className="bs-face-dark" />
              <rect x={q.x - 13} y={q.y - 13} width="26" height="24" rx="3" fill="url(#bs-g-blue)" className="bs-wall-block" />
              <rect x={q.x - 13} y={q.y - 13} width="26" height="5" rx="2" className="bs-block-top" />
              <path d={`M${q.x - 10} ${q.y + 13}v3M${q.x - 4} ${q.y + 13}v3M${q.x + 2} ${q.y + 13}v3M${q.x + 8} ${q.y + 13}v3`} className="bs-pins" />
              {wallT >= 2 && <path d={`M${q.x - 10} ${q.y - 2}h20M${q.x - 10} ${q.y + 4}h20`} className="bs-wall-line" />}
              {wallT >= 3 && <rect x={q.x - 15} y={q.y - 15} width="30" height="30" rx="5" className="bs-wall-glow" />}
            </g>
          );
        })}
        {p.layout.turrets.map((c, i) => {
          const q = cellPx(c);
          let ang = -Math.PI / 2 + i;
          if (script) {
            const last = [...script.shots].reverse().find((s) => s.at <= t && turretPx(s.turret).x === q.x && turretPx(s.turret).y === q.y);
            const u = last ? script.units[last.unit] : undefined;
            const d = u ? unitDistance(script, u, t) : null;
            if (u && d !== null) {
              const tp = at(u.angle, d);
              ang = Math.atan2(tp.y - q.y, tp.x - q.x);
            }
          }
          return (
            <g key={`t${c.x},${c.y}`} className={`bs-turret t${turT}`}>
              <ellipse cx={q.x} cy={q.y + 4} rx={10 + turT} ry={7 + turT} className="bs-shadow" />
              <circle cx={q.x} cy={q.y} r={9 + turT} fill="url(#bs-g-orange)" className="bs-turret-base" />
              <path d={`M${q.x} ${q.y}l${Math.cos(ang) * (12 + turT * 2)} ${Math.sin(ang) * (12 + turT * 2)}`} className="bs-barrel" />
              <circle cx={q.x} cy={q.y} r="4" className="bs-turret-eye" />
            </g>
          );
        })}
        {/* The Node Core. */}
        <g
          className={`bs-core-g tile-node_core t${tier(core)}${p.ready?.has('node_core') ? ' ready' : ''}${coreDown ? ' fallen' : ''}`}
          role={p.onBuilding ? 'button' : undefined}
          tabIndex={p.onBuilding ? 0 : undefined}
          aria-label={p.onBuilding ? `Node Core, level ${core}. Open upgrade.` : undefined}
          onClick={() => p.onBuilding?.('node_core')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') p.onBuilding?.('node_core');
          }}
        >
          {Array.from({ length: tier(core) }, (_, i) => (
            <circle key={i} cx={C} cy={C} r={coreR + 6 + i * 5} className="bs-core-ring" />
          ))}
          <path
            d={`M${C} ${C - coreR}l${coreR * 0.87} ${coreR / 2}v${coreR}l${-coreR * 0.87} ${coreR / 2}l${-coreR * 0.87} ${-coreR / 2}v${-coreR}z`}
            className="bs-core"
            fill="url(#bs-g-core)"
          />
          <circle cx={C} cy={C} r={coreR * 0.38} className="bs-core-dot" />
          <text x={C} y={C + 3.5} textAnchor="middle" className="bs-core-num">
            {core}
          </text>
          {coreDown && script && <circle cx={C} cy={C} r={10 + Math.min(70, (t - (script.coreFallsAt as number)) / 8)} className="bs-blast" />}
        </g>
        {/* Corner buildings. */}
        {(Object.keys(CORNERS) as (keyof typeof CORNERS)[]).map((type) => {
          const c = CORNERS[type];
          const level = p.levels[type];
          return (
            <g
              key={type}
              className={`bs-building tile-${type}${p.ready?.has(type) ? ' ready' : ''}`}
              transform={`translate(${c.x * S} ${c.y * S})`}
              role={p.onBuilding ? 'button' : undefined}
              tabIndex={p.onBuilding ? 0 : undefined}
              aria-label={p.onBuilding ? `${type.replace('_', ' ')}, level ${level}. Open upgrade.` : undefined}
              onClick={() => p.onBuilding?.(type)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') p.onBuilding?.(type);
              }}
            >
              <rect width={S * 2} height={S * 2} rx="10" className="bs-pad" />
              <Building type={type} level={level} />
              <text x={S} y={S * 2 - 3} textAnchor="middle" className="bs-lv">
                Lv {level}
              </text>
            </g>
          );
        })}
        {/* Raiders, shots and the end banner during a replay. */}
        {script &&
          script.units.map((u) => {
            const d = unitDistance(script, u, t);
            if (d === null) return null;
            const q = at(u.angle, d);
            if (u.diesAt !== null && t >= u.diesAt) {
              const age = t - u.diesAt;
              if (age > 350) return null;
              return <circle key={`u${u.id}`} cx={q.x} cy={q.y} r={4 + age / 25} className="bs-pop" style={{ opacity: 1 - age / 350 }} />;
            }
            const dir = Math.atan2(C - q.y, C - q.x);
            return (
              <path
                key={`u${u.id}`}
                d={`M${q.x + Math.cos(dir) * 8} ${q.y + Math.sin(dir) * 8}L${q.x + Math.cos(dir + 2.5) * 6} ${q.y + Math.sin(dir + 2.5) * 6}L${q.x + Math.cos(dir - 2.5) * 6} ${q.y + Math.sin(dir - 2.5) * 6}z`}
                className={`bs-raider ${u.kind}`}
              />
            );
          })}
        {script &&
          script.shots.map((s, i) => {
            const age = t - s.at;
            if (age < 0 || age > 220) return null;
            const u = script.units[s.unit];
            if (!u) return null;
            const from = turretPx(s.turret);
            const d = unitDistance(script, u, Math.min(t, u.diesAt ?? t)) ?? FIELD.spawn;
            const to = at(u.angle, d);
            const k = age / 220;
            return <circle key={`s${i}`} cx={from.x + (to.x - from.x) * k} cy={from.y + (to.y - from.y) * k} r="3.4" className="bs-bolt-shot" />;
          })}
        {script && lanes && t < 900 && (
          <text x={C} y="22" textAnchor="middle" className="bs-banner small">
            {p.replay?.stance === 'swarm' ? 'Swarm from every side' : p.replay?.stance === 'siege' ? 'Siege from the south' : 'Strike from the west'}
          </text>
        )}
        {script && t >= script.duration && (
          <text x={C} y="30" textAnchor="middle" className={`bs-banner ${p.replay?.breached ? 'lost' : 'held'}`}>
            {p.replay?.breached ? 'BREACHED' : 'HELD'}
          </text>
        )}
      </svg>
      {p.overlay &&
        (Object.keys(p.overlay) as BuildingType[]).map((type) => {
          const c = type === 'node_core' ? { x: 5, y: 4 } : (CORNERS as Record<string, { x: number; y: number }>)[type];
          if (!c) return null;
          return (
            <div key={type} className="bs-overlay" style={{ left: `${((c.x + 1) / N) * 100}%`, top: `${(c.y / N) * 100}%` }}>
              {p.overlay?.[type]}
            </div>
          );
        })}
      {script && t < script.duration && (
        <button type="button" className="b-skip" onClick={() => {
            cancelAnimationFrame(raf.current);
            setT(script.duration);
          }}>
          Skip
        </button>
      )}
      {p.replay && (
        <p className="bs-score small">
          Attack {n(p.replay.attack)} vs your defense {n(p.replay.defense)}
        </p>
      )}
    </div>
  );
}
