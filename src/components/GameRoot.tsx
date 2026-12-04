import { useEffect, useState } from "react";
import { Button, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, MessageBar, MessageBarBody, Text, Tooltip } from "@fluentui/react-components";
import {
  LinkRegular,
  MoreHorizontalRegular,
  PersonRegular,
  ShareScreenStartRegular,
  WeatherMoonRegular,
  WeatherSunnyRegular,
} from "@fluentui/react-icons";
import type { GameSession } from "../live/session";
import { useSnapshot } from "../live/useSession";
import { isSidePanel, shareToStage, type TeamsInfo, type ThemeName } from "../teams/teams";
import { Splash } from "../App";
import { Lobby } from "./Lobby";
import { GameScreen } from "./GameScreen";
import type { Avatar } from "../game/types";

interface Props {
  session: GameSession;
  teams: TeamsInfo;
  theme: ThemeName;
  onToggleTheme: () => void;
  onProfileSaved: (p: { name: string; avatar: Avatar }) => void;
}

export function useNow(session: GameSession, ms = 200) {
  const [now, setNow] = useState(() => session.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(session.now()), ms);
    return () => clearInterval(iv);
  }, [session, ms]);
  return now;
}

export function useCompact() {
  const q = "(max-width: 760px)";
  const [compact, setCompact] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setCompact(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return compact;
}

export function GameRoot({ session, teams, theme, onToggleTheme, onProfileSaved }: Props) {
  const snap = useSnapshot(session);
  const compact = useCompact();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  if (snap.status === "connecting") return <Splash text={teams.inTeams ? "Connecting to your meeting…" : "Connecting to the game…"} />;
  if (snap.status === "error")
    return (
      <div className="splash">
        <MessageBar intent="error">
          <MessageBarBody>
            <b>Couldn't connect.</b> {teams.inTeams ? "Make sure the app is opened inside a meeting." : "Is the local test server running? (npm start)"}
            <div className="muted small">{snap.error}</div>
          </MessageBarBody>
        </MessageBar>
        <Button appearance="primary" onClick={() => window.location.reload()}>Try again</Button>
      </div>
    );

  const s = snap.state;
  const copyInvite = async () => {
    await navigator.clipboard?.writeText(window.location.href).catch(() => undefined);
    setToast("Invite link copied: share it with your team");
  };
  const share = async () => {
    try {
      await shareToStage();
    } catch {
      setToast("Couldn't share to stage. Use the Share to stage icon at the top of the panel instead.");
    }
  };

  const inGame = s.phase !== "lobby";

  return (
    <div className={`root ${compact ? "compact" : "wide"}`}>
      <header className="topbar">
        <div className="brand small">
          <span className="brand-mark">✏️</span>
          {!compact && <span className="brand-name">Guess the Sketch</span>}
        </div>
        {inGame && s.phase !== "gameOver" && (
          <div className="round-pill" data-testid="round">
            Round <b>{s.round}</b>/{s.settings.rounds}
          </div>
        )}
        <div className="spacer" />
        {snap.spectators.length > 0 && (
          <Tooltip content={`${snap.spectators.map((x) => x.name).join(", ")} watching`} relationship="description">
            <span className="watchers"><PersonRegular /> {snap.spectators.length}</span>
          </Tooltip>
        )}
        {teams.inTeams && isSidePanel(teams.frameContext) && (
          <Button appearance="primary" size="small" icon={<ShareScreenStartRegular />} onClick={share}>
            {compact ? "Stage" : "Share to stage"}
          </Button>
        )}
        {!teams.inTeams && (
          <Tooltip content="Copy invite link" relationship="label">
            <Button appearance="subtle" icon={<LinkRegular />} onClick={copyInvite} data-testid="copy-invite">
              {compact ? "" : "Invite"}
            </Button>
          </Tooltip>
        )}
        {!teams.inTeams && (
          <Button appearance="subtle" icon={theme === "dark" ? <WeatherSunnyRegular /> : <WeatherMoonRegular />} onClick={onToggleTheme} aria-label="Toggle theme" />
        )}
        {snap.isHost && inGame && (
          <Menu>
            <MenuTrigger disableButtonEnhancement>
              <Button appearance="subtle" icon={<MoreHorizontalRegular />} aria-label="Host controls" />
            </MenuTrigger>
            <MenuPopover>
              <MenuList>
                {(s.phase === "drawing" || s.phase === "choosing") && <MenuItem onClick={() => session.skipTurn()}>Skip this turn</MenuItem>}
                <MenuItem onClick={() => session.backToLobby()}>End game &amp; return to lobby</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        )}
      </header>

      <main className="stage-area">
        {s.phase === "lobby" ? (
          <Lobby session={session} snap={snap} inTeams={teams.inTeams} compact={compact} onCopyInvite={copyInvite} onProfileSaved={onProfileSaved} />
        ) : (
          <GameScreen session={session} snap={snap} compact={compact} />
        )}
      </main>

      {toast && (
        <div className="toast" role="status">
          <Text>{toast}</Text>
        </div>
      )}
    </div>
  );
}
