# ✏️ Guess the Sketch

A real-time multiplayer **draw & guess game for Microsoft Teams meetings**.
One player draws a secret word. Everyone else races to guess it in chat. Faster guesses earn more points.

- 🎨 **Drawing tools:** smoothed brush, 16 colors, 4 sizes, eraser, fill bucket, undo/redo, clear
- 🕹️ **Lobby for 2–20 players** with host settings: max players, rounds, draw time, letter hints, word categories and custom words
- 🎯 **Pick 1 of 3 words** (easy, medium, hard), with ~380 built-in words in 10 categories
- 🏆 **Speed-based scoring:** 100–500 points per correct guess, the drawer earns up to 400, and near misses get a private *"So close!"*
- 🙅 **The drawer can't type.** Their chat box is locked while they draw.
- 🔒 **The word stays secret:** only a hash is shared, and correct guesses are never shown in the chat
- 🌗 Follows the Teams **light, dark and high-contrast** themes, with responsive layouts for the side panel (narrow) and the meeting stage (wide)
- ♻️ **Resilient:** late joiners see the drawing in progress, the host role moves to someone else if the host leaves, and a turn is skipped if the drawer leaves

Built with **React + TypeScript + Fluent UI v9**, synced through **Microsoft Live Share**
(Teams-hosted Fluid relay). There's **no backend to run**: it's a static site on **Azure Static Web Apps**.

| Drawing (drawer view) | Guessing (meeting stage) |
|---|---|
| ![Drawing](docs/screenshots/drawing.png) | ![Guessing](docs/screenshots/guessing.png) |
| **Lobby & host settings** | **Side panel (narrow layout)** |
| ![Lobby](docs/screenshots/lobby.png) | <img src="docs/screenshots/side-panel-game.png" width="260" alt="Side panel" /> |

More: [word choice](docs/screenshots/choose-word.png) · [turn results](docs/screenshots/turn-end.png) · [dark mode](docs/screenshots/dark-mode.png)

---

## Quick start (local, no Teams needed)

Requires **Node.js 26** (LTS). With nvm, run `nvm use` (the version is pinned in `.nvmrc`).

```bash
npm install
npm start          # starts the local Fluid server (tinylicious :7070) + the app (:3000)
```

1. Open <http://localhost:3000>, pick a name and select **Create game**.
2. Select **Invite** (copy link), then open the link in another browser or a private window. Each window is a player.
3. The host (the first player) selects **Start game**.

| Command | What it does |
|---|---|
| `npm start` | Local Fluid server + Vite dev server |
| `npm test` | Unit tests (scoring, word matching, game engine, flood fill, drawing model) |
| `npm run test:e2e` | Multiplayer browser tests (3–4 players: full game, late join, drawer/host leaving) |
| `npm run build` | Production build to `dist/` |
| `npm run package:teams -- --host <your-host>` | Builds the Teams app package `teams/build/guess-the-sketch.zip` |
| `npm run deploy` | **Windows:** deploys to Azure and installs the app in Teams in one go (see below) |

## Put it in Teams

**Quickest (Windows):** one script creates the Azure site, uploads the game, builds the Teams package and installs it for you:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1     # or: npm run deploy
```

It's safe to run again after code changes. See [docs/DEPLOY-AZURE.md](docs/DEPLOY-AZURE.md#option-a-one-script-windows-powershell) for its options.

**Step by step:**

1. **Deploy** the static site to Azure: see [docs/DEPLOY-AZURE.md](docs/DEPLOY-AZURE.md).
2. **Package and upload** the Teams app: see [docs/SETUP-TEAMS.md](docs/SETUP-TEAMS.md).
3. In a meeting, open **Apps** (+), add **Guess the Sketch**, open it from the meeting toolbar and select **Share to stage**.

## How to play

| Step | What happens |
|---|---|
| Lobby | Everyone in the meeting who opens the app joins (up to the max player count; extra people watch). The host sets the options. |
| Choose | A random player (shuffled each round) picks 1 of 3 words within 15 s. Otherwise one is picked automatically. |
| Draw | The drawer draws, and the others type guesses. Letter hints appear over time (if enabled). The turn ends when time runs out or everyone has guessed. |
| Score | Guessers get 100–500 points depending on speed. The drawer gets up to 400 points based on how many people guessed. |
| Results | After all rounds, a podium appears. The host can **Play again** or go back to the lobby. |

**Drawer shortcuts:** `B` brush · `E` eraser · `F` fill · `[` `]` brush size · `Ctrl+Z` undo · `Ctrl+Y` redo

## Project layout

```
src/
  game/        pure game logic: types, rules & scoring, engine (state machine), words, text matching
  live/        GameSession: Live Share connection, host election, events, drawer duties
  canvas/      drawing model, renderer, flood fill, <DrawingCanvas> with ink sync
  components/  Lobby, GameScreen, PlayerList, WordBar, Toolbar, Chat, Overlays, JoinScreen
  teams/       Teams SDK helpers (lazy-loaded), tab config page
teams/         manifest template + icons
scripts/       package-teams.mjs
docs/          PLAN.md, DEPLOY-AZURE.md, SETUP-TEAMS.md, REPO-SETTINGS.md
```

See [docs/PLAN.md](docs/PLAN.md) for the architecture and design decisions.

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks and the pull request process.
`master` is protected: changes go in through reviewed pull requests with passing checks.
Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
