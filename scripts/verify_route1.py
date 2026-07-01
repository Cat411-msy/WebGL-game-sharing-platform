from __future__ import annotations

import argparse
import base64
import getpass
import json
import os
from pathlib import Path
import secrets
import subprocess
import time
import urllib.request

import paramiko

from deploy_remote import load_known_hosts, redact
from output_text import decode_utf8


ROOT = Path(__file__).resolve().parents[1]


def api_json(base_url: str, api_path: str, payload: dict) -> tuple[int, dict]:
    request = urllib.request.Request(
        f'{base_url}{api_path}',
        data=json.dumps(payload).encode('utf-8'),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.status, json.loads(response.read().decode('utf-8'))


def run_remote_capture(client: paramiko.SSHClient, command: str) -> str:
    transport = client.get_transport()
    if transport is None:
        raise RuntimeError('SSH transport is unavailable')
    channel = transport.open_session()
    channel.set_combine_stderr(True)
    channel.exec_command(command)
    output = decode_utf8(channel.makefile('rb').read())
    exit_code = channel.recv_exit_status()
    if exit_code != 0:
        raise RuntimeError(f'remote command failed ({exit_code}): {redact(output)}')
    return output


def encoded_backend_node(script: str) -> str:
    encoded = base64.b64encode(script.encode('utf-8')).decode('ascii')
    return (
        "cd '/opt/game-review-platform' && "
        f"docker compose exec -T backend node -e \"eval(Buffer.from('{encoded}','base64').toString())\""
    )


def configure_play_proxy(client: paramiko.SSHClient, base_url: str) -> None:
    remote_dir = '/opt/game-review-platform'
    remote_nginx = f'{remote_dir}/frontend/nginx.conf'
    with client.open_sftp() as sftp:
        temporary = f'{remote_nginx}.codex-tmp'
        sftp.put(str(ROOT / 'frontend' / 'nginx.conf'), temporary)
        sftp.posix_rename(temporary, remote_nginx)

    proxy_base = f'{base_url.rstrip("/")}/webgl-content'
    old_base = 'https://example-webgl-bucket.oss-cn-hangzhou.aliyuncs.com/webgl-games'
    command = f"""set -eu
cd '{remote_dir}'
if grep -q '^ALIYUN_OSS_PLAY_BASE_URL=' .env; then
  sed -i 's#^ALIYUN_OSS_PLAY_BASE_URL=.*#ALIYUN_OSS_PLAY_BASE_URL={proxy_base}#' .env
else
  printf '\\nALIYUN_OSS_PLAY_BASE_URL={proxy_base}\\n' >> .env
fi
docker compose build frontend
docker compose up -d frontend
docker compose up -d --force-recreate backend
"""
    run_remote_capture(client, command)

    update_urls = f"""
const db = require('./dist/utils/db').default;
(async () => {{
  const oldBase = {json.dumps(old_base)};
  const newBase = {json.dumps(proxy_base)};
  await db.pool.query(
    `UPDATE games
     SET webgl_path = REPLACE(webgl_path, ?, ?),
         play_base_url = REPLACE(play_base_url, ?, ?),
         entry_url = REPLACE(entry_url, ?, ?)
     WHERE webgl_path LIKE CONCAT(?, '%')
        OR play_base_url LIKE CONCAT(?, '%')
        OR entry_url LIKE CONCAT(?, '%')`,
    [oldBase, newBase, oldBase, newBase, oldBase, newBase, oldBase, oldBase, oldBase]
  );
  await db.pool.end();
}})().catch((error) => {{ console.error(error.message); process.exit(1); }});
"""
    run_remote_capture(client, encoded_backend_node(update_urls))


def main() -> int:
    parser = argparse.ArgumentParser(description='Run and clean the route-1 production E2E test')
    parser.add_argument('--host', default='YOUR_SERVER_IP_OR_DOMAIN')
    parser.add_argument('--user', default='root')
    parser.add_argument('--base-url', default='http://YOUR_SERVER_IP_OR_DOMAIN')
    args = parser.parse_args()

    suffix = str(int(time.time()))
    teacher_id = f'codex_e2e_teacher_{suffix}'
    teacher_password = secrets.token_urlsafe(24) + 'A1!'
    password = getpass.getpass(f'Password for {args.user}@{args.host}: ')
    client = paramiko.SSHClient()
    load_known_hosts(client)
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    connected = False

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
        connected = True
        configure_play_proxy(client, args.base_url)

        status, registered = api_json(args.base_url, '/api/auth/register', {
            'student_id': teacher_id,
            'password': teacher_password,
            'name': 'Route 1 Teacher',
            'role': 'teacher',
        })
        if status != 201 or registered.get('role') != 'student':
            raise RuntimeError(f'temporary teacher registration policy failed: {status}')

        elevate_script = f"""
const db = require('./dist/utils/db').default;
(async () => {{
  const [result] = await db.pool.query("UPDATE users SET role = 'teacher' WHERE student_id = ?", [{json.dumps(teacher_id)}]);
  if (result.affectedRows !== 1) throw new Error('temporary teacher was not found');
  await db.pool.end();
}})().catch((error) => {{ console.error(error.message); process.exit(1); }});
"""
        run_remote_capture(client, encoded_backend_node(elevate_script))

        environment = os.environ.copy()
        environment.update({
            'E2E_BASE_URL': args.base_url,
            'E2E_SUFFIX': suffix,
            'E2E_TEACHER_ID': teacher_id,
            'E2E_TEACHER_PASSWORD': teacher_password,
        })
        result = subprocess.run(
            ['node', str(ROOT / 'scripts' / 'route1_e2e.cjs')],
            cwd=ROOT,
            env=environment,
            capture_output=True,
            text=False,
            timeout=240,
        )
        stdout = decode_utf8(result.stdout)
        stderr = decode_utf8(result.stderr)
        print(stdout, end='')
        if result.returncode != 0:
            print(stderr, end='')
            raise RuntimeError(f'route-1 E2E failed with exit code {result.returncode}')
        return 0
    finally:
        if connected:
            cleanup_script = """
const db = require('./dist/utils/db').default;
const { createOssClient } = require('./dist/utils/ossClient');
(async () => {
  const [games] = await db.pool.query(`
    SELECT g.id, g.zip_oss_key
    FROM games g
    JOIN users u ON u.id = g.author_id
    WHERE u.student_id LIKE 'codex_e2e_%'
  `);
  const oss = createOssClient();
  for (const game of games) {
    const prefixes = [];
    if (game.zip_oss_key) prefixes.push(game.zip_oss_key.replace(/\\/source\\.zip$/, '/'));
    prefixes.push(`webgl-games/${new Date().getFullYear()}/${game.id}/`);
    for (const prefix of prefixes) {
      try {
        let marker;
        do {
          const listed = await oss.list({ prefix, marker, 'max-keys': 1000 });
          const keys = (listed.objects || []).map((object) => object.name);
          if (keys.length) await oss.deleteMulti(keys, { quiet: true });
          marker = listed.nextMarker;
        } while (marker);
      } catch (error) {
        console.warn(`OSS cleanup skipped for ${prefix}: ${error.message}`);
      }
    }
  }
  await db.pool.query(`DELETE g FROM games g JOIN users u ON u.id = g.author_id WHERE u.student_id LIKE 'codex_e2e_%'`);
  await db.pool.query(`DELETE FROM users WHERE student_id LIKE 'codex_e2e_%' OR student_id LIKE 'codex_deploy_probe_%'`);
  await db.pool.end();
  console.log('E2E_CLEANUP_OK');
})().catch((error) => { console.error(error.message); process.exit(1); });
"""
            try:
                output = run_remote_capture(client, encoded_backend_node(cleanup_script))
                if 'E2E_CLEANUP_OK' in output:
                    print('E2E_CLEANUP_OK')
            except Exception as error:
                print(f'E2E_CLEANUP_ERROR {redact(str(error))}')
        password = ''
        teacher_password = ''
        client.close()


if __name__ == '__main__':
    raise SystemExit(main())
