# Unity WebGL 文件处理模块

## 功能概述

该模块负责处理 Unity WebGL 游戏包的上传、解压和托管，包含以下核心功能：

1. **文件上传**：接收 ZIP 文件（最大 200MB）
2. **安全解压**：校验文件路径，防止路径遍历攻击
3. **文件验证**：确保解压后的文件结构完整
4. **静态托管**：配置正确的 MIME 类型

## API 接口

### extractWebGLZip

异步解压 WebGL ZIP 包到指定目录

```typescript
export const extractWebGLZip = async (
  zipFilePath: string,
  gameId: number,
  basePath: string
): Promise<ExtractResult>
```

**参数**：
- `zipFilePath`: ZIP 文件的完整路径
- `gameId`: 游戏 ID，用于创建目标目录
- `basePath`: 基础存储路径

**返回值**：
```typescript
interface ExtractResult {
  success: boolean;
  error?: string;      // 失败时的错误信息
  webglPath?: string;  // 成功时的访问路径
}
```

### sanitizeFileName

清理文件名，移除危险字符

```typescript
export const sanitizeFileName = (fileName: string): string
```

### validateZipEntry

验证 ZIP 条目路径是否安全

```typescript
export const validateZipEntry = (entryPath: string): boolean
```

### getMimeType

获取文件的 MIME 类型

```typescript
export const getMimeType = (filePath: string): string
```

## 安全特性

### 路径遍历防护

1. 移除文件名中的 `..` 字符
2. 移除绝对路径前缀（如 `/`, `C:\`, `D:\`）
3. 检测危险路径模式（如 `/etc/`, `/var/`, `/usr/`）

### 文件大小限制

- ZIP 文件最大 200MB
- 超过限制自动拒绝

### 文件结构验证

解压后自动验证必需文件：
- `index.html` - 必需，缺少则删除已解压文件

警告检查：
- `Build/` 目录 - 建议存在
- `TemplateData/` 目录 - 建议存在

## 文件存储结构

```
public/
└── games/
    ├── temp/              # 临时上传目录
    │   └── {timestamp}-{filename}.zip
    ├── images/            # 图标存储
    │   └── {timestamp}-{filename}.png
    └── {gameId}/          # 游戏目录
        ├── index.html
        ├── Build/
        │   ├── {game}.json
        │   ├── {game}.data
        │   └── {game}.wasm
        └── TemplateData/
            ├── style.css
            └── UnityProgress.js
```

## MIME 类型配置

| 文件扩展名 | MIME 类型 |
|------------|-----------|
| .wasm | application/wasm |
| .data | application/octet-stream |
| .unityweb | application/octet-stream |
| .json | application/json |
| .html | text/html |
| .js | application/javascript |
| .css | text/css |
| .png | image/png |
| .jpg/.jpeg | image/jpeg |
| .gif | image/gif |
| .svg | image/svg+xml |

## 错误处理

### 常见错误码

| 错误 | 原因 |
|------|------|
| 文件大小超过限制 | ZIP 文件超过 200MB |
| 检测到恶意文件路径 | ZIP 内包含危险路径 |
| 解压后的文件不包含 index.html | 不是有效的 Unity WebGL 构建包 |
| 解压文件失败 | ZIP 文件损坏或格式错误 |

### 清理机制

- 解压失败时自动删除已创建的目录
- 验证失败时自动删除临时文件
- 成功后自动删除上传的 ZIP 文件

## 使用示例

```typescript
import { extractWebGLZip } from './fileHandler';

const result = await extractWebGLZip(
  '/tmp/upload.zip',
  123,
  './public/games'
);

if (result.success) {
  console.log('解压成功:', result.webglPath);
} else {
  console.error('解压失败:', result.error);
}
```

## Express 静态托管配置

```typescript
const mimeTypes: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.unityweb': 'application/octet-stream',
  '.json': 'application/json',
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
};

app.use('/games', express.static(uploadPath, {
  setHeaders: (res, filePath) => {
    const ext = path.extname(filePath);
    if (mimeTypes[ext]) {
      res.setHeader('Content-Type', mimeTypes[ext]);
    }
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  },
}));
```

## Nginx 配置

参考 `nginx.conf` 文件，配置静态文件托管和正确的 MIME 类型。