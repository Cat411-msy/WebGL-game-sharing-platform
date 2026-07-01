#!/bin/bash

# 游戏互评平台一键部署脚本 (Linux/macOS)
# 使用方法: chmod +x deploy.sh && ./deploy.sh

set -e

echo "=========================================="
echo "  游戏互评平台 - 一键部署脚本"
echo "=========================================="

# 配置变量
FRONTEND_PORT=${FRONTEND_PORT:-3000}
BACKEND_PORT=${BACKEND_PORT:-8080}
NODE_VERSION="18"

# 检测操作系统
OS=$(uname -s)
echo "检测到操作系统: $OS"

# 检测 Node.js
echo ""
echo "[1/6] 检测 Node.js 环境..."
if command -v node &> /dev/null; then
    CURRENT_NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
    echo "已安装 Node.js 版本: $(node -v)"
    if [ "$CURRENT_NODE_VERSION" -lt "$NODE_VERSION" ]; then
        echo "警告: Node.js 版本过低，建议升级到 v${NODE_VERSION}+"
    fi
else
    echo "Node.js 未安装，正在安装..."
    if [ "$OS" == "Darwin" ]; then
        brew install node
    elif [ "$OS" == "Linux" ]; then
        curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | sudo -E bash -
        sudo apt-get install -y nodejs
    fi
fi

# 检测 npm
if ! command -v npm &> /dev/null; then
    echo "npm 未安装，请先安装 Node.js"
    exit 1
fi

# 检测 PM2
echo ""
echo "[2/6] 检测 PM2..."
if ! command -v pm2 &> /dev/null; then
    echo "PM2 未安装，正在安装..."
    npm install -g pm2
fi

# 安装后端依赖
echo ""
echo "[3/6] 安装后端依赖..."
cd backend
if [ ! -f "package.json" ]; then
    echo "错误: backend/package.json 不存在"
    exit 1
fi
npm install
cd ..

# 安装前端依赖
echo ""
echo "[4/6] 安装前端依赖..."
cd frontend
if [ ! -f "package.json" ]; then
    echo "错误: frontend/package.json 不存在"
    exit 1
fi
npm install
cd ..

# 初始化数据库
echo ""
echo "[5/6] 初始化数据库..."
cd backend
if [ -f "src/utils/initDb.ts" ]; then
    npm run init-db || echo "数据库已存在，跳过初始化"
fi
cd ..

# 构建前端
echo ""
echo "[6/6] 构建前端..."
cd frontend
npm run build
cd ..

# 创建必要的目录
echo ""
echo "创建必要的目录..."
mkdir -p backend/public/games/temp
mkdir -p backend/public/games/images
mkdir -p backend/database

# 配置环境变量
echo ""
echo "配置环境变量..."
if [ ! -f "backend/.env" ]; then
    cat > backend/.env << EOF
PORT=${BACKEND_PORT}
JWT_SECRET=game_review_jwt_secret_key_change_in_production
BCRYPT_ROUNDS=10
DATABASE_PATH=./database/game_review.db
UPLOAD_PATH=./public/games
NODE_ENV=production
EOF
    echo "已创建 backend/.env"
fi

# 启动服务
echo ""
echo "=========================================="
echo "  启动服务"
echo "=========================================="

# 停止旧进程
pm2 delete game-review-backend 2>/dev/null || true

# 启动后端
cd backend
pm2 start npm --name "game-review-backend" -- run start
cd ..

echo ""
echo "部署完成!"
echo ""
echo "服务状态:"
pm2 status

echo ""
echo "=========================================="
echo "  访问地址"
echo "=========================================="
echo "后端 API: http://localhost:${BACKEND_PORT}"
echo "前端页面: 请使用 Nginx 或静态服务器托管 frontend/dist 目录"
echo ""
echo "管理命令:"
echo "  查看日志: pm2 logs game-review-backend"
echo "  重启服务: pm2 restart game-review-backend"
echo "  停止服务: pm2 stop game-review-backend"
echo "=========================================="

# 保存 PM2 配置
pm2 save

# 提示设置开机自启
echo ""
echo "提示: 运行 'pm2 startup' 可设置开机自启"