param(
  [string]$HostName = "admin@8.148.71.102",
  [string]$ProjectDir = "/home/admin/BoardGame",
  [string]$Tag = "",
  [ValidateSet("ci-stream", "stream", "remote")]
  [string]$DeployMode = "ci-stream",
  [string]$OtaChannel = "stable",
  [string]$OtaExtra = "",
  [string]$ChangelogFile = "",
  [string]$ChangelogApiBaseUrl = "",
  [string]$ResumeCiRunId = "",
  [string]$OtaGitRef = "",
  [switch]$CheckChangelogOnly,
  [switch]$DeployPreview,
  [string]$PreviewHostName = "zhanggenhua@direct-home.easyboardgame.top",
  [string]$PreviewProjectDir = "/home/zhanggenhua/BoardGame",
  [switch]$SkipOta,
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

$nodeArgs = @(
  "scripts/release/deploy-and-ota.mjs",
  "--skip-wait",
  "--host", $HostName,
  "--remote-dir", $ProjectDir,
  "--deploy-mode", $DeployMode,
  "--ota-channel", $OtaChannel
)

if ($Tag) {
  $nodeArgs += @("--deploy-tag", $Tag)
}

if ($OtaExtra) {
  $nodeArgs += @("--ota-extra", $OtaExtra)
}

if ($ChangelogFile) {
  $nodeArgs += @("--changelog-file", $ChangelogFile)
}

if ($ChangelogApiBaseUrl) {
  $nodeArgs += @("--changelog-api-base-url", $ChangelogApiBaseUrl)
}

if ($ResumeCiRunId) {
  $nodeArgs += @("--resume-ci-run-id", $ResumeCiRunId)
}
if ($OtaGitRef) {
  $nodeArgs += @("--ota-git-ref", $OtaGitRef)
}
if ($CheckChangelogOnly) {
  $nodeArgs += "--preflight-only"
}

if ($DeployPreview) {
  $nodeArgs += @(
    "--deploy-preview",
    "--preview-host", $PreviewHostName,
    "--preview-remote-dir", $PreviewProjectDir
  )
}

if ($SkipOta) {
  $nodeArgs += @("--skip-ota")
}

if ($DryRun) {
  $nodeArgs += "--dry-run"
}

Write-Host "Remote: $HostName"
Write-Host "ProjectDir: $ProjectDir"
Write-Host "DeployMode: $DeployMode"
Write-Host "OTA Channel: $OtaChannel"
Write-Host "Changelog File: $(if ($ChangelogFile) { $ChangelogFile } else { '无（本次 OTA 更新说明留空）' })"
Write-Host "Changelog API: $(if ($ChangelogApiBaseUrl) { '命令行已设置' } elseif ($env:BG_CHANGELOG_API_BASE_URL) { 'BG_CHANGELOG_API_BASE_URL 已设置' } elseif ($ChangelogFile -and (Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA 'BoardGame\release\publisher.xml'))) { '使用 SSH 本机隧道' } elseif ($env:VITE_BACKEND_URL) { 'VITE_BACKEND_URL 已设置' } else { '未配置（未提供日志文件时无需配置）' })"
Write-Host "Deploy Preview: $DeployPreview"
Write-Host "Preview Remote: $PreviewHostName"
Write-Host "Preview ProjectDir: $PreviewProjectDir"
Write-Host "Skip OTA: $SkipOta"
Write-Host "Command: node $($nodeArgs -join ' ')"

$tunnel = $null
try {
  $credentialPath = Join-Path $env:LOCALAPPDATA 'BoardGame\release\publisher.xml'
  if ($ChangelogFile -and -not $DryRun -and (Test-Path -LiteralPath $credentialPath)) {
    if (-not $env:BG_CHANGELOG_ACCOUNT -and -not $env:BG_ADMIN_EMAIL -and -not $env:ADMIN_EMAIL) {
      $credential = Import-Clixml -LiteralPath $credentialPath
      $env:BG_CHANGELOG_ACCOUNT = $credential.UserName
      $env:BG_CHANGELOG_PASSWORD = $credential.GetNetworkCredential().Password
    }
    $configuredApi = if ($ChangelogApiBaseUrl) { $ChangelogApiBaseUrl } else { $env:BG_CHANGELOG_API_BASE_URL }
    if ($configuredApi) {
      $apiUri = [Uri]$configuredApi
      if ($apiUri.Scheme -ne 'https' -and -not ($apiUri.Scheme -eq 'http' -and $apiUri.IsLoopback)) {
        throw '更新日志凭据只能通过 HTTPS 或本机隧道发送。'
      }
    }
    if (-not $configuredApi) {
      $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
      $listener.Start()
      $port = $listener.LocalEndpoint.Port
      $listener.Stop()
      $forward = "127.0.0.1:${port}:127.0.0.1:18081"
      $tunnel = Start-Process -FilePath 'ssh' -ArgumentList @('-N', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes', '-o', 'ConnectTimeout=10', '-L', $forward, $HostName) -WindowStyle Hidden -PassThru
      $ready = $false
      for ($attempt = 0; $attempt -lt 40; $attempt++) {
        if ($tunnel.HasExited) { break }
        $client = [Net.Sockets.TcpClient]::new()
        try { $client.Connect('127.0.0.1', $port); $ready = $true; break } catch { Start-Sleep -Milliseconds 250 } finally { $client.Dispose() }
      }
      if (-not $ready) { throw '无法建立更新日志 SSH 隧道，未启动部署。' }
      $env:BG_CHANGELOG_API_BASE_URL = "http://127.0.0.1:$port"
    }
  }
  node @nodeArgs
  $exitCode = $LASTEXITCODE
} finally {
  if ($tunnel -and -not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id }
}
exit $exitCode
