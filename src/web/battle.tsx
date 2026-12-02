// The battle board: plan where your troops land, then watch the fight play out.
// The browser runs the same battle code as the server, so the replay matches the result.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BATTLE_DT,
  type BattleResult,
  type BattleSetup,
  type Drop,
  RING_MAX,
  RING_MIN,
  type StructureKind,
  TROOP_INFO,
  TROOP_KINDS,
  type TroopKind,
  isRingCell,
  simulate,
  starsFor,
} from '../game';
import { play } from './sfx';
import { fx } from './fx';

const C = 36;
const SPAN = RING_MAX - RING_MIN + 1;
const px = (v: number) => (v - RING_MIN) * C + C / 2;

export const TROOP_COLORS: Record<TroopKind, string> = { strike: '#f2b84b', siege: '#ff7a59', swarm: '#c9a7ff' };
/** How many troops one tap drops. */
export const SQUAD: Record<TroopKind, number> = { strike: 3, siege: 1, swarm: 5 };

const LABEL: Partial<Record<StructureKind, string>> = { generator: 'G', vault: 'V', raid_camp: 'R', pulse_beacon: 'P' };

interface Frame {
  t: number;
  troops: { x: number; y: number; alive: boolean; on: boolean; hp: number; hitting: number | null }[];
  hp: number[];
  shots: { turret: number; troop: number }[];
}

export function recordBattle(setup: BattleSetup, drops: Drop[]): { frames: Frame[]; result: BattleResult; kinds: TroopKind[]; maxHp: number[] } {
  const frames: Frame[] = [];
  let kinds: TroopKind[] = [];
  let maxHp: number[] = [];
  const result = simulate(setup, drops, (s) => {
    if (!kinds.length) {
      kinds = s.troops.map((t) => t.kind);
      maxHp = s.troops.map((t) => t.maxHp);
    }
    frames.push({
      t: s.t,
      troops: s.troops.map((t) => ({ x: t.x, y: t.y, alive: t.alive, on: t.spawned, hp: t.hp, hitting: t.hitting })),
      hp: [...s.hp],
      shots: s.shots,
    });
  });
  return { frames, result, kinds, maxHp };
}

function Structures({ setup, hp }: { setup: BattleSetup; hp: readonly number[] }) {
  return (
    <>
      {setup.structures.map((s) => {
        const left = hp[s.id] ?? s.hp;
        const down = left <= 0;
        const cx = px(s.x);
        const cy = px(s.y);
        const frac = left / s.hp;
        return (
          <g key={s.id} className={`bt-s bt-${s.kind}${down ? ' down' : ''}`}>
            {s.kind === 'wall' ? (
              <rect x={cx - 15} y={cy - 15} width={30} height={30} rx={4} />
            ) : s.kind === 'core' ? (
              <polygon points={[0, 1, 2, 3, 4, 5].map((i) => `${cx + 16 * [0, 0.87, 0.87, 0, -0.87, -0.87][i]!},${cy + 16 * [-1, -0.5, 0.5, 1, 0.5, -0.5][i]!}`).join(' ')} />
            ) : s.kind === 'turret' ? (
              <>
                <circle cx={cx} cy={cy} r={13} />
                <circle cx={cx} cy={cy} r={5} className="bt-turret-eye" />
              </>
            ) : (
              <>
                <rect x={cx - 14} y={cy - 14} width={28} height={28} rx={6} />
                <text x={cx} y={cy + 5} textAnchor="middle" className="bt-label">
                  {LABEL[s.kind]}
                </text>
              </>
            )}
            {!down && frac < 1 && (
              <>
                <rect x={cx - 14} y={cy - 19} width={28} height={3} className="bt-hp-bg" />
                <rect x={cx - 14} y={cy - 19} width={28 * frac} height={3} className="bt-hp" />
              </>
            )}
          </g>
        );
      })}
    </>
  );
}

function Grid({ ring, onRing, pulse = false }: { ring: boolean; onRing?: (x: number, y: number) => void; pulse?: boolean }) {
  const cells = [];
  for (let y = RING_MIN; y <= RING_MAX; y++)
    for (let x = RING_MIN; x <= RING_MAX; x++) {
      const edge = isRingCell(x, y);
      cells.push(
        <rect
          key={`${x},${y}`}
          x={(x - RING_MIN) * C + 1}
          y={(y - RING_MIN) * C + 1}
          width={C - 2}
          height={C - 2}
          rx={4}
          className={edge ? (ring ? (pulse ? 'bt-ring pulse' : 'bt-ring') : 'bt-edge') : 'bt-cell'}
          onClick={edge && onRing ? () => onRing(x, y) : undefined}
        />,
      );
    }
  return <>{cells}</>;
}

/** Their base with a ring of landing spots. Tap a spot to drop a squad there. */
export function PlanBoard({ setup, drops, onDrop }: { setup: BattleSetup; drops: Drop[]; onDrop: (x: number, y: number) => void }) {
  const pulse = drops.length === 0;
  const counts = new Map<string, Drop[]>();
  for (const d of drops) counts.set(`${d.x},${d.y}`, [...(counts.get(`${d.x},${d.y}`) ?? []), d]);
  return (
    <svg className="battle-board" viewBox={`0 0 ${SPAN * C} ${SPAN * C}`} role="img" aria-label="Their base. Tap the edge to drop troops.">
      <Grid ring onRing={onDrop} pulse={pulse} />
      <Structures setup={setup} hp={setup.structures.map((s) => s.hp)} />
      {[...counts.entries()].map(([k, list]) => {
        const [x, y] = k.split(',').map(Number) as [number, number];
        return (
          <g key={k} pointerEvents="none">
            {list.map((d, i) => (
              <circle key={i} cx={px(x) - 8 + (i % 3) * 8} cy={px(y) - 6 + Math.floor(i / 3) * 10} r={5} fill={TROOP_COLORS[d.kind]} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function Stars({ n, of = 3 }: { n: number; of?: number }) {
  return (
    <span className="bt-stars" aria-label={`${n} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => (
        <span key={i} className={i < n ? 'on' : ''}>
          ★
        </span>
      ))}
    </span>
  );
}

/** Watch a battle. Plays at double speed; tap Skip to jump to the end. */
export function BattlePlayback({ setup, drops, onEnd, skipNow = false }: { setup: BattleSetup; drops: Drop[]; onEnd?: (r: BattleResult) => void; skipNow?: boolean }) {
  const rec = useMemo(() => recordBattle(setup, drops), [setup, drops]);
  const [i, setI] = useState(0);
  const [frac, setFrac] = useState(0);
  const ended = useRef(false);
  const skip = useRef(false);
  if (skipNow) skip.current = true;
  const last = rec.frames.length - 1;
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const msPerTick = (BATTLE_DT * 1000) / 2;
    const tick = (now: number) => {
      const pos = skip.current ? last : (now - start) / msPerTick;
      const k = Math.min(last, Math.floor(pos));
      setI(k);
      setFrac(Math.min(1, pos - k));
      if (k < last) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [rec, last]);
  const frame = rec.frames[Math.max(0, i)];
  const nextF = rec.frames[Math.min(last, i + 1)];
  const targetCount = setup.structures.filter((s) => s.kind !== 'wall').length;
  const down = frame ? setup.structures.filter((s) => s.kind !== 'wall' && (frame.hp[s.id] ?? 1) <= 0).length : 0;
  const pct = targetCount ? Math.floor((100 * down) / targetCount) : 0;
  const coreDown = frame ? (frame.hp[0] ?? 1) <= 0 : false;
  const stars = starsFor(pct, coreDown);
  const prevStars = useRef(0);
  useEffect(() => {
    if (stars > prevStars.current) play('rank');
    prevStars.current = stars;
  }, [stars]);
  useEffect(() => {
    if (i >= last && !ended.current) {
      ended.current = true;
      onEnd?.(rec.result);
    }
  }, [i, last, rec.result, onEnd]);
  // Effects: buildings blow up, troops fall, turrets fire. Only while it plays, not when skipped.
  const svgRef = useRef<SVGSVGElement>(null);
  const lastFx = useRef(0);
  const lastZap = useRef(0);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || skip.current || i <= lastFx.current) return;
    const from = lastFx.current;
    lastFx.current = i;
    if (i - from > 4) return;
    const box = el.getBoundingClientRect();
    const scale = box.width / (SPAN * C);
    const at = (x: number, y: number) => ({ x: box.left + px(x) * scale, y: box.top + px(y) * scale });
    const a = rec.frames[from];
    const b = rec.frames[i];
    if (!a || !b) return;
    let big = false;
    for (const st of setup.structures) {
      if ((a.hp[st.id] ?? 1) > 0 && (b.hp[st.id] ?? 1) <= 0) {
        const p = at(st.x, st.y);
        const color = st.kind === 'core' ? '#7ff5d6' : st.kind === 'wall' ? '#6aa7e6' : st.kind === 'turret' ? '#ff7a59' : '#f2b84b';
        fx.burst(p.x, p.y, color, st.kind === 'core' ? 40 : st.kind === 'wall' ? 8 : 18);
        if (st.kind !== 'wall') {
          fx.float(p.x, p.y - 10, st.kind === 'core' ? 'CORE DOWN!' : 'Destroyed!', color);
          big = true;
        }
        if (st.kind === 'core') fx.shake();
      }
    }
    b.troops.forEach((t, k) => {
      if (a.troops[k]?.alive && !t.alive) {
        const p = at(t.x, t.y);
        fx.burst(p.x, p.y, TROOP_COLORS[rec.kinds[k]!], 5);
      }
    });
    if (big) play('boom');
    else if (b.shots.length && performance.now() - lastZap.current > 450) {
      lastZap.current = performance.now();
      play('zap');
    }
  }, [i, rec, setup]);
  if (!frame || !nextF) return null;
  const hitIds = new Set(frame.troops.filter((t) => t.alive && t.hitting !== null).map((t) => t.hitting!));
  return (
    <div className="battle-wrap">
      <div className="bt-top">
        <Stars n={stars} />
        <strong>{pct}%</strong>
        <span className="muted small">{Math.max(0, Math.ceil(frame.t))}s</span>
      </div>
      <svg ref={svgRef} className="battle-board" viewBox={`0 0 ${SPAN * C} ${SPAN * C}`} role="img" aria-label={`Battle: ${pct}% destroyed, ${stars} stars`}>
        <Grid ring={false} />
        <Structures setup={setup} hp={frame.hp} />
        {[...hitIds].map((id) => {
          const st = setup.structures[id]!;
          if ((frame.hp[id] ?? 0) <= 0) return null;
          return <circle key={`h${id}`} cx={px(st.x) + ((i * 7) % 11) - 5} cy={px(st.y) + ((i * 5) % 11) - 5} r={4 + (i % 3)} className="bt-hit" />;
        })}
        {frame.shots.map((sh, k) => {
          const tur = setup.structures[sh.turret]!;
          const tr = frame.troops[sh.troop]!;
          return <line key={k} x1={px(tur.x)} y1={px(tur.y)} x2={px(tr.x)} y2={px(tr.y)} className="bt-shot" />;
        })}
        {frame.troops.map((tr, k) => {
          if (!tr.on || !tr.alive) return null;
          const n2 = nextF.troops[k]!;
          const x = tr.x + (n2.x - tr.x) * frac;
          const y = tr.y + (n2.y - tr.y) * frac;
          const kind = rec.kinds[k]!;
          const r = kind === 'siege' ? 7 : kind === 'swarm' ? 3.5 : 5;
          return (
            <circle
              key={k}
              cx={px(x) + ((k * 7) % 9) - 4}
              cy={px(y) + ((k * 5) % 9) - 4}
              r={r}
              fill={TROOP_COLORS[kind]}
              className={tr.hitting !== null ? 'bt-troop hitting' : 'bt-troop'}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function TroopPicker({
  setup,
  drops,
  pick,
  onPick,
}: {
  setup: BattleSetup;
  drops: Drop[];
  pick: TroopKind;
  onPick: (k: TroopKind) => void;
}) {
  return (
    <div className="troop-picker" role="radiogroup" aria-label="Troops">
      {TROOP_KINDS.map((k) => {
        const left = setup.army[k].count - drops.filter((d) => d.kind === k).reduce((s, d) => s + d.n, 0);
        return (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={pick === k}
            className={`btn troop${pick === k ? ' selected' : ''}`}
            onClick={() => onPick(k)}
            title={TROOP_INFO[k].text}
          >
            <span className="troop-dot" style={{ background: TROOP_COLORS[k] }} />
            <strong>{TROOP_INFO[k].name}</strong>
            <span className="small">×{left}</span>
          </button>
        );
      })}
    </div>
  );
}
