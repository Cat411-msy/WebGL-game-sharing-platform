# 本地项目发布到服务器操作说明

本文记录如何把当前本地项目 `D:\v1_1` 发布到线上服务器 `YOUR_SERVER_IP_OR_DOMAIN`，流程与本次发布一致：本地打包源码，上传到服务器，保留线上 `.env` 和数据库/游戏资源卷，重新构建并启动 Docker 服务。

## 1. 发布前检查

在本地 PowerShell 进入项目目录：

```powershell
cd D:\v1_1
```

先确认本地构建和关键测试通过：

```powershell
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix backend test -- --run test/unit/ratingControllerPrivacy.test.ts
npm --prefix frontend test -- --run src/test/game-detail-rating.test.tsx
```

确认可以免密 SSH 到服务器：

```powershell
$key="$env:USERPROFILE\.ssh\game_review_deploy_ed25519"
ssh -i $key -o BatchMode=yes -o StrictHostKeyChecking=accept-new root@YOUR_SERVER_IP_OR_DOMAIN "echo ssh-ok"
```

看到 `ssh-ok` 才继续。

## 2. 打包本地源码

不要把 `node_modules`、`dist`、`.git` 打进去：

```powershell
$archive="$env:TEMP\game-review-platform-deploy.tar.gz"
if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive -Force }

tar `
  --exclude="./backend/node_modules" `
  --exclude="./backend/dist" `
  --exclude="./frontend/node_modules" `
  --exclude="./frontend/dist" `
  --exclude="./node_modules" `
  --exclude="./.git" `
  -czf $archive `
  -C "D:\v1_1" .

Get-Item -LiteralPath $archive
```

## 3. 上传到服务器

优先用 `scp -O`：

```powershell
$key="$env:USERPROFILE\.ssh\game_review_deploy_ed25519"
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "mkdir -p /tmp/game-review-upload"
scp -O -i $key -o BatchMode=yes $archive root@YOUR_SERVER_IP_OR_DOMAIN:/tmp/game-review-upload/app.tar.gz
```

如果 `scp` 很慢或超时，可以用 base64 兜底上传：

```powershell
$b64="$env:TEMP\game-review-platform-deploy.tar.gz.b64"
[IO.File]::WriteAllText(
  $b64,
  [Convert]::ToBase64String([IO.File]::ReadAllBytes($archive)),
  [Text.Encoding]::ASCII
)

$cmd = 'type "' + $b64 + '" | ssh -i "' + $key + '" -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "cat > /tmp/game-review-upload/app.tar.gz.b64"'
cmd /c $cmd

ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "base64 -d /tmp/game-review-upload/app.tar.gz.b64 > /tmp/game-review-upload/app.tar.gz"
```

上传后校验本地和远端 SHA256 一致：

```powershell
Get-FileHash -Algorithm SHA256 $archive
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "sha256sum /tmp/game-review-upload/app.tar.gz"
```

## 4. 服务器解压并发布

执行远端发布命令。这个步骤会：

- 备份并恢复线上 `.env`
- 删除旧源码并解压新源码
- 使用新的 `IMAGE_TAG` 构建 backend/frontend 镜像
- 重启 backend/frontend
- 不删除 MySQL 数据卷
- 不删除游戏资源卷 `game-review-game-assets`

把 `IMAGE_TAG` 换成当前时间，例如 `20260625150900`：

```powershell
$tag = Get-Date -Format "yyyyMMddHHmmss"
$remote = @"
set -e
REMOTE_DIR=/opt/game-review-platform
ARCHIVE=/tmp/game-review-upload/app.tar.gz
ENV_BACKUP=/tmp/game-review-platform.env.backup
mkdir -p "`$REMOTE_DIR"
if [ -f "`$REMOTE_DIR/.env" ]; then cp "`$REMOTE_DIR/.env" "`$ENV_BACKUP"; fi
find "`$REMOTE_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +
tar -xzf "`$ARCHIVE" -C "`$REMOTE_DIR"
if [ -f "`$ENV_BACKUP" ]; then cp "`$ENV_BACKUP" "`$REMOTE_DIR/.env"; fi
cd "`$REMOTE_DIR"
export IMAGE_TAG=$tag
docker compose build backend frontend
docker compose up -d backend frontend
docker compose ps
"@

$remote | ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN 'bash -s'
```

如果最后出现类似 `unknown docker command: "compose ps\r"`，通常是 Windows 换行造成的，前面的 build/up 可能已经成功。再单独执行：

```powershell
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "cd /opt/game-review-platform && docker compose ps"
```

## 5. 发布后验证

检查容器状态：

```powershell
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "cd /opt/game-review-platform && docker compose ps"
```

确认 backend 是新镜像 tag，且状态为 `healthy`。

检查后端健康：

```powershell
Invoke-WebRequest -UseBasicParsing http://YOUR_SERVER_IP_OR_DOMAIN/health/ready -TimeoutSec 20
```

应返回：

```json
{"status":"ready"}
```

检查首页：

```powershell
Invoke-WebRequest -UseBasicParsing http://YOUR_SERVER_IP_OR_DOMAIN/ -TimeoutSec 20
```

检查公开 API：

```powershell
Invoke-WebRequest -UseBasicParsing http://YOUR_SERVER_IP_OR_DOMAIN/api/games -TimeoutSec 20
```

如果这次发布涉及匿名评价，可以额外验证：

```powershell
$ratings = (Invoke-WebRequest -UseBasicParsing http://YOUR_SERVER_IP_OR_DOMAIN/api/ratings/17 -TimeoutSec 20).Content | ConvertFrom-Json
$ratings | Select-Object -First 3 score,user_name,comment | Format-List
"count=$($ratings.Count)"
"nonAnonymous=$(@($ratings | Where-Object { $_.user_name -ne '匿名用户' }).Count)"
```

`nonAnonymous=0` 表示用户端公开评价已全部匿名。

## 6. 清理临时文件

发布成功后清理服务器临时包：

```powershell
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "rm -f /tmp/game-review-upload/app.tar.gz /tmp/game-review-upload/app.tar.gz.b64"
```

## 7. 常见问题

### SSH 提示 Permission denied

说明当前机器没有使用正确部署密钥。确认密钥存在：

```powershell
Get-ChildItem $env:USERPROFILE\.ssh
```

应能看到：

```text
game_review_deploy_ed25519
game_review_deploy_ed25519.pub
```

并且 SSH 命令必须带：

```powershell
-i $env:USERPROFILE\.ssh\game_review_deploy_ed25519
```

### scp 上传卡住

先杀掉本地残留 SSH/SCP：

```powershell
Get-Process ssh,scp -ErrorAction SilentlyContinue | Stop-Process -Force
```

再杀掉服务器残留传输进程：

```powershell
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "pkill -f 'scp -t /tmp/game-review-upload' || true; pkill -f 'sftp-server' || true; pkill -f 'cat > /tmp/game-review-upload' || true"
```

然后改用 base64 兜底上传。

### 容器启动失败

查看后端日志：

```powershell
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "cd /opt/game-review-platform && docker compose logs --tail=100 backend"
```

常见原因是 `.env` 缺少必填变量，例如 `JWT_SECRET`、`MYSQL_PASSWORD`、`CORS_ORIGINS`。正常发布流程会保留原 `.env`，不要覆盖成模板。

### 回滚

如果新版本有问题，先查看旧镜像 tag：

```powershell
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "docker images | grep game-review"
```

然后在 `/opt/game-review-platform` 下指定旧 `IMAGE_TAG` 重启：

```powershell
ssh -i $key -o BatchMode=yes root@YOUR_SERVER_IP_OR_DOMAIN "cd /opt/game-review-platform && IMAGE_TAG=旧tag docker compose up -d backend frontend"
```

回滚不会影响 MySQL 数据和游戏资源卷。
