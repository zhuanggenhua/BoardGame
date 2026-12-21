# 2026-12-17 线上自动反馈补查

2026-12-17 21:21（北京时间）从生产 Mongo 按来源端条件排除外部游戏后读取 open / in_progress。真人反馈为空。其余各记录原文与现场摘要见 `temp/feedback-closeout/2026-12-17T13-21-05-835Z/`，此前各条缺口和处理见 `online-20261212-open-system-diagnostics.md`、`online-20261213-system-investigation.md` 和 `online-20261112-infrastructure-diagnostics.md`。各记录本轮仍为 open，没有修改业务代码或写回终态。

## 2026-12-14 CPU 记录

反馈原文：`[system][infra-cpu-watch] environment=production host=iZn4a2rxxj7cvcamv233nvZ game-server CPU sustained high: average=142.65% highSamples=3/3 threshold=80% decision=restarted restarted=yes`。

发现的问题：`6b1fef20a6a0abb305980770` 的 captureId 对应生产 `20261214T132745Z-boardgame-game-server` 采样，三次 CPU 为 139.95%、147.09%、140.90%，监控重启是止血。结构化包 unreplayable，私密回放未附带。8.725 秒 V8 采样中垃圾回收占采样窗口 24.13%，record 自身 6%，idle 47.56%；高 CPU 采样窗口内同一骰子王座房间有多次慢恢复，耗时 1.1–2.6 秒。V8 采样窗口的慢命令日志读取失败（status 124），因此不能证明这些慢恢复是 profile 热点的来源或整次高 CPU 的根因。

处理方式：本轮按 captureId 只读服务器现场，下载对应 profile 并运行 `summarize-cpu-profile.mjs`，核对两个时间窗口。原始现场未复现，根因未确认，真实入口未验收；保持 open。需要可关联的完整采样窗口和具体命令 / 状态才能继续定位。

## 2026-12-14 客户端异常

反馈原文：`[auto][window.error] undefined is not an object (evaluating 'a.tagName.match')`。

发现的问题：`6b200ca77c699ca6723ea52e` 的公开构建位置为 `vendor-react-BymvhX_Y.js:8:93866`，本地同名构建对应 React 提交阶段的 autoFocus 调用附近；它不说明是谁发起报错或为什么访问 tagName。结构化包 unreplayable，未附私密回放或堆栈，缺少原始页面和动作。相同错误文本的历史记录不能证明是同一事故。

处理方式：核对本地同指纹构建位置和现场摘要，未复现原始故障、未确认根因，也没有可验证的本体修复，保持 open。需要异常原始堆栈及页面和动作关联才能确认调用来源。
