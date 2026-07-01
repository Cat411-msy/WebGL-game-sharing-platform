# OSS/CDN Lifecycle 配置清单

## 前缀与访问边界

- `game-zips/{year}/{gameId}/{uploadSessionId}/source.zip`：私有。
- `game-zips/{year}/{gameId}/{uploadSessionId}/verified.zip`：私有、仅后端读取。
- `webgl-games/{year}/{gameId}/{uploadSessionId}/...`：由 CDN 读取。
- CDN 和匿名访问不得覆盖 `game-zips/`。

## OSS Lifecycle

- 测试 Bucket：带测试标签的 `game-zips/` 对象最长保留 24 小时。
- 生产源 ZIP：按课程审计要求设定保留期；删除前确认无需重处理。
- `verified.zip`：处理成功并超过故障回溯窗口后过期。
- 不可变 `webgl-games/` 版本：仅在数据库已无引用且回滚窗口结束后删除。
- 未完成 multipart upload：建议 1 天后自动终止。
- Lifecycle 规则只能兜底，不能掩盖当次 run_id 精确清理失败。

## CDN

- `index.html`：`no-cache, max-age=0, must-revalidate`。
- `Build/`、`TemplateData/`：`public, max-age=31536000, immutable`。
- `.wasm` 使用 `application/wasm`；`.js` 使用 `application/javascript`。
- `.gz`/`.br` 保留原 MIME，并设置正确 `Content-Encoding`。
- 开启 Range 回源；206 响应不得被改写成错误的 200。
- 预压缩文件禁止二次压缩。
- 404/5xx 缓存不超过 10 秒。
- 回源 Host 与 TLS SNI 使用实际 OSS Bucket 域名。

## 发布后探针

逐项验证 HTML、JS、WASM、DATA/UNITYWEB 的状态码、MIME、编码、Range、缓存头，
并运行 Playwright `@iframe` 和 k6 CDN 阈值。不要只检查首页 200。
