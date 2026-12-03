import { BottomNav, HowItWorks, Toast, TopBar, useSheetsOpen } from './chrome';
import { useEffect, useRef, useState } from 'react';
import { BootSequence, RankUp, useShowBoot } from './boot';
import { Coach } from './coach';
import { FxLayer } from './fx';
import { GoalBar } from './goal';
import { ModPicker } from './mods';
import { WelcomeBack, useRivalSync } from './welcome';
import { useGame } from './game';
import { BaseScreen } from './screens/Base';
import { FirstRun } from './screens/FirstRun';
import { WorldScreen } from './screens/World';
import { MenuScreen } from './screens/Menu';
import { PulseScreen } from './screens/Pulse';
import { ReportsScreen } from './screens/Reports';
import { ShopScreen } from './screens/Shop';

export function App() {
  const { signedIn, me, screen, showHowItWorks, setShowHowItWorks } = useGame();
  const [showBoot, hideBoot] = useShowBoot(me);
  const [rankOpen, setRankOpen] = useState(false);
  const lastPending = useRef<number | null>(null);
  const pending = me?.rank.pending.length ?? 0;
  const [modOpen, setModOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const lastMods = useRef<number | null>(null);
  const modsPending = me?.mods.pending.length ?? 0;
  // Pop-ups wait until any open sheet (a building, a raid, a gym) is closed, so dialogs never stack.
  const sheetsOpen = useSheetsOpen();

  // A new building level with a mod opens the picker first; the rank-up waits.
  useEffect(() => {
    if (lastMods.current !== null && modsPending > lastMods.current) setModOpen(true);
    lastMods.current = modsPending;
  }, [modsPending]);
  useEffect(() => {
    const open = () => setModOpen(true);
    window.addEventListener('nodehold:mods', open);
    return () => window.removeEventListener('nodehold:mods', open);
  }, []);

  // Open the rank-up celebration whenever a new rank is reached.
  useEffect(() => {
    if (lastPending.current !== null && pending > lastPending.current) setRankOpen(true);
    lastPending.current = pending;
  }, [pending]);
  useEffect(() => {
    const open = () => setRankOpen(true);
    window.addEventListener('nodehold:rank', open);
    return () => window.removeEventListener('nodehold:rank', open);
  }, []);

  useRivalSync(me?.player.id ?? null);

  if (signedIn === null) {
    return (
      <main className="loading" aria-busy="true">
        <p>Loading Nodehold…</p>
        <Toast />
      </main>
    );
  }
  if (!signedIn || !me) {
    return (
      <>
        <FirstRun />
        <Toast />
      </>
    );
  }
  return (
    <div className={`app skin-${me.player.skin}`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <TopBar />
      {!showBoot && <GoalBar />}
      <main id="main" className="screen" tabIndex={-1}>
        {screen !== 'world' && <Coach />}
        {screen === 'base' && <BaseScreen />}
        {screen === 'world' && <WorldScreen />}
        {screen === 'reports' && <ReportsScreen />}
        {screen === 'pulse' && <PulseScreen />}
        {screen === 'menu' && <MenuScreen />}
        {screen === 'shop' && <ShopScreen />}
      </main>
      <BottomNav />
      {showHowItWorks && <HowItWorks onClose={() => setShowHowItWorks(false)} />}
      {modOpen && !showBoot && !welcomeOpen && sheetsOpen === 0 && modsPending > 0 && <ModPicker onClose={() => setModOpen(false)} />}
      {rankOpen && !showBoot && !welcomeOpen && sheetsOpen === 0 && !(modOpen && modsPending > 0) && <RankUp onClose={() => setRankOpen(false)} />}
      <WelcomeBack blocked={showBoot} onOpenChange={setWelcomeOpen} />
      {showBoot && <BootSequence onDone={hideBoot} />}
      <FxLayer />
      <Toast />
    </div>
  );
}
