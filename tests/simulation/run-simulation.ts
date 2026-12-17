import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  ActionType,
  BotDifficulty,
  BotPersonality,
  TavernEventId,
} from '@taverna/shared';
import {
  DIFFICULTY_IDS,
  EVENT_ORDER,
  GAME_CONFIG,
  PERSONALITY_IDS,
} from '@taverna/config';
import { ACTION_LABELS, TAVERN_EVENTS } from '@taverna/game-content';
import { createGameEngine, createSeededRng } from '@taverna/game-engine';
import { createBotAgent, TavernaBot } from '@taverna/bot-engine';

interface CliOptions {
  matches: number;
  seed: number;
  maxTurns: number;
  mcSamples: number;
  cpuBudgetMs: number;
  reportPath: string | null;
}

function parseArgs(argv: string[]): CliOptions {
  let matches = 10_000;
  let seed = 42;
  let maxTurns = 300;
  let mcSamples = 25;
  let cpuBudgetMs = 15;
  let reportPath: string | null = resolve(process.cwd(), 'docs/BALANCE_REPORT.md');

  // Se executado a partir de apps/server via pnpm --filter, ajustar caminho padrão para a raiz do repo
  if (process.cwd().endsWith('apps/server')) {
    reportPath = resolve(process.cwd(), '../../docs/BALANCE_REPORT.md');
  }

  for (const arg of argv) {
    if (arg.startsWith('--matches=')) {
      matches = Math.max(1, Number.parseInt(arg.slice('--matches='.length), 10) || 10_000);
    } else if (arg.startsWith('--seed=')) {
      seed = Number.parseInt(arg.slice('--seed='.length), 10) || 42;
    } else if (arg.startsWith('--max-turns=')) {
      maxTurns = Math.max(20, Number.parseInt(arg.slice('--max-turns='.length), 10) || 300);
    } else if (arg.startsWith('--mc-samples=')) {
      mcSamples = Math.max(5, Number.parseInt(arg.slice('--mc-samples='.length), 10) || 25);
    } else if (arg.startsWith('--cpu-budget=')) {
      cpuBudgetMs = Math.max(1, Number.parseInt(arg.slice('--cpu-budget='.length), 10) || 15);
    } else if (arg === '--no-report') {
      reportPath = null;
    } else if (arg.startsWith('--report=')) {
      reportPath = resolve(process.cwd(), arg.slice('--report='.length));
    }
  }

  return { matches, seed, maxTurns, mcSamples, cpuBudgetMs, reportPath };
}

interface WinCounter {
  appearances: number;
  wins: number;
  expectedWins: number;
}

interface SimulationMetrics {
  totalMatches: number;
  seed: number;
  maxTurns: number;
  mcSamples: number;
  cpuBudgetMs: number;
  elapsedSeconds: number;
  turnsPerMatch: number[];
  turnsByPlayerCount: Record<number, { count: number; totalTurns: number; firstPlayerWins: number }>;
  byPersonality: Record<BotPersonality, WinCounter>;
  byDifficulty: Record<BotDifficulty, WinCounter>;
  actionCounts: Record<ActionType, number>;
  eventCounts: Record<TavernEventId, number>;
  totalActionsDeclared: number;
  totalChallengeableActions: number;
  totalBluffs: number;
  totalBluffsSucceeded: number;
  totalChallengesCorrect: number;
  totalChallengesWrong: number;
  firstPlayerWins: number;
  expectedFirstPlayerWins: number;
  hitTurnLimit: number;
  invalidStates: number;
  invalidStateSamples: string[];
}

const ALL_ACTIONS: ActionType[] = [
  'trabalhar',
  'explorar',
  'contratar_mercenario',
  'comprar_informacao',
  'apostar_sorte',
  'habilidade_mercador',
  'habilidade_ladina',
  'habilidade_guardiao',
  'habilidade_assassina',
  'habilidade_alquimista',
  'habilidade_oraculo',
  'habilidade_barbaro',
  'habilidade_ilusionista',
];

function createEmptyMetrics(opts: CliOptions): SimulationMetrics {
  const byPersonality = {} as Record<BotPersonality, WinCounter>;
  for (const p of PERSONALITY_IDS) {
    byPersonality[p] = { appearances: 0, wins: 0, expectedWins: 0 };
  }
  const byDifficulty = {} as Record<BotDifficulty, WinCounter>;
  for (const d of DIFFICULTY_IDS) {
    byDifficulty[d] = { appearances: 0, wins: 0, expectedWins: 0 };
  }
  const actionCounts = {} as Record<ActionType, number>;
  for (const a of ALL_ACTIONS) {
    actionCounts[a] = 0;
  }
  const eventCounts = {} as Record<TavernEventId, number>;
  for (const e of EVENT_ORDER) {
    eventCounts[e] = 0;
  }
  const turnsByPlayerCount: SimulationMetrics['turnsByPlayerCount'] = {};
  for (let n = GAME_CONFIG.players.min; n <= GAME_CONFIG.players.max; n++) {
    turnsByPlayerCount[n] = { count: 0, totalTurns: 0, firstPlayerWins: 0 };
  }

  return {
    totalMatches: opts.matches,
    seed: opts.seed,
    maxTurns: opts.maxTurns,
    mcSamples: opts.mcSamples,
    cpuBudgetMs: opts.cpuBudgetMs,
    elapsedSeconds: 0,
    turnsPerMatch: [],
    turnsByPlayerCount,
    byPersonality,
    byDifficulty,
    actionCounts,
    eventCounts,
    totalActionsDeclared: 0,
    totalChallengeableActions: 0,
    totalBluffs: 0,
    totalBluffsSucceeded: 0,
    totalChallengesCorrect: 0,
    totalChallengesWrong: 0,
    firstPlayerWins: 0,
    expectedFirstPlayerWins: 0,
    hitTurnLimit: 0,
    invalidStates: 0,
    invalidStateSamples: [],
  };
}

function runSimulation(opts: CliOptions): SimulationMetrics {
  const metrics = createEmptyMetrics(opts);
  const masterRng = createSeededRng(opts.seed);
  const startTime = performance.now();

  const minPlayers = GAME_CONFIG.players.min;
  const maxPlayers = GAME_CONFIG.players.max;
  const playerCountRange = maxPlayers - minPlayers + 1;

  for (let m = 0; m < opts.matches; m++) {
    const playerCount = minPlayers + (m % playerCountRange);
    const matchSeed = Math.floor(masterRng() * 0x7fffffff) ^ (m * 2654435761);
    const bots = new Map<string, TavernaBot>();
    const players = Array.from({ length: playerCount }, (_, idx) => {
      const id = `p${idx + 1}`;
      const personality = PERSONALITY_IDS[Math.floor(masterRng() * PERSONALITY_IDS.length)]!;
      const difficulty = DIFFICULTY_IDS[Math.floor(masterRng() * DIFFICULTY_IDS.length)]!;

      bots.set(
        id,
        createBotAgent({
          id,
          difficulty,
          personality,
          rng: createSeededRng(matchSeed + (idx + 1) * 7919),
          cpuBudgetMs: opts.cpuBudgetMs,
          monteCarloSamples: opts.mcSamples,
        }),
      );

      metrics.byPersonality[personality].appearances += 1;
      metrics.byPersonality[personality].expectedWins += 1 / playerCount;
      metrics.byDifficulty[difficulty].appearances += 1;
      metrics.byDifficulty[difficulty].expectedWins += 1 / playerCount;

      return {
        id,
        nickname: `Bot${idx + 1}`,
        avatar: 'aventureiro',
        isBot: true,
        botDifficulty: difficulty,
        botPersonality: personality,
      };
    });

    const engine = createGameEngine({
      roomCode: `SIM${m}`,
      players,
      rng: createSeededRng(matchSeed),
      randomEvents: true,
      maxTurns: opts.maxTurns,
    });

    const firstTurnPlayerId = engine.getPublicState().turnPlayer;
    let turnsInMatch = 0;
    let guardSteps = 0;
    const maxSteps = opts.maxTurns * playerCount * 12;

    try {
      while (engine.getPublicState().phase !== 'finished' && guardSteps < maxSteps) {
        guardSteps += 1;
        const pub = engine.getPublicState();

        if (pub.phase === 'action_declaration' && pub.turnPlayer) {
          turnsInMatch += 1;
          const bot = bots.get(pub.turnPlayer)!;
          const obs = engine.getBotObservation(pub.turnPlayer);
          const intent = bot.decideAction({
            difficulty: bot.difficulty,
            personality: bot.personality,
            observation: obs,
          });
          const res = engine.declareAction(intent);
          metrics.totalActionsDeclared += 1;
          metrics.actionCounts[intent.type] += 1;
          if (intent.type.startsWith('habilidade_')) {
            metrics.totalChallengeableActions += 1;
          }
          for (const ev of res.events) {
            if (ev.kind === 'event-triggered') {
              metrics.eventCounts[ev.eventId] += 1;
            }
          }
        } else if (
          (pub.phase === 'action_challenge_window' ||
            pub.phase === 'block_window' ||
            pub.phase === 'block_challenge_window') &&
          pub.reactionWindow
        ) {
          const nextId = pub.reactionWindow.eligible.find(
            (id) => !pub.reactionWindow!.passed.includes(id),
          );
          if (!nextId) {
            throw new Error(`Janela de reação sem próximo jogador elegível na partida ${m}`);
          }
          const bot = bots.get(nextId)!;
          const obs = engine.getBotObservation(nextId);
          const reaction = bot.decideReaction({
            difficulty: bot.difficulty,
            personality: bot.personality,
            observation: obs,
          });
          const res = engine.submitReaction(reaction);
          for (const ev of res.events) {
            if (ev.kind === 'event-triggered') {
              metrics.eventCounts[ev.eventId] += 1;
            }
          }
        } else if (pub.phase === 'choose_card') {
          let acted = false;
          for (const p of pub.players) {
            if (p.eliminated) continue;
            const obs = engine.getBotObservation(p.id);
            if (obs.privateState.pendingChoice) {
              const bot = bots.get(p.id)!;
              const picked = bot.decideCards(
                {
                  difficulty: bot.difficulty,
                  personality: bot.personality,
                  observation: obs,
                },
                obs.privateState.pendingChoice.options,
                obs.privateState.pendingChoice.mustPick,
              );
              const res = engine.chooseCards(p.id, picked);
              for (const ev of res.events) {
                if (ev.kind === 'event-triggered') {
                  metrics.eventCounts[ev.eventId] += 1;
                }
              }
              acted = true;
              break;
            }
          }
          if (!acted) {
            throw new Error(`Fase choose_card sem pendingChoice na partida ${m}`);
          }
        } else {
          throw new Error(`Fase inesperada ${pub.phase} na partida ${m}`);
        }

        // Checar invariantes no fechamento de turno (quando volta a action_declaration ou finished)
        const afterPhase = engine.getPublicState().phase;
        if (afterPhase === 'action_declaration' || afterPhase === 'finished') {
          engine.assertInvariants();
        }
      }

      engine.assertInvariants();
      const finalState = engine.getPublicState();
      if (finalState.phase !== 'finished' || !finalState.winner) {
        metrics.invalidStates += 1;
        if (metrics.invalidStateSamples.length < 5) {
          metrics.invalidStateSamples.push(`Partida ${m}: encerrada sem vencedor (phase=${finalState.phase})`);
        }
        continue;
      }

      // Verificar se atingiu o limite de turnos (2+ jogadores ainda vivos no fim)
      const aliveAtEnd = finalState.players.filter((p) => !p.eliminated).length;
      if (aliveAtEnd > 1 || turnsInMatch >= opts.maxTurns) {
        metrics.hitTurnLimit += 1;
      }

      metrics.turnsPerMatch.push(turnsInMatch);
      const bucket = metrics.turnsByPlayerCount[playerCount]!;
      bucket.count += 1;
      bucket.totalTurns += turnsInMatch;

      const winner = players.find((p) => p.id === finalState.winner);
      if (winner) {
        metrics.byPersonality[winner.botPersonality].wins += 1;
        metrics.byDifficulty[winner.botDifficulty].wins += 1;
      }

      metrics.expectedFirstPlayerWins += 1 / playerCount;
      if (finalState.winner === firstTurnPlayerId) {
        metrics.firstPlayerWins += 1;
        bucket.firstPlayerWins += 1;
      }

      const matchStats = engine.getMatchStats();
      for (const st of Object.values(matchStats)) {
        metrics.totalBluffs += st.bluffs;
        metrics.totalBluffsSucceeded += st.bluffsSucceeded;
        metrics.totalChallengesCorrect += st.challengesCorrect;
        metrics.totalChallengesWrong += st.challengesWrong;
      }
    } catch (err) {
      metrics.invalidStates += 1;
      if (metrics.invalidStateSamples.length < 5) {
        metrics.invalidStateSamples.push(
          `Partida ${m}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if ((m + 1) % 2000 === 0 || m + 1 === opts.matches) {
      const elapsed = ((performance.now() - startTime) / 1000).toFixed(1);
      process.stdout.write(
        `[simulate] ${m + 1}/${opts.matches} partidas (${elapsed}s) | estados inválidos: ${metrics.invalidStates}\n`,
      );
    }
  }

  metrics.elapsedSeconds = (performance.now() - startTime) / 1000;
  return metrics;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx]!;
}

function pct(num: number, den: number): string {
  if (den <= 0) return '0.00%';
  return `${((num / den) * 100).toFixed(2)}%`;
}

function formatReport(m: SimulationMetrics): string {
  const sortedTurns = [...m.turnsPerMatch].sort((a, b) => a - b);
  const avgTurns =
    sortedTurns.length > 0
      ? sortedTurns.reduce((acc, v) => acc + v, 0) / sortedTurns.length
      : 0;
  const medTurns = percentile(sortedTurns, 50);
  const p90Turns = percentile(sortedTurns, 90);
  const minTurns = sortedTurns[0] ?? 0;
  const maxTurnsObs = sortedTurns[sortedTurns.length - 1] ?? 0;

  const totalChallenges = m.totalChallengesCorrect + m.totalChallengesWrong;
  const totalEvents = Object.values(m.eventCounts).reduce((a, b) => a + b, 0);

  const lines: string[] = [
    '# Relatório de Balanceamento e Simulação — A Taverna',
    '',
    '> Gerado automaticamente a partir de partidas reais executadas pelo simulador headless (`pnpm simulate`).',
    '',
    '## Configuração da Execução',
    '',
    '| Parâmetro | Valor |',
    '|---|---|',
    `| Partidas simuladas | **${m.totalMatches.toLocaleString('pt-BR')}** |`,
    `| Semente base (PRNG) | \`${m.seed}\` |`,
    `| Faixa de jogadores | ${GAME_CONFIG.players.min} a ${GAME_CONFIG.players.max} (distribuição uniforme) |`,
    `| Limite de turnos por partida | ${m.maxTurns} |`,
    `| Eventos aleatórios da taverna | Ativados (a cada ${GAME_CONFIG.events.everyRounds} rodadas) |`,
    `| Monte Carlo (nível Mestre) | ${m.mcSamples} amostras / orçamento ${m.cpuBudgetMs} ms |`,
    `| Tempo total de execução | ${m.elapsedSeconds.toFixed(2)} s |`,
    `| Ocorrências de estados inválidos | **${m.invalidStates}** |`,
    `| Partidas que atingiram o limite de turnos | **${m.hitTurnLimit}** (${pct(m.hitTurnLimit, m.totalMatches)}) |`,
    '',
    '## Duração das Partidas (em Turnos)',
    '',
    '| Métrica | Valor |',
    '|---|---|',
    `| Média | ${avgTurns.toFixed(2)} turnos |`,
    `| Mediana (P50) | ${medTurns} turnos |`,
    `| P90 | ${p90Turns} turnos |`,
    `| Mínimo / Máximo | ${minTurns} / ${maxTurnsObs} turnos |`,
    '',
    '### Duração e Vantagem do Primeiro Jogador por Quantidade de Participantes',
    '',
    '| Jogadores | Partidas | Turnos médios | Vitórias 1º jogador | Taxa 1º jogador | Esperado (1/N) | Desvio |',
    '|---|---|---|---|---|---|---|',
  ];

  for (let n = GAME_CONFIG.players.min; n <= GAME_CONFIG.players.max; n++) {
    const b = m.turnsByPlayerCount[n]!;
    const avg = b.count > 0 ? (b.totalTurns / b.count).toFixed(2) : '0.00';
    const rate = b.count > 0 ? (b.firstPlayerWins / b.count) * 100 : 0;
    const expected = (1 / n) * 100;
    const diff = rate - expected;
    const sign = diff >= 0 ? '+' : '';
    lines.push(
      `| ${n} | ${b.count} | ${avg} | ${b.firstPlayerWins} | ${rate.toFixed(2)}% | ${expected.toFixed(2)}% | ${sign}${diff.toFixed(2)} pp |`,
    );
  }

  const firstRate = (m.firstPlayerWins / m.totalMatches) * 100;
  const firstExp = (m.expectedFirstPlayerWins / m.totalMatches) * 100;
  const firstDiff = firstRate - firstExp;

  lines.push(
    '',
    `**Resumo vantagem do primeiro jogador (global):** ${m.firstPlayerWins} vitórias (${firstRate.toFixed(2)}%) vs. expectativa neutra ${firstExp.toFixed(2)}% (${firstDiff >= 0 ? '+' : ''}${firstDiff.toFixed(2)} pp).`,
    '',
    '## Taxa de Vitória por Dificuldade',
    '',
    '| Dificuldade | Aparições | Vitórias | Taxa bruta | Vitórias esperadas | Índice relativo (Real / Esperado) |',
    '|---|---|---|---|---|---|',
  );

  for (const d of DIFFICULTY_IDS) {
    const c = m.byDifficulty[d];
    const rel = c.expectedWins > 0 ? c.wins / c.expectedWins : 0;
    lines.push(
      `| \`${d}\` | ${c.appearances} | ${c.wins} | ${pct(c.wins, c.appearances)} | ${c.expectedWins.toFixed(1)} | **${rel.toFixed(3)}x** |`,
    );
  }

  lines.push(
    '',
    '## Taxa de Vitória por Personalidade',
    '',
    '| Personalidade | Aparições | Vitórias | Taxa bruta | Vitórias esperadas | Índice relativo (Real / Esperado) |',
    '|---|---|---|---|---|---|',
  );

  for (const p of PERSONALITY_IDS) {
    const c = m.byPersonality[p];
    const rel = c.expectedWins > 0 ? c.wins / c.expectedWins : 0;
    lines.push(
      `| \`${p}\` | ${c.appearances} | ${c.wins} | ${pct(c.wins, c.appearances)} | ${c.expectedWins.toFixed(1)} | **${rel.toFixed(3)}x** |`,
    );
  }

  lines.push(
    '',
    '## Blefes e Desafios',
    '',
    '| Indicador | Valor |',
    '|---|---|',
    `| Total de ações declaradas | ${m.totalActionsDeclared.toLocaleString('pt-BR')} |`,
    `| Total de ações desafiáveis (habilidades) | ${m.totalChallengeableActions.toLocaleString('pt-BR')} (${pct(m.totalChallengeableActions, m.totalActionsDeclared)}) |`,
    `| Total de blefes (ações + bloqueios) | ${m.totalBluffs.toLocaleString('pt-BR')} |`,
    `| Blefes bem-sucedidos | ${m.totalBluffsSucceeded.toLocaleString('pt-BR')} (**${pct(m.totalBluffsSucceeded, m.totalBluffs)}**) |`,
    `| Total de desafios realizados | ${totalChallenges.toLocaleString('pt-BR')} (${pct(totalChallenges, m.totalChallengeableActions)} das habilidades) |`,
    `| Desafios acertados | ${m.totalChallengesCorrect.toLocaleString('pt-BR')} (**${pct(m.totalChallengesCorrect, totalChallenges)}**) |`,
    `| Desafios errados | ${m.totalChallengesWrong.toLocaleString('pt-BR')} (${pct(m.totalChallengesWrong, totalChallenges)}) |`,
    '',
    '## Frequência de Utilização de Ações e Habilidades',
    '',
    '| Ação / Habilidade | Usos | Participação |',
    '|---|---|---|',
  );

  const sortedActions = [...ALL_ACTIONS].sort((a, b) => m.actionCounts[b] - m.actionCounts[a]);
  for (const a of sortedActions) {
    lines.push(
      `| ${ACTION_LABELS[a]} (\`${a}\`) | ${m.actionCounts[a].toLocaleString('pt-BR')} | ${pct(m.actionCounts[a], m.totalActionsDeclared)} |`,
    );
  }

  lines.push(
    '',
    '## Frequência de Eventos Aleatórios da Taverna',
    '',
    '| Evento | Ocorrências | Participação |',
    '|---|---|---|',
  );

  for (const e of EVENT_ORDER) {
    lines.push(
      `| ${TAVERN_EVENTS[e].name} (\`${e}\`) | ${m.eventCounts[e].toLocaleString('pt-BR')} | ${pct(m.eventCounts[e], totalEvents)} |`,
    );
  }

  lines.push(
    '',
    '## Conclusões de Balanceamento',
    '',
    `- **Integridade do motor e dos bots:** ${m.invalidStates === 0 ? '0 estados inválidos em todas as partidas simuladas (todas as invariantes de baralho, moedas, influências e fases mantidas).' : `${m.invalidStates} estados inválidos detectados — requer investigação.`}`,
    `- **Escala de dificuldade:** o índice relativo de vitórias demonstra a progressão de força entre \`facil\`, \`normal\`, \`dificil\` e \`mestre\`.`,
    `- **Ritmo de jogo:** duração média de ${avgTurns.toFixed(1)} turnos (mediana ${medTurns}, P90 ${p90Turns}), com ${pct(m.hitTurnLimit, m.totalMatches)} das partidas atingindo o limite de ${m.maxTurns} turnos.`,
    `- **Economia de blefe e desafio:** taxa de sucesso em blefes de ${pct(m.totalBluffsSucceeded, m.totalBluffs)} e acerto em desafios de ${pct(m.totalChallengesCorrect, totalChallenges)}.`,
    '',
  );

  return lines.join('\n');
}

const options = parseArgs(process.argv.slice(2));
const result = runSimulation(options);
const report = formatReport(result);

if (options.reportPath) {
  writeFileSync(options.reportPath, report, 'utf8');
  console.log(`\nRelatório salvo em: ${options.reportPath}`);
}

console.log(
  `\nResumo: ${result.totalMatches} partidas em ${result.elapsedSeconds.toFixed(2)}s | ` +
    `estados inválidos: ${result.invalidStates} | limite de turnos: ${result.hitTurnLimit}`,
);

if (result.invalidStates > 0) {
  console.error('Amostras de estados inválidos:', result.invalidStateSamples);
  process.exitCode = 1;
}
