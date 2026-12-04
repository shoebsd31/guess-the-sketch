import { motion } from "framer-motion";
import { CheckmarkCircleFilled, CrownFilled, EditFilled } from "@fluentui/react-icons";
import type { Snapshot } from "../live/session";
import { ranking } from "../game/engine";
import { AvatarBadge, CountUp } from "./common";

export function PlayerList({ snap, compact }: { snap: Snapshot; compact: boolean }) {
  const s = snap.state;
  const t = s.turn;
  const ranked = ranking(s.players);
  return (
    <ol className={`players ${compact ? "strip" : ""}`} aria-label="Scoreboard" data-testid="scoreboard">
      {ranked.map((p, i) => {
        const drawing = t?.drawerId === p.id && s.phase !== "gameOver";
        const guessed = t?.guessed.find((g) => g.playerId === p.id);
        const offline = !snap.online.has(p.id);
        const mine = p.id === snap.me?.userId;
        return (
          <motion.li
            layout
            transition={{ type: "spring", stiffness: 500, damping: 40 }}
            key={p.id}
            className={`player-row ${drawing ? "drawing" : ""} ${guessed ? "guessed" : ""} ${offline ? "offline" : ""} ${mine ? "mine" : ""}`}
            data-testid="score-row"
            title={offline ? `${p.name} (disconnected)` : p.name}
          >
            {!compact && <span className="rank">#{i + 1}</span>}
            <span className="avatar-wrap">
              <AvatarBadge avatar={p.avatar} size={compact ? 34 : 38} dim={offline} ring={drawing ? "var(--colorBrandBackground)" : guessed ? "#13A10E" : undefined} />
              {drawing && <EditFilled className="badge-icon draw" aria-label="Drawing" />}
              {guessed && <CheckmarkCircleFilled className="badge-icon ok" aria-label="Guessed" />}
            </span>
            <span className="player-meta">
              <span className="player-name">
                {snap.hostUserId === p.id && <CrownFilled className="crown" aria-label="Host" />}
                {p.name}
                {mine && <span className="you"> (you)</span>}
              </span>
              <span className="player-score" data-testid="score">
                <CountUp value={p.score} /> pts
              </span>
            </span>
            {guessed && s.phase === "drawing" && !compact && <span className="gain">+{guessed.points}</span>}
          </motion.li>
        );
      })}
    </ol>
  );
}
