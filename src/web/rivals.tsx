// Rivals: who is near you, who to chase, and this week's Signal Rating board (titles only, no prizes).
import { SEASON_TITLES, WANTED_SIGNAL_POINTS } from '../game';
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

/** Your finish in the season that just ended. Shown until you close it. */
function SeasonResult({ data }: { data: RivalsResponse }) {
  const r = data.season.lastResult;
  const key = r ? `nodehold.seasonSeen.${r.number}` : '';
  const [hidden, setHidden] = useState(() => {
    try {
      return !r || localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  if (!r || hidden) return null;
  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(key, '1');
    } catch {
      /* private mode */
    }
  };
  return (
    <section className={`season-result${r.rank > 0 ? ' won' : ''}`} aria-label={`Season ${r.number} result`}>
      <span className="wanted-kicker">Season {r.number} is over</span>
      {r.title ? (
        <>
          <strong className="wanted-name">
            #{r.rank} nearby: {r.title}
          </strong>
          <span className="small">
            {n(r.rating)} Signal Rating. Your title stays with you, and you unlocked {r.rank === 1 ? 'the Prime Crown and Signal Halo base looks' : 'the Signal Halo base look'}{' '}
            (Menu, then Skins).
          </span>
        </>
      ) : (
        <span className="small">
          You finished with {n(r.rating)} Signal Rating. Season {data.season.number} has started fresh: everyone is back to zero, so this is your shot at the top 3.
        </span>
      )}
      <button type="button" className="btn wide" onClick={close}>
        On to Season {data.season.number}
      </button>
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
  const [tab, setTab] = useState<'strength' | 'trophies' | 'week' | 'season'>('strength');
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
      : tab === 'trophies'
        ? [...data.byStrength].sort((a, b) => b.trophies - a.trophies || b.strength - a.strength).map((x, i) => ({ ...x, rank: i + 1, title: x.league }))
      : tab === 'season'
        ? data.season.ladder.map((x, i) => ({ ...x, rank: i + 1, title: x.seasonRank !== null && x.seasonRank <= 3 ? `on track: ${SEASON_TITLES[x.seasonRank - 1]}` : null }))
        : data.ladder.map((x) => ({ ...x, rank: x.weekRank }));
  const youIdx = rows.findIndex((x) => x.isYou);
  const shown = all ? rows : rows.filter((_, i) => i < 5 || Math.abs(i - youIdx) <= 1);

  return (
    <section className="rivals" aria-label="Rivals">
      <SeasonResult data={data} />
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
        <button type="button" role="tab" aria-selected={tab === 'trophies'} className={tab === 'trophies' ? 'on' : ''} onClick={() => setTab('trophies')}>
          Trophies
        </button>
        <button type="button" role="tab" aria-selected={tab === 'week'} className={tab === 'week' ? 'on' : ''} onClick={() => setTab('week')}>
          This week
        </button>
        <button type="button" role="tab" aria-selected={tab === 'season'} className={tab === 'season' ? 'on' : ''} onClick={() => setTab('season')}>
          Season {data.season.number}
        </button>
      </div>
      {tab === 'season' && (
        <p className="muted small">
          Season {data.season.number} adds up your Signal Rating over 4 weeks. When it ends, the top 3 players nearby keep a season title for good, and get a base look
          (Signal Halo for the top 3, Prime Crown for #1). Then a fresh season starts. Ends in {resetIn(Math.max(0, data.season.endsAt - serverNow()))}.
        </p>
      )}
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
              {x.forkBadge && <span className="rv-badge rv-fork">{x.forkBadge}</span>}
              {x.badge && <span className="rv-badge">{x.badge}</span>}
              {x.house && !x.isYou && <span className="rv-crew">crew</span>}
              {x.raidedYouThisWeek > 0 && !x.isYou && <span className="muted small"> · raided you {x.raidedYouThisWeek}×</span>}
            </span>
            <span className="rv-val">{tab === 'strength' ? n(x.strength) : tab === 'trophies' ? `🏆 ${n(x.trophies)}` : tab === 'season' ? n(x.seasonRating) : n(x.rating ?? 0)}</span>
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
