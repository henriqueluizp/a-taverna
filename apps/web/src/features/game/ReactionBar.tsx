import { useMemo } from 'react';
import { motion } from 'motion/react';
import { ACTION_LABELS, CHARACTERS } from '@taverna/game-content';
import type {
  ActionType,
  BlockType,
  CardView,
  CharacterId,
  PlayerId,
  PublicGameState,
} from '@taverna/shared';
import { TavernButton, TavernDivider } from '../../components/TavernButton.js';
import {
  AlertIcon,
  CheckIcon,
  CrossedSwordsIcon,
  HourglassIcon,
  ShieldIcon,
} from '../../components/Icons.js';
import { useCountdown } from '../../hooks/useCountdown.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { CLIENT_ACTION_RULES } from './actionRules.js';

interface ReactionBarProps {
  gameState: PublicGameState;
  selfId: PlayerId;
  hand: CardView[];
  busy: boolean;
  onChallenge: () => void;
  onBlock: (blockType: BlockType, claimedCharacter: CharacterId) => void;
  onPass: () => void;
}

function getActionSubtitle(type: ActionType, targetName: string | null): string {
  switch (type) {
    case 'habilidade_mercador':
      return 'Quer receber 3 moedas do tesouro.';
    case 'habilidade_ladina':
      return targetName ? `Quer roubar 2 moedas de ${targetName}.` : 'Quer roubar 2 moedas.';
    case 'habilidade_assassina':
      return targetName ? `Quer eliminar uma carta de ${targetName}.` : 'Quer eliminar uma carta.';
    case 'habilidade_guardiao':
      return targetName ? `Quer proteger ${targetName} contra ataques.` : 'Quer conceder proteção contra ataques.';
    case 'habilidade_alquimista':
      return 'Quer comprar 2 cartas e trocar em segredo.';
    case 'habilidade_oraculo':
      return targetName ? `Quer espiar cartas de ${targetName}.` : 'Quer espiar cartas.';
    case 'habilidade_barbaro':
      return targetName
        ? `Quer destruir até 3 moedas de ${targetName}.`
        : 'Quer destruir até 3 moedas.';
    case 'habilidade_ilusionista':
      return targetName ? `Quer trocar uma carta com ${targetName}.` : 'Quer trocar uma carta.';
    case 'explorar':
      return 'Quer receber 2 moedas do tesouro.';
    default:
      return targetName ? `Ação contra ${targetName}.` : `Quer executar ${ACTION_LABELS[type]}.`;
  }
}

export function ReactionBar({
  gameState,
  selfId,
  hand,
  busy,
  onChallenge,
  onBlock,
  onPass,
}: ReactionBarProps) {
  const rw = gameState.reactionWindow;
  const pa = gameState.pendingAction;
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const { remainingSeconds, isUrgent } = useCountdown(rw?.deadline ?? null);

  const ownedCharacters = useMemo(() => {
    const owned = new Set<CharacterId>();
    for (const card of hand) {
      if (!card.revealed && card.character) {
        owned.add(card.character);
      }
    }
    return owned;
  }, [hand]);

  if (!rw || !pa) return null;

  const isEligible = rw.eligible.includes(selfId);
  const alreadyPassed = rw.passed.includes(selfId);
  const isLocalTarget = pa.target === selfId;
  const actorName = gameState.players.find((p) => p.id === pa.actor)?.nickname ?? 'Jogador';
  const targetName = pa.target
    ? gameState.players.find((p) => p.id === pa.target)?.nickname ?? null
    : null;
  const blockerName = pa.block
    ? gameState.players.find((p) => p.id === pa.block?.by)?.nickname ?? 'Jogador'
    : null;

  const actionRule = CLIENT_ACTION_RULES[pa.type];

  let headline = '';
  let subtitle = '';
  if (rw.kind === 'challenge_action') {
    const claimed = pa.claimedCharacter ? CHARACTERS[pa.claimedCharacter].title : null;
    headline = claimed
      ? `${actorName} diz ser ${claimed}`
      : `${actorName} declarou ${ACTION_LABELS[pa.type]}`;
    subtitle = getActionSubtitle(pa.type, targetName);
  } else if (rw.kind === 'block') {
    headline = `${actorName} quer ${ACTION_LABELS[pa.type].toLowerCase()}`;
    subtitle = targetName
      ? `${getActionSubtitle(pa.type, targetName)} Deseja bloquear?`
      : `${getActionSubtitle(pa.type, null)} Deseja bloquear?`;
  } else {
    const blockChar = pa.block ? CHARACTERS[pa.block.claimedCharacter].title : 'um personagem';
    headline = `${blockerName} diz ser ${blockChar}`;
    subtitle = `Quer bloquear ${ACTION_LABELS[pa.type].toLowerCase()} de ${actorName}.`;
  }

  const isChallengeWindow = rw.kind === 'challenge_action' || rw.kind === 'challenge_block';

  return (
    <div
      role="region"
      aria-label="Janela de reação"
      className={`mx-auto flex w-full max-w-2xl flex-col items-center text-center transition-colors ${
        isLocalTarget
          ? 'tavern-target-alert rounded-2xl px-3.5 py-3 sm:px-5 sm:py-4'
          : 'px-2'
      }`}
    >
      {isLocalTarget && (
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[#F59CA3] bg-[#8E1F27] px-3 py-0.5 font-ui text-[11px] font-extrabold uppercase tracking-wider text-[#FFF5DC] shadow-[0_0_16px_rgba(224,83,94,0.65)]">
          <AlertIcon size={13} />
          ALVO: VOCÊ!
        </div>
      )}

      <h2 className="font-display text-2xl sm:text-3xl lg:text-[34px] font-bold leading-tight text-[#FFF5DC] tavern-title-shadow">
        {headline}
      </h2>

      <TavernDivider className="my-2 sm:my-2.5" />

      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <p className="font-display text-sm sm:text-lg font-medium text-[#F6E4BE] tavern-title-shadow">
          {subtitle}
        </p>
        <span
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-ui text-xs font-bold tabular-nums shadow-md ${
            isUrgent
              ? 'border-[#F08C92] bg-[#6E1E24]/95 text-[#FFF4DC] animate-pulse'
              : 'border-[#E0AE52] bg-[#1A0E09]/92 text-[#F4D382]'
          }`}
        >
          <HourglassIcon size={13} />
          {remainingSeconds}s
        </span>
      </div>

      {!isEligible ? (
        <p className="mt-4 rounded-xl border border-[#C6923D]/45 bg-[#190D08]/80 px-4 py-2 font-ui text-xs sm:text-sm text-[#F3E2BC]/85">
          Aguardando reação dos jogadores elegíveis...
        </p>
      ) : alreadyPassed ? (
        <p className="mt-4 rounded-xl border border-[#3C8D63]/55 bg-[#152D23]/85 px-4 py-2 font-ui text-xs sm:text-sm text-[#A6DFC2]">
          Você passou. Aguardando os demais jogadores...
        </p>
      ) : (
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.2, delay: reducedMotion ? 0 : 0.05, ease: 'easeOut' }}
          className="mt-4 sm:mt-5 flex w-full flex-col items-center gap-3"
        >
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            {isChallengeWindow && (
              <TavernButton
                variant="danger"
                size="lg"
                loading={busy}
                aria-label={rw.kind === 'challenge_block' ? 'Desafiar bloqueio' : 'Desafiar blefe'}
                icon={<CrossedSwordsIcon size={20} />}
                onClick={onChallenge}
                className="min-w-[156px] sm:min-w-[186px] font-display text-base sm:text-lg tracking-wide"
              >
                Desafiar
              </TavernButton>
            )}

            {rw.kind === 'block' &&
              actionRule.blockType &&
              actionRule.blockableBy.map((charId) => {
                const hasCard = ownedCharacters.has(charId);
                const shortName = CHARACTERS[charId].title.replace(/^[OA]\s+/, '');
                return (
                  <TavernButton
                    key={charId}
                    variant="arcane"
                    size="lg"
                    loading={busy}
                    aria-label={`Bloquear como ${CHARACTERS[charId].title}`}
                    icon={<ShieldIcon size={20} />}
                    onClick={() => onBlock(actionRule.blockType!, charId)}
                    className={`min-w-[168px] sm:min-w-[196px] font-display text-base sm:text-lg tracking-wide ${
                      hasCard ? 'ring-2 ring-[#6ED4A0]/80' : ''
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>
                        {actionRule.blockableBy.length > 1
                          ? `Bloquear (${shortName})`
                          : `Bloquear (${shortName})`}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-ui text-[9px] font-bold uppercase tracking-wide ${
                          hasCard
                            ? 'border border-[#6ED4A0]/70 bg-[#174231] text-[#C8F7DC]'
                            : 'border border-[#C96B73]/65 bg-[#53171D] text-[#FAD2D6]'
                        }`}
                      >
                        {hasCard ? 'Você tem' : 'Blefe'}
                      </span>
                    </span>
                  </TavernButton>
                );
              })}

            <TavernButton
              variant="success"
              size="lg"
              loading={busy}
              aria-label="Aceitar / Passar"
              icon={<CheckIcon size={20} />}
              onClick={onPass}
              className="min-w-[156px] sm:min-w-[186px] font-display text-base sm:text-lg tracking-wide"
            >
              Passar
            </TavernButton>
          </div>

          {/* Dicas curtas de consequência de cada reação */}
          <div className="flex flex-col gap-1 rounded-xl border border-[#C6923D]/40 bg-[#160B07]/85 px-3 py-2 text-left font-ui text-[11px] sm:text-xs text-[#F3E2BC]/90 shadow-md">
            {isChallengeWindow ? (
              <div>
                <strong className="text-[#F5A3A9]">Desafiar:</strong>{' '}
                <span>Mentira → ele perde 1 carta (+1 moeda) · Verdade → você perde 1 carta</span>
              </div>
            ) : (
              <div>
                <strong className="text-[#9AC5EB]">Bloquear:</strong>{' '}
                <span>Impede a jogada (pode ser desafiado)</span>
              </div>
            )}
            <div>
              <strong className="text-[#9EE0BC]">Passar:</strong>{' '}
              <span>Aceitar sem risco</span>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
