import { useEffect, useState } from "react";
import {
  Badge,
  Button,
  Field,
  Slider,
  SpinButton,
  Switch,
  Text,
  Textarea,
  Title3,
  Tooltip,
} from "@fluentui/react-components";
import { CrownFilled, LinkRegular, PlayFilled } from "@fluentui/react-icons";
import { AnimatePresence, motion } from "framer-motion";
import type { GameSession, Snapshot } from "../live/session";
import { CATEGORIES, parseCustomWords, wordCount } from "../game/words";
import { LIMITS, MIN_PLAYERS_TO_START } from "../game/rules";
import { nextAvatar } from "../game/avatars";
import type { Avatar } from "../game/types";
import { AvatarBadge } from "./common";

interface Props {
  session: GameSession;
  snap: Snapshot;
  inTeams: boolean;
  compact: boolean;
  onCopyInvite: () => void;
  onProfileSaved: (p: { name: string; avatar: Avatar }) => void;
}

export function Lobby({ session, snap, inTeams, compact, onCopyInvite, onProfileSaved }: Props) {
  const { state: s, me, isHost, online } = snap;
  const st = s.settings;
  const players = s.players.filter((p) => online.has(p.id));
  const seated = !!me && s.players.some((p) => p.id === me.userId);
  const full = s.players.length >= st.maxPlayers;
  const enough = players.length >= MIN_PLAYERS_TO_START;
  const [customText, setCustomText] = useState(st.customWords.join(", "));
  const [customFocused, setCustomFocused] = useState(false);

  useEffect(() => {
    if (!customFocused) setCustomText(st.customWords.join(", "));
  }, [st.customWords, customFocused]);

  const commitCustom = () => {
    setCustomFocused(false);
    session.updateSettings({ customWords: parseCustomWords(customText) });
  };

  const changeMyAvatar = () => {
    if (!me) return;
    const avatar = nextAvatar(me.avatar);
    void session.setProfile(me.name, avatar);
    onProfileSaved({ name: me.name, avatar });
  };

  const disabled = !isHost;
  const pool = st.customOnly ? st.customWords.length : wordCount(st.categories) + st.customWords.length;

  return (
    <div className="lobby">
      <section className="card lobby-players">
        <div className="card-head">
          <Title3>Players</Title3>
          <Badge appearance="tint" color={full ? "danger" : "brand"} data-testid="player-count">
            {players.length} / {st.maxPlayers}
          </Badge>
        </div>
        <div className="player-grid">
          <AnimatePresence initial={false}>
            {players.map((p) => {
              const mine = p.id === me?.userId;
              const hostPlayer = snap.hostUserId === p.id;
              return (
                <motion.div
                  key={p.id}
                  layout
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  className={`player-card ${mine ? "mine" : ""}`}
                  data-testid="lobby-player"
                >
                  {mine ? (
                    <Tooltip content="Click to change your avatar" relationship="label">
                      <button className="avatar-btn" onClick={changeMyAvatar}>
                        <AvatarBadge avatar={p.avatar} size={56} />
                      </button>
                    </Tooltip>
                  ) : (
                    <AvatarBadge avatar={p.avatar} size={56} />
                  )}
                  <div className="player-card-name">
                    {hostPlayer && <CrownFilled className="crown" aria-label="Host" />}
                    <span>{p.name}</span>
                  </div>
                  {mine && <span className="you-tag">You</span>}
                </motion.div>
              );
            })}
            {Array.from({ length: Math.max(0, Math.min(3, st.maxPlayers - players.length)) }).map((_, i) => (
              <motion.div key={`empty-${i}`} layout className="player-card empty">
                <span className="avatar ghost">?</span>
                <span className="muted small">Waiting…</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        {!seated && me && (
          <div className="notice warn">{full ? "The lobby is full. You're watching as a spectator." : "Joining the lobby…"}</div>
        )}
        {snap.spectators.length > 0 && (
          <Text size={200} className="muted">
            Watching: {snap.spectators.map((x) => x.name).join(", ")}
          </Text>
        )}
        {!inTeams && (
          <Button appearance="secondary" icon={<LinkRegular />} onClick={onCopyInvite} className="invite-btn">
            Copy invite link
          </Button>
        )}
      </section>

      {compact && !isHost ? (
        <section className="card lobby-settings summary" data-testid="settings-summary">
          <div className="card-head">
            <Title3>Game settings</Title3>
          </div>
          <div className="summary-chips">
            <span>🔁 {st.rounds} round{st.rounds > 1 ? "s" : ""}</span>
            <span>⏱️ {st.drawTime}s to draw</span>
            <span>{st.hints ? "💡 Hints on" : "🙈 No hints"}</span>
            <span>🗂️ {st.customOnly ? "Custom words only" : `${st.categories.length} categories`}</span>
            {st.customWords.length > 0 && <span>⭐ {st.customWords.length} custom words</span>}
          </div>
        </section>
      ) : (
      <section className="card lobby-settings" aria-disabled={disabled}>
        <div className="card-head">
          <Title3>Game settings</Title3>
          {!isHost && <Text size={200} className="muted">Only the host ({snap.hostName ?? "…"}) can change these</Text>}
        </div>

        <div className="settings-grid">
          <Field label="Max players">
            <SpinButton
              value={st.maxPlayers}
              min={Math.max(LIMITS.maxPlayers.min, s.players.length)}
              max={LIMITS.maxPlayers.max}
              disabled={disabled}
              onChange={(_, d) => {
                const v = d.value ?? Number(d.displayValue);
                if (Number.isFinite(v)) session.updateSettings({ maxPlayers: Math.max(v!, s.players.length) });
              }}
              data-testid="max-players"
            />
          </Field>
          <Field label="Rounds">
            <SpinButton
              value={st.rounds}
              min={LIMITS.rounds.min}
              max={LIMITS.rounds.max}
              disabled={disabled}
              onChange={(_, d) => {
                const v = d.value ?? Number(d.displayValue);
                if (Number.isFinite(v)) session.updateSettings({ rounds: v! });
              }}
              data-testid="rounds"
            />
          </Field>
          <Field label={`Draw time: ${st.drawTime}s`} className="span-2">
            <Slider
              min={LIMITS.drawTime.min}
              max={LIMITS.drawTime.max}
              step={LIMITS.drawTime.step}
              value={st.drawTime}
              disabled={disabled}
              onChange={(_, d) => session.updateSettings({ drawTime: d.value })}
              data-testid="draw-time"
            />
          </Field>
          <Field className="span-2">
            <Switch label="Letter hints: reveal letters as time runs out" checked={st.hints} disabled={disabled} onChange={(_, d) => session.updateSettings({ hints: d.checked })} />
          </Field>
        </div>

        <div className="field-label">
          Categories <span className="muted small">· {pool} words in play</span>
        </div>
        <div className="chips" role="group" aria-label="Categories">
          {CATEGORIES.map((c) => {
            const on = st.categories.includes(c.id);
            return (
              <button
                key={c.id}
                className={`chip ${on ? "on" : ""}`}
                disabled={disabled || (st.customOnly && st.customWords.length > 0)}
                aria-pressed={on}
                onClick={() => session.toggleCategory(c.id)}
              >
                <span>{c.emoji}</span> {c.label}
              </button>
            );
          })}
        </div>

        <Field label="Custom words" hint={isHost ? "Separate with commas or new lines (team in-jokes welcome!)" : undefined}>
          <Textarea
            value={customText}
            disabled={disabled}
            resize="vertical"
            placeholder={isHost ? "e.g. standup, coffee machine, our CEO's dog" : "No custom words"}
            onFocus={() => setCustomFocused(true)}
            onChange={(_, d) => setCustomText(d.value)}
            onBlur={commitCustom}
            data-testid="custom-words"
          />
        </Field>
        {st.customWords.length > 0 && (
          <div className="custom-row">
            <Badge appearance="tint" color="informative">{st.customWords.length} custom</Badge>
            <Switch label="Use only custom words" checked={st.customOnly} disabled={disabled} onChange={(_, d) => session.updateSettings({ customOnly: d.checked })} />
          </div>
        )}
      </section>
      )}

      <div className="lobby-cta">
        {isHost ? (
          <Tooltip content={enough ? "Let's go!" : `Need at least ${MIN_PLAYERS_TO_START} players`} relationship="description">
            <Button appearance="primary" size="large" icon={<PlayFilled />} disabled={!enough} onClick={() => session.start()} data-testid="start-btn" className="cta">
              {enough ? "Start game" : `Waiting for players (${players.length}/${MIN_PLAYERS_TO_START})`}
            </Button>
          </Tooltip>
        ) : (
          <div className="waiting">
            <span className="dots"><i /><i /><i /></span>
            Waiting for {snap.hostName ?? "the host"} to start the game
          </div>
        )}
      </div>
    </div>
  );
}
