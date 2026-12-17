import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import type {
  BotDifficulty,
  BotObservation,
  BotPersonality,
  PlayerActionIntent,
  ReactionIntent,
} from '@taverna/shared';
import { DIFFICULTIES } from '@taverna/config';
import { createSeededRng } from '@taverna/game-engine';
import type { BotMemorySnapshot } from './types.js';
import { sanitizeObservation } from './types.js';
import { BotMemory } from './memory.js';
import { chooseAction, chooseReaction } from './bot.js';

export interface BotWorkerRequest {
  kind: 'action' | 'reaction';
  difficulty: BotDifficulty;
  personality: BotPersonality;
  observation: BotObservation;
  memorySnapshot?: BotMemorySnapshot;
  cpuBudgetMs?: number;
  monteCarloSamples?: number;
  seed?: number;
}

export type BotWorkerResponse =
  | { ok: true; kind: 'action'; result: PlayerActionIntent }
  | { ok: true; kind: 'reaction'; result: ReactionIntent }
  | { ok: false; error: string };

/**
 * Executa a decisão de forma síncrona (usado tanto no simulador headless quanto como fallback).
 */
export function executeWorkerRequestSync(req: BotWorkerRequest): BotWorkerResponse {
  try {
    const obs = sanitizeObservation(req.observation);
    const memory = req.memorySnapshot ? BotMemory.fromSnapshot(req.memorySnapshot) : undefined;
    const rng = req.seed !== undefined ? createSeededRng(req.seed) : Math.random;

    if (req.kind === 'action') {
      const result = chooseAction({
        difficulty: req.difficulty,
        personality: req.personality,
        observation: obs,
        memory,
        rng,
        cpuBudgetMs: req.cpuBudgetMs,
        monteCarloSamples: req.monteCarloSamples,
      });
      return { ok: true, kind: 'action', result };
    }

    const result = chooseReaction({
      difficulty: req.difficulty,
      personality: req.personality,
      observation: obs,
      memory,
      rng,
      cpuBudgetMs: req.cpuBudgetMs,
      monteCarloSamples: req.monteCarloSamples,
    });
    return { ok: true, kind: 'reaction', result };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Executa uma decisão pesada (ex: nível Mestre no servidor) em uma Worker Thread dedicada,
 * respeitando o orçamento de CPU + margem de inicialização, com fallback síncrono garantido.
 */
export async function decideActionInWorker(
  req: Omit<BotWorkerRequest, 'kind'>,
): Promise<PlayerActionIntent> {
  const fullReq: BotWorkerRequest = {
    ...req,
    kind: 'action',
    observation: sanitizeObservation(req.observation),
  };

  const res = await runInWorkerOrFallback(fullReq);
  if (res.ok && res.kind === 'action') {
    return res.result;
  }
  // Fallback garantido
  const syncRes = executeWorkerRequestSync(fullReq);
  if (syncRes.ok && syncRes.kind === 'action') {
    return syncRes.result;
  }
  throw new Error(syncRes.ok ? 'Resposta inesperada do worker.' : syncRes.error);
}

export async function decideReactionInWorker(
  req: Omit<BotWorkerRequest, 'kind'>,
): Promise<ReactionIntent> {
  const fullReq: BotWorkerRequest = {
    ...req,
    kind: 'reaction',
    observation: sanitizeObservation(req.observation),
  };

  const res = await runInWorkerOrFallback(fullReq);
  if (res.ok && res.kind === 'reaction') {
    return res.result;
  }
  const syncRes = executeWorkerRequestSync(fullReq);
  if (syncRes.ok && syncRes.kind === 'reaction') {
    return syncRes.result;
  }
  return { kind: 'pass', playerId: fullReq.observation.selfId };
}

function runInWorkerOrFallback(req: BotWorkerRequest): Promise<BotWorkerResponse> {
  const filename = fileURLToPath(import.meta.url);
  // Só dispara Worker Thread quando rodando em arquivo JS compilado ou ambiente que suporta o arquivo diretamente
  if (!filename.endsWith('.js') && !filename.endsWith('.mjs')) {
    return Promise.resolve(executeWorkerRequestSync(req));
  }

  const budget = req.cpuBudgetMs ?? DIFFICULTIES[req.difficulty].cpuBudgetMs;
  const hardTimeoutMs = Math.max(250, budget + 200);

  return new Promise((resolve) => {
    let settled = false;
    let worker: Worker | null = null;

    const finish = (response: BotWorkerResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (worker) {
        void worker.terminate();
      }
      resolve(response);
    };

    const timer = setTimeout(() => {
      finish(executeWorkerRequestSync({ ...req, cpuBudgetMs: Math.min(budget, 15) }));
    }, hardTimeoutMs);

    try {
      worker = new Worker(filename, { workerData: req });
      worker.once('message', (msg: BotWorkerResponse) => finish(msg));
      worker.once('error', () => finish(executeWorkerRequestSync(req)));
      worker.once('exit', (code) => {
        if (!settled && code !== 0) {
          finish(executeWorkerRequestSync(req));
        }
      });
    } catch {
      finish(executeWorkerRequestSync(req));
    }
  });
}

// Entrypoint quando carregado como Worker Thread
if (!isMainThread && parentPort && workerData) {
  const response = executeWorkerRequestSync(workerData as BotWorkerRequest);
  parentPort.postMessage(response);
}
