/**
 * Pure, deterministic game state transitions executed by the host client.
 * Every function returns a NEW state object (or the same object when nothing changed).
 */
import type { Avatar, Difficulty, GameState, Player, Settings, TurnState } from "./types";
import {
  CHOOSE_SECONDS,
  DEFAULT_SETTINGS,
  LIMITS,
  MIN_PLAYERS_TO_START,
  TURN_END_SECONDS,
  clamp,
  drawerPoints,
  guessPoints,
  shuffle,
} from "./rules";

const bump = (s: GameState, patch: Partial<GameState>): GameState => ({ ...s, ...patch, v: s.v + 1 });

const rid = () => Math.random().toString(36).slice(2, 8);

export function sanitizeSettings(s: Partial<Settings>): Settings {
  const m = { ...DEFAULT_SETTINGS, ...s };
  return {
    maxPlayers: clamp(Math.round(m.maxPlayers), LIMITS.maxPlayers.min, LIMITS.maxPlayers.max),
    rounds: clamp(Math.round(m.rounds), LIMITS.rounds.min, LIMITS.rounds.max),
    drawTime: clamp(Math.round(m.drawTime / 10) * 10, LIMITS.drawTime.min, LIMITS.drawTime.max),
    hints: !!m.hints,
    categories: m.categories.length ? m.categories : DEFAULT_SETTINGS.categories,
    customWords: m.customWords.slice(0, 200),
    customOnly: !!m.customOnly && m.customWords.length > 0,
  };
}

export function claimHost(s: GameState, hostId: string): GameState {
  return s.hostId === hostId ? s : bump(s, { hostId });
}

export function updateSettings(s: GameState, patch: Partial<Settings>): GameState {
  if (s.phase !== "lobby") return s;
  return bump(s, { settings: sanitizeSettings({ ...s.settings, ...patch }) });
}

/** Adds (or renames) a player. Returns the same state when the lobby is full. */
export function addPlayer(s: GameState, id: string, name: string, avatar: Avatar, now: number): GameState {
  const existing = s.players.find((p) => p.id === id);
  if (existing) {
    if (existing.name === name && existing.avatar.emoji === avatar.emoji && existing.avatar.color === avatar.color) return s;
    return bump(s, { players: s.players.map((p) => (p.id === id ? { ...p, name, avatar } : p)) });
  }
  if (s.players.length >= s.settings.maxPlayers) return s;
  const player: Player = { id, name: name.slice(0, 24) || "Player", avatar, score: 0, joinedAt: now };
  return bump(s, { players: [...s.players, player] });
}

export function removePlayers(s: GameState, ids: string[]): GameState {
  if (!ids.length) return s;
  const players = s.players.filter((p) => !ids.includes(p.id));
  return players.length === s.players.length ? s : bump(s, { players });
}

export function canStart(s: GameState, online: Set<string>): boolean {
  return s.phase === "lobby" && s.players.filter((p) => online.has(p.id)).length >= MIN_PLAYERS_TO_START;
}

export function startGame(s: GameState, now: number, online: Set<string>, rnd: () => number = Math.random): GameState {
  if (!canStart(s, online)) return s;
  const players = s.players.filter((p) => online.has(p.id)).map((p) => ({ ...p, score: 0 }));
  const base: GameState = {
    ...s,
    players,
    round: 1,
    drawOrder: shuffle(players.map((p) => p.id), rnd),
    turnIndex: -1,
    turn: null,
    usedWords: [],
    gameId: s.gameId + 1,
  };
  return nextTurn(base, now, online, rnd);
}

/** Moves to the next drawer (skipping anyone offline), the next round, or game over. */
export function nextTurn(s: GameState, now: number, online: Set<string>, rnd: () => number = Math.random): GameState {
  let { round, drawOrder } = s;
  let idx = s.turnIndex + 1;
  const isEligible = (id: string) => online.has(id) && s.players.some((p) => p.id === id);
  // guard against infinite loops: at most rounds * players iterations
  for (let guard = 0; guard < 500; guard++) {
    if (idx >= drawOrder.length) {
      round += 1;
      if (round > s.settings.rounds) return bump(s, { phase: "gameOver", turn: null, phaseEndsAt: null, round: s.settings.rounds });
      drawOrder = shuffle(s.players.filter((p) => online.has(p.id)).map((p) => p.id), rnd);
      idx = 0;
      if (drawOrder.length === 0) return bump(s, { phase: "gameOver", turn: null, phaseEndsAt: null });
    }
    if (isEligible(drawOrder[idx])) break;
    idx++;
  }
  if (s.players.filter((p) => online.has(p.id)).length < MIN_PLAYERS_TO_START) {
    return bump(s, { phase: "gameOver", turn: null, phaseEndsAt: null });
  }
  const turn: TurnState = {
    id: `${s.gameId}-${round}-${idx}-${rid()}`,
    drawerId: drawOrder[idx],
    wordHash: null,
    pattern: null,
    difficulty: null,
    revealed: {},
    startedAt: null,
    guessed: [],
    drawerPoints: 0,
    word: null,
    endReason: null,
  };
  return bump(s, { phase: "choosing", round, drawOrder, turnIndex: idx, turn, phaseEndsAt: now + CHOOSE_SECONDS * 1000 });
}

export function wordChosen(
  s: GameState,
  from: string,
  msg: { turnId: string; hash: string; pattern: string; difficulty: Difficulty },
  now: number,
): GameState {
  if (s.phase !== "choosing" || !s.turn || s.turn.id !== msg.turnId || s.turn.drawerId !== from) return s;
  return bump(s, {
    phase: "drawing",
    turn: { ...s.turn, wordHash: msg.hash, pattern: msg.pattern.slice(0, 60), difficulty: msg.difficulty, startedAt: now },
    phaseEndsAt: now + s.settings.drawTime * 1000,
  });
}

export function eligibleGuessers(s: GameState, online: Set<string>): string[] {
  if (!s.turn) return [];
  return s.players.filter((p) => p.id !== s.turn!.drawerId && online.has(p.id)).map((p) => p.id);
}

export function correctGuess(s: GameState, playerId: string, turnId: string, at: number, online: Set<string>): GameState {
  const t = s.turn;
  if (s.phase !== "drawing" || !t || t.id !== turnId || t.startedAt == null) return s;
  if (playerId === t.drawerId || t.guessed.some((g) => g.playerId === playerId)) return s;
  if (!s.players.some((p) => p.id === playerId)) return s;
  if (s.phaseEndsAt != null && at > s.phaseEndsAt + 1500) return s; // too late
  const points = guessPoints(Math.max(0, at - t.startedAt), s.settings.drawTime);
  const guessed = [...t.guessed, { playerId, points, at }];
  const next = bump(s, { turn: { ...t, guessed } });
  const all = eligibleGuessers(next, online);
  if (all.length > 0 && all.every((id) => guessed.some((g) => g.playerId === id))) {
    return endTurn(next, "allGuessed", at, online);
  }
  return next;
}

export function addHint(s: GameState, from: string, turnId: string, index: number, char: string): GameState {
  const t = s.turn;
  if (s.phase !== "drawing" || !t || t.id !== turnId || t.drawerId !== from || !t.pattern) return s;
  if (index < 0 || index >= t.pattern.length || t.pattern[index] !== "_" || t.revealed[index]) return s;
  return bump(s, { turn: { ...t, revealed: { ...t.revealed, [index]: char.slice(0, 1) } } });
}

export function revealWord(s: GameState, from: string, turnId: string, word: string): GameState {
  const t = s.turn;
  if (!t || t.id !== turnId || t.drawerId !== from || t.word) return s;
  const usedWords = s.usedWords.includes(word) ? s.usedWords : [...s.usedWords, word].slice(-300);
  return bump(s, { turn: { ...t, word: word.slice(0, 40) }, usedWords });
}

export function endTurn(s: GameState, reason: NonNullable<TurnState["endReason"]>, now: number, online: Set<string>): GameState {
  const t = s.turn;
  if (!t || (s.phase !== "drawing" && s.phase !== "choosing")) return s;
  const totalGuessers = Math.max(eligibleGuessers(s, online).length, t.guessed.length);
  const dPoints = reason === "drawerLeft" || reason === "skipped" ? 0 : drawerPoints(t.guessed.length, totalGuessers);
  const gained = new Map<string, number>(t.guessed.map((g) => [g.playerId, g.points]));
  if (dPoints) gained.set(t.drawerId, (gained.get(t.drawerId) ?? 0) + dPoints);
  const players = s.players.map((p) => (gained.has(p.id) ? { ...p, score: p.score + gained.get(p.id)! } : p));
  return bump(s, {
    phase: "turnEnd",
    players,
    turn: { ...t, drawerPoints: dPoints, endReason: reason },
    phaseEndsAt: now + TURN_END_SECONDS * 1000,
  });
}

export function backToLobby(s: GameState, online: Set<string>): GameState {
  return bump(s, {
    phase: "lobby",
    players: s.players.filter((p) => online.has(p.id)).map((p) => ({ ...p, score: 0 })),
    round: 0,
    drawOrder: [],
    turnIndex: 0,
    turn: null,
    phaseEndsAt: null,
  });
}

/**
 * Time/presence driven transitions. Called by the host every ~250ms.
 * `graceMs` is how long after `phaseEndsAt` we wait for the drawer to auto-pick a word.
 */
export function tick(s: GameState, now: number, online: Set<string>, rnd: () => number = Math.random): GameState {
  const t = s.turn;
  switch (s.phase) {
    case "lobby": {
      const gone = s.players.filter((p) => !online.has(p.id)).map((p) => p.id);
      return removePlayers(s, gone);
    }
    case "choosing":
      if (!t) return nextTurn(s, now, online, rnd);
      if (!online.has(t.drawerId)) return endTurn(s, "drawerLeft", now, online);
      // drawer client auto-picks at the deadline; if nothing arrived after a grace period, skip.
      if (s.phaseEndsAt != null && now > s.phaseEndsAt + 4000) return endTurn(s, "skipped", now, online);
      return s;
    case "drawing":
      if (!t) return nextTurn(s, now, online, rnd);
      if (!online.has(t.drawerId)) return endTurn(s, "drawerLeft", now, online);
      if (s.phaseEndsAt != null && now >= s.phaseEndsAt) return endTurn(s, "time", now, online);
      if (eligibleGuessers(s, online).length === 0) return endTurn(s, t.guessed.length ? "allGuessed" : "skipped", now, online);
      return s;
    case "turnEnd":
      if (s.phaseEndsAt != null && now >= s.phaseEndsAt) return nextTurn(s, now, online, rnd);
      return s;
    default:
      return s;
  }
}

/** Players sorted by score (desc), ties by join order. */
export function ranking(players: Player[]): Player[] {
  return players.slice().sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
}
