// The core loop, shown plainly: grow Core, get stronger, win Core, hold your base.
// Also the Strength number in the top bar and its "+Strength" pop.
import { useEffect, useRef, useState } from 'react';
import { nodeStrength, type Strength } from '../game';
import type { MeResponse } from './api';
import { n } from './format';
import { centerOf, fx } from './fx';
import { useGame } from './game';
import { isMuted, play, setMuted } from './sfx';

export function strengthOf(me: MeResponse): Strength {
  const l = me.player.levels;
  return nodeStrength({
    raidCampLevel: l.raid_camp,
    wallsLevel: l.walls,
    turretsLevel: l.turrets,
    attackPct: me.power.attackPct,
    defensePct: me.power.defensePct,
    layoutPct: me.layout.bonus,
  });
}

/** Strength in the top bar. It pops "+N" every time it goes up. */
export function StrengthStat() {
  const { me } = useGame();
  const last = useRef<number | null>(null);
  const [bump, setBump] = useState(0);
  const power = me ? strengthOf(me).power : null;
  useEffect(() => {
    if (power === null) return;
    const before = last.current;
    last.current = power;
    if (before !== null && power > before) {
      const at = centerOf(document.getElementById('stat-strength'));
      fx.float(Math.max(90, at.x), at.y + 24, `+${n(power - before)} Strength`, '#7ff5d6');
      setBump((b) => b + 1);
    }
  }, [power]);
  if (power === null) return null;
  return (
    <div className="stat stat-strength" title="Strength: your attack plus defense" id="stat-strength">
      <dt>Strength</dt>
      <dd key={bump} className={bump ? 'bump' : undefined}>
        {n(power)}
      </dd>
    </div>
  );
}

/** A speaker button to turn sound on or off. */
export function SoundButton() {
  const [off, setOff] = useState(isMuted());
  useEffect(() => {
    const sync = () => setOff(isMuted());
    window.addEventListener('nodehold:sound', sync);
    return () => window.removeEventListener('nodehold:sound', sync);
  }, []);
  return (
    <button
      type="button"
      className="sound-btn"
      aria-pressed={!off}
      aria-label={off ? 'Sound is off. Turn sound on' : 'Sound is on. Turn sound off'}
      title={off ? 'Sound off' : 'Sound on'}
      onClick={() => {
        setMuted(!off);
        setOff(!off);
        window.dispatchEvent(new Event('nodehold:sound'));
        if (off) play('tap');
      }}
    >
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {off ? (
          <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        ) : (
          <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        )}
      </svg>
    </button>
  );
}

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** The four steps of the game, with your live numbers and a button for each. */
export function LoopCard() {
  const { me, go } = useGame();
  if (!me) return null;
  const p = me.player;
  const s = strengthOf(me);
  const steps = [
    {
      n: 1,
      key: 'grow',
      title: 'Grow Core',
      body: `Your Generator makes ${n(p.corePerHour)} Core an hour, even while you are away.`,
      action: { label: 'Collect', run: () => scrollTo('vault') },
    },
    {
      n: 2,
      key: 'build',
      title: 'Get stronger',
      body: 'Spend Core on buildings, units and mods. Every one raises your Strength.',
      action: { label: 'Upgrade', run: () => scrollTo('yard') },
    },
    {
      n: 3,
      key: 'attack',
      title: 'Win more Core',
      body: `Raid nearby bases (${p.raidsLeft} of 3 left today) and beat gyms in the Wastes. Attack ${n(s.attack)}.`,
      action: { label: p.raidsLeft > 0 ? 'Raid' : 'Explore', run: () => go(p.raidsLeft > 0 ? 'map' : 'world') },
    },
    {
      n: 4,
      key: 'defend',
      title: 'Hold your base',
      body: `Other players raid you too. Walls, Turrets and your layout defend ${n(s.defense)}. The first ${p.vault.protectPct}% of your Core is always safe.`,
      action: { label: 'Layout', run: () => scrollTo('layout') },
    },
  ];
  return (
    <section className="loop-card" aria-label="How to play">
      <div className="loop-head">
        <div>
          <h2>Build the strongest node</h2>
          <p className="muted small">Your base is your node. Round and round: each loop makes it stronger.</p>
        </div>
        <div className="loop-strength" aria-label={`Strength ${s.power}`}>
          <span className="loop-num">{n(s.power)}</span>
          <span className="loop-label">Strength</span>
        </div>
      </div>
      <ol className="loop-steps">
        {steps.map((st) => (
          <li key={st.key} className={`loop-step loop-${st.key}`}>
            <span className="loop-n" aria-hidden="true">
              {st.n}
            </span>
            <div className="loop-text">
              <strong>{st.title}</strong>
              <span className="small">{st.body}</span>
            </div>
            <button type="button" className="btn loop-go" onClick={st.action.run}>
              {st.action.label}
            </button>
          </li>
        ))}
      </ol>
      <p className="loop-back small">↻ Then back to step 1. Come back daily: raids, gyms and strays reset every day.</p>
    </section>
  );
}
