import { Badge } from "@fluentui/react-components";
import { AnimatePresence, motion } from "framer-motion";
import type { Snapshot } from "../live/session";
import { letterCount } from "../game/text";

const DIFF_COLOR = { easy: "success", medium: "warning", hard: "danger" } as const;

/** The word area: secret for the drawer, blanks + hints for guessers, full word once known. */
export function WordBar({ snap }: { snap: Snapshot }) {
  const s = snap.state;
  const t = s.turn;
  if (!t) return <div className="wordbar" />;

  if (s.phase === "choosing") {
    return (
      <div className="wordbar">
        <span className="wordbar-label">{snap.isDrawer ? "Pick a word to draw" : "Choosing a word…"}</span>
      </div>
    );
  }

  if (snap.isActiveDrawer && snap.secret && s.phase === "drawing") {
    return (
      <div className="wordbar">
        <span className="wordbar-label">Draw this</span>
        <span className="word-secret" data-testid="secret-word">{snap.secret.word}</span>
        {t.difficulty && <Badge appearance="tint" color={DIFF_COLOR[t.difficulty]}>{t.difficulty}</Badge>}
      </div>
    );
  }

  const finalWord = t.word ?? (s.phase === "turnEnd" ? snap.secret?.word : null);
  if (finalWord) {
    return (
      <div className="wordbar">
        <span className="wordbar-label">The word was</span>
        <span className="word-secret reveal">{finalWord}</span>
      </div>
    );
  }

  if (snap.knownWord) {
    return (
      <div className="wordbar">
        <span className="wordbar-label">You got it!</span>
        <span className="word-secret known">{snap.knownWord}</span>
      </div>
    );
  }

  const pattern = t.pattern ?? "";
  return (
    <div className="wordbar" aria-label={`Word with ${letterCount(pattern)} letters`}>
      <span className="wordbar-label">Guess this</span>
      <span className="word-blanks" data-testid="word-blanks">
        {Array.from(pattern).map((ch, i) => {
          if (ch === " ") return <span key={i} className="gap" />;
          if (ch !== "_") return <span key={i} className="sep">{ch}</span>;
          const r = t.revealed[i];
          return (
            <span key={i} className={`blank ${r ? "hint" : ""}`}>
              <AnimatePresence>
                {r && (
                  <motion.span initial={{ y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
                    {r}
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
          );
        })}
      </span>
      <span className="letter-count">{letterCount(pattern)}</span>
    </div>
  );
}
