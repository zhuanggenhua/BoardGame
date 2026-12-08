# 小黑屋探索者牌图与角色数据专项审计（2026-08-01）

> 2026-12-07 当前树核验：12 名基础探索者在 `scenarioConfig.ts` 均配置了同名 `tokenAsset`；本地 12 个 PNG（11 份 `384x336` + `dan-nguyen-md` `290x279`）与 `compressed/*.webp` 均存在，`assets-manifest.json` `files` 与 `docs/games/betrayal/sources/image-index/runtime-resource-map.json` 对齐，且抽检 `oliver-swift.png` 与 `father-warren-leung.png` 视觉完整清晰（下文历史章节中的“仅 4 人/6 个 PNG”已在 2026-12-07 同步修正）。

> 文档类型：探索者数据专项审计证据
> 当前状态：active / current evidence
> 现实结论：12 名基础角色的探索者卡牌图、12 枚独立地图 token、属性轨与“无特殊能力”已进入运行时；当前仍仅声明探索者数据与 token 配置链路闭合，不外推全游戏 50 作祟完成。

## 1. 真相源

| 现实含义 | 当前真相源 |
| --- | --- |
| 基础版正式角色数量 | `docs/games/betrayal/sources/official/betrayal-3e-rulebook-en.md`：规则书说明可游玩 12 个角色、6 张双面角色板、6 个角色模型。 |
| 基础版 12 人起始四项 | `docs/games/betrayal/sources/official/betrayal-3e-traitors-tome-en.md` 第 49 页表格：表头是 `Hero Might Speed Sanity Knowledge`；运行时代码字段顺序是 `might / speed / knowledge / sanity`，所以第三列必须落到神志，第四列必须落到知识。 |
| 本地探索者牌图 | `public/assets/i18n/zh-CN/betrayal/explorers/`，当前 13 张 PNG。 |
| 本地探索者 token | `public/assets/i18n/zh-CN/betrayal/tokens/explorers/`，已落位 12 名基础角色独立 PNG + `compressed/*.webp`（另有 2 个 `darryl-highla`/`rebecca-allen` 历史错名别名与原始 UGC 归档文件）。 |
| 运行时正式候选 | `src/games/betrayal/scenarioConfig.ts` 的 `BETRAYAL_EXPLORER_CATALOG`。 |
| 运行时属性轨消费 | `src/games/betrayal/game.ts` 的 `buildTraitTracksFromTemplate()`、`normalizeExplorerTraitTracks()`、`moveExplorerTraitSteps()`、`healExplorerTraitToStart()`。 |
| 资源运行时索引 | `docs/games/betrayal/sources/image-index/runtime-resource-map.json`、`public/assets/i18n/zh-CN/betrayal/assets-manifest.json`。 |

## 2. 审计裁决

1. 基础版正式可选角色为 12 名，不是旧 catalog 里的 Rebecca / Darryl 占位，也不是把目录里所有 13 张图无条件塞进正式候选。
2. `sera-nguyen.png` 卡面是 Sara / Sera Nguyen，带 `Curse: werewolf`，当前没有命中基础版 12 人官方起始属性表；本轮裁决为非基础扩展素材，暂不进入基础正式候选。
3. 基础版 12 人没有规则特殊能力；运行时不允许再保留“大胆”“攻击 +1”等假能力。catalog 统一写为“无特殊能力”，现实含义是角色背景不改变规则。
4. 属性变化必须移动角色板夹子位置，再由所在格读数值；由于轨道里存在重复数字，“提升一格”不保证裸数值 +1。
5. 12 名基础角色已全部配置并落盘独立 token PNG 与 compressed WebP（`assets-manifest.json` 与 `runtime-resource-map.json` 同步收录），不再存在回退头像缺口；`rebecca-allen.png` 与 `darryl-highla.png` 仅保留作历史别名，不作为正式角色候选。

## 3. 13 张探索者素材矩阵

| 牌图文件 | 卡面 / 角色 | 基础正式候选 | 官方起始值（力/速/知/神） | portraitAsset | token 状态 | 能力裁决 | 运行时状态 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `xia.png` | Isa Valencia / 伊莎·瓦伦西亚 | 是 | 3 / 5 / 4 / 4 | `betrayal/explorers/xia` | `betrayal/tokens/explorers/isa-valencia` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `anita-hernandez.png` | Anita Hernandez / 安妮塔·赫南德兹 | 是 | 4 / 4 / 5 / 3 | `betrayal/explorers/anita-hernandez` | `betrayal/tokens/explorers/anita-hernandez` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `father-warren-leung.png` | Father Warren Leung / 神父梁沃伦 | 是 | 3 / 4 / 4 / 5 | `betrayal/explorers/father-warren-leung` | `betrayal/tokens/explorers/father-warren-leung` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `dan-nguyen-md.png` | Dan Nguyen, MD / 阮单 医学博士 | 是 | 4 / 3 / 5 / 4 | `betrayal/explorers/dan-nguyen-md` | `betrayal/tokens/explorers/dan-nguyen-md` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `michelle-monroe.png` | Michelle Monroe / 米歇尔·梦露 | 是 | 5 / 4 / 4 / 3 | `betrayal/explorers/michelle-monroe` | `betrayal/tokens/explorers/michelle-monroe`；旧错名 `darryl-highla` 仅保留别名证据 | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `beat-box-bowen.png` | Brittani “Beat Box” Bowen / 布里塔妮 “B-BOX” 鲍温 | 是 | 5 / 3 / 4 / 4 | `betrayal/explorers/beat-box-bowen` | `betrayal/tokens/explorers/beat-box-bowen` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `josef-hooper.png` | Joseph / Josef Hooper / 约瑟夫·霍珀 | 是 | 5 / 4 / 3 / 4 | `betrayal/explorers/josef-hooper` | `betrayal/tokens/explorers/josef-hooper` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `oliver-swift.png` | Oliver Swift / 奥利弗·斯威夫特 | 是 | 4 / 5 / 4 / 3 | `betrayal/explorers/oliver-swift` | `betrayal/tokens/explorers/oliver-swift` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `stephanie-richter.png` | Stephanie Richter / 斯蒂芬妮·里克特 | 是 | 4 / 3 / 4 / 5 | `betrayal/explorers/stephanie-richter` | `betrayal/tokens/explorers/stephanie-richter`；旧错名 `rebecca-allen` 仅保留别名证据 | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `persephone-puleri.png` | Persephone Puleri / 珀尔塞福涅·普拉里 | 是 | 4 / 4 / 3 / 5 | `betrayal/explorers/persephone-puleri` | `betrayal/tokens/explorers/persephone-puleri` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `sammy-angler.png` | Sammy Angler / 塞米·昂勒尔 | 是 | 4 / 5 / 3 / 4 | `betrayal/explorers/sammy-angler` | `betrayal/tokens/explorers/sammy-angler` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `jade-jones.png` | Jaden Jones / 杰登·琼斯 | 是 | 3 / 4 / 5 / 4 | `betrayal/explorers/jade-jones` | `betrayal/tokens/explorers/jaden-jones` | 无特殊能力 | 已进入 catalog，属性轨已结构化 |
| `sera-nguyen.png` | Sara / Sera Nguyen / 莎拉·阮 | 否，本轮非基础扩展 | 未命中基础 12 人官方表 | `betrayal/explorers/sera-nguyen` | 无正式 token | 扩展规则未锁定 | 不进基础 catalog，后续需要扩展规则源才可启用 |

## 4. 属性轨字段裁决

| 字段 | 现实含义 | 当前裁决 |
| --- | --- | --- |
| `traits` | 当前夹子所在格读出的力 / 速 / 知 / 神数值 | 已按官方起始表落入 12 名基础角色；表格原文第三列是神志、第四列是知识，代码字段已按知识 / 神志语义落位。 |
| `traitTracks.values` | 角色卡某项属性轨从低到高的格值 | 已从本地角色牌图结构化进 catalog；后续若换高清源图，只需复核此字段，不应回退成线性假轨。 |
| `traitTracks.startPosition` | 绿色起始夹子所在格 | 已要求 `values[startPosition] === traits[trait]`；测试中必须断言位置变化，不再断言裸数值一定变化。 |
| `criticalPosition` | 作祟前最低可停留位置 | 运行时由轨道构造统一派生；作祟前属性不会落到骷髅死亡位。 |
| `skullPosition` | 作祟后死亡骷髅位 | 运行时统一为 `-1`；死亡保护和伤害测试必须按轨道位置断言。 |

## 5. token 裁决

| token 文件 | 当前裁决 | 证据 |
| --- | --- | --- |
| 12 名基础探索者同名 PNG (`isa-valencia.png` 等 12 份) | 正式独立 token（含 `compressed/*.webp`） | `scenarioConfig.ts` 与 `assets-manifest.json` `files` 全数对齐，`runtime-resource-map.json` 已登记 TTS 384×336 token 分组；`oliver-swift.png`、`father-warren-leung.png` 视觉抽检通过。 |
| `rebecca-allen.png` | 历史错名别名，不作为正式 catalog 角色 | runtime resource map 已改为 `deprecated-alias`，防止继续冒充基础版角色。 |
| `darryl-highla.png` | 历史错名别名，不作为正式 catalog 角色 | runtime resource map 已改为 `deprecated-alias`，防止继续冒充基础版角色。 |

## 6. 当前验证结论

已完成并验证闭合：

- 12 名基础角色已替换旧 7 人占位 catalog，Rebecca / Darryl 不再作为正式角色候选。
- 基础角色能力统一裁决为“无特殊能力”。
- 12 名基础角色独立 token PNG、`compressed/*.webp` 与 `assets-manifest.json` 均已落盘校验；关键图解析测试、configReview 与开局选人 E2E 均有覆盖。

当前仍不能外推的边界：

- 本专项不声明“山屋惊魂全游戏完成”。
- 本轮已核验全部 12 枚 token 的磁盘解码、尺寸、manifest 条目及部分单图视觉抽检；未对 12 名角色逐一截取整局棋盘渲染截图，后续若替换高清角色牌或扩展角色，必须回到本矩阵与资源 manifest 重验。
