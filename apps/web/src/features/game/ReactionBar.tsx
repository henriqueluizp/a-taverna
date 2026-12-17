import { ACTION_LABELS, CHARACTERS } from '@taverna/game-content';
import type { BlockType, CharacterId, PlayerId, PublicGameState } from '@taverna/shared';
import { TavernButton } from '../../components/TavernButton.js';
import { AlertIcon, CheckIcon, ClockIcon, ShieldIcon } from '../../components/Icons.js';
import { useCountdown } from '../../hooks/useCountdown.js';
import { CLIENT_ACTION_RULES } from './actionRules.js';

interface ReactionBarProps {
  gameState: PublicGameState;
  selfId: PlayerId;
  busy: boolean;
  onChallenge: () => void;
  onBlock: (blockType: BlockType, claimedCharacter: CharacterId) => void;
  onPass: () => void;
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
  const { remainingSeconds, isUrgent } = useCountdown(rw?.deadline ?? null);

  if (!rw || !pa) return null;

  const isEligible = rw.eligible.includes(selfId);
  const alreadyPassed = rw.passed.includes(selfId);
  const actorName = gameState.players.find((p) => p.id === pa.actor)?.nickname ?? 'Jogador';
  const targetName = pa.target
    ? gameState.players.find((p) => p.id === pa.target)?.nickname
    : null;
  const blockerName = pa.block
    ? gameState.players.find((p) => p.id === pa.block?.by)?.nickname
    : null;

  const actionRule = CLIENT_ACTION_RULES[pa.type];

  let promptTitle = '';
  if (rw.kind === 'challenge_action') {
    const claimed = pa.claimedCharacter ? CHARACTERS[pa.claimedCharacter].title : '';
    promptTitle = `${actorName} declarou ${ACTION_LABELS[pa.type]}${targetName ? ` contra ${targetName}` : ''} (${claimed}).`;
  } else if (rw.kind === 'block') {
    promptTitle = `${actorName} está executando ${ACTION_LABELS[pa.type]}${targetName ? ` contra ${targetName}` : ''}. Deseja bloquear?`;
  } else {
    const blockChar = pa.block ? CHARACTERS[pa.block.claimedCharacter].title : '';
    promptTitle = `${blockerName} declarou bloqueio usando ${blockChar}. Deseja desafiar o bloqueio?`;
  }

  return (
    <div
      role="region"
      aria-label="Janela de reação"
      className="tavern-panel rounded-2xl border-[#E8B85C]/65 p-3.5 sm:p-4 font-ui"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertIcon size={18} className="shrink-0 text-[#E8B85C]" />
          <p className="text-xs sm:text-sm font-semibold text-[#EAD7AD]">{promptTitle}</p>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${
            isUrgent ? 'bg-[#873C42] text-[#EAD7AD]' : 'bg-[#17110F] text-[#E8B85C]'
          }`}
        >
          <ClockIcon size={13} />
          {remainingSeconds}s
        </span>
      </div>

      {!isEligible ? (
        <p className="mt-2 text-xs text-[#EAD7AD]/70">
          Aguardando reação dos jogadores elegíveis...
        </p>
      ) : alreadyPassed ? (
        <p className="mt-2 text-xs text-[#8EC07C]">
          Você já aceitou/passou. Aguardando os demais jogadores...
        </p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {(rw.kind === 'challenge_action' || rw.kind === 'challenge_block') && (
            <TavernButton
              variant="danger"
              size="sm"
              loading={busy}
              icon={<AlertIcon size={15} />}
              onClick={onChallenge}
            >
              {rw.kind === 'challenge_block' ? 'Desafiar bloqueio' : 'Desafiar blefe'}
            </TavernButton>
          )}

          {rw.kind === 'block' &&
            actionRule.blockType &&
            actionRule.blockableBy.map((charId) => (
              <TavernButton
                key={charId}
                variant="arcane"
                size="sm"
                loading={busy}
                icon={<ShieldIcon size={15} />}
                onClick={() => onBlock(actionRule.blockType!, charId)}
              >
                Bloquear como {CHARACTERS[charId].title}
              </TavernButton>
            ))}

          <TavernButton
            variant="success"
            size="sm"
            loading={busy}
            icon={<CheckIcon size={15} />}
            onClick={onPass}
          >
            Aceitar / Passar
          </TavernButton>
        </div>
      )}
    </div>
  );
}
