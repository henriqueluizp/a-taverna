import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { BASIC_ACTIONS, CHARACTERS } from '@taverna/game-content';
import { GAME_CONFIG } from '@taverna/config';
import type {
  ActionType,
  CardView,
  CharacterId,
  PlayerId,
  PublicGameState,
  PublicPlayer,
} from '@taverna/shared';
import { TavernButton, TavernDivider } from '../../components/TavernButton.js';
import { CharacterEmblem } from '../../components/AvatarAndCard.js';
import { AlertIcon, CoinIcon, SparkleIcon, SwordIcon } from '../../components/Icons.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { CLIENT_ACTION_RULES, getClientActionCost } from './actionRules.js';

interface ActionBarProps {
  gameState: PublicGameState;
  selfPlayer: PublicPlayer;
  hand: CardView[];
  busy: boolean;
  pendingActionType: ActionType | null;
  onStartSelectTarget: (type: ActionType) => void;
  onCancelSelectTarget: () => void;
  onExecuteAction: (type: ActionType, target?: PlayerId) => void;
}

function getBasicActionShortDesc(
  id: keyof typeof BASIC_ACTIONS,
  activeEvent: PublicGameState['activeEvent'],
): string {
  switch (id) {
    case 'trabalhar':
      return activeEvent === 'festival_medieval'
        ? '+2 moedas · Festival'
        : '+1 moeda · seguro';
    case 'explorar':
      return '+2 moedas · Guardião bloqueia';
    case 'contratar_mercenario':
      return '-7 moedas → alvo perde 1 carta';
    case 'comprar_informacao':
      return '-3 moedas → vê 1 carta';
    case 'apostar_sorte':
      return 'Usa ficha · +3/+2 ou -1/-2';
  }
}

function getCharacterShortDesc(
  id: CharacterId,
  activeEvent: PublicGameState['activeEvent'],
): string {
  switch (id) {
    case 'mercador':
      return '+3 moedas · bloqueia roubo';
    case 'ladina':
      return 'Rouba 2 moedas · bloqueia roubo';
    case 'guardiao':
      return '+1 moeda e protege · bloqueia';
    case 'assassina':
      return activeEvent === 'cacadores_recompensa'
        ? '-2 moedas → alvo perde 1 carta'
        : '-3 moedas → alvo perde 1 carta';
    case 'alquimista':
      return 'Compra 2 e devolve 2 cartas';
    case 'oraculo':
      return 'Espia até 2 cartas do alvo';
    case 'barbaro':
      return '-2 moedas → destrói até 3 do alvo';
    case 'ilusionista':
      return 'Troca 1 carta com o alvo';
  }
}

export function ActionBar({
  gameState,
  selfPlayer,
  hand,
  busy,
  pendingActionType,
  onStartSelectTarget,
  onCancelSelectTarget,
  onExecuteAction,
}: ActionBarProps) {
  const [section, setSection] = useState<'basicas' | 'habilidades'>('basicas');
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);

  const ownedCharacters = useMemo(() => {
    const owned = new Set<CharacterId>();
    for (const card of hand) {
      if (!card.revealed && card.character) {
        owned.add(card.character);
      }
    }
    return owned;
  }, [hand]);

  const orderedCharacters = useMemo(() => {
    const all = Object.values(CHARACTERS);
    return [...all].sort((a, b) => {
      const aOwned = ownedCharacters.has(a.id) ? 0 : 1;
      const bOwned = ownedCharacters.has(b.id) ? 0 : 1;
      return aOwned - bOwned;
    });
  }, [ownedCharacters]);

  const isMyTurn =
    gameState.phase === 'action_declaration' &&
    gameState.turnPlayer === selfPlayer.id &&
    !selfPlayer.eliminated;

  const mustHireMercenary = selfPlayer.coins >= GAME_CONFIG.mercenaryMandatoryCoins;
  const activeEvent = gameState.activeEvent;

  const aliveOpponents = useMemo(
    () => gameState.players.filter((p) => p.id !== selfPlayer.id && !p.eliminated),
    [gameState.players, selfPlayer.id],
  );

  const checkDisabled = (type: ActionType): { disabled: boolean; reason?: string } => {
    if (!isMyTurn) return { disabled: true, reason: 'Aguarde seu turno.' };
    if (mustHireMercenary && type !== 'contratar_mercenario') {
      return {
        disabled: true,
        reason: `Com ${GAME_CONFIG.mercenaryMandatoryCoins}+ moedas é obrigatório Contratar mercenário.`,
      };
    }
    const cost = getClientActionCost(type, activeEvent);
    if (selfPlayer.coins < cost) {
      return { disabled: true, reason: `Requer ${cost} moedas.` };
    }
    if (type === 'apostar_sorte' && !selfPlayer.luckToken) {
      return { disabled: true, reason: 'Você já gastou sua ficha de sorte.' };
    }
    if (type === 'comprar_informacao' && activeEvent === 'noite_tempestade') {
      return { disabled: true, reason: 'Indisponível durante Noite de tempestade.' };
    }
    return { disabled: false };
  };

  const handleActionClick = (type: ActionType) => {
    const rule = CLIENT_ACTION_RULES[type];
    if (rule.requiresTarget) {
      onStartSelectTarget(type);
    } else {
      onExecuteAction(type);
    }
  };

  if (pendingActionType) {
    return (
      <motion.div
        key={`target-select-${pendingActionType}`}
        initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.18, ease: 'easeOut' }}
        className="mx-auto w-full max-w-2xl text-center"
      >
        <h2 className="font-display text-xl sm:text-2xl font-bold text-[#FFF5DC] tavern-title-shadow">
          Escolha o alvo da jogada
        </h2>
        <TavernDivider className="my-2" />
        <div className="rounded-2xl border-2 border-[#E0AE52]/80 bg-[#1B0E09]/88 p-3.5 shadow-[0_12px_28px_rgba(0,0,0,0.72)] backdrop-blur-[2px] font-ui">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#F4D382]">
              <SwordIcon size={16} />
              <span>Clique em um adversário na mesa ou escolha abaixo:</span>
            </div>
            <TavernButton size="sm" variant="ghost" onClick={onCancelSelectTarget}>
              Cancelar
            </TavernButton>
          </div>

          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {aliveOpponents.map((opp) => (
              <TavernButton
                key={opp.id}
                size="sm"
                variant="danger"
                loading={busy}
                onClick={() => onExecuteAction(pendingActionType, opp.id)}
              >
                {opp.nickname} ({opp.coins} moedas • {opp.influence}{' '}
                {opp.influence === 1 ? 'carta' : 'cartas'})
              </TavernButton>
            ))}
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-2 text-center">
        <h2 className="font-display text-xl sm:text-2xl font-bold text-[#FFF5DC] tavern-title-shadow">
          {isMyTurn ? 'Seu turno — escolha uma ação' : 'Aguardando turno'}
        </h2>
        <TavernDivider className="mt-1.5" />
      </div>

      <div className="rounded-2xl border border-[#D49E44]/60 bg-[#1A0E09]/82 p-2.5 sm:p-3 shadow-[0_12px_30px_rgba(0,0,0,0.68)] backdrop-blur-[2px] font-ui">
        {mustHireMercenary && isMyTurn && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-[#E8B85C]/80 bg-[#542214]/90 px-3 py-1.5 text-xs font-semibold text-[#F8DF96]">
            <AlertIcon size={15} />
            <span>
              Você possui {selfPlayer.coins} moedas! Neste turno é obrigatório Contratar mercenário.
            </span>
          </div>
        )}

        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setSection('basicas')}
              className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                section === 'basicas'
                  ? 'border-[#FCE09A] bg-gradient-to-b from-[#F0C56B] to-[#C28A2E] text-[#1A0E08]'
                  : 'border-[#8C5A1E]/60 bg-[#23130C]/90 text-[#F3E2BC]/85 hover:border-[#E3B45A] hover:text-[#F4D382]'
              }`}
            >
              Ações básicas (5)
            </button>
            <button
              type="button"
              onClick={() => setSection('habilidades')}
              className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                section === 'habilidades'
                  ? 'border-[#FCE09A] bg-gradient-to-b from-[#F0C56B] to-[#C28A2E] text-[#1A0E08]'
                  : 'border-[#8C5A1E]/60 bg-[#23130C]/90 text-[#F3E2BC]/85 hover:border-[#E3B45A] hover:text-[#F4D382]'
              }`}
            >
              Habilidades / Blefar (8)
            </button>
          </div>
        </div>

        <AnimatePresence mode="wait">
          {section === 'basicas' ? (
            <motion.div
              key="tab-basicas"
              initial={reducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: reducedMotion ? 0 : 0.14, ease: 'easeOut' }}
              className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5"
            >
              {Object.values(BASIC_ACTIONS).map((act) => {
                const { disabled, reason } = checkDisabled(act.id);
                const cost = getClientActionCost(act.id, activeEvent);
                return (
                  <button
                    key={act.id}
                    type="button"
                    disabled={disabled || busy}
                    title={reason ?? act.description}
                    onClick={() => handleActionClick(act.id)}
                    className={`flex min-h-[54px] flex-col justify-between rounded-xl border p-2 text-left transition-[transform,border-color,background-color] duration-150 ${
                      act.id === 'contratar_mercenario' && mustHireMercenary && isMyTurn
                        ? 'border-[#F4D382] bg-[#6E1E24]/90 text-[#FFF4DC] ring-1 ring-[#F4D382]'
                        : 'border-[#B98637]/60 bg-gradient-to-b from-[#331D13]/92 to-[#1E100A]/95 text-[#F3E2BC] hover:border-[#F4D382] hover:brightness-110 active:scale-[0.98]'
                    } disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-xs font-bold leading-tight text-[#FFF2D4]">
                        {act.name}
                      </span>
                      {cost > 0 && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#140B07]/90 px-1.5 py-0.5 font-ui text-[10px] font-bold text-[#F4D382] tabular-nums">
                          <CoinIcon size={10} />
                          {cost}
                        </span>
                      )}
                    </div>
                    <span className="mt-1 text-[10px] leading-snug text-[#EAD7AD]/88">
                      {getBasicActionShortDesc(act.id, activeEvent)}
                    </span>
                  </button>
                );
              })}
            </motion.div>
          ) : (
            <motion.div
              key="tab-habilidades"
              initial={reducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: reducedMotion ? 0 : 0.14, ease: 'easeOut' }}
              className="grid grid-cols-2 gap-1.5 sm:grid-cols-4"
            >
              {orderedCharacters.map((ch) => {
                const { disabled, reason } = checkDisabled(ch.actionType);
                const cost = getClientActionCost(ch.actionType, activeEvent);
                const hasCard = ownedCharacters.has(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    disabled={disabled || busy}
                    title={reason ?? ch.ability}
                    onClick={() => handleActionClick(ch.actionType)}
                    className={`flex min-h-[62px] flex-col justify-between rounded-xl border p-2 text-left text-[#F3E2BC] transition-[transform,border-color,filter] duration-150 hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${
                      hasCard
                        ? 'border-[#F4D382] bg-gradient-to-b from-[#3E2815]/95 to-[#22130A]/95 shadow-[0_0_12px_rgba(244,211,130,0.22)] hover:border-[#FFF0B8]'
                        : 'border-[#B98637]/50 bg-gradient-to-b from-[#301B12]/90 to-[#1D0F0A]/95 hover:border-[#E8B85C]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="inline-flex items-center gap-1 font-display text-xs font-bold leading-tight text-[#FFF2D4]">
                        <span style={{ color: ch.palette[0] }}>
                          <CharacterEmblem character={ch.id} size={13} />
                        </span>
                        {ch.title}
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        {cost > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[#140B07]/90 px-1 py-0.5 font-ui text-[10px] font-bold text-[#F4D382] tabular-nums">
                            <CoinIcon size={10} />
                            {cost}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="mt-1 text-[10px] leading-snug text-[#EAD7AD]/88">
                      {getCharacterShortDesc(ch.id, activeEvent)}
                    </span>

                    <div className="mt-1.5 flex items-center justify-between gap-1">
                      {hasCard ? (
                        <span className="inline-flex items-center rounded-md border border-[#6ED4A0]/70 bg-[#174231] px-1.5 py-0.5 font-ui text-[9px] font-bold uppercase tracking-wide text-[#C8F7DC]">
                          Você tem
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-[#C96B73]/55 bg-[#4D171C]/85 px-1.5 py-0.5 font-ui text-[9px] font-semibold uppercase tracking-wide text-[#F6C8CC]">
                          Blefe
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>

        {!isMyTurn && selfPlayer.eliminated && (
          <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-[#F09BA1]">
            <SparkleIcon size={14} /> Você foi eliminado e está assistindo à partida.
          </div>
        )}
      </div>
    </div>
  );
}
