import { randomInt as cryptoRandomInt } from 'node:crypto';
import type { RandomGenerator } from '@taverna/shared';

const MAX_CRYPTO_RANGE = 0x100000000; // 2^32

/**
 * Gerador criptograficamente seguro padrão baseado em `node:crypto.randomInt`,
 * retornando floats uniformes no intervalo [0, 1).
 */
export function createCryptoRng(): RandomGenerator {
  return () => cryptoRandomInt(0, MAX_CRYPTO_RANGE) / MAX_CRYPTO_RANGE;
}

/**
 * PRNG determinístico Mulberry32 para testes e simulações reprodutíveis.
 */
export function createSeededRng(seed: number): RandomGenerator {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / MAX_CRYPTO_RANGE;
  };
}

/** Retorna inteiro uniforme em [0, maxExclusive). */
export function nextInt(rng: RandomGenerator, maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError(`maxExclusive deve ser inteiro positivo, recebido: ${maxExclusive}`);
  }
  const value = rng();
  const clamped = value < 0 ? 0 : value >= 1 ? 0.999999999999 : value;
  return Math.floor(clamped * maxExclusive);
}

/** Embaralhamento Fisher-Yates in-place. */
export function shuffleInPlace<T>(items: T[], rng: RandomGenerator): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = nextInt(rng, i + 1);
    const tmp = items[i]!;
    items[i] = items[j]!;
    items[j] = tmp;
  }
  return items;
}

/** Escolhe um elemento aleatório de uma lista não vazia. */
export function pickRandom<T>(items: readonly T[], rng: RandomGenerator): T {
  if (items.length === 0) {
    throw new RangeError('Não é possível escolher elemento aleatório de lista vazia.');
  }
  return items[nextInt(rng, items.length)]!;
}

/** Escolhe até `count` elementos distintos aleatórios sem mutar a lista original. */
export function sampleDistinct<T>(items: readonly T[], count: number, rng: RandomGenerator): T[] {
  const pool = [...items];
  const take = Math.min(count, pool.length);
  const result: T[] = [];
  for (let i = 0; i < take; i++) {
    const idx = nextInt(rng, pool.length);
    result.push(pool.splice(idx, 1)[0]!);
  }
  return result;
}
