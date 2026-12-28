# 《木乃伊横行》开场

五段独立镜头由 OpenGL 绘制，Bloodshot 在 `waking.blood` 中编排两次叠化、两次硬切和 30 秒环境声。片中没有配音。原始布景是四幅为本片生成的插画。密室、护符、裂隙、眼部光照、扬尘与前景布条由着色器控制。

游戏播放无字版，`wakingCaptions.ts` 从当前玩家获准阅读的原文生成字幕。片中第 11 秒出现誓言，第 19 秒切回石棺，第 25 秒木乃伊扑出。英雄与叛徒的结尾各自使用对应译文。预览版单独烧录中文英雄字幕。

## 复现

在仓库根目录执行下列 PowerShell 命令。工作目录使用本地安装的 Bloodshot 源码和工具链，需要 Python 的 ModernGL、Pillow，以及含 libass 的 FFmpeg。环境声已做响度校正，保留在成片目录的 source 下。为保护已有输出，重新制作时用空的 takes 目录，并将之前的导出移到独立位置。

```powershell
$repo = (Get-Location).Path
$src = "$repo/tools/betrayal/mummy"
$inputs = "$repo/artifacts/betrayal-mummy/source"
Set-Location "$repo/temp/manor/bloodshot-film"
$env:PYTHONPATH = "$PWD/pydeps"
if (!(Test-Path plates)) { Copy-Item -LiteralPath "$inputs/plates" -Destination . -Recurse }
if (!(Test-Path chamber.wav)) { Copy-Item -LiteralPath "$inputs/chamber.wav" -Destination . }
python -B "$src/plates.py" scout
python -B "$src/plates.py" render
Set-Location bloodshot-dev
. ./target/win/env.ps1
Copy-Item -LiteralPath "$src/waking.blood" -Destination src/examples/flagship/waking.blood
./scripts/bloodshot.cmd build waking
./target/waking.exe --lint
./target/waking.exe --render target/waking.mp4 --backend ffmpeg --crf 14
Set-Location ..
& "$src/export.ps1"
ffmpeg -n -v error -i takes/threshold.mp4 -frames:v 1 -quality 91 "$repo/public/assets/betrayal/films/waking.webp"
ffmpeg -n -v error -ss 2.10 -i takes/crypt.mp4 -frames:v 1 -quality 91 "$repo/public/assets/betrayal/films/crypt.webp"
```

## 颗粒与闪点检查

原画只读。`clean.frag` 在运镜前对布景做一次保边双边滤波。五段镜头均按 2560×1440 渲染，扬尘尺寸按两倍分辨率计算，然后线性采样到 1280×720。字幕在此后叠加。可在工作目录执行 `& "$src/export.ps1" -Stage "$PWD/output"` 单独导出候选版。

用 `python "$src/check_sparks.py" output/films/waking.mp4` 检查五段各一秒的孤立亮点，需 NumPy 和 FFmpeg。它只用于同片、同机位的回归检查。金属高光也可能被计入，仍需回看门前的雾、石棺雕纹、太阳周围的暗部、面具裂缝和布条边缘。

## 界面参考

- [Mansions of Madness](https://store.steampowered.com/app/478980/) 的调查员、案件选择、地图和行动界面。把头像和姓名放在一起，用独立席位显示占用情况。左侧显示当前剧本插画，右侧列出可选案件。房间居中，人物、状态与行动沿边缘排列。
- [Strange Horticulture](https://store.steampowered.com/app/1574580/) 的桌面资料和书页。保留剧本书的手动翻页与跨页阅读，用页眉区分轮到谁阅读的内容。
- [Darkest Dungeon II](https://store.steampowered.com/app/1940340/) 的战斗数值、行囊、战报和过场标题。把红色留给伤害及危险，区分物品和预兆，以单独一行显示结局。

参考图仅用于分析布局，产品界面沿用本项目的人物、卡牌和本片的原创场景。
