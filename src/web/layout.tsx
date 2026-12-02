// Base layout editor: tap tiles to place Walls and Turrets around your core, then test it against a rival crew.
import { useEffect, useState } from 'react';
import { type BattleSetup, type Drop, LAYOUT_CENTER, LAYOUT_SIZE, type Layout, type Side, type SideTest, checkLayout, defaultLayout } from '../game';
import { api } from './api';
import { BattlePlayback, Stars } from './battle';
import { Sheet } from './chrome';
import { useGame } from './game';
import { play } from './sfx';

type Test = { key: string; sides: SideTest[]; worst: Side; battle: { setup: BattleSetup; drops: Drop[] } };

const SIDE_LABEL: Record<Side, string> = { north: 'North', south: 'South', west: 'West', east: 'East' };

type Tool = 'wall' | 'turret' | 'erase';

export function LayoutEditor() {
  const { me, refresh, say } = useGame();
  const [draft, setDraft] = useState<Layout | null>(null);
  const [tool, setTool] = useState<Tool>('wall');
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<Test | null>(null);
  const [testing, setTesting] = useState(false);
  const [watch, setWatch] = useState(false);
  const [watched, setWatched] = useState(false);
  const saved = me?.layout;
  const savedKey = saved ? JSON.stringify({ w: saved.walls, t: saved.turrets }) : '';
  useEffect(() => setDraft(null), [savedKey]);
  if (!me || !saved) return null;
  const lay: Layout = draft ?? { walls: saved.walls, turrets: saved.turrets };
  const max = saved.max;
  const layKey = JSON.stringify(lay);
  const result = test && test.key === layKey ? test : null;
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

  async function runTest() {
    const problem = checkLayout(lay, me!.player.levels.walls, me!.player.levels.turrets);
    if (problem) return say(problem);
    setTesting(true);
    try {
      const r = await api<Omit<Test, 'key'>>('POST', '/layout/test', lay);
      setTest({ ...r, key: layKey });
      const held = r.sides.filter((x) => x.stars === 0).length;
      play(held === 4 ? 'win' : 'tap');
    } catch (e) {
      say(e instanceof Error ? e.message : 'The test could not run.');
    } finally {
      setTesting(false);
    }
  }

  async function save() {
    const problem = checkLayout(lay, me!.player.levels.walls, me!.player.levels.turrets);
    if (problem) return say(problem);
    setBusy(true);
    try {
      await api('POST', '/layout', lay);
      play('upgrade');
      say('Layout saved. Rival crews now face this setup.');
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
          className={`lc is-${what ?? 'empty'}`}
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
      <p className="muted small">
        Rival crews attack this base while you are away. They scout it and come in from your weakest side, so cover every side. Tap Test to see how each side holds.
      </p>
      <div className="layout-wrap">
        {(['north', 'west', 'east', 'south'] as Side[]).map((side) => {
          const r = result?.sides.find((x) => x.side === side);
          return (
            <span key={side} className={`lane-tag lane-${side[0]}${r ? (r.stars === 0 ? ' held' : ' broke') : ''}${result?.worst === side && r && r.stars > 0 ? ' worst' : ''}`}>
              {SIDE_LABEL[side]}
              {r ? (r.stars === 0 ? ` held ${r.destruction}%` : ` ${'★'.repeat(r.stars)} ${r.destruction}%`) : ''}
            </span>
          );
        })}
        <div className="layout-grid">{cells}</div>
      </div>
      <div className="layout-tools" role="radiogroup" aria-label="Tool">
        {(['wall', 'turret', 'erase'] as Tool[]).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={tool === t} className={`btn${tool === t ? ' selected' : ''}`} onClick={() => setTool(t)}>
            {t === 'wall' ? `Wall ${lay.walls.length}/${max.walls}` : t === 'turret' ? `Turret ${lay.turrets.length}/${max.turrets}` : 'Erase'}
          </button>
        ))}
      </div>
      {result && (
        <p className={`note${result.sides.every((x) => x.stars === 0) ? '' : ' warn'}`}>
          {result.sides.every((x) => x.stars === 0)
            ? 'Every side held against a crew at your level. Nice base.'
            : result.sides.filter((x) => x.stars > 0).length >= 3
              ? `Crews break in on most sides. With ${max.turrets} turret${max.turrets === 1 ? '' : 's'} you cannot cover them all yet: upgrade Turrets and Walls on your Base to place more.`
              : `Weakest side: ${SIDE_LABEL[result.worst]}. A crew would break in there. Move a turret or some walls toward it, then test again.`}{' '}
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setWatched(false);
              setWatch(true);
            }}
          >
            Watch the {SIDE_LABEL[result.worst]} attack
          </button>
        </p>
      )}
      <div className="layout-actions">
        <button type="button" className="btn" onClick={() => setDraft(defaultLayout(me.player.levels.walls, me.player.levels.turrets))}>
          Balanced
        </button>
        <button type="button" className="btn" disabled={testing} onClick={runTest}>
          {testing ? 'Testing…' : '⚔ Test'}
        </button>
        <button type="button" className="btn primary" disabled={busy || draft === null} onClick={save}>
          {draft === null ? 'Saved' : 'Save layout'}
        </button>
      </div>
      {watch && result && (
        <Sheet title={`Crew test: ${SIDE_LABEL[result.worst]} side`} onClose={() => setWatch(false)}>
          <BattlePlayback setup={result.battle.setup} drops={result.battle.drops} onEnd={() => setWatched(true)} />
          {watched && <p className="bt-final">
            <Stars n={result.sides.find((x) => x.side === result.worst)?.stars ?? 0} /> <strong>{result.sides.find((x) => x.side === result.worst)?.destruction ?? 0}% destroyed</strong>
          </p>}
          <p className="muted small">A test only. Nothing is lost.</p>
          <button type="button" className="btn primary wide" onClick={() => setWatch(false)}>
            Back to layout
          </button>
        </Sheet>
      )}
    </section>
  );
}
