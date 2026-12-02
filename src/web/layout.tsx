// Base layout editor: tap tiles to place Walls and Turrets around your core.
import { useEffect, useState } from 'react';
import { LAYOUT_CENTER, LAYOUT_MAX_PCT, LAYOUT_SIZE, type Layout, checkLayout, defaultLayout, layoutBonus } from '../game';
import { api } from './api';
import { STANCE_NAMES } from './format';
import { useGame } from './game';
import { play } from './sfx';

type Tool = 'wall' | 'turret' | 'erase';

export function LayoutEditor() {
  const { me, refresh, say } = useGame();
  const [draft, setDraft] = useState<Layout | null>(null);
  const [tool, setTool] = useState<Tool>('wall');
  const [busy, setBusy] = useState(false);
  const saved = me?.layout;
  const savedKey = saved ? JSON.stringify({ w: saved.walls, t: saved.turrets }) : '';
  useEffect(() => setDraft(null), [savedKey]);
  if (!me || !saved) return null;
  const lay: Layout = draft ?? { walls: saved.walls, turrets: saved.turrets };
  const max = saved.max;
  const bonus = layoutBonus(lay);
  const at = (x: number, y: number) =>
    lay.walls.some((c) => c.x === x && c.y === y) ? 'wall' : lay.turrets.some((c) => c.x === x && c.y === y) ? 'turret' : null;

  function tap(x: number, y: number) {
    if (x === LAYOUT_CENTER && y === LAYOUT_CENTER) return;
    const without = {
      walls: lay.walls.filter((c) => c.x !== x || c.y !== y),
      turrets: lay.turrets.filter((c) => c.x !== x || c.y !== y),
    };
    const here = at(x, y);
    let next = without;
    if (tool === 'wall' && here !== 'wall') {
      if (without.walls.length >= max.walls) return say(`All ${max.walls} wall pieces are placed. Erase one first, or upgrade Walls.`);
      next = { ...without, walls: [...without.walls, { x, y }] };
    } else if (tool === 'turret' && here !== 'turret') {
      if (without.turrets.length >= max.turrets) return say(`All ${max.turrets} turrets are placed. Erase one first, or upgrade Turrets.`);
      next = { ...without, turrets: [...without.turrets, { x, y }] };
    }
    play('tap');
    setDraft(next);
  }

  async function save() {
    const problem = checkLayout(lay, me!.player.levels.walls, me!.player.levels.turrets);
    if (problem) return say(problem);
    setBusy(true);
    try {
      await api('POST', '/layout', lay);
      play('upgrade');
      say('Layout saved. Raiders now face this setup.');
      await refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not save the layout.');
    } finally {
      setBusy(false);
    }
  }

  const cells = [];
  for (let y = 0; y < LAYOUT_SIZE; y++) {
    for (let x = 0; x < LAYOUT_SIZE; x++) {
      const core = x === LAYOUT_CENTER && y === LAYOUT_CENTER;
      const what = core ? 'core' : at(x, y);
      cells.push(
        <button
          key={`${x},${y}`}
          type="button"
          className={`lc is-${what ?? 'empty'}${!core && x <= 2 && y >= 2 && y <= 4 ? ' in-west' : ''}${!core && y >= 4 && x >= 2 && x <= 4 ? ' in-south' : ''}`}
          onClick={() => tap(x, y)}
          aria-label={core ? 'Your core' : `Tile ${x + 1}, ${y + 1}: ${what ?? 'empty'}`}
        >
          {what === 'wall' && <span className="lc-wall" />}
          {what === 'turret' && <span className="lc-turret" />}
          {core && <span className="lc-core" />}
        </button>,
      );
    }
  }

  return (
    <section id="layout" className="layout-card" aria-label="Base layout">
      <h2>Base layout</h2>
      <p className="muted small">Strike raids hit from the west, Siege from the south, Swarm from every side. Walls in a lane and Turrets beside it add defense, up to +{LAYOUT_MAX_PCT}% per side.</p>
      <div className="layout-wrap">
        <span className="lane-tag lane-n">Swarm</span>
        <span className="lane-tag lane-w">Strike ➜</span>
        <span className="lane-tag lane-e">Swarm</span>
        <span className="lane-tag lane-s">Siege ⬆</span>
        <div className="layout-grid">{cells}</div>
      </div>
      <div className="layout-tools" role="radiogroup" aria-label="Tool">
        {(['wall', 'turret', 'erase'] as Tool[]).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={tool === t} className={`btn${tool === t ? ' selected' : ''}`} onClick={() => setTool(t)}>
            {t === 'wall' ? `Wall ${lay.walls.length}/${max.walls}` : t === 'turret' ? `Turret ${lay.turrets.length}/${max.turrets}` : 'Erase'}
          </button>
        ))}
      </div>
      <div className="np-row">
        {(['strike', 'siege', 'swarm'] as const).map((s) => (
          <span key={s}>
            vs {STANCE_NAMES[s]} <strong>+{bonus[s]}%</strong>
          </span>
        ))}
      </div>
      <div className="layout-actions">
        <button type="button" className="btn" onClick={() => setDraft(defaultLayout(me.player.levels.walls, me.player.levels.turrets))}>
          Balanced
        </button>
        <button type="button" className="btn primary" disabled={busy || draft === null} onClick={save}>
          {draft === null ? 'Saved' : 'Save layout'}
        </button>
      </div>
    </section>
  );
}
