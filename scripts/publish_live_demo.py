from __future__ import annotations

import argparse
import base64
import getpass
import json
import secrets
import time
import urllib.error
import urllib.request

import paramiko

try:
    from scripts.deploy_remote import configure_keepalive, load_known_hosts, run_remote
except ModuleNotFoundError:
    from deploy_remote import configure_keepalive, load_known_hosts, run_remote


def api_json(base_url: str, path: str, payload: dict, token: str | None = None) -> tuple[int, dict]:
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    request = urllib.request.Request(
        f'{base_url}{path}',
        data=json.dumps(payload).encode('utf-8'),
        headers=headers,
        method='POST',
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, json.loads(response.read().decode('utf-8'))
    except urllib.error.HTTPError as error:
        body = error.read().decode('utf-8')
        return error.code, json.loads(body) if body else {}


def encoded_backend_node(script: str) -> str:
    encoded = base64.b64encode(script.encode('utf-8')).decode('ascii')
    return (
        "cd '/opt/game-review-platform' && docker compose exec -T backend node -e "
        f'"eval(Buffer.from(\'{encoded}\',\'base64\').toString())"'
    )


def build_live_demo_cleanup_script(game_id: int) -> str:
    return f"""
const db = require('./dist/utils/db').default;
const {{ createOssClient }} = require('./dist/utils/ossClient');
(async () => {{
  const keepGameId = {game_id};
  const [objects] = await db.pool.query(`
    SELECT DISTINCT g.id, us.upload_oss_key, us.target_oss_prefix
    FROM games g
    JOIN users u ON u.id = g.author_id
    LEFT JOIN upload_sessions us ON us.game_id = g.id
    WHERE u.student_id REGEXP '^webgl_(demo|probe|live)_' AND g.id <> {game_id}
  `);
  const oss = createOssClient();
  for (const row of objects) {{
    const prefixes = [row.upload_oss_key, row.target_oss_prefix].filter(Boolean);
    for (const prefix of prefixes) {{
      try {{
        let marker;
        do {{
          const listed = await oss.list({{ prefix, marker, 'max-keys': 1000 }});
          const keys = (listed.objects || []).map((object) => object.name);
          if (keys.length) await oss.deleteMulti(keys, {{ quiet: true }});
          marker = listed.nextMarker;
        }} while (marker);
      }} catch (error) {{
        console.warn(`OSS_CLEANUP_SKIPPED prefix=${{prefix}} error=${{error.message}}`);
      }}
    }}
  }}
  await db.pool.query(`DELETE g FROM games g JOIN users u ON u.id = g.author_id WHERE u.student_id REGEXP '^webgl_(demo|probe|live)_' AND g.id <> {game_id}`);
  await db.pool.query(`UPDATE users u JOIN games g ON g.author_id = u.id SET u.status = 'disabled', u.token_version = u.token_version + 1 WHERE g.id = ?`, [keepGameId]);
  await db.pool.query(`DELETE FROM users WHERE (student_id REGEXP '^webgl_(demo|probe|live)_' OR student_id LIKE 'codex_final_teacher_%') AND id NOT IN (SELECT author_id FROM games WHERE id = ?)`, [keepGameId]);
  await db.pool.end();
  console.log('LIVE_DEMO_CLEANUP_OK');
}})().catch((error) => {{ console.error(error.message); process.exit(1); }});
"""


def main() -> int:
    parser = argparse.ArgumentParser(description='Publish the retained browser-uploaded WebGL demo')
    parser.add_argument('--host', default='YOUR_SERVER_IP_OR_DOMAIN')
    parser.add_argument('--user', default='root')
    parser.add_argument('--base-url', default='http://YOUR_SERVER_IP_OR_DOMAIN')
    parser.add_argument('--game-id', type=int, default=16)
    parser.add_argument('--cleanup-only', action='store_true')
    args = parser.parse_args()

    suffix = str(int(time.time()))
    teacher_id = f'codex_final_teacher_{suffix}'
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
        configure_keepalive(client)
        connected = True

        if args.cleanup_only:
            return 0

        status, registered = api_json(args.base_url, '/api/auth/register', {
            'student_id': teacher_id,
            'password': teacher_password,
            'name': 'Final Publish Teacher',
        })
        if status != 201 or registered.get('role') != 'student':
            raise RuntimeError(f'temporary teacher registration failed: {status}')

        elevate = f"""
const db = require('./dist/utils/db').default;
(async () => {{
  const [result] = await db.pool.query("UPDATE users SET role = 'teacher' WHERE student_id = ?", [{json.dumps(teacher_id)}]);
  if (result.affectedRows !== 1) throw new Error('temporary teacher not found');
  await db.pool.end();
}})().catch((error) => {{ console.error(error.message); process.exit(1); }});
"""
        run_remote(client, encoded_backend_node(elevate))

        status, login = api_json(args.base_url, '/api/auth/login', {
            'student_id': teacher_id,
            'password': teacher_password,
        })
        if status != 200 or login.get('role') != 'teacher':
            raise RuntimeError(f'temporary teacher login failed: {status}')

        status, published = api_json(
            args.base_url,
            '/api/games/admin/publish-batch',
            {'gameIds': [args.game_id]},
            login['token'],
        )
        if status != 200 or not any(item.get('id') == args.game_id for item in published.get('published', [])):
            raise RuntimeError(f'publish failed: {status} {published}')
        print(f'LIVE_DEMO_PUBLISHED gameId={args.game_id} url={args.base_url}/game/{args.game_id}')
        return 0
    finally:
        if connected:
            run_remote(client, encoded_backend_node(build_live_demo_cleanup_script(args.game_id)))
        password = ''
        teacher_password = ''
        client.close()


if __name__ == '__main__':
    raise SystemExit(main())
