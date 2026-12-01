// Original vector art for Nodehold: circuit-board buildings and the raid replay.
// Everything is drawn here as SVG, so there are no image files to download.
import { type ReactElement, useEffect, useState } from 'react';
import { fx } from './fx';
import { play } from './sfx';
import type { BuildingType, Stance } from './api';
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
}

const UNITS: Record<Stance, { x: number; y: number; r: number }[]> = {
  strike: [
    { x: 30, y: 60, r: 9 },
    { x: 48, y: 85, r: 9 },
    { x: 30, y: 110, r: 9 },
  ],
  siege: [
    { x: 34, y: 70, r: 13 },
    { x: 34, y: 104, r: 13 },
  ],
  swarm: [
    { x: 22, y: 52, r: 5 },
    { x: 40, y: 62, r: 5 },
    { x: 26, y: 74, r: 5 },
    { x: 46, y: 85, r: 5 },
    { x: 26, y: 96, r: 5 },
    { x: 40, y: 108, r: 5 },
    { x: 22, y: 118, r: 5 },
  ],
};

/**
 * A short replay of a raid that the server already resolved. It only shows the
 * result; nothing here decides anything. Skippable, and still under reduced motion.
 */
export function BattleScene(p: BattleProps) {
  const [skipped, setSkipped] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (p.breached) {
        play('boom');
        fx.shake();
        window.setTimeout(() => play('win'), 250);
      } else play('lose');
    }, 1400);
    return () => window.clearTimeout(t);
  }, [p.breached]);
  const max = Math.max(p.attack, p.defense, 1);
  const segs = Math.max(2, Math.min(12, Math.round(p.defense / 600)));
  const ring = [];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2 + 0.08;
    const a1 = ((i + 1) / segs) * Math.PI * 2 - 0.08;
    const r = 46;
    ring.push(
      <path
        key={i}
        d={`M${250 + r * Math.cos(a0)} ${85 + r * Math.sin(a0)} A${r} ${r} 0 0 1 ${250 + r * Math.cos(a1)} ${85 + r * Math.sin(a1)}`}
        className="b-wall"
      />,
    );
  }
  const units = UNITS[p.stance];
  return (
    <figure className={`battle ${p.breached ? 'breached' : 'held'} stance-${p.stance}${skipped ? ' skipped' : ''}`}>
      <svg viewBox="0 0 320 170" role="img" aria-label={`${p.attackerName} attacked ${p.defenderName} with ${STANCE_NAMES[p.stance]}. Attack ${n(p.attack)} against defense ${n(p.defense)}. ${p.breached ? 'The defense was broken.' : 'The defense held.'}`}>
        <defs>
          <pattern id="b-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M20 0H0V20" fill="none" className="b-gridline" />
          </pattern>
        </defs>
        <rect width="320" height="170" fill="url(#b-grid)" />
        <path d="M60 85H200" className="b-trace" />
        <g className="b-target">
          {ring}
          <path d="M250 55l26 15v30l-26 15-26-15V70z" className="b-core" />
          <circle cx="250" cy="85" r="8" className="b-core-dot" />
        </g>
        <g className="b-units">
          {units.map((u, i) => (
            <g key={i} className="b-unit" style={{ animationDelay: `${i * 60}ms` }}>
              {p.stance === 'siege' ? (
                <rect x={u.x - u.r} y={u.y - u.r / 1.6} width={u.r * 2} height={u.r * 1.25} rx="3" />
              ) : p.stance === 'strike' ? (
                <path d={`M${u.x + u.r} ${u.y}L${u.x - u.r} ${u.y - u.r * 0.8}L${u.x - u.r * 0.4} ${u.y}L${u.x - u.r} ${u.y + u.r * 0.8}z`} />
              ) : (
                <circle cx={u.x} cy={u.y} r={u.r} />
              )}
            </g>
          ))}
        </g>
        <g className="b-shots">
          {[60, 85, 110].map((y, i) => (
            <circle key={i} cx="70" cy={y} r="3.5" className="b-shot" style={{ animationDelay: `${900 + i * 120}ms` }} />
          ))}
        </g>
        <text x="160" y="28" textAnchor="middle" className="b-banner">
          {p.breached ? 'BREACHED' : 'HELD'}
        </text>
      </svg>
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
      {!skipped && (
        <button type="button" className="b-skip" onClick={() => setSkipped(true)}>
          Skip
        </button>
      )}
    </figure>
  );
}

/** Your attack against their last-known defense, one bar per stance, before you send. */
export function PowerPreview({ rows, defense }: { rows: { stance: Stance; attack: number; best: boolean }[]; defense: number }) {
  const max = Math.max(defense, ...rows.map((r) => r.attack), 1);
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
            <div className={`b-fill atk${r.attack > defense ? ' wins' : ''}`} style={{ width: `${(r.attack / max) * 100}%` }} />
          </div>
          <strong>{n(r.attack)}</strong>
        </div>
      ))}
      <p className="muted small">Your attack must be higher than their defense to win. A tie goes to the defender. ★ is the stance that counters this base.</p>
    </div>
  );
}
