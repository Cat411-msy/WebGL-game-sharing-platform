from __future__ import annotations

import argparse
import base64
import getpass
import json

import paramiko

try:
    from scripts.deploy_remote import configure_keepalive, load_known_hosts, run_remote
except ModuleNotFoundError:
    from deploy_remote import configure_keepalive, load_known_hosts, run_remote


def build_oss_cors_script(origin: str) -> str:
    return f"""
const {{ createOssClient }} = require('./dist/utils/ossClient');
(async () => {{
  const client = createOssClient();
  const bucket = process.env.ALIYUN_OSS_BUCKET;
  if (!bucket) throw new Error('ALIYUN_OSS_BUCKET is missing');
  const result = await client.putBucketCORS(bucket, [{{
    allowedOrigin: [{json.dumps(origin)}],
    allowedMethod: ['GET', 'HEAD', 'PUT', 'POST'],
    allowedHeader: ['*'],
    exposeHeader: ['etag', 'x-oss-request-id'],
    maxAgeSeconds: '3600'
  }}]);
  console.log(`OSS_CORS_OK status=${{result.res.status}} bucket=${{bucket}}`);
}})().catch((error) => {{ console.error(error.message); process.exit(1); }});
"""


def build_remote_cors_command(origin: str) -> str:
    node_script = build_oss_cors_script(origin)
    encoded = base64.b64encode(node_script.encode('utf-8')).decode('ascii')
    return (
        "cd '/opt/game-review-platform' && "
        "docker compose exec -T backend node -e "
        f'"eval(Buffer.from(\'{encoded}\',\'base64\').toString())"'
    )


def main() -> int:
    parser = argparse.ArgumentParser(description='Fix production OSS CORS for browser multipart uploads')
    parser.add_argument('--host', default='YOUR_SERVER_IP_OR_DOMAIN')
    parser.add_argument('--user', default='root')
    parser.add_argument('--origin', default='http://YOUR_SERVER_IP_OR_DOMAIN')
    args = parser.parse_args()

    password = getpass.getpass(f'Password for {args.user}@{args.host}: ')
    client = paramiko.SSHClient()
    load_known_hosts(client)
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    try:
        client.connect(
            hostname=args.host,
            username=args.user,
            password=password,
            look_for_keys=False,
            allow_agent=False,
            timeout=15,
            auth_timeout=15,
        )
        configure_keepalive(client)
        run_remote(client, build_remote_cors_command(args.origin))
        return 0
    finally:
        password = ''
        client.close()


if __name__ == '__main__':
    raise SystemExit(main())
