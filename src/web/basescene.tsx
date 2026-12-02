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

function Building({ type, level }: { type: BuildingType; level: number }): ReactElement {
  const t = tier(level);
  switch (type) {
    case 'generator':
      return (
        <g className={`bs-gen t${t}`}>
          <rect x="8" y="20" width="48" height="34" rx="6" className="bs-metal" />
          {Array.from({ length: t + 1 }, (_, i) => (
            <rect key={i} x={14 + i * (36 / (t + 1))} y={10 - t * 2} width="8" height={16 + t * 4} rx="3" className="bs-coil" />
          ))}
          <path d="M34 28l-8 12h7l-3 10 9-13h-7z" className="bs-bolt" />
          {t === 3 && <circle cx="32" cy="36" r="27" className="bs-aura" />}
        </g>
      );
    case 'vault':
      return (
        <g className={`bs-vault t${t}`}>
          <rect x="8" y="14" width="48" height="42" rx="5" className="bs-metal" />
          {t >= 2 && <rect x="8" y="22" width="48" height="4" className="bs-band" />}
          {t >= 3 && <rect x="8" y="44" width="48" height="4" className="bs-band" />}
          <circle cx="32" cy="35" r={8 + t * 2} className="bs-door" />
          <path d="M32 27v16M24 35h16" className="bs-door-spoke" />
        </g>
      );
    case 'raid_camp':
      return (
        <g className={`bs-camp t${t}`}>
          <path d="M6 54L32 14l26 40z" className="bs-tent" />
          <path d="M26 54l6-12 6 12z" className="bs-door-dark" />
          {Array.from({ length: t }, (_, i) => (
            <path key={i} d={`M${12 + i * 16} ${8 + (i % 2) * 4}l6 4-6 4-2-4z`} className="bs-drone" />
          ))}
        </g>
      );
    case 'pulse_beacon':
      return (
        <g className={`bs-beacon t${t}`}>
          <path d={`M24 56L29 ${30 - t * 6}h6l5 ${26 + t * 6}z`} className="bs-metal" />
          <circle cx="32" cy={28 - t * 6} r={4 + t} className="bs-pulse" />
          {Array.from({ length: t }, (_, i) => (
            <circle key={i} cx="32" cy={28 - t * 6} r={10 + i * 7} className="bs-ring" style={{ animationDelay: `${i * 0.4}s` }} />
          ))}
        </g>
      );
    case 'walls':
      return (
        <g className={`bs-wallshop t${t}`}>
          {Array.from({ length: 2 + t }, (_, i) => (
            <rect key={i} x={8 + i * (48 / (2 + t))} y={22 - t * 3} width={48 / (2 + t) - 3} height={26 + t * 3} rx="3" className="bs-wall-block" />
          ))}
          <path d="M8 50h48" className="bs-wall-line" />
        </g>
      );
    case 'turrets':
      return (
        <g className={`bs-turretshop t${t}`}>
          <circle cx="32" cy="36" r={12 + t * 2} className="bs-turret-base" />
          {Array.from({ length: t }, (_, i) => (
            <path key={i} d={`M32 36l${Math.cos(-Math.PI / 2 + (i - (t - 1) / 2) * 0.5) * 24} ${Math.sin(-Math.PI / 2 + (i - (t - 1) / 2) * 0.5) * 24}`} className="bs-barrel" />
          ))}
          <circle cx="32" cy="36" r="5" className="bs-turret-eye" />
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
          <pattern id="bs-grid" width={S} height={S} patternUnits="userSpaceOnUse">
            <path d={`M${S} 0H0V${S}`} className="bs-gridline" />
          </pattern>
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
        {/* Walls and Turrets, where your layout puts them. */}
        {p.layout.walls.map((c) => {
          const q = cellPx(c);
          const broken = wallBroken(c);
          return (
            <g key={`w${c.x},${c.y}`} className={`bs-wall t${wallT}${broken ? ' broken' : ''}${!broken && wallHit(c) ? ' hitting' : ''}`}>
              <rect x={q.x - 13} y={q.y - 13} width="26" height="26" rx="4" className="bs-wall-block" />
              {wallT >= 2 && <path d={`M${q.x - 13} ${q.y - 4}h26M${q.x - 13} ${q.y + 5}h26`} className="bs-wall-line" />}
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
              <circle cx={q.x} cy={q.y} r={9 + turT} className="bs-turret-base" />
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
