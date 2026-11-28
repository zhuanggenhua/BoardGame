# React 520 线上告警复核

- 反馈 `6afc4f01f6f035b1676b3438` 记录 `[auto][window.error] Minified React error #520`；诊断包显示召唤阶段但没有原始 JS 堆栈、组件堆栈或 `cause`，不能仅凭该编号确定发生错误的组件、玩家动作或根因。
- [React 官方错误说明](https://react.dev/errors/520)指出，该编号表示并发渲染发生错误后，React 改用同步渲染恢复；它不是原始异常的具体原因。项目锁定 React / React DOM 19.2.4，本地 `node_modules/react-dom/cjs/react-dom-client.production.js` 中 520 包装错误通过 `cause` 保存原始值。历史记录未保存该值，无法反推。
- 当前本地 `src/lib/feedback/errorContext.ts` 已尝试从 `Error.cause` 提取错误类型和公开构建位置；对应 `errorContext.autoReport.test.ts` 有类型与位置验证。这是面向后续事件的诊断改进，取决于实际运行环境提供可读 `cause` 和堆栈，不能当成历史故障已修复，也不能保证任何错误都可定位；生产尚未部署。
# 2026-11-26 手动反馈原因字段补充

自动上报捕获的安全原因来源此前没有进入最近错误上下文，手动反馈也没有提交原因类型与来源。现已补齐，仅接受受信任构建资源位置；客户端测试 64 项通过，普通反馈 API 写入测试验证服务端仅存构建指纹及行列。该修改尚未部署，无法补回历史反馈中未采集的信息。
