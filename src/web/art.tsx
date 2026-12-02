// Original vector art for Nodehold: circuit-board buildings and the raid replay.
// Everything is drawn here as SVG, so there are no image files to download.
import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { fx } from './fx';
import { play } from './sfx';
import type { BuildingType, Stance } from './api';
import type { UnitKind as UnitKindName } from '../game/units';
import { FIELD, type ReplayUnitKind, buildReplay, unitDistance, wallIndex } from '../game/replay';
import { STANCE_NAMES, n } from './format';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** One icon per building, drawn on a 32x32 grid. */
export function BuildingIcon({ type, size = 34 }: { type: BuildingType; size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className={`bicon bicon-${type}`}>
      {ICONS[type]}
    </svg>
  );
}

const ICONS: Record<BuildingType, ReactElement> = {
  node_core: (
    <>
      <path d="M16 3l11 6.5v13L16 29 5 22.5v-13z" {...S} />
      <path d="M16 9l5.5 3.2v6.6L16 22l-5.5-3.2v-6.6z" fill="currentColor" opacity="0.35" />
      <circle cx="16" cy="16" r="3" fill="currentColor" />
    </>
  ),
  generator: (
    <>
      <rect x="6" y="5" width="20" height="22" rx="3" {...S} />
      <path d="M17.5 8l-5 9h4.5l-2 7 6-10h-4.5z" fill="currentColor" />
    </>
  ),
  vault: (
    <>
      <rect x="5" y="6" width="22" height="20" rx="3" {...S} />
      <circle cx="16" cy="16" r="5" {...S} />
      <path d="M16 11v2M16 19v2M11 16h2M19 16h2" {...S} />
    </>
  ),
  walls: (
    <>
      <path d="M4 26V12l4-3 4 3 4-3 4 3 4-3 4 3v14z" {...S} />
      <path d="M4 18h24M10 12v14M16 18v8M22 12v14" {...S} strokeWidth={1.4} />
    </>
  ),
  turrets: (
    <>
      <circle cx="16" cy="19" r="7" {...S} />
      <path d="M16 12V4M13 4h6" {...S} />
      <circle cx="16" cy="19" r="2.5" fill="currentColor" />
    </>
  ),
  raid_camp: (
    <>
      <path d="M6 27V5" {...S} />
      <path d="M6 6h17l-4 5 4 5H6" fill="currentColor" opacity="0.35" />
      <path d="M6 6h17l-4 5 4 5H6" {...S} />
    </>
  ),
  pulse_beacon: (
    <>
      <circle cx="16" cy="16" r="3" fill="currentColor" />
      <path d="M10.5 10.5a8 8 0 000 11M21.5 10.5a8 8 0 010 11M7 7a13 13 0 000 18M25 7a13 13 0 010 18" {...S} />
    </>
  ),
};

// ---------------- raid replay ----------------

export interface BattleProps {
  attack: number;
  defense: number;
  stance: Stance;
  /** True when the attacking side broke through. */
  breached: boolean;
  attackerName: string;
  defenderName: string;
  /** Makes the replay look the same every time it is watched (for example the raid id). */
  seed?: string;
  /** True when the viewer was the attacker (picks the win or lose sound). */
  viewerAttacked?: boolean;
}

const BX = 190;
const BY = 100;
const SCALE = 1.35;
/** Battlefield polar point to screen, squashed for the isometric look. */
function bp(angle: number, d: number) {
  return { x: BX + Math.cos(angle) * d * SCALE, y: BY + Math.sin(angle) * d * 0.55 * SCALE };
}

function arc(a0: number, a1: number, d: number) {
  const pts: string[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const p = bp(a0 + ((a1 - a0) * i) / steps, d);
    pts.push(`${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  }
  return pts.join('');
}

function reducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function UnitShape({ kind, x, y }: { kind: ReplayUnitKind; x: number; y: number }) {
  if (kind === 'ram') return <rect x={x - 11} y={y - 8} width="22" height="15" rx="4" className="b-unit" />;
  if (kind === 'mite') return <circle cx={x} cy={y} r="5" className="b-unit" />;
  return <path d={`M${x + 10} ${y}L${x - 9} ${y - 8}L${x - 4} ${y}L${x - 9} ${y + 8}z`} className="b-unit" />;
}

export function Stars({ count, show = true }: { count: number; show?: boolean }) {
  return (
    <div className={`stars${show ? ' show' : ''}`} aria-label={`${count} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <svg key={i} viewBox="0 0 24 24" width="30" height="30" className={i < count ? 'star on' : 'star'} style={{ animationDelay: `${i * 180}ms` }} aria-hidden="true">
          <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.5L12 17.3l-5.9 3.2 1.3-6.5-4.9-4.6 6.6-.8z" />
        </svg>
      ))}
    </div>
  );
}

/**
 * A replay of a raid that the server already resolved: raiders walk in, turrets
 * fire, walls break. It only shows the result; nothing here decides anything.
 */
export function BattleScene(p: BattleProps) {
  const script = useMemo(
    () => buildReplay({ attack: p.attack, defense: p.defense, stance: p.stance, breached: p.breached, seed: p.seed ?? 'replay' }),
    [p.attack, p.defense, p.stance, p.breached, p.seed],
  );
  const [t, setT] = useState(() => (reducedMotion() ? script.duration : 0));
  const done = t >= script.duration;
  const heard = useRef({ shot: -1, walls: new Set<number>(), core: false, end: false, lastZap: 0 });

  useEffect(() => {
    if (t >= script.duration) return;
    let raf = 0;
    const start = performance.now() - t;
    const tick = (now: number) => {
      const next = Math.min(script.duration, now - start);
      setT(next);
      if (next < script.duration) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // Restart only when the script changes or after a skip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script]);

  // Sounds follow the timeline.
  useEffect(() => {
    const h = heard.current;
    const skipping = t >= script.duration;
    if (!skipping) {
      script.shots.forEach((s, i) => {
        if (i > h.shot && s.at <= t) {
          h.shot = i;
          if (t - h.lastZap > 110) {
            h.lastZap = t;
            play('zap');
          }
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
    }
    if (skipping && !h.end) {
      h.end = true;
      const good = p.breached === (p.viewerAttacked ?? true);
      window.setTimeout(() => play(good ? 'win' : 'lose'), skipping && h.core ? 250 : 0);
    }
  }, [t, script, p.breached, p.viewerAttacked]);

  const max = Math.max(p.attack, p.defense, 1);
  const coreDown = script.coreFallsAt !== null && t >= script.coreFallsAt;
  const lastShotFor = new Map<number, number>();
  for (const s of script.shots) if (s.at <= t) lastShotFor.set(s.turret, s.unit);

  return (
    <figure className={`battle ${p.breached ? 'breached' : 'held'} stance-${p.stance}${done ? ' done' : ''}`}>
      <svg
        viewBox="0 0 320 190"
        role="img"
        aria-label={`${p.attackerName} attacked ${p.defenderName} with ${STANCE_NAMES[p.stance]}. Attack ${n(p.attack)} against defense ${n(p.defense)}. ${p.breached ? 'The defense was broken.' : 'The defense held.'}`}
      >
        <defs>
          <pattern id="b-grid" width="24" height="13.2" patternUnits="userSpaceOnUse" patternTransform="translate(190 100)">
            <path d="M0 6.6L12 0L24 6.6L12 13.2z" fill="none" className="b-gridline" />
          </pattern>
          <radialGradient id="b-glow">
            <stop offset="0" stopColor="#46d6b0" stopOpacity="0.35" />
            <stop offset="1" stopColor="#46d6b0" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="320" height="190" fill="url(#b-grid)" />
        <ellipse cx={BX} cy={BY} rx="120" ry="66" fill="url(#b-glow)" />
        {/* Attack lanes */}
        {script.units.map((u) => {
          const a = bp(u.angle, FIELD.spawn);
          const b = bp(u.angle, FIELD.wall + 8);
          return <path key={`lane-${u.id}`} d={`M${a.x} ${a.y}L${b.x} ${b.y}`} className="b-lane" />;
        })}
        {/* Back half of the wall ring first, so units in front draw over it. */}
        {script.walls.map((w) => {
          const broken = w.breaksAt !== null && t >= w.breaksAt;
          const hitting = w.hit && !broken && script.units.some((u) => {
            const d = unitDistance(script, u, t);
            return d !== null && d <= FIELD.wall + 7 && (u.diesAt === null || t < u.diesAt) && wallIndex(u.angle, script.walls.length) === w.id;
          });
          return (
            <path
              key={`w-${w.id}`}
              d={arc(w.a0, w.a1, FIELD.wall)}
              className={`b-wall${broken ? ' broken' : ''}${hitting ? ' hitting' : ''}`}
            />
          );
        })}
        {script.turrets.map((tr) => {
          const at = bp(tr.angle, FIELD.turret);
          const target = lastShotFor.get(tr.id);
          const u = target === undefined ? undefined : script.units[target];
          const ud = u ? unitDistance(script, u, t) : null;
          const aim = u && ud !== null ? bp(u.angle, ud) : bp(Math.PI, FIELD.spawn);
          const ang = Math.atan2(aim.y - at.y, aim.x - at.x);
          return (
            <g key={`t-${tr.id}`} className="b-turret">
              <ellipse cx={at.x} cy={at.y + 4} rx="11" ry="6" className="b-turret-base" />
              <rect x={at.x - 7} y={at.y - 9} width="14" height="13" rx="3" className="b-turret-body" />
              <path d={`M${at.x} ${at.y - 4}l${Math.cos(ang) * 13} ${Math.sin(ang) * 13}`} className="b-barrel" />
            </g>
          );
        })}
        <g className={`b-target${coreDown ? ' fallen' : ''}`}>
          <path d={`M${BX} ${BY - 30}l22 12v22l-22 12-22-12v-22z`} className="b-core" />
          <circle cx={BX} cy={BY - 7} r="7" className="b-core-dot" />
          {coreDown && <circle cx={BX} cy={BY - 7} r={8 + Math.min(50, (t - (script.coreFallsAt as number)) / 10)} className="b-blast" />}
        </g>
        {script.units.map((u) => {
          const d = unitDistance(script, u, t);
          if (d === null) return null;
          const pos = bp(u.angle, d);
          if (u.diesAt !== null && t >= u.diesAt) {
            const age = t - u.diesAt;
            if (age > 350) return null;
            return <circle key={`u-${u.id}`} cx={pos.x} cy={pos.y} r={4 + age / 25} className="b-pop" style={{ opacity: 1 - age / 350 }} />;
          }
          return <UnitShape key={`u-${u.id}`} kind={u.kind} x={pos.x} y={pos.y} />;
        })}
        {script.shots.map((s, i) => {
          const age = t - s.at;
          if (age < 0 || age > 220) return null;
          const tr = script.turrets[s.turret];
          const u = script.units[s.unit];
          if (!tr || !u) return null;
          const from = bp(tr.angle, FIELD.turret);
          const d = unitDistance(script, u, Math.min(t, u.diesAt ?? t)) ?? FIELD.spawn;
          const to = bp(u.angle, d);
          const k = age / 220;
          const x = from.x + (to.x - from.x) * k;
          const y = from.y - 6 + (to.y - from.y + 6) * k;
          return <circle key={`s-${i}`} cx={x} cy={y} r="3.2" className="b-bolt" />;
        })}
        {done && (
          <text x="160" y="26" textAnchor="middle" className="b-banner">
            {p.breached ? 'BREACHED' : 'HELD'}
          </text>
        )}
      </svg>
      {p.breached && <Stars count={script.stars} show={done} />}
      <div className="b-bars" aria-hidden="true">
        <div className="b-row">
          <span>Attack</span>
          <div className="b-track">
            <div className="b-fill atk" style={{ width: `${(p.attack / max) * 100}%` }} />
          </div>
          <strong>{n(p.attack)}</strong>
        </div>
        <div className="b-row">
          <span>Defense</span>
          <div className="b-track">
            <div className="b-fill def" style={{ width: `${(p.defense / max) * 100}%` }} />
          </div>
          <strong>{n(p.defense)}</strong>
        </div>
      </div>
      {!done && (
        <button type="button" className="b-skip" onClick={() => setT(script.duration)}>
          Skip
        </button>
      )}
    </figure>
  );
}

/** Your attack against their last-known defense, one bar per stance, before you send. */
export function PowerPreview({ rows, defense }: { rows: { stance: Stance; attack: number; best: boolean; defense?: number }[]; defense: number }) {
  const max = Math.max(defense, ...rows.map((r) => Math.max(r.attack, r.defense ?? 0)), 1);
  return (
    <div className="preview" aria-label="Your attack for each stance against their last-known defense">
      <div className="b-row">
        <span>Their defense</span>
        <div className="b-track">
          <div className="b-fill def" style={{ width: `${(defense / max) * 100}%` }} />
        </div>
        <strong>{n(defense)}</strong>
      </div>
      {rows.map((r) => (
        <div className="b-row" key={r.stance}>
          <span>
            {STANCE_NAMES[r.stance]}
            {r.best ? ' ★' : ''}
          </span>
          <div className="b-track">
            <div className={`b-fill atk${r.attack > (r.defense ?? defense) ? ' wins' : ''}`} style={{ width: `${(r.attack / max) * 100}%` }} />
          </div>
          <strong>
            {n(r.attack)}
            {r.defense !== undefined && r.defense !== defense ? <span className="muted small"> vs {n(r.defense)}</span> : null}
          </strong>
        </div>
      ))}
      <p className="muted small">Your attack must be higher than their defense to win. A tie goes to the defender. ★ is the stance that counters this base.</p>
    </div>
  );
}

// ---------------- units ----------------

const UNIT_ART: Record<UnitKindName, ReactElement> = {
  dart: (
    <>
      <path d="M34 20L8 9l6 11-6 11z" className="u-body" style={{ fill: '#ff9a5c' }} />
      <circle cx="21" cy="17" r="2.2" className="u-eye" />
      <circle cx="21" cy="23" r="2.2" className="u-eye" />
    </>
  ),
  ram: (
    <>
      <rect x="7" y="11" width="22" height="18" rx="5" className="u-body" style={{ fill: '#f2b84b' }} />
      <path d="M29 15l7 5-7 5z" className="u-horn" />
      <circle cx="16" cy="18" r="2.2" className="u-eye" />
      <circle cx="23" cy="18" r="2.2" className="u-eye" />
      <path d="M10 29v4M26 29v4" className="u-leg" />
    </>
  ),
  mite: (
    <>
      <circle cx="13" cy="24" r="7" className="u-body" style={{ fill: '#ffd479' }} />
      <circle cx="27" cy="24" r="6" className="u-body" style={{ fill: '#ffc24a' }} />
      <circle cx="20" cy="13" r="6" className="u-body" style={{ fill: '#ffe08f' }} />
      <circle cx="18" cy="12" r="1.6" className="u-eye" />
      <circle cx="22" cy="12" r="1.6" className="u-eye" />
      <circle cx="11" cy="23" r="1.6" className="u-eye" />
      <circle cx="15" cy="23" r="1.6" className="u-eye" />
      <circle cx="25" cy="23" r="1.4" className="u-eye" />
      <circle cx="29" cy="23" r="1.4" className="u-eye" />
    </>
  ),
  relay: (
    <>
      <ellipse cx="20" cy="22" rx="12" ry="8" className="u-body" style={{ fill: '#7fd8ff' }} />
      <path d="M20 14V6M14 8a8 8 0 0112 0" className="u-leg" />
      <circle cx="16" cy="22" r="2.2" className="u-eye" />
      <circle cx="24" cy="22" r="2.2" className="u-eye" />
      <path d="M6 22h-3M37 22h-3" className="u-leg" />
    </>
  ),
  bulwark: (
    <>
      <path d="M20 5l13 5v10c0 8-6 13-13 15C13 33 7 28 7 20V10z" className="u-body" style={{ fill: '#5ba8ff' }} />
      <rect x="12" y="15" width="16" height="7" rx="3" className="u-visor" />
      <circle cx="16" cy="18.5" r="2" className="u-eye" />
      <circle cx="24" cy="18.5" r="2" className="u-eye" />
    </>
  ),
  sentry: (
    <>
      <rect x="12" y="14" width="16" height="20" rx="4" className="u-body" style={{ fill: '#c79bff' }} />
      <path d="M21 3l-5 8h4l-2 6 6-9h-4z" className="u-bolt" />
      <circle cx="17" cy="22" r="2.2" className="u-eye" />
      <circle cx="23" cy="22" r="2.2" className="u-eye" />
    </>
  ),
  crab: (
    <>
      <ellipse cx="20" cy="23" rx="11" ry="8" className="u-body" style={{ fill: '#46d6b0' }} />
      <path d="M9 20c-4-2-5-7-2-9 1 3 3 4 5 4M31 20c4-2 5-7 2-9-1 3-3 4-5 4" className="u-claw" />
      <circle cx="16" cy="20" r="2.2" className="u-eye" />
      <circle cx="24" cy="20" r="2.2" className="u-eye" />
      <path d="M12 30l-3 4M28 30l3 4M17 31l-1 4M23 31l1 4" className="u-leg" />
    </>
  ),
  mirror: (
    <>
      <path d="M20 4l13 16-13 16L7 20z" className="u-body" style={{ fill: '#d6e2f0' }} />
      <path d="M20 9l8 11-8 11" className="u-shine" />
      <circle cx="16.5" cy="19" r="2" className="u-eye" />
      <circle cx="23.5" cy="19" r="2" className="u-eye" />
    </>
  ),
};

/** An original creature-bot for each unit kind. */
export function UnitArt({
  kind,
  big = false,
  prime = false,
  unfound = false,
  form = 0,
}: {
  kind: UnitKindName;
  big?: boolean;
  prime?: boolean;
  unfound?: boolean;
  /** 0, 1 or 2: the unit's form (levels 3 and 5 change it). */
  form?: number;
}) {
  return (
    <svg
      viewBox="0 0 40 40"
      width={big ? 72 : 40}
      height={big ? 72 : 40}
      aria-hidden="true"
      className={`unit-art unit-${kind} form-${form}${prime ? ' prime' : ''}${unfound ? ' unfound' : ''}`}
    >
      {form >= 1 && !unfound && <circle cx="20" cy="20" r="17" className="u-aura" />}
      {form >= 2 && !unfound && (
        <g className="u-orbit">
          <circle cx="20" cy="3" r="2" />
          <circle cx="35" cy="28" r="2" />
          <circle cx="5" cy="28" r="2" />
        </g>
      )}
      <ellipse cx="20" cy="36" rx="11" ry="3" className="shadow" />
      {UNIT_ART[kind]}
      {form >= 1 && !unfound && <path d="M14 8l3 3 3-4 3 4 3-3" className="u-crest" />}
      {form >= 2 && !unfound && <path d="M13 6.5l2.5 4h9l2.5-4-4.5 2-2.5-4-2.5 4z" className="u-crown" />}
    </svg>
  );
}
