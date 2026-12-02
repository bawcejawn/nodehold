// "While you were away": what happened since your last visit, in one card.
// Core waiting, raids on your base (with replays), revenge ready, and today's new finds.
import { useEffect, useRef, useState } from 'react';
import { api, type Report } from './api';
import { Sheet } from './chrome';
import { duration, n } from './format';
import { centerOf, fx } from './fx';
import { useGame } from './game';
import { RaidResult } from './screens/RaidResult';
import { play } from './sfx';

const AWAY_MS = 20 * 60_000;

/** Let rival crews that were due raid you land now (the server decides). Resolves to how many landed. */
let syncing: Promise<number> | null = null;
export function syncRivals(): Promise<number> {
  syncing ??= api<{ raids: number }>('POST', '/rivals/sync')
    .then((r) => r.raids)
    .catch(() => 0)
    .finally(() => {
      syncing = null;
    });
  return syncing;
}

/** Keep rival raids landing while you play: every 5 minutes and when you come back to the tab. */
export function useRivalSync(playerId: string | null) {
  const { refresh, say } = useGame();
  useEffect(() => {
    if (!playerId) return;
    const run = () =>
      void syncRivals().then((n) => {
        if (n > 0) {
          void refresh().catch(() => undefined);
          window.dispatchEvent(new Event('nodehold:raided'));
          say(n === 1 ? 'A rival crew just raided your base. See Rivals for the replay.' : `${n} rival raids hit your base. See Rivals for the replays.`);
        }
      });
    const first = window.setTimeout(run, 4000);
    const t = window.setInterval(run, 5 * 60_000);
    const vis = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [playerId, refresh, say]);
}

function readSeen(id: string): { at: number; period: string } | null {
  try {
    const raw = localStorage.getItem(`nodehold.seen.${id}`);
    return raw ? (JSON.parse(raw) as { at: number; period: string }) : null;
  } catch {
    return null;
  }
}

function writeSeen(id: string, at: number, period: string) {
  try {
    localStorage.setItem(`nodehold.seen.${id}`, JSON.stringify({ at, period }));
  } catch {
    /* private mode: no welcome-back card, which is fine */
  }
}

export function WelcomeBack({ blocked, onOpenChange }: { blocked: boolean; onOpenChange?: (open: boolean) => void }) {
  const { me, liveCore, refresh, go, say } = useGame();
  const [away, setAway] = useState<{ ms: number; newDay: boolean } | null>(null);
  const [raids, setRaids] = useState<Report[] | null>(null);
  const [watch, setWatch] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const checked = useRef(false);
  const id = me?.player.id;
  const period = me?.periodId;

  // Decide once per page load whether you were away long enough.
  useEffect(() => {
    if (!id || !period || checked.current || blocked) return;
    checked.current = true;
    const seen = readSeen(id);
    const now = Date.now();
    if (seen && now - seen.at >= AWAY_MS) {
      setAway({ ms: now - seen.at, newDay: seen.period !== period });
      syncRivals()
        .then(() => api<{ reports: Report[] }>('GET', '/reports'))
        .then((r) => setRaids(r.reports.filter((x) => x.role === 'defender' && x.createdAt > seen.at)))
        .catch(() => setRaids([]));
    }
    writeSeen(id, now, period);
  }, [id, period, blocked]);

  const isOpen = Boolean(me && away && !blocked);
  useEffect(() => onOpenChange?.(isOpen), [isOpen, onOpenChange]);

  // Keep the "last seen" time fresh while you play.
  useEffect(() => {
    if (!id || !period) return;
    const t = window.setInterval(() => writeSeen(id, Date.now(), period), 60_000);
    const hide = () => writeSeen(id, Date.now(), period);
    window.addEventListener('pagehide', hide);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('pagehide', hide);
    };
  }, [id, period]);

  if (!me || !away || blocked) return null;
  if (watch) return <RaidResult report={watch} closeLabel="Back" onClose={() => setWatch(null)} />;

  const waiting = Math.max(0, liveCore - me.player.core);
  const lost = raids?.filter((r) => r.winner === 'attacker') ?? [];
  const held = raids?.filter((r) => r.winner === 'defender') ?? [];
  const revenge = raids?.filter((r) => r.revengeAvailable) ?? [];
  const close = () => setAway(null);

  async function collect(e: React.MouseEvent) {
    const from = centerOf(e.currentTarget);
    setBusy(true);
    try {
      if (waiting >= 1) {
        await api('POST', '/base/collect');
        fx.fly(from, centerOf(document.getElementById('stat-core')), '#f2b84b', 12);
        play('collect');
      }
      await refresh();
      close();
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not collect.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="While you were away" onClose={close}>
      <p className="muted small">You were gone {duration(away.ms)}. Your node kept working.</p>
      <ul className="welcome-list">
        {waiting >= 1 && (
          <li className="wl-core">
            <span className="wl-icon">⚡</span>
            <span>
              <strong>{n(waiting)} Core</strong> is waiting at your Generator.
            </span>
          </li>
        )}
        {raids === null ? (
          <li className="muted small">Checking raids on your base…</li>
        ) : raids.length === 0 ? (
          <li className="wl-safe">
            <span className="wl-icon">🛡</span>
            <span>Nobody raided you.</span>
          </li>
        ) : (
          <>
            {held.length > 0 && (
              <li className="wl-safe">
                <span className="wl-icon">🛡</span>
                <span>
                  Your base held off <strong>{held.length}</strong> raid{held.length > 1 ? 's' : ''}
                  {held.reduce((s, r) => s + r.defenseRewardCore, 0) > 0 ? ` and earned ${n(held.reduce((s, r) => s + r.defenseRewardCore, 0))} Core` : ''}.
                </span>
              </li>
            )}
            {lost.length > 0 && (
              <li className="wl-lost">
                <span className="wl-icon">⚔</span>
                <span>
                  <strong>{lost.length}</strong> raid{lost.length > 1 ? 's' : ''} broke in and took {n(lost.reduce((s, r) => s + r.lootCore, 0))} Core.
                </span>
              </li>
            )}
            {raids.slice(0, 3).map((r) => (
              <li key={r.id} className="wl-raid">
                <span>
                  {r.opponentName} · {r.winner === 'attacker' ? 'broke in' : 'held off'}
                </span>
                <button type="button" className="btn small-btn" onClick={() => setWatch(r)}>
                  Watch
                </button>
              </li>
            ))}
          </>
        )}
        {away.newDay && (
          <li className="wl-new">
            <span className="wl-icon">✦</span>
            <span>
              A new day: 3 raids, new shards and strays in the Wastes, and new missions.
              {me.event ? ` This week: ${me.event.name}. ${me.event.text}` : ''}
            </span>
          </li>
        )}
      </ul>
      <button type="button" className="btn primary wide big-cta" disabled={busy} onClick={collect}>
        {waiting >= 1 ? `Collect ${n(waiting)} Core` : 'Back to my base'}
      </button>
      {revenge.length > 0 && (
        <button
          type="button"
          className="btn wide revenge-cta"
          onClick={() => {
            close();
            go('world');
          }}
        >
          Get revenge on {revenge[0]!.opponentName} (their base glows red in the Wastes)
        </button>
      )}
    </Sheet>
  );
}
