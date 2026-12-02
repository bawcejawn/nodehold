// This week's world event, shown as a strip in Explore and on Base.
import { useGame } from './game';
import { duration } from './format';

const ICON: Record<string, string> = { gyms: '★', prime: '✦', storm: '◆', surge: '⚡' };

export function EventBanner({ compact = false }: { compact?: boolean }) {
  const { me, serverNow } = useGame();
  if (!me?.event) return null;
  const e = me.event;
  const left = Math.max(0, e.endsAt - serverNow());
  const days = Math.floor(left / 86_400_000);
  return (
    <div className={`event-banner event-${e.id}${compact ? ' compact' : ''}`} role="note" aria-label={`World event: ${e.name}`}>
      <span className="event-icon" aria-hidden="true">
        {ICON[e.id] ?? '✦'}
      </span>
      <span className="event-body">
        <strong>{e.name}</strong> <span>{e.text}</span>
        {!compact && (
          <span className="muted small">
            {' '}
            {days >= 2 ? `${days} days left` : `${duration(left)} left`} · Next week: {e.next.name}
          </span>
        )}
      </span>
    </div>
  );
}
