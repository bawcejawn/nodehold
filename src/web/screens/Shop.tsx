import { useCallback, useEffect, useState } from 'react';
import { api, type ShopResponse } from '../api';
import { useGame } from '../game';

export function ShopScreen() {
  const { refresh, say, go } = useGame();
  const [shop, setShop] = useState<ShopResponse | null>(null);
  const load = useCallback(async () => setShop(await api<ShopResponse>('GET', '/shop')), []);
  useEffect(() => {
    load().catch((e: unknown) => say(e instanceof Error ? e.message : 'Could not load skins.'));
  }, [load, say]);

  async function equip(id: string) {
    try {
      await api('POST', '/shop/equip', { skinId: id });
      await Promise.all([load(), refresh()]);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Could not equip.');
    }
  }

  return (
    <>
      <button type="button" className="btn ghost small" onClick={() => go('menu')}>
        ← Menu
      </button>
      <h1 className="screen-title">Skins</h1>
      <p className="muted small">Skins are free unlocks. They change how your base looks, never its power.</p>
      {!shop ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <ul className="skins">
            {shop.skins.map((s) => (
              <li key={s.id} className={`skin-card skin-${s.id}${s.unlocked ? '' : ' locked'}`}>
                <span className="swatch" aria-hidden="true" />
                <strong>{s.name}</strong>
                <span className="muted small">{s.unlocked ? 'Unlocked' : s.unlock}</span>
                {s.equipped ? (
                  <span className="tag ok">Equipped</span>
                ) : (
                  <button type="button" className="btn small" disabled={!s.unlocked} onClick={() => equip(s.id)}>
                    {s.unlocked ? 'Equip' : 'Locked'}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!shop.purchasesOpen && <p className="note">{shop.notes.core}</p>}
        </>
      )}
    </>
  );
}
