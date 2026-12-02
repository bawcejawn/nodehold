import { BaseScene } from "../basescene";
import { useGame } from "../game";
import type { Report, RaidResponse } from "../api";
import { BattleScene } from "../art";
import { Sheet } from "../chrome";
import { STANCE_NAMES, localTime, n } from "../format";

type R = RaidResponse["report"] | Report;

export function RaidResult({
  report,
  onClose,
  closeLabel = "Close",
  refunded = false,
}: {
  report: R;
  onClose: () => void;
  closeLabel?: string;
  refunded?: boolean;
}) {
  const { me } = useGame();
  const mine = report.role === "attacker";
  const won =
    (mine && report.winner === "attacker") ||
    (!mine && report.winner === "defender");
  const title = mine
    ? won
      ? "Raid won"
      : "Raid held off"
    : won
      ? "You defended"
      : "You were raided";
  return (
    <Sheet title={title} onClose={onClose}>
      {!mine && me ? (
        <BaseScene
          levels={me.player.levels}
          layout={me.layout}
          replay={{
            attack: report.attack,
            defense: report.defense,
            stance: report.stance,
            breached: report.winner === "attacker",
            seed: report.raidId,
          }}
        />
      ) : (
        <BattleScene
          attack={report.attack}
          defense={report.defense}
          stance={report.stance}
          breached={report.winner === "attacker"}
          attackerName={mine ? "You" : report.opponentName}
          defenderName={mine ? report.opponentName : "your node"}
          seed={report.raidId}
          viewerAttacked={mine}
        />
      )}
      <p>
        {mine
          ? `You raided ${report.opponentName}`
          : `${report.opponentName} raided you`}{" "}
        with {STANCE_NAMES[report.stance]}
        {report.revenge ? " (Revenge)" : ""}. Attack {n(report.attack)} vs
        defense {n(report.defense)}.
      </p>
      {report.winner === "attacker" ? (
        <ul className="result-list">
          <li>
            {mine ? "You took" : "They took"}{" "}
            <strong>{n(report.lootCore)} Core</strong> and{" "}
            <strong>{n(report.lootPulse)} Pulse</strong>.
          </li>
          {report.defenderShieldEndsAt && (
            <li>
              {mine ? "Their" : "Your"} node is shielded until{" "}
              {localTime(report.defenderShieldEndsAt)}.
            </li>
          )}
          {!mine && report.revengeUntil && (
            <li>
              Revenge is open until {localTime(report.revengeUntil)}. Find them
              in the Wastes: their base glows red.
            </li>
          )}
        </ul>
      ) : (
        <ul className="result-list">
          <li>
            {mine
              ? refunded
                ? "No loot this time. Rookie retry: you got the attempt back."
                : "No loot this time. The attempt is spent."
              : `Your defense earned ${n(report.defenseRewardCore)} Core.`}
          </li>
          {mine && (
            <li>They earned {n(report.defenseRewardCore)} Core for holding.</li>
          )}
          <li>No new shield.</li>
        </ul>
      )}
      <button type="button" className="btn primary wide" onClick={onClose}>
        {closeLabel}
      </button>
    </Sheet>
  );
}
