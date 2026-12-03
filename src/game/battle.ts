// Planned attacks: you drop troop squads around a real base, then the battle plays out on its own.
// Deterministic: the same setup and drops give the same battle on the server and in the browser.
// No Math.random, no trig. The server's result is the one that counts.
import type { Stance } from './combat';
import { LAYOUT_CENTER, LAYOUT_SIZE, type Cell, type Layout } from './layout';

export type TroopKind = Stance;
export const TROOP_KINDS: readonly TroopKind[] = ['strike', 'siege', 'swarm'];

export const TROOP_INFO: Record<TroopKind, { name: string; text: string }> = {
  strike: { name: 'Sparks', text: 'Quick fighters. Go for the nearest building.' },
  siege: { name: 'Rams', text: 'Slow and tough. Go for turrets and smash walls.' },
  swarm: { name: 'Mites', text: 'Tiny and many. Crawl over walls to reach your Generator and Vault.' },
};

export type StructureKind = 'core' | 'turret' | 'tower' | 'wall' | 'generator' | 'vault' | 'raid_camp' | 'pulse_beacon';

export interface Structure {
  id: number;
  kind: StructureKind;
  x: number;
  y: number;
  hp: number;
}

export interface TroopStats {
  count: number;
  hp: number;
  dps: number;
  speed: number;
}

export interface BattleSetup {
  v: 1;
  structures: Structure[];
  turret: { dps: number; range: number };
  army: Record<TroopKind, TroopStats>;
  /** Arc Towers (Node Core 4+): a blast every `every` seconds hits all troops near the target. */
  tower?: { dps: number; range: number; splash: number; every: number };
  /** Hidden mines (Node Core 5+): each goes off once when a troop steps close. */
  mines?: Cell[];
  mine?: { damage: number; radius: number };
}

/** Is this a building that shoots (turrets and Arc Towers)? */
export const isGun = (k: StructureKind) => k === 'turret' || k === 'tower';
export const MINE_TRIGGER = 0.6;
/** One Arc Tower blast hits at most this many troops. */
export const TOWER_MAX_HITS = 4;

export interface Drop {
  kind: TroopKind;
  x: number;
  y: number;
  n: number;
  /** Live battles: the second the squad was dropped. Planned attacks leave it out. */
  at?: number;
}

/** One-tap boosts you fire during a live battle. One of each per battle. */
export type BoostKind = 'surge' | 'emp';
export const BOOST_INFO: Record<BoostKind, { name: string; text: string; radius: number; seconds: number }> = {
  surge: { name: 'Surge', text: 'Troops in the circle hit 60% harder and move faster for 6 seconds.', radius: 2.5, seconds: 6 },
  emp: { name: 'EMP Blast', text: 'Turrets in the circle stop firing for 5 seconds.', radius: 2, seconds: 5 },
};
export const BOOST_KINDS: readonly BoostKind[] = ['surge', 'emp'];

export interface Boost {
  kind: BoostKind;
  x: number;
  y: number;
  at: number;
}

export interface SimOptions {
  boosts?: Boost[];
  /** Live battles: stop here (the player ended it). */
  endAt?: number;
  /** Keep the clock running while the field is empty (the player may still drop more). */
  live?: boolean;
}

export interface BattleResult {
  stars: number;
  destruction: number;
  coreDown: boolean;
  duration: number;
  lost: Record<TroopKind, number>;
}

/** Cells (outside the 7x7 base) where squads can land. */
export const RING_MIN = -1;
export const RING_MAX = LAYOUT_SIZE;
export const MAX_DROPS = 30;
export const BATTLE_DT = 0.25;
export const BATTLE_MAX_S = 90;
const DROP_GAP_S = 0.4;
const MELEE = 1.05;

export function isRingCell(x: number, y: number): boolean {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  if (x < RING_MIN || x > RING_MAX || y < RING_MIN || y > RING_MAX) return false;
  return x === RING_MIN || x === RING_MAX || y === RING_MIN || y === RING_MAX;
}

/** Where the four other buildings stand, first free spot wins. */
const BUILDING_SPOTS: Cell[] = [
  { x: 2, y: 2 },
  { x: 4, y: 4 },
  { x: 4, y: 2 },
  { x: 2, y: 4 },
  { x: 1, y: 1 },
  { x: 5, y: 5 },
  { x: 5, y: 1 },
  { x: 1, y: 5 },
];
const OTHER_BUILDINGS = ['generator', 'vault', 'raid_camp', 'pulse_beacon'] as const;

export interface SetupInput {
  layout: Layout;
  levels: { node_core: number; generator: number; vault: number; walls: number; turrets: number; raid_camp: number; pulse_beacon: number };
  defensePct: number;
  attackerCampLevel: number;
  attackPct: Record<TroopKind, number>;
  revenge?: boolean;
  /** Trained troops ready to fight. Without it, a full camp for the level. */
  owned?: Record<TroopKind, number>;
}

export function armyFor(campLevel: number, attackPct: Record<TroopKind, number>, revenge = false): Record<TroopKind, TroopStats> {
  const c = Math.max(1, campLevel);
  const grow = 100 + 15 * (c - 1);
  const mult = (k: TroopKind) => (grow * (100 + (attackPct[k] ?? 0) + (revenge ? 10 : 0))) / 10000;
  return {
    strike: { count: 4 + c, hp: Math.round(60 * mult('strike')), dps: Math.round(16 * mult('strike')), speed: 2 },
    siege: { count: 1 + Math.ceil(c / 2), hp: Math.round(240 * mult('siege')), dps: Math.round(24 * mult('siege')), speed: 1 },
    swarm: { count: 6 + 2 * c, hp: Math.round(22 * mult('swarm')), dps: Math.round(7 * mult('swarm')), speed: 2.6 },
  };
}

function withCounts(army: Record<TroopKind, TroopStats>, owned?: Record<TroopKind, number>): Record<TroopKind, TroopStats> {
  if (!owned) return army;
  return {
    strike: { ...army.strike, count: Math.max(0, owned.strike) },
    siege: { ...army.siege, count: Math.max(0, owned.siege) },
    swarm: { ...army.swarm, count: Math.max(0, owned.swarm) },
  };
}

export function battleSetup(input: SetupInput): BattleSetup {
  const m = (100 + Math.max(0, input.defensePct)) / 100;
  const L = input.levels;
  const structures: Structure[] = [];
  const taken = new Set<string>([`${LAYOUT_CENTER},${LAYOUT_CENTER}`]);
  structures.push({ id: 0, kind: 'core', x: LAYOUT_CENTER, y: LAYOUT_CENTER, hp: Math.round((880 + 200 * L.node_core) * m) });
  for (const t of input.layout.turrets) {
    structures.push({ id: structures.length, kind: 'turret', x: t.x, y: t.y, hp: Math.round((300 + 50 * L.turrets) * m) });
    taken.add(`${t.x},${t.y}`);
  }
  for (const t of input.layout.towers ?? []) {
    structures.push({ id: structures.length, kind: 'tower', x: t.x, y: t.y, hp: Math.round((400 + 70 * L.turrets) * m) });
    taken.add(`${t.x},${t.y}`);
  }
  const mines = (input.layout.mines ?? []).map((c) => ({ x: c.x, y: c.y }));
  for (const c of mines) taken.add(`${c.x},${c.y}`);
  for (const w of input.layout.walls) {
    structures.push({ id: structures.length, kind: 'wall', x: w.x, y: w.y, hp: Math.round((200 + 60 * L.walls) * m) });
    taken.add(`${w.x},${w.y}`);
  }
  const spots = [...BUILDING_SPOTS];
  for (let y = 0; y < LAYOUT_SIZE; y++) for (let x = 0; x < LAYOUT_SIZE; x++) spots.push({ x, y });
  for (const kind of OTHER_BUILDINGS) {
    const spot = spots.find((s) => !taken.has(`${s.x},${s.y}`));
    if (!spot) break;
    taken.add(`${spot.x},${spot.y}`);
    structures.push({ id: structures.length, kind, x: spot.x, y: spot.y, hp: Math.round((320 + 90 * L[kind]) * m) });
  }
  const setup: BattleSetup = {
    v: 1,
    structures,
    turret: { dps: Math.round((32 + 8 * L.turrets) * m), range: 3 },
    army: withCounts(armyFor(input.attackerCampLevel, input.attackPct, input.revenge), input.owned),
  };
  if (structures.some((s) => s.kind === 'tower')) setup.tower = { dps: Math.round((10 + 3 * L.turrets) * m), range: 3.5, splash: 1, every: 1.5 };
  if (mines.length) {
    setup.mines = mines;
    setup.mine = { damage: Math.round((50 + 12 * L.node_core) * m), radius: 1.2 };
  }
  return setup;
}

/** Null when the drops are fine, otherwise why not. */
export function checkDrops(setup: BattleSetup, drops: Drop[]): string | null {
  if (!Array.isArray(drops) || drops.length === 0) return 'Drop at least one squad.';
  if (drops.length > MAX_DROPS) return `Up to ${MAX_DROPS} drops.`;
  const used: Record<TroopKind, number> = { strike: 0, siege: 0, swarm: 0 };
  const timed = drops.filter((d) => d && d.at !== undefined).length;
  if (timed !== 0 && timed !== drops.length) return 'Bad drop times.';
  for (const d of drops) {
    if (!d || !TROOP_KINDS.includes(d.kind)) return 'Unknown troop.';
    if (!isRingCell(d.x, d.y)) return 'Troops land only on the edge around the base.';
    if (!Number.isInteger(d.n) || d.n < 1) return 'Bad squad size.';
    if (d.at !== undefined && (!Number.isFinite(d.at) || d.at < 0 || d.at > BATTLE_MAX_S || Math.round(d.at / BATTLE_DT) * BATTLE_DT !== d.at)) {
      return 'Bad drop time.';
    }
    used[d.kind] += d.n;
    if (used[d.kind] > setup.army[d.kind].count) return `You only have ${setup.army[d.kind].count} ${TROOP_INFO[d.kind].name}.`;
  }
  return null;
}

/** Null when the boosts are fine. */
export function checkBoosts(boosts: Boost[]): string | null {
  if (!Array.isArray(boosts)) return 'Bad boosts.';
  const seen = new Set<string>();
  for (const b of boosts) {
    if (!b || !BOOST_KINDS.includes(b.kind)) return 'Unknown boost.';
    if (seen.has(b.kind)) return 'Each boost works once per battle.';
    seen.add(b.kind);
    if (![b.x, b.y, b.at].every(Number.isFinite) || b.x < RING_MIN || b.x > RING_MAX || b.y < RING_MIN || b.y > RING_MAX) return 'Bad boost spot.';
    if (b.at < 0 || b.at > BATTLE_MAX_S || Math.round(b.at / BATTLE_DT) * BATTLE_DT !== b.at) return 'Bad boost time.';
  }
  return null;
}

/** The troop kind with the most troops dropped (ties: strike, siege, swarm). */
export function mainKind(drops: Drop[]): TroopKind {
  const sum: Record<TroopKind, number> = { strike: 0, siege: 0, swarm: 0 };
  for (const d of drops) sum[d.kind] += d.n;
  return TROOP_KINDS.reduce((best, k) => (sum[k] > sum[best] ? k : best), 'strike' as TroopKind);
}

export function starsFor(destruction: number, coreDown: boolean): number {
  return (destruction >= 50 ? 1 : 0) + (coreDown ? 1 : 0) + (destruction >= 100 ? 1 : 0);
}

export interface Troop {
  id: number;
  kind: TroopKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  spawnAt: number;
  alive: boolean;
  spawned: boolean;
  target: number | null;
  /** What it is hitting this tick: a structure id, or null while walking. */
  hitting: number | null;
}

export interface TickState {
  t: number;
  troops: readonly Troop[];
  hp: readonly number[];
  shots: { turret: number; troop: number }[];
  /** Area hits this tick: Arc Tower blasts and mines going off. */
  blasts: { kind: 'tower' | 'mine'; x: number; y: number; r: number }[];
}

const NEIGHBOURS: Cell[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
const SPAN = RING_MAX - RING_MIN + 1;
const idx = (x: number, y: number) => (y - RING_MIN) * SPAN + (x - RING_MIN);
const inBoard = (x: number, y: number) => x >= RING_MIN && x <= RING_MAX && y >= RING_MIN && y <= RING_MAX;

/** Run the battle. onTick, if given, sees every step (the browser uses it to draw the fight). */
export function simulate(setup: BattleSetup, drops: Drop[], onTick?: (s: TickState) => void, opts: SimOptions = {}): BattleResult {
  const boosts = opts.boosts ?? [];
  const active = (kind: BoostKind, t: number, x: number, y: number) =>
    boosts.some((b) => b.kind === kind && t > b.at && t <= b.at + BOOST_INFO[kind].seconds && (b.x - x) ** 2 + (b.y - y) ** 2 <= BOOST_INFO[kind].radius ** 2);
  const S = setup.structures;
  const hp = S.map((s) => s.hp);
  const wallAt = new Map<number, number>();
  for (const s of S) if (s.kind === 'wall') wallAt.set(idx(s.x, s.y), s.id);
  const targets = S.filter((s) => s.kind !== 'wall');
  const troops: Troop[] = [];
  drops.forEach((d, i) => {
    const st = setup.army[d.kind];
    for (let j = 0; j < d.n; j++) {
      troops.push({
        id: troops.length,
        kind: d.kind,
        x: d.x,
        y: d.y,
        hp: st.hp,
        maxHp: st.hp,
        spawnAt: (d.at ?? i * DROP_GAP_S) + j * 0.1,
        alive: true,
        spawned: false,
        target: null,
        hitting: null,
      });
    }
  });
  const turretTarget = new Map<number, number>();
  const towerReady = new Map<number, number>();
  const minesLeft = (setup.mines ?? []).map((c) => ({ ...c, live: true }));
  let epoch = 0;
  const fields = new Map<string, Float64Array>();

  // Cost to reach a target from every cell. Walls cost extra (you have to break them) unless you crawl over.
  function field(targetId: number, overWalls: boolean): Float64Array {
    const key = `${targetId}|${overWalls ? 1 : 0}|${epoch}`;
    const hit = fields.get(key);
    if (hit) return hit;
    const tg = S[targetId]!;
    const dist = new Float64Array(SPAN * SPAN).fill(Infinity);
    const done = new Uint8Array(SPAN * SPAN);
    dist[idx(tg.x, tg.y)] = 0;
    for (;;) {
      let best = -1;
      for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i]! < Infinity && (best < 0 || dist[i]! < dist[best]!)) best = i;
      if (best < 0) break;
      done[best] = 1;
      const bx = (best % SPAN) + RING_MIN;
      const by = Math.floor(best / SPAN) + RING_MIN;
      // Stepping from neighbour n into `best` costs whatever `best` costs to enter.
      const w = wallAt.get(best);
      const enter = best === idx(tg.x, tg.y) ? 1 : w !== undefined && hp[w]! > 0 && !overWalls ? 5 : 1;
      for (const nb of NEIGHBOURS) {
        const nx = bx + nb.x;
        const ny = by + nb.y;
        if (!inBoard(nx, ny)) continue;
        const ni = idx(nx, ny);
        const nd = dist[best]! + enter;
        if (nd < dist[ni]!) dist[ni] = nd;
      }
    }
    fields.set(key, dist);
    return dist;
  }

  function pickTarget(tr: Troop): number | null {
    let pool = targets.filter((s) => hp[s.id]! > 0);
    if (tr.kind === 'siege') {
      const t = pool.filter((s) => isGun(s.kind));
      if (t.length) pool = t;
    } else if (tr.kind === 'swarm') {
      const t = pool.filter((s) => !isGun(s.kind));
      if (t.length) pool = t;
    }
    let best: Structure | null = null;
    let bestD = Infinity;
    for (const s of pool) {
      const d = (s.x - tr.x) ** 2 + (s.y - tr.y) ** 2;
      if (d < bestD - 1e-9) {
        bestD = d;
        best = s;
      }
    }
    return best ? best.id : null;
  }

  const totalTargets = targets.length;
  let destroyed = 0;
  const lost: Record<TroopKind, number> = { strike: 0, siege: 0, swarm: 0 };
  const hurt = (tr: Troop, dmg: number) => {
    if (!tr.alive) return;
    tr.hp = Math.max(0, tr.hp - dmg);
    if (tr.hp === 0) {
      tr.alive = false;
      lost[tr.kind]++;
    }
  };
  const near = (x: number, y: number, r: number) =>
    troops.filter((tr) => tr.alive && tr.spawned && (tr.x - x) ** 2 + (tr.y - y) ** 2 <= r * r);
  const lastSpawn = troops.reduce((m, tr) => Math.max(m, tr.spawnAt), 0);
  let t = 0;
  const destroy = (id: number) => {
    if (S[id]!.kind === 'wall') epoch++;
    else destroyed++;
  };

  while (t < BATTLE_MAX_S) {
    t = Math.round((t + BATTLE_DT) * 1000) / 1000;
    const shots: { turret: number; troop: number }[] = [];
    const blasts: TickState['blasts'] = [];
    for (const tr of troops) {
      if (!tr.alive) continue;
      if (!tr.spawned) {
        if (tr.spawnAt > t) continue;
        tr.spawned = true;
      }
      tr.hitting = null;
      if (tr.target === null || hp[tr.target]! <= 0) tr.target = pickTarget(tr);
      if (tr.target === null) continue;
      const base = setup.army[tr.kind];
      const surged = active('surge', t, tr.x, tr.y);
      const stats = surged ? { ...base, dps: base.dps * 1.6, speed: base.speed * 1.4 } : base;
      const tg = S[tr.target]!;
      const dt2 = Math.sqrt((tg.x - tr.x) ** 2 + (tg.y - tr.y) ** 2);
      const strike = (id: number, mult = 1) => {
        tr.hitting = id;
        hp[id] = Math.max(0, hp[id]! - stats.dps * mult * BATTLE_DT);
        if (hp[id] === 0) destroy(id);
      };
      if (dt2 <= MELEE) {
        strike(tr.target);
        continue;
      }
      const cx = Math.round(tr.x);
      const cy = Math.round(tr.y);
      const f = field(tr.target, tr.kind === 'swarm');
      let next: Cell | null = null;
      let nextCost = Infinity;
      for (const nb of NEIGHBOURS) {
        const nx = cx + nb.x;
        const ny = cy + nb.y;
        if (!inBoard(nx, ny)) continue;
        const ni = idx(nx, ny);
        const w = wallAt.get(ni);
        const enter = w !== undefined && hp[w]! > 0 && tr.kind !== 'swarm' ? 5 : 1;
        const c = f[ni]! + enter;
        if (c < nextCost) {
          nextCost = c;
          next = { x: nx, y: ny };
        }
      }
      if (!next) continue;
      const w = wallAt.get(idx(next.x, next.y));
      if (w !== undefined && hp[w]! > 0 && tr.kind !== 'swarm' && Math.abs(next.x - tr.x) + Math.abs(next.y - tr.y) <= MELEE + 0.5) {
        strike(w, tr.kind === 'siege' ? 3 : 1);
        continue;
      }
      // Walk toward the middle of the next cell.
      const dx = next.x - tr.x;
      const dy = next.y - tr.y;
      const len = Math.sqrt(dx * dx + dy * dy);
      const step = Math.min(len, stats.speed * BATTLE_DT);
      if (len > 0) {
        tr.x = Math.round((tr.x + (dx / len) * step) * 1000) / 1000;
        tr.y = Math.round((tr.y + (dy / len) * step) * 1000) / 1000;
      }
    }
    // Mines go off under the first troop that steps close, hitting everything around.
    if (setup.mine) {
      for (const mn of minesLeft) {
        if (!mn.live || near(mn.x, mn.y, MINE_TRIGGER).length === 0) continue;
        mn.live = false;
        for (const tr of near(mn.x, mn.y, setup.mine.radius)) hurt(tr, setup.mine.damage);
        blasts.push({ kind: 'mine', x: mn.x, y: mn.y, r: setup.mine.radius });
      }
    }
    // Arc Towers blast the nearest troop and everything around it, once a second.
    if (setup.tower) {
      const tw = setup.tower;
      for (const s of S) {
        if (s.kind !== 'tower' || hp[s.id]! <= 0) continue;
        if (active('emp', t, s.x, s.y) || (towerReady.get(s.id) ?? 0) > t + 1e-9) continue;
        let best: Troop | null = null;
        let bestD = Infinity;
        for (const tr of near(s.x, s.y, tw.range)) {
          const d = (tr.x - s.x) ** 2 + (tr.y - s.y) ** 2;
          if (d < bestD - 1e-9) {
            bestD = d;
            best = tr;
          }
        }
        if (!best) continue;
        towerReady.set(s.id, Math.round((t + tw.every) * 1000) / 1000);
        const bx = best.x;
        const by = best.y;
        shots.push({ turret: s.id, troop: best.id });
        const hit = near(bx, by, tw.splash)
          .map((tr) => ({ tr, d: (tr.x - bx) ** 2 + (tr.y - by) ** 2 }))
          .sort((p, q) => p.d - q.d || p.tr.id - q.tr.id)
          .slice(0, TOWER_MAX_HITS);
        for (const h of hit) hurt(h.tr, tw.dps * tw.every);
        blasts.push({ kind: 'tower', x: bx, y: by, r: tw.splash });
      }
    }
    // Turrets fire at the nearest troop in range and stay on it while it is in range.
    for (const s of S) {
      if (s.kind !== 'turret' || hp[s.id]! <= 0) continue;
      if (active('emp', t, s.x, s.y)) continue;
      const r2 = setup.turret.range ** 2;
      let cur = turretTarget.get(s.id);
      const curT = cur !== undefined ? troops[cur] : undefined;
      if (!curT || !curT.alive || (curT.x - s.x) ** 2 + (curT.y - s.y) ** 2 > r2) {
        cur = undefined;
        let bestD = Infinity;
        for (const tr of troops) {
          if (!tr.alive || !tr.spawned) continue;
          const d = (tr.x - s.x) ** 2 + (tr.y - s.y) ** 2;
          if (d <= r2 && d < bestD - 1e-9) {
            bestD = d;
            cur = tr.id;
          }
        }
      }
      if (cur === undefined) {
        turretTarget.delete(s.id);
        continue;
      }
      turretTarget.set(s.id, cur);
      const tr = troops[cur]!;
      tr.hp = Math.max(0, tr.hp - setup.turret.dps * BATTLE_DT);
      shots.push({ turret: s.id, troop: cur });
      if (tr.hp === 0) {
        tr.alive = false;
        lost[tr.kind]++;
      }
    }
    onTick?.({ t, troops, hp, shots, blasts });
    if (destroyed >= totalTargets) break;
    if (opts.endAt !== undefined && t >= opts.endAt) break;
    if (!opts.live && t > lastSpawn && troops.every((tr) => !tr.alive)) break;
  }

  const destruction = totalTargets ? Math.floor((100 * destroyed) / totalTargets) : 0;
  const coreDown = hp[0] === 0;
  return { stars: starsFor(destruction, coreDown), destruction, coreDown, duration: t, lost };
}

/** A sensible plan the game uses for quick raids and computer crews: everyone from one side, middle lane. */
export function autoDrops(setup: BattleSetup, from: Stance): Drop[] {
  const side: Record<Stance, Cell> = { strike: { x: RING_MIN, y: LAYOUT_CENTER }, siege: { x: LAYOUT_CENTER, y: RING_MAX }, swarm: { x: RING_MAX, y: LAYOUT_CENTER } };
  const at = side[from];
  return TROOP_KINDS.filter((k) => setup.army[k].count > 0).map((k) => ({ kind: k, x: at.x, y: at.y, n: Math.min(setup.army[k].count, 40) }));
}
