# 《木乃伊横行》开场

五段独立镜头由 OpenGL 绘制，Bloodshot 在 `waking.blood` 中编排两次叠化、两次硬切和 30 秒环境声。片中没有配音。原始布景是五幅为本片生成的插画。密室、护符、裂隙、眼部光照、扬尘与前景布条由着色器控制。

游戏播放无字版，`wakingCaptions.ts` 从当前玩家获准阅读的原文生成字幕。片中第 11 秒出现誓言，第 19 秒切回石棺，第 25 秒木乃伊扑出。英雄与叛徒的结尾各自使用对应译文。预览版单独烧录中文英雄字幕。

## 复现

在仓库根目录执行下列 PowerShell 命令。工作目录使用本地安装的 Bloodshot 源码和工具链，需要 Python 的 ModernGL、Pillow，以及含 libass 的 FFmpeg。环境声已做响度校正，保留在成片目录的 source 下。为保护已有输出，重新制作时用空的 takes 目录，并将之前的导出移到独立位置。

```powershell
$repo = (Get-Location).Path
$src = "$repo/tools/betrayal/mummy"
$inputs = "$repo/artifacts/betrayal-mummy/source"
Set-Location "$repo/temp/manor/bloodshot-film"
$env:PYTHONPATH = "$PWD/pydeps"
if (Test-Path plates) { throw "请先将旧 plates 移到独立位置" }
Copy-Item -LiteralPath "$inputs/plates" -Destination . -Recurse
if (!(Test-Path chamber.wav)) { Copy-Item -LiteralPath "$inputs/chamber.wav" -Destination . }
python -B "$src/plates.py" render
Set-Location bloodshot-dev
. ./target/win/env.ps1
Copy-Item -LiteralPath "$src/waking.blood" -Destination src/examples/flagship/waking.blood
./scripts/bloodshot.cmd build waking
./target/waking.exe --lint
./target/waking.exe --render target/waking.mp4 --backend ffmpeg --crf 14
Set-Location ..
& "$src/export.ps1"
if (!(Test-Path -LiteralPath "$repo/public/assets/betrayal/films/compressed")) { New-Item -ItemType Directory -Path "$repo/public/assets/betrayal/films/compressed" | Out-Null }
ffmpeg -n -v error -i "$inputs/plates/wrath.png" -c:v libwebp -quality 93 "$repo/public/assets/betrayal/films/compressed/wrath.webp"
ffmpeg -n -v error -i takes/threshold.mp4 -frames:v 1 -quality 91 "$repo/public/assets/betrayal/films/compressed/waking.webp"
ffmpeg -n -v error -ss 2.10 -i takes/crypt.mp4 -frames:v 1 -quality 91 "$repo/public/assets/betrayal/films/compressed/crypt.webp"
```

预览取帧时在仓库根目录通过宿主的产物入口运行 `python -B tools/betrayal/mummy/plates.py scout`。脚本从正式底图读取，输出写入分配的临时工作区。完整 render 的五段 takes 是 Bloodshot 输入，待成片核实后按[项目验收产物规范](../../../.spec/knowledge/standards/e2e-verification.md)收尾。

## 颗粒与闪点检查

原画只读。使用 `prompts.json` 里的公共风格和各镜头描述分别生成五张 1672×941 底图。金面具特写单独取景。五段镜头均按 2560×1440 渲染，扬尘尺寸按两倍分辨率计算，然后用加权多点采样缩小到 1280×720。字幕在此后叠加。可在工作目录执行 `& "$src/export.ps1" -Stage "$PWD/output"` 单独导出候选版。

用 `python "$src/check_sparks.py" output/films/waking.mp4` 检查五段各一秒的孤立亮点，需 NumPy 和 FFmpeg。它只用于同片、同机位的回归检查。金属高光也可能被计入，仍需回看门前的雾、石棺雕纹、太阳周围的暗部、面具裂缝和布条边缘。

## 界面参考

- [Mansions of Madness](https://store.steampowered.com/app/478980/) 的调查员、案件选择、地图和行动界面。把头像和姓名放在一起，用独立席位显示占用情况。左侧显示当前剧本插画，右侧列出可选案件。房间居中，人物、状态与行动沿边缘排列。
- [Strange Horticulture](https://store.steampowered.com/app/1574580/) 的桌面资料和书页。保留剧本书的手动翻页与跨页阅读，用页眉区分轮到谁阅读的内容。
- [Darkest Dungeon II](https://store.steampowered.com/app/1940340/) 的战斗数值、行囊、战报和过场标题。把红色留给伤害及危险，区分物品和预兆，以单独一行显示结局。

参考图仅用于分析布局，产品界面沿用本项目的人物、卡牌和本片的原创场景。

## 第二版底图对照

- A 使用 `source/原画第二版`。五张图各自采用 `prompts.json` 的 style 与对应分镜内容，参考[控噪示例](https://www.bilibili.com/video/BV18LsZ6yEJy/)。
- B 使用 [gpt-anime-denoise](https://github.com/CXP-2024/gpt-anime-denoise) 执行 `python denoise.py raw --out clean --method esrgan60_l0 --l0 0.001`，五张输出保留于 `source/去噪第二版`。本次用 spandrel 0.4.2，denoise.py 的 SHA256 为 `6CE1A183A6A9337BD798E6A3BA3747A1D4411E33E8D9B42EF6FFCD11D77ED73A`，模型由上游脚本校验。
- 对照版均在 2 倍尺寸渲染后用中心一次线性采样缩小。要复现对照时，将缩小着色器的 radius 设为零。两版对照取相同时间段、中央 640×640 区域，不含声音。
- 最终版从 A 取老宅、密室、誓言、扑击，从 B 取面具。五张最终输入统一存入 `source/plates`。保留面具光滑反射和布带纤维，在最终降采样时压低细线闪烁。保留先前版本的亮点检测阈值，仅作为额外检查。

## 三个剧本的五镜头短片

新增八条时间线复用上方的 waking.blood 编译结果，使用原时间线的叠化、硬切、30 fps 与环境声。每条时间线的五个镜头在 stories.py 的 edits 中定义。源图位于 artifacts/betrayal-mummy/source/stories/0.png 至 3.png，每张按左上、右上、左下、右下读取。16 号起的镜头复用项目场景及木乃伊插画。渲染前在仓库根目录执行以下命令，已存在的成片不会覆盖。单片重建可在两个命令末尾追加同一片名，例如 mirror-freed。

```powershell
. ./temp/manor/bloodshot-film/bloodshot-dev/target/win/env.ps1
$env:PYTHONPATH="$PWD/temp/manor/bloodshot-film/pydeps"
python -I -B -X utf8 D:/codex-home/tools/artifact-care.py run "$PWD" -- python -B tools/betrayal/mummy/stories.py
python -I -B -X utf8 D:/codex-home/tools/artifact-care.py run "$PWD" -- node node_modules/tsx/dist/cli.mjs tools/betrayal/mummy/review-stories.ts
```

游戏从 public/assets/betrayal/films 播放无字成片。scenarioFilms.ts 用档案与结局章节匹配成片，并按当前语言分配字幕。Current 下中文预览和游戏共享分句、时点和音轨。无对应影片的档案沿用原有演出。
