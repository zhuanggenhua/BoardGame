# Unmatched 原版入口与加载门禁

## 目标与证据边界

用户要求还原原游戏，不增加配置页面；所有建房入口兼顾，加载中不得暴露左上角未投影棋盘或允许操作。
用户提供的失败截图是回归证据，不是正确布局基线。当前原版正常流程以 APK 2.3.1.504 对象为来源；本记录不声明整体像素还原完成。

## APK 直接证据

- `d4d979b9b506e40d1a884b273768dcf6.bundle`：`prompt_CreateGameOffline`、`prompt_CreateGamePassAndPlay`、`prompt_CreateGameOnline`。Offline/Online 都有 LeftSide/RightSide、ConfigurePlayerPrompter、Footer/Confirm。
- `f1f9d0a678322d7ef366b54c71a27a7c.bundle`：`Prompt_WaitingForPlayers`、Phone 和 2v2 变体，含 Players、GameConfiguration、聊天区、ConfigurePlayerPrompter。
- `0764486278cd1c3d798a71b2b6ba9d6a.bundle`：`spinner_PlaymatLoadingCurtain`，含 backdrop_Default、spinner_Unique/Sword、角色插画槽。Sword 精灵为 `icon_Sword`，RectTransform 15.6×66.5。当前接入背景和旋转剑；角色插画槽的动态绑定尚未核明，不宣称该动画完整复原。
- 可回查提取：`temp/unmatched-original-scene-source/ui-original-components-{d4d979b9,f1f9d0a6,07644862}.json`。临时数据未纳入提交。

因此原版确有不同职责页面，不能强行合并成新页面。应去掉的是平台通用配置框形成的额外路径，而不是删除原版等待室。

## 实施边界

- 平台创建房间 → 独立主页 `entry=create-online` → 原版联机建局 → 正式服务器房间等待室。
- 平台 AI 入口 → 独立主页 `entry=single` → 原版单人建局 → 本地对局。
- 游戏主页保留相同原版建局消费点；加入、重连沿用正式房间与原版等待室。
- 不变更引擎规则、网络权限、手牌可见性或旁路创建服务器状态。
- 新 `playmat-loading.mjs` 负责页面切换与进入对局门禁；场景和模型 loader 继续各自持有资源真相。移除在线按钮旧的单独预载及 15 秒超时路径，避免维护两套加载流程。
- 初始快照同步关闭画面，等待场景、角色模型、当前可见图片、字体与投影帧后揭幕。真实加载失败显示失败与重新加载；不吞错后展示静态半成品。
- dispose 使旧异步任务失效，防止 StrictMode/快速进出污染新实例。

## 验证状态

- 16 项领域/配置/独立主页/大厅更新现有测试通过。
- 类型检查通过。
- 两个建房入口实页均进入相同创建对局布局，平台通用配置框数量为零；独立原图复核通过这一范围。
- 延迟场景资源的本地自然开局成功揭幕，64 个场景网格、无页面异常；角色模型资源真实失败时，棋盘保持 visibility:hidden 并显示失败提示。
- 844×390 原生触控浏览器上下文成功揭幕，64 个场景网格、无页面异常；这不是实体手机验证。
- 以上不证明整个游戏像素还原完成。生产版本仍须部署后回读并复验。
