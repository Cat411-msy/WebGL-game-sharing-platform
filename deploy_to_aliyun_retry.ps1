param(
  [string]$ServerIp = "YOUR_SERVER_IP_OR_DOMAIN",
  [string]$User = "root",
  [string]$RemoteDir = "/opt/game-review-platform",
  [string]$ArchivePath = "$env:TEMP\game-review-platform-deploy.tar.gz"
)

$ErrorActionPreference = "Stop"
$SshOptions = @(
  "-o", "PubkeyAuthentication=no",
  "-o", "PreferredAuthentications=password",
  "-o", "NumberOfPasswordPrompts=1",
  "-o", "StrictHostKeyChecking=accept-new"
)

function Step($Message) {
  Write-Host ""
  Write-Host "==== $Message ====" -ForegroundColor Cyan
}

function RunSsh([string]$Command) {
  & ssh @SshOptions "$User@$ServerIp" $Command
  if ($LASTEXITCODE -ne 0) {
    throw "SSH command failed: $Command"
  }
}

function RunScp([string]$Source, [string]$Target) {
  & scp -O @SshOptions $Source $Target
  if ($LASTEXITCODE -ne 0) {
    throw "SCP failed: $Source -> $Target"
  }
}

Step "1. Package project"
if (Test-Path -LiteralPath $ArchivePath) {
  Remove-Item -LiteralPath $ArchivePath -Force
}

tar `
  --exclude="./backend/node_modules" `
  --exclude="./backend/dist" `
  --exclude="./frontend/node_modules" `
  --exclude="./frontend/dist" `
  --exclude="./.git" `
  -czf $ArchivePath `
  -C "D:\v1_1" .

Write-Host "Archive created: $ArchivePath"

Step "2. Prepare server directory"
RunSsh "mkdir -p '$RemoteDir' /tmp/game-review-upload"

Step "3. Upload project archive"
RunScp $ArchivePath "${User}@${ServerIp}:/tmp/game-review-upload/app.tar.gz"

Step "4. Extract project"
RunSsh "rm -rf '$RemoteDir'/* && tar -xzf /tmp/game-review-upload/app.tar.gz -C '$RemoteDir'"

Step "5. Upload .env"
$localEnvPath = Join-Path (Get-Location) ".env"
$tmpEnv = Join-Path $env:TEMP "game-review-platform.env"

if (Test-Path -LiteralPath $localEnvPath) {
  Copy-Item -LiteralPath $localEnvPath -Destination $tmpEnv -Force
  Write-Host "Using local .env with OSS settings: $localEnvPath"
  RunScp $tmpEnv "${User}@${ServerIp}:${RemoteDir}/.env"
} else {
  Write-Host "No local .env found. Preserving existing remote .env if present." -ForegroundColor Yellow
  $hasRemoteEnv = $false
  try {
    RunSsh "test -f '$RemoteDir/.env'"
    $hasRemoteEnv = $true
  } catch {
    $hasRemoteEnv = $false
  }

  if (-not $hasRemoteEnv) {
    $remoteEnv = @'
FRONTEND_PORT=80
BACKEND_PORT=8080
JWT_SECRET=game_review_change_to_a_long_random_secret_2026
MYSQL_ROOT_PASSWORD=GameReviewRootPassword_2026_change
MYSQL_DATABASE=game_review
MYSQL_USER=game_review
MYSQL_PASSWORD=GameReviewPassword_2026_change
ALIYUN_OSS_REGION=oss-cn-hangzhou
ALIYUN_OSS_BUCKET=replace_with_bucket
ALIYUN_OSS_PLAY_BASE_URL=https://play.example.com
ALIYUN_OSS_STS_ROLE_ARN=acs:ram::1234567890123456:role/replace_with_sts_role
ALIYUN_ACCESS_KEY_ID=replace_with_access_key_id
ALIYUN_ACCESS_KEY_SECRET=replace_with_access_key_secret
MAX_WEBGL_ZIP_SIZE=4294967296
MAX_WEBGL_EXTRACTED_SIZE=8589934592
MAX_WEBGL_FILE_COUNT=20000
WEBGL_PROCESS_CONCURRENCY=1
WEBGL_TEMP_PATH=/tmp/webgl-processing
'@
    Set-Content -LiteralPath $tmpEnv -Value $remoteEnv -Encoding ASCII
    Write-Host "Created template .env because no remote .env exists. Replace OSS placeholders before real uploads." -ForegroundColor Yellow
    RunScp $tmpEnv "${User}@${ServerIp}:${RemoteDir}/.env"
  }
}

Step "6. Install Docker from Ubuntu/Aliyun package source"
$installDocker = @'
set -e
apt-get update
apt-get install -y docker.io docker-compose-v2 || apt-get install -y docker.io docker-compose
systemctl enable docker
systemctl start docker
docker --version
if docker compose version >/dev/null 2>&1; then
  docker compose version
else
  docker-compose --version
fi
'@
RunSsh $installDocker

Step "7. Build and start app"
$startApp = @"
set -e
cd '$RemoteDir'
sed -i 's/const USE_MOCK = true;/const USE_MOCK = false;/' frontend/src/App.tsx
if docker compose version >/dev/null 2>&1; then
  docker compose down || true
  docker compose build
  docker compose up -d
  docker compose ps
else
  docker-compose down || true
  docker-compose build
  docker-compose up -d
  docker-compose ps
fi
"@
RunSsh $startApp

Step "8. Check logs"
RunSsh "cd '$RemoteDir' && (docker compose logs --tail=80 backend || docker-compose logs --tail=80 backend)"

Step "9. Check public API"
Start-Sleep -Seconds 12
try {
  $api = Invoke-WebRequest -UseBasicParsing "http://$ServerIp/api/games" -TimeoutSec 30
  Write-Host "API check: HTTP $($api.StatusCode), body: $($api.Content)" -ForegroundColor Green
  $index = Invoke-WebRequest -UseBasicParsing "http://$ServerIp/" -TimeoutSec 30
  if ($index.Content -notmatch "assets/") {
    Write-Host "Frontend check warning: index.html did not reference built assets." -ForegroundColor Yellow
  }
  RunSsh "cd '$RemoteDir' && grep -R 'upload-session' -n frontend/dist backend/dist >/dev/null && grep -R 'ali-oss' -n frontend/dist >/dev/null"
  Write-Host "Bundle check: upload-session and ali-oss are present in deployed build." -ForegroundColor Green
} catch {
  Write-Host "API check failed: $($_.Exception.Message)" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Retry deployment finished." -ForegroundColor Green
Write-Host "Open: http://$ServerIp"
Read-Host "Press Enter to close"
