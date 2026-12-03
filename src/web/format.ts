export function n(value: number): string {
  return value.toLocaleString('en-US');
}

export function pct(bp: number): string {
  const whole = bp / 100;
  return `${Number.isInteger(whole) ? whole : whole.toFixed(1)}%`;
}

export function duration(ms: number): string {
  if (ms <= 0) return 'now';
  const totalMin = Math.ceil(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

/** Time in US Eastern, for example "7:00 PM ET". */
export function easternTime(ms: number): string {
  try {
    return `${new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(ms)} ET`;
  } catch {
    return 'midnight UTC';
  }
}

/** A clock time in the player's own time zone, like "7:00 PM". */
export function clockTime(ms: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(ms);
}

export function localTime(ms: number): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(ms);
}

export function ago(ms: number, now: number): string {
  const d = now - ms;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}h ago`;
  return `${Math.floor(d / 86_400_000)}d ago`;
}

/** Old raid reports and attack bonuses name the troop type they favour. */
export const STANCE_NAMES = { strike: 'Sparks', siege: 'Rams', swarm: 'Mites' } as const;
export const MIX_NAMES = { walls_heavy: 'Walls-heavy', turrets_heavy: 'Turrets-heavy', balanced: 'Balanced' } as const;

/** A countdown with seconds: "45s", "4m 05s", "1h 20m". */
export function clock(ms: number): string {
  if (ms <= 0) return 'done';
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
}
