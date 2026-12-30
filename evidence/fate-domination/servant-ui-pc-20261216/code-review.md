# 从者与共用决策 PC：代码合同审查

结论：**通过（仅代码审查范围）**。未发现需要退回实现的已确认阻断项。最终逐图视觉裁决、完整最终跑次与看图链接由主控另行收口，本记录不代替这些门禁。

审查者：Codex 子 Agent `reviewer_available`。只读实现与测试，不审图，不修改实现，不派生子 Agent。

## 审查范围与结论

- `FateFocusChoiceModal` 继续统一承载特写生命周期；新增测试/教程锚点和键盘事件透传均为可选参数。默认可取消；`mandatory` 禁止遮罩与 Esc 丢弃已提交的必选事务。独立 scrim 仅修正 focus 家族背景模糊，不改共享 `ModalBase`。
- 军势保持原数量耦合、选项禁用、确认值与测试锚点，取消统一交给 focus。新增总数不产生第二份可变选择状态。
- 车轮删除逐帧跟随地图的定位副作用，保留真实候选、直接点击提交、独立检视及长按 hook；主选择新增 `canChoose` 实际阻断，未把禁选卡转成另一套整卡检视语法。
- 调查保留卡面放回与保留原样/完成路径，两个提交入口均检查 `canChoose`。能力已提交后的必选窗口不提供伪装为撤销规则结果的取消。
- 战后继续只向决策席位显示，选择不提交、唯一确认才提交；interaction/rollback 清选、Tab 循环、Esc 阻断与来源事件保留。
- 令咒保留正式 `isLegal` 判定和移动直接进入地图的路径。可见内容改成紧凑选项，原说明只保留在无障碍名称中，兼容既有教程/单测选择器；不复抄席位资源。
- 骑乘/复制/地图移动使用已有上下文条。骑乘确认保留原测试锚点与可访问名称；已有取消回调与正式交互命令继续是唯一写入口。新操作条出现时压下旧阶段按钮与顶部同义提示；来源卡的重复取消入口在已有操作条时退场。
- 新上下文条通过 `detachPlayedActions` 退出牌区布局流；`fd-play-summary` 的内容与布局 owner 未被迁移。E2E 对骑乘和武练进入选择前后直接比较威力区域坐标。
- 残留标签复用卡上方 note，不再覆盖技能卡面；复制候选与费用 note 沿暗金样式家族处理，没有新增顶部角色状态条。
- `Board.runtime` 的单行测试修改把“明置要求”定位到其正式提示 owner，保留原断言内容，避免把独立席位徽章的 `status` 误作同一对象。
- `onlineRepresentativeBoard` 只将房主现有凭证登记进测试客户端映射，让战后 E2E 使用真实房间的正式命令流水；没有第二套战后 interaction/frame 构造。

## 边界

本轮审查的 diff 不涉及用户禁止的日志、共享 widgets、engine/types、roomActions、Mage Wars、Unmatched 或 API 文件。当前工作树的 `FateIdentitySetup.tsx` 由主控确认属于并行工作，已排除本轮归属并保留。

用户指定“+2 魔力”与正式规则、现有文案及真实令咒卡的“获得4魔力”存在差异。主控已发出澄清并明确保留原规则、显示“+4 魔力”；代码没有修改规则值。最终交付必须明示此差异，不能声称逐字满足该数值要求。

## 验证核验

- 已读 `temp/servant-ui-unit-context.log`：相关 3 文件、59 个单测通过。
- 已读 `temp/servant-ui-structure.log` 并核对工具的显式路径和扩展名过滤：测试结构检查 OK；2 个文件对应 `Board.runtime.test.tsx` 与新增 `servant-ui-pc.e2e.ts`，fixture/helper 不属于该工具的测试文件匹配范围。
- `temp/servant-ui-types-final.log` 为零字节；退出状态由主控运行会话确认，本审查不只凭空日志声称编译通过。
- 收口复核已读取终态：`temp/servant-ui-vitest-final.log` 为 110 文件、643 个单测通过；`temp/servant-ui-pc-final.log` 为 14 条 PC E2E 通过。
- 后续定点复验：调查 2 条、骑乘 1 条、吉尔残留 1 条、对手公开复制候选 1 条分别通过，对应 `servant-ui-pc-{investigation,riding,residual,copy}-final.log`。`temp/servant-ui-unit-last.log` 的 HandSurface/Army 20 个单测通过。这些复验补充前述全量结果，不将重复测试相加为独立覆盖数。

## 收口后三项窄增量复核

结论仍为**通过（代码合同范围）**，未发现合同损失。

1. 调查底部只在存在候选时恢复原有 `ui.investigationChoice.prompt`，包含放回目标玩家牌库顶的操作含义。此文字不复写攻击卡印刷效果；空手牌仍只显示空态与完成。卡面提交、保留原样、长按/放大检视与 `canChoose` 阻断均未变。
2. 骑乘复用现有 `data-context-candidate`、`aria-pressed` 和 `fd-context-selection-check`，没有第二份候选或选中状态。勾选只在原有 `ridingSelected` 为真时出现。选中 shell 提层与外部 translate 只改变表现，不进入布局流，不改选牌、费用、上限、取消或确认命令。
3. 对手复制候选 panel 的顶部锚点改为 8px，增加基于视口的最大宽度与横向滚动；候选仍由原数组完整映射，没有过滤或截断数据，原按钮/检视入口均保留。费用 note 仍使用原 `from`/`to` 参数，只删除每张卡重复出现的“1令咒”前缀；令咒消耗仍归原规则和来源卡承载。该项代码合同通过不替代主控对实际覆盖、滚动和遮挡的逐图判断。

剩余风险：无已确认代码阻断项。最终媒体、最终测试终态、完整视口与查看器存活不在本次代码审查结论之内；不放行移动端、提交或部署。
