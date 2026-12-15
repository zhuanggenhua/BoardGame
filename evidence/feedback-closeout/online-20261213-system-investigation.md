# 2026-12-13 线上自动反馈调查

线上 Mongo / SSH 源端排除外部游戏后读取 open / in_progress，2026-12-13 19:28（北京时间）无真人反馈。历史反馈及调查见 `evidence/feedback-closeout/online-20261212-open-system-diagnostics.md`；本次新查如下，两条均保持 open。

## 浏览器历史改写频率限制

- 反馈 `6b1e6291a6a0abb30597c6f1` 原文：`[auto][window.error] Failed to execute 'replaceState' on 'History': Attempt to use history.replaceState() more than 100 times per 30 seconds`。
- 客户端在非游戏页面的输入期间，连续出现键盘事件和历史替换；结构化包 unreplayable，缺失 matchId、roomId、requestId、stateId、stateRevision、decisionEpoch、randomCursor、前中后快照，私密回放未附带。生产构建 `ConfigReviewRoutes-DcZQOlSq.js` 报错位置指向通用历史捕获包装器内调用原始 replaceState，不指明实际发起页面或调用方。
- 平台首页搜索每次输入会改写历史，是候选同类风险，但历史记录未保存具体页面，未证实是事故路径，不能作为本体修复。原始故障未复现、根因未确认、业务代码未修改、真实入口未验收。
- 诊断缺口：服务端投影此前丢弃首页 `/` 及其查询参数，因此事后无法区分首页与其他非游戏页面。本地调整为只保留固定 `/`，不保存查询、片段和未知路径；分诊摘要将其显示为 home。API 集成验证提交、持久化及管理员读取，含搜索词和未知路径不泄漏；分诊摘要单测通过。只能改善未来采集，不恢复历史内容，也不能证明下次一定定位。

## 服务器高 CPU

- 反馈 `6b1dfd0aa6a0abb30597a640` 原文：`[system][infra-cpu-watch] environment=production host=iZn4a2rxxj7cvcamv233nvZ game-server CPU sustained high: average=98.40% highSamples=3/3 threshold=80% decision=restarted restarted=yes`。
- 结构化包 unreplayable，缺少可回放状态，私密回放未附带。captureId 对应生产 `20261213T020253Z-boardgame-game-server.txt` 与同名 CPU profile。高 CPU 三次采样 107.16%、98.60%、89.43%，重启为止血。
- 采样窗口为 2026-12-13 02:03:41.155Z–02:03:50.599Z，profile 8.532 秒，idle 55.25%，`FeedbackReplayCommandHistory.record` 自身采样 11.42%，GC 7.03%，状态序列化 2.50%；同一采集编号的高 CPU 采样窗口及 V8 采样窗口均标记无慢 AI 决策记录。较早的在线 AI 决策日志不能用于推断采样期房间和命令。
- 快照克隆为采样热点而非整段高 CPU 的已证实唯一原因；既有本地合并克隆优化不证明此次事故根治。原始故障未复现、根因未确认、本轮业务代码未修改、真实入口未验收。
