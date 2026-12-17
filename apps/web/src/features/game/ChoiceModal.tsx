import { useEffect, useState } from 'react';
import type { PrivateGameState } from '@taverna/shared';
import { TavernModal } from '../../components/TavernModal.js';
import { TavernButton } from '../../components/TavernButton.js';
import { CharacterCard } from '../../components/AvatarAndCard.js';

interface ChoiceModalProps {
  privateState: PrivateGameState | null;
  busy: boolean;
  onConfirm: (cardIds: string[]) => void;
}

export function ChoiceModal({ privateState, busy, onConfirm }: ChoiceModalProps) {
  const choice = privateState?.pendingChoice ?? null;
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    setSelected([]);
  }, [choice?.kind, choice?.options.join(',')]);

  if (!choice || !privateState) return null;

  const optionCards = privateState.hand.filter((c) => choice.options.includes(c.id));

  const title =
    choice.kind === 'lose_influence'
      ? 'Escolha uma influência para revelar'
      : choice.kind === 'alchemist_return'
        ? `Alquimista: devolva ${choice.mustPick} cartas ao baralho`
        : 'Ilusionista: escolha 1 carta para trocar em segredo';

  const subtitle =
    choice.kind === 'lose_influence'
      ? 'A carta escolhida será revelada permanentemente e desativada.'
      : choice.kind === 'alchemist_return'
        ? 'As cartas selecionadas voltarão ao baralho embaralhado; você ficará com as restantes.'
        : 'Sua carta escolhida será trocada por uma carta ativa aleatória do alvo.';

  const toggleCard = (cardId: string) => {
    setSelected((prev) => {
      if (prev.includes(cardId)) return prev.filter((id) => id !== cardId);
      if (choice.mustPick === 1) return [cardId];
      if (prev.length >= choice.mustPick) return [...prev.slice(1), cardId];
      return [...prev, cardId];
    });
  };

  return (
    <TavernModal
      open
      dismissible={false}
      title={title}
      subtitle={subtitle}
      maxWidthClass="max-w-2xl"
    >
      <div className="flex flex-wrap justify-center gap-3 py-2">
        {optionCards.map((card) => (
          <CharacterCard
            key={card.id}
            character={card.character}
            selected={selected.includes(card.id)}
            onClick={() => toggleCard(card.id)}
          />
        ))}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#805031]/40 pt-4 font-ui text-xs">
        <span className="text-[#EAD7AD]/75 tabular-nums">
          Selecionadas: {selected.length}/{choice.mustPick}
        </span>
        <TavernButton
          variant="primary"
          loading={busy}
          disabled={selected.length !== choice.mustPick}
          onClick={() => onConfirm(selected)}
        >
          Confirmar escolha
        </TavernButton>
      </div>
    </TavernModal>
  );
}
