// The guided first session (v2 Phase 1), the training drill, and daily missions.
import { useRef, useState } from 'react';
import { ApiFailure, api, type BuildingType, type DrillResponse, type MeResponse, type Stance } from './api';
import { BattleScene } from './art';
import { Sheet } from './chrome';
import { STANCE_LINES } from './copy';
import { STANCE_NAMES, n } from './format';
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
  id: 'drill' | 'node_core' | 'raid_camp' | 'scout' | 'raid' | 'report' | 'finish';
  title: string;
  body: string;
  /** Where the step happens, so the nav button and the tile can glow. */
  screen: Screen;
  building?: BuildingType;
}

export const COACH_STEPS = 6;

/** The next thing a new player should do, worked out from their saved progress. */
export function coachStep(me: MeResponse): CoachStep | null {
  const p = me.player;
  const c = me.daily.counters;
  if (!me.drillDone)
    return {
      id: 'drill',
      title: 'Run a training drill',
      body: 'A raid is a contest: your Raid Camp attack against their Walls and Turrets. Try it on a practice target first. It is free and earns 150 Core.',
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
  if (p.levels.raid_camp < 2)
    return {
      id: 'raid_camp',
      title: 'Upgrade your Raid Camp',
      body: 'Your Raid Camp sets your attack. Level 2 doubles it, which is enough to beat the weakest nearby bases.',
      screen: 'base',
      building: 'raid_camp',
    };
  const raided = c.raids > 0 || p.firstRaidWin;
  if (!raided && c.scouted === 0)
    return {
      id: 'scout',
      title: 'Scout a base',
      body: 'Open the Map. Your scout is the gold drone. Tap a base to plan a walk next to it, then tap Walk. Arriving next to a base reveals its Walls and Turrets.',
      screen: 'map',
    };
  if (!raided)
    return {
      id: 'raid',
      title: 'Send your first raid',
      body: 'Tap a base with a gold ring: it is in range. The bars show your attack for each stance. Pick the one marked ★ and send it.',
      screen: 'map',
    };
  if (me.unreadReports > 0)
    return {
      id: 'report',
      title: 'Read your report',
      body: 'Every raid, yours or against you, leaves a report. Open Reports to see what happened.',
      screen: 'reports',
    };
  return {
    id: 'finish',
    title: 'You know the basics',
    body: 'Your base keeps making Core while you are away. Each day you get new missions, 3 raids and 8 scout moves. They refill at the daily reset.',
    screen: 'base',
  };
}

/** The step to highlight, or null once the guide is finished or hidden. */
export function useCoachStep(): CoachStep | null {
  const { me } = useGame();
  if (!me || readCoach() === 'done') return null;
  return coachStep(me);
}

const ORDER: CoachStep['id'][] = ['drill', 'node_core', 'raid_camp', 'scout', 'raid', 'report', 'finish'];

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
            Go to {step.screen === 'map' ? 'the Map' : step.screen === 'reports' ? 'Reports' : 'your base'}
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

/** Training drill: real combat math against a practice target. Never costs a raid. */
export function DrillSheet({ onClose }: { onClose: () => void }) {
  const { me, refresh, say } = useGame();
  const [stance, setStance] = useState<Stance | null>(null);
  const [result, setResult] = useState<DrillResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const runs = useRef(0);
  if (!me) return null;
  const camp = me.player.levels.raid_camp;

  async function send() {
    if (!stance || !me) return;
    setBusy(true);
    try {
      const r = await api<DrillResponse>('POST', '/drill', { stance, revision: me.player.revision });
      runs.current += 1;
      setResult(r);
      if (r.firstWin) say(`Drill won. +${n(r.rewardCore)} Core.`);
      await refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : 'The drill could not start.');
      if (e instanceof ApiFailure && e.status === 409) await refresh().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="Training drill" onClose={onClose}>
      {result ? (
        <>
          <BattleScene
            key={runs.current}
            attack={result.attack}
            defense={result.defense}
            stance={result.stance}
            breached={result.winner === 'attacker'}
            attackerName="You"
            defenderName="the practice target"
            seed={`drill-${runs.current}`}
          />
          {result.winner === 'attacker' ? (
            <>
              <p>
                <strong>You broke through.</strong> {STANCE_NAMES[result.stance]} gets +25% against a walls-heavy base, so your{' '}
                {n(result.attack)} attack beat their {n(result.defense)} defense.
              </p>
              {result.firstWin && <p className="note">+{n(result.rewardCore)} Core for your first drill win.</p>}
              <p>Real raids work the same way. Scout a base to see its mix, then pick the stance that counters it.</p>
              <button type="button" className="btn primary wide" onClick={onClose}>
                Continue
              </button>
            </>
          ) : (
            <>
              <p>
                <strong>The target held.</strong> Your {n(result.attack)} attack did not beat its {n(result.defense)} defense. This
                target has lots of Walls and no Turrets. Which stance beats walls-heavy?
              </p>
              <button type="button" className="btn primary wide" onClick={() => setResult(null)}>
                Try another stance
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <p>
            Practice target: <strong>walls-heavy</strong> (Walls {2 * camp}, no Turrets). Defense {n(1200 * camp)}. Your Raid Camp is level{' '}
            {camp}. Training never uses one of your 3 daily raids.
          </p>
          <fieldset className="stances">
            <legend>Pick a stance</legend>
            {(['strike', 'siege', 'swarm'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`btn stance${stance === s ? ' selected' : ''}`}
                aria-pressed={stance === s}
                onClick={() => setStance(s)}
              >
                <strong>{STANCE_NAMES[s]}</strong>
                <span>{STANCE_LINES[s]}</span>
              </button>
            ))}
          </fieldset>
          <button type="button" className="btn primary wide" disabled={!stance || busy} onClick={send}>
            Send training raid
          </button>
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
          Practice in the training drill (free, no rewards after the first win)
        </button>
      )}
      {drill && <DrillSheet onClose={() => setDrill(false)} />}
    </section>
  );
}
