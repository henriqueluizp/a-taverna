import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { TAVERN_EVENTS } from '@taverna/game-content';
import type { ActionType, BlockType, CharacterId, PlayerId } from '@taverna/shared';
import { TavernTableCanvas } from '../../rendering/TavernTableCanvas.js';
import { AvatarBadge, CharacterCard } from '../../components/AvatarAndCard.js';
import { TavernButton } from '../../components/TavernButton.js';
import {
  ArrowLeftIcon,
  ChatIcon,
  ClockIcon,
  EyeIcon,
  ShieldIcon,
  SparkleIcon,
} from '../../components/Icons.js';
import { emitWithAck } from '../../services/socket.js';
import { generateActionId } from '../../services/storage.js';
import { useGameStore } from '../../stores/useGameStore.js';
import { useRoomStore } from '../../stores/useRoomStore.js';
import { useSessionStore } from '../../stores/useSessionStore.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { useChatStore } from '../../stores/useChatStore.js';
import { useToastStore } from '../../stores/useToastStore.js';
import { useTableFxStore } from '../../animations/tableAnimations.js';
import { useCountdown } from '../../hooks/useCountdown.js';
import { ActionBar } from './ActionBar.js';
import { ReactionBar } from './ReactionBar.js';
import { ChoiceModal } from './ChoiceModal.js';
import { GameSidePanel } from './GameSidePanel.js';
import {
  CardDetailModal,
  EventBannerModal,
  KnowledgeModal,
  MatchSummaryOverlay,
} from './GameModals.js';

export function GamePage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();

  const publicState = useGameStore((s) => s.publicState);
  const privateState = useGameStore((s) => s.privateState);
  const eventBanner = useGameStore((s) => s.eventBanner);
  const setEventBanner = useGameStore((s) => s.setEventBanner);
  const finishedSummary = useGameStore((s) => s.finishedSummary);
  const recentBanner = useGameStore((s) => s.recentBanner);
  const latestKnowledge = useGameStore((s) => s.latestKnowledge);
  const dismissKnowledge = useGameStore((s) => s.dismissKnowledge);

  const room = useRoomStore((s) => s.room);
  const selfId = useSessionStore((s) => s.playerId);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const messages = useChatStore((s) => s.messages);
  const unreadCount = useChatStore((s) => s.unreadCount);
  const clearUnread = useChatStore((s) => s.clearUnread);
  const pushToast = useToastStore((s) => s.pushToast);

  const [busy, setBusy] = useState(false);
  const [pendingActionType, setPendingActionType] = useState<ActionType | null>(null);
  const [inspectCard, setInspectCard] = useState<CharacterId | null>(null);
  const [showSidePanel, setShowSidePanel] = useState(true);
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false);

  const activeDeadline =
    publicState?.reactionWindow?.deadline ?? publicState?.turnDeadline ?? null;
  const { remainingSeconds, isUrgent } = useCountdown(activeDeadline);

  const selfPlayer = useMemo(
    () => publicState?.players.find((p) => p.id === selfId) ?? null,
    [publicState, selfId],
  );

  const validTargetIds = useMemo(() => {
    if (!publicState || !selfId) return [];
    return publicState.players.filter((p) => p.id !== selfId && !p.eliminated).map((p) => p.id);
  }, [publicState, selfId]);

  const isHost = Boolean(room?.members.find((m) => m.id === selfId)?.isHost);

  const executeAction = async (type: ActionType, target?: PlayerId) => {
    if (!publicState) return;
    setBusy(true);
    const ack = await emitWithAck('game:action', {
      actionId: generateActionId(),
      stateVersion: publicState.stateVersion,
      type,
      ...(target ? { target } : {}),
    });
    setBusy(false);
    setPendingActionType(null);
    if (!ack.ok) {
      pushToast('error', ack.message);
    }
  };

  const handleChallenge = async () => {
    if (!publicState) return;
    setBusy(true);
    const ack = await emitWithAck('game:challenge', {
      actionId: generateActionId(),
      stateVersion: publicState.stateVersion,
    });
    setBusy(false);
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleBlock = async (type: BlockType, claimedCharacter: CharacterId) => {
    if (!publicState) return;
    setBusy(true);
    const ack = await emitWithAck('game:block', {
      actionId: generateActionId(),
      stateVersion: publicState.stateVersion,
      type,
      claimedCharacter,
    });
    setBusy(false);
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handlePass = async () => {
    if (!publicState) return;
    setBusy(true);
    const ack = await emitWithAck('game:pass', {
      actionId: generateActionId(),
      stateVersion: publicState.stateVersion,
    });
    setBusy(false);
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleChooseCards = async (cardIds: string[]) => {
    if (!publicState) return;
    setBusy(true);
    const ack = await emitWithAck('game:choose-card', {
      actionId: generateActionId(),
      stateVersion: publicState.stateVersion,
      cardIds,
    });
    setBusy(false);
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleRematch = async () => {
    setBusy(true);
    const ack = await emitWithAck('game:rematch', {});
    setBusy(false);
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleLeaveToMenu = async () => {
    await emitWithAck('room:leave', {});
    useRoomStore.getState().setRoom(null);
    useGameStore.getState().resetGame();
    useTableFxStore.getState().clearFx();
    useChatStore.getState().clearMessages();
    useSessionStore.getState().clearRoom();
    void navigate('/', { replace: true });
  };

  const handleReturnLobby = () => {
    useGameStore.getState().resetGame();
    useTableFxStore.getState().clearFx();
    const targetCode = room?.code ?? code;
    if (targetCode) {
      void navigate(`/lobby/${targetCode}`, { replace: true });
    } else {
      void navigate('/', { replace: true });
    }
  };

  const handleSendChat = async (text: string) => {
    const ack = await emitWithAck('chat:send', { text });
    if (!ack.ok) pushToast('warning', ack.message);
  };

  if (!publicState || !selfId) {
    return (
      <div className="tavern-wood-bg flex min-h-screen flex-col items-center justify-center p-6 text-center font-ui">
        <div className="tavern-panel max-w-md rounded-2xl p-6">
          <h1 className="font-display text-2xl font-bold text-[#E8B85C]">
            Sincronizando mesa {code}...
          </h1>
          <p className="mt-2 text-sm text-[#EAD7AD]/75">
            Aguardando o estado validado pelo servidor da taverna.
          </p>
          <TavernButton variant="secondary" className="mt-5" onClick={() => void navigate('/')}>
            Voltar ao início
          </TavernButton>
        </div>
      </div>
    );
  }

  const turnPlayerName =
    publicState.players.find((p) => p.id === publicState.turnPlayer)?.nickname ?? '—';
  const activeEventDef = publicState.activeEvent ? TAVERN_EVENTS[publicState.activeEvent] : null;

  return (
    <div className="tavern-wood-bg flex min-h-screen flex-col overflow-x-hidden lg:h-screen lg:max-h-screen lg:overflow-hidden">
      {/* Barra superior compacta da partida */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#805031]/45 bg-[#17110F]/95 px-3 py-2 font-ui text-xs">
        <div className="flex items-center gap-2.5">
          <TavernButton
            size="sm"
            variant="ghost"
            icon={<ArrowLeftIcon size={15} />}
            onClick={() => void handleLeaveToMenu()}
          >
            Sair
          </TavernButton>
          <span className="font-mono font-bold tracking-wider text-[#E8B85C]">
            {publicState.roomCode}
          </span>
          <span className="hidden sm:inline text-[#EAD7AD]/70">•</span>
          <span className="hidden sm:inline text-[#EAD7AD]">
            Rodada <strong className="text-[#E8B85C] tabular-nums">{publicState.round}</strong>
          </span>
          <span className="text-[#EAD7AD]/70">•</span>
          <span className="text-[#EAD7AD]">
            Turno: <strong className="text-[#E8B85C]">{turnPlayerName}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {activeEventDef && (
            <span
              className="hidden md:inline-flex items-center gap-1 rounded-full border border-[#E8B85C]/50 bg-[#38251B] px-2.5 py-1 text-[11px] font-semibold text-[#E8B85C]"
              title={activeEventDef.description}
            >
              <SparkleIcon size={12} />
              {activeEventDef.name}
            </span>
          )}

          {activeDeadline && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-bold tabular-nums ${
                isUrgent ? 'bg-[#873C42] text-[#EAD7AD]' : 'bg-[#2C1D15] text-[#E8B85C]'
              }`}
            >
              <ClockIcon size={13} />
              {remainingSeconds}s
            </span>
          )}

          <TavernButton
            size="sm"
            variant="secondary"
            icon={<ChatIcon size={14} />}
            onClick={() => {
              clearUnread();
              if (window.innerWidth < 1024) {
                setMobilePanelOpen((v) => !v);
              } else {
                setShowSidePanel((v) => !v);
              }
            }}
          >
            <span className="hidden sm:inline">Histórico / Chat</span>
            {unreadCount > 0 && (
              <span className="ml-1 rounded-full bg-[#873C42] px-1.5 text-[10px] font-bold text-[#EAD7AD]">
                {unreadCount}
              </span>
            )}
          </TavernButton>
        </div>
      </header>

      {/* Corpo principal: Mesa PixiJS + Área Local + Painel Lateral recolhível */}
      <div className="flex min-h-0 flex-1 gap-2.5 p-2.5">
        <div className="flex min-h-0 flex-1 flex-col gap-2.5">
          {/* Banner de acontecimento recente */}
          <AnimatePresence mode="wait">
            {recentBanner && (
              <motion.div
                key={recentBanner.id}
                initial={reducedMotion ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-center font-ui text-xs font-medium ${
                  recentBanner.tone === 'danger'
                    ? 'border-[#C4666D]/60 bg-[#421C20]/90 text-[#EAD7AD]'
                    : recentBanner.tone === 'success'
                      ? 'border-[#7CA06E]/60 bg-[#233320]/90 text-[#EAD7AD]'
                      : recentBanner.tone === 'arcane'
                        ? 'border-[#517BA3]/70 bg-[#1B2C3C]/90 text-[#EAD7AD]'
                        : 'border-[#E8B85C]/50 bg-[#322217]/90 text-[#E8B85C]'
                }`}
              >
                {recentBanner.text}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Mesa PixiJS ocupando a maior parte da tela */}
          <div className="relative min-h-[240px] flex-1">
            <TavernTableCanvas
              gameState={publicState}
              selfId={selfId}
              reducedMotion={reducedMotion}
              selectingTarget={Boolean(pendingActionType)}
              validTargetIds={validTargetIds}
              selectedTargetId={null}
              onSelectTarget={(targetId) => {
                if (pendingActionType) {
                  void executeAction(pendingActionType, targetId);
                }
              }}
            />
          </div>

          {/* Janela de Reação (quando ativa) */}
          <AnimatePresence>
            {publicState.reactionWindow && (
              <motion.div
                key={`rw_${publicState.reactionWindow.kind}_${publicState.stateVersion}`}
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0, y: 6 }}
                transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
                className="shrink-0"
              >
                <ReactionBar
                  gameState={publicState}
                  selfId={selfId}
                  busy={busy}
                  onChallenge={() => void handleChallenge()}
                  onBlock={(bt, ch) => void handleBlock(bt, ch)}
                  onPass={() => void handlePass()}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Região Inferior do Jogador Local */}
          {selfPlayer && (
            <section className="shrink-0 space-y-2.5">
              {/* Status local + Mão de cartas secretas */}
              <div className="tavern-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3">
                <div className="flex items-center gap-3 font-ui">
                  <AvatarBadge
                    avatar={selfPlayer.avatar}
                    name={selfPlayer.nickname}
                    size="md"
                    highlight={publicState.turnPlayer === selfPlayer.id}
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-base font-bold text-[#EAD7AD]">
                        {selfPlayer.nickname}
                      </span>
                      {selfPlayer.protectedFromAssassin && (
                        <span className="inline-flex items-center gap-1 rounded bg-[#526A49]/80 px-1.5 py-0.5 text-[10px] font-semibold text-[#EAD7AD]">
                          <ShieldIcon size={11} /> Protegido
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-[#EAD7AD]/80 tabular-nums">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#E8B85C]">
                        <img
                          src="/assets/props/coin.png"
                          alt=""
                          className="pixel-art h-4 w-4 object-contain"
                          draggable={false}
                        />
                        {selfPlayer.coins} moedas
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <img
                          src="/assets/props/luck-token.png"
                          alt=""
                          className={`pixel-art h-4 w-4 object-contain ${selfPlayer.luckToken ? '' : 'opacity-35 grayscale'}`}
                          draggable={false}
                        />
                        Sorte: {selfPlayer.luckToken ? '1 ficha' : '0'}
                      </span>
                      <span>Suspeita: {selfPlayer.suspicion}/100</span>
                      {privateState && privateState.knowledge.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            useGameStore.setState({
                              latestKnowledge: privateState.knowledge.slice(-2),
                            })
                          }
                          className="inline-flex items-center gap-1 text-[#8BB5DC] underline hover:text-[#E8B85C]"
                        >
                          <EyeIcon size={13} /> Ver segredos ({privateState.knowledge.length})
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Cartas secretas da mão */}
                <div
                  aria-label="Mão de cartas secretas"
                  className="flex flex-wrap items-center gap-2"
                >
                  {(privateState?.hand ?? []).map((card) => (
                    <CharacterCard
                      key={card.id}
                      character={card.character}
                      revealed={card.revealed}
                      compact
                      onClick={() => {
                        if (card.character) setInspectCard(card.character);
                      }}
                    />
                  ))}
                </div>
              </div>

              {/* Barra de Ações */}
              <ActionBar
                gameState={publicState}
                selfPlayer={selfPlayer}
                busy={busy}
                pendingActionType={pendingActionType}
                onStartSelectTarget={(type) => setPendingActionType(type)}
                onCancelSelectTarget={() => setPendingActionType(null)}
                onExecuteAction={(type, target) => void executeAction(type, target)}
              />
            </section>
          )}
        </div>

        {/* Painel Lateral Desktop */}
        {showSidePanel && (
          <div className="hidden w-80 shrink-0 lg:block">
            <GameSidePanel
              history={publicState.history}
              messages={messages}
              chatEnabled={room?.settings.chatEnabled ?? true}
              onSendChat={handleSendChat}
              onClose={() => setShowSidePanel(false)}
            />
          </div>
        )}
      </div>

      {/* Painel Lateral Mobile (Drawer) */}
      {mobilePanelOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/70 lg:hidden">
          <div className="h-full w-full max-w-sm p-3">
            <GameSidePanel
              history={publicState.history}
              messages={messages}
              chatEnabled={room?.settings.chatEnabled ?? true}
              onSendChat={handleSendChat}
              onClose={() => setMobilePanelOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Modais interativos */}
      <ChoiceModal
        privateState={privateState}
        busy={busy}
        onConfirm={(ids) => void handleChooseCards(ids)}
      />

      <CardDetailModal character={inspectCard} onClose={() => setInspectCard(null)} />

      <KnowledgeModal
        items={latestKnowledge}
        gameState={publicState}
        onClose={dismissKnowledge}
      />

      <EventBannerModal eventBanner={eventBanner} onClose={() => setEventBanner(null)} />

      {finishedSummary && (
        <MatchSummaryOverlay
          summary={finishedSummary}
          gameState={publicState}
          isHost={isHost}
          busy={busy}
          onRematch={() => void handleRematch()}
          onReturnLobby={handleReturnLobby}
        />
      )}
    </div>
  );
}
