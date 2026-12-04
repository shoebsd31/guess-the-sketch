import { Badge, Button, Text } from "@fluentui/react-components";
import { ArrowCounterclockwiseRegular, HomeRegular } from "@fluentui/react-icons";
import { AnimatePresence, motion } from "framer-motion";
import type { GameSession, Snapshot } from "../live/session";
import { ranking } from "../game/engine";
import { CATEGORIES } from "../game/words";
import { AvatarBadge, TimerRing } from "./common";
import { CHOOSE_SECONDS } from "../game/rules";

const pop = {
  initial: { opacity: 0, scale: 0.92, y: 12 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.96, y: -8 },
  transition: { type: "spring", stiffness: 320, damping: 26 },
} as const;

export function Overlays({ session, snap, now }: { session: GameSession; snap: Snapshot; now: number }) {
  const s = snap.state;
  const t = s.turn;
  const key = `${s.phase}-${t?.id ?? ""}`;
  let content: JSX.Element | null = null;

  // Once the drawer picked, close their chooser instantly (don't wait for the host round-trip).
  if (s.phase === "choosing" && t && !snap.secret) content = <Choosing session={session} snap={snap} now={now} />;
  else if (s.phase === "drawing" && snap.isDrawer && !snap.isActiveDrawer)
    content = (
      <div className="overlay-card">
        <div className="big-emoji">🪟</div>
        <Text weight="semibold" size={500}>You're drawing in another window</Text>
        <Text className="muted">Use the window where you picked the word.</Text>
      </div>
    );
  else if (s.phase === "turnEnd" && t) content = <TurnEnd snap={snap} />;
  else if (s.phase === "gameOver") content = <GameOver session={session} snap={snap} />;

  return (
    <AnimatePresence mode="wait">
      {content && (
        <motion.div
          key={key}
          className="overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          // stop blocking the board the moment an overlay starts leaving
          exit={{ opacity: 0, pointerEvents: "none", transition: { duration: 0.18 } }}
        >
          <motion.div {...pop} className="overlay-inner">
            {content}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Choosing({ session, snap, now }: { session: GameSession; snap: Snapshot; now: number }) {
  const s = snap.state;
  const t = s.turn!;
  const drawer = s.players.find((p) => p.id === t.drawerId);
  const remaining = (s.phaseEndsAt ?? now) - now;
  const firstTurnOfRound = s.turnIndex === 0;
  return (
    <div className="overlay-card choosing" data-testid="choosing">
      {firstTurnOfRound && (
        <motion.div className="round-banner" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
          Round {s.round} of {s.settings.rounds}
        </motion.div>
      )}
      {snap.options ? (
        <>
          <Text weight="semibold" size={500}>Choose a word to draw</Text>
          <div className="word-options">
            {snap.options.map((o, i) => {
              const cat = CATEGORIES.find((c) => c.id === o.category);
              return (
                <motion.button
                  key={o.word}
                  className={`word-option diff-${o.difficulty}`}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: 0.06 * i } }}
                  whileHover={{ y: -4 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => session.chooseWord(o)}
                  data-testid="word-option"
                >
                  <span className="wo-word">{o.word}</span>
                  <span className="wo-meta">
                    <span>{cat ? `${cat.emoji} ${cat.label}` : "⭐ Custom"}</span>
                    <span className={`diff ${o.difficulty}`}>{o.difficulty}</span>
                  </span>
                </motion.button>
              );
            })}
          </div>
          <div className="choose-timer">
            <TimerRing remaining={remaining} total={CHOOSE_SECONDS * 1000} size={40} />
            <Text size={200} className="muted">A word is picked for you when time runs out</Text>
          </div>
        </>
      ) : (
        <>
          {drawer && <AvatarBadge avatar={drawer.avatar} size={72} ring="var(--colorBrandBackground)" />}
          <Text weight="semibold" size={500}>{snap.isDrawer ? "Get ready…" : `${drawer?.name ?? "Someone"} is choosing a word`}</Text>
          <span className="dots"><i /><i /><i /></span>
        </>
      )}
    </div>
  );
}

function TurnEnd({ snap }: { snap: Snapshot }) {
  const s = snap.state;
  const t = s.turn!;
  const drawer = s.players.find((p) => p.id === t.drawerId);
  const word = t.word ?? snap.secret?.word ?? null;
  const rows = [
    ...t.guessed.map((g) => ({ id: g.playerId, pts: g.points, label: "" })),
    ...(t.drawerPoints ? [{ id: t.drawerId, pts: t.drawerPoints, label: "drawer" }] : []),
  ].sort((a, b) => b.pts - a.pts);
  const reason =
    t.endReason === "allGuessed" ? "Everyone got it! 🎉" : t.endReason === "drawerLeft" ? `${drawer?.name ?? "The drawer"} left` : t.endReason === "skipped" ? "Turn skipped" : "Time's up!";
  return (
    <div className="overlay-card turn-end" data-testid="turn-end">
      <Text className="muted">{reason}</Text>
      <div className="reveal-label">The word was</div>
      <motion.div className="reveal-word" initial={{ scale: 0.5, rotate: -4 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 14 }} data-testid="revealed-word">
        {word ?? "???"}
      </motion.div>
      {rows.length > 0 ? (
        <ul className="gains">
          {rows.map((r, i) => {
            const p = s.players.find((x) => x.id === r.id);
            if (!p) return null;
            return (
              <motion.li key={r.id + r.label} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0, transition: { delay: 0.25 + i * 0.07 } }}>
                <AvatarBadge avatar={p.avatar} size={26} />
                <span className="g-name">{p.name}{r.label && <Badge size="small" appearance="tint" className="ml">✏️ drawer</Badge>}</span>
                <span className="g-pts">+{r.pts}</span>
              </motion.li>
            );
          })}
        </ul>
      ) : (
        <Text className="muted">No points this turn</Text>
      )}
    </div>
  );
}

function GameOver({ session, snap }: { session: GameSession; snap: Snapshot }) {
  const ranked = ranking(snap.state.players);
  const podium = [ranked[1], ranked[0], ranked[2]].filter(Boolean);
  const medal = (p: (typeof ranked)[number]) => ["🥇", "🥈", "🥉"][ranked.indexOf(p)];
  const heights = { 0: 120, 1: 88, 2: 64 } as Record<number, number>;
  return (
    <div className="overlay-card game-over" data-testid="game-over">
      <Text weight="bold" size={700}>🏆 Game over!</Text>
      <Text className="muted">{ranked[0] ? `${ranked[0].name} wins with ${ranked[0].score} points` : ""}</Text>
      <div className="podium">
        {podium.map((p) => {
          const place = ranked.indexOf(p);
          return (
            <motion.div key={p.id} className={`podium-col place-${place + 1}`} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.2 + (2 - place) * 0.25 } }}>
              <AvatarBadge avatar={p.avatar} size={place === 0 ? 64 : 50} />
              <span className="podium-name">{p.name}</span>
              <span className="podium-score">{p.score}</span>
              <motion.div className="podium-block" initial={{ height: 0 }} animate={{ height: heights[place], transition: { delay: 0.2 + (2 - place) * 0.25, type: "spring" } }}>
                {medal(p)}
              </motion.div>
            </motion.div>
          );
        })}
      </div>
      {ranked.length > 3 && (
        <ol className="rest" start={4}>
          {ranked.slice(3).map((p) => (
            <li key={p.id}><span>{p.name}</span><span>{p.score}</span></li>
          ))}
        </ol>
      )}
      {snap.isHost ? (
        <div className="row gap">
          <Button appearance="primary" size="large" icon={<ArrowCounterclockwiseRegular />} onClick={() => session.playAgain()} data-testid="play-again">Play again</Button>
          <Button size="large" icon={<HomeRegular />} onClick={() => session.backToLobby()}>Back to lobby</Button>
        </div>
      ) : (
        <div className="waiting"><span className="dots"><i /><i /><i /></span>Waiting for {snap.hostName ?? "the host"} to start a new game</div>
      )}
    </div>
  );
}
