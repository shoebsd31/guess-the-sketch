import {
  LiveEvent,
  LivePresence,
  LiveShareClient,
  LiveState,
  PresenceState,
  TestLiveShareHost,
  type ILiveShareHost,
} from "@microsoft/live-share";
import type { ContainerSchema } from "fluid-framework";
import type { Avatar, CategoryId, GameMsg, GameState, InkMsg, PresenceData, Settings } from "../game/types";
import { initialState, hintCount, hintSchedule } from "../game/rules";
import * as E from "../game/engine";
import { findMatchingPhrase, candidatePhrases, isClose, letterCount, wordHash, wordPattern } from "../game/text";
import { pickOptions, type WordEntry } from "../game/words";

type Envelope = GameMsg & { from: string; fromClient: string };

export interface ChatItem {
  id: string;
  kind: "msg" | "system";
  text: string;
  playerId?: string;
  /** visual tone for system items / guessed-chat */
  tone?: "info" | "success" | "warn" | "close" | "guessed" | "drawer";
  at: number;
}

export interface Me {
  userId: string;
  clientId: string;
  name: string;
  avatar: Avatar;
}

export interface Secret {
  turnId: string;
  word: string;
  hash: string;
}

export interface Snapshot {
  status: "connecting" | "connected" | "error";
  error: string | null;
  state: GameState;
  me: Me | null;
  /** userIds currently online */
  online: Set<string>;
  /** online users that are not seated players */
  spectators: { id: string; name: string; avatar: Avatar }[];
  chat: ChatItem[];
  isHost: boolean;
  isDrawer: boolean;
  /** drawer AND this window holds the secret word (handles side panel + stage open at once) */
  isActiveDrawer: boolean;
  hasGuessed: boolean;
  options: WordEntry[] | null;
  secret: Secret | null;
  /** word as typed by me when I guessed correctly */
  knownWord: string | null;
  hostName: string | null;
  hostUserId: string | null;
}

const schema: ContainerSchema = {
  initialObjects: {
    gameState: LiveState,
    gameEvents: LiveEvent,
    ink: LiveEvent,
    presence: LivePresence,
  },
};

const uid = () => Math.random().toString(36).slice(2, 10);

export class GameSession {
  private listeners = new Set<() => void>();
  private inkListeners = new Set<(m: InkMsg, fromClient: string) => void>();
  private stateObj!: LiveState<GameState>;
  private events!: LiveEvent<Envelope>;
  private inkEvents!: LiveEvent<InkMsg & { fromClient?: string }>;
  private presence!: LivePresence<PresenceData>;
  private clock: { getTimestamp(): number } = { getTimestamp: () => Date.now() };
  private timers: number[] = [];
  private connectedAt = 0;
  private lastSeen = new Map<string, number>();
  private hintsSent = new Map<string, number>();
  private revealSent = new Set<string>();
  private lastChatAt = 0;
  private disposed = false;
  private since = 0;

  private presenceData(): PresenceData {
    return { name: this.profile.name, avatar: this.profile.avatar, since: this.since };
  }

  private snap: Snapshot = {
    status: "connecting",
    error: null,
    state: initialState(),
    me: null,
    online: new Set(),
    spectators: [],
    chat: [],
    isHost: false,
    isDrawer: false,
    isActiveDrawer: false,
    hasGuessed: false,
    options: null,
    secret: null,
    knownWord: null,
    hostName: null,
    hostUserId: null,
  };

  private optionsFor: { turnId: string; options: WordEntry[] } | null = null;
  private secret: Secret | null = null;
  private known: { turnId: string; word: string } | null = null;
  private chat: ChatItem[] = [];

  constructor(private readonly inTeams: boolean, private profile: { name: string; avatar: Avatar }) {}

  /* ------------------------------------------------------------------ */
  /* Store API (useSyncExternalStore)                                    */
  /* ------------------------------------------------------------------ */
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getSnapshot = () => this.snap;
  now = () => this.clock.getTimestamp();

  private emit() {
    const s = this.stateObj?.state ?? this.snap.state;
    const me = this.snap.me;
    const online = this.onlineUsers();
    const t = s.turn;
    const isDrawer = !!(me && t && t.drawerId === me.userId && (s.phase === "choosing" || s.phase === "drawing" || s.phase === "turnEnd"));
    const secret = this.secret && t && this.secret.turnId === t.id ? this.secret : null;
    const isActiveDrawer = isDrawer && (s.phase === "choosing" ? this.optionsFor?.turnId === t!.id : !!secret && secret.hash === t!.wordHash);
    const presenceUsers = this.presence ? this.presence.getUsers(PresenceState.online) : [];
    const spectators = presenceUsers
      .filter((u) => !s.players.some((p) => p.id === u.userId))
      .map((u) => ({ id: u.userId, name: u.data?.name ?? u.displayName ?? "Guest", avatar: u.data?.avatar ?? { emoji: "👀", color: "#888" } }));
    const host = presenceUsers.find((u) => u.getConnections().some((c) => c.clientId === s.hostId));
    this.snap = {
      ...this.snap,
      state: s,
      online,
      spectators,
      chat: this.chat,
      isHost: !!me && s.hostId === me.clientId,
      isDrawer,
      isActiveDrawer,
      hasGuessed: !!(me && t && t.guessed.some((g) => g.playerId === me.userId)),
      options: this.optionsFor && t && this.optionsFor.turnId === t.id && s.phase === "choosing" ? this.optionsFor.options : null,
      secret,
      knownWord: this.known && t && this.known.turnId === t.id ? this.known.word : null,
      hostName: host ? (s.players.find((p) => p.id === host.userId)?.name ?? host.data?.name ?? null) : null,
      hostUserId: host?.userId ?? null,
    };
    this.listeners.forEach((l) => l());
  }

  /* ------------------------------------------------------------------ */
  /* Connection                                                          */
  /* ------------------------------------------------------------------ */
  async connect() {
    try {
      const host: ILiveShareHost = this.inTeams
        ? (await import("@microsoft/teams-js")).LiveShareHost.create()
        : TestLiveShareHost.create();
      const client = new LiveShareClient(host);
      const { container, timestampProvider } = await client.joinContainer(schema);
      if (this.disposed) return;
      this.clock = timestampProvider;
      const o = container.initialObjects as any;
      this.stateObj = o.gameState as LiveState<GameState>;
      this.events = o.gameEvents as LiveEvent<Envelope>;
      this.inkEvents = o.ink as LiveEvent<InkMsg>;
      this.presence = o.presence as LivePresence<PresenceData>;

      this.stateObj.on("stateChanged", (state: GameState, local: boolean) => this.onState(state, local));
      this.events.on("received", (evt: Envelope, local: boolean, _clientId: string, timestamp: number) => this.onEvent(evt, local, timestamp));
      this.inkEvents.on("received", (evt: InkMsg & { fromClient?: string }, local: boolean) => {
        if (!local) this.inkListeners.forEach((l) => l(evt, evt.fromClient ?? ""));
      });
      this.presence.on("presenceChanged", () => this.emit());

      await this.stateObj.initialize(initialState());
      await this.events.initialize();
      await this.inkEvents.initialize();
      this.since = this.now();
      await this.presence.initialize(this.presenceData());

      const local = this.presence.localUser!;
      const conn = local.getConnections().find((c) => c.isLocalConnection);
      const name = this.inTeams && local.displayName ? local.displayName : this.profile.name;
      this.snap.me = { userId: local.userId, clientId: conn?.clientId ?? local.userId, name, avatar: this.profile.avatar };
      if (name !== this.profile.name) {
        this.profile = { ...this.profile, name };
        await this.presence.update(this.presenceData());
      }
      this.connectedAt = Date.now();
      this.snap.status = "connected";
      this.lastState = this.stateObj.state;
      this.emit();

      this.timers.push(window.setInterval(() => this.loop(), 250));
      this.timers.push(window.setInterval(() => this.ensureJoined(), 1500));
      window.addEventListener("pagehide", this.onPageHide);
      setTimeout(() => this.ensureJoined(), 300);
    } catch (e: any) {
      console.error(e);
      this.snap = { ...this.snap, status: "error", error: e?.message ?? String(e) };
      this.listeners.forEach((l) => l());
    }
  }

  dispose() {
    this.disposed = true;
    this.timers.forEach(clearInterval);
    window.removeEventListener("pagehide", this.onPageHide);
  }

  private onPageHide = () => {
    try {
      void this.presence?.update(undefined, PresenceState.offline);
    } catch {
      /* ignore */
    }
  };

  /* ------------------------------------------------------------------ */
  /* Presence helpers                                                    */
  /* ------------------------------------------------------------------ */
  private onlineUsers(): Set<string> {
    const set = new Set<string>();
    if (!this.presence) return set;
    for (const u of this.presence.getUsers(PresenceState.online)) set.add(u.userId);
    // users we heard from very recently count as online (presence can lag behind events)
    const now = Date.now();
    for (const [id, at] of this.lastSeen) if (now - at < 6000) set.add(id);
    if (this.snap.me) set.add(this.snap.me.userId);
    return set;
  }

  private onlineClients(): { clientId: string; userId: string; since: number }[] {
    const out: { clientId: string; userId: string; since: number }[] = [];
    for (const u of this.presence.getUsers(PresenceState.online)) {
      for (const c of u.getConnections(PresenceState.online)) out.push({ clientId: c.clientId, userId: u.userId, since: c.data?.since ?? Infinity });
    }
    const me = this.snap.me;
    if (me && !out.some((c) => c.clientId === me.clientId)) out.push({ clientId: me.clientId, userId: me.userId, since: this.since });
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Host                                                                */
  /* ------------------------------------------------------------------ */
  private get isHost() {
    return !!this.snap.me && this.stateObj?.state.hostId === this.snap.me.clientId;
  }

  private write(next: GameState) {
    if (next === this.stateObj.state) return;
    void this.stateObj.set(next);
  }

  /** Elect a host when there is none or it went offline. Deterministic on every client. */
  private electHost() {
    const s = this.stateObj.state;
    const clients = this.onlineClients();
    if (s.hostId && clients.some((c) => c.clientId === s.hostId)) return;
    if (Date.now() - this.connectedAt < 2500) return; // let state & presence sync first
    const order = (userId: string) => {
      const i = s.players.findIndex((p) => p.id === userId);
      return i === -1 ? 1e6 : i;
    };
    // seated players first (join order), then whoever connected first, then a stable tie-break
    clients.sort((a, b) => order(a.userId) - order(b.userId) || a.since - b.since || a.clientId.localeCompare(b.clientId));
    if (clients[0]?.clientId === this.snap.me!.clientId) {
      this.write(E.claimHost(s, this.snap.me!.clientId));
    }
  }

  private loop() {
    if (!this.stateObj || !this.snap.me) return;
    this.electHost();
    if (this.isHost) this.write(E.tick(this.stateObj.state, this.now(), this.onlineUsers()));
    this.drawerDuties();
    this.emit(); // refresh derived values (online set, timers)
  }

  private onHostEvent(evt: Envelope, timestamp: number) {
    let s = this.stateObj.state;
    const online = this.onlineUsers();
    switch (evt.type) {
      case "join":
        s = E.addPlayer(s, evt.from, evt.name, evt.avatar, timestamp);
        break;
      case "correct":
        s = E.correctGuess(s, evt.from, evt.turnId, timestamp, online);
        break;
      case "wordChosen":
        s = E.wordChosen(s, evt.from, evt, this.now());
        break;
      case "hint":
        s = E.addHint(s, evt.from, evt.turnId, evt.index, evt.char);
        break;
      case "reveal":
        s = E.revealWord(s, evt.from, evt.turnId, evt.word);
        break;
      default:
        return;
    }
    this.write(s);
  }

  /* ------------------------------------------------------------------ */
  /* Incoming                                                            */
  /* ------------------------------------------------------------------ */
  private lastState: GameState | null = null;

  private onState(state: GameState, _local: boolean) {
    const prev = this.lastState;
    this.lastState = state;
    if (prev && state.gameId !== prev.gameId) this.chat = [];
    if (prev) this.diffToChat(prev, state);
    const t = state.turn;
    // A new choosing phase where I'm the drawer → prepare my 3 options.
    if (state.phase === "choosing" && t && this.snap.me && t.drawerId === this.snap.me.userId && this.optionsFor?.turnId !== t.id) {
      this.optionsFor = { turnId: t.id, options: pickOptions(state.settings, state.usedWords) };
    }
    this.drawerDuties();
    this.emit();
  }

  private onEvent(evt: Envelope, local: boolean, timestamp: number) {
    if (!local) this.lastSeen.set(evt.from, Date.now());
    if (this.isHost) this.onHostEvent(evt, timestamp);
    const me = this.snap.me;
    if (!me) return;
    switch (evt.type) {
      case "chat": {
        this.pushChat({
          id: evt.id,
          kind: "msg",
          text: evt.text,
          playerId: evt.from,
          tone: evt.afterGuess ? "guessed" : undefined,
          at: Date.now(),
        });
        // I'm the active drawer: tell near-miss guessers they're close (privately).
        const s = this.stateObj.state;
        if (!local && !evt.afterGuess && this.secret && s.phase === "drawing" && s.turn?.id === this.secret.turnId && evt.turnId === this.secret.turnId) {
          const phrases = [evt.text, ...candidatePhrases(evt.text)];
          if (phrases.some((p) => isClose(p, this.secret!.word))) this.send({ type: "close", turnId: this.secret.turnId, targetId: evt.from });
        }
        break;
      }
      case "close":
        if (evt.targetId === me.userId && this.stateObj.state.turn?.id === evt.turnId) {
          this.pushChat({ id: uid(), kind: "system", tone: "close", text: "So close! You're almost there 🔥", at: Date.now() });
        }
        break;
    }
    this.emit();
  }

  /** Turn state changes into friendly system lines in the chat feed. */
  private diffToChat(prev: GameState, next: GameState) {
    const name = (id: string) => next.players.find((p) => p.id === id)?.name ?? "Someone";
    const me = this.snap.me?.userId;
    if (next.phase === "lobby") {
      for (const p of next.players) if (!prev.players.some((q) => q.id === p.id)) this.sys(`${p.name} joined the lobby`, "info");
    }
    const t = next.turn;
    if (!t) return;
    const pt = prev.turn?.id === t.id ? prev.turn : null;
    if (next.phase === "choosing" && (prev.phase !== "choosing" || !pt)) {
      this.sys(t.drawerId === me ? "Your turn! Pick a word to draw ✏️" : `${name(t.drawerId)} is choosing a word…`, "drawer");
    }
    if (next.phase === "drawing" && prev.phase !== "drawing") {
      this.sys(t.drawerId === me ? "Start drawing! No letters or words allowed 🙅" : `${name(t.drawerId)} is drawing now!`, "drawer");
    }
    for (const g of t.guessed) {
      if (!pt?.guessed.some((x) => x.playerId === g.playerId)) {
        this.sys(g.playerId === me ? `You guessed the word! +${g.points}` : `${name(g.playerId)} guessed the word! +${g.points}`, "success");
      }
    }
    if (t.word && !pt?.word) this.sys(`The word was “${t.word}”`, "info");
    if (next.phase === "turnEnd" && prev.phase !== "turnEnd") {
      if (t.endReason === "drawerLeft") this.sys(`${name(t.drawerId)} left — skipping this turn`, "warn");
      if (t.endReason === "skipped") this.sys(`Turn skipped`, "warn");
      if (t.endReason === "time" && t.guessed.length === 0) this.sys("Time's up! Nobody got it 😅", "warn");
    }
  }

  private sys(text: string, tone: ChatItem["tone"]) {
    this.pushChat({ id: uid(), kind: "system", text, tone, at: Date.now() });
  }

  private pushChat(item: ChatItem) {
    this.chat = [...this.chat, item].slice(-150);
  }

  /* ------------------------------------------------------------------ */
  /* Drawer client duties: auto-pick, hints, reveal                      */
  /* ------------------------------------------------------------------ */
  private drawerDuties() {
    const s = this.stateObj?.state;
    const me = this.snap.me;
    const t = s?.turn;
    if (!s || !t || !me || t.drawerId !== me.userId) return;
    const now = this.now();
    if (s.phase === "choosing" && this.optionsFor?.turnId === t.id && s.phaseEndsAt && now > s.phaseEndsAt - 400 && this.secret?.turnId !== t.id) {
      const opts = this.optionsFor.options;
      void this.chooseWord(opts[Math.floor(Math.random() * opts.length)]);
    }
    if (!this.secret || this.secret.turnId !== t.id || this.secret.hash !== t.wordHash) return;
    if (s.phase === "drawing" && s.settings.hints && t.startedAt && s.phaseEndsAt && t.pattern) {
      const schedule = hintSchedule(hintCount(letterCount(t.pattern)));
      const frac = (now - t.startedAt) / (s.phaseEndsAt - t.startedAt);
      const sent = this.hintsSent.get(t.id) ?? 0;
      if (sent < schedule.length && frac >= schedule[sent]) {
        this.hintsSent.set(t.id, sent + 1);
        const hidden = Array.from(t.pattern)
          .map((c, i) => (c === "_" && !t.revealed[i] ? i : -1))
          .filter((i) => i >= 0);
        if (hidden.length > 1) {
          const index = hidden[Math.floor(Math.random() * hidden.length)];
          this.send({ type: "hint", turnId: t.id, index, char: Array.from(this.secret.word)[index] });
        }
      }
    }
    if (s.phase === "turnEnd" && !t.word && !this.revealSent.has(t.id)) {
      this.revealSent.add(t.id);
      this.send({ type: "reveal", turnId: t.id, word: this.secret.word });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Actions (UI)                                                        */
  /* ------------------------------------------------------------------ */
  private send(msg: GameMsg) {
    const me = this.snap.me;
    if (!me || !this.events) return;
    void this.events.send({ ...msg, from: me.userId, fromClient: me.clientId } as Envelope);
  }

  private ensureJoined() {
    const s = this.stateObj?.state;
    const me = this.snap.me;
    if (!s || !me) return;
    const p = s.players.find((x) => x.id === me.userId);
    const full = s.players.length >= s.settings.maxPlayers;
    if ((!p && !full) || (p && (p.name !== this.profile.name || p.avatar.emoji !== this.profile.avatar.emoji))) {
      this.send({ type: "join", name: this.profile.name, avatar: this.profile.avatar });
    }
  }

  async setProfile(name: string, avatar: Avatar) {
    this.profile = { name: name.trim().slice(0, 24) || this.profile.name, avatar };
    if (this.snap.me) this.snap.me = { ...this.snap.me, name: this.profile.name, avatar };
    await this.presence?.update(this.presenceData());
    this.ensureJoined();
    this.emit();
  }

  updateSettings(patch: Partial<Settings>) {
    if (this.isHost) this.write(E.updateSettings(this.stateObj.state, patch));
  }

  toggleCategory(id: CategoryId) {
    const cats = this.stateObj.state.settings.categories;
    const next = cats.includes(id) ? cats.filter((c) => c !== id) : [...cats, id];
    if (next.length) this.updateSettings({ categories: next });
  }

  start() {
    if (this.isHost) this.write(E.startGame(this.stateObj.state, this.now(), this.onlineUsers()));
  }

  playAgain() {
    if (!this.isHost) return;
    const online = this.onlineUsers();
    this.write(E.startGame(E.backToLobby(this.stateObj.state, online), this.now(), online));
  }

  backToLobby() {
    if (this.isHost) this.write(E.backToLobby(this.stateObj.state, this.onlineUsers()));
  }

  /** Host-only: end the current turn early (e.g. drawer is AFK). */
  skipTurn() {
    if (this.isHost) this.write(E.endTurn(this.stateObj.state, "skipped", this.now(), this.onlineUsers()));
  }

  async chooseWord(entry: WordEntry) {
    const s = this.stateObj.state;
    const t = s.turn;
    if (!t || s.phase !== "choosing" || !this.snap.me || t.drawerId !== this.snap.me.userId) return;
    if (this.secret?.turnId === t.id) return;
    const hash = await wordHash(t.id, entry.word);
    this.secret = { turnId: t.id, word: entry.word, hash };
    this.send({ type: "wordChosen", turnId: t.id, hash, pattern: wordPattern(entry.word), difficulty: entry.difficulty });
    this.emit();
  }

  /** Returns "correct" | "sent" | "blocked" for UI feedback. */
  async sendGuess(raw: string): Promise<"correct" | "sent" | "blocked"> {
    const text = raw.trim().replace(/\s+/g, " ").slice(0, 100);
    const s = this.stateObj.state;
    const me = this.snap.me;
    if (!text || !me) return "blocked";
    if (Date.now() - this.lastChatAt < 350) return "blocked";
    this.lastChatAt = Date.now();
    const t = s.turn;
    const isDrawer = t?.drawerId === me.userId && (s.phase === "choosing" || s.phase === "drawing");
    if (isDrawer) return "blocked"; // the drawer can never type during their turn
    const inDrawing = s.phase === "drawing" && !!t?.wordHash;
    const isPlayer = s.players.some((p) => p.id === me.userId);
    const guessed = !!t?.guessed.some((g) => g.playerId === me.userId);
    if (inDrawing && isPlayer && !guessed) {
      const match = await findMatchingPhrase(t!.id, text, t!.wordHash!);
      if (match) {
        this.known = { turnId: t!.id, word: match };
        this.send({ type: "correct", turnId: t!.id });
        this.emit();
        return "correct";
      }
    }
    this.send({ type: "chat", id: uid(), text, turnId: t?.id ?? null, afterGuess: inDrawing && guessed });
    return "sent";
  }

  /* ------------------------------------------------------------------ */
  /* Ink channel                                                         */
  /* ------------------------------------------------------------------ */
  sendInk(msg: InkMsg) {
    if (!this.inkEvents || !this.snap.me) return;
    void this.inkEvents.send({ ...msg, fromClient: this.snap.me.clientId } as any);
  }

  onInk(cb: (m: InkMsg, fromClient: string) => void) {
    this.inkListeners.add(cb);
    return () => {
      this.inkListeners.delete(cb);
    };
  }
}
