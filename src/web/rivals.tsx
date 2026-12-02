// Rivals: who is near you, who to chase, and this week's Signal Rating board (titles only, no prizes).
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
  if (x.revengeRaidId) return <span className="rv-tag revenge">Revenge</span>;
  if (x.locked) return <span className="rv-tag">Locked</span>;
  if (x.shielded) return <span className="rv-tag">Shielded</span>;
  if (x.growing) return <span className="rv-tag">Growing</span>;
  if (x.beatable) return <span className="rv-tag win">Beatable</span>;
  return <span className="rv-tag tough">Tough</span>;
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
          Win raids (more stars, more rating), hold off raiders, and take revenge. Top 3 nearby earn a title for the week. Resets in{' '}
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
      {tab === 'week' && rows.length <= 1 && <p className="muted small">No other players nearby yet. House nodes are not on this board.</p>}
    </section>
  );
}
