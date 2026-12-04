import { useEffect, useMemo, useState } from "react";
import {
  FluentProvider,
  Spinner,
  teamsDarkTheme,
  teamsHighContrastTheme,
  teamsLightTheme,
} from "@fluentui/react-components";
import { initTeams, onTeamsThemeChange, VIEW, type TeamsInfo, type ThemeName } from "./teams/teams";
import { ConfigPage } from "./teams/ConfigPage";
import { GameSession } from "./live/session";
import { avatarFor } from "./game/avatars";
import type { Avatar } from "./game/types";
import { JoinScreen } from "./components/JoinScreen";
import { GameRoot } from "./components/GameRoot";

const THEMES = { default: teamsLightTheme, dark: teamsDarkTheme, contrast: teamsHighContrastTheme };
const PROFILE_KEY = "gts.profile";

export function App() {
  const [teams, setTeams] = useState<TeamsInfo | null>(null);
  const [theme, setTheme] = useState<ThemeName>("default");
  const [profile, setProfile] = useState<{ name: string; avatar: Avatar } | null>(null);

  useEffect(() => {
    initTeams().then((t) => {
      setTeams(t);
      setTheme(t.theme);
      onTeamsThemeChange(setTheme);
      if (t.inTeams) {
        const name = t.userName ?? "Player";
        const saved = loadProfile();
        setProfile({ name, avatar: saved?.avatar ?? avatarFor(name) });
      }
    });
  }, []);

  const content = (() => {
    if (VIEW === "config") return <ConfigPage />;
    if (!teams) return <Splash text="Starting Guess the Sketch…" />;
    if (!profile)
      return (
        <JoinScreen
          initial={loadProfile()}
          theme={theme}
          onToggleTheme={() => setTheme(theme === "dark" ? "default" : "dark")}
          onJoin={(p) => {
            localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
            setProfile(p);
          }}
        />
      );
    return <SessionHost teams={teams} profile={profile} theme={theme} onToggleTheme={() => setTheme(theme === "dark" ? "default" : "dark")} />;
  })();

  return (
    <FluentProvider theme={THEMES[theme]} className="provider">
      <div className={`app theme-${theme}`}>{content}</div>
    </FluentProvider>
  );
}

function SessionHost({
  teams,
  profile,
  theme,
  onToggleTheme,
}: {
  teams: TeamsInfo;
  profile: { name: string; avatar: Avatar };
  theme: ThemeName;
  onToggleTheme: () => void;
}) {
  // One session per mount; profile changes later go through session.setProfile.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const session = useMemo(() => new GameSession(teams.inTeams, profile), []);
  useEffect(() => {
    void session.connect();
    return () => session.dispose();
  }, [session]);
  return (
    <GameRoot
      session={session}
      teams={teams}
      theme={theme}
      onToggleTheme={onToggleTheme}
      onProfileSaved={(p) => localStorage.setItem(PROFILE_KEY, JSON.stringify(p))}
    />
  );
}

export function Splash({ text }: { text: string }) {
  return (
    <div className="splash">
      <div className="splash-logo">✏️</div>
      <Spinner size="medium" label={text} labelPosition="below" />
    </div>
  );
}

function loadProfile(): { name: string; avatar: Avatar } | null {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? "null");
    return p && typeof p.name === "string" && p.avatar?.emoji ? p : null;
  } catch {
    return null;
  }
}
