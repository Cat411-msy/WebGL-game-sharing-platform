# Unity WebGL OSS Deployment

This project stores new Unity WebGL uploads in Alibaba Cloud OSS. The ECS backend only signs upload credentials and processes ZIP files asynchronously.

## 1. OSS Bucket

Create one OSS bucket in the same region as the ECS instance when possible.

Recommended directories:

```text
game-zips/{year}/{gameId}/source.zip
webgl-games/{year}/{gameId}/index.html
webgl-games/{year}/{gameId}/Build/...
webgl-games/{year}/{gameId}/TemplateData/...
```

Use a public read policy only for the `webgl-games/` prefix or serve it through CDN. Keep `game-zips/` private.

## 2. OSS CORS

Allow the frontend origin, for example `http://YOUR_SERVER_IP_OR_DOMAIN` or your domain.

Rules:

```text
AllowedOrigin: http://YOUR_SERVER_IP_OR_DOMAIN, https://your-domain.example.com
AllowedMethod: GET, HEAD, PUT, POST
AllowedHeader: authorization, x-oss-security-token, content-type, x-oss-*
ExposeHeader: etag, x-oss-request-id
MaxAgeSeconds: 3600
```

## 3. RAM / STS

Create a RAM role for browser uploads. The backend uses `ALIYUN_ACCESS_KEY_ID` and `ALIYUN_ACCESS_KEY_SECRET` to assume this role and returns temporary credentials to the browser.

The temporary upload policy is restricted per game to:

```text
acs:oss:*:*:{bucket}/game-zips/{year}/{gameId}/source.zip
```

The ECS backend access key also needs permission to:

```text
oss:GetObject on game-zips/*
oss:PutObject on webgl-games/*
sts:AssumeRole on the configured role
```

## 4. Environment

Set these values in the root `.env` used by `docker-compose.yml`:

```env
ALIYUN_OSS_REGION=oss-cn-hangzhou
ALIYUN_OSS_BUCKET=your-bucket
ALIYUN_OSS_PLAY_BASE_URL=https://play.example.com
ALIYUN_OSS_STS_ROLE_ARN=acs:ram::1234567890123456:role/your-sts-role
ALIYUN_ACCESS_KEY_ID=your-access-key-id
ALIYUN_ACCESS_KEY_SECRET=your-access-key-secret
MAX_WEBGL_ZIP_SIZE=4294967296
MAX_WEBGL_EXTRACTED_SIZE=8589934592
MAX_WEBGL_FILE_COUNT=20000
WEBGL_PROCESS_CONCURRENCY=1
WEBGL_TEMP_PATH=/tmp/webgl-processing
```

`ALIYUN_OSS_PLAY_BASE_URL` should point to the public game file host, such as an OSS static website endpoint, a custom OSS domain, or CDN.

## 5. Deploy

```bash
docker compose build
docker compose up -d
docker compose logs -f backend
```

The backend runs database migrations on startup. Existing local `/games/{id}` entries remain playable through the legacy route, while new uploads use OSS.

## 6. Smoke Test

1. Log in as a student.
2. Open `/upload`.
3. Upload a small Unity WebGL ZIP containing `index.html`, `Build/`, and `TemplateData/`.
4. Wait until the status reaches preheat.
5. Click publish.
6. Open the published game detail page and verify the iframe loads `entry_url`.

If upload fails before reaching OSS, check CORS and STS role trust policy.
If processing fails after upload, check backend logs and the `error_message` returned by `/api/games/{id}/processing-status`.

## 7. Current ECS Deployment Closure

Before deploying to ECS, create a real root `.env` from `.env.example` and fill every OSS value. The PowerShell deployment scripts now copy the local `.env` to the server when it exists. If no local `.env` exists, they generate a template with placeholders; that template is not enough for real student uploads.

Required checks after deployment:

```bash
cd /opt/game-review-platform
docker compose ps
docker compose logs --tail=120 backend
grep -R "upload-session" -n frontend/dist backend/dist
grep -R "ali-oss" -n frontend/dist
curl -i http://127.0.0.1:8080/
curl -i http://127.0.0.1/api/games
```

Expected results:

- `backend` and `frontend` containers are running.
- Backend logs do not show missing OSS config during an upload-session request.
- Built frontend contains `ali-oss` and `upload-session`.
- `/api/games` returns HTTP 200.

Teacher publishing flow:

1. Students upload ZIP files and wait for status to become `preheat`.
2. Teacher opens `/admin`.
3. Teacher checks `processing`, `failed`, and `preheat` tabs.
4. Teacher publishes valid `preheat` games.
5. Students open the `published` game list and play through the iframe backed by `entry_url`.
