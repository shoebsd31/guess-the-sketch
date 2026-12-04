import { useEffect, useRef, useState } from "react";
import { Button, Input } from "@fluentui/react-components";
import { SendFilled } from "@fluentui/react-icons";
import { AnimatePresence, motion } from "framer-motion";
import type { GameSession, Snapshot } from "../live/session";
import { AvatarBadge } from "./common";

export function Chat({ session, snap }: { session: GameSession; snap: Snapshot }) {
  const [text, setText] = useState("");
  const [flash, setFlash] = useState<"correct" | "wrong" | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const s = snap.state;
  const me = snap.me;
  const drawerTyping = snap.isDrawer && (s.phase === "drawing" || s.phase === "choosing");
  const isPlayer = !!me && s.players.some((p) => p.id === me.userId);
  const guessing = s.phase === "drawing" && isPlayer && !snap.isDrawer && !snap.hasGuessed;

  const visible = snap.chat.filter(
    (m) => m.tone !== "guessed" || snap.hasGuessed || snap.isDrawer || s.phase !== "drawing" || m.playerId === me?.userId,
  );

  // stick to bottom unless the user scrolled up
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (nearBottom) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [visible.length]);

  // keep focus in the guess box when a new turn starts (fluid keyboard play)
  useEffect(() => {
    if (guessing) inputRef.current?.focus();
  }, [guessing, s.turn?.id]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 700);
    return () => clearTimeout(t);
  }, [flash]);

  const submit = async () => {
    if (!text.trim() || drawerTyping) return;
    const value = text;
    setText("");
    const r = await session.sendGuess(value);
    if (r === "correct") setFlash("correct");
    else if (r === "sent" && guessing) setFlash("wrong");
    else if (r === "blocked") setText(value);
  };

  const nameOf = (id?: string) => s.players.find((p) => p.id === id) ?? snap.spectators.find((p) => p.id === id);

  const placeholder = drawerTyping
    ? "You're drawing: no typing allowed ✏️"
    : guessing
      ? "Type your guess and press Enter…"
      : snap.hasGuessed && s.phase === "drawing"
        ? "Chat with players who guessed…"
        : "Say something…";

  return (
    <section className="chat" aria-label="Guesses and chat">
      <div className="chat-list" ref={listRef} data-testid="chat-list" aria-live="polite">
        <AnimatePresence initial={false}>
          {visible.map((m) =>
            m.kind === "system" ? (
              <motion.div key={m.id} className={`sys tone-${m.tone ?? "info"}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} data-testid="sys-msg">
                {m.text}
              </motion.div>
            ) : (
              <motion.div key={m.id} className={`msg ${m.tone === "guessed" ? "guessed" : ""} ${m.playerId === me?.userId ? "mine" : ""}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} data-testid="chat-msg">
                {nameOf(m.playerId) && <AvatarBadge avatar={nameOf(m.playerId)!.avatar} size={22} />}
                <span className="msg-body">
                  <b>{nameOf(m.playerId)?.name ?? "Someone"}</b> {m.text}
                </span>
              </motion.div>
            ),
          )}
        </AnimatePresence>
        {visible.length === 0 && <div className="muted small center chat-empty">Guesses and chat appear here</div>}
      </div>
      <form
        className={`chat-input ${flash ?? ""} ${drawerTyping ? "locked" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Input
          ref={inputRef}
          value={text}
          onChange={(_, d) => setText(d.value)}
          placeholder={placeholder}
          disabled={drawerTyping}
          maxLength={100}
          autoComplete="off"
          aria-label="Your guess"
          data-testid="guess-input"
          className="grow"
        />
        <Button type="submit" appearance="primary" icon={<SendFilled />} disabled={drawerTyping || !text.trim()} aria-label="Send" />
        <AnimatePresence>
          {flash === "correct" && (
            <motion.span className="pop" initial={{ scale: 0.6, opacity: 0, y: 0 }} animate={{ scale: 1, opacity: 1, y: -28 }} exit={{ opacity: 0 }}>
              🎉 Correct!
            </motion.span>
          )}
        </AnimatePresence>
      </form>
    </section>
  );
}
