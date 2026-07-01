# 游戏互评平台上传卡在"草稿"问题 — 诊断脚本

> 在阿里云服务器（YOUR_SERVER_IP_OR_DOMAIN）上以 root 用户执行以下命令

## 1. 一键诊断脚本

将以下内容保存为 `/tmp/diagnose.sh` 并执行：

```bash
#!/bin/bash
echo "========== 1. Docker 容器状态 =========="
cd /opt/game-review-platform
docker compose ps

echo ""
echo "========== 2. 后端最近日志（100行）=========="
docker compose logs --tail=100 backend 2>&1

echo ""
echo "========== 3. 检查 .env 中 OSS 配置（只显示是否有空值）========="
for key in ALIYUN_OSS_REGION ALIYUN_OSS_BUCKET ALIYUN_OSS_PLAY_BASE_URL ALIYUN_OSS_STS_ROLE_ARN ALIYUN_ACCESS_KEY_ID ALIYUN_ACCESS_KEY_SECRET; do
  val=$(grep "^${key}=" .env 2>/dev/null | cut -d'=' -f2-)
  if [ -z "$val" ] || [ "$val" = "replace_with_bucket" ] || [ "$val" = "replace_with_access_key_id" ] || [ "$val" = "replace_with_access_key_secret" ] || [ "$val" = "https://play.example.com" ] || [[ "$val" == *"replace_with"* ]]; then
    echo "  ❌ $key: 未配置或仍为占位符"
  else
    echo "  ✅ $key: 已配置（值已隐藏）"
  fi
done

echo ""
echo "========== 4. 数据库状态诊断 =========="
docker compose exec -T mysql mysql -u game_review -p"$(grep '^MYSQL_PASSWORD=' .env | cut -d'=' -f2)" game_review -e "
SELECT '===== 游戏状态分布 =====' AS '';
SELECT status, COUNT(*) AS count FROM games GROUP BY status;

SELECT '===== 卡在 draft 的游戏 =====' AS '';
SELECT g.id, g.title, g.author_display_name, g.status, g.created_at,
       CASE WHEN g.current_upload_session_id IS NULL THEN '无上传会话' ELSE g.current_upload_session_id END AS upload_session,
       CASE WHEN g.zip_oss_key IS NULL THEN '无ZIP' ELSE '有ZIP' END AS zip_status
FROM games g
WHERE g.status = 'draft'
ORDER BY g.created_at DESC
LIMIT 20;

SELECT '===== 上传会话状态 =====' AS '';
SELECT us.id, us.game_id, us.status, us.original_filename, us.declared_size, us.actual_size,
       us.created_at, us.verified_at, us.enqueued_at
FROM upload_sessions us
ORDER BY us.created_at DESC
LIMIT 20;

SELECT '===== 处理作业状态 =====' AS '';
SELECT pj.id, pj.upload_session_id, pj.game_id, pj.status,
       pj.attempt_count, pj.max_attempts,
       pj.last_error_code, pj.last_error_message
FROM processing_jobs pj
ORDER BY pj.id DESC
LIMIT 20;

SELECT '===== 孤立 draft（无上传会话）=====' AS '';
SELECT g.id, u.student_id, g.title, g.author_display_name, g.created_at
FROM games g
JOIN users u ON u.id = g.author_id
LEFT JOIN upload_sessions us ON us.game_id = g.id
WHERE g.status = 'draft' AND us.id IS NULL
ORDER BY u.student_id, g.created_at DESC;
"

echo ""
echo "========== 5. 检查 Worker 是否在运行 =========="
docker compose logs backend 2>&1 | grep -i -E "(worker|processing|webgl|claim)" | tail -20

echo ""
echo "========== 6. 测试 OSS 连通性 =========="
docker compose exec -T backend node -e "
const { assertOssConfigured, getOssConfig, createOssClient } = require('./dist/utils/ossClient');
try {
  assertOssConfigured();
  const config = getOssConfig();
  console.log('OSS 配置检查: ✅ 通过');
  console.log('  Region:', config.region);
  console.log('  Bucket:', config.bucket);
  console.log('  PlayBaseUrl:', config.playBaseUrl);
  const client = createOssClient();
  console.log('OSS 客户端创建: ✅ 通过');
} catch(e) {
  console.log('OSS 配置检查: ❌', e.message);
}
" 2>&1
```

## 2. 常见问题修复

### 问题 1：OSS 配置仍是占位符
```bash
cd /opt/game-review-platform
# 编辑 .env，替换所有 replace_with_* 的占位符为真实值
nano .env
# 修改后重启
docker compose restart backend
```

### 问题 2：Worker 处理失败（dead 状态的 job）
```bash
# 查看具体错误
docker compose exec -T mysql mysql -u game_review -p"$(grep '^MYSQL_PASSWORD=' .env | cut -d'=' -f2)" game_review -e "
SELECT id, game_id, status, attempt_count, last_error_code, last_error_message
FROM processing_jobs WHERE status = 'dead';
"
```

根据错误类型：
- `ZIP_INVALID_STRUCTURE` → 学生的 ZIP 不是有效的 Unity WebGL 包
- `ZIP_PATH_TRAVERSAL` → ZIP 包含不安全路径
- `UPLOAD_SESSION_NOT_FOUND` → 上传会话被删除
- `PROCESSING_FAILED` → 其他处理错误

### 问题 3：重试 dead 状态的处理作业
```bash
cd /opt/game-review-platform
docker compose exec -T mysql mysql -u game_review -p"$(grep '^MYSQL_PASSWORD=' .env | cut -d'=' -f2)" game_review -e "
-- 重置所有 dead 状态的 job 为 queued
UPDATE processing_jobs
SET status = 'queued',
    available_at = NOW(),
    attempt_count = 0,
    lease_owner = NULL,
    lease_token = NULL,
    lease_expires_at = NULL,
    last_error_code = NULL,
    last_error_message = NULL
WHERE status = 'dead';

-- 将对应的游戏状态从 failed 改回 processing
UPDATE games
SET status = 'processing',
    processing_progress = 0,
    error_message = NULL
WHERE status = 'failed'
AND id IN (SELECT game_id FROM processing_jobs WHERE status = 'queued');
"
# 重启后端让 Worker 重新处理
docker compose restart backend
```

### 问题 4：清理孤立 draft（没有上传会话的）
```bash
# 先查看
docker compose exec -T mysql mysql -u game_review -p"$(grep '^MYSQL_PASSWORD=' .env | cut -d'=' -f2)" game_review -e "
SELECT g.id, u.student_id, g.title, g.author_display_name, g.created_at
FROM games g
JOIN users u ON u.id = g.author_id
LEFT JOIN upload_sessions us ON us.game_id = g.id
WHERE g.status = 'draft' AND us.id IS NULL
ORDER BY u.student_id, g.created_at DESC;
"

# 确认后删除（替换 ID 列表）
docker compose exec -T mysql mysql -u game_review -p"$(grep '^MYSQL_PASSWORD=' .env | cut -d'=' -f2)" game_review -e "
DELETE FROM preheat_stats WHERE game_id IN (要删除的ID列表);
DELETE FROM games WHERE id IN (要删除的ID列表) AND status = 'draft';
"
```

### 问题 5：重新部署最新代码
```bash
cd /opt/game-review-platform
# 在本地执行部署脚本
# 或在服务器上手动拉取最新代码后重建
docker compose down
docker compose build
docker compose up -d
docker compose logs --tail=50 backend
```
