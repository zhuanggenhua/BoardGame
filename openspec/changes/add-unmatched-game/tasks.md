## 1. Proposal And Architecture Lock
- [x] 1.1 Read `BoardGame` `.spec/AGENTS.md`, `.spec/rules/system.md`, `engine-systems.md`, `engine-transport.md`, `code-design.md`, and `create-new-game` references.
- [x] 1.2 Audit runtime asset footprint in `unmatched-recovery/web/assets/` so only runtime-referenced files are staged.
- [x] 1.3 Validate `add-unmatched-game` strictly with `npx openspec validate add-unmatched-game --strict --no-interactive`.

## 2. Assets & Locales Migration
- [x] 2.1 Copy only runtime-referenced assets (referenced `extracted-ui`, `ui-sprites`, `ui`, `avatars`, `cards`, `card-backs`, `card-ui`, `boards`, `board-spaces`, `fighters`, `playmat`, `playmat-scene`, `sidekick-tokens`, `sidekick-models`, `stinger-*`, `verified-hud`, combat `*-unity-rig-combat.glb` models, and `thumbnails/cover`) into `public/assets/unmatched/`.
- [x] 2.2 Register `unmatched` title/description/players in `public/locales/zh-CN/lobby.json` and `public/locales/en/lobby.json`, and create `public/locales/{zh-CN,en}/game-unmatched.json`.

## 3. Domain Engine, AI, Tutorial & Backend Integration
- [x] 3.1 Port pure rules engine and JSON data from `unmatched-recovery/web/src/` and `data/` into `src/games/unmatched/domain/engine/` and `src/games/unmatched/data/`.
- [x] 3.2 Implement pure-JSON `UnmatchedCore`, deterministic `replay.ts`, `UnmatchedDomain` (`setup`, `validate`, `execute`, `reduce`, `playerView`, `spectatorView`, `isGameOver`), `actionLog.ts`, and `latencyConfig.ts`.
- [x] 3.3 Implement `src/games/unmatched/game.ts` (`engineConfig`), `manifest.ts` (`enabled: true`, NO `statusTag: 'under_construction'`), `thumbnail.tsx`, `criticalImageResolver.ts`, `audio.config.ts`, `ai.ts`, and `tutorial.ts`.
- [x] 3.4 Run `npm run generate:manifests` and write focused Vitest unit tests (`src/games/unmatched/__tests__/domain.test.ts` & `transport.test.ts`) covering determinism, fog-of-war `playerView`, configure->play->gameover, AI actions, and Koa/GameTransportServer command authority.

## 4. 1:1 UI Mount & Full Verification
- [x] 4.1 Port `unmatched-recovery/web/ui/` (including Three.js Playmat + LiveFighter, Unity HUD, Combat, SelectionPrompt, AdvancedInfo, ActionLog, ConfigurePlayer, Pass&Play, GameResults, and Tutorial Prefab UI) into `src/games/unmatched/ui/` and mount via thin `< 1000`-line `src/games/unmatched/Board.tsx`.
- [x] 4.2 Ensure all Board URLs load from `/assets/unmatched/` and dispatch via `BoardGame` `moves`/`dispatch`, supporting Online (`/play/unmatched/match/:matchId`), Local (`/play/unmatched/local`), and Tutorial (`/play/unmatched/tutorial`).
- [x] 4.3 Run peer cross-supervision review (`gpt-6.1-terra` `high`), `npm run spec:lint`, `npm run typecheck`, `npm run test:tictactoe` / `vitest run src/games/unmatched` / transport tests, and Playwright real-entry browser E2E (`Lobby` -> `Create/Local/Tutorial` -> `Playmat` -> `Combat/Actions` -> `Results`) with screenshot inspection via `read_file`.
- [x] 4.4 Verify the original 2v2 lobby path end to end: create a four-seat room from StandaloneHome, join three separate clients, start the match, complete setup and a real player action, confirm team/hand visibility across all seats, and assert team elimination victory in the domain contract test.
