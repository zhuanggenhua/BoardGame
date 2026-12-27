@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "src=scripts\assets\backup-server-assets.sh"
set "log=%TEMP%\BoardGame-R2-Keep-One.log"
echo Installing weekly retention and verifying a fresh backup. Keep this window open.
echo Log: %log%
if not exist "%src%" (
    echo Missing backup script. No changes. > "%log%"
    type "%log%"
    exit /b 2
)
call ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=12 -o ServerAliveInterval=30 admin@8.148.71.102 "set -eu; f=$(mktemp); trap 'rm -f -- $f' EXIT; sed 's/\r$//' > $f; grep -qx '# END weekly backup' $f; bash -n $f; bash $f --install" < "%src%" > "%log%" 2>&1
set "rc=%errorlevel%"
type "%log%"
if not "%rc%"=="0" (
    echo FAILED. Check the log. Cleanup was not confirmed.
    exit /b %rc%
)
findstr /B /C:"assetWeeklyBackup=completed " "%log%" >nul || exit /b 3
echo SUCCESS. One verified weekly backup remains.
exit /b 0
