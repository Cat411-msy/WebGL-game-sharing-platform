from __future__ import annotations

import argparse
import getpass
import hashlib
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import subprocess
import tarfile
import tempfile

import paramiko


ROOT = Path(__file__).resolve().parents[1]
REMOTE_ARCHIVE = '/tmp/game-review-platform-deploy.tar.gz'
REMOTE_CHECKSUM = f'{REMOTE_ARCHIVE}.sha256'
EXCLUDED_DIRS = {'.git', 'node_modules', 'dist', 'output', '__pycache__'}
NPM_COMMAND = 'npm.cmd' if os.name == 'nt' else 'npm'
LOCAL_GATE_COMMANDS = [
    [NPM_COMMAND, 'run', 'typecheck'],
    [NPM_COMMAND, 'run', 'test:unit'],
    [NPM_COMMAND, 'run', 'test:api'],
    [NPM_COMMAND, 'run', 'test:contracts'],
    [NPM_COMMAND, '--prefix', 'frontend', 'run', 'build'],
    [NPM_COMMAND, '--prefix', 'backend', 'run', 'build'],
    [NPM_COMMAND, 'run', 'test:e2e:repeat'],
]


def run_local_gate() -> None:
    for command in LOCAL_GATE_COMMANDS:
        subprocess.run(command, cwd=ROOT, check=True)


def build_remote_deploy_command(remote_dir: str) -> str:
    path = PurePosixPath(remote_dir)
    if not path.is_absolute() or path == PurePosixPath('/') or len(path.parts) < 3:
        raise ValueError('remote directory must be a specific absolute path')
    if not re.fullmatch(r'/[A-Za-z0-9._/-]+', str(path)):
        raise ValueError('remote directory contains unsupported characters')

    quoted_dir = f"'{path}'"
    quoted_env = f"'{path}/.env'"
    quoted_archive = shlex.quote(REMOTE_ARCHIVE)
    quoted_checksum = shlex.quote(REMOTE_CHECKSUM)
    return f"""set -Eeuo pipefail
test -s {quoted_env}
test -s {quoted_archive}
test -s {quoted_checksum}
sha256sum -c {quoted_checksum}
release="$(date +%Y%m%d%H%M%S)"
backup_root="/opt/game-review-backups/$release"
mkdir -p "$backup_root" {quoted_dir}

cd {quoted_dir}
grep -q '^CORS_ORIGINS=' {quoted_env} || printf '\\nCORS_ORIGINS=http://YOUR_SERVER_IP_OR_DOMAIN\\n' >> {quoted_env}

docker compose exec -T mysql sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"' | gzip -9 > "$backup_root/mysql.sql.gz"
tar -czf "$backup_root/source.tar.gz" --exclude='.env' .

old_backend="$(docker inspect -f '{{{{.Image}}}}' game-review-backend 2>/dev/null || true)"
old_frontend="$(docker inspect -f '{{{{.Image}}}}' game-review-frontend 2>/dev/null || true)"
if [ -n "$old_backend" ]; then docker tag "$old_backend" "game-review-backend:rollback-$release"; fi
if [ -n "$old_frontend" ]; then docker tag "$old_frontend" "game-review-frontend:rollback-$release"; fi

if ! docker volume inspect game-review-game-assets >/dev/null 2>&1; then
  assets_copy="$backup_root/game-assets"
  mkdir -p "$assets_copy"
  if docker inspect game-review-backend >/dev/null 2>&1; then
    docker cp game-review-backend:/app/public/games/. "$assets_copy/" || true
  fi
  docker volume create game-review-game-assets >/dev/null
  docker run --rm -v game-review-game-assets:/target -v "$assets_copy":/source:ro \
    docker.m.daocloud.io/library/alpine:3.20 sh -c 'cp -a /source/. /target/ 2>/dev/null || true'
fi

find {quoted_dir} -mindepth 1 -maxdepth 1 ! -name '.env' -exec rm -rf -- {{}} +
tar -xzf {quoted_archive} -C {quoted_dir}
cd {quoted_dir}
docker compose config --quiet

export IMAGE_TAG="$release"
docker compose build backend frontend
docker compose run --rm --no-deps backend node dist/cli/probeOss.js | tee "$backup_root/oss-probe.log"
grep -q 'OSS_PROBE_OK' "$backup_root/oss-probe.log"

if ! docker compose run --rm backend node dist/utils/initDb.js; then
  gunzip -c "$backup_root/mysql.sql.gz" | docker compose exec -T mysql sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"'
  exit 1
fi

rollback_app() {{
  if [ -n "$old_backend" ] && [ -n "$old_frontend" ]; then
    IMAGE_TAG="rollback-$release" docker compose up -d --no-build backend frontend
  fi
}}
trap 'rollback_app' ERR

docker compose up -d --remove-orphans backend frontend
for attempt in $(seq 1 30); do
  live="$(curl -fsS -o /dev/null -w '%{{http_code}}' http://127.0.0.1/health/live || true)"
  ready="$(curl -fsS -o /dev/null -w '%{{http_code}}' http://127.0.0.1/health/ready || true)"
  api="$(curl -fsS -o /dev/null -w '%{{http_code}}' http://127.0.0.1/api/games || true)"
  if [ "$live" = 200 ] && [ "$ready" = 200 ] && [ "$api" = 200 ]; then break; fi
  if [ "$attempt" = 30 ]; then exit 1; fi
  sleep 2
done
trap - ERR
docker compose ps
docker compose logs --tail=120 backend frontend
rm -f {quoted_archive} {quoted_checksum}
echo "DEPLOY_RELEASE=$release"
"""


def archive_filter(info: tarfile.TarInfo) -> tarfile.TarInfo | None:
    parts = PurePosixPath(info.name).parts
    if any(part in EXCLUDED_DIRS for part in parts):
        return None
    if parts and parts[-1] == '.env':
        return None
    return info


def build_archive() -> Path:
    handle = tempfile.NamedTemporaryFile(prefix='game-review-', suffix='.tar.gz', delete=False)
    archive_path = Path(handle.name)
    handle.close()
    with tarfile.open(archive_path, 'w:gz') as archive:
        for child in ROOT.iterdir():
            if child.name in EXCLUDED_DIRS or child.name == '.env':
                continue
            archive.add(child, arcname=child.name, filter=archive_filter)
    return archive_path


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def checksum_manifest(checksum: str) -> str:
    return f'{checksum}  {REMOTE_ARCHIVE}\n'


def redact(line: str) -> str:
    return re.sub(
        r'(?i)(ALIYUN_ACCESS_KEY_(?:ID|SECRET)\\s*[=:]\\s*)\\S+',
        r'\\1<redacted>',
        line,
    )


def load_known_hosts(client: paramiko.SSHClient, known_hosts: Path | None = None) -> None:
    path = known_hosts or (Path.home() / '.ssh' / 'known_hosts')
    if not path.is_file():
        raise FileNotFoundError(f'OpenSSH known_hosts file not found: {path}')
    client.load_host_keys(str(path))


def configure_keepalive(client: paramiko.SSHClient, interval_seconds: int = 15) -> None:
    transport = client.get_transport()
    if transport is None:
        raise RuntimeError('SSH transport is unavailable')
    transport.set_keepalive(interval_seconds)


def run_remote(client: paramiko.SSHClient, command: str) -> None:
    transport = client.get_transport()
    if transport is None:
        raise RuntimeError('SSH transport is unavailable')
    channel = transport.open_session()
    channel.set_combine_stderr(True)
    channel.exec_command(command)
    with channel.makefile('r') as output:
        for line in output:
            print(redact(line), end='')
    exit_code = channel.recv_exit_status()
    if exit_code != 0:
        raise RuntimeError(f'remote deployment failed with exit code {exit_code}')


def main() -> int:
    parser = argparse.ArgumentParser(description='Safely deploy while preserving production data and assets')
    parser.add_argument('--host', default='YOUR_SERVER_IP_OR_DOMAIN')
    parser.add_argument('--user', default='root')
    parser.add_argument('--remote-dir', default='/opt/game-review-platform')
    parser.add_argument('--key-file', help='SSH private key path (avoids password prompt)')
    parser.add_argument('--skip-local-gate', action='store_true')
    args = parser.parse_args()

    if not args.skip_local_gate:
        run_local_gate()

    key_file = Path(args.key_file).expanduser().resolve() if args.key_file else None
    if key_file and not key_file.is_file():
        parser.error(f'SSH key file not found: {key_file}')
    password = None if key_file else getpass.getpass(f'Password for {args.user}@{args.host}: ')
    archive_path = build_archive()
    checksum = sha256_file(archive_path)
    client = paramiko.SSHClient()
    load_known_hosts(client)
    client.set_missing_host_key_policy(paramiko.RejectPolicy())

    try:
        client.connect(
            hostname=args.host,
            username=args.user,
            password=password,
            key_filename=str(key_file) if key_file else None,
            look_for_keys=False,
            allow_agent=False,
            timeout=15,
            auth_timeout=15,
        )
        configure_keepalive(client)
        run_remote(client, f'mkdir -p {shlex.quote(args.remote_dir)}')
        with client.open_sftp() as sftp:
            sftp.put(str(archive_path), REMOTE_ARCHIVE)
            with sftp.file(REMOTE_CHECKSUM, 'w') as remote_checksum:
                remote_checksum.write(checksum_manifest(checksum))
        run_remote(client, build_remote_deploy_command(args.remote_dir))
        print('DEPLOY_OK')
        return 0
    finally:
        password = None
        client.close()
        archive_path.unlink(missing_ok=True)


if __name__ == '__main__':
    raise SystemExit(main())
