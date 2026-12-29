# 七大恨战局音效选型

本次未新增音频素材，仅复用现有音效库 key/id。胜负提示音和常规、战斗 BGM 保持原配置。下表路径相对 `src/games/qidahen/`。

## 通用操作

| 用途 | 音效中文名 | 试听 key | 配置位置 | 选择依据 |
| --- | --- | --- | --- | --- |
| 落子、选区与轮盘落位 | 标记轻放 | `token.decks_and_cards_sound_fx_pack.token_place_soft_001` | `audio.config.ts` 的 `PLACEMENT_EVENTS` 和 `ui/QidahenDispatchRoster.tsx` 中本地调兵数量发生变化时 | 0.42 秒，轻磕桌面，短促收声 |
| 选卡与剧本投票 | 背包中移动纸张 | `ambient.khron_studio_sound_of_survival_vol_1_assets.inventory.moving_items.moving_paper_in_inventory.paprmisc_moving_paper_in_inventory_01_krst` | `audio.config.ts` 的 `PAPER_EVENTS` | 0.23 秒，纸张轻擦，适合连续点选 |
| 出牌执行行动 | 拿取卡牌 | `card.handling.decks_and_cards_sound_fx_pack.card_take_001` | `audio.config.ts` 的 `SELECTED_ACTION_EXECUTED` | 0.68 秒，整张牌滑动，能与选卡区分 |

## 战斗动画专属

| 目标对象 | 类型 | 音效中文名 | 试听 key | 触发位置 | 选择依据 |
| --- | --- | --- | --- | --- | --- |
| 单骰起投 | 掷骰动画 | 少量骰子滚动 001 | `dice.decks_and_cards_sound_fx_pack.few_dice_roll_001` | `ui/QidahenBattleRollSequence.tsx` | 0.48 秒，一次集中的撞击 |
| 多骰起投 | 掷骰动画 | 少量骰子滚动 005 | `dice.decks_and_cards_sound_fx_pack.few_dice_roll_005` | `ui/QidahenBattleRollSequence.tsx` | 0.95 秒，连续碰撞后滚停 |
| 非炮击造成正伤害 | 受击动画 | 武器·剑命中 | `combat.general.khron_studio_fight_fury_vol_1_assets.sword_hit.weapswrd_sword_hit_01` | `ui/QidahenBattleRollSequence.tsx` | 0.53 秒，金属交击清晰 |
| 实际炮击 | 炮击动画 | 近处爆震（中文友好名待补） | `combat.explosives_sound_fx_pack.realistic.dynamite_close_001` | `ui/QidahenBattleRollSequence.tsx` | 3.00 秒，起音直接，尾部为低沉回响 |

`audio.config.ts` 的 `battleCue` 按同阶段双方实际投骰总数选一条起投音。停稳后，炮击阶段有炮兵骰就播炮声，其余阶段造成正伤害才播兵刃声。首个运动中的骰子触发起投声。战斗中暂停其他操作音。每个时点只响一次，避免按阵营、骰组或战后决策重复播放。音量沿用玩家的总音量和音效设置，实机复核时重点检查炮声尾音是否盖住下一阶段。

## 试听与核对

从 `docs/audio/audio-catalog.md` 的 `dice`、`token`、`card`、`ambient`、`combat`、`retro` 分组检索。排除缺本地文件的 `single_die_roll_001` 和 `token_place_hard_001`、带约 3 秒高频尾音的 `fx_discard_001`、带飞行前奏的 `artillery_strike_004`。仅检索到 16 位风格的 `hoof_move_step_001` 和 `gallop`，电子节拍明显，骑兵暂不配马蹄声。

七个选用键均已核对共享表 `public/assets/common/audio/registry.json`、完整快照 `src/assets/audio/registry.json` 和运行时精简表 `src/assets/audio/registry-slim.json`，三者均无需修改。已直接解码试听本地 `public/assets/common/audio/sfx/` 下的压缩 OGG。可在开发工具 `/dev/audio` 搜索完整键复听。本次未启动试听页。

## 对局复核

在首页进入首回合测试中开启 `PW_QIDAHEN_SOUND=true`。录制当前网页的 Web Audio 输出，不采集电脑或麦克风。只在测试上下文关闭原有 BGM，保留玩家设置及实际对局的播放路径。Playwright 的无声画面与同一局的网页音轨按时间对齐，未另行添加效果音。

第一次回听发现战斗期间会混入随后 AI 的落子声，首轮投骰还重复启动了一次。修正后按物理骰的首个运动状态触发，战斗期间只听得到该段骰子与交锋。运行 e2e-1798529798757-etozbu 中，从声音开始录制起约 11.68、13.23、15.26、16.83 秒依次记录到单骰、炮声、多骰、金属碰撞，战斗期间共四次。回听导出片段，炮响和交击声的起音约在 6.52 秒与 10.12 秒，对应两次结算动画入场。抽听了最后的落子和纸张声。炮声尾音与下一轮骰子有短暂重叠，仍可分辨滚动声。未验证所有浏览器的播放延迟或与背景音乐合播的响度。
