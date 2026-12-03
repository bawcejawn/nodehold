import { useEffect, useState } from "react";
import { BaseScene } from "../basescene";
import { BattlePlayback, Stars } from "../battle";
import type { RaidBattle } from "../raid";
import { api } from "../api";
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
  refunded = null,
  battle: given,
  watched = false,
}: {
  report: R;
  onClose: () => void;
  closeLabel?: string;
  refunded?: 'rookie' | 'second' | null;
  battle?: RaidBattle;
  /** The player just fought it live, so jump to the end. */
  watched?: boolean;
}) {
  const { me, go } = useGame();
  const planned = report.stars !== undefined;
  const [battle, setBattle] = useState<RaidBattle>(given ?? null);
  const [done, setDone] = useState(!planned);
  const [skip, setSkip] = useState(false);
  useEffect(() => {
    if (!planned || given) return;
    let live = true;
    api<{ battle: RaidBattle }>("GET", `/raids/${report.raidId}/battle`)
      .then((r) => live && (r.battle ? setBattle(r.battle) : setDone(true)))
      .catch(() => live && setDone(true));
    return () => {
      live = false;
    };
  }, [planned, given, report.raidId]);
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
    <Sheet title={done ? title : mine ? `Attacking ${report.opponentName}` : `${report.opponentName} attacks!`} onClose={onClose}>
      {planned && battle ? (
        <BattlePlayback setup={battle.setup} drops={battle.drops} boosts={battle.boosts} endAt={battle.endAt} skipNow={skip || watched} onEnd={() => setDone(true)} />
      ) : planned ? null : !mine && me ? (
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
      {planned && done && (
        <p className="bt-final">
          <Stars n={report.stars ?? 0} /> <strong>{report.destruction ?? 0}% destroyed</strong>
          {report.trophies !== undefined && report.trophies !== 0 && (
            <span className={report.trophies > 0 ? "bt-trophy up" : "bt-trophy down"}>
              {" "}
              🏆 {report.trophies > 0 ? "+" : ""}
              {report.trophies}
            </span>
          )}
        </p>
      )}
      {planned && done && mine && me && (
        <p className="muted small" style={{ textAlign: "center" }}>
          {report.leagueBonusCore ? `League bonus +${n(report.leagueBonusCore)} Core. ` : ""}
          Daily Star Bonus: {Math.min(me.starBonus.goal, me.starBonus.stars)} / {me.starBonus.goal} stars today.
        </p>
      )}
      {planned && done && !mine && "from" in report && report.from && (
        <p className="note defense-hint">
          {won
            ? `They came in from the ${report.from} and your base held. `
            : `They broke in from the ${report.from} side. Cover it with a turret or walls, then test your layout. `}
          <button
            type="button"
            className="btn small"
            onClick={() => {
              onClose();
              go("base");
              window.setTimeout(() => document.getElementById("layout")?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
            }}
          >
            {won ? "Check my layout" : "Fix my layout"}
          </button>
        </p>
      )}
      {done && (<>
      <p>
        {mine
          ? `You raided ${report.opponentName}`
          : `${report.opponentName} raided you`}
        {planned ? null : ` with ${STANCE_NAMES[report.stance]}`}
        {report.revenge ? " (Revenge)" : ""}.
        {planned ? "" : ` Attack ${n(report.attack)} vs defense ${n(report.defense)}.`}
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
              ? refunded === 'rookie'
                ? "No loot this time. Rookie retry: you got the attempt back."
                : refunded === 'second'
                  ? "No loot this time. Second chance: your first lost raid each day keeps the attempt, so try again. The troops you dropped are spent."
                  : "No loot this time. The attempt is spent."
              : `Your defense earned ${n(report.defenseRewardCore)} Core.`}
          </li>
          {mine && (
            <li>They earned {n(report.defenseRewardCore)} Core for holding.</li>
          )}
          <li>No new shield.</li>
        </ul>
      )}
      </>)}
      <button type="button" className="btn primary wide" onClick={done ? onClose : () => setSkip(true)}>
        {done ? closeLabel : "Skip to result"}
      </button>
    </Sheet>
  );
}
