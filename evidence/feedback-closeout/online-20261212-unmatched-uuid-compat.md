# 无双对决启动 UUID 兼容

- 线上系统反馈 `6b17d182f0dd7d04be5b05c7` 原文 `[auto][react.error_boundary] crypto.randomUUID is not a function`，结构化现场 unreplayable，无私密回放；`6b17d195f0dd7d04be5b05f3` 原文 `[auto][board-render-error] crypto.randomUUID is not a function`，现场 partial，有私密回放。两条均指向相同 bundle `BvfcwYsM` 的 4184:3110；后一条定位无双对决在线房间，前一条只标记游戏页。两条都是渲染期间同一公开构建位置的错误，不能单凭这点证明是同一位用户或同一对局。
- 提交 `d7d9ae20c` 于反馈后将无双对决 `src/games/unmatched/ui/app.mjs` 初始化及重置时的直接 `crypto.randomUUID()` 调用替换为共享兼容生成器 `src/lib/uuid.ts`。当前工作树继续使用该实现；本轮未修改该游戏文件。效果原文不适用，这是客户端启动兼容性问题。
- 2026-12-12 本地真实在线房间从正式路由进入：一个独立浏览器上下文中将 `crypto.randomUUID` 设为 undefined，另一上下文正常；两席均加载到无双对决准备入口，异常上下文读取到 `typeof crypto.randomUUID === 'undefined'`，未出现 pageerror。该检查证明准备入口可加载，不证明完整对局、其它浏览器或生产当前版本。
- 两条记录虽然独立创建，但已定位到同一个构建位置和初始化路径；本轮按同一修复复验，不宣称同一提交者。原记录的当前生产版本是否包含修复未重新核验。
