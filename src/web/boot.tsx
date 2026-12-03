// The opening: boot your node, then fight off a first wave of raider drones by
// tapping them. It is scripted so a new player always wins. Pays a one-time reward.
import { useEffect, useRef, useState } from 'react';
import { api, type MeResponse } from './api';
import { Sheet } from './chrome';
import { centerOf, fx } from './fx';
import { n } from './format';
import { useGame } from './game';
import { buzz, play } from './sfx';

interface Drone {
  id: number;
  angle: number;
  dist: number;
  speed: number;
  alive: boolean;
}

const W = 340;
const H = 380;
const CX = W / 2;
const CY = H / 2;
const SHIELD = 62;
const TOTAL = 10;

export function BootSequence({ onDone }: { onDone: () => void }) {
  const { refresh, say } = useGame();
  const [phase, setPhase] = useState<'off' | 'booting' | 'defend' | 'won'>('off');
  const [drones, setDrones] = useState<Drone[]>([]);
  const [zaps, setZaps] = useState<{ id: number; x: number; y: number }[]>([]);
  const [killed, setKilled] = useState(0);
  const [busy, setBusy] = useState(false);
  const spawned = useRef(0);
  const arena = useRef<SVGSVGElement>(null);
  const startedAt = useRef(0);

  const live = useRef<Drone[]>([]);

  // Spawn and move drones while defending.
  useEffect(() => {
    if (phase !== 'defend') return;
    startedAt.current = performance.now();
    let last = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const elapsed = (t - startedAt.current) / 1000;
      let next = live.current.map((d) => (d.alive ? { ...d, dist: Math.max(SHIELD + 6, d.dist - d.speed * dt) } : d));
      // A new drone every 0.9 s until all have come in.
      if (spawned.current < TOTAL && elapsed > spawned.current * 0.9) {
        spawned.current += 1;
        const id = spawned.current;
        next = [...next, { id, angle: (id * 137.5 * Math.PI) / 180, dist: 210, speed: 38 + id * 3, alive: true }];
      }
      // After 14 s the node's own turrets finish off one drone every 0.35 s, so nobody gets stuck.
      if (elapsed > 14 && Math.floor(elapsed / 0.35) !== Math.floor((elapsed - dt) / 0.35)) {
        const target = next.find((d) => d.alive);
        if (target) {
          live.current = next;
          zap(target.id);
          next = live.current;
        }
      }
      live.current = next;
      setDrones(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  useEffect(() => {
    if (phase === 'defend' && killed >= TOTAL) {
      window.setTimeout(() => {
        play('win');
        setPhase('won');
      }, 500);
    }
  }, [killed, phase]);

  function pos(d: Drone) {
    return { x: CX + Math.cos(d.angle) * d.dist, y: CY + Math.sin(d.angle) * d.dist * 0.85 };
  }

  function zap(id: number) {
    const d = live.current.find((x) => x.id === id && x.alive);
    if (!d) return;
    live.current = live.current.map((x) => (x.id === id ? { ...x, alive: false } : x));
    setDrones(live.current);
    const p = pos(d);
    const r = arena.current?.getBoundingClientRect();
    if (r) fx.burst(r.left + (p.x / W) * r.width, r.top + (p.y / H) * r.height, '#ff9a5c', 12);
    const zid = Date.now() + id;
    setZaps((z) => [...z, { id: zid, x: p.x, y: p.y }]);
    window.setTimeout(() => setZaps((z) => z.filter((q) => q.id !== zid)), 180);
    setKilled((k) => k + 1);
    play('zap');
    buzz(15);
  }

  function boot() {
    play('boot');
    buzz(60);
    setPhase('booting');
    window.setTimeout(() => setPhase('defend'), 1700);
  }

  async function collect(e: React.MouseEvent) {
    setBusy(true);
    const from = centerOf(e.currentTarget);
    try {
      const r = await api<{ core: number; coreKept: number }>('POST', '/intro/claim');
      fx.fly(from, centerOf(document.getElementById('stat-core')), '#f2b84b', 12);
      fx.float(from.x, from.y - 30, `+${n(r.coreKept)} Core`);
      play('collect');
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not collect.');
    } finally {
      await refresh().catch(() => undefined);
      setBusy(false);
      onDone();
    }
  }

  return (
    <div className={`boot boot-${phase}`} role="dialog" aria-modal="true" aria-label="Boot your node">
      {(phase === 'off' || phase === 'booting') && (
        <div className="boot-center">
          <p className="boot-kicker">{phase === 'off' ? 'Your node is offline' : 'Booting…'}</p>
          <button type="button" className="power" onClick={boot} disabled={phase !== 'off'} aria-label="Boot your node">
            <svg viewBox="0 0 64 64" width="84" height="84" aria-hidden="true">
              <path d="M32 8v22" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
              <path d="M18 16a20 20 0 1028 0" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
            </svg>
          </button>
          <p className="boot-hint">{phase === 'off' ? 'Tap to boot your node' : 'Syncing with the network'}</p>
        </div>
      )}
      {(phase === 'defend' || phase === 'won') && (
        <div className="boot-center">
          <p className="boot-kicker">{phase === 'won' ? 'Defense held!' : 'Raiders incoming! Tap them to zap.'}</p>
          <svg ref={arena} viewBox={`0 0 ${W} ${H}`} className="arena">
            <ellipse cx={CX} cy={CY} rx={SHIELD} ry={SHIELD * 0.85} className="arena-shield" />
            <path d={`M${CX} ${CY - 30}l26 15v30l-26 15-26-15v-30z`} className="arena-node" />
            <circle cx={CX} cy={CY} r="9" className="arena-core" />
            {zaps.map((z) => (
              <path key={z.id} d={`M${CX} ${CY}L${z.x} ${z.y}`} className="arena-zap" />
            ))}
            {drones
              .filter((d) => d.alive)
              .map((d) => {
                const p = pos(d);
                return (
                  <g
                    key={d.id}
                    className="arena-drone"
                    transform={`translate(${p.x} ${p.y})`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      zap(d.id);
                    }}
                    role="button"
                    aria-label="Raider drone"
                  >
                    <circle r="22" className="drone-hit" />
                    <path d="M-12 0L0 -9L12 0L0 9Z" className="drone-body" />
                    <circle r="3" className="drone-eye" />
                  </g>
                );
              })}
          </svg>
          <div className="arena-meter" aria-live="polite">
            Zapped {Math.min(killed, TOTAL)} / {TOTAL}
          </div>
          {phase === 'won' && (
            <button type="button" className="btn primary wide big-cta" disabled={busy} onClick={collect}>
              Collect the loot: +{n(200)} Core
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Shows the opening once, for players who have not done it yet. */
export function useShowBoot(me: MeResponse | null): [boolean, () => void] {
  const [hidden, setHidden] = useState(false);
  return [Boolean(me && !me.introDone && !hidden), () => setHidden(true)];
}

/** A big celebration with the Node Rank reward, collected with one tap. */
export function RankUp({ onClose }: { onClose: () => void }) {
  const { me, refresh, say } = useGame();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    play('rank');
    fx.shake();
  }, []);
  if (!me) return null;
  const r = me.rank;
  async function collect(e: React.MouseEvent) {
    setBusy(true);
    const from = centerOf(e.currentTarget);
    try {
      const res = await api<{ core: number; coreKept: number; pulse: number }>('POST', '/rank/claim');
      fx.fly(from, centerOf(document.getElementById('stat-core')), '#f2b84b', 14);
      fx.float(from.x, from.y - 30, `+${n(res.coreKept)} Core  +${res.pulse} Pulse`);
      fx.burst(from.x, from.y, '#46d6b0', 20);
      play('collect');
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not collect.');
    } finally {
      await refresh().catch(() => undefined);
      setBusy(false);
      onClose();
    }
  }
  return (
    <Sheet title="Node Rank up!" onClose={onClose} popup>
      <div className="rankup">
        <div className="rank-badge big">{r.rank}</div>
        <p>
          Your node reached <strong>Rank {r.rank}</strong>.{' '}
          {r.pending.length > 1 ? `${r.pending.length} rank rewards are waiting.` : 'A rank reward is waiting.'}
        </p>
        <p className="rank-reward">
          +{n(r.pendingCore)} Core · +{r.pendingPulse} Pulse
        </p>
        <button type="button" className="btn primary wide big-cta" disabled={busy || r.pending.length === 0} onClick={collect}>
          Collect
        </button>
        <p className="muted small">Every building level you add is +1 rank. Next rank pays {n(r.nextReward)} Core.</p>
      </div>
    </Sheet>
  );
}
