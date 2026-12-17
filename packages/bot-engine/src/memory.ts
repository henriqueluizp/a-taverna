import type {
  BotDifficulty,
  BotObservation,
  CharacterId,
  HistoryEntry,
  PlayerId,
  PublicPlayer,
} from '@taverna/shared';
import { DIFFICULTIES } from '@taverna/config';
import { CHARACTERS } from '@taverna/game-content';
import type {
  BotMemoryLike,
  BotMemorySnapshot,
  OpponentMemoryRecord,
} from './types.js';

const CHAR_ACTION_PATTERNS: { char: CharacterId; patterns: string[] }[] = [
  { char: 'mercador', patterns: ['Mercador:', 'Aldren (O Mercador)'] },
  { char: 'ladina', patterns: ['Ladina:', 'Nyra (A Ladina)'] },
  { char: 'guardiao', patterns: ['Guardião:', 'Thoran (O Guardião)'] },
  { char: 'assassina', patterns: ['Assassina:', 'Vesper (A Assassina)'] },
  { char: 'alquimista', patterns: ['Alquimista:', 'Eldric (O Alquimista)'] },
  { char: 'oraculo', patterns: ['Oráculo:', 'Morrigan (A Oráculo)'] },
  { char: 'barbaro', patterns: ['Bárbaro:', 'Brakk (O Bárbaro)'] },
  { char: 'ilusionista', patterns: ['Ilusionista:', 'Silas (O Ilusionista)'] },
];

const SWAP_CONFIDENCE_DECAY = 0.35;
const REPLACEMENT_CONFIDENCE_DECAY = 0.45;
const ROUND_CONFIDENCE_DECAY = 0.96;
const MIN_CONFIDENCE = 0.12;

function createEmptyOpponentRecord(p: PublicPlayer, round: number): OpponentMemoryRecord {
  return {
    playerId: p.id,
    nickname: p.nickname,
    declaredCharacters: {},
    revealedCards: [...p.revealedCards],
    observedCards: [],
    bluffsCaught: 0,
    truthfulProven: 0,
    challengesMade: 0,
    challengesWon: 0,
    challengesLost: 0,
    attacksMade: 0,
    attacksAgainstSelf: 0,
    blocksMade: 0,
    coins: p.coins,
    influence: p.influence,
    suspicion: p.suspicion,
    knownSwaps: 0,
    lastSeenRound: round,
  };
}

function detectCharacterInText(text: string): CharacterId | undefined {
  for (const entry of CHAR_ACTION_PATTERNS) {
    for (const pat of entry.patterns) {
      if (text.includes(pat)) {
        return entry.char;
      }
    }
  }
  for (const [id, def] of Object.entries(CHARACTERS)) {
    if (text.includes(def.name) || text.includes(def.title)) {
      return id as CharacterId;
    }
  }
  return undefined;
}

/**
 * Memória episódica de um bot, construída exclusivamente a partir de BotObservation.
 * Respeita o limite de memória da dificuldade e aplica decaimento/invalidação em trocas.
 */
export class BotMemory implements BotMemoryLike {
  readonly selfId: PlayerId;
  readonly difficulty: BotDifficulty;
  private lastProcessedSeq = 0;
  private lastKnownKnowledgeCount = 0;
  private lastRound = 1;
  private rememberedEvents: HistoryEntry[] = [];
  private opponents = new Map<PlayerId, OpponentMemoryRecord>();

  constructor(selfId: PlayerId, difficulty: BotDifficulty) {
    this.selfId = selfId;
    this.difficulty = difficulty;
  }

  static fromSnapshot(snapshot: BotMemorySnapshot): BotMemory {
    const mem = new BotMemory(snapshot.selfId, snapshot.difficulty);
    mem.lastProcessedSeq = snapshot.lastProcessedSeq;
    mem.lastKnownKnowledgeCount = snapshot.lastKnownKnowledgeCount;
    mem.lastRound = snapshot.lastRound;
    for (const [id, rec] of Object.entries(snapshot.opponents)) {
      mem.opponents.set(id, {
        ...rec,
        declaredCharacters: { ...rec.declaredCharacters },
        revealedCards: [...rec.revealedCards],
        observedCards: rec.observedCards.map((o) => ({ ...o })),
      });
    }
    return mem;
  }

  toSnapshot(): BotMemorySnapshot {
    const opponentsObj: Record<PlayerId, OpponentMemoryRecord> = {};
    for (const [id, rec] of this.opponents.entries()) {
      opponentsObj[id] = {
        ...rec,
        declaredCharacters: Object.fromEntries(
          Object.entries(rec.declaredCharacters).map(([k, v]) => [k, v ? { ...v } : undefined]),
        ),
        revealedCards: [...rec.revealedCards],
        observedCards: rec.observedCards.map((o) => ({ ...o })),
      };
    }
    return {
      selfId: this.selfId,
      difficulty: this.difficulty,
      lastProcessedSeq: this.lastProcessedSeq,
      lastKnownKnowledgeCount: this.lastKnownKnowledgeCount,
      lastRound: this.lastRound,
      rememberedEventCount: this.rememberedEvents.length,
      opponents: opponentsObj,
    };
  }

  getOpponent(playerId: PlayerId): OpponentMemoryRecord | undefined {
    return this.opponents.get(playerId);
  }

  getAllOpponents(): OpponentMemoryRecord[] {
    return Array.from(this.opponents.values());
  }

  /** Atualiza a memória com base na observação pública + privada legítima do bot. */
  update(observation: BotObservation): void {
    const { publicState, privateState } = observation;
    const round = publicState.round;
    const selfPlayer = publicState.players.find((p) => p.id === this.selfId);
    const selfNickname = selfPlayer?.nickname ?? '';

    // 1. Sincronizar estado público básico dos adversários
    const byNickname = new Map<string, OpponentMemoryRecord>();
    for (const player of publicState.players) {
      if (player.id === this.selfId) continue;
      let rec = this.opponents.get(player.id);
      if (!rec) {
        rec = createEmptyOpponentRecord(player, round);
        this.opponents.set(player.id, rec);
      }

      // Se novas cartas foram reveladas, remover entradas correspondentes em observedCards
      if (player.revealedCards.length > rec.revealedCards.length) {
        const newlyRevealed = player.revealedCards.slice(rec.revealedCards.length);
        for (const revChar of newlyRevealed) {
          this.removeOneObservedCard(rec, revChar);
          const decl = rec.declaredCharacters[revChar];
          if (decl) {
            decl.confidence *= 0.5;
            if (decl.confidence < MIN_CONFIDENCE) {
              delete rec.declaredCharacters[revChar];
            }
          }
        }
        rec.revealedCards = [...player.revealedCards];
      }

      rec.coins = player.coins;
      rec.influence = player.influence;
      rec.suspicion = player.suspicion;
      rec.lastSeenRound = round;
      byNickname.set(player.nickname, rec);
    }

    // 2. Decaimento suave ao mudar de rodada
    if (round > this.lastRound) {
      const roundsPassed = round - this.lastRound;
      const factor = Math.pow(ROUND_CONFIDENCE_DECAY, roundsPassed);
      for (const rec of this.opponents.values()) {
        this.decayRecordConfidence(rec, factor);
      }
      this.lastRound = round;
    }

    // 3. Processar novos itens de conhecimento privado (Oráculo / Comprar informação)
    if (privateState.knowledge.length > this.lastKnownKnowledgeCount) {
      const newKnowledge = privateState.knowledge.slice(this.lastKnownKnowledgeCount);
      for (const k of newKnowledge) {
        const rec = this.opponents.get(k.about);
        if (!rec) continue;
        rec.observedCards.push({
          character: k.character,
          confidence: 0.95,
          observedAt: k.at,
          observedRound: round,
        });
        // Limitar tamanho para não crescer indefinidamente se houve muitas consultas
        if (rec.observedCards.length > 6) {
          rec.observedCards.shift();
        }
      }
      this.lastKnownKnowledgeCount = privateState.knowledge.length;
    }

    // 4. Processar novas entradas do histórico público respeitando limite da dificuldade
    const maxEvents = DIFFICULTIES[this.difficulty].memoryEvents;
    const newEntries = publicState.history.filter((h) => h.seq > this.lastProcessedSeq);
    if (newEntries.length === 0) return;

    // Se dificuldade tem memória curta (ex: fácil = 8), só processa a cauda mais recente
    const entriesToProcess =
      newEntries.length > maxEvents ? newEntries.slice(-maxEvents) : newEntries;

    for (const entry of entriesToProcess) {
      this.processHistoryEntry(entry, byNickname, selfNickname, round);
      this.rememberedEvents.push(entry);
    }

    if (this.rememberedEvents.length > maxEvents) {
      this.rememberedEvents = this.rememberedEvents.slice(-maxEvents);
      // Em dificuldade baixa, esquecer declarações muito antigas
      if (this.difficulty === 'facil') {
        for (const rec of this.opponents.values()) {
          this.decayRecordConfidence(rec, 0.85);
        }
      }
    }

    const last = newEntries[newEntries.length - 1];
    if (last) {
      this.lastProcessedSeq = last.seq;
    }
  }

  /**
   * Aplica invalidação/redução de confiança explícita quando um adversário troca/substitui cartas.
   */
  recordCardSwap(playerId: PlayerId, decayFactor = SWAP_CONFIDENCE_DECAY): void {
    const rec = this.opponents.get(playerId);
    if (!rec) return;
    rec.knownSwaps += 1;
    this.decayRecordConfidence(rec, decayFactor);
  }

  private decayRecordConfidence(rec: OpponentMemoryRecord, factor: number): void {
    for (const obs of rec.observedCards) {
      obs.confidence *= factor;
    }
    rec.observedCards = rec.observedCards.filter((o) => o.confidence >= MIN_CONFIDENCE);

    for (const key of Object.keys(rec.declaredCharacters) as CharacterId[]) {
      const decl = rec.declaredCharacters[key];
      if (!decl) continue;
      decl.confidence *= factor;
      if (decl.confidence < MIN_CONFIDENCE) {
        delete rec.declaredCharacters[key];
      }
    }
  }

  private removeOneObservedCard(rec: OpponentMemoryRecord, char: CharacterId): void {
    const idx = rec.observedCards.findIndex((o) => o.character === char);
    if (idx !== -1) {
      rec.observedCards.splice(idx, 1);
    }
  }

  private findActorByPrefix(
    text: string,
    byNickname: Map<string, OpponentMemoryRecord>,
  ): OpponentMemoryRecord | undefined {
    let best: OpponentMemoryRecord | undefined;
    let bestLen = -1;
    for (const [nick, rec] of byNickname.entries()) {
      if (text.startsWith(`${nick} `) && nick.length > bestLen) {
        best = rec;
        bestLen = nick.length;
      }
    }
    return best;
  }

  private processHistoryEntry(
    entry: HistoryEntry,
    byNickname: Map<string, OpponentMemoryRecord>,
    selfNickname: string,
    round: number,
  ): void {
    const { kind, text } = entry;

    if (kind === 'action_declared') {
      const actor = this.findActorByPrefix(text, byNickname);
      if (!actor) return;
      const char = detectCharacterInText(text);
      if (char) {
        const prev = actor.declaredCharacters[char];
        actor.declaredCharacters[char] = {
          count: (prev?.count ?? 0) + 1,
          lastRound: round,
          confidence: Math.min(0.9, (prev?.confidence ?? 0.35) + 0.2),
        };
      }

      const isAttack =
        text.includes('Contratar mercenário') ||
        text.includes('Assassina:') ||
        text.includes('Ladina:') ||
        text.includes('Bárbaro:');
      if (isAttack) {
        actor.attacksMade += 1;
        if (selfNickname && text.includes(`contra ${selfNickname}`)) {
          actor.attacksAgainstSelf += 1;
        }
      }
      return;
    }

    if (kind === 'block_declared') {
      const blocker = this.findActorByPrefix(text, byNickname);
      if (!blocker) return;
      blocker.blocksMade += 1;
      const char = detectCharacterInText(text);
      if (char) {
        const prev = blocker.declaredCharacters[char];
        blocker.declaredCharacters[char] = {
          count: (prev?.count ?? 0) + 1,
          lastRound: round,
          confidence: Math.min(0.9, (prev?.confidence ?? 0.35) + 0.22),
        };
      }
      return;
    }

    if (kind === 'challenge_resolved') {
      // Formato do engine:
      // Truthful: "<challenger> desafiou <challenged>, mas <challenged> provou possuir <char> e trocou a carta."
      // Bluff: "<challenger> desafiou <challenged> e descobriu um blefe!"
      const challenger = this.findActorByPrefix(text, byNickname);
      if (challenger) {
        challenger.challengesMade += 1;
      }

      const isBluffCaught = text.includes('descobriu um blefe');
      const isTruthful = text.includes('provou possuir');

      // Identificar o desafiado (após "desafiou ")
      const afterDesafiou = text.split('desafiou ')[1] ?? '';
      let challenged: OpponentMemoryRecord | undefined;
      for (const [nick, rec] of byNickname.entries()) {
        if (afterDesafiou.startsWith(nick)) {
          challenged = rec;
          break;
        }
      }

      if (isBluffCaught) {
        if (challenger) challenger.challengesWon += 1;
        if (challenged) {
          challenged.bluffsCaught += 1;
          // Blefe pego reduz confiança em declarações anteriores
          this.decayRecordConfidence(challenged, 0.7);
        }
      } else if (isTruthful) {
        if (challenger) challenger.challengesLost += 1;
        if (challenged) {
          challenged.truthfulProven += 1;
          // O jogador provou a carta e a trocou por outra do baralho!
          const provenChar = detectCharacterInText(text);
          if (provenChar) {
            this.removeOneObservedCard(challenged, provenChar);
            delete challenged.declaredCharacters[provenChar];
          }
          challenged.knownSwaps += 1;
          this.decayRecordConfidence(challenged, REPLACEMENT_CONFIDENCE_DECAY);
        }
      }
      return;
    }

    if (kind === 'alchemist_resolved') {
      const actor = this.findActorByPrefix(text, byNickname);
      if (actor) {
        this.recordCardSwap(actor.playerId, SWAP_CONFIDENCE_DECAY);
      }
      return;
    }

    if (kind === 'action_resolved' && text.includes('trocou uma carta em segredo')) {
      // Ilusionista: "<actor> usou o Ilusionista e trocou uma carta em segredo com <target>."
      const actor = this.findActorByPrefix(text, byNickname);
      if (actor) {
        this.recordCardSwap(actor.playerId, SWAP_CONFIDENCE_DECAY);
      }
      const afterCom = text.split('com ')[1] ?? '';
      for (const [nick, rec] of byNickname.entries()) {
        if (afterCom.startsWith(nick)) {
          this.recordCardSwap(rec.playerId, SWAP_CONFIDENCE_DECAY);
          break;
        }
      }
    }
  }
}
