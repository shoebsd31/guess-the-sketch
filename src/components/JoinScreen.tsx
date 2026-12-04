import { useState } from "react";
import { Button, Input, Text, Title1, Tooltip } from "@fluentui/react-components";
import { ArrowShuffleRegular, WeatherMoonRegular, WeatherSunnyRegular } from "@fluentui/react-icons";
import { motion } from "framer-motion";
import { avatarFor, randomName } from "../game/avatars";
import { COLORS, EMOJIS } from "../game/avatars";
import type { Avatar } from "../game/types";
import type { ThemeName } from "../teams/teams";
import { AvatarBadge } from "./common";

interface Props {
  initial: { name: string; avatar: Avatar } | null;
  theme: ThemeName;
  onToggleTheme: () => void;
  onJoin: (p: { name: string; avatar: Avatar }) => void;
}

/** Browser / local-test entry: pick a name + avatar. (In Teams this is skipped — your Teams name is used.) */
export function JoinScreen({ initial, theme, onToggleTheme, onJoin }: Props) {
  const [name, setName] = useState(initial?.name ?? randomName());
  const [avatar, setAvatar] = useState<Avatar>(() => initial?.avatar ?? avatarFor(Math.random().toString(36)));
  const joining = !!window.location.hash;
  const submit = () => name.trim() && onJoin({ name: name.trim().slice(0, 24), avatar });

  return (
    <div className="join-screen">
      <Button className="theme-toggle" appearance="subtle" icon={theme === "dark" ? <WeatherSunnyRegular /> : <WeatherMoonRegular />} onClick={onToggleTheme} aria-label="Toggle theme" />
      <motion.div className="join-card" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 24 }}>
        <div className="brand">
          <span className="brand-mark">✏️</span>
          <Title1>Guess the Sketch</Title1>
        </div>
        <Text className="muted">{joining ? "You've been invited to a game. Pick a name and jump in!" : "Draw, guess, laugh. Create a game and invite your team."}</Text>

        <div className="join-avatar">
          <AvatarBadge avatar={avatar} size={88} />
          <div className="emoji-grid" role="listbox" aria-label="Choose an avatar">
            {EMOJIS.map((e) => (
              <button key={e} role="option" aria-selected={e === avatar.emoji} className={`emoji-opt ${e === avatar.emoji ? "sel" : ""}`} onClick={() => setAvatar({ ...avatar, emoji: e })}>
                {e}
              </button>
            ))}
          </div>
          <div className="color-row" role="listbox" aria-label="Choose a color">
            {COLORS.map((c) => (
              <button key={c} role="option" aria-selected={c === avatar.color} aria-label={c} className={`color-dot ${c === avatar.color ? "sel" : ""}`} style={{ background: c }} onClick={() => setAvatar({ ...avatar, color: c })} />
            ))}
          </div>
        </div>

        <label className="field-label" htmlFor="name">Your name</label>
        <div className="name-row">
          <Input id="name" data-testid="name-input" size="large" value={name} maxLength={24} onChange={(_, d) => setName(d.value)} onKeyDown={(e) => e.key === "Enter" && submit()} autoFocus />
          <Tooltip content="Random name" relationship="label">
            <Button size="large" icon={<ArrowShuffleRegular />} onClick={() => setName(randomName())} />
          </Tooltip>
        </div>
        <Button data-testid="join-btn" appearance="primary" size="large" className="cta" disabled={!name.trim()} onClick={submit}>
          {joining ? "Join game" : "Create game"}
        </Button>
        <Text size={200} className="muted center">Local test mode: open the invite link in more tabs or browsers to add players.</Text>
      </motion.div>
    </div>
  );
}
