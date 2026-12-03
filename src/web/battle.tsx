// The battle board: plan where your troops land, then watch the fight play out.
// The browser runs the same battle code as the server, so the replay matches the result.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BATTLE_DT,
  BATTLE_MAX_S,
  BOOST_INFO,
  BOOST_KINDS,
  type Boost,
  type BoostKind,
  type SimOptions,
  type BattleResult,
  type BattleSetup,
  type Drop,
  RING_MAX,
  RING_MIN,
  type StructureKind,
  type TickState,
  TROOP_INFO,
  TROOP_KINDS,
  TROOP_UNLOCK,
  type TroopKind,
  countOf,
  isRingCell,
  simulate,
  starsFor,
} from '../game';
import { play } from './sfx';
import { fx } from './fx';

const C = 36;
const SPAN = RING_MAX - RING_MIN + 1;
const px = (v: number) => (v - RING_MIN) * C + C / 2;

export const TROOP_COLORS: Record<TroopKind, string> = { strike: '#f2b84b', siege: '#ff7a59', swarm: '#c9a7ff', arcer: '#6fe0ff', mender: '#7dffa1' };
/** How many troops one tap drops. */
export const SQUAD: Record<TroopKind, number> = { strike: 3, siege: 1, swarm: 5, arcer: 2, mender: 1 };

const LABEL: Partial<Record<StructureKind, string>> = { generator: 'G', vault: 'V', raid_camp: 'R', pulse_beacon: 'P' };

interface Frame {
  t: number;
  troops: { x: number; y: number; alive: boolean; on: boolean; hp: number; hitting: number | null }[];
  hp: number[];
  shots: { turret: number; troop: number }[];
  blasts: TickState['blasts'];
  heals: number[];
}

export function recordBattle(
  setup: BattleSetup,
  drops: Drop[],
  opts: SimOptions = {},
): { frames: Frame[]; result: BattleResult; kinds: TroopKind[]; maxHp: number[] } {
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
      blasts: s.blasts,
      heals: s.heals,
    });
  }, opts);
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
            ) : s.kind === 'tower' ? (
              <>
                <polygon points={`${cx},${cy - 16} ${cx + 14},${cy} ${cx},${cy + 16} ${cx - 14},${cy}`} />
                <path d={`M${cx + 2} ${cy - 9} L${cx - 4} ${cy + 1} L${cx + 1} ${cy + 1} L${cx - 2} ${cy + 9} L${cx + 5} ${cy - 2} L${cx} ${cy - 2} Z`} className="bt-tower-bolt" />
              </>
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

function useBattleNumbers(setup: BattleSetup, frame: Frame | undefined) {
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
  return { pct, stars };
}

/** Explosions, puffs and sounds as the fight moves from one frame to the next. */
function useBattleFx(svgRef: React.RefObject<SVGSVGElement | null>, setup: BattleSetup, rec: Recorded, i: number, off: boolean) {
  const lastFx = useRef(-1);
  const lastZap = useRef(0);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || off || i <= lastFx.current) {
      if (i < lastFx.current) lastFx.current = i;
      return;
    }
    const from = Math.max(0, lastFx.current);
    lastFx.current = i;
    if (i - from > 4 || i === from) return;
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
        const color = st.kind === 'core' ? '#7ff5d6' : st.kind === 'wall' ? '#6aa7e6' : st.kind === 'turret' ? '#ff7a59' : st.kind === 'tower' ? '#8fd3ff' : '#f2b84b';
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
    for (let j = from + 1; j <= i; j++) {
      for (const bl of rec.frames[j]?.blasts ?? []) {
        if (bl.kind !== 'mine') continue;
        const p = at(bl.x, bl.y);
        fx.burst(p.x, p.y, '#ffd166', 26);
        fx.float(p.x, p.y - 10, 'Mine!', '#ffd166');
        big = true;
      }
    }
    if (big) play('boom');
    else if (b.shots.length && performance.now() - lastZap.current > 450) {
      lastZap.current = performance.now();
      play('zap');
    }
  }, [svgRef, setup, rec, i, off]);
}

type Recorded = ReturnType<typeof recordBattle>;

/** The battlefield at one moment, smoothly between two frames. */
function Field({
  svgRef,
  setup,
  rec,
  i,
  frac,
  label,
  onCell,
  ring,
  boosts = [],
  aim,
}: {
  svgRef: React.RefObject<SVGSVGElement | null>;
  setup: BattleSetup;
  rec: Recorded;
  i: number;
  frac: number;
  label: string;
  onCell?: (x: number, y: number) => void;
  ring?: boolean;
  boosts?: Boost[];
  aim?: BoostKind | null;
}) {
  const frame: Frame | undefined = i >= 0 ? rec.frames[Math.min(i, rec.frames.length - 1)] : undefined;
  const nextF = rec.frames[Math.min(rec.frames.length - 1, i + 1)];
  const now = frame?.t ?? 0;
  const hitIds = frame ? new Set(frame.troops.filter((t) => t.alive && t.hitting !== null).map((t) => t.hitting!)) : new Set<number>();
  const tapBoard = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!aim || !onCell) return;
    const box = e.currentTarget.getBoundingClientRect();
    const scale = (SPAN * C) / box.width;
    const x = Math.round(((e.clientX - box.left) * scale - C / 2) / C) + RING_MIN;
    const y = Math.round(((e.clientY - box.top) * scale - C / 2) / C) + RING_MIN;
    onCell(x, y);
  };
  return (
    <svg ref={svgRef} className={`battle-board${aim ? ' aiming' : ''}`} viewBox={`0 0 ${SPAN * C} ${SPAN * C}`} role="img" aria-label={label} onClick={tapBoard}>
      <Grid ring={Boolean(ring)} onRing={aim ? undefined : onCell} />
      <Structures setup={setup} hp={frame?.hp ?? setup.structures.map((s) => s.hp)} />
      {boosts
        .filter((b) => now > b.at && now <= b.at + BOOST_INFO[b.kind].seconds)
        .map((b) => (
          <circle key={b.kind} cx={px(b.x)} cy={px(b.y)} r={BOOST_INFO[b.kind].radius * C} className={`bt-boost bt-boost-${b.kind}`} />
        ))}
      {frame &&
        [...hitIds].map((id) => {
          const st = setup.structures[id]!;
          if ((frame.hp[id] ?? 0) <= 0) return null;
          return <circle key={`h${id}`} cx={px(st.x) + ((i * 7) % 11) - 5} cy={px(st.y) + ((i * 5) % 11) - 5} r={4 + (i % 3)} className="bt-hit" />;
        })}
      {frame?.shots.map((sh, k) => {
        const tur = setup.structures[sh.turret]!;
        const tr = frame.troops[sh.troop]!;
        return <line key={k} x1={px(tur.x)} y1={px(tur.y)} x2={px(tr.x)} y2={px(tr.y)} className={tur.kind === 'tower' ? 'bt-shot bt-arc' : 'bt-shot'} />;
      })}
      {[0, 1, 2].flatMap((back) =>
        (rec.frames[i - back]?.blasts ?? []).map((bl, k) => (
          <circle
            key={`b${back}-${k}`}
            cx={px(bl.x)}
            cy={px(bl.y)}
            r={bl.r * C * (0.6 + 0.2 * back)}
            className={`bt-blast bt-blast-${bl.kind}`}
            style={{ opacity: 0.8 - 0.25 * back }}
          />
        )),
      )}
      {frame &&
        nextF &&
        frame.troops.map((tr, k) => {
          if (!tr.on || !tr.alive) return null;
          const n2 = nextF.troops[k]!;
          const x = tr.x + (n2.x - tr.x) * frac;
          const y = tr.y + (n2.y - tr.y) * frac;
          const kind = rec.kinds[k]!;
          const r = kind === 'siege' ? 7 : kind === 'swarm' ? 3.5 : kind === 'mender' ? 6 : 5;
          return (
            <circle
              key={k}
              cx={px(x) + ((k * 7) % 9) - 4}
              cy={px(y) + ((k * 5) % 9) - 4}
              r={r}
              fill={TROOP_COLORS[kind]}
              className={tr.hitting !== null ? 'bt-troop hitting' : frame.heals.includes(k) ? 'bt-troop healing' : 'bt-troop'}
            />
          );
        })}
    </svg>
  );
}

/** Watch a battle again. Plays at double speed. */
export function BattlePlayback({
  setup,
  drops,
  boosts,
  endAt,
  onEnd,
  skipNow = false,
}: {
  setup: BattleSetup;
  drops: Drop[];
  boosts?: Boost[];
  endAt?: number;
  onEnd?: (r: BattleResult) => void;
  skipNow?: boolean;
}) {
  const rec = useMemo(() => recordBattle(setup, drops, { boosts, endAt }), [setup, drops, boosts, endAt]);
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
  const { pct, stars } = useBattleNumbers(setup, frame);
  useEffect(() => {
    if (i >= last && !ended.current) {
      ended.current = true;
      onEnd?.(rec.result);
    }
  }, [i, last, rec.result, onEnd]);
  const svgRef = useRef<SVGSVGElement>(null);
  useBattleFx(svgRef, setup, rec, i, skip.current);
  if (!frame) return null;
  return (
    <div className="battle-wrap">
      <div className="bt-top">
        <Stars n={stars} />
        <strong>{pct}%</strong>
        <span className="muted small">{Math.max(0, Math.ceil(frame.t))}s</span>
      </div>
      <Field svgRef={svgRef} setup={setup} rec={rec} i={i} frac={frac} label={`Battle: ${pct}% destroyed, ${stars} stars`} boosts={boosts} />
    </div>
  );
}

/**
 * A live battle: the clock starts with your first drop. Tap the edge to drop squads while it runs,
 * and fire each boost once. The browser runs the same battle as the server, which checks every tap.
 */
export function LiveBattle({
  setup,
  onFinish,
  busy,
  control,
}: {
  setup: BattleSetup;
  onFinish: (drops: Drop[], boosts: Boost[], endAt: number) => void;
  busy: boolean;
  /** Lets the sheet end a started battle when it is closed, so a battle cannot be thrown away and retried. */
  control?: React.MutableRefObject<{ started: boolean; end: () => void } | null>;
}) {
  const [drops, setDrops] = useState<Drop[]>([]);
  const [boosts, setBoosts] = useState<Boost[]>([]);
  const [pick, setPick] = useState<TroopKind>(() => TROOP_KINDS.find((k) => countOf(setup, k) > 0) ?? 'strike');
  const [aim, setAim] = useState<BoostKind | null>(null);
  const [n, setN] = useState(0); // ticks since the first drop
  const [frac, setFrac] = useState(0);
  const [over, setOver] = useState(false);
  const started = drops.length > 0;
  const rec = useMemo(() => recordBattle(setup, drops, { boosts, live: true }), [setup, drops, boosts]);
  const nRef = useRef(0);
  nRef.current = n;
  const overRef = useRef(false);
  const left = (k: TroopKind) => countOf(setup, k) - drops.filter((d) => d.kind === k).reduce((s, d) => s + d.n, 0);
  const allPlaced = TROOP_KINDS.every((k) => left(k) <= 0);

  // The clock: 1.5x speed, starting at the first drop.
  useEffect(() => {
    if (!started || over) return;
    let raf = 0;
    const msPerTick = (BATTLE_DT * 1000) / 1.5;
    let base = performance.now() - nRef.current * msPerTick;
    const tick = (now: number) => {
      if (overRef.current) return;
      const pos = (now - base) / msPerTick;
      const k = Math.floor(pos);
      if (k > nRef.current + 8) base = now - nRef.current * msPerTick; // the tab slept: do not jump ahead
      setN(Math.min(k, rec.frames.length));
      setFrac(Math.min(1, pos - k));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, over]);

  const frame = n > 0 ? rec.frames[Math.min(n, rec.frames.length) - 1] : undefined;
  const { pct, stars } = useBattleNumbers(setup, frame);
  const svgRef = useRef<SVGSVGElement>(null);
  useBattleFx(svgRef, setup, rec, n - 1, false);

  // When the battle is over: everything destroyed, time is up, or every troop is placed and down.
  const lastSpawn = drops.reduce((m, d) => Math.max(m, (d.at ?? 0) + (d.n - 1) * 0.1), 0);
  const allDown = frame ? frame.troops.every((t) => !t.alive) : false;
  const finished =
    started &&
    (n >= rec.frames.length || pct >= 100 || (allPlaced && frame !== undefined && frame.t > lastSpawn && allDown));
  const end = (at: number) => {
    if (overRef.current) return;
    overRef.current = true;
    setOver(true);
    onFinish(drops, boosts, at);
  };
  if (control) control.current = { started, end: () => end(frame?.t ?? BATTLE_DT) };
  useEffect(() => {
    if (finished && frame) end(frame.t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const now = n * BATTLE_DT;
  function onCell(x: number, y: number) {
    if (over) return;
    if (aim) {
      if (x < RING_MIN || x > RING_MAX || y < RING_MIN || y > RING_MAX) return;
      if (!started) return;
      setBoosts((b) => [...b, { kind: aim, x, y, at: now }]);
      setAim(null);
      play(aim === 'emp' ? 'zap' : 'rank');
      return;
    }
    if (!isRingCell(x, y)) return;
    let k = pick;
    if (left(k) <= 0) {
      const other = TROOP_KINDS.find((t) => left(t) > 0);
      if (!other) return;
      k = other;
      setPick(other);
    }
    setDrops((list) => [...list, { kind: k, x, y, n: Math.min(SQUAD[k], left(k)), at: list.length ? now : 0 }]);
    play('tap');
  }

  const timeLeft = Math.max(0, BATTLE_MAX_S - now);
  return (
    <div className="battle-wrap live">
      <div className="bt-top">
        <Stars n={stars} />
        <strong>{pct}%</strong>
        <span className={`bt-clock${timeLeft < 15 && started ? ' low' : ''}`}>{started ? `${Math.ceil(timeLeft)}s` : 'Ready'}</span>
      </div>
      <p className="small bt-say">
        {aim
          ? `Tap the base to fire ${BOOST_INFO[aim].name}.`
          : !started
            ? 'The battle starts with your first drop. Tap a glowing square around their base.'
            : allPlaced
              ? 'All troops are in. Fire your boosts!'
              : 'Keep dropping squads where they help most.'}
      </p>
      <Field
        svgRef={svgRef}
        setup={setup}
        rec={rec}
        i={n - 1}
        frac={frac}
        label={`Live battle: ${pct}% destroyed, ${stars} stars`}
        onCell={onCell}
        ring={!over}
        boosts={boosts}
        aim={aim}
      />
      <TroopPicker setup={setup} drops={drops} pick={pick} onPick={(k) => { setAim(null); setPick(k); }} />
      <div className="boost-row">
        {BOOST_KINDS.map((b) => {
          const used = boosts.some((x) => x.kind === b);
          return (
            <button
              key={b}
              type="button"
              className={`btn boost boost-${b}${aim === b ? ' selected' : ''}`}
              disabled={used || !started || over}
              onClick={() => setAim(aim === b ? null : b)}
              title={BOOST_INFO[b].text}
            >
              {b === 'surge' ? '⚡' : '✺'} {BOOST_INFO[b].name}
              {used ? ' (used)' : ''}
            </button>
          );
        })}
      </div>
      {started && !over && (
        <button type="button" className="btn ghost wide" disabled={busy} onClick={() => frame && end(frame.t)}>
          End battle
        </button>
      )}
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
      {TROOP_KINDS.filter((k) => countOf(setup, k) > 0 || TROOP_UNLOCK[k] === 1).map((k) => {
        const left = countOf(setup, k) - drops.filter((d) => d.kind === k).reduce((s, d) => s + d.n, 0);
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
