$ErrorActionPreference = 'Continue'
$Host.UI.RawUI.WindowTitle = 'Route 1 Final Verification'
Set-Location 'D:\v1_1'
$env:E2E_WEBGL_ZIP = 'D:\v1_1\output\htmlgame-3d-boxes.zip'

$logPath = 'output\e2e-last.log'
Remove-Item -LiteralPath $logPath -Force -ErrorAction SilentlyContinue

python scripts\verify_route1.py 2>&1 | Tee-Object -FilePath $logPath
$exitCode = $LASTEXITCODE

Write-Host ''
if ($exitCode -eq 0) {
    Write-Host 'E2E succeeded.' -ForegroundColor Green
} else {
    Write-Host "E2E failed with exit code $exitCode." -ForegroundColor Red
}

Write-Host 'Please leave this window open.'
Read-Host 'Press Enter only after Codex has read the result'
