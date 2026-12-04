# Guess the Sketch — Implementation Plan

A real-time drawing and guessing game played **inside a Microsoft Teams meeting**.
One player draws a secret word. Everyone else races to guess it in chat.

## 1. Decisions (confirmed with product owner)

| Topic | Decision |
|---|---|
| Teams surface | **In-meeting app**: meeting side panel + shared meeting stage |
| Real-time sync | **Microsoft Live Share SDK** (Teams-hosted Fluid relay: no game server to run) |
| Hosting | **Azure Static Web Apps** (static SPA; free tier is enough) |
| Scoring | **Speed-based**: faster correct guess = more points; drawer earns points per correct guesser; private "close!" hint for near misses (no points) |
| Words | Built-in list + drawer picks 1 of 3 + host custom words + host category selection |
| Host settings | Max players (2–20), rounds (1–10), draw time (30–180 s), letter hints on/off |
| Draw tools | Brush (smoothed), 16 colors, 4 sizes, eraser, clear, undo/redo, fill bucket |
| Scope | Full playable MVP + Teams manifest + Azure guide + local multi-tab test mode |

## 2. Architecture

```
┌──────────────────────── Teams meeting ────────────────────────┐
│  Side panel / Stage (iframe)            Side panel / Stage     │
│  ┌──────────────┐   Live Share signals  ┌──────────────┐       │
│  │ React SPA    │◄─────────────────────►│ React SPA    │  ...  │
│  │  • UI        │   (Teams-hosted       │              │       │
│  │  • GameHost* │    Azure Fluid Relay) │              │       │
│  └──────────────┘                       └──────────────┘       │
└────────────────────────────────────────────────────────────────┘
          ▲ static files (HTML/JS) served from Azure Static Web Apps
```

There's no backend. One client acts as the **game host** and is the only
writer of the shared game state. If the host leaves, the next player in join
order takes over automatically.

### Live Share objects

| Object | Purpose |
|---|---|
| `LiveState<GameState>` | Authoritative game state (phase, players, scores, turn, timers, settings). Written **only by the host**. |
| `LiveEvent<GameMsg>` | Player → host messages: join, chat/guesses, "I guessed it", word chosen, hints, word reveal, "close" hints. |
| `LiveEvent<InkMsg>` | Drawer → everyone: live drawing operations (batched about every 40 ms) plus snapshot sync for late joiners. |
| `LivePresence<PlayerInfo>` | Who is online (name, avatar). Used for host failover and to skip a drawer who left. |
| Timestamp provider | A shared global clock, so every timer shows the same value on every screen. |

### Keeping the word secret
- Only the **drawer's client** knows the plain-text word.
- Shared state holds only `SHA-256(turnId + normalized word)` plus a letter pattern (`_ _ _   _ _`).
- Guessers hash their guess locally (including every phrase inside a message, so
  "is it a cat?" counts as a correct guess and never leaks "cat" to the chat).
  On a match they send only "I guessed it". The guess text is never broadcast.
- The drawer's client checks wrong guesses for near misses (edit distance) and sends a private "close!" to that guesser.
- At the end of the turn, the drawer's client reveals the word.
- The drawer **cannot type**: the chat input is replaced by a notice while they draw.

## 3. Game flow

```
LOBBY ──(host: Start, ≥2 players)──► CHOOSING ──(drawer picks / 15 s auto)──► DRAWING
  ▲                                     ▲                                       │
  │                                     │                         time up / all guessed / drawer left
  │                                     │                                       ▼
  └──(Play again)── GAME OVER ◄──(last turn of last round)── TURN END (word reveal + points, 6 s)
```

- **Round** = every player draws once (the order is shuffled each round).
- **Late joiners** join as players (if there's room) and draw from the next round. Anyone over the cap watches as a spectator.
- **Hints** (if enabled): about 1 letter per 3 letters (max 3), revealed between 40% and 85% of the turn time.

## 4. Scoring
- Correct guess: `points = 100 + 400 × timeRemaining / drawTime`, rounded to 5 (100–500).
- Drawer: `round(400 × correctGuessers / totalGuessers)` (0–400), so the drawer is rewarded for drawing clearly.
- The turn ends early when everyone has guessed.

## 5. UX principles
- Looks native to Teams: **Fluent UI v9** with Teams light, dark and high-contrast themes that follow the Teams theme live.
- **Responsive**: the narrow side panel (about 320 px) uses a stacked layout. The stage and browser use a three-column layout (players | canvas | chat).
- **Fluid motion**: animated overlays for word choice, turn results, round banners and the podium, with score count-ups and a timer ring that turns red in the last 10 s.
- **Drawing feel**: pointer events with coalesced points, quadratic smoothing, a brush-size cursor preview, and support for touch and pen.
- **Keyboard**: `B` brush, `E` eraser, `F` fill, `[`/`]` size, `Ctrl+Z` / `Ctrl+Y` undo and redo, `Enter` to guess.
- Clear empty, waiting and error states (connecting, host migrating, drawer left, lobby full).

## 6. Project structure
```
src/
  game/        pure logic: types, scoring, words, text matching, hints, flood fill (unit-tested)
  live/        Live Share connection, game host engine, client actions, hooks
  canvas/      drawing model, renderer, ink sync
  components/  Lobby, GameScreen, Canvas, Toolbar, Chat, PlayerList, overlays …
  teams/       Teams SDK init, theme, config page, share-to-stage
teams/         manifest.json + icons (zipped by `npm run package:teams`)
docs/          PLAN.md, SETUP-TEAMS.md, DEPLOY-AZURE.md
```

## 7. Testing
- **Unit (Vitest)**: scoring, normalization/closeness, phrase matching, hints, word picking, flood fill, drawing model.
- **E2E (`npm run test:e2e`)**: `tinylicious` plus several browser contexts play a full game. Covers join, settings sync, choose, draw and fill sync, wrong, close and correct guesses (privacy checks), scoring, game over and play again, a late joiner's snapshot sync, the drawer leaving, and host failover.
- **Manual in Teams**: sideload the app package and run a meeting with 2 or more accounts.

## 8. Known limitations (MVP)
- With no server, a tech-savvy player could inspect network traffic to cheat. That's acceptable for a casual team game.
- If the drawer disconnects mid-turn, the turn is skipped and nobody scores for it.
