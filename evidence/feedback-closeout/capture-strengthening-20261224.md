# 反馈现场采集继续修复

> 后续收尾：此前保留的4条历史open已依用户明确决定关闭，原故障未定位的边界和各项关闭原因完整保留；见[本轮关闭及采集重验](user-requested-close-20261224.md)。本记录中的开放状态描述是当时调查阶段事实。

本轮目标：继续还原五条尚未定位的玩家反馈，并修复已经直接证实的数据丢失。用户已授权提交部署；Sol负责此前批次审查发布，主控负责本记录的新采集修改。私人原反馈、房间标识和回放仅留本地临时区。

问题对象与真相源：现有FeedbackModal/clientAutoReport→diagnosticPacket→API投影/持久化，以及正式GameTransportServer反馈采集→管理员privateReplay。目标环境为当前源码、本地正式房间及反馈API；验收以实际提交后读回的字段、原命令前后态和提交时权威态均被保存为准，不以构造器返回成功代替。

已确认的丢失：命中历史命令后仅保存该次旧命令边界，漏掉后续权威状态与房间运行信息；性能采样主动丢弃大于等于10秒的帧间隔，且API只保留长任务汇总，丢弃可对时的样本；错误栈仅保留首个公开构建位置，不能还原多层调用关系。

共享边界：在线真人/客户端自动异常共用私密附件，自动服务端反馈继续原合同；性能与错误位置被所有游戏手动/自动反馈和后台读取消费。保持原匿名/过期token提交、状态附带开关、公开字段白名单和管理员私密附件边界。新增字段只在现有owner扩展；不新增并行日志系统，不改变游戏规则或AI推进行为。

保护方式：先在现有权威采集合同复现旧命令0→1、观察状态2的数据丢失，前台15秒冻结和后台暂停分开；错误与性能通过API真实持久化/再投影复核。缺失采集必须留下明确失败标志，不能把安全摘要或邻近修复称为原故障已重现。五条旧反馈不因采集能力增强而自动结案。

## 已修复的采集链

- 原命令前态/后态继续保存；另以独立`observation`保存报告时权威态、版本、随机游标，以及规范化席位类型、连接数量、最近广播版本、命令队列/执行状态和AI恢复记录。完整状态只进管理员附件，公开诊断仍只含安全摘要；不保存凭证和socket标识。
- 前台15秒、60秒帧冻结均保留；长任务按结束时间与30秒窗口重叠判断，避免恢复瞬间丢弃刚结束的大任务。后台暂停重置帧边界。
- 支持Long Animation Frames的浏览器记录最长帧中的脚本公开构建指纹、字符位置和耗时；最多8帧、每帧3个脚本。无支持明确`supported:false`，不生成假归因。原始URL、函数名和任意额外字段均不进入反馈。
- 玩家打开反馈时即保留性能和操作摘要，填写超过采样窗口后仍保留原故障线索；公开API的DTO、写入投影、读回投影、后台列表和两个复制入口都保留对时数据。
- 错误调用链保留最多8个正式站点构建指纹与行列，保留既有单位置字段；不保存原始异常消息、查询URL或原始堆栈。
- DOM资源失败和AssetLoader/CardPreview离屏预加载失败走同一采集owner，只保留正式构建/官方卡图静态路径。浏览器未提供性能条目时保留基础失败信息，不额外轮询图片、抓取页面或编码截图。公开提交DTO以前直接丢弃failedAsset，本轮已接通。
- 扩审发现CSS诊断路径被后加的stale判断提前过滤。最后正常锚点是`0348ee7c4`的父版本，既有五个CSS投递测试和实际资源诊断分支已存在；该提交给stale判断新增CSS后阻断了原分支。本轮只恢复正式CSS资源诊断，不改既有ChunkLoadError过滤或自动刷新逻辑。

## 已执行验证

- `temp/feedback-capture-continuation-red-20261224.log`：3个原丢失反例失败；`temp/feedback-capture-continuation-final-20261224.log`：22/22通过。
- `temp/feedback-longtask-overlap-red-20261224.log`与`temp/feedback-loaf-capture-red-20261224.log`分别证明超窗口长任务和脚本归因的原缺口。`temp/feedback-client-capture-final-r2-20261224.log`：6文件57/57通过，含CSS诊断、原ChunkLoadError过滤、投递重试和保留原性能/操作。
- `temp/feedback-api-attribution-final-20261224.log`：8/8，通过真实ValidationPipe、Service存储入参和回读投影验证多帧位置、长任务/长帧、静态资源字段与恶意额外字段拒绝；其存储为窄替身，不能冒充Mongo实存证据。
- `temp/feedback-assets-capture-final-20261224.log`：AssetLoader、CardPreview和资源/性能采集52/52，保留原格式回退、缓存与超时行为。
- `temp/feedback-modal-incident-final-20261224.log`：27/27，含匿名反馈、附带状态开关和原窗口数据保留。
- `temp/feedback-authoritative-persistence-e2e-final-20261224.log`：隔离双人真实房间、真实API与专用Mongo **1/1通过**。手动提交和首次自动异常均实际保存管理员私密附件；在POST暂停期间让对局前进后，冻结附件不被后续状态覆盖；原命令边界和报告时权威态可分别读回。向浏览器注入一次150ms有界主线程阻塞，由真实PerformanceObserver产生长帧并读回Mongo。模拟异常使用两条固定公开构建位置，仅证明安全采集和持久化，不能冒充真实历史堆栈。trace/video关闭，私密附件只在测试进程与隔离测试库内消费，未导出。
- `temp/feedback-capture-typecheck-final-20261224.log`：完整typecheck exit0。

已知旧测试边界：最早后台复制整文件跑次`temp/feedback-copy-evidence-red-20261224.log`中，两个旧派系原始快照断言已在本轮之前与安全摘要投影不符；本轮未把公开投影改回原始core，也未删除该旧合同。新证据复制保护单独归属`FeedbackHelpers.capture-evidence.test.ts`，`temp/feedback-copy-evidence-green-20261224.log` 2/2通过。该历史失败不计入本轮通过数。

Long Animation Frames来源：[Chrome官方说明](https://developer.chrome.com/docs/web-platform/long-animation-frames)、[MDN脚本位置说明](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceScriptTiming/sourceCharPosition)。字符位置是脚本入口，不能据此断言已找到耗时子函数；跨源iframe/worker等无脚本归因的场景仍保留浏览器能力边界。

## 旧现场继续调查

原五条记录的真实原文、原设备和旧包证据仍保留在本地全量复审报告与临时材料，不进入公共仓库。新一轮在原冰霜法师1920×919视口做三次合法前态重注入后实际攻击；卡顿场景在800×360、DPR3/触控与CPU6倍降速做同样重复消费，并保存CPU采样与生产采集器输出。该方式是明确的模拟压力/生命周期诊断，不是原手机，也不是一局无注入的自然多回合。

结果和五条状态回读在本轮最后补齐；采集改进不会填造已经丢失的历史数据。

## 续查结果与补回的旧档

1. 冰霜法师：原1920×919视口，原撤回点进入攻击后，三个合法前态重注入分别完成真实攻击、骰子显示与关闭，未发生页面异常。`temp/feedback-original-stress-continuation-r2-20261224.log`中该条通过；CPU采样与每次摘要保留在`continued-probes/69db182809efdb7249bd536d/`。它是重复生命周期诊断，不是自然连续三回合，也没有重现原“游戏加载失败”。
2. 手机卡顿：800×360 CSS像素、DPR3、触控和CPU6倍降速，完整特效分支，三次实际攻击后均点击阶段按钮推进到魔力。`temp/feedback-original-continuation-final-20261224.log`中该条通过，`continued-probes/6a536b497c3e610056ff623f/`保存CPU剖析与三次生产采集器输出。压力下P95帧时约1183/967/983ms，最大约1583/1450/1450ms，并不能称性能良好；采样主要耗时含开发模式jsxDEV及测试截图，不能当原Realme生产客户端热点。本轮没有降低特效或把未冻结当作原问题修复。
3. 黑牌截图：原规则快照、1528×828原视口进入当前正式在线AI房，AI结束原回合并交还真人；棋盘实际使用的Trickster/Necromancer卡图与御主图四个资源均可解码。`temp/feedback-black-cards-continuation-final-20261224.log` 1/1，`continued-probes/6acb638ebf10328b672343e1/ai-summary.json`与整图保存当前消费事实。本次没有观察到原AI单位新的攻击事件，因此只证明合法回合推进，不冒充攻击分支或历史黑图根因。

诊断失败原样保留：最初临时脚本CRLF拼接导致语法失败，修正脚本后再跑；手机前两次在截图之后等待已经按原2500ms计时自动消失的骰子层，属于过时采样步骤，未改产品计时；随后真实阶段点击被仅开发环境的debug-toggle遮挡，已用项目既有`__BG_HIDE_DEBUG_PANEL__`取证开关移除该开发挂件，保持正式完整特效与所有游戏UI，不做force click或隐藏业务遮罩。黑牌首次用错误的内部缓存键判断解码失败，改为读取当前实际棋盘所用URL后验证解码；其后错误继承牧师用例“必须发生攻击”断言，已按这条未限定攻击的截图反馈，改验真实回合递增与交还真人，单独记录无攻击事实。最终公开结论只使用实际对应的合法消费结果，所有失败日志仍留本地。

原房间补查：五个原matchId均已不在Mongo matches；以每个已确认原matchId/gameId定向检查completed/pending归档，4条无文件，释放一张记录找到同局约24MB、413条命令的completed归档。服务器上逐行读取并校验身份，仅输出安全计数/公开棋盘匹配，不下载完整前后状态、命令payload或隐藏信息。`continued-source-supplements.json`记录源检查，`spores-archive-inspection.json`记录公开语义摘要。

### 等待镜像直传期间补做生产构建卡顿诊断

此前开发模式`jsxDEV`和采样期间截图影响不能充当生产热点。新增私有诊断复用现有原手机反馈合法前态，在本地测试路由提供正常push已生成的`dist/index.html`及JS/CSS，实际入口`/assets/index-B4NlZDwK.js`，保持正式在线房间、完整特效、800×360/DPR3/触控/CPU6倍降速；采样期间不截图，不修改生产源码、不隐藏业务UI。两跑均各完成三次真实攻击并继续魔力阶段，CPU采样`jsxDEV`均为0。

- 第一跑`temp/feedback-production-mobile-probe-20261224.log` 1/1，23.7秒；附着管理器shared runtime的全新独立房间，结束未停止共享服务。P95约517/450/400ms，最大约900/550/533ms；证据`production-probes/6a536b497c3e610056ff623f/production-summary.json`。
- 第二跑显式指定isolated runtime 7273/20100/21100，`temp/feedback-production-mobile-probe-r2-20261224.log` 1/1，22.0秒，结束仅由owner退出该runtime。P95约533/383/317ms，最大约600/417/367ms；证据`production-probes-r2/6a536b497c3e610056ff623f/production-summary.json`，原始CPU剖析留同目录。新增原生LoAF观测中最长598ms、blocking约534ms；React构建脚本`vendor-react-BymvhX_Y.js`字符位置184070累计502ms，其中浏览器归因强制布局143ms。CPU自耗时另见`measureScroll/getPropertyValue`及特效/翻译/React调用。这是当前模拟压力的定位线索，不能用调度入口代替调用链根因。

当前压力下仍有明显长帧，不能宣称流畅或原手机冻结已修复。两跑均非原Realme硬件、非原WebView、非自然连续多回合；记录包含测试驱动和前态重注入成本。正式反馈本批保存脚本公开构建位置和耗时、帧阶段与长任务；上述精确强制布局子耗时与完整CPU调用链属于本地额外剖析，未冒称已纳入正式字段。原手机记录保持open，19条源状态未因新诊断改变。

两份临时E2E已移入`diagnostics/continuation/feedback-mobile-production-r1.e2e.ts.txt`及`feedback-mobile-production-r2.e2e.ts.txt`，生成器/执行器与所有CPU、截图均留本地，不进入公共仓库。最终截图实际核看为魔力阶段、棋盘与卡图正常，仅证明本次操作终态。

补充诊断经独立reviewer只读核对通过：生产dist路由、CPU6倍与三次实际攻击推进以及598/502/143ms、字符位置均有原始记录；未把本地额外剖析冒充正式字段或原Realme根因/修复。该审查没有重新运行测试，执行证据仍来自上述两份日志。

### “释放菌子的技能错误 只能召唤出一个单位”已补齐直接依据

该反馈先因只有事后快照而恢复开放，此后补查旧档得到原始施放前后链：05:46:10→05:47:05，权威归档176/177/178条、state259→262，施放前弃牌只有1张菌袍疫病体且有3个合法空位；施放后弃牌中的该牌入场，所有单位的实例、位置及伤害与反馈棋盘完全匹配。原卡逐字为：“從你的棄牌堆中拿取至多兩張疫病體單位，放置到你的召喚師相鄰的區格。”因此此次召1合法。补充同局375→377条弃牌3→1、场上疫病体2→4，确有一次自然施放召2。

经独立reviewer核对，已将该条按规则合法`open → closed`，没有修改产品让其凭空多产生1张。2026-12-24T06:21:37.311Z再次独立回读19条真实Mongo与本地镜像，状态、解决/关闭理由逐ID一致：**13 resolved、2 closed、4 open、0 in_progress**。证据`continued-writeback.json`、`continued-source-readback.json`、`continued-summary.json`；保留了此前开放与本次补证的顺序。

## 收口前保护与最终验证

独立审查还拦到匿名SYSTEM摘要会公开新采集的官方卡图路径，从而可能泄露本次加载的私有对象。最小补丁只在既有匿名投影入口移除此项`failedAsset`，构建CSS/JS诊断和授权管理员/所有者精确原值保留，存储未被读取投影修改。红例`temp/feedback-anonymous-asset-red-20261224.log`、绿例`temp/feedback-anonymous-asset-green-20261224.log` **9/9**。`temp/feedback-authoritative-privacy-e2e-final-20261224.log` **1/1**，真实隔离Mongo保留卡图canary原值、匿名详情不含canary及私密附件。

最新集中客户端/引擎/资源/填写/复制回归`temp/feedback-strengthening-final-suite-20261224.log` **11文件143/143**；7文件测试结构guard通过，差异无空白错误。发布前独立review最终放行，隐私补丁随后另行放行。正式Git钩子和发布结果由Sol执行并在本轮结束前回读；完整门禁发现的既有候选标记测试夹具漂移独立记录，不以本地聚焦通过覆盖全部门禁。

### 完整发布门禁发现的旧测试漂移

`onlineAiWatchdogResolvedState.test.ts`仍手写不含游戏决策后缀的旧候选键，但正式候选已经包含DiceThrone回合指纹。Sol核对候选生成器、测试和游戏配置在首批线上版本已如此；最小修正从正式候选入口取得输入，仍验证同状态未解决、跨阶段旧事件已解决，原false/true判定保留。聚焦13/13，续跑同一正式门禁也通过。独立提交`252e13a4148a2bf06b1e0dd8367b6241bd04ad37`，标题“修正在线 AI 卡住判定的测试夹具”；未修改生产AI判定。

`transportFeedbackReporter.test.ts`仍期待派系选择的原玩家列表，但既有匿名安全投影仅输出`active/pendingCount/selectedCount`。正式owner与测试均源自`4d84f91568`，本轮采集修改不触及这两处。最小修正精确验证三字段及数量，并保留阻塞、私密canary、指纹与私密回放检查，不为测试把原玩家列表重新公开。最终提交及全量结果以Sol完成后的记录为准。

续跑正式门禁`temp/sol-feedback-push-gate-continue2-20261224.log`已完成共享核心122/122逐文件范围并报告“全部增量校验完成”，按同范围步骤缓存接续原跑次，不伪称所有步骤均重复执行。隐私补丁后的完整API重新实跑`temp/sol-feedback-privacy-api-full-20261224.log`，33文件251/251。匿名专项8/8，三字段精确对象检查也排除`pendingPlayerIds/selectedPlayerIds`。独立reviewer只读核对上述两项测试差异通过；其审查没有重新跑测试，测试证据来自正式门禁和聚焦日志。

## 提交与发布记录

Sol负责Git索引与正式发布；下列原始反馈/诊断材料留本地，没有随提交进入公共仓库。

| 提交 | 标题 | 正文要点 |
| --- | --- | --- |
| `1aaeefa3398ef31fc42ad9283981c6730aa73fff` | 修正 Fate 对局交互、莫古事件结算与多游戏牌桌体验 | Fate预览、演出、自动幸运；莫古命令额外攻击后消灭及释放菌袍0–2；法师配置词条和动作；牌桌与窄屏交互，配套规格/翻译/测试。 |
| `133eb9867bfeec312517994c83783eb8f7dc786e` | 修正莫古交互测试入口与 Fate 演出文案 | 测试改用共享提示接口并保留原合同；补全演出关闭翻译与中文图形故障提示。 |
| `1ecc261e87262ddd4d8709955b94a7f907f30f8c` | 完善反馈现场采集、存储回读与隐私投影 | 报告时权威态和运行状态；冻结故障窗口、长任务/长帧、脚本与资源线索；写入/读回/复制统一投影与真实持久化回归。 |
| `35e681c052882a9241666b860922ca10854a0fe6` | 限制匿名反馈摘要中的对象资源信息 | 匿名系统摘要不公开关联隐藏对象的官方卡图路径；授权精确记录与安全构建线索保留，验证匿名/管理员/存储边界。 |
| `252e13a4148a2bf06b1e0dd8367b6241bd04ad37` | 修正在线 AI 卡住判定的测试夹具 | 从正式候选入口取得真实回合指纹，保留同状态未解决、跨阶段旧事件已解决断言，不改生产AI。 |
| `a82bfd6c8d75f4558b2da78d916bbc379f689798` | 校准七大恨反馈安全摘要回归断言 | 精确验证活动状态/待选数/已选数，排除玩家标识；阻塞诊断、私密过滤和回放检查保留。 |

首批最终`133eb9867bfeec312517994c83783eb8f7dc786e`已推送并上线。Docker workflow [51521651673](https://github.com/zhuanggenhua/BoardGame/actions/runs/51521651673) success，web/game运行镜像修订均为133eb，容器创建于2026-12-24T05:58:34Z；更新日志已实际读回。Android stable OTA workflow [51522594201](https://github.com/zhuanggenhua/BoardGame/actions/runs/51522594201) success，manifest版本802、sourceRef为完整133eb，publishedAt为2026-12-24T06:02:56.254Z。

反馈采集批最终HEAD为`a82bfd6c8d75f4558b2da78d916bbc379f689798`，四个提交均通过正常提交钩子，完整TypeScript通过。正常push门禁`temp/sol-feedback-push-final-20261224.log`全部通过，远端main完整SHA已独立读回一致。正式包装启动Docker workflow [51531265403](https://github.com/zhuanggenhua/BoardGame/actions/runs/51531265403)，headSha精确一致；同SHA自动Docker另为51531243989。

07:00:32Z核对两个镜像构建完成，处于`Stream images to production host`。07:05:18→07:05:55Z服务端临时registry游戏服上传由2924KiB增长至3468KiB，实际有字节进展，但容器此时仍是首批133eb，不能称本批已上线。原包装轮询因GitHub API TLS handshake timeout退出，原CI任务仍运行；Sol按`ResumeCiRunId`续查同一任务，不重复触发部署。最终服务器与OTA发布结果待正式包装流程完成后另行回读，不能以本地提交、远端push或上述首批上线替代。

### 反馈采集批服务器已上线

原直传workflow [51531265403](https://github.com/zhuanggenhua/BoardGame/actions/runs/51531265403)最终completed/success，直传步骤success；同SHA自动镜像workflow51531243989也已success。未切换部署路线、未重复发起服务器更新。

- game-server容器创建时间`2026-12-24T07:21:38.999684468Z`，运行镜像ID`sha256:643462b3988de0340c6d14f9bfe8bc718abf83b77d8f15455b86953f1d6d151b`。
- web容器创建时间`2026-12-24T07:21:39.020971912Z`，运行镜像ID`sha256:3f78c1e038ad7775adcd3e4def4d1f562d3d203b2449a15941580af8fc8e5a71`。
- 两个运行容器与镜像revision均精确为`a82bfd6c8d75f4558b2da78d916bbc379f689798`，running、重启0。启动首秒外网曾短暂502，07:22:23Z外部`/health`和主机`/health`均200，API公开路由200。健康仅证明可用，版本结论另由上述实际镜像与创建时间证明。
- Android stable OTA已由同一正式包装流程完成，最终结果见下列独立回读；服务器上线与手机发布分别核实。

07:23:00.220Z主控又从生产Mongo按原19个ID只读回查，保留源端外部游戏排除条件；真实源与既有镜像的status/resolvedMethod/closedReason以及本地19条状态均一致：13 resolved、2 closed、4 open。`delivery-source-readback.json`和`delivery-summary.json`保存该次独立结果；没有再写远端或改镜像。新生产构建剖析没有改变旧故障的状态。

### 反馈采集批OTA与交付最终回读

Sol正式包装流程exit0。Android stable OTA workflow [51535282098](https://github.com/zhuanggenhua/BoardGame/actions/runs/51535282098)最终completed/success，`publish-ota`和`Publish Android OTA bundle`步骤均success，run.headSha为完整a82bfd6c。公开[stable清单](https://assets.easyboardgame.top/official/app-updates/android/stable/latest.json)实际读回：

- channel=`stable`，displayVersion=`803`，内部version=`6.0.0-ota-2026-12-24T07-24-46-308Z`。
- sourceRef=`a82bfd6c8d75f4558b2da78d916bbc379f689798`，publishedAt=`2026-12-24T07:25:20.970Z`，size=`14,828,088`字节，notes空。平台采集本批没有冒用游戏ID发更新日志。
- 对清单原始bundle URL只做HEAD返回HTTP200，Content-Length=`14,828,088`与manifest.size一致；未下载解包。该检查证明包可达及长度，不代表已在终端安装。
- 07:27:53Z再次核对两运行容器revision同完整SHA、running/重启0，外部和主机health200、API公开路由200；远端main完整SHA再次一致。
- HEAD与origin/main领先/落后0/0，staged0、实际tracked内容diff0。Git仍标记`fgoSequence.ts`为M，仅为LF/CRLF，标准化内容hash与HEAD同为`aaa88f96e7723e9b1d044a4748a58f6351a17d9d`，保留原文件不做强制覆盖。原有媒体、模型、历史诊断和本轮私有证据保留本地。

发布metadata索引为`release-summary.json`。上述证明服务器已运行本批代码、同源Android OTA已发布；没有手机实机安装/更新后体验验收，不把发布成功扩大成所有原故障已修复。最终四条历史反馈仍开放。
