import { motion } from 'motion/react';
import { ACTION_LABELS, CHARACTERS } from '@taverna/game-content';
import type { ActionType, BlockType, CharacterId, PlayerId, PublicGameState } from '@taverna/shared';
import { TavernButton, TavernDivider } from '../../components/TavernButton.js';
import { CheckIcon, CrossedSwordsIcon, HourglassIcon, ShieldIcon } from '../../components/Icons.js';
import { useCountdown } from '../../hooks/useCountdown.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { CLIENT_ACTION_RULES } from './actionRules.js';

interface ReactionBarProps {
  gameState: PublicGameState;
  selfId: PlayerId;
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
      return targetName ? `Quer obrigar ${targetName} a revelar uma carta.` : 'Quer atacar com fúria.';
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
  busy,
  onChallenge,
  onBlock,
  onPass,
}: ReactionBarProps) {
  const rw = gameState.reactionWindow;
  const pa = gameState.pendingAction;
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const { remainingSeconds, isUrgent } = useCountdown(rw?.deadline ?? null);

  if (!rw || !pa) return null;

  const isEligible = rw.eligible.includes(selfId);
  const alreadyPassed = rw.passed.includes(selfId);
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

  return (
    <div
      role="region"
      aria-label="Janela de reação"
      className="mx-auto flex w-full max-w-2xl flex-col items-center px-2 text-center"
    >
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
          className="mt-4 sm:mt-5 flex flex-wrap items-center justify-center gap-3 sm:gap-4"
        >
          {(rw.kind === 'challenge_action' || rw.kind === 'challenge_block') && (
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
            actionRule.blockableBy.map((charId) => (
              <TavernButton
                key={charId}
                variant="arcane"
                size="lg"
                loading={busy}
                aria-label={`Bloquear como ${CHARACTERS[charId].title}`}
                icon={<ShieldIcon size={20} />}
                onClick={() => onBlock(actionRule.blockType!, charId)}
                className="min-w-[156px] sm:min-w-[186px] font-display text-base sm:text-lg tracking-wide"
              >
                {actionRule.blockableBy.length > 1
                  ? `Bloquear (${CHARACTERS[charId].title.replace(/^[OA]\s+/, '')})`
                  : 'Bloquear'}
              </TavernButton>
            ))}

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
        </motion.div>
      )}
    </div>
  );
}
