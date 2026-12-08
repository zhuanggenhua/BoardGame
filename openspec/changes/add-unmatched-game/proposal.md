# Change: Add Unmatched Game Into BoardGame

## Why
Unmatched 已在 `unmatched-recovery/web` 完成第一阶段 1:1 Unity Prefab 前端与引擎/教程/联机规则验证。现需按用户要求正式迁入 `BoardGame` 平台：在大厅以“已实施”正式状态（不挂 `statusTag: 'under_construction'`）开放游玩，并直接复用 `BoardGame` 现有的 Koa + Socket.IO `GameTransportServer`、房间持久化、本地同屏 / 人机（LocalGameProvider）与教程系统，而不再维护独立的自定义 WebSocket 房服。

## What Changes
- 新增 `openspec/changes/add-unmatched-game` 与 `unmatched` 主 spec 增量，锁定领域内核、在线传输权威、隐私过滤、1:1 原版 UI 迁移与资产准入边界。
- 新增 `src/games/unmatched/` 游戏包，包含：
  - `manifest.ts`（`id: 'unmatched'`, `enabled: true`, 不设 `statusTag`，支持在线与本地同屏/人机/教程）。
  - `domain/`：纯 JSON 可序列化 `UnmatchedCore` 适配层，接入完整 Unmatched 规则引擎（13 英雄、10 随从、7 张棋盘、挑战模式、教程步骤、人机策略）并提供严格按座位裁剪的 `playerView` 与 `spectatorView`。
  - `game.ts`：通过 `createGameEngine` 导出 `engineConfig`，对接 `server.ts` + `GameTransportServer`（自动生成至 `manifest.server.generated.ts`），同时注册 `unmatchedCriticalImageResolver` 与 `unmatchedAiRuntime`。
  - `Board.tsx` 与 `ui/`：将已通过第一阶段 1:1 审计与截图验收的 Unity Prefab Playmat（Three.js Playmat 场景 + LiveFighter 3D 模型 + 阵营主题 HUD + 手牌/战斗/选择/进阶详情/战果弹窗/Unity 风格教程面板）挂载到 `GameBoardProps`，保持 `Board.tsx` 与 `game.ts` 为薄组装壳（`< 1000` 行）。
  - `latencyConfig.ts`：显式声明 Unmatched 业务命令为 `'non-deterministic'`，避免在线模式下客户端缺失对手隐藏信息时的盲目乐观预测。
- 按“仅迁移运行时实际引用的资产”原则将图片、3D 模型与棋盘地形数据放入 `public/assets/unmatched/`，避免迁入未使用的重型备份 `.glb` 与冗余静态截图。
- 补充 `public/locales/zh-CN/lobby.json`、`public/locales/en/lobby.json` 与 `public/locales/{zh-CN,en}/game-unmatched.json` 国际化词条，运行 `npm run generate:manifests` 生成客户端/服务端注册清单。

## Impact
- Affected specs: `unmatched`（新增）、`game-registry`、`domain-core`、`engine-transport`、`ui-engine-framework`、`game-ai-system`、`tutorial-engine`。
- Affected code: `src/games/unmatched/**`、`src/games/manifest*.generated.ts(x)`、`public/assets/unmatched/**`、`public/locales/{zh-CN,en}/lobby.json`、`public/locales/{zh-CN,en}/game-unmatched.json`、`e2e/unmatched/**`。
- Non-breaking constraint: 不改动其它游戏与共享 `src/engine/`、`server.ts` 核心契约（除非发现明确通用缺陷）；不使用独立自定义 WebSocket 服务器。
