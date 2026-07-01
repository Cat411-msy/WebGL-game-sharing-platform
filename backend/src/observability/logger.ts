export const REDACTED_VALUE = '[REDACTED]';

const SENSITIVE_KEY_PARTS = [
  'password',
  'jwt',
  'accesskey',
  'ststoken',
  'authorization',
];

const normalizeKey = (key: string) => key.replace(/[^a-z0-9]/gi, '').toLowerCase();

const isSensitiveKey = (key: string) => {
  const normalized = normalizeKey(key);
  return SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part));
};

const redactValue = (value: unknown, ancestors: Set<object>): unknown => {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }

  if (typeof value !== 'object' || value === null) {
    return value;
  }

  if (ancestors.has(value)) {
    return '[Circular]';
  }

  ancestors.add(value);
  const redacted = Array.isArray(value)
    ? value.map((nestedValue) => redactValue(nestedValue, ancestors))
    : Object.fromEntries(
        Object.entries(value).map(([key, nestedValue]) => [
          key,
          isSensitiveKey(key)
            ? REDACTED_VALUE
            : redactValue(nestedValue, ancestors),
        ])
      );
  ancestors.delete(value);
  return redacted;
};

export const redactSensitive = (value: unknown): unknown =>
  redactValue(value, new Set());

export type LogLevel = 'info' | 'warn' | 'error';
export type LogFields = Record<string, unknown>;

export interface JsonLogger {
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
}

export interface JsonLoggerOptions {
  now?: () => Date;
  write?: (line: string) => void;
}

export const createJsonLogger = (options: JsonLoggerOptions = {}): JsonLogger => {
  const now = options.now ?? (() => new Date());
  const write = options.write ?? ((line: string) => process.stdout.write(line));

  const log = (level: LogLevel, message: string, fields: LogFields = {}) => {
    const redactedFields = redactSensitive(fields) as LogFields;
    write(`${JSON.stringify({
      ...redactedFields,
      timestamp: now().toISOString(),
      level,
      message,
    })}\n`);
  };

  return {
    info: (message, fields) => log('info', message, fields),
    warn: (message, fields) => log('warn', message, fields),
    error: (message, fields) => log('error', message, fields),
  };
};

export const logger = createJsonLogger();

export default logger;
