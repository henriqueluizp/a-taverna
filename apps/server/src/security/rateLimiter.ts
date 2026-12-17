import { GAME_CONFIG } from '@taverna/config';

/**
 * Rate limiter de janela deslizante (sliding window) em memória por chave (socketId ou IP).
 */
export class SlidingWindowRateLimiter {
  private readonly timestamps = new Map<string, number[]>();
  private readonly maxEvents: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(options?: { maxEvents?: number; windowMs?: number; now?: () => number }) {
    this.maxEvents = options?.maxEvents ?? GAME_CONFIG.rateLimit.eventsPerSecond;
    this.windowMs = options?.windowMs ?? 1000;
    this.now = options?.now ?? (() => Date.now());
  }

  consume(key: string): boolean {
    if (this.maxEvents <= 0) return true;
    const current = this.now();
    const cutoff = current - this.windowMs;
    const list = this.timestamps.get(key) ?? [];
    const recent = list.filter((ts) => ts > cutoff);

    if (recent.length >= this.maxEvents) {
      this.timestamps.set(key, recent);
      return false;
    }

    recent.push(current);
    this.timestamps.set(key, recent);
    return true;
  }

  clear(key: string): void {
    this.timestamps.delete(key);
  }
}

/**
 * Cooldown mínimo entre mensagens de chat por jogador (evita spam).
 */
export class ChatCooldownLimiter {
  private readonly lastSent = new Map<string, number>();
  private readonly minIntervalMs: number;
  private readonly now: () => number;

  constructor(options?: { minIntervalMs?: number; now?: () => number }) {
    this.minIntervalMs = options?.minIntervalMs ?? GAME_CONFIG.chat.minIntervalMs;
    this.now = options?.now ?? (() => Date.now());
  }

  consume(key: string): boolean {
    if (this.minIntervalMs <= 0) return true;
    const current = this.now();
    const prev = this.lastSent.get(key) ?? 0;
    if (current - prev < this.minIntervalMs) {
      return false;
    }
    this.lastSent.set(key, current);
    return true;
  }

  clear(key: string): void {
    this.lastSent.delete(key);
  }
}
