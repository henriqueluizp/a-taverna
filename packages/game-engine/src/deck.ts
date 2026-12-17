import { CHARACTER_IDS, type CardId, type CharacterId, type RandomGenerator } from '@taverna/shared';
import { copiesPerCharacter } from '@taverna/config';
import { shuffleInPlace } from './rng.js';

export interface DeckCard {
  readonly id: CardId;
  readonly character: CharacterId;
}

/**
 * Baralho dinâmico de A Taverna.
 *
 * Fórmula de cópias por personagem: `max(2, ceil((3 * participantes + 8) / 8))`.
 * Mantém controle de cartas disponíveis e permite validar conservação total.
 */
export class Deck {
  private cards: DeckCard[];
  public readonly copiesEach: number;
  public readonly totalCreated: number;
  private readonly rng: RandomGenerator;

  constructor(participantCount: number, rng: RandomGenerator) {
    this.rng = rng;
    this.copiesEach = copiesPerCharacter(participantCount);
    this.cards = [];

    let seq = 1;
    for (const character of CHARACTER_IDS) {
      for (let i = 0; i < this.copiesEach; i++) {
        this.cards.push({
          id: `card-${String(seq).padStart(3, '0')}`,
          character,
        });
        seq += 1;
      }
    }

    this.totalCreated = this.cards.length;
    this.shuffle();
  }

  get size(): number {
    return this.cards.length;
  }

  shuffle(): void {
    shuffleInPlace(this.cards, this.rng);
  }

  draw(): DeckCard | undefined {
    return this.cards.pop();
  }

  drawMany(count: number): DeckCard[] {
    const drawn: DeckCard[] = [];
    for (let i = 0; i < count; i++) {
      const card = this.cards.pop();
      if (!card) break;
      drawn.push(card);
    }
    return drawn;
  }

  returnAndShuffle(returned: readonly DeckCard[]): void {
    for (const card of returned) {
      this.cards.push(card);
    }
    this.shuffle();
  }

  /** Snapshot apenas para verificação de invariantes internas (nunca exposto a clientes/bots). */
  inspectCardsForInvariant(): readonly DeckCard[] {
    return this.cards;
  }
}
