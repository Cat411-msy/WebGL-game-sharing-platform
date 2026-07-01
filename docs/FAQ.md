# 常见问题排查

## 目录

1. [WebGL 加载失败](#1-webgl-加载失败)
2. [MIME 类型错误](#2-mime-类型错误)
3. [文件上传问题](#3-文件上传问题)
4. [登录认证问题](#4-登录认证问题)
5. [评分功能问题](#5-评分功能问题)
6. [部署相关问题](#6-部署相关问题)
7. [性能优化建议](#7-性能优化建议)

---

## 1. WebGL 加载失败

### 现象
- 游戏试玩区域显示空白
- 控制台报错 "Failed to load .wasm file"
- 游戏加载进度条卡住

### 原因分析

#### 1.1 浏览器不支持 WebGL
**检查方法**：
- 打开 https://get.webgl.org/
- 如果显示 "Your browser supports WebGL"，则支持

**解决方案**：
- 使用 Chrome 90+、Firefox 88+、Edge 90+
- 更新浏览器版本
- 检查是否禁用了 WebGL（浏览器设置）

#### 1.2 MIME 类型配置错误
**检查方法**：
- 打开浏览器开发者工具 (F12)
- Network 标签页查看 .wasm 文件请求
- 检查 Response Headers 中的 Content-Type

**正确配置**：
```
.wasm → application/wasm
.data → application/octet-stream
.unityweb → application/octet-stream
```

**解决方案**：
- 检查 Express/Nginx MIME 类型配置
- 参考 `backend/src/server.ts` 或 `nginx.conf`

#### 1.3 跨域问题
**现象**：
- 控制台报错 "Cross-Origin" 相关错误

**解决方案**：
- 确保服务器设置以下响应头：
  ```
  Cross-Origin-Embedder-Policy: require-corp
  Cross-Origin-Opener-Policy: same-origin
  ```
- 检查 iframe sandbox 属性配置

#### 1.4 文件路径错误
**检查方法**：
- 检查 `/games/{gameId}/index.html` 是否可访问
- 检查 Build 目录是否存在

**解决方案**：
- 确认 ZIP 解压成功
- 检查 `public/games/{gameId}/` 目录结构

---

## 2. MIME 类型错误

### 现象
- .wasm 文件 Content-Type 显示为 text/plain
- 游戏无法加载资源

### Express 配置检查

**检查文件**：`backend/src/server.ts`

```typescript
const mimeTypes: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.unityweb': 'application/octet-stream',
  '.json': 'application/json',
  '.html': 'text/html',
  '.js': 'application/javascript',
};

app.use('/games', express.static(uploadPath, {
  setHeaders: (res, filePath) => {
    const ext = path.extname(filePath);
    if (mimeTypes[ext]) {
      res.setHeader('Content-Type', mimeTypes[ext]);
    }
  },
}));
```

### Nginx 配置检查

**检查文件**：`nginx.conf`

```nginx
location /games/ {
    # MIME 类型配置
    types {
        application/wasm wasm;
        application/octet-stream data unityweb;
        application/json json;
        application/javascript js;
    }
    
    # CORS 头
    add_header Cross-Origin-Embedder-Policy require-corp;
    add_header Cross-Origin-Opener-Policy same-origin;
}
```

### 验证方法
```bash
curl -I http://localhost:8080/games/1/Build/game.wasm
# 应返回 Content-Type: application/wasm
```

---

## 3. 文件上传问题

### 现象
- 上传 ZIP 文件失败
- 解压失败报错

### 常见错误

#### 3.1 文件大小超限
**错误信息**：`文件大小超过限制（最大 200MB）`

**解决方案**：
- 压缩 ZIP 文件（减小资源体积）
- 优化 Unity 构建设置（压缩格式）

#### 3.2 缺少 index.html
**错误信息**：`解压后的文件不包含 index.html`

**解决方案**：
- 确认 Unity WebGL 构建输出完整
- 检查 ZIP 文件结构

#### 3.3 恶意文件路径
**错误信息**：`检测到恶意文件路径`

**解决方案**：
- 确保 ZIP 内文件路径正常
- 不包含 `../` 或绝对路径

#### 3.4 ZIP 格式错误
**错误信息**：`解压文件失败`

**解决方案**：
- 使用标准 ZIP 格式（非 7z、rar）
- 重新构建并打包

### 调试方法
```bash
# 检查 ZIP 文件结构
unzip -l game.zip

# 应包含：
# index.html
# Build/game.json
# Build/game.data
# Build/game.wasm
# TemplateData/...
```

---

## 4. 登录认证问题

### 现象
- 登录后立即退出
- API 请求返回 401

### 常见错误

#### 4.1 Token 过期
**错误信息**：`无效的token`

**解决方案**：
- Token 有效期 7 天
- 重新登录获取新 Token

#### 4.2 Token 未存储
**检查方法**：
- 浏览器开发者工具 → Application → Local Storage
- 检查是否有 `token` 键

**解决方案**：
- 清除浏览器缓存
- 重新登录

#### 4.3 JWT_SECRET 配置错误
**检查方法**：
- 检查 `backend/.env` 文件
- 确保 `JWT_SECRET` 已设置

**解决方案**：
```bash
# 设置 JWT 密钥
JWT_SECRET=your_secure_random_string_here
```

---

## 5. 评分功能问题

### 现象
- 无法提交评分
- 评分重复提交

### 常见错误

#### 5.1 未登录
**错误信息**：`未授权访问`

**解决方案**：
- 先登录再评分

#### 5.2 重复评分
**错误信息**：`您已对此游戏评过分`

**说明**：
- 每个用户对每个游戏只能评分一次
- 这是正常限制

#### 5.3 游戏未上线
**错误信息**：`游戏未上线，无法评分`

**解决方案**：
- 等待教师审批上线
- 只能对已上线游戏评分

---

## 6. 部署相关问题

### 现象
- 服务启动失败
- 端口冲突

### 常见错误

#### 6.1 Node.js 版本过低
**错误信息**：`SyntaxError: Unexpected token`

**解决方案**：
- 安装 Node.js v18+
- 检查版本：`node -v`

#### 6.2 端口被占用
**错误信息**：`EADDRINUSE: address already in use`

**解决方案**：
```bash
# 查看端口占用
netstat -ano | findstr :8080   # Windows
lsof -i :8080                  # Linux/macOS

# 更换端口
PORT=3001  # 在 .env 中修改
```

#### 6.3 数据库初始化失败
**错误信息**：`数据库连接失败`

**解决方案**：
```bash
# 创建数据库目录
mkdir -p backend/database

# 运行初始化脚本
cd backend && npm run init-db
```

#### 6.4 PM2 启动失败
**解决方案**：
```bash
# 查看日志
pm2 logs game-review-backend

# 重启服务
pm2 restart game-review-backend

# 删除并重新启动
pm2 delete game-review-backend
pm2 start npm --name "game-review-backend" -- run start
```

---

## 7. 性能优化建议

### 前端优化

#### 7.1 减少游戏包体积
- Unity 构建时选择 Gzip 压缩
- 删除未使用的资源
- 优化纹理尺寸

#### 7.2 启用浏览器缓存
- Nginx 配置 `expires 1h`
- 静态资源缓存

### 后端优化

#### 7.3 数据库优化
- 定期清理旧数据
- 添加索引（如需要）

#### 7.4 并发处理
- 使用 PM2 cluster 模式：
  ```bash
  pm2 start npm --name "game-review-backend" -i max -- run start
  ```

### 服务器优化

#### 7.5 内存配置
- 服务器建议 2GB+ 内存
- WebGL 游戏加载需要较多内存

#### 7.6 网络带宽
- 建议带宽 10Mbps+
- 游戏文件下载需要稳定网络

---

## 快速诊断命令

### 检查服务状态
```bash
pm2 status
curl http://localhost:8080/
```

### 检查数据库
```bash
sqlite3 backend/database/game_review.db ".tables"
```

### 检查文件目录
```bash
ls -la backend/public/games/
ls -la backend/database/
```

### 检查日志
```bash
pm2 logs game-review-backend --lines 100
```

---

## 联系支持

如以上方法无法解决问题：
1. 收集错误日志
2. 记录操作步骤
3. 联系技术支持