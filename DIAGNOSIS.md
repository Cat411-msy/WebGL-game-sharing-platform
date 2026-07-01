# 游戏互评平台 — 上传卡在"草稿"问题诊断报告

> 诊断时间：2026-06-25

## 一、状态流转链路

```
draft → uploading → processing → preheat → published
                                ↘ failed
```

| 阶段 | 触发方 | 代码位置 | 状态变更 |
|------|--------|----------|----------|
| 1. 创建游戏记录 | 前端 `createGame` | `gameController.ts:createGame` | INSERT status='draft' |
| 2. 获取上传凭证 | 前端 `createUploadSession` | `gameController.ts:createUploadSession` | UPDATE status='uploading' |
| 3. 上传 ZIP 到 OSS | 前端 `ali-oss` SDK | 浏览器直传 OSS | （无状态变更） |
| 4. 通知上传完成 | 前端 `completeUpload` | `gameController.ts:completeUpload` | UPDATE status='processing' + INSERT processing_job |
| 5. 后台解压处理 | Worker `webglProcessor.ts` | `webglProcessor.ts:processClaimedJob` | UPDATE status='preheat' |
| 6. 教师发布 | 前端 `publishGame` | `gameController.ts:publishGame` | UPDATE status='published' |

## 二、可能的卡点分析

### 卡点 A：HTTP 环境下 `crypto.randomUUID()` 不可用（已知问题）

**已修复**。`clientRequestId.ts` 已存在 HTTP 降级逻辑：
- HTTPS → `crypto.randomUUID()`
- HTTP → `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`

**但是**：如果部署的是修复之前的版本，学生在 HTTP 下访问时 `createUploadSession` 中的 `clientRequestId` 可能因为 `crypto.randomUUID()` 抛错而失败，导致游戏记录创建了（draft）但上传凭证获取失败，卡在 draft。

### 卡点 B：OSS 配置缺失或错误

`createUploadSession` 第一步就调用 `assertOssConfigured()`，检查以下环境变量：
- `ALIYUN_OSS_REGION`
- `ALIYUN_OSS_BUCKET`
- `ALIYUN_OSS_PLAY_BASE_URL`
- `ALIYUN_OSS_STS_ROLE_ARN`
- `ALIYUN_ACCESS_KEY_ID`
- `ALIYUN_ACCESS_KEY_SECRET`

**如果任何一个缺失**，会抛 `OSS configuration missing: ...` 错误，前端收到 500，游戏记录已创建（draft）但无法获取上传凭证。

**当前状态**：从已发布的游戏 17 来看，OSS 配置是正确的（`play_base_url` 指向 `http://YOUR_SERVER_IP_OR_DOMAIN/webgl-content/webgl-games/2026/17/...`）。但如果配置是在游戏 17 发布之后被改动的，可能目前有问题。

### 卡点 C：STS assumeRole 失败

`createUploadSession` 调用 `createStsClient().assumeRole()` 获取临时凭证。如果：
- STS Role ARN 不正确
- RAM 角色权限不足
- AccessKey 过期

则获取凭证失败，游戏卡在 draft。

### 卡点 D：OSS 上传成功但 `completeUpload` 失败

学生上传 ZIP 到 OSS 成功，但调用 `/api/games/:id/upload-complete` 时失败：
- 前端网络问题
- `verifyUploadCompletion` 中 HEAD object 失败（OSS 对象不存在或权限不足）
- 大小不匹配（`SIZE_MISMATCH`）
- 会话过期（`SESSION_EXPIRED`）

此时游戏状态已经是 `uploading`，但未进入 `processing`。

### 卡点 E：Processing Worker 没有运行或失败（⭐ 最可能的核心问题）

**这是最关键的环节**。Worker 在 `server.ts` 中通过 `startWebGLProcessingWorker()` 启动。

如果 Worker 正常运行，它应该：
1. `claimNext` — 从 `processing_jobs` 表中认领一个 queued 的 job
2. `processClaimedJob` — 下载 ZIP、解压、上传解压后的文件到 OSS
3. 成功后更新游戏状态为 `preheat`

**Worker 可能失败的原因：**

1. **Worker 未启动**：如果 `server.ts` 没有执行到 `startWebGLProcessingWorker()`，或者 Worker 崩溃后没有重启
2. **OSS 下载失败**：`oss.get(upload.upload_oss_key, tempZipPath)` — 后端容器内访问 OSS 失败
3. **ZIP 解压失败**：`unzipper.Open.file()` 抛出异常
4. **ZIP 校验失败**：`validateWebGLZipEntries` 不通过（缺少 index.html、文件数超限等）
5. **OSS 上传解压文件失败**：`oss.putStream()` 权限不足或网络问题
6. **数据库更新失败**：`updateCurrentGame()` 中 `current_upload_session_id` 不匹配
7. **临时目录权限问题**：`/tmp/webgl-processing` 不可写

当 Worker 处理失败时：
- 非永久错误 → `retry_wait`，最多重试 3 次
- 永久错误或重试耗尽 → `dead`，游戏状态改为 `failed`

### 卡点 F：前端流程中断（重复创建 draft）

如果学生在上传过程中遇到错误：
1. 第一次提交 → `createGame` 成功（draft）→ `createUploadSession` 失败
2. 学生重新提交 → **又创建了新的游戏记录**（新的 draft）

**已修复**：`UploadPage.tsx` 现在会复用 `gameId` 而非重复创建。但如果部署的是旧版本，就会产生多个 orphan draft。

## 三、诊断步骤（需要在服务器上执行）

### 步骤 1：检查当前数据库状态

```sql
-- 查看各状态的游戏数量
SELECT status, COUNT(*) FROM games GROUP BY status;

-- 查看卡在 draft 的游戏
SELECT g.id, g.title, g.author_display_name, g.status, g.created_at,
       g.current_upload_session_id, g.zip_oss_key
FROM games g
WHERE g.status = 'draft'
ORDER BY g.created_at DESC;

-- 查看上传会话状态
SELECT us.id, us.game_id, us.status, us.original_filename, us.declared_size,
       us.actual_size, us.created_at, us.verified_at, us.enqueued_at
FROM upload_sessions us
ORDER BY us.created_at DESC LIMIT 20;

-- 查看处理作业状态
SELECT pj.id, pj.upload_session_id, pj.game_id, pj.status,
       pj.attempt_count, pj.max_attempts, pj.last_error_code, pj.last_error_message
FROM processing_jobs pj
ORDER BY pj.id DESC LIMIT 20;
```

### 步骤 2：检查后端日志

```bash
docker logs game-review-backend --tail 200
# 特别关注：
# - "WebGL worker loop failed"
# - "OSS configuration missing"
# - "ProcessingFailure"
# - "Failed to" 相关错误
```

### 步骤 3：检查 Worker 是否在运行

```bash
# 查看后端容器日志中是否有 "Server running" 和 worker 启动
docker logs game-review-backend 2>&1 | head -20
# 应该看到 "Server running at http://localhost:3001"
# Worker 是静默循环，不打印启动日志
```

### 步骤 4：检查 OSS 配置

```bash
# 在服务器上检查 .env 文件
cat /opt/game-review-platform/.env | grep ALIYUN
# 确认所有 6 个 OSS 配置项都有值
```

### 步骤 5：检查处理队列

```sql
-- 是否有 stuck 在 queued 状态的 job
SELECT * FROM processing_jobs WHERE status = 'queued';

-- 是否有 dead job
SELECT * FROM processing_jobs WHERE status = 'dead';

-- 是否有 stuck 在 running 状态的 job（lease 过期）
SELECT * FROM processing_jobs
WHERE status = 'running' AND lease_expires_at < NOW();
```

## 四、修复方案

### 方案 1：如果是 Worker 失败导致的

1. 查看后端日志确定具体错误
2. 修复对应问题（OSS 权限、ZIP 格式等）
3. 重启后端容器：`docker compose restart backend`
4. 对于 dead 状态的 job，手动重置：
   ```sql
   UPDATE processing_jobs
   SET status = 'queued', available_at = NOW(), attempt_count = 0,
       lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
   WHERE status = 'dead' AND game_id IN (需要重试的 game_id);
   ```

### 方案 2：如果是前端重复创建 draft 导致的

1. 确保部署了包含 `clientRequestId.ts` 的最新版本
2. 清理 orphan draft（只有 metadata 没有 upload session 的）：
   ```sql
   SELECT g.id, u.student_id, g.title, g.author_display_name, g.created_at
   FROM games g
   JOIN users u ON u.id = g.author_id
   LEFT JOIN upload_sessions us ON us.game_id = g.id
   WHERE g.status = 'draft' AND us.id IS NULL
   ORDER BY u.student_id, g.created_at DESC;
   ```
3. 让学生重新上传，复用已有的 draft 记录

### 方案 3：如果是 OSS 配置问题

1. 确认 `.env` 中所有 `ALIYUN_*` 配置项正确
2. 测试 STS：在后端容器内执行 `node dist/cli/probeOss.js`
3. 重启后端

### 方案 4：如果 completeUpload 阶段失败

1. 检查 `upload_sessions` 表中 status='issued' 的记录（说明上传凭证发了但 completeUpload 没调用成功）
2. 这些游戏的 status 应该是 'uploading'
3. 学生需要重新调用 completeUpload（前端重试上传功能）

## 五、推荐操作

1. **SSH 到服务器** 执行上述诊断 SQL 查看实际数据库状态
2. **查看后端容器日志** 确认 Worker 是否有错误
3. **确认部署的代码版本** 包含 `clientRequestId.ts` 的修复
4. **如有需要**，重新部署最新代码并重启
