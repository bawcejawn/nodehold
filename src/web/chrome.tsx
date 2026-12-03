import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SoundButton } from './loop';
import { HOW_IT_WORKS, SMALL_PRINT } from './copy';
import { clockTime, duration, easternTime, n } from './format';
import { useCoachStep } from './coach';
import { type Screen, markHowItWorksSeen, useGame } from './game';
import type { MeResponse } from './api';

export function TopBar() {
  const { me, liveCore, livePulse, serverNow } = useGame();
  if (!me) return null;
  const now = serverNow();
  const p = me.player;
  const shieldLeft = p.shieldEndsAt ? p.shieldEndsAt - now : 0;
  return (
    <header className="topbar" aria-label="Your node">
      <div className="topbar-name" title={p.name}>
        <button
          type="button"
          className={`rank-pill${me.rank.pending.length > 0 ? ' ready' : ''}`}
          onClick={() => window.dispatchEvent(new Event('nodehold:rank'))}
          aria-label={`Node Rank ${me.rank.rank}${me.rank.pending.length > 0 ? ', reward ready' : ''}`}
        >
          Rank {me.rank.rank}
          {me.rank.pending.length > 0 && <span className="rank-dot" aria-hidden="true" />}
        </button>{' '}
        {p.name}
        <SoundButton />
      </div>
      <dl className="topbar-stats">
        <div className="stat" title="Core: spend it on upgrades and troops" id="stat-core">
          <dt>Core</dt>
          <dd aria-live="off">{n(liveCore)}</dd>
        </div>
        <div className="stat stat-pulse" title="Pulse: in-game Power for unit level-ups and your Signal Rating. Not VHP, never cashable.">
          <dt>Pulse</dt>
          <dd>{n(livePulse)}</dd>
        </div>
        <div className="stat" title="Raids left today. All 3 come back at the daily reset.">
          <dt>Raids</dt>
          <dd>{p.raidsLeft}/3</dd>
        </div>
        <div className="stat" title={`Raids, missions, shards and gym energy refill at the daily reset, in ${duration(me.resetAt - now)}.`}>
          <dt>Resets</dt>
          <dd>{clockTime(me.resetAt)}</dd>
        </div>
      </dl>
      {shieldLeft > 0 && (
        <div className="shield-badge" role="status">
          {p.newbieShieldEndsAt ? 'New-node shield' : 'Shield'} · {duration(shieldLeft)}
        </div>
      )}
    </header>
  );
}

/** "Vault nearly full": shown from 80%, so overnight Core is not thrown away. */
export function VaultWarning() {
  const { me, liveCore, go } = useGame();
  if (!me) return null;
  const cap = me.player.vault.capacity;
  const pct = Math.floor((liveCore / cap) * 100);
  if (pct < 80) return null;
  const perHour = Math.max(1, me.player.corePerHour);
  return (
    <p className="note warn vault-warning" role="status">
      {pct >= 100
        ? 'Your Vault is full, so new Core is being lost. '
        : `Your Vault is ${pct}% full and fills in ${duration(((cap - liveCore) / perHour) * 3_600_000)}. `}
      Spend Core on an upgrade or troops, or upgrade your Vault so tonight's Core is not lost.{' '}
      <button type="button" className="link-btn" onClick={() => go('base')}>
        Open Base
      </button>
    </p>
  );
}

function shielded(me: MeResponse, at: number): boolean {
  return Math.max(me.player.shieldEndsAt ?? 0, me.player.newbieShieldEndsAt ?? 0) > at;
}

export function TonightStrip() {
  const { me, liveCore, serverNow } = useGame();
  if (!me) return null;
  const now = serverNow();
  const waiting = Math.max(0, liveCore - me.player.core);
  return (
    <section className="tonight" aria-label="Tonight's Nodehold">
      <h2 className="tonight-title">Tonight's Nodehold</h2>
      <ul className="tonight-list">
        <li>
          <strong>{n(waiting)}</strong> Core waiting
        </li>
        <li>
          <strong>{me.player.raidsLeft}</strong> raids left
        </li>
        <li>
          <strong>{me.player.streak}</strong>-day streak
        </li>
        {me.nextCrewRaidAt && (
          <li>
            {shielded(me, me.nextCrewRaidAt) ? (
              <>Rival crew in <strong>{duration(me.nextCrewRaidAt - now)}</strong>: your shield holds them off</>
            ) : (
              <>
                Rival crew attacks in <strong>{duration(me.nextCrewRaidAt - now)}</strong>.{' '}
                <a href="#layout" onClick={(e) => { e.preventDefault(); document.getElementById('layout')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>
                  Test your layout
                </a>
              </>
            )}
          </li>
        )}
        <li>
          Resets at <strong>{clockTime(me.resetAt)}</strong>
          <span className="muted"> (in {duration(me.resetAt - now)}, {easternTime(me.resetAt)})</span>
        </li>
      </ul>
    </section>
  );
}

const NAV: { id: Screen; label: string; icon: string }[] = [
  { id: 'base', label: 'Base', icon: '⬢' },
  { id: 'world', label: 'Explore', icon: '✦' },
  { id: 'reports', label: 'Rivals', icon: '⚑' },
  { id: 'pulse', label: 'Pulse', icon: '◉' },
  { id: 'menu', label: 'Menu', icon: '☰' },
];

export function BottomNav() {
  const { screen, go, me } = useGame();
  const coach = useCoachStep();
  return (
    <nav className="bottomnav" aria-label="Main">
      {NAV.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`nav-btn${screen === item.id || (item.id === 'menu' && screen === 'shop') ? ' active' : ''}${coach && coach.screen === item.id && screen !== item.id ? ' coach-target' : ''}`}
          aria-current={screen === item.id ? 'page' : undefined}
          onClick={() => go(item.id)}
        >
          <span className="nav-icon" aria-hidden="true">
            {item.icon}
          </span>
          <span>{item.label}</span>
          {item.id === 'reports' && me && me.unreadReports > 0 && (
            <span className="dot" aria-label={`${me.unreadReports} unread`}>
              {me.unreadReports}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}

/** A bottom sheet / dialog with focus handling and Escape to close. */
// How many ordinary sheets are open, so pop-ups (rank-up, mod pick) wait instead of stacking on top.
let openSheets = 0;
export function useSheetsOpen(): number {
  const [count, setCount] = useState(openSheets);
  useEffect(() => {
    const sync = () => setCount(openSheets);
    window.addEventListener('nodehold:sheets', sync);
    sync();
    return () => window.removeEventListener('nodehold:sheets', sync);
  }, []);
  return count;
}

export function Sheet({ title, onClose, children, popup = false }: { title: string; onClose: () => void; children: ReactNode; popup?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (popup) return;
    openSheets++;
    window.dispatchEvent(new Event('nodehold:sheets'));
    return () => {
      openSheets--;
      window.dispatchEvent(new Event('nodehold:sheets'));
    };
  }, [popup]);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function HowItWorks({ onClose }: { onClose: () => void }) {
  const close = () => {
    markHowItWorksSeen();
    onClose();
  };
  return (
    <Sheet title="How it works" onClose={close}>
      <ol className="how-list">
        {HOW_IT_WORKS.map((s) => (
          <li key={s.title}>
            <strong>{s.title}.</strong> {s.body}
          </li>
        ))}
      </ol>
      <p className="small-print">{SMALL_PRINT}</p>
      <button type="button" className="btn primary wide" onClick={close}>
        Close
      </button>
    </Sheet>
  );
}

export function Toast() {
  const { toast } = useGame();
  return (
    <div className="toast-wrap" aria-live="polite" role="status">
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
