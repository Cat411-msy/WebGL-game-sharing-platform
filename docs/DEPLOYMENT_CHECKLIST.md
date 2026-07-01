# 部署与验收清单

## 外部依赖

- 独立 MySQL 8 测试库，禁止指向生产库。
- 独立 OSS 测试 Bucket、RAM 上传角色和 AccessKey。
- 独立 CDN 测试域名，回源仅开放 `webgl-games/`。
- 已备案 HTTPS 域名与有效证书。
- 100 个学生账号、10 个分别归属前 10 个学生的草稿游戏、1 个已发布游戏。
- 教师与 superadmin 测试账号。凭据只通过环境变量注入。

## 部署前

1. 确认 JWT、MySQL、OSS、STS、CDN 配置均不是示例值。
2. 确认测试 Bucket 与生产 Bucket 不同。
3. 确认数据库备份和恢复演练已完成。
4. 运行：

```powershell
npm run typecheck
npm run test:unit
npm run test:api
npm run test:contracts
```

## Playwright 验收

默认不连接任何真实环境，因此会明确 skip。启用时至少设置：

```text
E2E_ENABLED=1
E2E_CLEANUP_ENABLED=1
E2E_BASE_URL=https://test.example.com
E2E_REAL_OSS=1
E2E_UPLOAD_SESSION_V2=1
E2E_WEBGL_ZIP=D:\fixtures\valid-webgl.zip
E2E_STUDENT_ID=...
E2E_STUDENT_PASSWORD=...
E2E_OWNED_GAME_ID=...
E2E_TEACHER_ID=...
E2E_TEACHER_PASSWORD=...
E2E_PREHEAT_GAME_ID=...
E2E_PUBLISHED_GAME_ID=...
E2E_SUPERADMIN_ID=...
E2E_SUPERADMIN_PASSWORD=...
MYSQL_HOST=...
MYSQL_PORT=...
MYSQL_DATABASE=...
MYSQL_USER=...
MYSQL_PASSWORD=...
ALIYUN_OSS_REGION=...
ALIYUN_OSS_BUCKET=...
ALIYUN_ACCESS_KEY_ID=...
ALIYUN_ACCESS_KEY_SECRET=...
```

执行三轮：

```powershell
npm run test:e2e:repeat
```

任何测试失败、意外 skip、清理失败都阻断发布。HTML 报告位于
`output/playwright-report`，资源 manifest 位于 `output/test-runs`。

## k6 容量验收

设置 `LOAD_ENABLED=1`，并提供：

- `PUBLISHED_GAME_ID`
- `LOAD_STUDENT_IDS`：恰好 100 个逗号分隔账号
- `LOAD_STUDENT_PASSWORDS`：一个共享密码或恰好 100 个密码
- `UPLOAD_GAME_IDS`：恰好 10 个逗号分隔游戏 ID
- `CDN_RESOURCE_URLS`：代表性的 HTML/JS/WASM/DATA URL
- `RUN_ID`

运行：

```powershell
npm run test:load
```

验收门槛：100 VU 在 60 秒内进入并持续 10 分钟；API 错误率 `<1%`；
API P95 `<500ms`、P99 `<1s`；CDN 成功率 `>99%`、P95 `<1s`；恰好
100 条评分和 10 个上传会话。

同时从云监控确认 ECS CPU `<70%`、内存 `<75%`、磁盘 `<70%`，MySQL
连接池未耗尽。k6 无法替代这些主机指标。

## 浏览器真实上传门禁

每次上线上传相关代码后，必须使用部署后的真实地址和一个可清理的学生账号完成以下检查：

- HTTP 地址在没有 `crypto.randomUUID()` 的情况下仍能生成上传请求 ID。
- 首次上传会依次调用创建游戏、`upload-session` 和 `upload-complete`。
- 人为制造一次上传会话失败后，点击“重试上传”复用同一游戏 ID，不新增第二条草稿。
- 后端日志中的 `upload-session` 与 `upload-complete` 均返回 HTTP 200。
- 游戏状态按 `draft → uploading → processing → preheat` 推进。
- 教师可在“待审核”中预览并发布，发布后首页能够试玩。
- 没有上传会话和 WebGL 文件的草稿不能发布。

任一检查失败都阻断上线。验收结束后通过平台永久删除测试游戏和测试账号关联数据。
