# Run in the media work directory after the Bloodshot render.
param([string]$Master = "bloodshot-dev/target/waking.mp4", [string]$Stage)
if (!$env:CODEX_ARTIFACT_SUPERVISOR -and (Test-Path -LiteralPath 'D:/codex-home/tools/artifact_entry.ps1')) {
    $artifactExit = $null
    & 'D:/codex-home/tools/artifact_entry.ps1' $PSCommandPath ([ref]$artifactExit)
    if ($null -ne $artifactExit) { exit $artifactExit }
}
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path "$PSScriptRoot/../../..").Path
$assets = Join-Path $repo "public/assets/betrayal/films"
$preview = Join-Path $repo "artifacts/betrayal-mummy"
if ($Stage) {
    $assets = Join-Path $Stage 'films'
    $preview = $Stage
}
foreach ($path in $assets, $preview) {
    if (!(Test-Path -LiteralPath $path)) { New-Item -ItemType Directory -Path $path | Out-Null }
}
function Read-FilmStreams([string]$path) {
    $streams = (ffprobe -v error -show_streams -of json $path | ConvertFrom-Json).streams
    if ($LASTEXITCODE -ne 0) { throw "Missing movie $path" }
    $picture = $streams | Where-Object codec_type -eq video
    $sound = $streams | Where-Object codec_type -eq audio
    if (!$sound -or $picture.width -ne 1280 -or $picture.height -ne 720 -or
        [int]$picture.nb_frames -ne 900 -or $picture.avg_frame_rate -ne '30/1' -or
        [math]::Abs([double]$sound.duration - 30) -gt .1) { throw "Unexpected edit or sound duration $path" }
    Write-Output "$path  $($picture.nb_frames) frames  $($picture.codec_name)/$($sound.codec_name)"
}
Read-FilmStreams $Master
node "$PSScriptRoot/subtitles.mjs" .
if ($LASTEXITCODE -ne 0) { throw "Subtitle timing check failed" }
$film = Join-Path $assets 'waking.mp4'
$review = Join-Path $preview '木乃伊横行.mp4'
$encode = @('-c:v','libx264','-threads','4','-preset','veryfast','-crf','17','-pix_fmt','yuv420p',
            '-g','30','-c:a','aac','-b:a','160k','-movflags','+faststart')
ffmpeg -v error -n -i $Master @encode $film
if ($LASTEXITCODE -ne 0) { throw 'Game export failed' }
Read-FilmStreams $film
$style = "Fontname=Microsoft YaHei,Fontsize=14,PrimaryColour=&H00DDFAFF,OutlineColour=&H90040000,Outline=1.4,Shadow=0.6,MarginV=25,MarginL=38,MarginR=38"
ffmpeg -v error -n -i $Master -vf "subtitles=zh-CN-Heroes.srt:force_style='$style'" @encode $review
if ($LASTEXITCODE -ne 0) { throw 'Review export failed' }
Read-FilmStreams $review
