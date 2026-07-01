# 故障处理手册

## STS 获取或刷新失败

1. 检查 RAM Role ARN、信任策略、AccessKey 权限和服务器时间。
2. 确认策略只允许当前 `source.zip` 的 multipart 动作。
3. 浏览器不得回退为经 ECS 上传。
4. 修复后运行 Playwright `@sts-refresh` 与 `@oss-direct`。

## 上传中断或断网

保留当前游戏和上传会话，不得把状态伪装为成功。恢复网络后重新申请 STS，
复用同一上传会话/对象键继续或重新上传。运行 `@offline` 验证错误可见。

## 非法 ZIP

路径穿越、损坏压缩包、缺少 `index.html` 或 Unity 资源、超文件数/体积限制
都应进入明确失败状态，不得发布，不得无限重试。运行 `@invalid-zip`。

## CDN 失败

1. 对 `entry_url`、JS、WASM、DATA 分别执行 HEAD/GET。
2. 检查回源 Host、TLS SNI、CORS、Range、MIME、Content-Encoding 和缓存规则。
3. 不得让 `game-zips/` 经 CDN 公开。
4. 回退 ECS 前先确认出口容量，并记录回退流量。
5. 运行 `@iframe` 与 `@cdn-failure`。

## 会话失效和跳转

禁用、改密、角色变更或 token version 改变后，旧 token 必须返回 401；前端
应清除本地 token/user 并跳转 `/login`。运行 `@session-redirect`。

## 清理失败

停止验收，不得手工使用前缀或通配符删除。保留
`output/test-runs/<run_id>.json`，修复凭据后运行：

```powershell
npm run test:cleanup -- output/test-runs/<run_id>.json
```

清理顺序固定为：逐个精确 OSS key 删除并确认不存在，再按 manifest 主键删除
评分、任务、上传会话、游戏和用户。任何一步失败都必须返回非零退出码。
