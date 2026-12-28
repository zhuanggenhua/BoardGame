# 召唤师战争牌桌性能优化

目标状态：本轮性能优化、限定范围验证、提交推送、服务器部署与OTA发布完成；原手机冻结反馈后续按用户决定关闭，历史根因仍未确认。
当前目标：用户要求由6.3 Astra对卡顿做尽量不影响表现的优化；保留完整特效、动作节奏、菜单/输入/日志交互。
非当前历史背景：上一批反馈采集修复已按a82bfd6c上线服务器和OTA803，原19条复核为13 resolved、2 closed、4 open。
禁止自动接管：其余三条历史开放反馈不属于本轮源码修改目标；不因本轮微优化关闭未证明的原手机冻结。

## 对象、来源与验收

原反馈`6a536b497c3e610056ff623f`：“攻击动画好卡，卡到整个画面都动不了。”原设备Android16 Realme RMX5071 WebView Chrome138。恢复原公开快照的core，在正式在线独立房间做真实攻击；本轮为桌面Chromium的800×360 CSS视口、DPR3触控模拟，不冒充原设备。

代码由`gpt-6.3-astra`实现，主控独立编写诊断、生产构建与前后对照；独立reviewer审查实现。所有原始反馈、状态、CPU及媒体只留本地，不进入公共仓库。

基线是已上线a82bfd6c的正常生产JS/CSS，429文件、24,132,735字节及各文件hash保存在`temp/summonerwars-performance-20261224/baseline-build/manifest.json`。四文件候选和最终六文件候选分别保存在`optimized-build`与`optimized-v2-build`。最终构建保留6个源码文件hash，不能用后续重建的dist覆盖该次证据。

验收按同一隔离房间、同一合法前态与同一随机游标逐次复位，对照baseline/optimized真实点击来源、目标、骰子结果层和下一阶段。每次正式动作的伤害结果与目标存活必须相同；不更改属性或骰子结果。压力倍率6与常速1分开；性能采样期不截图/录屏。两次预热与三次计量分开存放，不把预热计入比较。实际采集浏览器输入事件、布局/样式/脚本耗时、帧间隔、LoAF及CPU调用栈。

该前态只复用旧core，sys来自新建正式房间，预热版本已记录初始日志0条，动作会自然生成新日志；不声称复用了原房间的历史日志、网络或调度状态。每次重注入为新的代表态动作，不是自然连续多回合。

## 实现与边界

1. `src/shared/runtimeLayoutUnits.ts`：当前正式viewport/SmashUp已写入根节点的数值走inline读取，免去中途强制样式结算；没有做全局缓存，表达式及初始化前沿用computed解析。核对当前CSS仅提供scale/design-width默认值，缺失canvas/design-height保留下游原有尺寸选择顺序。
2. `src/components/system/FabMenu.tsx`：内容通过Context更新，拖拽宿主只随几何和交互参数更新；关闭的Panel提前返回，不执行内容工厂。菜单拖动、停靠、通知、展开、面板及存储语义保持。
3. `src/components/system/MobileTextEntryProxyLayer.tsx`：关闭debug不求值日志对象，输入会话/proxy/非零键盘缓存继续同步；普通按钮焦点不触发无用的全页样式读取。
4. `src/components/game/framework/widgets/GameHUD.tsx`：关闭日志且未开反馈时不构建整份行；日志与反馈开启后共享当前entries派生缓存，随记录和玩家标签/语言回调失效。
5. `src/games/summonerwars/ui/PhaseTracker.tsx`：按翻译依赖缓存固定6阶段/14句说明，阶段/计数/hover/触摸仍实时计算；订阅资源added/removed与默认languageChanged以免同语言异步补载后缓存过期。
6. `src/games/summonerwars/ui/BuffIcons.tsx`：缓存静态Buff面板标题，同样保持语言与资源更新；Buff规则、详情与实际状态不变。

无战斗FX、路径、强度、时长、伤害/骰子规则、UI布局或文案改动；没有关特效、降低质量或缩短结果层计时。

## 已验证的具体热点

`temp/summonerwars-performance-20261224/hotspot-comparison.json`按两版真实JS位置、CPU父链与timeDeltas逐采样核对。Self与含子调用分开，嵌套项目不可相加，0只表示未采到。该profile覆盖预热、轮间注入和等待，不能与仅三轮动作窗口的浏览器指标相加。

四文件候选在CPU6正序/反序/常速中：FabMenu下getPropertyValue约250.6→2.1 /166.0→3.2 /59.1→1.6ms；输入代理相关getPropertyValue约210.1→0 /117.7→0 /16.4→0；Motion measureScroll约454.6→0 /251.1→0 /65.1→0；GameHUD后代buildActionLogRows约153.6→0 /120.2→0 /32.0→0ms。GameHUD本体Self约17ms不变，不能把整个组件时间归为关闭日志。

四文件候选仍重复翻译阶段说明和Buff标题。CPU6正序/反序/含预热的反序profile中，PhaseTracker下i18n Self约162/225/629ms，Buff面板下约185/240/596ms；这两处有稳定调用依据，故纳入最后两个局部修改。CardSprite加载样本仅集中首几秒，无证据支持大范围重写棋盘或FX。

## 四文件中间候选数据（诊断，不是最终收益）

| 跑次 | 顺序/条件 | Script总ms 原→候选 | 样式总ms 原→候选 | P95帧时中位ms 原→候选 | 最长输入事件ms 原→候选 |
| --- | --- | --- | --- | --- | --- |
| paired-cpu6-r1 | 原→候选，未预热 | 6508→4076 | 1745→1331 | 400→383 | 856→472 |
| paired-cpu6-reverse | 候选→原，未预热 | 4678→5007 | 1122→1245 | 317→333 | 536→520 |
| paired-native-r1 | 原→候选，常速未预热 | 684→773 | 202→235 | 33.2→50 | 144→96 |
| paired-cpu6-warm-reverse | 候选→原，分别预热2次后测3次 | 6386→5681 | 1902→1798 | 383→417 | 720→568 |
| paired-native-warm | 原→候选，分别预热2次后测3次 | 328.3→328.6 | 152.5→123.1 | 16.8→16.7 | 48→40 |

文件位于`temp/summonerwars-performance-20261224/runs/<跑次>/comparison.json`，各日志同前缀。上述说明具体冗余热点减少，但整体P95尚无稳定优势；不能只选首轮大幅百分比交付，也不能把常速已接近60fps当成原Realme恢复。最终六文件需要重新比较。

## 行为、代码审查与现有检查

- `focused-vitest.log`：共享菜单、键盘代理、HUD、viewport、布局单位、日志、反馈及DiceThrone HandArea代表等10文件95/95。
- `summonerwars-focused.log`：现有SW能力翻译/阶段集成/教程ID和属性4文件153/153。合计14文件248项，范围仅对应所列合同。
- `sw-runtime-probe.log`：私有JSDOM诊断使用真实PhaseTracker/BuffDetailsPanel及独立i18next实例；验证悬停、触摸、阶段/计数、语言切换、同语言addResourceBundle原位刷新，未修改线上文案。它不证明浏览器软键盘实机行为。
- `baseline-hud-vitest.log`：原a82源码通过git-show加载到临时配置，GameHUDChatPreview旧2项失败与当前一致，均要求已被旧脱敏合同移除的原始日志/完整状态。未改测试或恢复私密原值；不将它计入通过数。
- 独立reviewer分别审查前四文件及后两文件代码，均无代码阻断；其结论不替代性能和视觉验证。ESLint前四文件0error、历史FabMenu warning 17→15，无新增。
- 两次生产build均成功；最终六文件build为`optimized-v2-build.log`。完整`npm run typecheck`退出0，见`typecheck.log`。

## 最终六文件、卡图就绪后的性能对照

正式取数前等待可见CardSprite的真实图片加载完成，以及攻击阶段的实际UI与两次RAF；固定各两次预热、三次计量。CPU6按候选→原顺序，常速按原→候选顺序。以下均为真实生产包，最终候选为`optimized-v2-build`。

| 跑次 | Script总ms 原→候选 | 样式总ms 原→候选 | Layout总ms 原→候选 | P95帧时中位ms 原→候选 | 最长输入事件ms 原→候选 |
| --- | --- | --- | --- | --- | --- |
| ready-cpu6-warm-reverse | 5115.854→4437.267 | 1532.074→1515.695 | 103.879→108.052 | 333.2→283.3 | 736→608 |
| ready-native-warm | 625.839→616.140 | 322.893→333.585 | 17.269→15.665 | 33.4→33.4 | 72→80 |

在该CPU6代表态中脚本耗时约降低13.3%，P95帧时约降低15.0%，仍有长帧；常速P95持平，输入指标没有稳定改善。三次计量不足以推断所有设备或整局收益。自动化动作总时长包含轮询等待，常速715→1190ms不能当作玩家操作延迟结论。最终数据分别见上述两个跑次的`comparison.json`，每轮同游标伤害均为2、目标仍在场，且无本轮浏览器错误。

常速候选还出现一次350ms最大帧，因此P95持平也不能证明常速绝无回归。独立最终只读复核确认百分比与结论边界可释放；媒体由主控实际查看，不冒充reviewer看过媒体。

`settled-*`、`final-*`等较早跑次缺少后续增加的卡图或实际阶段就绪条件，只保留为诊断，不能替代最终表格，也不删除表现较差的数据。

## 真实交互与表现核对

两个独立链分别验收，不拼接成同一局连续记录：

1. `ready-visual-controls`：主控实际查看两版完整攻击前/后PNG与原始过程帧；卡图完整，攻击骰子、命中提示与自然结果层收口均保留，随后真实点击推进到魔力阶段。原生CDP帧编码GIF为原版4780ms/候选4840ms，与原始时间4776.793/4843.425ms匹配；仅省略GIF时间精度无法表示的零时长帧，原始JSON全部保留。通过范围为该近战动作的表现和节奏，不要求随机物理骰子逐像素一致，不覆盖远程或全部效果。
2. `stable-visual-controls`：1项真实入口E2E通过；日志经实际攻击由0条增加到3条，主控查看双方字体、透明度和图片就绪后的日志全图。真实输入未发送草稿后清空，菜单实际拖动左60/上24px；横向800×360→960×432及纵向360×800后菜单仍可见，物理按钮约44px、保存百分比与根scale前后相符。主控查看两版拖动、缩放、纵向全图，无新增裁切或菜单位置回归。它是桌面触控模拟的CSS视口变化，不是Android实机旋转或输入法验收。

第二链的原版动态采集出现原生时间戳倒序，编码器明确拒绝；该链的动态媒体不纳入通过证据，未重排或加速源帧。动态保留结论仅使用第一链已校验的完整前后记录。早先`final-visual-controls`卡图未就绪、早期日志截图仍处于入场透明度/图标加载过程，均作为诊断保留，不作为最终图片通过依据。范围与文件清单见`temp/summonerwars-performance-20261224/visual-preservation-verdict.json`。

性能优化阶段未将原手机整页冻结标为已解决；后续用户明确要求结束历史记录后，已按closed写回具体原因，见[历史反馈收尾](feedback-closeout/user-requested-close-20261224.md)。本报告的限定性能结果保持不变。

## 提交与发布

Sol已提交并正常推送`39a50c29938fc36bfb5770094d30c80f4d4c69cc`，仅上述6个源码文件，+155/-107；远端main同SHA、ahead/behind=0/0。暂存ESLint及完整tsc、原生pre-push全部增量门禁通过，包含生产构建、i18n、移动横屏完整召唤→移动→建造→攻击→弃牌E2E 1/1与共享8文件26/26；单游戏更新日志预检通过。发布日志为`temp/sol-sw-perf-*-20261224.log`，私有原始反馈、性能和媒体资料不进入提交。

自动Docker [51554108438](https://github.com/zhuanggenhua/BoardGame/actions/runs/51554108438)和正式直传 [51554175619](https://github.com/zhuanggenhua/BoardGame/actions/runs/51554175619)均completed/success。生产game-server Created=`2026-12-24T09:24:00.892269366Z`、web Created=`2026-12-24T09:24:00.916260761Z`；两者revision均为完整39a50c299，实际image ID与生产latest一致，running、0重启，外部/health=200、ok。网页更新日志已按gameId=summonerwars、标题和正文精确回读，版本0.6.50、publishedAt=`2026-12-24T09:25:24.122Z`。

Android stable [51555134233](https://github.com/zhuanggenhua/BoardGame/actions/runs/51555134233)已completed/success。公开正式主地址及备用清单均回读`displayVersion=804`、`sourceRef=39a50c29938fc36bfb5770094d30c80f4d4c69cc`；包版本`6.0.0-ota-2026-12-24T09-26-52-230Z`，publishedAt=`2026-12-24T09:27:40.485Z`，size=14,828,323。实际bundle HEAD=200、Content-Length=14,828,323，与清单一致，notes与网页公开标题正文相同。不声称实际手机已安装该包。

最终核验字段保存在`temp/sol-sw-perf-final-verification-20261224.json`，主控实际读取并核对SHA、三个workflow终态、两运行容器revision/实际创建时间、网页记录、OTA主备用清单及包HEAD。发布初期曾有803/804缓存读数差异，最终09:29:40 GMT未加查询参数的正式地址均为804。镜像metadata采用固定构建Created，不将它误当上线时间；实际切换时间以容器Created/StartedAt为据。剩余跟踪标记仅历史`fgoSequence.ts`换行表面M，`git diff`无实际内容，未纳入本轮提交；其他无关未追踪资料保持原状。
