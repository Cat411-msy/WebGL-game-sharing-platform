const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');

test('the upload page never falls back to sending the ZIP through the backend', () => {
  const source = fs.readFileSync(path.join(root, 'frontend/src/pages/UploadPage.tsx'), 'utf8');

  assert.doesNotMatch(source, /uploadWithFallback/);
  assert.doesNotMatch(source, /uploadWebGL\s*\(/);
  assert.doesNotMatch(source, /服务器直传/);
});

test('the games router does not expose the legacy backend ZIP upload endpoint', () => {
  const source = fs.readFileSync(path.join(root, 'backend/src/routes/games.ts'), 'utf8');

  assert.doesNotMatch(source, /router\.post\('\/:id\/upload'/);
});

test('the game iframe preserves the OSS origin so Unity resources can load', () => {
  const source = fs.readFileSync(path.join(root, 'frontend/src/pages/GameDetailPage.tsx'), 'utf8');

  assert.match(source, /sandbox="[^"]*allow-same-origin[^"]*"/);
});

test('only teachers can publish a processed game', () => {
  const source = fs.readFileSync(path.join(root, 'backend/src/routes/games.ts'), 'utf8');

  assert.match(
    source,
    /router\.put\('\/:id\/publish',\s*authMiddleware,\s*teacherMiddleware,\s*publishGame\)/,
  );
});

test('nginx proxies only processed WebGL objects and removes forced-download headers', () => {
  const source = fs.readFileSync(path.join(root, 'frontend/nginx.conf'), 'utf8');

  assert.match(source, /location \^~ \/webgl-content\/webgl-games\//);
  assert.match(source, /proxy_pass https:\/\/example-webgl-bucket\.oss-cn-hangzhou\.aliyuncs\.com\/webgl-games\//);
  assert.match(source, /proxy_hide_header Content-Disposition/);
  assert.match(source, /proxy_hide_header x-oss-force-download/);
  assert.doesNotMatch(source, /proxy_pass [^;\n]*game-zips/);
});

test('nginx proxies uploaded game covers to the backend image route', () => {
  const source = fs.readFileSync(path.join(root, 'frontend/nginx.conf'), 'utf8');

  assert.match(source, /location \/images\/\s*\{[\s\S]*?proxy_pass http:\/\/backend:3001;/);
});
