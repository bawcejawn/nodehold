import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { accrueCore, coreEarned, pulseEarned } from '../game';
import { ApiFailure, api, type MeResponse } from './api';

export type Screen = 'base' | 'map' | 'reports' | 'pulse' | 'menu' | 'shop';

interface GameState {
  me: MeResponse | null;
  signedIn: boolean | null;
  refresh: () => Promise<void>;
  setSignedOut: () => void;
  serverNow: () => number;
  liveCore: number;
  livePulse: number;
  screen: Screen;
  go: (s: Screen) => void;
  toast: string | null;
  say: (msg: string) => void;
  showHowItWorks: boolean;
  setShowHowItWorks: (v: boolean) => void;
}

const Ctx = createContext<GameState | null>(null);

export function useGame(): GameState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useGame outside GameProvider');
  return v;
}

const HOW_SEEN_KEY = 'nodehold.howItWorksSeen';

function readSeen(): boolean {
  try {
    return localStorage.getItem(HOW_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markHowItWorksSeen(): void {
  try {
    localStorage.setItem(HOW_SEEN_KEY, '1');
  } catch {
    /* private mode: fine */
  }
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [screen, setScreen] = useState<Screen>('base');
  const [toast, setToast] = useState<string | null>(null);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [, setTick] = useState(0);
  const offset = useRef(0);
  const collecting = useRef(false);

  const serverNow = useCallback(() => Date.now() + offset.current, []);

  const refresh = useCallback(async () => {
    try {
      const data = await api<MeResponse>('GET', '/me');
      offset.current = data.now - Date.now();
      setMe(data);
      setSignedIn(true);
      if (!data.checkedInToday && !collecting.current) {
        collecting.current = true;
        // First visit of the day: save Core and count the streak.
        api('POST', '/base/collect')
          .then(() => api<MeResponse>('GET', '/me'))
          .then((d) => setMe(d))
          .catch(() => undefined)
          .finally(() => (collecting.current = false));
      }
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 401) {
        setSignedIn(false);
        setMe(null);
      } else throw err;
    }
  }, []);

  useEffect(() => {
    refresh().catch((e: unknown) => setToast(e instanceof Error ? e.message : 'Could not load.'));
  }, [refresh]);

  useEffect(() => {
    if (signedIn && !readSeen()) setShowHowItWorks(true);
  }, [signedIn]);

  // Re-render once a second so the Core counter and reset timer move.
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Refresh from the server every 60 seconds and when the tab comes back.
  useEffect(() => {
    if (!signedIn) return;
    const t = setInterval(() => void refresh().catch(() => undefined), 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void refresh().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [signedIn, refresh]);

  const say = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((m) => (m === msg ? null : m)), 4500);
  }, []);

  const now = serverNow();
  let liveCore = 0;
  let livePulse = 0;
  if (me) {
    const p = me.player;
    // Display only: the server recomputes the same integer math on every action.
    liveCore = accrueCore(p.core, coreEarned(p.corePerHour, now - p.coreUpdatedAt, p.boostBp.totalBp), p.vault.capacity);
    livePulse = p.pulse + pulseEarned(p.levels.pulse_beacon, now - p.pulseUpdatedAt);
  }

  const value = useMemo<GameState>(
    () => ({
      me,
      signedIn,
      refresh,
      setSignedOut: () => {
        setSignedIn(false);
        setMe(null);
      },
      serverNow,
      liveCore,
      livePulse,
      screen,
      go: (s: Screen) => {
        setScreen(s);
        window.scrollTo({ top: 0 });
      },
      toast,
      say,
      showHowItWorks,
      setShowHowItWorks,
    }),
    [me, signedIn, refresh, serverNow, liveCore, livePulse, screen, toast, say, showHowItWorks],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
