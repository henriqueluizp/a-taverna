import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import type { EngineEvent, EnginePlayerConfig } from '@taverna/game-engine';
import type {
  GameMode,
  MatchStats,
  PlayerId,
  PlayerRankingEntry,
  PublicGameState,
  RoomCode,
} from '@taverna/shared';
import type { DatabaseHandle } from '../database/connection.js';
import {
  achievements,
  matchEvents,
  matchPlayers,
  matches,
  playerStatistics,
  players,
  sessions,
} from '../database/schema.js';
import type { MatchPersistenceHooks } from '../matches/types.js';
import { generateId } from '../security/crypto.js';

export type StatsCategory = 'competitive' | 'bots';
export type RankingScope = 'global' | 'weekly' | 'bots';

export interface RankingEntryDetail extends PlayerRankingEntry {
  bestStreak: number;
  bluffs: number;
  bluffsSucceeded: number;
  challengesCorrect: number;
  challengesWrong: number;
  goldEarned: number;
  eliminations: number;
}

export interface MatchPlayerSummary {
  playerId: string;
  nickname: string;
  avatar: string;
  isBot: boolean;
  botDifficulty: string | null;
  botPersonality: string | null;
  placement: number;
  won: boolean;
  bluffs: number;
  bluffsSucceeded: number;
  challengesCorrect: number;
  challengesWrong: number;
  goldEarned: number;
  eliminations: number;
}

export interface MatchHistorySummary {
  id: string;
  roomCode: string;
  mode: string;
  isCompetitive: boolean;
  startedAt: number;
  finishedAt: number;
  durationSeconds: number;
  winnerPlayerId: string;
  winnerNickname: string;
  winnerIsBot: boolean;
  totalRounds: number;
  playerCount: number;
  humanCount: number;
  players: MatchPlayerSummary[];
}

export interface PlayerCategoryStats {
  matchesPlayed: number;
  wins: number;
  winRate: number;
  bluffs: number;
  bluffsSucceeded: number;
  bluffSuccessRate: number;
  challengesCorrect: number;
  challengesWrong: number;
  challengeSuccessRate: number;
  currentStreak: number;
  bestStreak: number;
  goldEarned: number;
  eliminations: number;
}

export interface UnlockedAchievementRecord {
  achievementId: string;
  unlockedAt: number;
  matchId: string | null;
}

export interface PlayerProfileResponse {
  player: {
    id: string;
    nickname: string;
    avatar: string;
    createdAt: number;
  };
  competitive: PlayerCategoryStats;
  bots: PlayerCategoryStats;
  achievements: UnlockedAchievementRecord[];
  recentMatches: MatchHistorySummary[];
}

interface ActiveMatchTracker {
  matchId: string;
  roomCode: RoomCode;
  mode: GameMode;
  startedAt: number;
  players: EnginePlayerConfig[];
  events: Array<{
    seq: number;
    kind: string;
    stateVersion: number;
    payloadJson: string;
    createdAt: number;
  }>;
  eliminationOrder: PlayerId[];
  maxCoinsByPlayer: Map<PlayerId, number>;
  hadZeroCoinsAndOneInfluence: Set<PlayerId>;
  lastRound: number;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function emptyCategoryStats(): PlayerCategoryStats {
  return {
    matchesPlayed: 0,
    wins: 0,
    winRate: 0,
    bluffs: 0,
    bluffsSucceeded: 0,
    bluffSuccessRate: 0,
    challengesCorrect: 0,
    challengesWrong: 0,
    challengeSuccessRate: 0,
    currentStreak: 0,
    bestStreak: 0,
    goldEarned: 0,
    eliminations: 0,
  };
}

function safeRate(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number((numerator / denominator).toFixed(4));
}

/**
 * Serializa apenas campos públicos explicitamente permitidos de um `EngineEvent`.
 * Garante que cartas ocultas ou mãos privadas NUNCA sejam gravadas em `match_events`.
 */
export function sanitizePublicEngineEvent(event: EngineEvent): Record<string, unknown> {
  switch (event.kind) {
    case 'turn-started':
      return { playerId: event.playerId, deadline: event.deadline };
    case 'action-declared':
      return {
        actor: event.actor,
        type: event.type,
        target: event.target ?? null,
        claimedCharacter: event.claimedCharacter ?? null,
      };
    case 'reaction-window':
      return {
        windowKind: event.windowKind,
        eligibleCount: event.eligible.length,
        deadline: event.deadline,
      };
    case 'challenge-result':
      return {
        challenger: event.challenger,
        challenged: event.challenged,
        truthful: event.truthful,
        revealedCharacter: event.revealedCharacter ?? null,
      };
    case 'block-result':
      return {
        blocker: event.blocker,
        blockType: event.blockType,
        succeeded: event.succeeded,
      };
    case 'card-revealed':
      return { playerId: event.playerId, character: event.character };
    case 'player-eliminated':
      return { playerId: event.playerId };
    case 'event-triggered':
      return {
        eventId: event.eventId,
        name: event.name,
        description: event.description,
      };
    case 'game-finished':
      return {
        winner: event.winner,
        durationSeconds: event.durationSeconds,
      };
  }
}

export function normalizeRankingScope(raw?: string): RankingScope {
  const val = (raw ?? 'global').toLowerCase();
  if (val === 'weekly' || val === 'semanal') return 'weekly';
  if (val === 'bots') return 'bots';
  return 'global';
}

/**
 * Repositório SQLite/Drizzle de partidas, ranking, estatísticas e conquistas.
 */
export class SqliteMatchRepository {
  private readonly handle: DatabaseHandle;
  private readonly now: () => number;

  constructor(handle: DatabaseHandle, now: () => number = () => Date.now()) {
    this.handle = handle;
    this.now = now;
  }

  /**
   * Cria um conjunto de `MatchPersistenceHooks` conectado a este repositório.
   */
  createPersistenceHooks(): SqliteMatchPersistenceHooks {
    return new SqliteMatchPersistenceHooks(this, this.now);
  }

  /**
   * Persiste partida finalizada, participantes, eventos públicos, estatísticas
   * (separadas entre competitivo e vs. bots) e avalia todas as 6 conquistas.
   */
  recordFinishedMatch(params: {
    matchId: string;
    roomCode: RoomCode;
    mode: GameMode;
    startedAt: number;
    finishedAt: number;
    durationSeconds: number;
    winner: PlayerId;
    players: EnginePlayerConfig[];
    stats: Record<PlayerId, MatchStats>;
    events: Array<{
      seq: number;
      kind: string;
      stateVersion: number;
      payloadJson: string;
      createdAt: number;
    }>;
    eliminationOrder: PlayerId[];
    maxCoinsByPlayer: Map<PlayerId, number>;
    hadZeroCoinsAndOneInfluence: Set<PlayerId>;
    publicState?: PublicGameState;
    totalRounds?: number;
  }): { matchId: string; unlockedByPlayer: Record<PlayerId, string[]> } {
    const humanPlayers = params.players.filter((p) => !p.isBot);
    const humanCount = humanPlayers.length;
    const isCompetitive = humanCount >= 2;
    const category: StatsCategory = isCompetitive ? 'competitive' : 'bots';

    const winnerCfg = params.players.find((p) => p.id === params.winner);
    const totalRounds = Math.max(1, params.publicState?.round ?? params.totalRounds ?? 1);

    // Calcula colocação: vencedor = 1, eliminados em ordem inversa de eliminação
    const placements = new Map<PlayerId, number>();
    placements.set(params.winner, 1);

    const remaining = params.players.filter((p) => p.id !== params.winner);
    const elimIndex = new Map<PlayerId, number>();
    params.eliminationOrder.forEach((pid, idx) => elimIndex.set(pid, idx));

    remaining.sort((a, b) => {
      const aElim = elimIndex.get(a.id);
      const bElim = elimIndex.get(b.id);
      // Quem sobreviveu mais tempo (não eliminado ou eliminado mais tarde) fica melhor colocado
      if (aElim === undefined && bElim !== undefined) return -1;
      if (aElim !== undefined && bElim === undefined) return 1;
      if (aElim !== undefined && bElim !== undefined && aElim !== bElim) {
        return bElim - aElim;
      }
      const aPub = params.publicState?.players.find((p) => p.id === a.id);
      const bPub = params.publicState?.players.find((p) => p.id === b.id);
      const infDiff = (bPub?.influence ?? 0) - (aPub?.influence ?? 0);
      if (infDiff !== 0) return infDiff;
      return (bPub?.coins ?? 0) - (aPub?.coins ?? 0);
    });
    remaining.forEach((p, idx) => placements.set(p.id, idx + 2));

    const unlockedByPlayer: Record<PlayerId, string[]> = {};

    const tx = this.handle.sqlite.transaction(() => {
      this.handle.db
        .insert(matches)
        .values({
          id: params.matchId,
          roomCode: params.roomCode,
          mode: params.mode,
          isCompetitive,
          startedAt: params.startedAt,
          finishedAt: params.finishedAt,
          durationSeconds: Math.max(0, Math.round(params.durationSeconds)),
          winnerPlayerId: params.winner,
          winnerNickname: winnerCfg?.nickname ?? 'Desconhecido',
          winnerIsBot: winnerCfg?.isBot ?? false,
          totalRounds,
          playerCount: params.players.length,
          humanCount,
        })
        .run();

      for (const cfg of params.players) {
        const st = params.stats[cfg.id] ?? {
          bluffs: 0,
          bluffsSucceeded: 0,
          challengesCorrect: 0,
          challengesWrong: 0,
          goldEarned: 0,
          eliminations: 0,
        };
        const pubPlayer = params.publicState?.players.find((p) => p.id === cfg.id);
        const finalInfluence = pubPlayer?.influence ?? (cfg.id === params.winner ? 1 : 0);

        this.handle.db
          .insert(matchPlayers)
          .values({
            matchId: params.matchId,
            playerId: cfg.id,
            nickname: cfg.nickname,
            avatar: cfg.avatar,
            isBot: cfg.isBot,
            botDifficulty: cfg.botDifficulty ?? null,
            botPersonality: cfg.botPersonality ?? null,
            placement: placements.get(cfg.id) ?? params.players.length,
            won: cfg.id === params.winner,
            bluffs: st.bluffs,
            bluffsSucceeded: st.bluffsSucceeded,
            challengesCorrect: st.challengesCorrect,
            challengesWrong: st.challengesWrong,
            goldEarned: st.goldEarned,
            eliminations: st.eliminations,
            finalInfluence,
          })
          .run();
      }

      for (const ev of params.events) {
        this.handle.db
          .insert(matchEvents)
          .values({
            matchId: params.matchId,
            seq: ev.seq,
            kind: ev.kind,
            stateVersion: ev.stateVersion,
            payloadJson: ev.payloadJson,
            createdAt: ev.createdAt,
          })
          .run();
      }

      // Atualiza estatísticas e conquistas exclusivamente para jogadores humanos
      for (const human of humanPlayers) {
        this.ensurePlayerExists(human, params.finishedAt);

        const st = params.stats[human.id] ?? {
          bluffs: 0,
          bluffsSucceeded: 0,
          challengesCorrect: 0,
          challengesWrong: 0,
          goldEarned: 0,
          eliminations: 0,
        };
        const isWinner = human.id === params.winner;

        const existingStat = this.handle.db
          .select()
          .from(playerStatistics)
          .where(
            and(eq(playerStatistics.playerId, human.id), eq(playerStatistics.category, category)),
          )
          .get();

        const nextMatchesPlayed = (existingStat?.matchesPlayed ?? 0) + 1;
        const nextWins = (existingStat?.wins ?? 0) + (isWinner ? 1 : 0);
        const nextCurrentStreak = isWinner ? (existingStat?.currentStreak ?? 0) + 1 : 0;
        const nextBestStreak = Math.max(existingStat?.bestStreak ?? 0, nextCurrentStreak);

        if (existingStat) {
          this.handle.db
            .update(playerStatistics)
            .set({
              matchesPlayed: nextMatchesPlayed,
              wins: nextWins,
              bluffs: existingStat.bluffs + st.bluffs,
              bluffsSucceeded: existingStat.bluffsSucceeded + st.bluffsSucceeded,
              challengesCorrect: existingStat.challengesCorrect + st.challengesCorrect,
              challengesWrong: existingStat.challengesWrong + st.challengesWrong,
              currentStreak: nextCurrentStreak,
              bestStreak: nextBestStreak,
              goldEarned: existingStat.goldEarned + st.goldEarned,
              eliminations: existingStat.eliminations + st.eliminations,
              updatedAt: params.finishedAt,
            })
            .where(eq(playerStatistics.id, existingStat.id))
            .run();
        } else {
          this.handle.db
            .insert(playerStatistics)
            .values({
              playerId: human.id,
              category,
              matchesPlayed: 1,
              wins: isWinner ? 1 : 0,
              bluffs: st.bluffs,
              bluffsSucceeded: st.bluffsSucceeded,
              challengesCorrect: st.challengesCorrect,
              challengesWrong: st.challengesWrong,
              currentStreak: nextCurrentStreak,
              bestStreak: nextBestStreak,
              goldEarned: st.goldEarned,
              eliminations: st.eliminations,
              updatedAt: params.finishedAt,
            })
            .run();
        }

        // Calcula total acumulado de vitórias do jogador (competitivo + vs bots)
        const allPlayerStats = this.handle.db
          .select({ wins: playerStatistics.wins })
          .from(playerStatistics)
          .where(eq(playerStatistics.playerId, human.id))
          .all();
        const totalWins = allPlayerStats.reduce((sum, r) => sum + r.wins, 0);

        const pubPlayer = params.publicState?.players.find((p) => p.id === human.id);
        const finalInfluence = pubPlayer?.influence ?? 0;
        const finalCoins = pubPlayer?.coins ?? 0;
        const maxCoinsReached = Math.max(
          params.maxCoinsByPlayer.get(human.id) ?? 0,
          finalCoins,
        );
        const hadZeroAndOne =
          params.hadZeroCoinsAndOneInfluence.has(human.id) ||
          (finalCoins === 0 && finalInfluence === 1);

        const earnedAchievements: string[] = [];

        // 1. Mestre do Blefe: Vença uma partida com 3 ou mais blefes bem-sucedidos
        if (isWinner && st.bluffsSucceeded >= 3) {
          earnedAchievements.push('mestre_do_blefe');
        }
        // 2. Rei da Taverna: Vença 10 partidas
        if (totalWins >= 10) {
          earnedAchievements.push('rei_da_taverna');
        }
        // 3. Detetive: Acerte 5 desafios em uma única partida
        if (st.challengesCorrect >= 5) {
          earnedAchievements.push('detetive');
        }
        // 4. Último Sobrevivente: Vença uma partida com apenas 1 influência
        if (isWinner && finalInfluence === 1) {
          earnedAchievements.push('ultimo_sobrevivente');
        }
        // 5. Mãos de Ouro: Acumule 15 moedas em uma partida
        if (st.goldEarned >= 15 || maxCoinsReached >= 15) {
          earnedAchievements.push('maos_de_ouro');
        }
        // 6. Vitória Improvável: Vença após ficar com 0 moedas e 1 influência
        if (isWinner && hadZeroAndOne) {
          earnedAchievements.push('vitoria_improvavel');
        }

        const newlyUnlocked: string[] = [];
        for (const achievementId of earnedAchievements) {
          const res = this.handle.sqlite
            .prepare(
              `INSERT OR IGNORE INTO achievements (player_id, achievement_id, match_id, unlocked_at)
               VALUES (?, ?, ?, ?)`,
            )
            .run(human.id, achievementId, params.matchId, params.finishedAt);
          if (res.changes > 0) {
            newlyUnlocked.push(achievementId);
          }
        }
        if (newlyUnlocked.length > 0) {
          unlockedByPlayer[human.id] = newlyUnlocked;
        }
      }
    });

    tx();
    return { matchId: params.matchId, unlockedByPlayer };
  }

  getRanking(scope: RankingScope, limit = 50): RankingEntryDetail[] {
    if (scope === 'weekly') {
      return this.getWeeklyRanking(limit);
    }

    const category: StatsCategory = scope === 'bots' ? 'bots' : 'competitive';
    const rows = this.handle.db
      .select({
        playerId: players.id,
        nickname: players.nickname,
        avatar: players.avatar,
        matchesPlayed: playerStatistics.matchesPlayed,
        wins: playerStatistics.wins,
        bluffs: playerStatistics.bluffs,
        bluffsSucceeded: playerStatistics.bluffsSucceeded,
        challengesCorrect: playerStatistics.challengesCorrect,
        challengesWrong: playerStatistics.challengesWrong,
        currentStreak: playerStatistics.currentStreak,
        bestStreak: playerStatistics.bestStreak,
        goldEarned: playerStatistics.goldEarned,
        eliminations: playerStatistics.eliminations,
      })
      .from(playerStatistics)
      .innerJoin(players, eq(playerStatistics.playerId, players.id))
      .where(eq(playerStatistics.category, category))
      .all();

    return rows
      .filter((r) => r.matchesPlayed > 0)
      .map((r) => ({
        playerId: r.playerId,
        nickname: r.nickname,
        avatar: r.avatar,
        matchesPlayed: r.matchesPlayed,
        wins: r.wins,
        winRate: safeRate(r.wins, r.matchesPlayed),
        bluffSuccessRate: safeRate(r.bluffsSucceeded, r.bluffs),
        challengeSuccessRate: safeRate(
          r.challengesCorrect,
          r.challengesCorrect + r.challengesWrong,
        ),
        winStreak: r.currentStreak,
        bestStreak: r.bestStreak,
        bluffs: r.bluffs,
        bluffsSucceeded: r.bluffsSucceeded,
        challengesCorrect: r.challengesCorrect,
        challengesWrong: r.challengesWrong,
        goldEarned: r.goldEarned,
        eliminations: r.eliminations,
      }))
      .sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.winRate !== a.winRate) return b.winRate - a.winRate;
        if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
        return b.matchesPlayed - a.matchesPlayed;
      })
      .slice(0, limit);
  }

  private getWeeklyRanking(limit: number): RankingEntryDetail[] {
    const cutoff = this.now() - SEVEN_DAYS_MS;

    const rows = this.handle.db
      .select({
        playerId: matchPlayers.playerId,
        nickname: players.nickname,
        avatar: players.avatar,
        won: matchPlayers.won,
        bluffs: matchPlayers.bluffs,
        bluffsSucceeded: matchPlayers.bluffsSucceeded,
        challengesCorrect: matchPlayers.challengesCorrect,
        challengesWrong: matchPlayers.challengesWrong,
        goldEarned: matchPlayers.goldEarned,
        eliminations: matchPlayers.eliminations,
        finishedAt: matches.finishedAt,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .innerJoin(players, eq(matchPlayers.playerId, players.id))
      .where(
        and(
          eq(matchPlayers.isBot, false),
          eq(matches.isCompetitive, true),
          gte(matches.finishedAt, cutoff),
        ),
      )
      .orderBy(matches.finishedAt)
      .all();

    const agg = new Map<
      string,
      {
        playerId: string;
        nickname: string;
        avatar: string;
        matchesPlayed: number;
        wins: number;
        bluffs: number;
        bluffsSucceeded: number;
        challengesCorrect: number;
        challengesWrong: number;
        currentStreak: number;
        bestStreak: number;
        goldEarned: number;
        eliminations: number;
      }
    >();

    for (const r of rows) {
      let entry = agg.get(r.playerId);
      if (!entry) {
        entry = {
          playerId: r.playerId,
          nickname: r.nickname,
          avatar: r.avatar,
          matchesPlayed: 0,
          wins: 0,
          bluffs: 0,
          bluffsSucceeded: 0,
          challengesCorrect: 0,
          challengesWrong: 0,
          currentStreak: 0,
          bestStreak: 0,
          goldEarned: 0,
          eliminations: 0,
        };
        agg.set(r.playerId, entry);
      }

      entry.matchesPlayed += 1;
      entry.bluffs += r.bluffs;
      entry.bluffsSucceeded += r.bluffsSucceeded;
      entry.challengesCorrect += r.challengesCorrect;
      entry.challengesWrong += r.challengesWrong;
      entry.goldEarned += r.goldEarned;
      entry.eliminations += r.eliminations;
      if (r.won) {
        entry.wins += 1;
        entry.currentStreak += 1;
        entry.bestStreak = Math.max(entry.bestStreak, entry.currentStreak);
      } else {
        entry.currentStreak = 0;
      }
    }

    return [...agg.values()]
      .map((r) => ({
        playerId: r.playerId,
        nickname: r.nickname,
        avatar: r.avatar,
        matchesPlayed: r.matchesPlayed,
        wins: r.wins,
        winRate: safeRate(r.wins, r.matchesPlayed),
        bluffSuccessRate: safeRate(r.bluffsSucceeded, r.bluffs),
        challengeSuccessRate: safeRate(
          r.challengesCorrect,
          r.challengesCorrect + r.challengesWrong,
        ),
        winStreak: r.currentStreak,
        bestStreak: r.bestStreak,
        bluffs: r.bluffs,
        bluffsSucceeded: r.bluffsSucceeded,
        challengesCorrect: r.challengesCorrect,
        challengesWrong: r.challengesWrong,
        goldEarned: r.goldEarned,
        eliminations: r.eliminations,
      }))
      .sort((a, b) => {
        if (b.wins !== a.wins) return b.wins - a.wins;
        if (b.winRate !== a.winRate) return b.winRate - a.winRate;
        if (b.bestStreak !== a.bestStreak) return b.bestStreak - a.bestStreak;
        return b.matchesPlayed - a.matchesPlayed;
      })
      .slice(0, limit);
  }

  getRecentMatches(limit = 30): MatchHistorySummary[] {
    const matchRows = this.handle.db
      .select()
      .from(matches)
      .orderBy(desc(matches.finishedAt))
      .limit(limit)
      .all();

    return this.hydrateMatches(matchRows);
  }

  getPlayerProfileByTokenHash(tokenHash: string): PlayerProfileResponse | null {
    const byPlayer = this.handle.db
      .select()
      .from(players)
      .where(eq(players.deviceTokenHash, tokenHash))
      .get();

    const playerRow =
      byPlayer ??
      this.handle.db
        .select({
          id: players.id,
          deviceTokenHash: players.deviceTokenHash,
          nickname: players.nickname,
          avatar: players.avatar,
          createdAt: players.createdAt,
          updatedAt: players.updatedAt,
        })
        .from(sessions)
        .innerJoin(players, eq(sessions.playerId, players.id))
        .where(eq(sessions.tokenHash, tokenHash))
        .get();

    if (!playerRow) return null;
    return this.getPlayerProfileById(playerRow.id);
  }

  getPlayerProfileById(playerId: PlayerId): PlayerProfileResponse | null {
    const playerRow = this.handle.db
      .select()
      .from(players)
      .where(eq(players.id, playerId))
      .get();

    if (!playerRow) return null;

    const statRows = this.handle.db
      .select()
      .from(playerStatistics)
      .where(eq(playerStatistics.playerId, playerId))
      .all();

    const toCategoryStats = (cat: StatsCategory): PlayerCategoryStats => {
      const row = statRows.find((s) => s.category === cat);
      if (!row) return emptyCategoryStats();
      return {
        matchesPlayed: row.matchesPlayed,
        wins: row.wins,
        winRate: safeRate(row.wins, row.matchesPlayed),
        bluffs: row.bluffs,
        bluffsSucceeded: row.bluffsSucceeded,
        bluffSuccessRate: safeRate(row.bluffsSucceeded, row.bluffs),
        challengesCorrect: row.challengesCorrect,
        challengesWrong: row.challengesWrong,
        challengeSuccessRate: safeRate(
          row.challengesCorrect,
          row.challengesCorrect + row.challengesWrong,
        ),
        currentStreak: row.currentStreak,
        bestStreak: row.bestStreak,
        goldEarned: row.goldEarned,
        eliminations: row.eliminations,
      };
    };

    const achRows = this.handle.db
      .select({
        achievementId: achievements.achievementId,
        unlockedAt: achievements.unlockedAt,
        matchId: achievements.matchId,
      })
      .from(achievements)
      .where(eq(achievements.playerId, playerId))
      .orderBy(desc(achievements.unlockedAt))
      .all();

    const participated = this.handle.db
      .select({ matchId: matchPlayers.matchId })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(eq(matchPlayers.playerId, playerId))
      .orderBy(desc(matches.finishedAt))
      .limit(20)
      .all();

    let recentMatches: MatchHistorySummary[] = [];
    if (participated.length > 0) {
      const ids = participated.map((p) => p.matchId);
      const matchRows = this.handle.db
        .select()
        .from(matches)
        .where(inArray(matches.id, ids))
        .orderBy(desc(matches.finishedAt))
        .all();
      recentMatches = this.hydrateMatches(matchRows);
    }

    return {
      player: {
        id: playerRow.id,
        nickname: playerRow.nickname,
        avatar: playerRow.avatar,
        createdAt: playerRow.createdAt,
      },
      competitive: toCategoryStats('competitive'),
      bots: toCategoryStats('bots'),
      achievements: achRows,
      recentMatches,
    };
  }

  private hydrateMatches(
    matchRows: Array<typeof matches.$inferSelect>,
  ): MatchHistorySummary[] {
    if (matchRows.length === 0) return [];
    const matchIds = matchRows.map((m) => m.id);
    const participantRows = this.handle.db
      .select()
      .from(matchPlayers)
      .where(inArray(matchPlayers.matchId, matchIds))
      .all();

    const byMatch = new Map<string, MatchPlayerSummary[]>();
    for (const p of participantRows) {
      const list = byMatch.get(p.matchId) ?? [];
      list.push({
        playerId: p.playerId,
        nickname: p.nickname,
        avatar: p.avatar,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty,
        botPersonality: p.botPersonality,
        placement: p.placement,
        won: p.won,
        bluffs: p.bluffs,
        bluffsSucceeded: p.bluffsSucceeded,
        challengesCorrect: p.challengesCorrect,
        challengesWrong: p.challengesWrong,
        goldEarned: p.goldEarned,
        eliminations: p.eliminations,
      });
      byMatch.set(p.matchId, list);
    }

    return matchRows.map((m) => ({
      id: m.id,
      roomCode: m.roomCode,
      mode: m.mode,
      isCompetitive: m.isCompetitive,
      startedAt: m.startedAt,
      finishedAt: m.finishedAt,
      durationSeconds: m.durationSeconds,
      winnerPlayerId: m.winnerPlayerId,
      winnerNickname: m.winnerNickname,
      winnerIsBot: m.winnerIsBot,
      totalRounds: m.totalRounds,
      playerCount: m.playerCount,
      humanCount: m.humanCount,
      players: (byMatch.get(m.id) ?? []).sort((a, b) => a.placement - b.placement),
    }));
  }

  private ensurePlayerExists(cfg: EnginePlayerConfig, now: number): void {
    const existing = this.handle.db
      .select({ id: players.id })
      .from(players)
      .where(eq(players.id, cfg.id))
      .get();

    if (existing) {
      this.handle.db
        .update(players)
        .set({ nickname: cfg.nickname, avatar: cfg.avatar, updatedAt: now })
        .where(eq(players.id, cfg.id))
        .run();
      return;
    }

    this.handle.db
      .insert(players)
      .values({
        id: cfg.id,
        deviceTokenHash: `ephemeral_${cfg.id}`,
        nickname: cfg.nickname,
        avatar: cfg.avatar,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
}

/**
 * Implementação de `MatchPersistenceHooks` respaldada pelo `SqliteMatchRepository`.
 */
export class SqliteMatchPersistenceHooks implements MatchPersistenceHooks {
  private readonly repo: SqliteMatchRepository;
  private readonly now: () => number;
  private readonly activeByRoom = new Map<RoomCode, ActiveMatchTracker>();

  constructor(repo: SqliteMatchRepository, now: () => number = () => Date.now()) {
    this.repo = repo;
    this.now = now;
  }

  onMatchStarted(info: {
    roomCode: RoomCode;
    mode?: GameMode;
    players: EnginePlayerConfig[];
    startedAt: number;
  }): void {
    this.activeByRoom.set(info.roomCode, {
      matchId: generateId('mat'),
      roomCode: info.roomCode,
      mode: info.mode ?? 'classico',
      startedAt: info.startedAt,
      players: info.players,
      events: [],
      eliminationOrder: [],
      maxCoinsByPlayer: new Map(),
      hadZeroCoinsAndOneInfluence: new Set(),
      lastRound: 1,
    });
  }

  onMatchEvent(info: {
    roomCode: RoomCode;
    event: EngineEvent;
    publicState?: PublicGameState;
  }): void {
    const tracker = this.activeByRoom.get(info.roomCode);
    if (!tracker) return;

    tracker.events.push({
      seq: tracker.events.length + 1,
      kind: info.event.kind,
      stateVersion: info.event.stateVersion,
      payloadJson: JSON.stringify(sanitizePublicEngineEvent(info.event)),
      createdAt: this.now(),
    });

    if (info.event.kind === 'player-eliminated') {
      if (!tracker.eliminationOrder.includes(info.event.playerId)) {
        tracker.eliminationOrder.push(info.event.playerId);
      }
    }

    if (info.publicState) {
      tracker.lastRound = Math.max(tracker.lastRound, info.publicState.round);
      for (const p of info.publicState.players) {
        const prevMax = tracker.maxCoinsByPlayer.get(p.id) ?? 0;
        if (p.coins > prevMax) {
          tracker.maxCoinsByPlayer.set(p.id, p.coins);
        }
        if (!p.eliminated && p.coins === 0 && p.influence === 1) {
          tracker.hadZeroCoinsAndOneInfluence.add(p.id);
        }
      }
    }
  }

  onMatchFinished(info: {
    roomCode: RoomCode;
    winner: PlayerId;
    durationSeconds: number;
    stats: Record<PlayerId, MatchStats>;
    players: EnginePlayerConfig[];
    publicState?: PublicGameState;
    finishedAt?: number;
  }): void {
    const tracker = this.activeByRoom.get(info.roomCode);
    this.activeByRoom.delete(info.roomCode);

    const finishedAt = info.finishedAt ?? this.now();
    const startedAt = tracker?.startedAt ?? finishedAt - Math.max(0, info.durationSeconds) * 1000;

    this.repo.recordFinishedMatch({
      matchId: tracker?.matchId ?? generateId('mat'),
      roomCode: info.roomCode,
      mode: tracker?.mode ?? 'classico',
      startedAt,
      finishedAt,
      durationSeconds: info.durationSeconds,
      winner: info.winner,
      players: info.players,
      stats: info.stats,
      events: tracker?.events ?? [],
      eliminationOrder: tracker?.eliminationOrder ?? [],
      maxCoinsByPlayer: tracker?.maxCoinsByPlayer ?? new Map(),
      hadZeroCoinsAndOneInfluence: tracker?.hadZeroCoinsAndOneInfluence ?? new Set(),
      publicState: info.publicState,
      totalRounds: tracker?.lastRound ?? 1,
    });
  }
}
