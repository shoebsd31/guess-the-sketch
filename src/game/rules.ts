import type { GameState, Settings } from "./types";

export const LIMITS = {
  maxPlayers: { min: 2, max: 20 },
  rounds: { min: 1, max: 10 },
  drawTime: { min: 30, max: 180, step: 10 },
} as const;

export const CHOOSE_SECONDS = 15;
export const TURN_END_SECONDS = 6;
export const MIN_PLAYERS_TO_START = 2;

export const DEFAULT_SETTINGS: Settings = {
  maxPlayers: 12,
  rounds: 3,
  drawTime: 80,
  hints: true,
  categories: ["animals", "food", "objects", "office", "nature", "places", "sports", "transport", "actions", "fantasy"],
  customWords: [],
  customOnly: false,
};

export function initialState(): GameState {
  return {
    v: 0,
    hostId: null,
    phase: "lobby",
    settings: DEFAULT_SETTINGS,
    players: [],
    round: 0,
    drawOrder: [],
    turnIndex: 0,
    turn: null,
    phaseEndsAt: null,
    usedWords: [],
    gameId: 0,
  };
}

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Guesser score: 100–500 depending on how much time was left. */
export function guessPoints(elapsedMs: number, drawTimeSec: number): number {
  const total = drawTimeSec * 1000;
  const remaining = clamp(1 - elapsedMs / total, 0, 1);
  return Math.round((100 + 400 * remaining) / 5) * 5;
}

/** Drawer score: 0–400 proportional to the share of guessers who got it. */
export function drawerPoints(correct: number, totalGuessers: number): number {
  if (totalGuessers <= 0 || correct <= 0) return 0;
  return Math.round((400 * correct) / totalGuessers / 5) * 5;
}

/** How many letters to reveal as hints for a word with `letters` letters. */
export function hintCount(letters: number): number {
  if (letters <= 3) return 0;
  return Math.min(3, Math.floor(letters / 3));
}

/** Fractions of the turn at which hints are revealed (evenly between 40% and 85%). */
export function hintSchedule(count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [0.6];
  return Array.from({ length: count }, (_, i) => 0.4 + (0.45 * i) / (count - 1));
}

export function shuffle<T>(arr: readonly T[], rnd: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
