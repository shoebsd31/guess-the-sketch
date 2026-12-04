# Contributing to Guess the Sketch

Thanks for helping! Bug fixes, new word lists, UI polish and new features are all welcome.

## Ground rules
- `master` is protected: changes go in through **pull requests** only. Direct pushes and force-pushes are blocked.
- Every PR needs **passing checks** (`build-and-test`) and **one approval** from a code owner.
- For bigger changes (new game modes, new dependencies, architecture changes), please **open an issue first** so we can agree on the approach.
- Be kind and constructive in issues and reviews.
- **Security problems:** don't open a public issue. See [SECURITY.md](SECURITY.md).

## Set up
You need **Node.js 26** (`nvm use` reads `.nvmrc`; on Windows run `nvm use 26`).

```bash
git clone https://github.com/<you>/guess-the-sketch.git   # your fork
cd guess-the-sketch
npm install
npm start          # local Fluid server + app on http://localhost:3000
```

Open the app in two browser windows (one private) to play against yourself. No Teams or Azure account is needed.

## Make a change
1. **Fork** the repo and create a branch from `master`, e.g. `fix/timer-ring` or `feat/word-pack-sports`.
2. Make your change. Keep PRs focused: one fix or feature per PR.
3. Run the checks locally:

   ```bash
   npx tsc -b         # type check
   npm test           # unit tests
   npm run build      # production build
   npm run test:e2e   # multiplayer browser tests (recommended for gameplay or sync changes)
   ```

4. Push to your fork and open a pull request against **`master`**. Fill in the PR template.

## Code guidelines
- **TypeScript + React + Fluent UI v9.** Follow the existing structure: pure game logic in `src/game/` (with unit tests), sync in `src/live/`, drawing in `src/canvas/`, UI in `src/components/`.
- **Add or update tests** for game logic changes (`src/game/*.test.ts`).
- **UX matters:** check the narrow side-panel layout (about 320 px), the wide stage layout, and the light, dark and high-contrast themes.
- **Keep the word secret.** Never send the plain-text word or a correct guess over Live Share (see `docs/PLAN.md`, "Keeping the word secret").
- **New dependencies:** explain why in the PR. Smaller is better. `npm audit` must stay clean.
- **Never commit secrets** (deployment tokens, `.env` files, `teams/.app-id`, `teams/.deploy-state.json`).

## Adding words
Words live in `src/game/words.ts`, grouped by category. Keep them family-friendly, drawable, and 1–3 words long.

## Licence
By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
