const { spawnSync } = require('node:child_process');

if (process.env.LOAD_ENABLED !== '1') {
  console.log('SKIP load test: set LOAD_ENABLED=1 and provide isolated load fixtures');
  process.exit(0);
}

const args = [
  'compose',
  '--env-file',
  '.env.test',
  '-f',
  'docker-compose.test.yml',
  '--profile',
  'load',
  'run',
  '--rm',
  'k6',
];
const result = spawnSync('docker', args, { stdio: 'inherit', shell: false });
if (result.error) {
  console.error(`load test could not start: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
