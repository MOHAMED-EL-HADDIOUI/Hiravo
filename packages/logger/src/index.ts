import pino, { Logger, LoggerOptions } from 'pino';

export interface LogContext {
  tenantId?: string;
  userId?: string;
  correlationId?: string;
  service?: string;
}

const REDACTED_PATHS = [
  'password',
  'password_hash',
  'passwordHash',
  'mfa_secret',
  'mfaSecret',
  'totpCode',
  'token',
  'refreshToken',
  'accessToken',
  'authorization',
  'req.headers.authorization',
  'headers.authorization',
];

export function createLogger(serviceName: string, options?: LoggerOptions): Logger {
  const isDev = process.env.NODE_ENV !== 'production';

  return pino({
    level: process.env.LOG_LEVEL || (isDev ? 'debug' : 'info'),
    redact: {
      paths: REDACTED_PATHS,
      censor: '[REDACTED]',
    },
    base: {
      service: serviceName,
      env: process.env.NODE_ENV || 'development',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...options,
  });
}

export type { Logger } from 'pino';
