@echo off
chcp 65001 >nul
REM 游戏互评平台一键部署脚本 (Windows)
REM 使用方法: 双击运行或在命令行执行 deploy.bat

echo ==========================================
echo   游戏互评平台 - 一键部署脚本
echo ==========================================

REM 配置变量
set FRONTEND_PORT=3000
set BACKEND_PORT=8080

REM 检测 Node.js
echo.
echo [1/6] 检测 Node.js 环境...
where node >nul 2>nul
if %errorlevel% equ 0 (
    for /f "tokens=*" %%i in ('node -v') do set NODE_VERSION=%%i
    echo 已安装 Node.js 版本: %NODE_VERSION%
) else (
    echo Node.js 未安装!
    echo 请从 https://nodejs.org/ 下载并安装 Node.js v18+
    echo 或运行以下命令安装:
    echo   winget install OpenJS.NodeJS.LTS
    pause
    exit /b 1
)

REM 检测 npm
echo.
echo [2/6] 检测 npm...
where npm >nul 2>nul
if %errorlevel% neq 0 (
    echo npm 未安装，请先安装 Node.js
    pause
    exit /b 1
)
echo npm 已安装

REM 检测 PM2
echo.
echo [3/6] 检测 PM2...
where pm2 >nul 2>nul
if %errorlevel% neq 0 (
    echo PM2 未安装，正在安装...
    npm install -g pm2
)

REM 安装后端依赖
echo.
echo [4/6] 安装后端依赖...
cd backend
if not exist package.json (
    echo 错误: backend\package.json 不存在
    pause
    exit /b 1
)
call npm install
cd ..

REM 安装前端依赖
echo.
echo [5/6] 安装前端依赖...
cd frontend
if not exist package.json (
    echo 错误: frontend\package.json 不存在
    pause
    exit /b 1
)
call npm install
cd ..

REM 初始化数据库
echo.
echo [6/6] 初始化数据库...
cd backend
if exist src\utils\initDb.ts (
    call npm run init-db
    if %errorlevel% neq 0 (
        echo 数据库可能已存在，继续...
    )
)
cd ..

REM 构建前端
echo.
echo 构建前端...
cd frontend
call npm run build
if %errorlevel% neq 0 (
    echo 前端构建失败!
    pause
    exit /b 1
)
cd ..

REM 创建必要的目录
echo.
echo 创建必要的目录...
if not exist backend\public\games\temp mkdir backend\public\games\temp
if not exist backend\public\games\images mkdir backend\public\games\images
if not exist backend\database mkdir backend\database

REM 配置环境变量
echo.
echo 配置环境变量...
if not exist backend\.env (
    (
        echo PORT=%BACKEND_PORT%
        echo JWT_SECRET=game_review_jwt_secret_key_change_in_production
        echo BCRYPT_ROUNDS=10
        echo DATABASE_PATH=./database/game_review.db
        echo UPLOAD_PATH=./public/games
        echo NODE_ENV=production
    ) > backend\.env
    echo 已创建 backend\.env
)

REM 启动服务
echo.
echo ==========================================
echo   启动服务
echo ==========================================

REM 停止旧进程
call pm2 delete game-review-backend >nul 2>nul

REM 启动后端
cd backend
call pm2 start npm --name "game-review-backend" -- run start
cd ..

echo.
echo 部署完成!
echo.
echo 服务状态:
call pm2 status

echo.
echo ==========================================
echo   访问地址
echo ==========================================
echo 后端 API: http://localhost:%BACKEND_PORT%
echo 前端页面: 请使用 Nginx 或静态服务器托管 frontend\dist 目录
echo.
echo 管理命令:
echo   查看日志: pm2 logs game-review-backend
echo   重启服务: pm2 restart game-review-backend
echo   停止服务: pm2 stop game-review-backend
echo ==========================================

REM 保存 PM2 配置
call pm2 save

echo.
echo 提示: 运行 'pm2 startup' 可设置开机自启
echo.
pause