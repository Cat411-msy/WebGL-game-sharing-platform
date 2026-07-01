import { z } from 'zod';

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  JWT_SECRET: z.string().default('default_secret'),
  MYSQL_PASSWORD: z.string().default('game_review_password'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
});

const unsafeJwtSecrets = new Set([
  '',
  'default_secret',
  'change-me',
  'game_review_jwt_secret_key_change_in_production',
]);
const unsafeDatabasePasswords = new Set([
  '',
  'game_review_password',
  'game_review_password_change_me',
  'password',
]);

export interface RuntimeConfig {
  nodeEnv: 'development' | 'test' | 'production';
  jwtSecret: string;
  mysqlPassword: string;
  corsOrigins: string[];
}

export const parseRuntimeConfig = (
  source: Record<string, string | undefined>
): RuntimeConfig => {
  const env = environmentSchema.parse(source);

  if (env.NODE_ENV === 'production') {
    if (unsafeJwtSecrets.has(env.JWT_SECRET) || env.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET must be explicitly configured for production');
    }
    if (unsafeDatabasePasswords.has(env.MYSQL_PASSWORD)) {
      throw new Error('MYSQL_PASSWORD must be explicitly configured for production');
    }
  }

  const corsOrigins = env.CORS_ORIGINS
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (corsOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must contain at least one allowed origin');
  }

  return {
    nodeEnv: env.NODE_ENV,
    jwtSecret: env.JWT_SECRET,
    mysqlPassword: env.MYSQL_PASSWORD,
    corsOrigins,
  };
};

export const runtimeConfig = parseRuntimeConfig(process.env);
