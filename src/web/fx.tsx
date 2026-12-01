// Screen effects: particle bursts, floating reward numbers, flying Core orbs and
// screen shake. Purely visual; the server has already decided every outcome.
import { type CSSProperties, useEffect, useState } from 'react';

interface Particle {
  id: number;
  kind: 'spark' | 'float' | 'orb';
  x: number;
  y: number;
  dx: number;
  dy: number;
  color: string;
  text?: string;
  delay: number;
}

type Listener = (p: Particle[]) => void;
let nextId = 1;
const listeners = new Set<Listener>();

function emit(ps: Particle[]) {
  for (const l of listeners) l(ps);
}

function reduced(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function centerOf(el: Element | null): { x: number; y: number } {
  if (!el) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export const fx = {
  /** A ring of sparks at a screen point. */
  burst(x: number, y: number, color = '#f2b84b', count = 14) {
    if (reduced()) return;
    const ps: Particle[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const r = 40 + Math.random() * 50;
      ps.push({ id: nextId++, kind: 'spark', x, y, dx: Math.cos(a) * r, dy: Math.sin(a) * r, color, delay: 0 });
    }
    emit(ps);
  },
  /** "+120 Core" rising from a point. */
  float(x: number, y: number, text: string, color = '#f2b84b') {
    emit([{ id: nextId++, kind: 'float', x, y, dx: 0, dy: -60, color, text, delay: 0 }]);
  },
  /** Orbs that fly from one point to another (for example, into the Core counter). */
  fly(from: { x: number; y: number }, to: { x: number; y: number }, color = '#f2b84b', count = 8) {
    if (reduced()) return;
    const ps: Particle[] = [];
    for (let i = 0; i < count; i++) {
      ps.push({
        id: nextId++,
        kind: 'orb',
        x: from.x + (Math.random() - 0.5) * 30,
        y: from.y + (Math.random() - 0.5) * 30,
        dx: to.x - from.x,
        dy: to.y - from.y,
        color,
        delay: i * 45,
      });
    }
    emit(ps);
  },
  shake() {
    if (reduced()) return;
    document.body.classList.remove('shake');
    void document.body.offsetWidth;
    document.body.classList.add('shake');
    window.setTimeout(() => document.body.classList.remove('shake'), 450);
  },
};

/** Mount once near the root. */
export function FxLayer() {
  const [items, setItems] = useState<Particle[]>([]);
  useEffect(() => {
    const l: Listener = (ps) => {
      setItems((cur) => [...cur, ...ps]);
      const ids = new Set(ps.map((p) => p.id));
      window.setTimeout(() => setItems((cur) => cur.filter((p) => !ids.has(p.id))), 1400);
    };
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return (
    <div className="fx-layer" aria-hidden="true">
      {items.map((p) => (
        <span
          key={p.id}
          className={`fx-${p.kind}`}
          style={
            {
              left: p.x,
              top: p.y,
              '--dx': `${p.dx}px`,
              '--dy': `${p.dy}px`,
              '--c': p.color,
              animationDelay: `${p.delay}ms`,
            } as CSSProperties
          }
        >
          {p.text}
        </span>
      ))}
    </div>
  );
}
