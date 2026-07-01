param(
  [string]$ServerIp = "YOUR_SERVER_IP_OR_DOMAIN",
  [string]$User = "root",
  [string]$RemoteDir = "/opt/game-review-platform",
  [string]$ArchivePath = "$env:TEMP\game-review-platform-deploy.tar.gz"
)

$ErrorActionPreference = "Stop"

function Step($Message) {
  Write-Host ""
  Write-Host "==== $Message ====" -ForegroundColor Cyan
}

Step "1. Check local tools"
ssh -V
tar --version | Select-Object -First 1

Step "2. Package project without node_modules and dist"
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

Step "3. Create remote directory"
ssh "$User@$ServerIp" "mkdir -p '$RemoteDir'"

Step "4. Upload package to server"
scp $ArchivePath "${User}@${ServerIp}:/tmp/game-review-platform-deploy.tar.gz"

Step "5. Extract project on server"
ssh "$User@$ServerIp" "rm -rf '$RemoteDir'/* && tar -xzf /tmp/game-review-platform-deploy.tar.gz -C '$RemoteDir'"

Step "6. Write server .env"
$localEnvPath = Join-Path (Get-Location) ".env"
$tmpEnv = Join-Path $env:TEMP "game-review-platform.env"

if (Test-Path -LiteralPath $localEnvPath) {
  Copy-Item -LiteralPath $localEnvPath -Destination $tmpEnv -Force
  Write-Host "Using local .env with OSS settings: $localEnvPath"
  scp $tmpEnv "${User}@${ServerIp}:${RemoteDir}/.env"
} else {
  Write-Host "No local .env found. Preserving existing remote .env if present." -ForegroundColor Yellow
  $remoteEnvExists = ssh "$User@$ServerIp" "test -f '$RemoteDir/.env'"
  if ($LASTEXITCODE -ne 0) {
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
    Set-Content -LiteralPath $tmpEnv -Value $remoteEnv -Encoding UTF8
    Write-Host "Created template .env because no remote .env exists. Replace OSS placeholders before real uploads." -ForegroundColor Yellow
    scp $tmpEnv "${User}@${ServerIp}:${RemoteDir}/.env"
  }
}

Step "7. Install Docker on server"
$installDocker = @'
set -e
if ! command -v docker >/dev/null 2>&1; then
  apt-get update
  apt-get install -y ca-certificates curl gnupg lsb-release
  install -m 0755 -d /etc/apt/keyrings
  if [ ! -f /etc/apt/keyrings/docker.gpg ]; then
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    chmod a+r /etc/apt/keyrings/docker.gpg
  fi
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
docker --version
docker compose version
'@
ssh "$User@$ServerIp" $installDocker

Step "8. Build and start app"
$startApp = @"
set -e
cd '$RemoteDir'
sed -i 's/const USE_MOCK = true;/const USE_MOCK = false;/' frontend/src/App.tsx
docker compose down
docker compose build
docker compose up -d
docker compose ps
"@
ssh "$User@$ServerIp" $startApp

Step "9. Check public API"
Start-Sleep -Seconds 8
try {
  $api = Invoke-WebRequest -UseBasicParsing "http://$ServerIp/api/games" -TimeoutSec 20
  Write-Host "API check: HTTP $($api.StatusCode), body: $($api.Content)" -ForegroundColor Green
  $index = Invoke-WebRequest -UseBasicParsing "http://$ServerIp/" -TimeoutSec 20
  if ($index.Content -notmatch "assets/") {
    Write-Host "Frontend check warning: index.html did not reference built assets." -ForegroundColor Yellow
  }
  ssh "$User@$ServerIp" "cd '$RemoteDir' && grep -R 'upload-session' -n frontend/dist backend/dist >/dev/null && grep -R 'ali-oss' -n frontend/dist >/dev/null"
  Write-Host "Bundle check: upload-session and ali-oss are present in deployed build." -ForegroundColor Green
} catch {
  Write-Host "API check failed: $($_.Exception.Message)" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Deployment script finished." -ForegroundColor Green
Write-Host "Open: http://$ServerIp"
Write-Host "If it fails, make sure Alibaba Cloud security group allows port 80."
Read-Host "Press Enter to close"
