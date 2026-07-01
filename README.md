# 游戏互评平台

游戏互评平台是一个面向课堂或教学活动的 Web 应用，用于收集学生 Unity WebGL 游戏作品，支持预热展示、在线试玩、匿名互评、教师管理、评分汇总导出和上传处理状态追踪。

## 功能概览

- 学生/教师/超级管理员登录与权限控制
- Unity WebGL ZIP 上传、校验、解压和发布
- 游戏预热页、试玩页、评分与评论
- 教师后台、作品管理、用户管理、评分导出
- 阿里云 OSS 直传与 WebGL 静态资源托管支持
- Docker Compose 一键部署 MySQL、后端 API 和前端 Nginx

## 技术栈

| 模块 | 技术 |
| --- | --- |
| 前端 | React 18、TypeScript、Vite、React Router、Tailwind CSS、Axios |
| 后端 | Node.js 22、Express、TypeScript、Zod、JWT、bcrypt |
| 数据库 | MySQL 8 |
| 文件处理 | Multer、adm-zip、unzipper、ExcelJS |
| 对象存储 | 阿里云 OSS / STS 临时凭证 |
| 测试 | Vitest、Playwright、Node test runner |
| 部署 | Docker、Docker Compose、Nginx |

## 项目结构

```text
.
├── backend/                 # Express API、数据库初始化、上传处理、业务测试
├── frontend/                # React 前端应用与 Nginx 配置
├── docs/                    # 使用手册、部署清单、故障排查文档
├── scripts/                 # 部署、巡检、OSS 配置辅助脚本
├── tests/                   # E2E、契约、清理、负载测试
├── docker-compose.yml       # 生产/服务器部署编排
├── docker-compose.test.yml  # 集成测试依赖编排
├── .env.example             # 生产环境变量模板
└── .env.test.example        # 测试环境变量模板
```

## 本地运行指南

### 1. 准备环境

- Node.js 22 或兼容版本
- npm
- MySQL 8
- Docker Desktop 或 Docker Engine，可选但推荐

### 2. 安装依赖

```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

### 3. 配置环境变量

复制根目录示例文件：

```bash
cp .env.example .env
```

本地开发时至少确认这些值：

```env
JWT_SECRET=replace_with_a_long_random_secret
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_DATABASE=game_review
MYSQL_USER=game_review
MYSQL_PASSWORD=replace_with_game_review_password
CORS_ORIGINS=http://localhost:3000,http://localhost:5173
```

如果暂时不用 OSS，可先留空 `ALIYUN_OSS_*`，但 WebGL 大文件直传能力需要完整配置 OSS bucket、STS role、AccessKey 和 CORS。

### 4. 初始化数据库

确保 MySQL 中已创建数据库和账号后执行：

```bash
npm --prefix backend run init-db
```

如果需要创建第一个超级管理员：

```bash
SUPERADMIN_ID=admin SUPERADMIN_NAME=管理员 SUPERADMIN_PASSWORD=ChangeMe123 npm --prefix backend run create-superadmin
```

Windows PowerShell 写法：

```powershell
$env:SUPERADMIN_ID="admin"
$env:SUPERADMIN_NAME="管理员"
$env:SUPERADMIN_PASSWORD="ChangeMe123"
npm --prefix backend run create-superadmin
```

### 5. 启动开发服务

后端：

```bash
npm --prefix backend run dev
```

前端：

```bash
npm --prefix frontend run dev
```

默认访问：

- 前端开发服务：http://localhost:3000
- 后端健康检查：http://localhost:3001/health/ready

### 6. 常用检查

```bash
npm run typecheck
npm run test:unit
npm --prefix frontend run build
npm --prefix backend run build
```

需要 API 集成测试时，先复制 `.env.test.example` 为 `.env.test`，再启动 `docker-compose.test.yml` 中的测试数据库。

## Docker 本地预览

```bash
cp .env.example .env
docker volume create game-review-game-assets
docker compose up -d --build
```

默认端口：

- 前端：http://localhost
- 后端：http://localhost:8080
- MySQL：仅容器网络内访问

查看状态：

```bash
docker compose ps
docker compose logs -f backend
```

停止服务：

```bash
docker compose down
```

## 部署到新服务器

以下流程适用于一台全新的 Linux 服务器，推荐 Ubuntu 22.04/24.04 或 Debian 12。

### 1. 安装系统依赖

```bash
sudo apt update
sudo apt install -y git ca-certificates curl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

重新登录 SSH，让 Docker 用户组生效。然后安装 Compose 插件，若系统未自动安装：

```bash
sudo apt install -y docker-compose-plugin
```

### 2. 拉取项目

```bash
git clone <你的 GitHub 仓库地址> game-review-platform
cd game-review-platform
```

### 3. 创建生产环境变量

```bash
cp .env.example .env
nano .env
```

生产环境必须修改：

```env
FRONTEND_PORT=80
BACKEND_PORT=8080
JWT_SECRET=至少32位的随机字符串
MYSQL_ROOT_PASSWORD=强密码
MYSQL_PASSWORD=强密码
CORS_ORIGINS=https://你的域名
```

如启用 OSS 直传，还要配置：

```env
ALIYUN_OSS_REGION=oss-cn-hangzhou
ALIYUN_OSS_BUCKET=你的 bucket
ALIYUN_OSS_PLAY_BASE_URL=https://你的 WebGL/CDN 域名
ALIYUN_OSS_INTERNAL_ENDPOINT=https://你的 bucket 内网 endpoint
ALIYUN_OSS_STS_ROLE_ARN=你的 STS Role ARN
ALIYUN_ACCESS_KEY_ID=你的 AccessKey ID
ALIYUN_ACCESS_KEY_SECRET=你的 AccessKey Secret
```

OSS CORS 需要允许前端域名使用 `PUT`、`POST`、`GET`、`HEAD`，并允许 `authorization`、`x-oss-security-token`、`content-type` 等请求头。

### 4. 创建运行时卷并启动

`docker-compose.yml` 使用外部卷保存上传后的游戏文件，首次部署需要先创建：

```bash
docker volume create game-review-game-assets
docker compose up -d --build
```

后端容器启动时会自动执行数据库表结构初始化：

```bash
node dist/utils/initDb.js && node dist/server.js
```

### 5. 创建第一个超级管理员

```bash
docker compose exec backend sh -lc 'SUPERADMIN_ID=admin SUPERADMIN_NAME=管理员 SUPERADMIN_PASSWORD=ChangeMe123 node dist/cli/createSuperadmin.js'
```

创建后请立即登录并修改初始密码。

### 6. 配置域名和 HTTPS

如果服务器直接暴露 80 端口，可将域名 A 记录指向服务器公网 IP。生产环境建议在服务器前面增加 HTTPS 反向代理，例如 Nginx、Caddy 或云厂商负载均衡，并将 `.env` 中的 `CORS_ORIGINS` 改成真实 HTTPS 域名。

如果用外部 Nginx 终止 HTTPS，可转发到：

- 前端：`http://127.0.0.1:${FRONTEND_PORT}`
- 后端健康检查：`http://127.0.0.1:${BACKEND_PORT}/health/ready`

### 7. 更新版本

```bash
git pull
docker compose up -d --build
docker compose ps
```

### 8. 备份与迁移

MySQL 数据在 `mysql-data` Docker volume 中，上传的本地游戏文件在 `game-review-game-assets` volume 中。迁移服务器前至少备份：

```bash
docker compose exec mysql sh -lc 'mysqldump -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"' > game_review.sql
docker run --rm -v game-review-game-assets:/data -v "$PWD":/backup alpine tar czf /backup/game-assets.tgz -C /data .
```

在新服务器恢复后再执行 `docker compose up -d --build`。

## 维护说明

- 不要提交 `.env`、`.env.test`、`node_modules/`、`dist/`、`output/` 或上传后的 WebGL 文件。
- 修改依赖后提交对应的 `package-lock.json`。
- 上线前至少执行 `npm run typecheck`、前后端 build 和关键测试。
- 更多教师/学生使用说明见 `docs/TEACHER_MANUAL.md`、`docs/STUDENT_MANUAL.md`、`docs/FAQ.md`。
