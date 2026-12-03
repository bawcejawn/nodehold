// The guided first session (v2 Phase 1), the training drill, and daily missions.
import { useMemo, useRef, useState } from 'react';
import { type Boost, type Drop, drillSetup } from '../game';
import { ApiFailure, api, type BuildingType, type DrillResponse, type MeResponse } from './api';
import { LiveBattle, Stars } from './battle';
import { Sheet } from './chrome';
import { n } from './format';
import { type Screen, useGame } from './game';

const COACH_KEY = 'nodehold.coach';

function readCoach(): 'done' | null {
  try {
    return localStorage.getItem(COACH_KEY) === 'done' ? 'done' : null;
  } catch {
    return null;
  }
}

function writeCoachDone(): void {
  try {
    localStorage.setItem(COACH_KEY, 'done');
  } catch {
    /* private mode: the guide shows again next time, which is fine */
  }
}

export interface CoachStep {
  id: 'drill' | 'node_core' | 'vault' | 'raid' | 'train' | 'finish';
  title: string;
  body: string;
  /** Where the step happens, so the nav button and the tile can glow. */
  screen: Screen;
  building?: BuildingType;
  /** A card on the screen to scroll to. */
  anchor?: string;
}

export const COACH_STEPS = 5;

/**
 * The next thing a new player should do, worked out from their saved progress.
 * One loop: practice a battle, upgrade, raid with your troops, train more, repeat.
 */
export function coachStep(me: MeResponse): CoachStep | null {
  const p = me.player;
  const c = me.daily.counters;
  if (!me.drillDone)
    return {
      id: 'drill',
      title: 'Try a practice battle',
      body: 'Raids are troop battles. Pick a troop, tap a glowing square around the base to drop it, and your troops attack on their own. This one is free and earns 150 Core.',
      screen: 'base',
    };
  if (p.levels.node_core < 2)
    return {
      id: 'node_core',
      title: 'Upgrade your Node Core',
      body: 'Node Core is your main building. No other building can go higher than it, so raise it first. Tap the glowing Node Core tile.',
      screen: 'base',
      building: 'node_core',
    };
  if (p.levels.vault < 2)
    return {
      id: 'vault',
      title: 'Upgrade your Vault',
      body: 'Your Vault holds your Core. When it is full, new Core is lost, so a bigger Vault lets you save up overnight. Tap the glowing Vault tile.',
      screen: 'base',
      building: 'vault',
    };
  const raided = c.raids > 0 || p.firstRaidWin;
  if (!raided)
    return {
      id: 'raid',
      title: 'Raid a base',
      body: 'You start with a few troops. Open Explore and tap Attack nearest base, or walk into a base marked ⚔. Drop your troops around it and win stars and Core.',
      screen: 'world',
    };
  if (me.army.ready + me.army.training < 6)
    return {
      id: 'train',
      title: 'Train more troops',
      body: 'Troops you drop in a raid are used up. Train new ones in the Raid Camp card on your Base with Core. They are ready in seconds, then raid again.',
      screen: 'base',
      anchor: 'army',
    };
  return {
    id: 'finish',
    title: 'You know the loop',
    body: 'Collect Core, upgrade, train troops, raid. Each day you get 3 raids, new missions and new shards in Explore. Rival crews attack your base while you are away, so test your layout on the Base.',
    screen: 'base',
  };
}

/** The step to highlight, or null once the guide is finished or hidden. */
export function useCoachStep(): CoachStep | null {
  const { me } = useGame();
  if (!me || readCoach() === 'done') return null;
  return coachStep(me);
}

const ORDER: CoachStep['id'][] = ['drill', 'node_core', 'vault', 'raid', 'train', 'finish'];

export function Coach() {
  const { me, go, screen } = useGame();
  const [, setTick] = useState(0);
  const [drill, setDrill] = useState(false);
  const step = useCoachStep();
  if (!me || !step) return null;
  const num = Math.min(COACH_STEPS, ORDER.indexOf(step.id) + 1);
  const finish = () => {
    writeCoachDone();
    setTick((t) => t + 1);
    window.dispatchEvent(new Event('nodehold:world'));
  };
  return (
    <section className="coach" aria-label="Getting started">
      <div className="coach-head">
        <span className="coach-step">{step.id === 'finish' ? 'Guide complete' : `Getting started · step ${num} of ${COACH_STEPS}`}</span>
        {step.id !== 'finish' && (
          <button type="button" className="link-btn" onClick={finish}>
            Hide guide
          </button>
        )}
      </div>
      <h2 className="coach-title">{step.title}</h2>
      <p className="coach-body">{step.body}</p>
      <div className="row-buttons">
        {step.id === 'drill' && (
          <button type="button" className="btn primary" onClick={() => setDrill(true)}>
            Start the drill
          </button>
        )}
        {step.id !== 'drill' && step.id !== 'finish' && screen !== step.screen && (
          <button type="button" className="btn primary" onClick={() => go(step.screen)}>
            Go to {step.screen === 'world' ? 'Explore' : 'your base'}
          </button>
        )}
        {step.anchor && screen === step.screen && (
          <button type="button" className="btn primary" onClick={() => document.getElementById(step.anchor!)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
            Show me
          </button>
        )}
        {step.id === 'finish' && (
          <button type="button" className="btn primary" onClick={finish}>
            Got it
          </button>
        )}
      </div>
      {drill && <DrillSheet onClose={() => setDrill(false)} />}
    </section>
  );
}

/** Training drill: a free practice battle on a small base, with troops the game lends you. Never costs a raid. */
export function DrillSheet({ onClose }: { onClose: () => void }) {
  const { me, refresh, say } = useGame();
  const [result, setResult] = useState<DrillResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const setup = useMemo(() => drillSetup(), []);
  const control = useRef<{ started: boolean; end: () => void } | null>(null);
  if (!me) return null;

  async function send(drops: Drop[], boosts: Boost[], endAt: number) {
    if (!me) return;
    setBusy(true);
    try {
      const r = await api<DrillResponse>('POST', '/drill', { drops, boosts, endAt, revision: me.player.revision });
      setResult(r);
      if (r.firstWin) say(`Practice battle won. +${n(r.rewardCore)} Core.`);
      await refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : 'The practice battle could not start.');
      if (e instanceof ApiFailure && e.status === 409) await refresh().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      title="Practice battle"
      onClose={() => {
        if (control.current?.started && !result) control.current.end();
        else onClose();
      }}
    >
      {result ? (
        <>
          <p className="bt-final">
            <Stars n={result.stars} /> <strong>{result.destruction}% destroyed</strong>
          </p>
          {result.winner === 'attacker' ? (
            <>
              <p>
                <strong>You broke through.</strong> Real raids work the same way, with troops you train in your Raid Camp. Half the base is a star,
                the Core is a star, and everything is a star.
              </p>
              {result.firstWin && <p className="note">+{n(result.rewardCore)} Core for your first practice win.</p>}
              <button type="button" className="btn primary wide" onClick={onClose}>
                Continue
              </button>
            </>
          ) : (
            <>
              <p>
                <strong>The base held.</strong> Drop Rams near the turret first (they go for turrets), then your Sparks and Mites. Fire ⚡ Surge where your
                troops bunch up.
              </p>
              <button
                type="button"
                className="btn primary wide"
                onClick={() => {
                  setResult(null);
                  setRound((r) => r + 1);
                }}
              >
                Try again
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <p className="small">
            A small practice base with one turret. The game lends you the troops, and it never uses one of your 3 daily raids. Sparks hit anything,
            Rams go for turrets and smash walls, Mites slip over walls.
          </p>
          <LiveBattle key={round} setup={setup} busy={busy} control={control} onFinish={(d, b, at) => void send(d, b, at)} />
          {busy && <p className="muted small">Checking the result…</p>}
        </>
      )}
    </Sheet>
  );
}

/** Today's four missions and the all-done bonus. */
export function MissionsCard() {
  const { me, refresh, say } = useGame();
  const [busy, setBusy] = useState<number | null>(null);
  const [drill, setDrill] = useState(false);
  if (!me) return null;
  const d = me.daily;

  async function claim(index: number) {
    if (!me) return;
    setBusy(index);
    try {
      const r = await api<{ core: number; coreKept: number; pulse: number }>('POST', `/missions/${index}/claim`, { revision: me.player.revision });
      say(
        r.coreKept < r.core
          ? `+${n(r.coreKept)} Core (your Vault was full, so ${n(r.core - r.coreKept)} was lost) and +${r.pulse} Pulse.`
          : `+${n(r.core)} Core and +${r.pulse} Pulse.`,
      );
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not collect.');
    } finally {
      await refresh().catch(() => undefined);
      setBusy(null);
    }
  }

  const doneCount = d.missions.filter((m) => m.claimed).length;
  return (
    <section className="card missions" aria-label="Today's missions">
      <div className="missions-head">
        <h2 className="section-title">Today's missions</h2>
        <span className="muted small">
          {doneCount}/{d.missions.length} collected · new set at the reset
        </span>
      </div>
      <ul className="mission-list">
        {d.missions.map((m) => (
          <li key={m.id} className={`mission${m.claimed ? ' claimed' : m.done ? ' ready' : ''}`}>
            <div className="mission-main">
              <span className="mission-title">{m.title}</span>
              <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={m.goal} aria-valuenow={m.progress} aria-label={m.title}>
                <div className="meter-fill" style={{ width: `${(m.progress / m.goal) * 100}%` }} />
              </div>
              <span className="muted small">
                {m.progress}/{m.goal} · +{n(m.rewardCore)} Core, +{m.rewardPulse} Pulse
              </span>
            </div>
            {m.claimed ? (
              <span className="tag ok">Collected</span>
            ) : (
              <button type="button" className="btn small primary" disabled={!m.done || busy !== null} onClick={() => claim(m.index)}>
                Collect
              </button>
            )}
          </li>
        ))}
        <li className={`mission bonus${d.bonus.claimed ? ' claimed' : d.bonus.ready ? ' ready' : ''}`}>
          <div className="mission-main">
            <span className="mission-title">Daily cache: collect all four</span>
            <span className="muted small">
              +{n(d.bonus.rewardCore)} Core, +{d.bonus.rewardPulse} Pulse
            </span>
          </div>
          {d.bonus.claimed ? (
            <span className="tag ok">Collected</span>
          ) : (
            <button type="button" className="btn small primary" disabled={!d.bonus.ready || busy !== null} onClick={() => claim(d.bonus.index)}>
              Open
            </button>
          )}
        </li>
      </ul>
      {me.drillDone && (
        <button type="button" className="link-btn" onClick={() => setDrill(true)}>
          Practice battle (free, no rewards after the first win)
        </button>
      )}
      {drill && <DrillSheet onClose={() => setDrill(false)} />}
    </section>
  );
}
