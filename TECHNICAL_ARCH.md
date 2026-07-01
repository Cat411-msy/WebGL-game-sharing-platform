## 游戏互评平台 - 技术架构设计文档

---

## 1. 系统架构图

### 1.1 模块划分

```mermaid
graph TB
    subgraph 前端层
        A[React 前端应用]
        B[静态资源托管]
    end
    
    subgraph 后端层
        C[Express API 网关]
        D[用户认证模块]
        E[游戏管理模块]
        F[评分模块]
        G[预热统计模块]
    end
    
    subgraph 数据层
        H[MySQL 数据库]
        I[WebGL 文件存储]
    end
    
    A --> C
    B --> C
    C --> D
    C --> E
    C --> F
    C --> G
    D --> H
    E --> H
    E --> I
    F --> H
    G --> H
```

### 1.2 数据流说明

| 流程 | 数据流路径 |
|------|------------|
| 用户登录 | 前端 → API网关 → 认证模块 → 数据库 → 返回JWT |
| 游戏上传 | 前端 → API网关 → 游戏管理 → 文件存储 → 数据库 |
| 预热展示 | 前端 → API网关 → 游戏管理 → 预热统计 → 数据库 |
| 游戏试玩 | 前端 → 静态资源托管（WebGL文件） |
| 评分提交 | 前端 → API网关 → 评分模块 → 数据库 |

---

## 2. 数据库 ER 图

### 2.1 实体关系

```mermaid
erDiagram
    USER ||--o{ GAME : creates
    GAME ||--o{ PREHEAT_STATS : has
    GAME ||--o{ RATING : receives
    USER ||--o{ RATING : submits
    
    USER {
        INT id PK "主键"
        TEXT email UK "邮箱/学号"
        TEXT password "加密密码"
        TEXT name "用户姓名"
        TEXT role "teacher/student"
        DATETIME created_at "创建时间"
        DATETIME updated_at "更新时间"
    }
    
    GAME {
        INT id PK "主键"
        TEXT title "游戏标题"
        TEXT category "游戏分类"
        TEXT icon_path "图标路径"
        TEXT description "游戏简介"
        TEXT status "preheat/online/offline"
        TEXT webgl_path "WebGL目录路径"
        INT author_id FK "作者ID"
        DATETIME created_at "创建时间"
        DATETIME updated_at "更新时间"
        DATETIME online_at "上线时间"
    }
    
    PREHEAT_STATS {
        INT id PK "主键"
        INT game_id FK "游戏ID"
        INT click_count "点击量"
        INT interested_count "感兴趣人数"
        INT share_count "分享次数"
        DATETIME updated_at "更新时间"
    }
    
    RATING {
        INT id PK "主键"
        INT game_id FK "游戏ID"
        INT user_id FK "评分用户ID"
        INT score "1-5星"
        TEXT comment "评论内容"
        DATETIME created_at "创建时间"
    }
```

### 2.2 字段详细说明

**USER 表**
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INT | PRIMARY KEY AUTO_INCREMENT | 用户唯一标识 |
| email | TEXT | UNIQUE NOT NULL | 登录账号（学号或邮箱） |
| password | TEXT | NOT NULL | BCrypt加密密码 |
| name | TEXT | NOT NULL | 用户姓名 |
| role | TEXT | NOT NULL DEFAULT 'student' | 角色：teacher/student |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

**GAME 表**
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INT | PRIMARY KEY AUTO_INCREMENT | 游戏唯一标识 |
| title | TEXT | NOT NULL | 游戏标题 |
| category | TEXT | NOT NULL | 分类标签 |
| icon_path | TEXT | | 图标文件路径 |
| description | TEXT | | 游戏简介 |
| status | TEXT | NOT NULL DEFAULT 'preheat' | 状态：preheat/online/offline |
| webgl_path | TEXT | | WebGL部署目录路径 |
| author_id | INTEGER | FOREIGN KEY | 作者用户ID |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 创建时间 |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 更新时间 |
| online_at | DATETIME | | 上线时间 |

**PREHEAT_STATS 表**
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INT | PRIMARY KEY AUTO_INCREMENT | 统计记录ID |
| game_id | INTEGER | FOREIGN KEY UNIQUE | 关联游戏ID |
| click_count | INTEGER | DEFAULT 0 | 点击量 |
| interested_count | INTEGER | DEFAULT 0 | 感兴趣人数 |
| share_count | INTEGER | DEFAULT 0 | 分享次数 |
| updated_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 更新时间 |

**RATING 表**
| 字段 | 类型 | 约束 | 说明 |
|------|------|------|------|
| id | INT | PRIMARY KEY AUTO_INCREMENT | 评分记录ID |
| game_id | INTEGER | FOREIGN KEY | 关联游戏ID |
| user_id | INTEGER | FOREIGN KEY | 评分用户ID |
| score | INTEGER | NOT NULL CHECK(score BETWEEN 1 AND 5) | 1-5星评分 |
| comment | TEXT | | 评论内容 |
| created_at | DATETIME | DEFAULT CURRENT_TIMESTAMP | 创建时间 |

---

## 3. 目录结构

```
game-review-platform/
├── frontend/                    # React 前端应用
│   ├── src/
│   │   ├── components/          # 公共组件
│   │   │   ├── GameCard.tsx     # 游戏卡片组件
│   │   │   ├── GamePlayer.tsx   # 游戏试玩组件（iframe）
│   │   │   ├── RatingForm.tsx   # 评分表单组件
│   │   │   └── Navbar.tsx       # 导航栏
│   │   ├── pages/               # 页面组件
│   │   │   ├── Home.tsx         # 首页（游戏列表）
│   │   │   ├── GameDetail.tsx   # 游戏详情页
│   │   │   ├── Upload.tsx       # 上传页面
│   │   │   ├── Profile.tsx      # 个人中心
│   │   │   └── Admin.tsx        # 教师后台
│   │   ├── hooks/               # 自定义hooks
│   │   │   └── useAuth.ts       # 认证相关hook
│   │   ├── services/            # API服务
│   │   │   └── api.ts           # 统一API封装
│   │   ├── types/               # TypeScript类型定义
│   │   │   └── index.ts         # 类型声明
│   │   ├── App.tsx              # 根组件
│   │   └── main.tsx             # 入口文件
│   ├── public/                  # 静态资源
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts           # Vite配置
├── backend/                     # Node.js + Express 后端
│   ├── src/
│   │   ├── routes/              # API路由
│   │   │   ├── auth.ts          # 认证路由
│   │   │   ├── games.ts         # 游戏管理路由
│   │   │   ├── ratings.ts       # 评分路由
│   │   │   └── stats.ts         # 统计路由
│   │   ├── controllers/         # 控制器
│   │   │   ├── authController.ts
│   │   │   ├── gameController.ts
│   │   │   ├── ratingController.ts
│   │   │   └── statsController.ts
│   │   ├── middleware/          # 中间件
│   │   │   ├── auth.ts          # JWT认证中间件
│   │   │   └── upload.ts        # 文件上传中间件
│   │   ├── models/              # 数据模型
│   │   │   ├── User.ts
│   │   │   ├── Game.ts
│   │   │   ├── PreheatStats.ts
│   │   │   └── Rating.ts
│   │   ├── utils/               # 工具函数
│   │   │   ├── db.ts            # 数据库连接
│   │   │   └── jwt.ts           # JWT工具
│   │   └── server.ts            # 服务器入口
│   ├── uploads/                 # WebGL文件存储目录
│   │   └── games/               # 游戏文件
│   ├── public/games/            # WebGL文件存储目录
│   ├── package.json
│   └── tsconfig.json
├── docker-compose.yml           # Docker部署配置
├── Dockerfile                   # 后端Dockerfile
└── README.md                    # 项目说明
```

---

## 4. 核心 API 接口清单

### 4.1 认证接口

| URL | 方法 | 功能说明 | 认证要求 |
|-----|------|----------|----------|
| `/api/auth/login` | POST | 用户登录 | 否 |
| `/api/auth/register` | POST | 用户注册 | 否 |
| `/api/auth/me` | GET | 获取当前用户信息 | 是 |

### 4.2 游戏管理接口

| URL | 方法 | 功能说明 | 认证要求 |
|-----|------|----------|----------|
| `/api/games` | GET | 获取游戏列表（支持状态筛选） | 否 |
| `/api/games/:id` | GET | 获取游戏详情 | 否 |
| `/api/games` | POST | 上传新游戏 | 是（学生） |
| `/api/games/:id` | PUT | 更新游戏信息 | 是（作者/教师） |
| `/api/games/:id/status` | PUT | 切换游戏状态 | 是（作者/教师） |
| `/api/games/:id` | DELETE | 删除游戏 | 是（作者/教师） |

### 4.3 预热统计接口

| URL | 方法 | 功能说明 | 认证要求 |
|-----|------|----------|----------|
| `/api/games/:id/stats/click` | POST | 记录点击量 | 否 |
| `/api/games/:id/stats/interested` | POST | 切换感兴趣状态 | 是 |
| `/api/games/:id/stats` | GET | 获取预热统计数据 | 否 |

### 4.4 评分接口

| URL | 方法 | 功能说明 | 认证要求 |
|-----|------|----------|----------|
| `/api/games/:id/ratings` | GET | 获取游戏评分列表 | 否 |
| `/api/games/:id/ratings` | POST | 提交评分评论 | 是（学生） |
| `/api/games/:id/ratings/summary` | GET | 获取评分汇总 | 否 |
| `/api/ratings/export` | GET | 导出评分数据（CSV） | 是（教师） |

### 4.5 教师后台接口

| URL | 方法 | 功能说明 | 认证要求 |
|-----|------|----------|----------|
| `/api/admin/games` | GET | 管理后台游戏列表 | 是（教师） |
| `/api/admin/users` | GET | 获取用户列表 | 是（教师） |
| `/api/admin/users/:id/status` | PUT | 切换用户状态 | 是（教师） |
| `/api/admin/stats` | GET | 获取系统统计数据 | 是（教师） |

---

## 5. Unity WebGL 文件支持

### 5.1 MIME 类型配置

Unity WebGL 导出文件需要配置以下 MIME 类型：

| 文件扩展名 | MIME 类型 | 说明 |
|------------|-----------|------|
| `.html` | text/html | 主入口页面 |
| `.json` | application/json | 配置文件 |
| `.js` | application/javascript | JavaScript代码 |
| `.wasm` | application/wasm | WebAssembly二进制 |
| `.data` | application/octet-stream | 游戏数据文件 |
| `.png` | image/png | 图片资源 |
| `.jpg` / `.jpeg` | image/jpeg | 图片资源 |
| `.gif` | image/gif | 图片资源 |
| `.css` | text/css | 样式文件 |
| `.svg` | image/svg+xml | 矢量图 |

### 5.2 Express 配置

在 `backend/src/server.ts` 中配置静态文件托管和 MIME 类型：

```typescript
import express from 'express';
import path from 'path';

const app = express();

// 自定义MIME类型
app.use(express.static(path.join(__dirname, '../uploads/games'), {
  setHeaders: (res, filePath) => {
    const ext = path.extname(filePath);
    const mimeTypes: Record<string, string> = {
      '.wasm': 'application/wasm',
      '.data': 'application/octet-stream',
      '.json': 'application/json',
    };
    if (mimeTypes[ext]) {
      res.setHeader('Content-Type', mimeTypes[ext]);
    }
  },
}));

// WebGL文件路径访问
app.use('/games', express.static(path.join(__dirname, '../uploads/games')));
```

### 5.3 WebGL 部署流程

1. 学生上传 Unity WebGL zip 包
2. 后端解压到 `uploads/games/{gameId}/` 目录
3. 记录 `webgl_path` 字段为 `/games/{gameId}/`
4. 前端通过 iframe 嵌入访问：`/games/{gameId}/index.html`

---

## 6. 技术选型总结

| 分类 | 技术 | 版本 | 选型理由 |
|------|------|------|----------|
| 前端框架 | React | 18.x | 生态成熟，TypeScript支持好 |
| 前端构建 | Vite | 6.x | 快速启动，热更新优秀 |
| 状态管理 | React Context + useReducer | - | 轻量级，足够满足需求 |
| 路由 | React Router | 6.x | 标准路由方案 |
| 后端框架 | Express | 4.x | 跨平台，社区成熟 |
| 数据库 | MySQL | 8.x | 支持多人课程场景、并发访问、统一备份和服务器长期运行 |
| 认证 | JWT | - | 无状态认证，易于扩展 |
| 密码加密 | BCrypt | - | 业界标准，安全可靠 |
| 文件上传 | Multer | - | Express官方文件上传中间件 |
| 部署 | Docker | - | 跨平台部署，环境一致性 |

---

**文档版本**：v1.0  
**创建日期**：2026-06-18  
**适用项目**：游戏互评平台
