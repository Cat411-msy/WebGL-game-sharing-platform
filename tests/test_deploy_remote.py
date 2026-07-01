import unittest
import os
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import Mock

from scripts.deploy_remote import (
    LOCAL_GATE_COMMANDS,
    REMOTE_ARCHIVE,
    build_remote_deploy_command,
    checksum_manifest,
    configure_keepalive,
    load_known_hosts,
)
from scripts.fix_remote_oss_cors import build_oss_cors_script
from scripts.publish_live_demo import build_live_demo_cleanup_script


class RemoteDeployCommandTest(unittest.TestCase):
    def test_windows_local_gate_uses_npm_cmd(self):
        if os.name != 'nt':
            self.skipTest('Windows-specific command resolution')

        self.assertTrue(all(command[0] == 'npm.cmd' for command in LOCAL_GATE_COMMANDS))

    def test_checksum_manifest_uses_a_real_line_ending(self):
        checksum = 'a' * 64
        manifest = checksum_manifest(checksum)

        self.assertTrue(manifest.endswith('\n'))
        self.assertNotIn('\\n', manifest)

    def test_oss_cors_fixer_runs_as_a_direct_script(self):
        result = subprocess.run(
            [sys.executable, 'scripts/fix_remote_oss_cors.py', '--help'],
            capture_output=True,
            text=True,
        )

        self.assertEqual(result.returncode, 0, result.stderr)

    def test_backend_image_uses_bcrypt_prebuild_without_alpine_toolchain(self):
        dockerfile = (Path(__file__).parents[1] / 'backend' / 'Dockerfile').read_text(encoding='utf-8')

        self.assertNotIn('apk add --no-cache python3 make g++', dockerfile)

    def test_preserves_remote_env_and_rebuilds_services(self):
        command = build_remote_deploy_command('/opt/game-review-platform')

        self.assertIn("test -s '/opt/game-review-platform/.env'", command)
        self.assertIn("! -name '.env'", command)
        self.assertNotIn("rm -rf '/opt/game-review-platform'/*", command)
        self.assertIn('sha256sum -c', command)
        self.assertIn('mysqldump', command)
        self.assertIn('rollback-', command)
        self.assertIn('docker compose build', command)
        self.assertIn('node dist/utils/initDb.js', command)
        self.assertIn('docker compose up -d', command)
        self.assertIn('/health/live', command)
        self.assertIn('/health/ready', command)
        self.assertIn('OSS_PROBE_OK', command)
        self.assertIn('CORS_ORIGINS=', command)

    def test_compose_uses_unique_image_tags_and_persistent_game_assets(self):
        compose = (Path(__file__).parents[1] / 'docker-compose.yml').read_text(encoding='utf-8')

        self.assertNotIn('version:', compose)
        self.assertIn('game-review-backend:${IMAGE_TAG', compose)
        self.assertIn('game-review-frontend:${IMAGE_TAG', compose)
        self.assertIn('game-assets:/app/public/games', compose)
        self.assertIn('game-assets:', compose)

    def test_loads_the_explicit_windows_openssh_known_hosts_file(self):
        with TemporaryDirectory() as directory:
            known_hosts = Path(directory) / 'known_hosts'
            known_hosts.write_text('', encoding='utf-8')
            client = Mock()

            load_known_hosts(client, known_hosts)

            client.load_host_keys.assert_called_once_with(str(known_hosts))

    def test_enables_transport_keepalive_for_long_remote_builds(self):
        transport = Mock()
        client = Mock()
        client.get_transport.return_value = transport

        configure_keepalive(client, interval_seconds=15)

        transport.set_keepalive.assert_called_once_with(15)

    def test_remote_oss_cors_allows_multipart_completion_headers(self):
        command = build_oss_cors_script('http://YOUR_SERVER_IP_OR_DOMAIN')

        self.assertIn("allowedHeader: ['*']", command)
        self.assertIn("allowedMethod: ['GET', 'HEAD', 'PUT', 'POST']", command)
        self.assertIn('allowedOrigin: ["http://YOUR_SERVER_IP_OR_DOMAIN"]', command)

    def test_live_demo_cleanup_preserves_the_published_game(self):
        script = build_live_demo_cleanup_script(16)

        self.assertIn('g.id <> 16', script)
        self.assertIn("SET u.status = 'disabled'", script)
        self.assertIn('OSS_CLEANUP_SKIPPED', script)


if __name__ == '__main__':
    unittest.main()
