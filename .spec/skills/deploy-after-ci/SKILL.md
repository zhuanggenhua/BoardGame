---
name: deploy-after-ci
description: "BoardGame 生产更新最短路径。用于更新部署、发生产、更新线上；默认 CI 构建后直传镜像到服务器并 update-local + Android stable OTA，提 CI 时先查 Actions/Docker。"
---

# BoardGame CI 后部署

## 目标

把生产更新固定成两条命令路径，避免每次重新展开部署文档、手工拼 GitHub CLI、SSH 和 OTA 发布命令。

## 路径选择

- 用户只说“更新部署 / 部署生产 / 更新线上”：直接执行“CI 构建后直传镜像到服务器并 `update-local` + Android stable OTA”，不再让本机先拉 GHCR。
- 用户说“检查修改没问题就更新部署 / 看下改动没问题再发生产 / 检查后部署”：先按 [`git-operations`](../git-operations/SKILL.md) 审查当前改动（未限定范围时默认处理全部可提交改动，不因存在并行或其它在途改动而停下询问范围），提交并推送后再进入部署；不能把尚未提交推送的本地改动直接当成已经会被生产部署包含。
- 用户只要求“看 CI / 查 CI / 等 CI”时，只查询并汇报，不启动部署；如果当前会话已授权 CI 成功后部署，再在匹配版本成功后执行已授权的服务器更新与 OTA。
- 用户明确说“只更新服务器 / 不发 OTA”：显式加 `-SkipOta`。
- 用户指定 tag：默认只建议用于服务器镜像更新；若同时要发 OTA，必须确认 OTA 的 git ref 与本次要发的代码一致。

## 检查后部署

“检查修改没问题就更新部署”是审查与部署的组合授权，不等于跳过改动归属判断。

1. 先审查当前仓库状态、改动统计和目标相关 diff，区分已提交、未提交、未跟踪、生成物、证据和无关在途改动。
2. 若用户要部署的是本地改动，必须先确认这些改动已经提交、推送到部署目标 ref，并且对应 CI / 镜像可回查；否则停止在部署前，说明生产仍会使用哪个远端版本。
3. 提交范围按 [`git-operations`](../git-operations/SKILL.md) 确定；用户限定范围时，范围外脏改不得带入发布。
4. 静态审查、自动 hook 或必要校验发现真实问题时，先按对应 workflow 做最小修复和复验；不得用“只是要部署”绕过会影响生产结果的失败。

## 直接部署

使用本 skill 的包装脚本：

```powershell
pwsh -NoProfile -File .spec\skills\deploy-after-ci\scripts\deploy-prod.ps1
```

只更新服务器，不发 OTA：

```powershell
pwsh -NoProfile -File .spec\skills\deploy-after-ci\scripts\deploy-prod.ps1 -SkipOta
```

指定 tag 且只更新服务器：

```powershell
pwsh -NoProfile -File .spec\skills\deploy-after-ci\scripts\deploy-prod.ps1 -Tag v1.2.3 -SkipOta
```

脚本默认会触发 Docker workflow，CI 构建完成后直接把镜像 tar 输送到服务器并执行 `update-local`，再触发 Android `stable` OTA workflow：

```powershell
node scripts/release/deploy-and-ota.mjs --skip-wait --ota-channel stable
```

服务器部署版本以 git ref、CI run 和镜像为准，不要求修改商业产品版本。OTA 包版本在上传时决定：默认自动生成内部游标和显示发布号；需要显式商业产品版本时，通过 `-OtaExtra "--product-version <version>"` 或底层 `--ota-extra "--product-version <version>"` 传入。

### 可选玩家更新日志

只有本次部署包含玩家可感知的游戏改动时，才准备按游戏区分的 JSON 文案并传 `-ChangelogFile`。正文沿用 PC 更新日志风格：一句概述，后接少量“修复 / 新增 / 优化 / 调整”要点；不要把测试、审计、规范、构建或部署流水线写成玩家更新。

```json
{
  "entries": [
    {
      "gameId": "dicethrone",
      "title": "王权骰铸 0.6.48：伤害响应提示修复",
      "versionLabel": "0.6.48",
      "content": "本次更新修复伤害响应提示。\n\n## 修复\n- 修复不可防御伤害错误打开防御窗口"
    }
  ]
}
```

```powershell
pwsh -NoProfile -File .spec\skills\deploy-after-ci\scripts\deploy-prod.ps1 -ChangelogFile .\temp\release-notes.json
```

提供可公开日志时，部署前先检查发布身份并登录验证；部署成功后发布网页日志，再将相同标题、正文传给 OTA manifest。重复运行只复用已公开的相同记录，未发布草稿不会阻止发布。包装脚本优先复用本机 Windows 用户加密的发布账号，并通过 SSH 本机隧道连接服务器；无需向用户索要账号或密码。若显式配置日志 API，凭据只能发送至 HTTPS 或本机隧道。没有可用凭据时先检查现有安全配置及授权的服务器管理入口；不得输出、提交或将凭据明文发送到公网。空文件或全被过滤的日志无需认证。

没有文案时网页日志跳过，完整部署的 OTA `notes` 留空；完整部署不接受 `-OtaExtra` 覆盖共享日志的 `--notes` / `--empty-notes`。独立触发 Android OTA 仍按提交生成说明。使用 `-SkipOta` 并提供日志文件时只发布网页记录，手机端要等后续 OTA 才能看到更新。日志写入失败会停止 OTA 并报告服务器已部署；恢复时在包装脚本传 `-ResumeCiRunId` 和 `-OtaGitRef`，核对已成功的部署 run 与 OTA ref 一致后继续，不重复触发服务器部署。需要只验证账号时使用 `-ChangelogFile <文件> -CheckChangelogOnly`，不会触发部署。OTA 后续失败时网页日志可能已可见，应分别报告两端状态。

其中服务器步骤默认等价于手动触发：

```powershell
gh workflow run docker-publish.yml --ref main -f stream_to_server=true -f deploy_after_stream=true -f deploy_tag=latest -f deploy_host=admin@8.148.71.102 -f remote_dir=/home/admin/BoardGame
```

只有用户明确要求“本机输送 / 不触发 CI 直传”时，才传 `-DeployMode stream`，让底层改用 `stream-images-to-server.mjs` 本机 fallback。只有用户明确要求“服务器直接拉镜像 / 不走镜像输送”时，才传 `-DeployMode remote`，让底层改用 `deploy-image.sh update` 旧链路。

## 已授权的 CI 后部署

仅在部署已获授权时使用包装命令；仅查询 CI 走下方“只查 CI”。

```powershell
pwsh -NoProfile -File .spec\skills\deploy-after-ci\scripts\deploy-after-ci.ps1 -CheckCi
```

`-CheckCi` 检查的是当前远端 main，不能证明指定 tag 的 CI；指定 tag 时使用上面的直接部署入口，并核对实际触发的 tag workflow 和镜像结果。

验证流程但不执行生产更新：

```powershell
pwsh -NoProfile -File .spec\skills\deploy-after-ci\scripts\deploy-after-ci.ps1 -CheckCi -DryRun
```

CI 检查口径：

- 远端分支：`origin/main`
- GitHub 仓库：`zhuanggenhua/BoardGame`
- 必须成功的 workflow：`Build & Push Docker Images`
- 必须匹配远端 `main` 当前 SHA

若无法读取远端当前 SHA，或匹配的 Docker 镜像 CI 仍在运行、缺失或失败，停止，不执行部署；本地跟踪引用不证明远端当前版本。

## 只查 CI

```powershell
pwsh -NoProfile -File .spec\skills\deploy-after-ci\scripts\check-remote-ci.ps1
```

## 强制边界

- 不要因为本地工作区有未提交改动而阻塞 `push` 后的生产更新；生产更新只基于远端镜像。
- 不要在生产机直接运行 `docker compose up -d`。
- 不要默认让生产机或本机从 GHCR 拉镜像；默认必须走 CI 构建后直传到服务器并 `update-local`。
- “更新部署”默认包含 Android OTA；如果用户只要服务器更新，必须显式 `-SkipOta` 或口头说明“只更新服务器”。
- 指定 tag 时，不要在未确认 OTA git ref 与该 tag 对齐的情况下顺手发 OTA。
- 不要为没有玩家可感知内容的完整部署生成玩家日志；不要把部署用的共享日志回退成另一份自动提交摘要。
- 不要把服务器热更新绑到 `package.json.version` 自增；商业产品版本、OTA 包版本和原生壳版本是三类不同版本。
- 按 [`git-operations`](../git-operations/SKILL.md) 的检查范围和用户要求执行必要校验，并核对目标版本及其 CI；不机械增加无关检查。
- 部署失败时只报告：执行了哪个脚本、远端脚本失败位置、下一步最小补救。
