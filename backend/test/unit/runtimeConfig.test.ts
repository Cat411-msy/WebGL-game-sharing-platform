import { describe, expect, it } from 'vitest';
import { parseRuntimeConfig } from '../../src/config/runtime';

const productionEnv = {
  NODE_ENV: 'production',
  JWT_SECRET: 'a-production-secret-that-is-long-enough',
  MYSQL_PASSWORD: 'a-unique-production-database-password',
  CORS_ORIGINS: 'https://games.example.edu,https://games-test.example.edu',
};

describe('runtime configuration', () => {
  it.each([
    [{ ...productionEnv, JWT_SECRET: 'default_secret' }, 'JWT_SECRET'],
    [{ ...productionEnv, JWT_SECRET: 'game_review_jwt_secret_key_change_in_production' }, 'JWT_SECRET'],
    [{ ...productionEnv, JWT_SECRET: '' }, 'JWT_SECRET'],
    [{ ...productionEnv, MYSQL_PASSWORD: 'game_review_password' }, 'MYSQL_PASSWORD'],
    [{ ...productionEnv, MYSQL_PASSWORD: 'game_review_password_change_me' }, 'MYSQL_PASSWORD'],
    [{ ...productionEnv, MYSQL_PASSWORD: '' }, 'MYSQL_PASSWORD'],
  ])('rejects unsafe production credentials', (env, field) => {
    expect(() => parseRuntimeConfig(env)).toThrow(field);
  });

  it('parses an explicit production CORS allowlist', () => {
    expect(parseRuntimeConfig(productionEnv).corsOrigins).toEqual([
      'https://games.example.edu',
      'https://games-test.example.edu',
    ]);
  });

  it('allows safe test defaults without weakening production', () => {
    expect(parseRuntimeConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret',
      MYSQL_PASSWORD: 'test-password',
      CORS_ORIGINS: 'http://127.0.0.1:5173',
    }).nodeEnv).toBe('test');
  });
});
