import crypto from 'node:crypto';

/** Gera token criptográfico aleatório em hexadecimal. */
export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/** Gera identificador curto único com prefixo. */
export function generateId(prefix: string, bytes = 6): string {
  return `${prefix}_${crypto.randomBytes(bytes).toString('hex')}`;
}

/** Calcula HMAC-SHA256 de um token com segredo do servidor (nunca armazena token em texto puro). */
export function hashToken(token: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

/** Gera hash SHA-256 com sal para senha opcional de sala. */
export function hashRoomPassword(password: string, secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${salt}:${password}`)
    .digest('hex');
  return `${salt}:${digest}`;
}

/** Verifica senha de sala em tempo constante. */
export function verifyRoomPassword(password: string, storedHash: string, secret: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const actualHex = crypto
    .createHmac('sha256', secret)
    .update(`${salt}:${password}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(actualHex, 'hex');
  if (expectedBuf.length !== actualBuf.length) return false;

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
