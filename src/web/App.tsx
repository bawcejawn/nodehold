import { BottomNav, HowItWorks, Toast, TopBar } from './chrome';
import { Coach } from './coach';
import { useGame } from './game';
import { BaseScreen } from './screens/Base';
import { FirstRun } from './screens/FirstRun';
import { MapScreen } from './screens/Map';
import { MenuScreen } from './screens/Menu';
import { PulseScreen } from './screens/Pulse';
import { ReportsScreen } from './screens/Reports';
import { ShopScreen } from './screens/Shop';

export function App() {
  const { signedIn, me, screen, showHowItWorks, setShowHowItWorks } = useGame();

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
      <main id="main" className="screen" tabIndex={-1}>
        <Coach />
        {screen === 'base' && <BaseScreen />}
        {screen === 'map' && <MapScreen />}
        {screen === 'reports' && <ReportsScreen />}
        {screen === 'pulse' && <PulseScreen />}
        {screen === 'menu' && <MenuScreen />}
        {screen === 'shop' && <ShopScreen />}
      </main>
      <BottomNav />
      {showHowItWorks && <HowItWorks onClose={() => setShowHowItWorks(false)} />}
      <Toast />
    </div>
  );
}
