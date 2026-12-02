// Rivals: who is near you, who to chase, and this week's Signal Rating board (titles only, no prizes).
import { WANTED_SIGNAL_POINTS } from '../game';
import { useEffect, useState } from 'react';
import { api, type RivalNode, type RivalsResponse } from './api';
import { duration, n } from './format';
import { useGame } from './game';
import { queueWalk } from './goal';
import { play } from './sfx';

/** Who to chase next: revenge first, then the strongest base you can beat, then whoever is just above you. */
export function pickChase(r: RivalsResponse): { node: RivalNode; why: string } | null {
  const open = r.byStrength.filter((x) => !x.isYou && x.at && !x.locked && !x.shielded && !x.growing);
  const revenge = open.find((x) => x.revengeRaidId);
  if (revenge) return { node: revenge, why: 'They raided you. Revenge gives bonus loot and rating.' };
  const beat = open.filter((x) => x.beatable)[0];
  if (beat) return { node: beat, why: 'Your attack is stronger than their defense.' };
  const youAt = r.byStrength.findIndex((x) => x.isYou);
  const above = r.byStrength.slice(0, Math.max(0, youAt)).reverse().find((x) => !x.isYou);
  if (above) return { node: above, why: `Pass them to climb to #${youAt} in Strength. Upgrade your Raid Camp to catch up.` };
  return null;
}

function resetIn(ms: number): string {
  const days = Math.floor(ms / 86_400_000);
  return days >= 2 ? `${days} days` : duration(ms);
}

function Tag({ x }: { x: RivalNode }) {
  if (x.isYou) return <span className="rv-tag you">You</span>;
  if (x.coreTakenThisWeek > 0 && !x.revengeRaidId) return <span className="rv-tag revenge">Hit you</span>;
  if (x.revengeRaidId) return <span className="rv-tag revenge">Revenge</span>;
  if (x.locked) return <span className="rv-tag">Locked</span>;
  if (x.shielded) return <span className="rv-tag">Shielded</span>;
  if (x.growing) return <span className="rv-tag">Growing</span>;
  if (x.beatable) return <span className="rv-tag win">Beatable</span>;
  return <span className="rv-tag tough">Tough</span>;
}

/** Your Nemesis: the rival who took the most Core from you this week. */
export function NemesisCard({ data, compact = false }: { data: RivalsResponse; compact?: boolean }) {
  const { go } = useGame();
  const x = data.nemesis;
  if (!x) return null;
  const canHit = Boolean(x.at) && !x.locked && !x.shielded && !x.growing;
  return (
    <section className={`nemesis${compact ? ' compact' : ''}`} aria-label="Your Nemesis">
      <span className="nemesis-kicker">⚔ Your Nemesis</span>
      <strong className="nemesis-name">{x.name}</strong>
      <span className="small">
        Took <strong>{n(x.coreTakenThisWeek)} Core</strong> from you this week in {x.raidedYouThisWeek} raid{x.raidedYouThisWeek === 1 ? '' : 's'}. Strength{' '}
        {n(x.strength)} vs your {n(data.you.strength)}.
      </span>
      {data.wanted?.id === x.id && (
        <span className="small wanted-line">
          🎯 Also Wanted: beat them for a <strong>{n(data.wantedBounty)} Core</strong> bounty and +{WANTED_SIGNAL_POINTS} Signal Rating.
        </span>
      )}
      {canHit ? (
        <button
          type="button"
          className="btn wide nemesis-go"
          onClick={() => {
            play('tap');
            queueWalk(x.at!, go);
          }}
        >
          {x.revengeRaidId ? 'Get revenge (bonus loot)' : 'Strike back'} →
        </button>
      ) : (
        <span className="muted small">{x.shielded ? 'They are shielded for now. Build up and hit back later.' : x.locked ? 'Their base is behind a gate. Beat the warden to reach it.' : 'Grow your node to take them on.'}</span>
      )}
      {!x.beatable && canHit && <span className="muted small">Their defense is above your attack. Upgrade your Raid Camp or pick the counter stance.</span>}
    </section>
  );
}

/** Wanted: the nearby node with the most raid wins this week. Beating it pays a bounty. */
export function WantedCard({ data }: { data: RivalsResponse }) {
  const { go } = useGame();
  const x = data.wanted;
  // When your Nemesis is also Wanted, the Nemesis card carries the bounty instead.
  if (!x || x.id === data.nemesis?.id) return null;
  if (x.isYou)
    return (
      <section className="wanted" aria-label="You are Wanted">
        <span className="wanted-kicker">🎯 You are Wanted</span>
        <span className="small">
          You won the most raids nearby this week ({x.winsThisWeek}). Anyone who beats you gets a bounty, so keep your walls up.
        </span>
      </section>
    );
  const canHit = Boolean(x.at) && !x.locked && !x.shielded && !x.growing;
  return (
    <section className="wanted" aria-label="Wanted">
      <span className="wanted-kicker">🎯 Wanted</span>
      <strong className="wanted-name">{x.name}</strong>
      <span className="small">
        {x.winsThisWeek} raid win{x.winsThisWeek === 1 ? '' : 's'} this week, the most nearby. Beat them for a <strong>{n(data.wantedBounty)} Core</strong> bounty and +
        {WANTED_SIGNAL_POINTS} Signal Rating.
      </span>
      {canHit ? (
        <button
          type="button"
          className="btn wide wanted-go"
          onClick={() => {
            play('tap');
            queueWalk(x.at!, go);
          }}
        >
          Hunt them in Explore →
        </button>
      ) : (
        <span className="muted small">{x.shielded ? 'Shielded for now. Check back later.' : x.locked ? 'Their base is behind a gate you have not opened.' : 'Grow your node to take them on.'}</span>
      )}
    </section>
  );
}

/** Nemesis card for the Base screen (loads rivals on its own). */
export function BaseNemesis() {
  const { me } = useGame();
  const [data, setData] = useState<RivalsResponse | null>(null);
  useEffect(() => {
    const load = () =>
      api<RivalsResponse>('GET', '/rivals')
        .then(setData)
        .catch(() => undefined);
    load();
    window.addEventListener('nodehold:raided', load);
    return () => window.removeEventListener('nodehold:raided', load);
  }, [me?.player.revision]);
  return data ? <NemesisCard data={data} compact /> : null;
}

export function Rivals() {
  const { me, go, serverNow } = useGame();
  const [data, setData] = useState<RivalsResponse | null>(null);
  const [tab, setTab] = useState<'strength' | 'week'>('strength');
  const [all, setAll] = useState(false);

  useEffect(() => {
    api<RivalsResponse>('GET', '/rivals')
      .then(setData)
      .catch(() => setData(null));
  }, [me?.player.revision]);

  if (!data) return null;
  const chase = pickChase(data);
  const walk = (x: RivalNode) => {
    if (!x.at) return;
    play('tap');
    queueWalk(x.at, go);
  };
  const rows: (RivalNode & { rank: number; title?: string | null })[] =
    tab === 'strength'
      ? data.byStrength.map((x, i) => ({ ...x, rank: i + 1 }))
      : data.ladder.map((x) => ({ ...x, rank: x.weekRank }));
  const youIdx = rows.findIndex((x) => x.isYou);
  const shown = all ? rows : rows.filter((_, i) => i < 5 || Math.abs(i - youIdx) <= 1);

  return (
    <section className="rivals" aria-label="Rivals">
      <NemesisCard data={data} />
      <WantedCard data={data} />
      <div className="rv-you">
        <div>
          <span className="rv-big">#{data.you.strengthRank}</span>
          <span className="muted small">in Strength nearby</span>
        </div>
        <div>
          <span className="rv-big">{n(data.you.rating)}</span>
          <span className="muted small">Signal Rating this week</span>
        </div>
      </div>
      {chase && (
        <button type="button" className="hint rv-chase" onClick={() => walk(chase.node)} disabled={!chase.node.at}>
          <span className="hint-label">Next rival</span>
          <span className="hint-main">
            {chase.node.name} · Strength {n(chase.node.strength)} (you {n(data.you.strength)})
          </span>
          <span className="muted small">{chase.why}</span>
          {chase.node.at && <span className="rv-go">Walk there in Explore →</span>}
        </button>
      )}
      <div className="rv-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'strength'} className={tab === 'strength' ? 'on' : ''} onClick={() => setTab('strength')}>
          Strength
        </button>
        <button type="button" role="tab" aria-selected={tab === 'week'} className={tab === 'week' ? 'on' : ''} onClick={() => setTab('week')}>
          This week
        </button>
      </div>
      {tab === 'week' && (
        <p className="muted small">
          Win raids (more stars, more rating), hold off raiders, take revenge, beat the Wanted node, and zap Glitch Hunters with an EMP in Explore. Top 3 nearby earn a title for the week. Resets in{' '}
          {resetIn(Math.max(0, data.weekEndsAt - serverNow()))}.
        </p>
      )}
      <ol className="rv-list">
        {shown.map((x) => (
          <li key={x.id} className={x.isYou ? 'me' : ''}>
            <span className="rv-rank">{x.rank}</span>
            <span className="rv-name">
              {x.name}
              {x.title && <span className="rv-title">{x.title}</span>}
              {x.badge && <span className="rv-badge">{x.badge}</span>}
              {x.house && !x.isYou && <span className="rv-crew">crew</span>}
              {x.raidedYouThisWeek > 0 && !x.isYou && <span className="muted small"> · raided you {x.raidedYouThisWeek}×</span>}
            </span>
            <span className="rv-val">{tab === 'strength' ? n(x.strength) : n(x.rating ?? 0)}</span>
            <Tag x={x} />
            {!x.isYou && x.at && !x.locked ? (
              <button type="button" className="btn small-btn" onClick={() => walk(x)} aria-label={`Walk to ${x.name}`}>
                Go
              </button>
            ) : (
              <span />
            )}
          </li>
        ))}
      </ol>
      {rows.length > shown.length && (
        <button type="button" className="btn wide" onClick={() => setAll(true)}>
          Show all {rows.length}
        </button>
      )}
      {tab === 'week' && <p className="muted small">"crew" marks computer-run rival crews. They raid, defend and climb this board like anyone else.</p>}
    </section>
  );
}
