import { useMemo, useState } from 'react';
import { BASIC_ACTIONS, CHARACTERS } from '@taverna/game-content';
import { GAME_CONFIG } from '@taverna/config';
import type { ActionType, PlayerId, PublicGameState, PublicPlayer } from '@taverna/shared';
import { TavernButton } from '../../components/TavernButton.js';
import { CharacterEmblem } from '../../components/AvatarAndCard.js';
import { AlertIcon, CoinIcon, SparkleIcon, SwordIcon } from '../../components/Icons.js';
import { CLIENT_ACTION_RULES, getClientActionCost } from './actionRules.js';

interface ActionBarProps {
  gameState: PublicGameState;
  selfPlayer: PublicPlayer;
  busy: boolean;
  pendingActionType: ActionType | null;
  onStartSelectTarget: (type: ActionType) => void;
  onCancelSelectTarget: () => void;
  onExecuteAction: (type: ActionType, target?: PlayerId) => void;
}

export function ActionBar({
  gameState,
  selfPlayer,
  busy,
  pendingActionType,
  onStartSelectTarget,
  onCancelSelectTarget,
  onExecuteAction,
}: ActionBarProps) {
  const [section, setSection] = useState<'basicas' | 'habilidades'>('basicas');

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
      <div className="tavern-panel rounded-2xl border-[#E8B85C]/70 p-3.5 font-ui">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#E8B85C]">
            <SwordIcon size={16} />
            <span>Selecione o alvo na mesa ou abaixo:</span>
          </div>
          <TavernButton size="sm" variant="ghost" onClick={onCancelSelectTarget}>
            Cancelar
          </TavernButton>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {aliveOpponents.map((opp) => (
            <TavernButton
              key={opp.id}
              size="sm"
              variant="danger"
              loading={busy}
              onClick={() => onExecuteAction(pendingActionType, opp.id)}
            >
              {opp.nickname} ({opp.coins} moedas • {opp.influence} inf.)
            </TavernButton>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="tavern-panel rounded-2xl p-3 font-ui">
      {mustHireMercenary && isMyTurn && (
        <div className="mb-2.5 flex items-center gap-2 rounded-xl border border-[#E8B85C]/70 bg-[#4A3216]/85 px-3 py-2 text-xs font-semibold text-[#E8B85C]">
          <AlertIcon size={15} />
          <span>
            Você possui {selfPlayer.coins} moedas! Neste turno é obrigatório Contratar mercenário.
          </span>
        </div>
      )}

      {/* Seletor compacto de categoria (útil especialmente no mobile) */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setSection('basicas')}
            className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
              section === 'basicas'
                ? 'bg-[#E8B85C] text-[#17110F]'
                : 'bg-[#1C130E] text-[#EAD7AD]/80 hover:text-[#E8B85C]'
            }`}
          >
            Ações básicas (5)
          </button>
          <button
            type="button"
            onClick={() => setSection('habilidades')}
            className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
              section === 'habilidades'
                ? 'bg-[#E8B85C] text-[#17110F]'
                : 'bg-[#1C130E] text-[#EAD7AD]/80 hover:text-[#E8B85C]'
            }`}
          >
            Habilidades / Blefar (8)
          </button>
        </div>

        <span className="text-[11px] text-[#EAD7AD]/65">
          {isMyTurn ? 'Seu turno — escolha uma ação' : 'Aguardando turno'}
        </span>
      </div>

      {section === 'basicas' ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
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
                className={`flex min-h-[56px] flex-col justify-between rounded-xl border p-2.5 text-left transition-colors ${
                  act.id === 'contratar_mercenario' && mustHireMercenary && isMyTurn
                    ? 'border-[#E8B85C] bg-[#5C292D] text-[#EAD7AD] ring-1 ring-[#E8B85C]'
                    : 'border-[#805031]/55 bg-[#231711] text-[#EAD7AD] hover:border-[#E8B85C] hover:bg-[#312118]'
                } disabled:cursor-not-allowed disabled:opacity-45`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold leading-tight">{act.name}</span>
                  {cost > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#17110F]/80 px-1.5 py-0.5 text-[10px] font-bold text-[#E8B85C] tabular-nums">
                      <CoinIcon size={10} />
                      {cost}
                    </span>
                  )}
                </div>
                <span className="mt-1 line-clamp-2 text-[10px] leading-tight text-[#EAD7AD]/70">
                  {act.id === 'trabalhar' && activeEvent === 'festival_medieval'
                    ? 'Festival: recebe 2 moedas!'
                    : act.description}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {Object.values(CHARACTERS).map((ch) => {
            const { disabled, reason } = checkDisabled(ch.actionType);
            const cost = getClientActionCost(ch.actionType, activeEvent);
            return (
              <button
                key={ch.id}
                type="button"
                disabled={disabled || busy}
                title={reason ?? ch.ability}
                onClick={() => handleActionClick(ch.actionType)}
                className="flex min-h-[60px] flex-col justify-between rounded-xl border border-[#805031]/55 bg-[#231711] p-2.5 text-left text-[#EAD7AD] transition-colors hover:border-[#E8B85C] hover:bg-[#312118] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold leading-tight">
                    <span style={{ color: ch.palette[0] }}>
                      <CharacterEmblem character={ch.id} size={14} />
                    </span>
                    {ch.title}
                  </span>
                  {cost > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-[#17110F]/80 px-1.5 py-0.5 text-[10px] font-bold text-[#E8B85C] tabular-nums">
                      <CoinIcon size={10} />
                      {cost}
                    </span>
                  )}
                </div>
                <span className="mt-1 line-clamp-2 text-[10px] leading-tight text-[#EAD7AD]/70">
                  {ch.ability}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {!isMyTurn && selfPlayer.eliminated && (
        <div className="mt-2 flex items-center gap-1.5 text-xs text-[#E3848B]">
          <SparkleIcon size={14} /> Você foi eliminado e está assistindo à partida.
        </div>
      )}
    </div>
  );
}
