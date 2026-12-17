import pino, { type Logger } from 'pino';

/**
 * Campos sensíveis que nunca devem aparecer em logs estruturados (seção 19).
 */
const REDACTED_PATHS = [
  'token',
  'sessionToken',
  'deviceToken',
  'password',
  'passwordHash',
  'hand',
  'cards',
  'privateState',
  '*.token',
  '*.sessionToken',
  '*.deviceToken',
  '*.password',
  '*.passwordHash',
  '*.hand',
  '*.cards',
  '*.privateState',
];

export function createLogger(level?: string): Logger {
  return pino({
    level: level ?? process.env.LOG_LEVEL ?? 'info',
    redact: {
      paths: REDACTED_PATHS,
      censor: '[REDACTED]',
    },
  });
}
