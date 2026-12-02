// The Wastes: a top-down world you walk around. Find data shards, challenge node gyms.
import { type ReactElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CAMPAIGN_ZONES,
  type DefenseMix,
  type Point,
  STANCES,
  type Stance,
  type UnitKind,
  UNITS,
  WORLD_H,
  WORLD_W,
  attackPower,
  boosted,
  buildWorld,
  findPath,
  GOLD_SHARD_MULT,
  HUNTER_CHASE_MS,
  HUNTER_COOLDOWN_MS,
  HUNTER_GIVE_UP,
  HUNTER_SIGHT,
  EMP_MS,
  ZAP_SIGNAL_POINTS,
  gymStageAt,
  hunterRoutes,
  patrolAt,
  periodDay,
  stancePct,
  tileAt,
  walkable,
  zoneOf,
} from '../../game';
import { ApiFailure, api, type MapBase, type RaidResponse } from '../api';
import { BattleScene, PowerPreview, Stars, UnitArt } from '../art';
import { Sheet } from '../chrome';
import { MIX_NAMES, STANCE_NAMES, duration, n } from '../format';
import { centerOf, fx } from '../fx';
import { useGame } from '../game';
import { EventBanner } from '../events';
import { takeGoalTarget } from '../goal';
import { buzz, play } from '../sfx';
import { RaidConfirm, type RaidBattle } from '../raid';
import { RaidResult } from './RaidResult';
import { useArmy } from '../army';

interface GymView {
  stage: number;
  name: string;
  zone: string;
  boss: boolean;
  mix: DefenseMix;
  defense: number;
  rewardCore: number;
  rewardPulse: number;
  stars: number;
  unlocked: boolean;
}

interface CampaignResponse {
  stages: GymView[];
  energy: number;
  energyMax: number;
  nextEnergyAt: number | null;
  openGates: number;
  shards: { index: number; x: number; y: number; gold?: boolean }[];
  shardCore: number;
  raidCampLevel: number;
  attackPct: Record<Stance, number>;
  salvagePct: number;
  strays: { index: number; x: number; y: number; kind: UnitKind; prime?: boolean }[];
  emps?: { zone: number; x: number; y: number }[];
  zapped?: string[];
}

interface AttackResponse {
  stage: number;
  stance: Stance;
  winner: 'attacker' | 'defender';
  attack: number;
  defense: number;
  stars: number;
  bestStars: number;
  rewardCore: number;
  coreKept: number;
  rewardPulse: number;
  unit: { kind: UnitKind; name: string } | null;
  energy: number;
  nextEnergyAt: number | null;
}

export interface WorldBase extends MapBase {
  plot: number;
  locked: boolean;
  growing: boolean;
  visited: boolean;
}

type Dir = 'up' | 'down' | 'left' | 'right';
const DELTA: Record<Dir, Point> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
const KEYS: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
};
const T = 40; // tile size in CSS pixels
const STEP_MS = 150;

const world = buildWorld();
const ROADISH = new Set(['road', 'gate', 'home', 'gym', 'plot']);

function loadPos(id: string): { x: number; y: number; dir: Dir } {
  try {
    const raw = localStorage.getItem(`nodehold.world.${id}`);
    if (raw) {
      const p = JSON.parse(raw) as { x: number; y: number; dir: Dir };
      if (Number.isInteger(p.x) && Number.isInteger(p.y) && walkable(world, p.x, p.y, 3)) return p;
    }
  } catch {
    /* fall through */
  }
  return { ...world.start, dir: 'up' };
}

function savePos(id: string, p: { x: number; y: number; dir: Dir }) {
  try {
    localStorage.setItem(`nodehold.world.${id}`, JSON.stringify(p));
  } catch {
    /* private mode */
  }
}

// Fog of war: tiles you have seen stay revealed (saved on this device).
const FOG_R2 = 17;
function loadFog(id: string): Uint8Array {
  const out = new Uint8Array(WORLD_W * WORLD_H);
  try {
    const raw = localStorage.getItem(`nodehold.fog.${id}`);
    if (raw) {
      const bin = atob(raw);
      for (let i = 0; i < bin.length && i * 8 < out.length; i++) {
        const b = bin.charCodeAt(i);
        for (let k = 0; k < 8 && i * 8 + k < out.length; k++) out[i * 8 + k] = (b >> k) & 1;
      }
    }
  } catch {
    /* fresh fog */
  }
  return out;
}
function saveFog(id: string, fog: Uint8Array) {
  try {
    let s = '';
    for (let i = 0; i < fog.length; i += 8) {
      let b = 0;
      for (let k = 0; k < 8; k++) if (fog[i + k]) b |= 1 << k;
      s += String.fromCharCode(b);
    }
    localStorage.setItem(`nodehold.fog.${id}`, btoa(s));
  } catch {
    /* private mode */
  }
}
/** Reveal around a point. Returns true when anything new came into view. */
function reveal(fog: Uint8Array, p: Point): boolean {
  let changed = false;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (dx * dx + dy * dy > FOG_R2) continue;
      const x = p.x + dx;
      const y = p.y + dy;
      if (x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H) continue;
      const i = y * WORLD_W + x;
      if (!fog[i]) {
        fog[i] = 1;
        changed = true;
      }
    }
  }
  return changed;
}

const MM = 3; // minimap pixels per tile
const NO_EMPS: { x: number; y: number }[] = [];
const MM_COLORS: Record<string, string> = {
  ground: '#173a33',
  fiber: '#1f5a46',
  road: '#3fb89a',
  pylon: '#5b7fa8',
  pool: '#1f6f99',
  wall: '#0a0f16',
  gate: '#ff5c7a',
  gym: '#7fd8ff',
  home: '#f2b84b',
  plot: '#c79bff',
};

/** A small map of everything you have uncovered. Tap it to walk there. */
function localFlag(k: string): boolean {
  try {
    return localStorage.getItem(k) === '1';
  } catch {
    return false;
  }
}

function MiniMap(props: {
  pos: Point;
  fog: Uint8Array | null;
  fogV: number;
  openGates: number;
  gyms: CampaignResponse['stages'];
  bases: WorldBase[];
  emps: { x: number; y: number }[];
  hunters: { x: number; y: number; scared: boolean }[];
  dest: Point | null;
  onTap: (x: number, y: number) => void;
  onHide: () => void;
}) {
  const { pos, fog, fogV, openGates, gyms, bases, emps, hunters, dest, onTap, onHide } = props;
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    g.fillStyle = '#0b121b';
    g.fillRect(0, 0, c.width, c.height);
    for (let y = 0; y < WORLD_H; y++) {
      for (let x = 0; x < WORLD_W; x++) {
        if (!fog || fog[y * WORLD_W + x] !== 1) continue;
        let t: string = tileAt(world, x, y);
        if (t === 'gate' && world.gates.findIndex((p) => p.x === x && p.y === y) < openGates) t = 'road';
        g.fillStyle = MM_COLORS[t] ?? '#173a33';
        g.fillRect(x * MM, y * MM, MM, MM);
      }
    }
    const seen = (p: Point) => fog?.[p.y * WORLD_W + p.x] === 1;
    for (const s of gyms) {
      const p = world.gyms[s.stage - 1];
      if (!p || !seen(p)) continue;
      g.fillStyle = s.stars === 3 ? '#f2b84b' : s.unlocked ? '#7fd8ff' : '#3a4352';
      g.fillRect(p.x * MM - 1, p.y * MM - 1, MM + 2, MM + 2);
    }
    for (const b of bases) {
      const p = world.plots[b.plot];
      if (!p || !seen(p)) continue;
      g.fillStyle = b.wanted ? '#ffd479' : b.revengeRaidId ? '#ff5c7a' : '#c79bff';
      g.fillRect(p.x * MM - 1, p.y * MM - 1, MM + 2, MM + 2);
    }
    for (const p of emps) {
      if (!seen(p)) continue;
      g.fillStyle = '#fff3a8';
      g.fillRect(p.x * MM - 1, p.y * MM - 1, MM + 2, MM + 2);
    }
    // Hunters show only on ground you have seen; scared ones glow blue so you can find them.
    for (const h of hunters) {
      if (!seen(h)) continue;
      g.fillStyle = h.scared ? '#8fd0ff' : '#ff5a6e';
      g.fillRect(h.x * MM - (h.scared ? 1 : 0), h.y * MM - (h.scared ? 1 : 0), MM + (h.scared ? 2 : 0), MM + (h.scared ? 2 : 0));
    }
    if (dest) {
      g.strokeStyle = '#f2b84b';
      g.strokeRect(dest.x * MM - 1.5, dest.y * MM - 1.5, MM + 3, MM + 3);
    }
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(pos.x * MM + MM / 2, pos.y * MM + MM / 2, 3, 0, Math.PI * 2);
    g.fill();
  }, [pos, fog, fogV, openGates, gyms, bases, emps, hunters, dest]);

  // Keep the dot in view: the map scrolls with you on short screens.
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const w = wrap.current;
    if (!w) return;
    w.scrollTop = Math.max(0, pos.y * MM - w.clientHeight / 2);
  }, [pos.y]);

  return (
    <div className="minimap">
      <div className="minimap-scroll" ref={wrap}>
        <canvas
          ref={ref}
          width={WORLD_W * MM}
          height={WORLD_H * MM}
          aria-label="Minimap. Tap a spot to walk there."
          onPointerDown={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            const x = Math.floor(((e.clientX - r.left) / r.width) * WORLD_W);
            const y = Math.floor(((e.clientY - r.top) / r.height) * WORLD_H);
            if (x >= 0 && y >= 0 && x < WORLD_W && y < WORLD_H) onTap(x, y);
          }}
        />
      </div>
      <button type="button" className="minimap-hide" onClick={onHide} aria-label="Hide the minimap">
        ×
      </button>
    </div>
  );
}

export function WorldScreen() {
  const { me, refresh, say, go } = useGame();
  const playerId = me?.player.id ?? 'guest';
  const [data, setData] = useState<CampaignResponse | null>(null);
  const [pos, setPos] = useState(() => loadPos(playerId));
  const [walking, setWalking] = useState(false);
  const [gym, setGym] = useState<number | null>(null);
  const [joined, setJoined] = useState<{ kind: UnitKind; name: string; isNew: boolean; prime?: boolean } | null>(null);
  const [bases, setBases] = useState<WorldBase[]>([]);
  const [target, setTarget] = useState<WorldBase | null>(null);
  const [raidResult, setRaidResult] = useState<{ report: RaidResponse['report']; refunded: boolean; battle?: RaidBattle } | null>(null);
  const basesRef = useRef(bases);
  basesRef.current = bases;
  const [view, setView] = useState({ w: 360, h: 440 });
  const viewRef = useRef<HTMLDivElement>(null);
  const queue = useRef<Point[]>([]);
  const afterWalk = useRef<Point | null>(null);
  const [dest, setDest] = useState<Point | null>(null);
  const [showMap, setShowMap] = useState(() => {
    try {
      return localStorage.getItem('nodehold.minimap') !== '0';
    } catch {
      return true;
    }
  });
  const held = useRef<Dir | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;
  const fog = useRef<Uint8Array | null>(null);
  if (fog.current === null) {
    fog.current = loadFog(playerId);
    reveal(fog.current, pos);
    reveal(fog.current, world.start);
  }
  const [fogV, setFogV] = useState(0);
  const revealed = (x: number, y: number) => x < 0 || y < 0 || x >= WORLD_W || y >= WORLD_H || fog.current?.[y * WORLD_W + x] === 1;
  useEffect(() => {
    const f = fog.current;
    if (!f || !reveal(f, pos)) return;
    setFogV((v) => v + 1);
    const t = window.setTimeout(() => saveFog(playerId, f), 400);
    return () => window.clearTimeout(t);
  }, [pos, playerId]);
  const dataRef = useRef(data);
  dataRef.current = data;
  const collecting = useRef(new Set<number>());
  const tapTileRef = useRef<(x: number, y: number) => void>(() => undefined);
  const basesOpen = useRef(false);
  basesOpen.current = target !== null || raidResult !== null;

  const load = useCallback(async () => {
    try {
      const [camp, b] = await Promise.all([api<CampaignResponse>('GET', '/campaign'), api<{ bases: WorldBase[] }>('GET', '/world/bases')]);
      setData(camp);
      setBases(b.bases);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not load the Wastes.');
    }
  }, [say]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => savePos(playerId, pos), [playerId, pos]);

  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const openGates = data?.openGates ?? 0;

  const collectShard = useCallback(
    async (index: number, at: Point) => {
      if (collecting.current.has(index)) return;
      collecting.current.add(index);
      const el = document.querySelector(`[data-shard="${index}"]`);
      const from = centerOf(el);
      try {
        const r = await api<{ coreKept: number }>('POST', `/world/shards/${index}/collect`);
        play('collect');
        buzz(20);
        fx.burst(from.x, from.y, '#7fd8ff', 12);
        fx.float(from.x, from.y - 20, `+${n(r.coreKept)} Core`);
        fx.fly(from, centerOf(document.getElementById('stat-core')), '#f2b84b', 8);
        setData((d) => (d ? { ...d, shards: d.shards.filter((s) => s.index !== index) } : d));
        window.dispatchEvent(new Event('nodehold:world'));
        void refresh();
      } catch (e) {
        say(e instanceof Error ? e.message : 'Could not pick that up.');
      } finally {
        collecting.current.delete(index);
      }
      void at;
    },
    [refresh, say],
  );

  const recruit = useCallback(
    async (index: number) => {
      if (collecting.current.has(100 + index)) return;
      collecting.current.add(100 + index);
      const from = centerOf(document.querySelector(`[data-stray="${index}"]`));
      try {
        const r = await api<{ kind: UnitKind; name: string; isNew: boolean; prime?: boolean }>('POST', `/world/strays/${index}/recruit`);
        play('rank');
        buzz(40);
        fx.burst(from.x, from.y, '#ffd479', 18);
        setData((d) => (d ? { ...d, strays: d.strays.filter((s) => s.index !== index) } : d));
        window.dispatchEvent(new Event('nodehold:world'));
        setJoined(r);
        void refresh();
      } catch (e) {
        say(e instanceof Error ? e.message : 'That unit could not join.');
      } finally {
        collecting.current.delete(100 + index);
      }
    },
    [refresh, say],
  );

  // EMP spikes: grab one and the hunters in that zone run from you. Touch one to zap it for a bounty.
  const [emp, setEmp] = useState<{ zone: number; until: number } | null>(null);
  const empRef = useRef(emp);
  empRef.current = emp;
  const [empLeft, setEmpLeft] = useState(0);
  useEffect(() => {
    if (!emp) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((emp.until - Date.now()) / 1000));
      setEmpLeft(left);
      if (left === 0) setEmp(null);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [emp]);
  const grabEmp = useCallback(
    async (zone: number) => {
      if (collecting.current.has(200 + zone)) return;
      collecting.current.add(200 + zone);
      const from = centerOf(document.querySelector(`[data-emp="${zone}"]`));
      // Live at once (a hunter standing next to the spike must not catch you while the server answers).
      const live = { zone, until: Date.now() + EMP_MS };
      empRef.current = live;
      setEmp(live);
      try {
        await api('POST', '/world/emp', { zone });
        play('rank');
        buzz(40);
        fx.burst(from.x, from.y, '#8fd0ff', 22);
        setData((d) => (d ? { ...d, emps: (d.emps ?? []).filter((e) => e.zone !== zone) } : d));
        try {
          if (!localStorage.getItem('nodehold.empSeen')) {
            localStorage.setItem('nodehold.empSeen', '1');
            say(`EMP live for ${EMP_MS / 1000} seconds! The Glitch Hunters in this zone are scared of you now. Run into one to zap it for Core.`);
          }
        } catch {
          /* private mode */
        }
      } catch (e) {
        empRef.current = null;
        setEmp(null);
        say(e instanceof Error ? e.message : 'That EMP fizzled.');
      } finally {
        collecting.current.delete(200 + zone);
      }
    },
    [say],
  );

  /** Try to take one step. Returns false when blocked. */
  const step = useCallback(
    (dir: Dir): boolean => {
      const cur = posRef.current;
      const nx = cur.x + DELTA[dir].x;
      const ny = cur.y + DELTA[dir].y;
      const t = tileAt(world, nx, ny);
      if (!walkable(world, nx, ny, dataRef.current?.openGates ?? 0)) {
        setPos({ ...cur, dir });
        if (t === 'gym') {
          const stage = gymStageAt(world, nx, ny);
          if (stage) {
            play('tap');
            setGym(stage);
          }
        } else if (t === 'plot') {
          const b = basesRef.current.find((x) => x.x === nx && x.y === ny);
          if (b) openBase(b);
          else say('An empty plot. A new node may set up here soon.');
        } else if (t === 'gate') {
          const z = world.gates.findIndex((g) => g.x === nx && g.y === ny);
          say(`A firewall gate. Beat the warden of ${CAMPAIGN_ZONES[z] ?? 'this zone'} to open it.`);
        } else if (t === 'home') {
          say('Your node. Head out along the road to find gyms, shards and other bases to raid.');
        }
        return false;
      }
      const next = { x: nx, y: ny, dir };
      posRef.current = next;
      setPos(next);
      const shard = dataRef.current?.shards.find((s) => s.x === nx && s.y === ny);
      if (shard) void collectShard(shard.index, { x: nx, y: ny });
      const stray = dataRef.current?.strays.find((s) => s.x === nx && s.y === ny);
      if (stray) void recruit(stray.index);
      const emp = dataRef.current?.emps?.find((e) => e.x === nx && e.y === ny);
      if (emp) void grabEmp(emp.zone);
      return true;
    },
    [collectShard, recruit, grabEmp, say],
  );

  // One loop drives held keys, the on-screen pad and tap-to-walk paths.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (gym !== null || target !== null || raidResult !== null) return;
      if (queue.current.length > 0) {
        const nextP = queue.current.shift() as Point;
        const cur = posRef.current;
        const dir: Dir = nextP.x > cur.x ? 'right' : nextP.x < cur.x ? 'left' : nextP.y > cur.y ? 'down' : 'up';
        if (!step(dir)) queue.current = [];
        if (queue.current.length === 0) {
          setWalking(false);
          setDest(null);
          if (afterWalk.current !== null) {
            const target = afterWalk.current;
            afterWalk.current = null;
            const c = posRef.current;
            const face: Dir = target.x > c.x ? 'right' : target.x < c.x ? 'left' : target.y > c.y ? 'down' : 'up';
            step(face);
          }
        }
        return;
      }
      if (held.current) {
        setWalking(true);
        step(held.current);
      } else setWalking(false);
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [step, gym, target, raidResult]);

  // Glitch hunters: patrol on a fixed route, chase you when you come close, and take Core if they catch you.
  const [hunters, setHunters] = useState<{ id: string; zone: number; x: number; y: number; chasing: boolean; scared: boolean }[]>([]);
  const zapping = useRef(new Set<string>());
  const zap = useCallback(
    async (hunterId: string, at: Point) => {
      if (zapping.current.has(hunterId)) return;
      zapping.current.add(hunterId);
      setData((d) => (d ? { ...d, zapped: [...(d.zapped ?? []), hunterId] } : d));
      chase.current.delete(hunterId);
      const el = document.querySelector(`[data-hunter="${hunterId}"]`);
      const from = el ? centerOf(el) : centerOf(document.querySelector('.scout'));
      fx.burst(from.x, from.y, '#8fd0ff', 26);
      play('win');
      buzz(60);
      try {
        const r = await api<{ core: number; coreKept: number }>('POST', '/world/zap', { hunterId });
        fx.float(from.x, from.y - 20, `+${n(r.coreKept)} Core`);
        fx.fly(from, centerOf(document.getElementById('stat-core')), '#f2b84b', 10);
        say(`Zapped a Glitch Hunter! +${n(r.coreKept)} Core and +${ZAP_SIGNAL_POINTS} Signal Rating this week.`);
        window.dispatchEvent(new Event('nodehold:world'));
        void refresh();
      } catch (e) {
        // Put it back if the server said no (EMP ran out on the way).
        setData((d) => (d ? { ...d, zapped: (d.zapped ?? []).filter((x) => x !== hunterId) } : d));
        say(e instanceof Error ? e.message : 'The zap missed.');
      } finally {
        zapping.current.delete(hunterId);
      }
      void at;
    },
    [refresh, say],
  );
  const chase = useRef(new Map<string, { pos: Point; last: number; since: number }>());
  const calm = useRef(0);
  const day = me ? periodDay(me.periodId) : 0;
  const caught = useCallback(
    async (zone: number) => {
      chase.current.clear();
      calm.current = Date.now() + HUNTER_COOLDOWN_MS;
      queue.current = [];
      afterWalk.current = null;
      held.current = null;
      const from = centerOf(document.querySelector('.scout'));
      fx.burst(from.x, from.y, '#ff5a6e', 26);
      play('lose');
      buzz(80);
      const home = { ...world.start, dir: 'up' as Dir };
      posRef.current = home;
      setPos(home);
      try {
        const r = await api<{ lost: number }>('POST', '/world/caught', { zone });
        say(
          r.lost > 0
            ? `A Glitch Hunter caught you and grabbed ${n(r.lost)} Core. You are back at the start. Keep moving: you are faster than they are.`
            : 'A Glitch Hunter caught you and sent you back to the start. Your Core was all in the safe share.',
        );
        void refresh();
      } catch {
        say('A Glitch Hunter caught you and sent you back to the start.');
      }
    },
    [refresh, say],
  );
  useEffect(() => {
    if (!me) return;
    const routes = hunterRoutes(day);
    const id = window.setInterval(() => {
      if (gym !== null || target !== null || raidResult !== null || joined !== null) return;
      const now = Date.now();
      const p = posRef.current;
      const gates = dataRef.current?.openGates ?? 0;
      const out: { id: string; zone: number; x: number; y: number; chasing: boolean; scared: boolean }[] = [];
      let hit: number | null = null;
      const e = empRef.current && empRef.current.until > now ? empRef.current : null;
      const gone = new Set(dataRef.current?.zapped ?? []);
      for (const r of routes) {
        if (gone.has(r.id)) continue;
        let c = chase.current.get(r.id);
        const dist = (a: Point) => Math.abs(a.x - p.x) + Math.abs(a.y - p.y);
        if (e && e.zone === r.zone && r.zone <= gates) {
          // Scared: step away from you, a little slower than a chase. Touch it to zap it.
          if (!c) {
            c = { pos: patrolAt(r, now), last: now, since: now };
            chase.current.set(r.id, c);
          }
          c.since = now;
          if (now - c.last >= HUNTER_CHASE_MS * 1.4) {
            let best = c.pos;
            for (const d of [DELTA.up, DELTA.down, DELTA.left, DELTA.right]) {
              const q = { x: c.pos.x + d.x, y: c.pos.y + d.y };
              if (zoneOf(q.y) === r.zone && walkable(world, q.x, q.y, gates) && dist(q) > dist(best)) best = q;
            }
            c.pos = best;
            c.last = now;
          }
          out.push({ id: r.id, zone: r.zone, x: c.pos.x, y: c.pos.y, chasing: false, scared: true });
          if (dist(c.pos) <= 0) void zap(r.id, c.pos);
          continue;
        }
        if (!c) {
          const at = patrolAt(r, now);
          if (now > calm.current && r.zone <= gates && zoneOf(p.y) === r.zone && dist(at) <= HUNTER_SIGHT) {
            c = { pos: at, last: now, since: now };
            chase.current.set(r.id, c);
            play('zap');
            try {
              if (!localStorage.getItem('nodehold.hunterSeen')) {
                localStorage.setItem('nodehold.hunterSeen', '1');
                say('A Glitch Hunter spotted you! Run: if it catches you, it grabs some Core and sends you back to the start.');
              }
            } catch {
              /* private mode */
            }
          } else {
            out.push({ id: r.id, zone: r.zone, x: at.x, y: at.y, chasing: false, scared: false });
            if (at.x === p.x && at.y === p.y && now > calm.current && r.zone <= gates) hit = r.zone;
            continue;
          }
        }
        if (now - c.last >= HUNTER_CHASE_MS) {
          const path = findPath(world, c.pos, p, gates, 80);
          if (path && path.length > 0) c.pos = path[0] as Point;
          c.last = now;
        }
        if (dist(c.pos) > HUNTER_GIVE_UP || zoneOf(p.y) !== r.zone || now - c.since > 15_000) {
          chase.current.delete(r.id);
        }
        out.push({ id: r.id, zone: r.zone, x: c.pos.x, y: c.pos.y, chasing: chase.current.has(r.id), scared: false });
        if (c.pos.x === p.x && c.pos.y === p.y && now > calm.current) hit = r.zone;
      }
      setHunters(out);
      if (hit !== null) void caught(hit);
    }, 100);
    return () => window.clearInterval(id);
  }, [me, day, gym, target, raidResult, joined, caught, zap, say]);

  // When the EMP wears off, scared hunters head back to their routes and leave you be for a moment.
  const hadEmp = useRef(false);
  useEffect(() => {
    if (emp) {
      hadEmp.current = true;
      return;
    }
    if (!hadEmp.current) return;
    hadEmp.current = false;
    chase.current.clear();
    calm.current = Date.now() + 3000;
  }, [emp]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (gym !== null || basesOpen.current) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const dir = KEYS[e.key] ?? KEYS[e.key.toLowerCase()];
      if (dir) {
        e.preventDefault();
        queue.current = [];
        afterWalk.current = null;
        if (held.current !== dir) {
          held.current = dir;
          step(dir);
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        const c = posRef.current;
        const fx2 = c.x + DELTA[c.dir].x;
        const fy2 = c.y + DELTA[c.dir].y;
        const stage = gymStageAt(world, fx2, fy2);
        const b = basesRef.current.find((x) => x.x === fx2 && x.y === fy2);
        if (stage) {
          e.preventDefault();
          setGym(stage);
        } else if (b) {
          e.preventDefault();
          openBase(b);
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      const dir = KEYS[e.key] ?? KEYS[e.key.toLowerCase()];
      if (dir && held.current === dir) held.current = null;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [step, gym]);

  // Walk to a target picked by the goal bar.
  useEffect(() => {
    const walkTo = () => {
      const t = takeGoalTarget();
      if (t) window.setTimeout(() => tapTileRef.current(t.x, t.y), 0);
    };
    walkTo();
    window.addEventListener('nodehold:goto', walkTo);
    return () => window.removeEventListener('nodehold:goto', walkTo);
  }, []);

  function openBase(b: WorldBase) {
    held.current = null;
    queue.current = [];
    play('tap');
    setTarget(b);
    if (!b.visited && !b.locked) {
      setBases((list) => list.map((x) => (x.id === b.id ? { ...x, visited: true } : x)));
      void api('POST', `/world/bases/${b.id}/visit`).catch(() => undefined);
    }
  }

  function tapTile(x: number, y: number) {
    held.current = null;
    const stage = gymStageAt(world, x, y);
    const solidTarget = stage !== null || tileAt(world, x, y) === 'plot';
    const cur = posRef.current;
    if (solidTarget && Math.abs(cur.x - x) + Math.abs(cur.y - y) === 1) {
      const dir: Dir = x > cur.x ? 'right' : x < cur.x ? 'left' : y > cur.y ? 'down' : 'up';
      step(dir);
      return;
    }
    const path = findPath(world, cur, { x, y }, openGates);
    if (!path) {
      if (tileAt(world, x, y) === 'gate') step(x > cur.x ? 'right' : x < cur.x ? 'left' : y > cur.y ? 'down' : 'up');
      else say('You cannot get there yet.');
      return;
    }
    queue.current = path;
    afterWalk.current = solidTarget ? { x, y } : null;
    setWalking(path.length > 0);
    setDest(path.length > 0 ? { x, y } : null);
  }

  tapTileRef.current = tapTile;

  function toggleMap(on: boolean) {
    setShowMap(on);
    try {
      localStorage.setItem('nodehold.minimap', on ? '1' : '0');
    } catch {
      /* ignore */
    }
  }

  const pad = (dir: Dir | null) => (e: React.PointerEvent) => {
    e.preventDefault();
    queue.current = [];
    afterWalk.current = null;
    setDest(null);
    held.current = dir;
    if (dir) step(dir);
  };

  // Camera: keep the scout centred, clamped to the world edges.
  const camX = Math.max(0, Math.min(WORLD_W * T - view.w, pos.x * T + T / 2 - view.w / 2));
  const camY = Math.max(0, Math.min(WORLD_H * T - view.h, pos.y * T + T / 2 - view.h / 2));
  const x0 = Math.max(0, Math.floor(camX / T) - 2);
  const x1 = Math.min(WORLD_W - 1, Math.ceil((camX + view.w) / T) + 2);
  const y0 = Math.max(0, Math.floor(camY / T) - 2);
  const y1 = Math.min(WORLD_H - 1, Math.ceil((camY + view.h) / T) + 2);

  const tiles = useMemo(() => {
    const out: ReactElement[] = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const t = tileAt(world, x, y);
        const z = zoneOf(y);
        const gateIdx = t === 'gate' ? world.gates.findIndex((g) => g.x === x && g.y === y) : -1;
        const open = gateIdx >= 0 && gateIdx < openGates;
        const isRoad = t === 'road' || open;
        // Road direction for the glowing data bus: horizontal, vertical or a junction.
        const rd = isRoad ? `${ROADISH.has(tileAt(world, x - 1, y)) || ROADISH.has(tileAt(world, x + 1, y)) ? ' rd-h' : ''}${ROADISH.has(tileAt(world, x, y - 1)) || ROADISH.has(tileAt(world, x, y + 1)) ? ' rd-v' : ''}` : '';
        const h9 = (x * 7 + y * 13 + ((x * y) % 5)) % 9;
        const v = h9 < 5 ? h9 : 0;
        out.push(
          <div
            key={`${x},${y}`}
            className={`wt wt-${isRoad ? 'road' : t} wz-${z} v${v}${rd}`}
            style={{ left: x * T, top: y * T }}
            onClick={() => tapTile(x, y)}
          >
            {t === 'pylon' && (
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <path d="M20 4l7 26H13z" className="pylon-body" />
                <circle cx="20" cy="9" r="3" className="pylon-light" />
                <ellipse cx="20" cy="32" rx="11" ry="4" className="shadow" />
              </svg>
            )}
            {t === 'gate' && !open && (
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <path d="M4 6v28M36 6v28" className="gate-post" />
                <path d="M6 12h28M6 20h28M6 28h28" className="gate-beam" />
              </svg>
            )}
            {t === 'home' && (
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <path d="M20 3l14 8v16l-14 8-14-8V11z" className="home-body" />
                <circle cx="20" cy="19" r="5" className="home-core" />
              </svg>
            )}
          </div>,
        );
      }
    }
    return out;
    // tapTile reads refs only; re-render when the window or gates change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x0, x1, y0, y1, openGates]);

  // Fog sits above everything on the map. Tiles next to seen ground are thinner, so the edge looks soft.
  const fogTiles = useMemo(() => {
    const out: ReactElement[] = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (revealed(x, y)) continue;
        const edge = revealed(x - 1, y) || revealed(x + 1, y) || revealed(x, y - 1) || revealed(x, y + 1);
        out.push(<div key={`f${x},${y}`} className={`fog${edge ? ' fog-edge' : ''}`} style={{ left: x * T, top: y * T }} onClick={() => tapTile(x, y)} />);
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x0, x1, y0, y1, fogV]);

  const army = useArmy();
  const armyCount = army ? army.troops.strike + army.troops.siege + army.troops.swarm : 0;
  const firstAttackDone = (me?.starBonus.stars ?? 0) > 0 || (me?.league.trophies ?? 0) > 0 || localFlag('nodehold.firstAttack');
  const attackable = (() => {
    let best: { x: number; y: number; d: number } | null = null;
    for (const b of bases) {
      if (b.locked || b.shielded || b.growing) continue;
      const p = world.plots[b.plot];
      if (!p) continue;
      const d = Math.abs(p.x - pos.x) + Math.abs(p.y - pos.y);
      if (!best || d < best.d) best = { x: p.x, y: p.y, d };
    }
    return best;
  })();
  const chasedBy = hunters.find((h) => h.chasing && !h.scared) ?? null;
  const nearestEmp = (() => {
    const list = data?.emps ?? [];
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (const e of list) {
      const d = Math.abs(e.x - pos.x) + Math.abs(e.y - pos.y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (!best) return null;
    const dx = best.x - pos.x;
    const dy = best.y - pos.y;
    const dir = `${dy < 0 ? 'north' : dy > 0 ? 'south' : ''}${dx !== 0 && dy !== 0 ? '-' : ''}${dx > 0 ? 'east' : dx < 0 ? 'west' : ''}`;
    return `${bd} tiles ${dir || 'here'}`;
  })();
  const gymView = gym !== null && data ? data.stages[gym - 1] : null;
  const stars = data ? data.stages.reduce((s, g) => s + g.stars, 0) : 0;
  const zone = CAMPAIGN_ZONES[zoneOf(pos.y)];

  return (
    <section className="world-screen" aria-label="Explore the Wastes">
      <div className="world-hud">
        <div>
          <strong>{zone}</strong>
          <span className="muted small"> · The Wastes</span>
        </div>
        <div className="hud-right">
          <span title="Gym stars" className="hud-chip">
            ★ {stars}/120
          </span>
          <span title="Data shards left today" className="hud-chip shard-chip">
            ◆ {data?.shards.length ?? 0}
          </span>
          {emp && empLeft > 0 && (
            <span title="EMP: hunters run from you" className="hud-chip emp-chip">
              ⚡ {empLeft}s
            </span>
          )}
          <EnergyPips data={data} />
        </div>
      </div>
      <div className="world-actions">
        <button
          type="button"
          className="btn small army-chip"
          onClick={() => {
            go('base');
            window.setTimeout(() => document.getElementById('army')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 300);
          }}
          title="Your army. Tap to train more."
        >
          ⚔ Army {armyCount}
        </button>
        {attackable && (
          <button type="button" className="btn small primary attack-near" onClick={() => tapTile(attackable.x, attackable.y)}>
            Attack nearest base
          </button>
        )}
      </div>
      {chasedBy && (
        <p className="chase-alert" role="status">
          🔴 A Glitch Hunter is chasing you! Run{nearestEmp ? `, or grab the ⚡ EMP ${nearestEmp}` : ''}.
        </p>
      )}
      {!chasedBy && armyCount > 0 && !firstAttackDone && attackable && (
        <p className="first-attack" role="status">
          Your army is ready. Tap <strong>Attack nearest base</strong>, or tap any base on the map, to send your troops in.
        </p>
      )}
      <EventBanner compact />
      <div className="world-view" ref={viewRef} role="application" aria-label="World map. Use the arrow keys to walk and Enter to challenge the gym or base you face.">
        <div className="world-layer" style={{ transform: `translate(${-camX}px, ${-camY}px)`, width: WORLD_W * T, height: WORLD_H * T }}>
          {tiles}
          {data?.stages.map((g) => {
            const p = world.gyms[g.stage - 1] as Point;
            if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return null;
            const state = !g.unlocked ? 'locked' : g.stars === 0 ? 'open' : g.stars === 3 ? 'done' : 'started';
            return (
              <button
                key={`g-${g.stage}`}
                type="button"
                className={`gym gym-${state}${g.boss ? ' boss' : ''} mix-${g.mix}`}
                style={{ left: p.x * T, top: p.y * T }}
                onClick={() => tapTile(p.x, p.y)}
                aria-label={`Gym ${g.stage}: ${g.name}. ${g.unlocked ? `${g.stars} of 3 stars` : 'Locked'}.`}
              >
                <svg viewBox="0 0 40 48" aria-hidden="true">
                  <ellipse cx="20" cy="42" rx="15" ry="5" className="shadow" />
                  <path d="M8 40V18l12-8 12 8v22z" className="gym-body" />
                  <path d="M14 40V26h12v14" className="gym-door" />
                  <circle cx="20" cy="18" r="4" className="gym-light" />
                  {g.boss && <path d="M12 9l4 4 4-7 4 7 4-4-2 7H14z" className="gym-crown" />}
                </svg>
                <span className="gym-num">{g.unlocked ? g.stage : '🔒'}</span>
                {g.stars > 0 && <span className="gym-stars">{'★'.repeat(g.stars)}</span>}
              </button>
            );
          })}
          {world.plots.map((p, i) => {
            if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return null;
            const b = bases.find((x) => x.plot === i);
            if (!b)
              return (
                <div key={`p-${i}`} className="plot plot-empty" style={{ left: p.x * T, top: p.y * T }} onClick={() => tapTile(p.x, p.y)} aria-hidden="true">
                  <svg viewBox="0 0 40 40">
                    <path d="M8 30l12-6 12 6-12 6z" className="plot-pad" />
                  </svg>
                </div>
              );
            const win = b.intel?.hint.some((h) => h.strength === 'stronger');
            const state = b.locked
              ? 'locked'
              : b.revengeRaidId
                ? 'revenge'
                : b.shielded
                  ? 'shielded'
                  : b.growing
                    ? 'growing'
                    : win
                      ? 'win'
                      : 'tough';
            return (
              <button
                key={`b-${b.id}`}
                type="button"
                className={`wbase wbase-${state}${b.house ? ' outpost' : ''}${b.wanted ? ' wanted' : ''}`}
                style={{ left: p.x * T, top: p.y * T }}
                onClick={() => tapTile(p.x, p.y)}
                aria-label={`${b.wanted ? 'Wanted: ' : ''}${b.house ? 'Outpost' : 'Base'} ${b.name}. ${state === 'win' ? 'You can win here.' : state === 'revenge' ? 'Raided you. Revenge ready.' : state}`}
              >
                <svg viewBox="0 0 40 48" aria-hidden="true">
                  <ellipse cx="20" cy="42" rx="16" ry="5" className="shadow" />
                  <path d="M4 34V20l16-9 16 9v14l-16 8z" className="wbase-wall" />
                  <path d="M10 31V22l10-6 10 6v9l-10 6z" className="wbase-body" />
                  <circle cx="20" cy="24" r="4" className="wbase-core" />
                  {(b.intel?.turrets ?? 0) > 0 && <circle cx="6" cy="19" r="3" className="wbase-turret" />}
                  {(b.intel?.turrets ?? 0) > 1 && <circle cx="34" cy="19" r="3" className="wbase-turret" />}
                  {b.shielded && <ellipse cx="20" cy="26" rx="19" ry="18" className="wbase-shield" />}
                </svg>
                <span className={`wbase-tag${state === 'win' || state === 'tough' || state === 'revenge' ? ' attack' : ''}`}>
                  {state === 'revenge' ? '⚔ Revenge' : state === 'win' || state === 'tough' ? `⚔ L${b.intel?.nodeCore ?? 1}` : `L${b.intel?.nodeCore ?? 1}`}
                </span>
                {b.wanted && <span className="wbase-wanted">🎯 Wanted</span>}
              </button>
            );
          })}
          {data?.strays.map((s) =>
            s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1 ? null : (
              <div
                key={`u-${s.index}`}
                data-stray={s.index}
                className={`stray${s.prime ? ' prime' : ''}`}
                style={{ left: s.x * T, top: s.y * T }}
                aria-label={`A stray ${s.prime ? 'Prime ' : ''}${UNITS[s.kind].name}`}
              >
                <UnitArt kind={s.kind} prime={s.prime} />
              </div>
            ),
          )}
          {data?.shards.map((s) =>
            s.x < x0 || s.x > x1 || s.y < y0 || s.y > y1 ? null : (
              <div
                key={`s-${s.index}`}
                data-shard={s.index}
                className={`shard${s.gold ? ' gold' : ''}`}
                style={{ left: s.x * T, top: s.y * T }}
                aria-label={s.gold ? `Gold shard, ${GOLD_SHARD_MULT} times the Core` : 'Data shard'}
              >
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <ellipse cx="20" cy="34" rx="8" ry="3" className="shadow" />
                  <path d="M20 6l8 12-8 12-8-12z" className="shard-gem" />
                </svg>
              </div>
            ),
          )}
          {data?.emps?.map((e) =>
            e.x < x0 || e.x > x1 || e.y < y0 || e.y > y1 ? null : (
              <div key={`e-${e.zone}`} data-emp={e.zone} className="emp" style={{ left: e.x * T, top: e.y * T }} aria-label="EMP spike: grab it to scare the hunters">
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <ellipse cx="20" cy="34" rx="9" ry="3" className="shadow" />
                  <circle cx="20" cy="18" r="11" className="emp-ring" />
                  <path d="M22 8l-8 12h6l-2 10 8-12h-6z" className="emp-bolt" />
                </svg>
              </div>
            ),
          )}
          {hunters.map((h) =>
            h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1 ? null : (
              <div
                key={`h-${h.id}`}
                data-hunter={h.id}
                className={`hunter${h.chasing ? ' chasing' : ''}${h.scared ? ' scared' : ''}`}
                style={{ transform: `translate(${h.x * T}px, ${h.y * T}px)` }}
                aria-label={h.scared ? 'A scared Glitch Hunter. Touch it to zap it.' : h.chasing ? 'A Glitch Hunter is chasing you' : 'A Glitch Hunter on patrol'}
              >
                <svg viewBox="0 0 40 40" aria-hidden="true">
                  <ellipse cx="20" cy="35" rx="9" ry="3" className="shadow" />
                  <path d="M20 5l12 14-12 14L8 19z" className="hunter-body" />
                  <path d="M12 19h16" className="hunter-scan" />
                  <circle cx="20" cy="19" r="3.2" className="hunter-eye" />
                </svg>
              </div>
            ),
          )}
          {dest && <div className="dest-mark" style={{ left: dest.x * T, top: dest.y * T }} aria-hidden="true" />}
          {fogTiles}
          <div className={`scout face-${pos.dir}${walking ? ' walking' : ''}`} style={{ transform: `translate(${pos.x * T}px, ${pos.y * T}px)` }} aria-hidden="true">
            <svg viewBox="0 0 40 40">
              <ellipse cx="20" cy="35" rx="10" ry="3.5" className="shadow" />
              <g className="scout-body">
                <rect x="11" y="13" width="18" height="17" rx="6" className="scout-shell" />
                <rect x="14" y="17" width="12" height="7" rx="3" className="scout-visor" />
                <circle cx={pos.dir === 'left' ? 16 : pos.dir === 'right' ? 24 : 20} cy="20.5" r="2" className="scout-eye" />
                <path d="M20 13V7" className="scout-antenna" />
                <circle cx="20" cy="6" r="2" className="scout-tip" />
                <path d="M14 30v3M26 30v3" className="scout-feet" />
              </g>
            </svg>
          </div>
        </div>
        {showMap ? (
          <MiniMap
            pos={pos}
            fog={fog.current}
            fogV={fogV}
            openGates={openGates}
            gyms={data?.stages ?? []}
            bases={bases}
            emps={data?.emps ?? NO_EMPS}
            hunters={hunters}
            dest={dest}
            onTap={(x, y) => tapTile(x, y)}
            onHide={() => toggleMap(false)}
          />
        ) : (
          <button type="button" className="minimap-open" onClick={() => toggleMap(true)} aria-label="Show the minimap">
            Map
          </button>
        )}
        <div className="dpad" aria-label="Walk">
          {(['up', 'left', 'right', 'down'] as Dir[]).map((d) => (
            <button
              key={d}
              type="button"
              className={`dpad-${d}`}
              aria-label={`Walk ${d}`}
              onPointerDown={pad(d)}
              onPointerUp={pad(null)}
              onPointerLeave={pad(null)}
              onPointerCancel={pad(null)}
            >
              ▲
            </button>
          ))}
        </div>
      </div>
      <p className="muted small world-tip">Tap anywhere to walk there. Walk into a gym to challenge it, or into a base to raid it. ★ bases are ones you can beat, ⚔ raided you. Shards ◆ and raids come back every day. Gold shards pay 4× but a Glitch Hunter patrols near each one: if one chases you, run. Grab the zone's ⚡ EMP spike and the hunters run from you instead: touch one to zap it for Core.</p>
      {target && !raidResult && (target.locked || target.growing) && (
        <Sheet title={target.name} onClose={() => setTarget(null)}>
          <p>
            {target.locked
              ? 'This base is behind a firewall gate you have not opened. Beat the zone warden to reach it.'
              : 'This node is still growing. Raids only go to nodes close to your size. Find a closer match.'}
          </p>
          <button type="button" className="btn primary wide" onClick={() => setTarget(null)}>
            Keep exploring
          </button>
        </Sheet>
      )}
      {target && !raidResult && !target.locked && !target.growing && me && (
        <RaidConfirm
          target={target}
          raidsLeft={me.player.raidsLeft}
          onClose={() => setTarget(null)}
          onDone={async (report, refunded, battle) => {
            try {
              localStorage.setItem('nodehold.firstAttack', '1');
            } catch {
              /* fine */
            }
            setRaidResult({ report, refunded, battle });
            window.dispatchEvent(new Event('nodehold:world'));
            await Promise.all([load(), refresh()]).catch(() => undefined);
          }}
        />
      )}
      {raidResult && (
        <RaidResult
          report={raidResult.report}
          refunded={raidResult.refunded}
          battle={raidResult.battle}
          watched
          closeLabel="Keep exploring"
          onClose={() => {
            setRaidResult(null);
            setTarget(null);
          }}
        />
      )}
      {joined && (
        <Sheet title={joined.prime ? 'A Prime unit joined you!' : joined.isNew ? 'A new unit joined you!' : 'Another one joined!'} onClose={() => setJoined(null)}>
          <div className="joined">
            <UnitArt kind={joined.kind} big prime={joined.prime} />
            <div>
              <strong>
                {joined.prime ? 'Prime ' : ''}
                {joined.name}
              </strong>
              {joined.prime && <p className="prime-note">Its Prime form is now in your Node Index. Prime strays only show up on some days.</p>}
              <p>{UNITS[joined.kind].text}</p>
              <p className="muted small">
                {joined.isNew ? 'It is in your squad if a slot was free. See it on your Base.' : 'It counts as a copy. Copies and Core level a unit up on your Base.'}
              </p>
            </div>
          </div>
          <button type="button" className="btn primary wide" onClick={() => setJoined(null)}>
            Keep exploring
          </button>
        </Sheet>
      )}
      {gymView && data && (
        <GymSheet
          gym={gymView}
          data={data}
          onClose={() => setGym(null)}
          onResult={(r) => {
            setData((d) =>
              d
                ? {
                    ...d,
                    energy: r.energy,
                    nextEnergyAt: r.nextEnergyAt,
                    stages: d.stages.map((s) =>
                      s.stage === r.stage ? { ...s, stars: r.bestStars } : s.stage === r.stage + 1 && r.bestStars > 0 ? { ...s, unlocked: true } : s,
                    ),
                  }
                : d,
            );
            void load();
            void refresh();
            window.dispatchEvent(new Event('nodehold:world'));
          }}
        />
      )}
    </section>
  );
}

function EnergyPips({ data }: { data: CampaignResponse | null }) {
  const { serverNow } = useGame();
  if (!data) return null;
  const wait = data.nextEnergyAt ? Math.max(0, data.nextEnergyAt - serverNow()) : 0;
  return (
    <span className="hud-chip energy" title="Gym energy. A win uses one; a loss is free.">
      {Array.from({ length: data.energyMax }, (_, i) => (
        <i key={i} className={i < data.energy ? 'on' : ''} />
      ))}
      {data.energy < data.energyMax && <span className="small"> {duration(wait)}</span>}
    </span>
  );
}

function GymSheet({
  gym,
  data,
  onClose,
  onResult,
}: {
  gym: GymView;
  data: CampaignResponse;
  onClose: () => void;
  onResult: (r: AttackResponse) => void;
}) {
  const { say, go } = useGame();
  // The Raid Camp level that beats this gym with its best stance, for the "power up" hint.
  const needLevel = [1, 2, 3, 4, 5, 6, 7, 8].find((l) => STANCES.some((s) => boosted(attackPower(l, stancePct(s, gym.mix)), data.attackPct[s]) > gym.defense)) ?? 8;
  const powerUp = (
    <button type="button" className="btn wide" onClick={() => go('base')}>
      Power up my node
    </button>
  );
  const [stance, setStance] = useState<Stance | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AttackResponse | null>(null);
  const runs = useRef(0);
  const rows = STANCES.map((s) => ({ stance: s, attack: boosted(attackPower(data.raidCampLevel, stancePct(s, gym.mix)), data.attackPct[s]), best: false }));
  const top = Math.max(...rows.map((r) => r.attack));
  for (const r of rows) r.best = r.attack === top && rows.filter((x) => x.attack === top).length === 1;

  async function attack(e: React.MouseEvent) {
    if (!stance) return;
    setBusy(true);
    const from = centerOf(e.currentTarget);
    try {
      const r = await api<AttackResponse>('POST', `/campaign/${gym.stage}/attack`, { stance });
      runs.current += 1;
      setResult(r);
      onResult(r);
      if (r.coreKept > 0) {
        window.setTimeout(() => {
          fx.fly(from, centerOf(document.getElementById('stat-core')), '#f2b84b', 12);
          play('collect');
        }, 4200);
      }
    } catch (err) {
      say(err instanceof Error ? err.message : 'The challenge could not start.');
      if (err instanceof ApiFailure && err.status === 409) onClose();
    } finally {
      setBusy(false);
    }
  }

  const title = `${gym.boss ? 'Warden · ' : ''}Gym ${gym.stage}: ${gym.name}`;
  if (result) {
    const won = result.winner === 'attacker';
    return (
      <Sheet title={title} onClose={onClose}>
        <BattleScene
          key={runs.current}
          attack={result.attack}
          defense={result.defense}
          stance={result.stance}
          breached={won}
          attackerName="You"
          defenderName={gym.name}
          seed={`gym-${gym.stage}-${runs.current}`}
        />
        {won ? (
          <p>
            <strong>Gym beaten!</strong>{' '}
            {result.rewardCore > 0
              ? `+${n(result.coreKept)} Core${result.rewardPulse ? ` and +${result.rewardPulse} Pulse` : ''} for ${result.bestStars > gym.stars ? 'new stars' : 'the win'}.`
              : 'No new stars this time, so no new loot.'}
          </p>
        ) : (
          <p>
            <strong>The gym held.</strong> Your {n(result.attack)} attack did not beat its {n(result.defense)} defense. A loss costs no energy.{' '}
            {data.raidCampLevel < needLevel ? `Raid Camp level ${needLevel} beats it.` : 'Try the starred stance.'}
          </p>
        )}
        {won && result.unit && (
          <div className="joined">
            <UnitArt kind={result.unit.kind} big />
            <p>
              <strong>The warden dropped a {result.unit.name}!</strong> {UNITS[result.unit.kind].text}
            </p>
          </div>
        )}
        {won && result.coreKept > 0 && <p className="note">Spend the loot on your base: Raid Camp hits harder, Walls and Turrets keep raiders out.</p>}
        <button type="button" className="btn primary wide" onClick={onClose}>
          Continue exploring
        </button>
        {won && result.bestStars < 3 && data.energy > 0 && (
          <button type="button" className="btn wide" onClick={() => setResult(null)}>
            Go for more stars
          </button>
        )}
        {(result.coreKept > 0 || !won) && powerUp}
      </Sheet>
    );
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <p className="muted small">
        {gym.zone} · {MIX_NAMES[gym.mix]} defense {n(gym.defense)}
      </p>
      <Stars count={gym.stars} />
      {!gym.unlocked ? (
        <p className="note">Locked. Beat gym {gym.stage - 1} first.</p>
      ) : gym.stars >= 3 ? (
        <p className="note">All 3 stars. This gym is cleared.</p>
      ) : (
        <>
          <p>
            {gym.stars === 0 ? (
              <>
                First win: <strong>+{n(gym.rewardCore)} Core</strong> and <strong>+{gym.rewardPulse} Pulse</strong>.
              </>
            ) : (
              <>Each new star: +{n(Math.floor(gym.rewardCore / 4))} Core and +1 Pulse.</>
            )}{' '}
            Win by 20% for 2 stars, by 50% for 3.
          </p>
          <PowerPreview rows={rows} defense={gym.defense} />
          {data.raidCampLevel < needLevel && (
            <p className="note warn">
              Your Raid Camp is level {data.raidCampLevel}. You need level {needLevel} to win here. Gym loot and shards pay the Core for it.
            </p>
          )}
          <fieldset className="stances">
            <legend>Pick a stance</legend>
            {STANCES.map((s) => (
              <button key={s} type="button" className={`btn stance${stance === s ? ' selected' : ''}`} aria-pressed={stance === s} onClick={() => setStance(s)}>
                <strong>{STANCE_NAMES[s]}</strong>
                <span>{n(rows.find((r) => r.stance === s)?.attack ?? 0)} attack</span>
              </button>
            ))}
          </fieldset>
          <button type="button" className="btn primary wide big-cta" disabled={!stance || busy || data.energy <= 0} onClick={attack}>
            {data.energy > 0 ? 'Challenge the gym (1 energy if you win)' : 'Out of energy'}
          </button>
        </>
      )}
    </Sheet>
  );
}
