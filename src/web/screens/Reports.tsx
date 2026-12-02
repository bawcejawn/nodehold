import { useCallback, useEffect, useState } from 'react';
import { api, type Report } from '../api';
import { ago, localTime, n } from '../format';
import { useGame } from '../game';
import { RaidResult } from './RaidResult';
import { Rivals } from '../rivals';

export function summary(r: Report): string {
  if (r.role === 'attacker') {
    return r.winner === 'attacker'
      ? `You raided ${r.opponentName} · +${n(r.lootCore)} Core · +${n(r.lootPulse)} Pulse`
      : `${r.opponentName} held off your raid · no loot`;
  }
  if (r.winner === 'attacker') {
    const parts = [`${r.opponentName} raided you`, `they took ${n(r.lootCore)} Core`];
    if (r.defenderShieldEndsAt) parts.push(`shield until ${localTime(r.defenderShieldEndsAt)}`);
    if (r.revengeAvailable) parts.push('Revenge');
    return parts.join(' · ');
  }
  return `You held off ${r.opponentName} · +${n(r.defenseRewardCore)} Core`;
}

export function ReportsScreen() {
  const { refresh, say, serverNow, go } = useGame();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [open, setOpen] = useState<Report | null>(null);

  const load = useCallback(async () => {
    const res = await api<{ reports: Report[] }>('GET', '/reports');
    setReports(res.reports);
  }, []);

  useEffect(() => {
    load().catch((e: unknown) => say(e instanceof Error ? e.message : 'Could not load reports.'));
  }, [load, say]);

  async function openReport(r: Report) {
    setOpen(r);
    if (r.unread) {
      await api('POST', `/reports/${r.id}/read`).catch(() => undefined);
      setReports((list) => list?.map((x) => (x.id === r.id ? { ...x, unread: false } : x)) ?? null);
      void refresh().catch(() => undefined);
    }
  }

  const now = serverNow();
  return (
    <>
      <h1 className="screen-title">Rivals</h1>
      <Rivals />
      <h2 className="section-title">Raid reports</h2>
      {!reports ? (
        <p className="muted">Loading…</p>
      ) : reports.length === 0 ? (
        <p className="muted">No raids yet. Open Explore, walk up to a base, and send your first raid.</p>
      ) : (
        <ul className="report-list">
          {reports.map((r) => (
            <li key={r.id}>
              <button type="button" className={`report${r.unread ? ' unread' : ''}`} onClick={() => openReport(r)}>
                {r.unread && <span className="sr-only">Unread. </span>}
                <span>{summary(r)}</span>
                <span className="muted small">{ago(r.createdAt, now)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <RaidResult
          report={open}
          closeLabel={open.revengeAvailable ? 'Find them in the Wastes for Revenge' : 'Close'}
          onClose={() => {
            const toMap = open.revengeAvailable;
            setOpen(null);
            if (toMap) go('world');
          }}
        />
      )}
    </>
  );
}
