# 2026-11-25 奇幻国度 AI 高 CPU 采样

- 线上反馈 `6b0692c0315248a98dd7767a`：游戏服务 CPU 三次采样平均 98.11%，监控于北京时间 15:48 重启服务。
- 同一 captureId 的重启前 8.7 秒 V8 采样保存在 `temp/feedback-closeout/cpu-20261125.cpuprofile`。主要调用链为 `resolveNextAiDispatch → decide → evaluateBlindDeckDrawOutcome → getBestDiscardOutcome → evaluateFantasyRealmsScore → findBestScoreCandidate`，其中存在对每个候选重复构造逐牌明细。采样未提供 matchId 或 requestId，不能证明该调用链是整段高 CPU 的唯一原因。
- 本地调整为候选比较时只计算总分和比较字段，确定最佳候选后再生成逐牌明细；无自封印或攻击效果的卡不再进行相应保护判定。盲抽采样数和决策比较规则未改变。
- `scoring.test.ts`、`cursedHoardRuntime.test.ts` 与 `ai.test.ts` 共 58 项通过；同机同命令的双人盲抽顺序测试由约 7.1 秒降至约 3.5 秒。以修改前实现为对照，200 组确定性生成的手牌及弃牌的完整评分结果一致。耗时为单次本地测量，不代表生产收益。
- 旧诊断仅在 AI 决策结束后输出慢决策日志；本次采样窗口没有匹配慢决策日志，缺少房间和请求关联。本地已增加决策前后关联日志及监控采样前五分钟的有限条数采集；只有部署并在真实故障时验证后才能确认生产诊断效果。线上状态保持开放，生产尚未应用此优化。
- 新增的决策日志配套在生产 Compose 中为游戏服务设置 json-file 轮转：单文件 10 MB、最多 3 个文件，避免诊断日志无限增长；`docker compose config` 本地解析通过。该限制会裁剪更早日志，实际保留时长取决于日志量，生产尚未应用。
- 部署链核对：`docker/Dockerfile.monolith` 将生产 Compose 带入 Web 镜像，`deploy-image.sh` 从目标镜像提取该文件并执行 Compose 更新；这证明配置进入部署链，尚未证明生产容器已重建或限制生效。
- 2026-11-27 复核：从生产监控目录再次读取 2026-11-25 07:47:06 UTC 采样，8.7 秒样本中栈顶 `evaluateFixedCards` 约占采样时间 19.89%，调用链仍指向奇幻国度 AI 的盲抽候选计分；这只能证明采样时段的热点，不能证明整个高负载窗口只有这一个原因。当前本地评分、扩展规则和 AI 三个测试文件 58 项通过（`temp/fantasy-cpu-recheck-20261127.log`）；其中双人盲抽测试耗时约 4.1 秒，不能把测试通过当成决策延迟已满足预算。
- 本次只读检查时游戏服务容器运行中、CPU 快照 0.17%；镜像为 `sha256:20693071c5e95245a049180def926c71c96b73295cba0938a2236dfe4f226d9b`，容器内产物未找到当前源码中的 `includeCardDeltas` 标识。结合该优化仍是未提交改动，不能声称线上已经包含优化；标识搜索本身不是完整版本溯源。未重启或改动生产服务。
- 同次检查生产根分区 40 GB、可用约 3.1 GB、使用率 92%；CPU 监控证据目录约 779 MB，约 106355 个 `.txt` 文件，当前两个服务容器 `json-file` 日志配置无轮转参数。以上仅证明磁盘余量及监控文件增长风险，不证明它造成此前服务器不可读取。保留现有监控数据，未清理；本地 CPU 监控测试 3 项通过（`temp/cpu-watch-recheck-20261127.log`）。
- 生产游戏镜像标签 `org.opencontainers.image.revision` 为 `60aa7dea23e138cfe2ffd265cd074e1c73ab92dd`；当前本地 HEAD 为 `df29c9bb0cf1f1a0d2e82fc85f11593c232532fb` 且评分优化未提交，生产尚不包含这项工作。另查 systemd journal 当前约 1.3 GB；未清理日志，也未将这项用量归因于历史读取故障。
