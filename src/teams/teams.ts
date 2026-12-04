// The Teams SDK is loaded lazily so the browser/local mode never touches it.
const sdk = () => import("@microsoft/teams-js");

export type ThemeName = "default" | "dark" | "contrast";

export interface TeamsInfo {
  inTeams: boolean;
  frameContext: string | null;
  theme: ThemeName;
  userName: string | null;
  meetingId: string | null;
}

const params = new URLSearchParams(window.location.search);

/** Manifest URLs carry `?inTeams=1`; anywhere else we run in local test mode. */
export const IS_TEAMS_URL = params.get("inTeams") === "1";
export const VIEW = params.get("view"); // "config" for the tab configuration page

function normalizeTheme(t: string | undefined): ThemeName {
  return t === "dark" ? "dark" : t === "contrast" ? "contrast" : "default";
}

export async function initTeams(): Promise<TeamsInfo> {
  const local: TeamsInfo = {
    inTeams: false,
    frameContext: null,
    theme: window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "default",
    userName: null,
    meetingId: null,
  };
  if (!IS_TEAMS_URL) return local;
  try {
    const { app } = await sdk();
    await withTimeout(app.initialize(), 8000);
    const ctx = await app.getContext();
    app.notifySuccess();
    return {
      inTeams: true,
      frameContext: ctx.page.frameContext ?? null,
      theme: normalizeTheme(ctx.app.theme),
      userName: ctx.user?.displayName ?? null,
      meetingId: ctx.meeting?.id ?? null,
    };
  } catch (e) {
    console.warn("Teams SDK init failed — falling back to local mode", e);
    return local;
  }
}

export function onTeamsThemeChange(cb: (t: ThemeName) => void) {
  if (!IS_TEAMS_URL) return;
  sdk()
    .then(({ app }) => app.registerOnThemeChangeHandler((t) => cb(normalizeTheme(t))))
    .catch(() => undefined);
}

export const isSidePanel = (fc: string | null) => fc === "sidePanel";
export const isStage = (fc: string | null) => fc === "meetingStage";

/** Share the full game to the meeting stage (only from the side panel). */
export async function shareToStage(): Promise<void> {
  const { meeting } = await sdk();
  return new Promise((resolve, reject) => {
    const url = `${window.location.origin}/?inTeams=1`;
    meeting.shareAppContentToStage((err, ok) => (err || !ok ? reject(err ?? new Error("Share failed")) : resolve()), url);
  });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}
