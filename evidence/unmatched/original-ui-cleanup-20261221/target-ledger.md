# Unmatched 无源UI清理

目标：删除没有原版同语义依据的自建UI；原版有的入口保留，必要平台功能复用唯一共享owner。本轮环境为当前工作树、本机5176和18000；未提交、未发布。原包2.3.1.504的GameObject/RectTransform/Image/PersistentCalls为静态真相源。data-prefab或使用原皮肤不能证明还原。

## 删除与迁移

| UI族 | 处理与依据 | 负向影响与保留承载 |
|---|---|---|
| 自建撤回等待/审批红框 | 删除undo-control及Board/app接线 | 引擎撤回由共享GameHUD/FAB，原btn_Undo仅取消未提交选牌 |
| 棋盘暂停 | 无原玩家Pause入口证据，删除额外按钮 | 本地自动化暂停走共享FAB runtimeActions |
| 好友房间码表单 | 原Friends是社交/邀请，不是加入房间表单，删除 | 原好友图标接唯一共享FriendsChatModal；联机浏览器原房间列表加入保留 |
| 视频网页说明/伪占位 | 删除“自动适配”、固定100%、浏览器VSync说明、重复质量选项和不可用分辨率 | 原Windowed全屏切换保留；不假装未实现的质量/VSync可配置 |
| 高级教程八段FTT正文 | 原目录是教程入口，不是规则正文，删除及空分隔 | 真实初学教程入口保留；原高级场景目录尚未核全 |
| 选牌取消重复按钮 | 删除顶栏cBtn | 唯一原SelectionButtons/btn_Undo保留；不为非法状态增加取消 |
| generic选择框 | 原尺寸、顶中锚点、原Header/Subheader/Options/BottomButtons及对应原精灵恢复 | 数值增减确认；单选先选后确认；弃牌保留正式规则候选，Card宽按内容、横滚，不丢合法决策 |
| 窥牌只读伪选择框 | 删除复用SelectEntity_Card的自建只读弹窗 | 复用原AdvancedInfo Hand页，直接读当前合法lastPeek.cards，关闭统一提交RevealHand确认，跨tab保留回调 |
| 原日志、设置、反馈、好友、返回菜单 | 原入口/按钮存在，保留 | 日志用原面板；反馈、社交用共享唯一Modal；返回游戏主页并保留进行中联机重连，不声称本地保存退出 |

## 审计边界

原Rules四盒按钮存在；外部PDF事件来源文件未定位，本轮没有凭类签名擅自改其跳转。高级教程原完整列表、原RevealHand自动跳转对应仍未核定，不宣称全游戏像素或原APK全流程通过。实际选择框与窥牌用合法规则重放前态，只验证消费链，数值选择后的窥牌由真实玩家提交自然结算。

GameHUD为共享owner，hiddenActions/runtimeActions默认空数组，其他游戏默认路径不变；代表现有18项GameHUD测试和Unmatched真实入口回验。共享FAB位置避开原齿轮、日志和角色板。

原设置打开时共享聊天残留遮挡属于本轮直接负向影响。GameHUD复用FabMenu已有closeOnOutsideClick能力，可选参数默认false，仅Unmatched传true；原齿轮/棋盘外部点击收起展开面板，其他游戏默认策略不变。联机恢复图通过真实主球点击关闭面板后取证，不删除或隐藏DOM。选择框尺寸使用原画布宽高变量，避免board-shell缩放后再按视口缩小；844x390选择框图仅为桌面浏览器窄视口，触控兼容性由独立local组hasTouch上下文覆盖。
