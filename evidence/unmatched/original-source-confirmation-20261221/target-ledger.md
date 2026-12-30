# 三项原版核定及最小修复

用户合同：删除原版不存在的UI；原版没有的撤回交给平台共享流程；按项目skill完成并给真实截图。本轮补核上一轮未关闭的三项。

| 对象 | 原包直接证据 | 当前裁决及唯一职责 | 验收 |
| --- | --- | --- | --- |
| 高级教程目录 | 启动useJson与MatchInitData；44份TextAsset；catalog内TutorialGame1；initialize仅Any(AdvancedTutorial)创建分隔 | 内置仅一条初学教程，不造高级正文或空分隔 | 当前菜单一条入口，未声称教程正文已全程验收 |
| 四规则书 | PC和Phone八个Button.onClick绑定URLObjectBehaviour.Event_OpenURL，目标URL有字段值 | 保留四个原PDF外链，改错误来源注释 | 真实逐个点击popup与原URL逐字一致；不证明外部PDF永久可用 |
| 窥牌 | Peek.RevealHand -> FromReveal(true) -> RevealDetailedEntityListTargetInformation -> IDetailedRevealChoice -> DBGEntityListSelectionPromptCommand -> DBGSelectEntityPrompt；原Card匹配PromptEntityList | 复用原卡牌选择框，只读揭示max=0，确认后提交原RevealHand；删除自动AdvancedInfo和completeReveal回调 | 正式在线房间合法猜测前态，真实七次加数/确认产生揭示；Esc不提交；确认清除lastPeek |
| AdvancedInfo | 原手动Hero/Deck/Discard/Hand详情 | 保留手动详情本职，去掉对lastPeek的专用依赖 | 本轮不宣称全部详情页重审 |
| 原选择框壳与卡牌 | 原Root/Modal/Contents、Header、BottomButtons、btn_Default、unitView_Card_Prompt | 沿用上轮已还原owner/素材，不新增第二弹窗或改版式 | 本轮原整屏截图审查 |
| 平台共享撤回/反馈/社交及原设置 | 上轮原包清理已完成、现有tracked diff | 本轮未改，不重复放回游戏自造控件 | 沿用旧直接事实，不扩大新Peek截图结论 |

回归锁定：上轮AdvancedInfo自动跳转是未经原链核定的错误候选，旧peek图只作历史；本轮原二进制和Prefab为恢复依据。未修改规则unreveal、knownHand、viewer权限或通用选择操作。问题在表现owner，不改正式规则真相源。

改动范围：app.mjs既有renderSelectionPrefab揭示分支和openAdvancedInfo接线；advanced-info.mjs删除揭示兼任；frontend-screens.mjs来源注释；新增证据/临时采集脚本。不提交、不部署、不处理无关工作树。

23项已有测试、当前typecheck及真实运行日志分开留存；行为通过不代替图面通过。本轮PC三图，移动及原APK远端热更、全游戏像素和自然开局整局未纳入结论。
