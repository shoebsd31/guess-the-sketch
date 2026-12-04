import { describe, expect, it } from "vitest";
import { drawerPoints, guessPoints, hintCount, hintSchedule, initialState } from "./rules";
import { candidatePhrases, findMatchingPhrase, isClose, normalize, wordHash, wordPattern } from "./text";
import { parseCustomWords, pickOptions, WORDS } from "./words";
import * as E from "./engine";
import { DEFAULT_SETTINGS } from "./rules";
import { floodFill } from "../canvas/floodFill";
import { DrawModel, chunkActions } from "../canvas/model";

const av = { emoji: "🦊", color: "#f00" };
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe("scoring", () => {
  it("rewards fast guesses more", () => {
    expect(guessPoints(0, 80)).toBe(500);
    expect(guessPoints(40_000, 80)).toBe(300);
    expect(guessPoints(80_000, 80)).toBe(100);
    expect(guessPoints(999_000, 80)).toBe(100);
  });
  it("gives drawer a share of 400", () => {
    expect(drawerPoints(0, 4)).toBe(0);
    expect(drawerPoints(2, 4)).toBe(200);
    expect(drawerPoints(4, 4)).toBe(400);
    expect(drawerPoints(1, 0)).toBe(0);
  });
  it("hints scale with word length", () => {
    expect(hintCount(3)).toBe(0);
    expect(hintCount(5)).toBe(1);
    expect(hintCount(9)).toBe(3);
    expect(hintCount(20)).toBe(3);
    hintSchedule(3).forEach((v, i) => expect(v).toBeCloseTo([0.4, 0.625, 0.85][i]));
  });
});

describe("text matching", () => {
  it("normalizes", () => {
    expect(normalize("  Ice-Créam! ")).toBe("icecream");
  });
  it("builds patterns", () => {
    expect(wordPattern("ice cream")).toBe("___ _____");
    expect(wordPattern("t-rex")).toBe("_-___");
  });
  it("detects close guesses", () => {
    expect(isClose("elefant", "elephant")).toBe(true);
    expect(isClose("giraf", "giraffe")).toBe(false);
    expect(isClose("girafe", "giraffe")).toBe(true);
    expect(isClose("dog", "cat")).toBe(false);
    expect(isClose("cat", "cat")).toBe(false);
  });
  it("extracts phrases", () => {
    expect(candidatePhrases("is it ice cream?")).toContain("icecream");
    expect(candidatePhrases("a b")).toEqual(["a", "ab", "b"]);
  });
  it("matches hashed words inside sentences", async () => {
    const h = await wordHash("t1", "Ice Cream");
    expect(await findMatchingPhrase("t1", "maybe ICE cream??", h)).toBe("icecream");
    expect(await findMatchingPhrase("t1", "icecream", h)).toBe("icecream");
    expect(await findMatchingPhrase("t1", "ice", h)).toBeNull();
    expect(await findMatchingPhrase("t2", "ice cream", h)).toBeNull();
  });
});

describe("words", () => {
  it("has a healthy bank", () => {
    expect(WORDS.length).toBeGreaterThan(350);
    const norm = WORDS.map((w) => normalize(w.word));
    expect(new Set(norm).size).toBe(norm.length); // no duplicates across categories
  });
  it("parses custom words", () => {
    expect(parseCustomWords("Alpha, beta\nalpha,, x, Gamma ray ")).toEqual(["Alpha", "beta", "Gamma ray"]);
  });
  it("picks 3 distinct, unused options", () => {
    const opts = pickOptions(DEFAULT_SETTINGS, ["cat"], seeded(3));
    expect(opts).toHaveLength(3);
    expect(new Set(opts.map((o) => o.word)).size).toBe(3);
    expect(opts.map((o) => o.word)).not.toContain("cat");
  });
  it("respects custom-only", () => {
    const s = { ...DEFAULT_SETTINGS, customWords: ["foo bar", "bazzz", "quxxy"], customOnly: true };
    const opts = pickOptions(s, [], seeded(5));
    expect(opts.every((o) => o.category === "custom")).toBe(true);
  });
  it("respects categories", () => {
    const s = { ...DEFAULT_SETTINGS, categories: ["animals" as const] };
    for (let i = 0; i < 20; i++) expect(pickOptions(s, [], seeded(i + 1)).every((o) => o.category === "animals")).toBe(true);
  });
});

describe("engine", () => {
  const online = new Set(["a", "b", "c"]);
  const lobby = () => {
    let s = E.claimHost(initialState(), "a");
    s = E.addPlayer(s, "a", "Ann", av, 1);
    s = E.addPlayer(s, "b", "Bob", av, 2);
    s = E.addPlayer(s, "c", "Cid", av, 3);
    return s;
  };

  it("caps players at maxPlayers", () => {
    let s = E.updateSettings(lobby(), { maxPlayers: 3 });
    s = E.addPlayer(s, "d", "Dee", av, 4);
    expect(s.players).toHaveLength(3);
  });

  it("plays a full turn with speed scoring", () => {
    let s = E.startGame(lobby(), 1000, online, seeded(2));
    expect(s.phase).toBe("choosing");
    const t = s.turn!;
    s = E.wordChosen(s, t.drawerId, { turnId: t.id, hash: "h", pattern: "___", difficulty: "easy" }, 2000);
    expect(s.phase).toBe("drawing");
    const [g1, g2] = ["a", "b", "c"].filter((x) => x !== t.drawerId);
    s = E.correctGuess(s, g1, t.id, 2000, online); // instant → 500
    s = E.correctGuess(s, g1, t.id, 3000, online); // duplicate ignored
    expect(s.turn!.guessed).toHaveLength(1);
    s = E.correctGuess(s, g2, t.id, 2000 + 40_000, online); // half time → 300
    expect(s.phase).toBe("turnEnd");
    expect(s.turn!.endReason).toBe("allGuessed");
    const score = (id: string) => s.players.find((p) => p.id === id)!.score;
    expect(score(g1)).toBe(500);
    expect(score(g2)).toBe(300);
    expect(score(t.drawerId)).toBe(400);
  });

  it("drawer cannot guess and wrong drawer cannot choose", () => {
    let s = E.startGame(lobby(), 0, online, seeded(2));
    const t = s.turn!;
    const other = ["a", "b", "c"].find((x) => x !== t.drawerId)!;
    expect(E.wordChosen(s, other, { turnId: t.id, hash: "h", pattern: "_", difficulty: "easy" }, 1)).toBe(s);
    s = E.wordChosen(s, t.drawerId, { turnId: t.id, hash: "h", pattern: "___", difficulty: "easy" }, 1);
    expect(E.correctGuess(s, t.drawerId, t.id, 2, online)).toBe(s);
  });

  it("ends on time and runs all rounds to game over", () => {
    let s = E.updateSettings(lobby(), { rounds: 2 });
    s = E.startGame(s, 0, online, seeded(9));
    let now = 0;
    const drawers: string[] = [];
    while (s.phase !== "gameOver") {
      const t = s.turn!;
      if (s.phase === "choosing") {
        drawers.push(t.drawerId);
        s = E.wordChosen(s, t.drawerId, { turnId: t.id, hash: "h", pattern: "____", difficulty: "easy" }, now);
      }
      now = s.phaseEndsAt! + 1;
      s = E.tick(s, now, online);
    }
    expect(drawers).toHaveLength(6);
    // everyone draws exactly once per round
    expect(new Set(drawers.slice(0, 3)).size).toBe(3);
    expect(new Set(drawers.slice(3)).size).toBe(3);
  });

  it("skips a drawer who left", () => {
    let s = E.startGame(lobby(), 0, online, seeded(4));
    const drawer = s.turn!.drawerId;
    const stillOnline = new Set([...online].filter((x) => x !== drawer));
    s = E.tick(s, 10, stillOnline);
    expect(s.phase).toBe("turnEnd");
    expect(s.turn!.endReason).toBe("drawerLeft");
  });

  it("accepts hints only from drawer on hidden letters", () => {
    let s = E.startGame(lobby(), 0, online, seeded(4));
    const t = s.turn!;
    s = E.wordChosen(s, t.drawerId, { turnId: t.id, hash: "h", pattern: "__ _", difficulty: "easy" }, 0);
    s = E.addHint(s, t.drawerId, t.id, 2, "x"); // a space → rejected
    expect(s.turn!.revealed).toEqual({});
    s = E.addHint(s, t.drawerId, t.id, 1, "a");
    expect(s.turn!.revealed).toEqual({ 1: "a" });
  });

  it("removes offline players in lobby", () => {
    const s = E.tick(lobby(), 0, new Set(["a"]));
    expect(s.players.map((p) => p.id)).toEqual(["a"]);
  });
});

describe("drawing", () => {
  it("flood fills enclosed area only", () => {
    const w = 10, h = 10;
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    // vertical black wall at x=5
    for (let y = 0; y < h; y++) {
      const o = (y * w + 5) * 4;
      data[o] = data[o + 1] = data[o + 2] = 0;
    }
    const n = floodFill(data, w, h, 1, 1, [255, 0, 0], 10);
    expect(n).toBe(50);
    expect(data[(0 * w + 9) * 4 + 1]).toBe(255); // right side untouched (green channel still 255)
  });

  it("models undo/redo/clear", () => {
    const m = new DrawModel();
    m.apply({ t: "s", id: "1", c: "#000", w: 4, p: [0, 0] });
    m.apply({ t: "a", id: "1", p: [5, 5] });
    m.apply({ t: "e", id: "1" });
    m.apply({ t: "x", id: "2" });
    expect(m.isEmpty).toBe(true);
    expect(m.apply({ t: "u" })).toBe("rebuild");
    expect(m.isEmpty).toBe(false);
    m.apply({ t: "r" });
    expect(m.isEmpty).toBe(true);
    m.apply({ t: "u" });
    m.apply({ t: "f", id: "3", x: 1, y: 1, c: "#f00" });
    expect(m.canRedo).toBe(false);
    expect(m.visibleActions().map((a) => a.t)).toEqual(["stroke", "fill"]);
  });

  it("chunks large snapshots", () => {
    const long = { t: "stroke" as const, id: "s", c: "#000", w: 4, p: Array.from({ length: 20000 }, (_, i) => i % 1000) };
    const chunks = chunkActions([long, { t: "clear", id: "c" }], 12000);
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(JSON.stringify(c).length).toBeLessThan(14000);
  });
});
