# Fate AI 第二轮验收

2026-12-29。目标是提高专家上限、区分四档，并在 4–7 人房验证。对照为[第一轮策略](ai-search-20261229.md)，即本轮工作开始时的本地代码。第一轮已包含共享多步搜索。本轮未改胜负规则、初始资源、玩家视野或其他游戏的难度档案。

## 结论

本轮共完成 487 局策略对照和 393 局复验。三人局各派一名高档对两名低一档，最终普通、困难、专家分别赢 27、28、29 局，每组 60 局。第一轮对应为 23、29、25 局。专家相较上一版有提升信号，困难对普通的差距没有扩大。四到七人联机房均结算成功，混合桌仍会出现较低档位的每席胜率更高。详见[最终版本换座](#最终版本换座)。

## 策略对照

这部分记录分档策略完成后的整局结果。随后又调整了紧预算时的搜索顺序，并将普通档切到按候选数量评分。后两次改动的复验分别列在后文。

### 三人相邻档位及上一版专家

每组三人按同个种子轮换三个座位。另两席使用同一策略。等强参照为 33.3%。`fate-ladder` 使用前次相同的 20 组种子。最后一行为独立前缀 `fate-upgrade`，只更换两个对手的策略，使用同一正式结算、随机源和可见状态。

| 挑战档 | 另两席 | 第一轮 | 本轮 | 胜率 | 进决赛 | 决策 P95 |
| --- | --- | --- | --- | --- | --- | --- |
| 普通 | 简单 | 23/60 | 27/60 | 45.0% | 47 | 3.0 ms |
| 困难 | 普通 | 29/60 | 27/60 | 45.0% | 51 | 40.6 ms |
| 专家 | 困难 | 25/60 | 28/60 | 46.7% | 48 | 80.5 ms |
| 专家 | 上一版专家 | — | 28/60 | 46.7% | 47 | 80.4 ms |

上轮的 TypeScript 策略文件尚未独立提交。开工时保留了内存快照。对照在 Node 进程内加载该快照的 ai、aiEvaluation、aiForecast，并将非挑战席的策略与难度一起改为上一版专家，实际共调用 9,747 次。命令行的 normal 参数本身只对应当前普通档。下列各组三个数字依次为专家坐 0、1、2 席时的赢家，按种子 0–19 排列。当前脚本可复测现行档位，无法单凭仓库 HEAD 复建本次未提交的旧专家快照。

```text
112 011 011 011 112 220 111 111 012 111 100 222 010 222 202 212 212 000 201 011
```

### 专家对全桌困难

`fate-table` 每种人数使用 4 组种子，换遍每个座位。记录开工基线和本轮策略，困难也调整了令咒估值，因此该表描述实战档差。独立检验专家自身提升见上表最后一行。

| 人数 | 等强参照 | 开工时专家胜局 | 本轮专家胜局 | 胜率 | 本轮进入决赛 | 最长单局步数 | 决策 P95 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4 | 25.0% | 5/16 | 6/16 | 37.5% | 10 | 318 | 46.3 ms |
| 5 | 20.0% | 6/20 | 5/20 | 25.0% | 12 | 391 | 56.7 ms |
| 6 | 16.7% | 6/24 | 8/24 | 33.3% | 13 | 457 | 80.8 ms |
| 7 | 14.3% | 1/28 | 6/28 | 21.4% | 9 | 525 | 81.2 ms |

### 四档混合桌

同一组四种策略轮换全部座位。按实际席次记录“赢局数 / 参赛席次”，解决多人桌同一档位坐了不止一席的问题。使用新前缀 `fate-mixed`。

| 人数 | 局数 | 简单 | 普通 | 困难 | 专家 |
| --- | --- | --- | --- | --- | --- |
| 4 | 64 | 7/64 | 8/64 | 23/64 | 26/64 |
| 5 | 30 | 1/30 | 4/60 | 10/30 | 15/30 |
| 6 | 30 | 2/30 | 3/60 | 15/60 | 10/30 |
| 7 | 35 | 2/70 | 2/70 | 20/70 | 11/35 |

以上 487 局为本轮策略对照（240 局三人、88 局多人全困难、159 局混合），均完成、均有赢家。测试早期的失败版本及调参试打不计入。初次尝试普通档也预判部署，改变了 6 条既有联网自然对局的技能链，已恢复普通档原有部署。只放大简单的随机幅度时，普通对简单仅赢 19/60，最终保留原幅度，按即时战力、实际费用和已获战果区分简单，普通仍考虑后续移动、骑乘和收官投入。

相邻三组本轮都超过等强线，困难对普通低于此前样本。多人桌五人全困难的专家胜局从 6 降到 5。混合桌六人时简单略高于普通，七人时持平。每组种子会重复使用，胜局不能看成独立样本。结果不证明任意人数、角色、手牌都有严格排序，也不能推断真人胜率。

## 决策与边界

- 工房拿魔后按正式移动路径、费用和占位预演下一落点。五人第八天反例中，原策略部署深山町，10 分出局。新专家经工房到侦察，12 分并列第四，实际进入第九天。
- 专家对每位对手分层取样，错开各席的强弱次序。持牌假设只使用可见牌数、公开身份和公开牌库。每条候选共用同一批样本。仍是三层近似，同桌超过三名对手会重复部分偏移。
- 已经公开的无费用、无选项战斗效果通过正式校验和结算预演。风王结界明置时，专家会选择两张迅捷，避开力量归零，实际得到 7 分。不模拟尚未公开的对手技能。
- 第 8–10 天沿用正式淘汰名额、同分与士郎首次保护，保护触发后不把旧魔力留给末日。场上人数多、晋级线吃紧时更愿意争分，局面安全时保留最后一枚令咒和收官好牌。
- 统计时间从创建席位可见状态开始，含合法候选、策略选择和动作反查，不含网络与展示延时，只统计挑战席有多个选择的决策。本阶段最高实测 178.7 ms。40/80 ms 是困难/专家搜索的协作式时间预算，枚举成本、单个投影和主机调度可能使总用时更长。极端大手牌仍可能触发上一轮所述长尾。

## 计算预算与复验

### 困难和专家的强制续招

高负载下，宽搜可能没能算完一整层，错失末日先补魔再出宝具、转到侦察区后仍须出牌等路线。保留困难 40 ms、专家 80 ms 的搜索预算，优先试走一条需要继续行动的合法路线，完整宽搜仍按原深度和宽度展开。只提交首步，收到新状态再算。优先比较最多 32 个出牌组合，完整候选仍供宽搜。生成下一层候选后先检查时限，避免超时后再遍历大手牌。

伪时钟覆盖了完整路线胜出、超时或未完成的路线不得覆盖已有得分，以及枚举时已超时不再运行优先评分。使用新前缀 `fate-confirm`，一名专家对其余全部困难，三人跑 5 组，四至七人各 2 组，59 局全部完成且有赢家。

| 人数 | 专家胜局 | 进入决赛 | 最长单局步数 | 决策 P95 |
| --- | --- | --- | --- | --- |
| 3 | 8/15 | 12 | 283 | 86.3 ms |
| 4 | 5/8 | 5 | 343 | 86.8 ms |
| 5 | 3/10 | 5 | 404 | 86.3 ms |
| 6 | 4/12 | 7 | 490 | 85.1 ms |
| 7 | 3/14 | 8 | 515 | 87.1 ms |

### 简单和普通的可复现性

普通档此前按 18 ms 截断首层。模拟评分之间发生 25 ms 调度停顿时，第十天同一局面的选择从带风王结界的出牌变成了水银剑。真实联网的技能链与教程多次规划也发生了分歧。现将静态评分与多步推演分开。简单、普通在相同输入下固定比较最多 256 个合法首步，评分无效也计入限额。普通的末日补魔等专项预演可能在单个首步里再比较多种出牌，256 只限制首层。困难、专家的时间截断仍生效，仍可能受机器负载影响。

教程以前在查找候选时反复发起决策，不同截断点可能导致所有候选都匹配不到。现每步只决策一次，并从该次可选集合反查动作。没有改教学内容或指定新牌序。

### 最终版本换座

重新用 `fate-ladder` 的同一批种子复验三人相邻档。每行是一个挑战席对两个低一档的对手。回放使用现行时限，均以这次结果为准。

| 挑战档 | 对手 | 胜局 | 胜率 | 进入决赛 | 决策 P95 | 最慢 |
| --- | --- | --- | --- | --- | --- | --- |
| 普通 | 简单 | 27/60 | 45.0% | 47 | 8.4 ms | 44.8 ms |
| 困难 | 普通 | 28/60 | 46.7% | 52 | 42.3 ms | 227.5 ms |
| 专家 | 困难 | 29/60 | 48.3% | 46 | 82.0 ms | 104.8 ms |

再用 `fate-lower` 每种人数各 5 组轮座，单独比较一名普通对其余全简单。额外用 `fate-confirm-mixed` 每种人数各 2 组复验四档混合桌，阵容与前文一致。后四列的分母按该难度实际参赛席次计算。

| 人数 | 普通对全简单 | 等强参照 | 混桌简单 | 混桌普通 | 混桌困难 | 混桌专家 |
| --- | --- | --- | --- | --- | --- | --- |
| 4 | 6/20（30.0%） | 25.0% | 2/8 | 3/8 | 2/8 | 1/8 |
| 5 | 11/25（44.0%） | 20.0% | 0/10 | 2/20 | 3/10 | 5/10 |
| 6 | 14/30（46.7%） | 16.7% | 0/12 | 2/24 | 7/24 | 3/12 |
| 7 | 10/35（28.6%） | 14.3% | 0/28 | 2/28 | 6/28 | 6/14 |

普通在四种人数的单档对照中均高于等强参照。在混桌小样本中，四人专家只赢 1/8，六人困难的每席胜率也高于专家。座次、身份、对手构成和搜索时限都会影响结果。两批混合桌一起看仍有交叉，不能宣称分档在每种人数下都稳定严格递增。

最终三组相邻档 180 局，普通对全简单 110 局，四档混桌 44 局，加上前文相同困难和专家策略的 59 局，共 393 局。各局均有最终赢家，未发生非法命令、无合法决策或超步数。先前 487 局和本次复验有重复种子，不合并计算胜率。

## 接入与回归

- 本机正式 Socket.IO 游戏服务分别从 4、5、6、7 人房建房分配身份开始。1 号席为服务端专家，其余 AI 为困难。0 号席由测试客户端通过真人入口提交合法指令。四局都检查了每席出牌记录、第 11 天 `complete`、游戏结束标记和所有席位成绩。这里只验证联机流程，未测真人胜率、公网延迟或重新录制浏览器对局。
- 定向 Vitest 26 文件、285 项通过，包含共享搜索、Fate 战术、联机、教程、跨游戏代表回归和本地 AI 调度。全仓 `npm run typecheck` 通过，含测试脚本的定向 TypeScript 24 个文件无诊断，ESLint 12 个文件无错误或警告，测试结构检查 10 个文件通过。OpenSpec 严格验证、spec:lint 和 git diff --check 通过。

## 验收复现

项目根目录执行。每个前缀从种子 0 开始。只在本次进程使用项目盘的临时目录。命令会运行当前工作区策略。未提交的历史专家快照不在这些命令中。

```powershell
$env:TEMP = (Resolve-Path -LiteralPath './temp').Path
$env:TMP = $env:TEMP
function Invoke-FateAiArena {
    param($Challenger, $Rivals, $Groups, $Prefix, $Players)
    python -I -B -X utf8 D:/codex-home/tools/artifact-care.py run . -- node --import tsx scripts/games/fate-domination/arena.ts $Challenger $Rivals $Groups $Prefix $Players
    if ($LASTEXITCODE -ne 0) { throw "Fate 对局失败 $Prefix $Players" }
}
Invoke-FateAiArena normal easy 20 fate-ladder 3
Invoke-FateAiArena hard normal 20 fate-ladder 3
Invoke-FateAiArena expert hard 20 fate-ladder 3
Invoke-FateAiArena expert hard 4 fate-table 4
Invoke-FateAiArena expert hard 4 fate-table 5
Invoke-FateAiArena expert hard 4 fate-table 6
Invoke-FateAiArena expert hard 4 fate-table 7
Invoke-FateAiArena expert 'hard,normal,easy' 16 fate-mixed 4
Invoke-FateAiArena expert 'normal,hard,easy,normal' 6 fate-mixed 5
Invoke-FateAiArena expert 'hard,easy,normal,hard,easy,normal' 5 fate-mixed 7
Invoke-FateAiArena expert 'normal,hard,easy,hard,normal' 5 fate-mixed 6
Invoke-FateAiArena expert hard 2 fate-confirm 7
Invoke-FateAiArena expert hard 2 fate-confirm 4
Invoke-FateAiArena expert hard 5 fate-confirm 3
Invoke-FateAiArena expert hard 2 fate-confirm 6
Invoke-FateAiArena expert hard 2 fate-confirm 5
Invoke-FateAiArena expert 'hard,normal,easy' 2 fate-confirm-mixed 4
Invoke-FateAiArena expert 'normal,hard,easy,normal' 2 fate-confirm-mixed 5
Invoke-FateAiArena expert 'hard,easy,normal,hard,easy,normal' 2 fate-confirm-mixed 7
Invoke-FateAiArena expert 'normal,hard,easy,hard,normal' 2 fate-confirm-mixed 6
Invoke-FateAiArena normal easy 5 fate-lower 6
Invoke-FateAiArena normal easy 5 fate-lower 7
Invoke-FateAiArena normal easy 5 fate-lower 4
Invoke-FateAiArena normal easy 5 fate-lower 5
```

脚本从 `manifest.playerOptions` 读取可用人数。每局按种子重建开局，同一组轮换难度，座次与身份随机源固定。只让当前合法席位看自己的投影。每个行动经正式 `executePipeline` 提交。没有决策者、无合法动作、命令拒绝、超过每席 200 步的总上限、未到末日结算均会报错。无赢家单列，不能归到任何一档。轮换可减少座次偏差，但相同种子不等于独立抽样，计时预算也会导致同种子在不同机器上有分歧。

### 自动回归

```powershell
python -I -B -X utf8 D:/codex-home/tools/artifact-care.py run . -- node scripts/infra/vitest-cli-safe.mjs run src/games/fate-domination/__tests__/ai-multiplayer.test.ts src/games/fate-domination/__tests__/ai-planning.test.ts src/games/fate-domination/__tests__/assassin-attack-rules.test.ts src/games/fate-domination/__tests__/ai.test.ts src/games/fate-domination/__tests__/art-of-death-choice.test.ts src/games/fate-domination/__tests__/tutorial-operations.test.ts src/games/fate-domination/__tests__/network-ai.test.ts src/games/fate-domination/__tests__/heracles-trials.test.ts src/engine/ai/__tests__/sequenceSearch.test.ts src/games/fate-domination/__tests__/lancelot-copy.test.ts src/games/fate-domination/__tests__/hassan-assassination.test.ts src/games/fate-domination/__tests__/gilgamesh-gate.test.ts src/games/fate-domination/__tests__/emiya-unlimited-blade-works.test.ts src/engine/ai/__tests__ src/games/smashup/__tests__/ai-talent-decision.test.ts src/games/splendor/__tests__/smoke.test.ts src/engine/transport/__tests__/localAiResolution.test.ts src/games/fate-domination/__tests__/tutorial.test.ts --configLoader native --pool forks --no-file-parallelism --maxWorkers 1 --reporter=dot --silent
```
