## ADDED Requirements

### Requirement: Unmatched platform registration and online transport
The system SHALL register `unmatched` as a live (`enabled: true`, without `under_construction`) game in `src/games/unmatched/manifest.ts` and serve authoritative multiplayer matches through the existing `BoardGame` `GameTransportServer` (`src/games/unmatched/game.ts`), local Pass & Play / AI matches through `LocalGameProvider`, and interactive tutorial matches through `TutorialMatchRoom`.

#### Scenario: Live discovery in BoardGame registry
- **WHEN** `npm run generate:manifests` completes and the lobby loads
- **THEN** `unmatched` SHALL appear as an active implemented game without an under-construction badge
- **AND** creating a room SHALL use `BoardGame` standard room creation and `GameTransportServer` without requiring an external WebSocket server

#### Scenario: Online room match progression and state sync
- **WHEN** two clients join `/play/unmatched/match/:matchId`, configure or start a match, and submit moves
- **THEN** `GameTransportServer` SHALL validate and execute `UnmatchedDomain` commands authoritatively on the server
- **AND** each seat SHALL receive only its own `playerView` snapshot without opponent hidden hand or face-down combat card data

### Requirement: Online 2v2 team matches
The system SHALL allow four separate online seats to create and join a 2v2 match through the Unmatched standalone lobby, assign seats 1 and 3 to one team and seats 2 and 4 to the opposing team, and resolve victory only after every player on one team has been eliminated.

#### Scenario: Four human seats start a 2v2 match
- **WHEN** the host chooses the 2v2 option in the standalone room-creation flow and three other clients join the room
- **THEN** the room SHALL contain four distinct human seats and enter play only after all seats are ready
- **AND** each seat SHALL see all four public fighters, exactly its own private hand, and the correct teammate relationship in its player view

#### Scenario: Team victory waits for the full opposing team
- **WHEN** one player on a team is eliminated while their teammate remains active
- **THEN** the match SHALL remain in play
- **AND** the opposing team SHALL win only after both players on that team have been eliminated

### Requirement: Pure JSON deterministic domain core and privacy boundaries
The `UnmatchedDomain` core state (`UnmatchedCore`) SHALL be pure JSON-serializable without `Map`, `Set`, circular references, or functions, and SHALL project per-viewer fog-of-war state cleanly across `playerView`, `spectatorView`, and `isGameOver`.

#### Scenario: Deterministic replay and snapshot serialization
- **WHEN** a command sequence is applied from initial setup and seed
- **THEN** `JSON.stringify` / `JSON.parse` round-tripping on `UnmatchedCore` SHALL preserve exact board positions, fighter health, decks, hands, and pending choices
- **AND** `playerView(core, '0')` SHALL NOT expose player `1`'s private hand card definitions or hidden combat card choices

### Requirement: 1:1 Unity prefab UI fidelity inside BoardGame
`src/games/unmatched/Board.tsx` and `src/games/unmatched/ui/` SHALL preserve the Stage 1 Unity prefab visual fidelity (ConfigurePlayer hero & arena setup, 3D Playmat & LiveFighter models, player HUDs, hand cards, combat clash panel, action log drawer, selection modals, advanced info drawer, Pass & Play handoff curtain, results overlay, and Unity-style tutorial prompts/highlights) while operating purely on `GameBoardProps` and assets under `/assets/unmatched/`.

#### Scenario: Interactive gameplay, Pass & Play, and Tutorial in browser
- **WHEN** a user plays Unmatched in local, online, or tutorial mode inside `BoardGame`
- **THEN** all board, hero portrait, card, and tutorial assets SHALL load with zero 404 errors and zero console errors
- **AND** user interactions SHALL dispatch formal `BoardGame` moves rather than mutating local mock match state

### Requirement: Runtime-only asset hygiene
`public/assets/unmatched/` SHALL contain only assets referenced by runtime styles, code, scenes, cards, or thumbnails, excluding unused raw model variants and unreferenced inspection images.

#### Scenario: Asset audit confirms runtime scope
- **WHEN** auditing `public/assets/unmatched/` against `src/games/unmatched/`
- **THEN** redundant non-combat model variants (such as duplicate `*-unity-idle-world.glb`, `*-unity-rig-idle.glb`, and unrigged base `.glb` hero files) SHALL NOT be copied into `public/assets/unmatched/`
