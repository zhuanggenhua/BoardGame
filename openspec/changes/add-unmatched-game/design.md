## Context
- 第一阶段源工程位于 `D:\codex-home\visualizations\2026\11\27\01a21a87-fa57-7262-9923-8e8cdcd841b8\unmatched-recovery\web`，已完成 425 项 Node 引擎/UI 测试以及基于 Unity 提取规格（`model-recovery/extracted-specs/*.json`）的 1:1 Playmat / Tutorial / Modal 对齐与截图核验。
- 本阶段（Stage 2）目标是将 Unmatched 完整迁移进 `BoardGame`，以**已实施**状态（`enabled: true`，无 `statusTag: 'under_construction'`）登记，并由 `BoardGame` 现有的 `GameTransportServer` + `LocalGameProvider` + `TutorialSystem` + `GameAiRuntime` 承载联机、同屏、教程与人机。

## Goals / Non-Goals
- Goals:
  - 复用 `BoardGame` Koa + Socket.IO `GameTransportServer` 与 `MatchStorage`，支持在线建房、加入、选人开局、断线重连、聊天与观战。
  - 保持纯 JSON 可序列化的 `UnmatchedCore`（禁止 `Map`、循环引用或函数闭包进入 `G.core`），兼容 `fast-json-patch` 增量同步、MongoDB 持久化与 `UndoSystem` 快照。
  - 严格隔离秘密信息：`playerView` 与 `spectatorView` 仅暴露当前观者合法可见的 `MatchSnapshot`，彻底隐藏对手手牌、牌堆顺序与暗扣战斗牌。
  - 在 `Board.tsx` 挂载第一阶段已对齐的 1:1 Playmat / Three.js / LiveFighter / HUD / Choice / Combat / Tutorial / Results UI，`Board.tsx` 与 `game.ts` 严格控制在 1000 行以内。
  - 仅拷贝运行时实际引用的图片与 `-unity-rig-combat.glb` / `sidekick-models/*.glb`，剔除约 430 MB 未被运行时消费的冗余备份模型与未引用图片。
- Non-Goals:
  - 不重写或修改 `src/engine/` 与 `server.ts` 平台内核契约。
  - 不在 `BoardGame` 中迁移独立的 `ws-room-server.mjs`。
  - 不向远端 CDN 上传或触发 Android/CI 发布流程（本轮仅完成本地集成与全链路验证）。

## Architecture & Owner Table

| Owner / File | Single Responsibility | Source / Constraint |
| --- | --- | --- |
| `src/games/unmatched/manifest.ts` | 注册清单元数据（已实施，无 `under_construction`） | `generate_game_manifests.js` 扫描 |
| `src/games/unmatched/domain/core-types.ts` | 纯 JSON `UnmatchedCore`、命令与事件契约 | 无 `Map`/`Set`/循环引用 |
| `src/games/unmatched/domain/engine/*` | 从一阶段迁入的纯规则模块、数据构建器、教程剧本、机器人候选生成 | `unmatched-recovery/web/src/engine/*` |
| `src/games/unmatched/domain/replay.ts` | 由 `(seed, setup, commandHistory)` 重建与缓存运行时 `Match`，生成纯 JSON `views` | 单一状态投影真相源 |
| `src/games/unmatched/domain/index.ts` | `UnmatchedDomain` (`setup`, `validate`, `execute`, `reduce`, `playerView`, `spectatorView`, `isGameOver`) | 标准 `DomainCore` |
| `src/games/unmatched/game.ts` | `createGameEngine` 装配、注册 `criticalImageResolver` 与 `aiRuntime`，导出 `engineConfig` | `< 1000` 行，无规则分支 |
| `src/games/unmatched/ai.ts` | 实现 `GameAiRuntime`，将当前 AI 合法选择映射为 `SUBMIT_CHOICE` / `CONFIGURE_SETUP` 动作 | 复用 `engine/ai` |
| `src/games/unmatched/tutorial.ts` | `TutorialManifest`（映射 1:1 教程关卡与步骤契约） | 对接 `/play/unmatched/tutorial` |
| `src/games/unmatched/latencyConfig.ts` | 声明业务命令为 `'non-deterministic'` | 防止在线盲目乐观回滚 |
| `src/games/unmatched/Board.tsx` | React 薄壳，连接 `GameBoardProps`、`UndoProvider`、`useTutorialBridge` 与画布挂载容器 | `< 1000` 行 |
| `src/games/unmatched/ui/*` | 1:1 Playmat Three.js / LiveFighter / HUD / Modals / Tutorial UI 控制器与样式 | 复用一阶段对齐成果，所有资源路径归一化至 `/assets/unmatched/...` |
| `public/assets/unmatched/**` | 经脚本清点后仅含运行时真实引用的贴图、精灵、卡图、棋盘与 combat/sidekick GLB | 严禁冗余未引用文件 |

## Attachment Capability Matrix

| Capability | Decision | Rationale |
| --- | --- | --- |
| `action-log` | 实施本轮 | 复用一阶段 `action-log-view` 呈现，并接入 `createActionLogSystem` 消费领域动作事件 |
| `undo-system` | 实施本轮 | `UnmatchedCore` 全纯 JSON，配置 `createUndoSystem` 支持本地/标准回退；战斗揭示与随机洗牌命令按需隔离快照边界 |
| `audio-feedback` | 仅保留底层接口，UI 暂不交付 | 一阶段无独立音轨库；保留 `audio.config.ts` 接口占位以免阻塞清单与运行 |
| `game-ai-system` | 实施本轮 | 注册 `unmatchedAiRuntime`，驱动配置阶段的 AI 自动选角与对局中的 `SUBMIT_CHOICE` 自动决策 |
| `tutorial-engine` | 实施本轮 | 注册 `tutorial.ts` 对接 `/play/unmatched/tutorial`，并在 Playmat 内保留 1:1 Unity `prompt_TutorialEffect*` 与 `FX_unit_Tutorial_*` 高亮指引 |
| `debug-config` | 本轮明确跳过 | 不向普通玩家交付调试控制面；使用平台标准测试入口进行 E2E 校验 |

## State & Transport Serialization Contract
1. `UnmatchedCore.phase`:
   - `'configure'`：对局尚未进入规则牌局；允许座位各自选择英雄（`SELECT_HERO`）、房主切换地图/先手/挑战/AI（`UPDATE_CONFIG`）并执行 `START_MATCH`。当 `context.mode === 'tutorial'` 或 `setupData.quickStart === true` 时，`setup` 直接跳过 `'configure'` 进入 `'playing'`（与一阶段教程开局 Alice vs Medusa / Marmoreal 一致）。
   - `'playing'`：由 `SUBMIT_CHOICE` 与 `RESIGN` 命令驱动，`execute` 确定性重放 `commandHistory` 并追加当前命令得到新状态与三视角快照 `views: { '0', '1', spectator }`。
   - `'gameover'`：一旦出现胜者或认输，更新 `winnerSeatId` 供 `isGameOver` 返回标准 `GameOverResult`。
2. `playerView(core, playerId)`:
   - 仅返回 `{ ...core, commandHistory: [], views: { [playerId]: core.views[playerId] } }`（`spectatorView` 返回 `views: { spectator: core.views.spectator }`）。
   - 保证在线 Socket.IO 通道与前端 React 状态绝不携带对手未公开手牌或暗置战斗卡。

## 2v2 来源证据与图面边界
- 原包 IL2CPP 字符串提供 `2v2`、`AllyPlayerView`、团队胜利与结果文案语义；布局事实另从 Unity 组件读取，不由字符串推测。
- 已核对 `view_AllyPlayer-Phone`：根节点为 400×150，内部 `PlayerHUD` 为 226×294，包含头像、底板、生命、手牌数、牌库数、移动力、行动槽、顺序徽章及详情命中区。精确节点和源包哈希保留在 `temp/unmatched-original-scene-source/ally-phone-hud-source-audit.json`。
- 原场景 `AllyAnchor` 以左下角为基准，位置约 (232.4,348)，缩放 0.75；`OpponentAnchor` 具有间距 100 的 `VerticalLayoutGroup`。布局类名已从 34230 字节的既有 `monoscripts.bundle` 单次读取核实。
- 额外席位的正式 UI owner 为 `ui/team-player-hud.mjs` 与配套 CSS。队友采用原包白心生命板，额外对手采用黑心生命板；公开数值直接读取当前玩家视角快照，复用既有详情、行动槽和灰度材质处理，不维护第二套对局状态。旧简化文字信息卡已移除。
- 三视口由同一原包面板缩放；视口尺寸变化后重新测量裁切偏移，避免固定设计画布仅发生父级变换时使用旧的右边距。此处描述已接入的原包节点和网页适配，不声称全英雄、地图与终局逐像素相同。
- 旧版简化信息卡历史截图保留在 `evidence/unmatched/2v2-online/1797658060211-WOhk7afc3Kb/`；它只作为改造前对照，不是当前 UI 验收证据。当前验证与最终图组由本轮 `evidence/unmatched/visual-restoration-20261219.md` 汇总。
