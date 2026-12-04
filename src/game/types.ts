export type Phase = "lobby" | "choosing" | "drawing" | "turnEnd" | "gameOver";

export type CategoryId =
  | "animals"
  | "food"
  | "objects"
  | "office"
  | "nature"
  | "places"
  | "sports"
  | "transport"
  | "actions"
  | "fantasy";

export type Difficulty = "easy" | "medium" | "hard";

export interface Settings {
  maxPlayers: number;
  rounds: number;
  /** seconds */
  drawTime: number;
  hints: boolean;
  categories: CategoryId[];
  customWords: string[];
  customOnly: boolean;
}

export interface Avatar {
  emoji: string;
  color: string;
}

export interface Player {
  id: string;
  name: string;
  avatar: Avatar;
  score: number;
  joinedAt: number;
}

export interface Guessed {
  playerId: string;
  points: number;
  at: number;
}

export interface TurnState {
  id: string;
  drawerId: string;
  /** SHA-256 hex of `${turnId}:${normalize(word)}` — set once the drawer chose */
  wordHash: string | null;
  /** e.g. "_____ ____" — letters replaced by "_", spaces/hyphens kept */
  pattern: string | null;
  difficulty: Difficulty | null;
  /** index → revealed character */
  revealed: Record<number, string>;
  startedAt: number | null;
  guessed: Guessed[];
  drawerPoints: number;
  /** revealed at turn end by the drawer client */
  word: string | null;
  endReason: "time" | "allGuessed" | "drawerLeft" | "skipped" | null;
}

export interface GameState {
  /** monotonically increasing version, bumped by the host on every write */
  v: number;
  hostId: string | null;
  phase: Phase;
  settings: Settings;
  players: Player[];
  round: number;
  /** player ids in drawing order for the current round */
  drawOrder: string[];
  turnIndex: number;
  turn: TurnState | null;
  /** global timestamp (ms) when the current timed phase ends */
  phaseEndsAt: number | null;
  usedWords: string[];
  /** increments each new game so clients can reset local state */
  gameId: number;
}

/** Data each client publishes through LivePresence */
export interface PresenceData {
  name: string;
  avatar: Avatar;
  /** global timestamp when this client connected — first arrival becomes host */
  since: number;
}

/* ---------- Messages: clients → host / everyone ---------- */

export type GameMsg =
  | { type: "join"; name: string; avatar: Avatar }
  | { type: "chat"; id: string; text: string; turnId: string | null; afterGuess: boolean }
  | { type: "correct"; turnId: string }
  | { type: "close"; turnId: string; targetId: string }
  | { type: "wordChosen"; turnId: string; hash: string; pattern: string; difficulty: Difficulty }
  | { type: "hint"; turnId: string; index: number; char: string }
  | { type: "reveal"; turnId: string; word: string };

/* ---------- Drawing ---------- */

export type Tool = "brush" | "eraser" | "fill";

export type InkOp =
  /** start stroke */
  | { t: "s"; id: string; c: string; w: number; p: number[] }
  /** append points to stroke */
  | { t: "a"; id: string; p: number[] }
  /** end stroke */
  | { t: "e"; id: string }
  /** flood fill */
  | { t: "f"; id: string; x: number; y: number; c: string }
  /** clear canvas (undoable) */
  | { t: "x"; id: string }
  | { t: "u" }
  | { t: "r" };

export type InkMsg =
  | { kind: "ops"; turnId: string; ops: InkOp[] }
  | { kind: "syncReq"; turnId: string }
  | {
      kind: "snap";
      turnId: string;
      /** requesting clientId — only that client applies the snapshot */
      to: string;
      seq: number;
      total: number;
      actions: DrawAction[];
      redo: DrawAction[];
      active: DrawAction | null;
    };

export type DrawAction =
  | { t: "stroke"; id: string; c: string; w: number; p: number[] }
  | { t: "fill"; id: string; x: number; y: number; c: string }
  | { t: "clear"; id: string };

export const CANVAS_W = 1000;
export const CANVAS_H = 750;
