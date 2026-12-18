import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { CHARACTERS, GAME_MODE_DESCRIPTIONS, TAVERN_EVENTS } from '@taverna/game-content';
import { GAME_CONFIG } from '@taverna/config';
import type { ActionType, BlockType, CharacterId, GameMode, PlayerId, PublicPlayer } from '@taverna/shared';
import { TavernTableCanvas } from '../../rendering/TavernTableCanvas.js';
import { AVATAR_META, CharacterCard } from '../../components/AvatarAndCard.js';
import { AnimatedStatValue } from '../../components/AnimatedStatValue.js';
import { TavernButton, TavernDivider } from '../../components/TavernButton.js';
import { TavernModal } from '../../components/TavernModal.js';
import {
  ArrowLeftIcon,
  BoltIcon,
  ChatIcon,
  EyeIcon,
  FlameIcon,
  HelpIcon,
  HistoryIcon,
  HourglassIcon,
  MegaphoneIcon,
  SettingsIcon,
  ShieldIcon,
  SparkleIcon,
  VolumeIcon,
  VolumeMuteIcon,
} from '../../components/Icons.js';
import { OnboardingModal } from '../onboarding/OnboardingModal.js';
import { soundManager } from '../../audio/soundManager.js';
import { emitWithAck } from '../../services/socket.js';
import { generateActionId } from '../../services/storage.js';
import { useGameStore } from '../../stores/useGameStore.js';
import { useRoomStore } from '../../stores/useRoomStore.js';
import { useSessionStore } from '../../stores/useSessionStore.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { useChatStore, type SpeechBubble } from '../../stores/useChatStore.js';
import { useToastStore } from '../../stores/useToastStore.js';
import { useTableFxStore } from '../../animations/tableAnimations.js';
import { useTableShake } from '../../animations/useTableShake.js';
import { useCountdown } from '../../hooks/useCountdown.js';
import { ActionBar } from './ActionBar.js';
import { ReactionBar } from './ReactionBar.js';
import { ChoiceModal } from './ChoiceModal.js';
import { GameSidePanel } from './GameSidePanel.js';
import { CLIENT_ACTION_RULES, getClientActionCost } from './actionRules.js';
import {
  CardDetailModal,
  EventBannerModal,
  KnowledgeModal,
  MatchSummaryOverlay,
} from './GameModals.js';

const QUICK_REACTIONS = [
  { text: 'Duvido!', sfx: 'wood-knock' },
  { text: 'Tô de olho...', sfx: 'wood-knock' },
  { text: 'Blefe puro!', sfx: 'wood-knock' },
  { text: 'Boa jogada!', sfx: 'mug-clink' },
  { text: 'Nem pensar!', sfx: 'wood-knock' },
  { text: 'Confia!', sfx: 'mug-clink' },
] as const;

function SpeechBubbleOverlay({
  bubble,
  reducedMotion,
  placement,
}: {
  bubble: SpeechBubble | null | undefined;
  reducedMotion: boolean;
  placement: 'opponent' | 'self' | 'spectator';
}) {
  const positionClass =
    placement === 'opponent'
      ? 'left-1/2 -top-3 -translate-x-1/2 sm:-top-4'
      : placement === 'self'
        ? 'bottom-full left-0 mb-2'
        : 'bottom-full left-1/2 mb-2 -translate-x-1/2';

  const tailClass =
    placement === 'self'
      ? 'left-5 -bottom-1.5'
      : 'left-1/2 -bottom-1.5 -translate-x-1/2';

  return (
    <AnimatePresence mode="wait">
      {bubble && (
        <motion.div
          key={bubble.id}
          role="status"
          aria-live="polite"
          data-testid={`speech-bubble-${bubble.from}`}
          initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? undefined : { opacity: 0, y: -4, scale: 0.94 }}
          transition={{ duration: reducedMotion ? 0 : 0.18, ease: 'easeOut' }}
          className={`tavern-speech-bubble pointer-events-none absolute z-30 w-max max-w-[164px] sm:max-w-[200px] rounded-xl px-2.5 py-1.5 text-center font-ui text-[11px] sm:text-xs font-semibold leading-snug ${positionClass}`}
        >
          <span className="line-clamp-2 break-words">{bubble.text}</span>
          <span
            aria-hidden="true"
            className={`absolute h-2.5 w-2.5 rotate-45 border-b-2 border-r-2 border-[#B8832E] bg-[#EAD3A1] ${tailClass}`}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function OpponentSeat({
  player,
  isTurn,
  compact,
  archY,
  countdownSeconds,
  isUrgent,
  selectable,
  reducedMotion,
  speechBubble,
  onSelect,
}: {
  player: PublicPlayer;
  isTurn: boolean;
  compact: boolean;
  archY: number;
  countdownSeconds: number | null;
  isUrgent: boolean;
  selectable: boolean;
  reducedMotion: boolean;
  speechBubble?: SpeechBubble | null;
  onSelect?: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = AVATAR_META[player.avatar] ?? {
    label: player.nickname,
    bg: '#4B3123',
    accent: '#E8B85C',
    initials: player.nickname.slice(0, 2).toUpperCase(),
  };

  const activeCardCount = Math.max(0, player.influence);
  const revealedCards = player.revealedCards ?? [];

  const portraitBox = compact
    ? 'h-16 w-16 sm:h-20 sm:w-20 lg:h-24 lg:w-24'
    : 'h-20 w-20 sm:h-28 sm:w-28 lg:h-32 lg:w-32';
  const miniCardSize = compact
    ? 'h-8 w-6 sm:h-10 sm:w-7'
    : 'h-10 w-7 sm:h-13 sm:w-9 lg:h-14 lg:w-10';

  const content = (
    <div
      data-seat-anchor={player.id}
      className={`group relative flex flex-col items-center transition-transform duration-200 ${
        player.eliminated ? 'opacity-50 grayscale-[70%]' : ''
      } ${selectable ? 'cursor-pointer hover:-translate-y-1' : ''}`}
      style={{ ['--arch-y' as string]: `${archY}px` }}
    >
      {/* Retrato grande atrás da borda superior da mesa */}
      <div className="relative flex items-end justify-center">
        <SpeechBubbleOverlay
          bubble={speechBubble}
          reducedMotion={reducedMotion}
          placement="opponent"
        />
        {isTurn && !player.eliminated && (
          <div
            className="pointer-events-none absolute -inset-2 rounded-2xl bg-[#F4D382]/35 blur-md"
            aria-hidden="true"
          />
        )}

        <div
          className={`relative overflow-hidden rounded-2xl border-2 bg-[#23140D] transition-all ${portraitBox} ${
            selectable
              ? 'border-[#F8DF96] ring-2 ring-[#F8DF96]/90 shadow-[0_0_24px_rgba(248,223,150,0.85)] animate-pulse'
              : isTurn && !player.eliminated
                ? 'border-[#F6D884] shadow-[0_0_26px_rgba(244,211,130,0.8)]'
                : 'border-[#B98637]/80 shadow-[0_10px_20px_rgba(0,0,0,0.72)]'
          }`}
        >
          {!imgFailed ? (
            <img
              src={`/assets/avatars/${player.avatar}.png`}
              alt={player.nickname}
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover object-top"
              draggable={false}
            />
          ) : (
            <div
              className="flex h-full w-full items-center justify-center font-display text-xl font-bold"
              style={{ backgroundColor: meta.bg, color: meta.accent }}
            >
              {meta.initials}
            </div>
          )}

          {player.eliminated && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/55">
              <span className="rounded bg-[#6E1E24]/95 px-1.5 py-0.5 font-ui text-[9px] font-bold uppercase tracking-wider text-[#FFF4DC]">
                Fora
              </span>
            </div>
          )}
        </div>

        {/* Badge de ampulheta dourada (12s) quando é o turno dele */}
        {isTurn && !player.eliminated && countdownSeconds !== null && (
          <div
            className={`absolute -right-2 top-1 z-20 inline-flex items-center gap-1 rounded-lg border-2 px-1.5 py-0.5 font-ui text-[11px] font-bold tabular-nums shadow-[0_4px_12px_rgba(0,0,0,0.75)] ${
              isUrgent
                ? 'border-[#F39DA3] bg-[#6E1E24] text-[#FFF4DC]'
                : 'border-[#E6B85C] bg-[#1A0E09]/95 text-[#F8DF96]'
            }`}
          >
            <HourglassIcon size={12} />
            {countdownSeconds}s
          </div>
        )}
      </div>

      {/* Placa medieval escura com borda dourada sobre a borda da mesa */}
      <div
        className={`tavern-nameplate relative z-10 -mt-2.5 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1 ${
          compact ? 'min-w-[96px] sm:min-w-[112px]' : 'min-w-[116px] sm:min-w-[144px]'
        } ${isTurn && !player.eliminated ? 'tavern-nameplate-active' : ''}`}
      >
        <div className="flex min-w-0 items-center gap-1">
          <span
            className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
              player.connected ? 'bg-[#3C8D63]' : 'bg-[#A1262F]'
            }`}
            title={player.connected ? 'Conectado' : 'Desconectado'}
          />
          <span className="truncate font-display text-xs sm:text-sm font-bold text-[#FFF2D4]">
            {player.nickname}
          </span>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 font-ui text-xs sm:text-sm font-bold text-[#F6D884] tabular-nums">
          <img
            src="/assets/props/coin.png"
            alt=""
            className="pixel-art h-3.5 w-3.5 sm:h-4 sm:w-4 object-contain"
            draggable={false}
          />
          <AnimatedStatValue value={player.coins} toneMode="coins" reducedMotion={reducedMotion} />
        </span>
      </div>

      {/* Indicadores discretos de proteção ou suspeita alta */}
      {(player.protectedFromAssassin || player.suspicion >= 40) && !player.eliminated && (
        <div className="mt-0.5 flex items-center gap-1 font-ui text-[9px]">
          {player.protectedFromAssassin && (
            <span className="inline-flex items-center gap-0.5 rounded border border-[#52A378]/60 bg-[#18382A]/90 px-1 py-0.2 text-[#B8ECCE]">
              <ShieldIcon size={9} /> Protegido
            </span>
          )}
          {player.suspicion >= 40 && (
            <span className="rounded border border-[#D48A44]/55 bg-[#2A140C]/90 px-1 text-[#F4C27A] tabular-nums">
              <AnimatedStatValue
                value={player.suspicion}
                prefix="Suspeita "
                toneMode="suspicion"
                reducedMotion={reducedMotion}
              />
            </span>
          )}
        </div>
      )}

      {/* Cartas do adversário apoiadas sobre a madeira da mesa */}
      <div className="mt-1.5 flex items-center justify-center gap-1">
        {Array.from({ length: activeCardCount }).map((_, idx) => (
          <div
            key={`active-${idx}`}
            className={`overflow-hidden rounded-[4px] border border-[#E6B85C] bg-[#3B1016] shadow-[0_4px_10px_rgba(0,0,0,0.75)] ${miniCardSize} ${
              isTurn && !player.eliminated ? 'shadow-[0_0_12px_rgba(244,211,130,0.55)]' : ''
            }`}
          >
            <img
              src="/assets/cards/card-back.png"
              alt="Carta oculta"
              className="h-full w-full object-cover"
              draggable={false}
            />
          </div>
        ))}
        {revealedCards.map((charId, idx) => (
          <div
            key={`rev-${charId}-${idx}`}
            className={`tavern-card-revealed-flip relative overflow-hidden rounded-[4px] border border-[#8E353C] bg-[#1A0C0B] opacity-75 grayscale-[55%] ${miniCardSize}`}
            title={`Carta revelada: ${charId}`}
          >
            <img
              src={`/assets/cards/${charId}.png`}
              alt={`Carta revelada ${charId}`}
              className="h-full w-full object-cover object-top"
              draggable={false}
            />
            <div className="absolute inset-0 bg-[#5C1217]/40" />
          </div>
        ))}
      </div>
    </div>
  );

  if (selectable && onSelect) {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Selecionar ${player.nickname} como alvo`}
        className="focus-visible:outline-2 focus-visible:outline-[#F8DF96] rounded-2xl"
      >
        {content}
      </button>
    );
  }

  return content;
}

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
  const tableShakeClass = useTableShake(reducedMotion);
  const setReducedMotion = useSettingsStore((s) => s.setReducedMotion);
  const musicVolume = useSettingsStore((s) => s.musicVolume);
  const sfxVolume = useSettingsStore((s) => s.sfxVolume);
  const ambientVolume = useSettingsStore((s) => s.ambientVolume);
  const musicMuted = useSettingsStore((s) => s.musicMuted);
  const sfxMuted = useSettingsStore((s) => s.sfxMuted);
  const ambientMuted = useSettingsStore((s) => s.ambientMuted);
  const setMusicVolume = useSettingsStore((s) => s.setMusicVolume);
  const setSfxVolume = useSettingsStore((s) => s.setSfxVolume);
  const setAmbientVolume = useSettingsStore((s) => s.setAmbientVolume);
  const setMusicMuted = useSettingsStore((s) => s.setMusicMuted);
  const setSfxMuted = useSettingsStore((s) => s.setSfxMuted);
  const setAmbientMuted = useSettingsStore((s) => s.setAmbientMuted);

  const messages = useChatStore((s) => s.messages);
  const unreadCount = useChatStore((s) => s.unreadCount);
  const bubblesByPlayer = useChatStore((s) => s.bubblesByPlayer);
  const clearUnread = useChatStore((s) => s.clearUnread);
  const pushToast = useToastStore((s) => s.pushToast);

  const [busy, setBusy] = useState(false);
  const [pendingActionType, setPendingActionType] = useState<ActionType | null>(null);
  const [inspectCard, setInspectCard] = useState<{
    character: CharacterId;
    revealed: boolean;
  } | null>(null);
  const [drawerTab, setDrawerTab] = useState<'chat' | 'historico' | null>(null);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [selfAvatarFailed, setSelfAvatarFailed] = useState(false);
  const reactionsRef = useRef<HTMLDivElement | null>(null);

  const allMuted = musicMuted && sfxMuted && ambientMuted;

  useEffect(() => {
    return () => {
      useTableFxStore.getState().clearFx();
    };
  }, []);

  useEffect(() => {
    if (!reactionsOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (reactionsRef.current && !reactionsRef.current.contains(event.target as Node)) {
        setReactionsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setReactionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [reactionsOpen]);

  const toggleAllAudio = () => {
    const next = !allMuted;
    setMusicMuted(next);
    setSfxMuted(next);
    setAmbientMuted(next);
  };

  const activeDeadline =
    publicState?.reactionWindow?.deadline ?? publicState?.turnDeadline ?? null;
  const { remainingSeconds, isUrgent } = useCountdown(activeDeadline);

  const selfPlayer = useMemo(
    () => publicState?.players.find((p) => p.id === selfId) ?? null,
    [publicState, selfId],
  );

  const opponents = useMemo(() => {
    if (!publicState) return [];
    const ordered = [...publicState.players].sort((a, b) => a.seat - b.seat);
    const selfIndex = selfId ? ordered.findIndex((p) => p.id === selfId) : -1;
    if (selfIndex >= 0) {
      return [...ordered.slice(selfIndex + 1), ...ordered.slice(0, selfIndex)];
    }
    return ordered;
  }, [publicState, selfId]);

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

  const handleReturnLobby = async () => {
    if (room?.status === 'finished') {
      await emitWithAck('room:ready', { ready: isHost });
    }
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

  const handleQuickReaction = async (phrase: string, sfx: 'wood-knock' | 'mug-clink') => {
    setReactionsOpen(false);
    const ack = await emitWithAck('chat:send', { text: phrase });
    if (!ack.ok) {
      pushToast('warning', ack.message);
      return;
    }
    soundManager.playSfx(sfx);
  };

  const openDrawer = (tab: 'chat' | 'historico') => {
    setReactionsOpen(false);
    if (tab === 'chat') clearUnread();
    setDrawerTab((current) => (current === tab ? null : tab));
  };

  if (!publicState || !selfId) {
    return (
      <div className="tavern-wood-bg flex min-h-screen flex-col items-center justify-center p-6 text-center font-ui">
        <div className="tavern-panel max-w-md rounded-2xl p-6">
          <h1 className="font-display text-2xl font-bold text-[#F4D382]">
            Sincronizando mesa {code}...
          </h1>
          <p className="mt-2 text-sm text-[#F3E2BC]/80">
            Aguardando o estado validado pelo servidor da taverna.
          </p>
          <TavernButton variant="secondary" className="mt-5" onClick={() => void navigate('/')}>
            Voltar ao início
          </TavernButton>
        </div>
      </div>
    );
  }

  const isSpectator = !selfPlayer;
  const activeMode: GameMode = room?.settings.mode ?? 'classico';
  const activeModeDesc = GAME_MODE_DESCRIPTIONS[activeMode];
  const ActiveModeIcon =
    activeMode === 'relampago' ? BoltIcon : activeMode === 'caos' ? FlameIcon : ShieldIcon;
  const chatEnabled = room?.settings.chatEnabled ?? true;
  const selfBubble = selfId ? bubblesByPlayer[selfId] : null;
  const turnPlayerName =
    publicState.players.find((p) => p.id === publicState.turnPlayer)?.nickname ?? '—';
  const activeEventDef = publicState.activeEvent ? TAVERN_EVENTS[publicState.activeEvent] : null;
  const isMyActionTurn =
    Boolean(selfPlayer) &&
    publicState.phase === 'action_declaration' &&
    publicState.turnPlayer === selfId &&
    !selfPlayer?.eliminated;
  const compactOpponents = opponents.length >= 6;
  const handCards = privateState?.hand ?? [];
  const mustHireMercenary = Boolean(
    selfPlayer && selfPlayer.coins >= GAME_CONFIG.mercenaryMandatoryCoins,
  );
  const recentHistory = publicState.history.slice(-3);

  const inspectPlayInfo = (() => {
    if (!inspectCard || inspectCard.revealed || !isMyActionTurn || mustHireMercenary || !selfPlayer) {
      return null;
    }
    const actionType = CHARACTERS[inspectCard.character].actionType;
    const cost = getClientActionCost(actionType, publicState.activeEvent);
    const canAfford = selfPlayer.coins >= cost;
    return {
      actionType,
      canPlayNow: canAfford,
      playDisabledReason: canAfford ? undefined : `Requer ${cost} moedas`,
    };
  })();

  return (
    <div
      className={`tavern-scene-bg relative flex min-h-screen flex-col justify-between overflow-x-hidden lg:h-screen lg:max-h-screen lg:overflow-hidden ${tableShakeClass}`}
    >
      {/* Vinheta sutil nas extremidades para realçar HUD sem esconder a taverna */}
      <div
        className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(12,6,4,0.48)_100%)]"
        aria-hidden="true"
      />

      {/* Camada PixiJS transparente para brasas e animações de jogo */}
      <TavernTableCanvas
        gameState={publicState}
        selfId={selfId}
        reducedMotion={reducedMotion}
      />

      {/* Canto Superior Esquerdo: Brasão + Pílula discreta sala/rodada + Voltar */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 sm:left-4 sm:top-3 z-30 flex flex-col items-start gap-1.5">
        <div className="pointer-events-auto flex items-center gap-2">
          <img
            src="/assets/logo-taverna.png"
            alt="A Taverna"
            className="h-12 sm:h-16 lg:h-[72px] w-auto drop-shadow-[0_5px_14px_rgba(0,0,0,0.85)]"
            draggable={false}
          />
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleLeaveToMenu()}
            aria-label="Sair da partida"
            title="Voltar ao menu inicial"
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#C6923D]/60 bg-[#180C08]/88 px-2 font-ui text-[11px] font-medium text-[#F3E2BC]/90 shadow hover:border-[#F4D382] hover:text-[#F4D382]"
          >
            <ArrowLeftIcon size={12} />
            <span className="hidden sm:inline">Sair</span>
          </button>

          <span className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[#C6923D]/55 bg-[#180C08]/88 px-2.5 font-ui text-[11px] text-[#F3E2BC]/90 shadow tabular-nums">
            <strong className="font-mono tracking-wider text-[#F4D382]">
              {publicState.roomCode}
            </strong>
            <span className="text-[#C6923D]">·</span>
            <span>Rodada {publicState.round}</span>
            <span className="text-[#C6923D]">·</span>
            <span
              data-testid="game-mode-badge"
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                activeMode === 'caos'
                  ? 'bg-[#6E1E24]/85 text-[#FFD8DB]'
                  : activeMode === 'relampago'
                    ? 'bg-[#6B4614]/85 text-[#FCE39E]'
                    : 'bg-[#38251B]/90 text-[#EAD7AD]'
              }`}
              title={activeModeDesc.description}
            >
              <ActiveModeIcon size={10} />
              {activeModeDesc.name}
            </span>
          </span>

          {activeEventDef && (
            <span
              className="hidden md:inline-flex h-7 items-center gap-1 rounded-lg border border-[#E8B85C]/70 bg-[#3B2111]/92 px-2.5 font-ui text-[11px] font-semibold text-[#F8DF96] shadow"
              title={activeEventDef.description}
            >
              <SparkleIcon size={12} />
              {activeEventDef.name}
            </span>
          )}
        </div>
      </div>

      {/* Canto Superior Direito: Botões quadrados ornamentados Ajuda, Áudio e Configurações */}
      <div className="absolute right-2.5 top-2.5 sm:right-4 sm:top-3 z-30 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOnboardingOpen(true)}
          aria-label="Guia rápido de como jogar"
          title="Guia rápido"
          className="tavern-icon-btn flex h-11 w-11 items-center justify-center rounded-xl"
        >
          <HelpIcon size={20} />
        </button>

        <button
          type="button"
          onClick={toggleAllAudio}
          aria-label={allMuted ? 'Ativar áudio' : 'Silenciar áudio'}
          title={allMuted ? 'Ativar áudio' : 'Silenciar áudio'}
          className="tavern-icon-btn flex h-11 w-11 items-center justify-center rounded-xl"
        >
          {allMuted ? <VolumeMuteIcon size={20} /> : <VolumeIcon size={20} />}
        </button>

        <button
          type="button"
          onClick={() => setQuickSettingsOpen(true)}
          aria-label="Configurações rápidas"
          title="Configurações"
          className="tavern-icon-btn flex h-11 w-11 items-center justify-center rounded-xl"
        >
          <SettingsIcon size={20} />
        </button>
      </div>

      {/* Faixa Superior: Adversários sentados ATRÁS da borda superior da mesa */}
      <section
        aria-label="Adversários na mesa"
        className="relative z-20 mx-auto flex w-full max-w-6xl shrink-0 flex-wrap items-start justify-center gap-x-3 gap-y-2 sm:gap-5 lg:gap-8 px-3 pt-24 sm:pt-6 lg:pt-6"
      >
        {opponents.map((opp, idx) => {
          const isTurn = publicState.turnPlayer === opp.id;
          const mid = (opponents.length - 1) / 2;
          const dist = opponents.length <= 2 ? 0 : Math.abs(idx - mid) / Math.max(1, mid);
          const archY = Math.round(dist * (compactOpponents ? 12 : 16));
          const selectable = Boolean(pendingActionType) && validTargetIds.includes(opp.id);

          return (
            <div key={opp.id} className="sm:translate-y-[var(--seat-arch)]" style={{ ['--seat-arch' as string]: `${archY}px` }}>
              <OpponentSeat
                player={opp}
                isTurn={isTurn}
                compact={compactOpponents}
                archY={0}
                countdownSeconds={isTurn && activeDeadline ? remainingSeconds : null}
                isUrgent={isUrgent}
                selectable={selectable}
                reducedMotion={reducedMotion}
                speechBubble={bubblesByPlayer[opp.id]}
                onSelect={() => {
                  if (pendingActionType) {
                    void executeAction(pendingActionType, opp.id);
                  }
                }}
              />
            </div>
          );
        })}
      </section>

      {/* Centro da Mesa: Foco Dramático da Jogada */}
      <main
        data-seat-anchor="center"
        className="relative z-20 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-3 py-3 sm:py-2"
      >
        {/* Banner discreto de acontecimento recente */}
        <AnimatePresence mode="wait">
          {recentBanner && (
            <motion.div
              key={recentBanner.id}
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
              className={`mb-2 max-w-xl rounded-full border px-4 py-1 text-center font-ui text-xs font-semibold shadow-lg ${
                recentBanner.tone === 'danger'
                  ? 'border-[#DF7B82]/70 bg-[#53151A]/92 text-[#FFF1D4]'
                  : recentBanner.tone === 'success'
                    ? 'border-[#73BE97]/70 bg-[#173B2C]/92 text-[#FFF1D4]'
                    : recentBanner.tone === 'arcane'
                      ? 'border-[#7AB0DF]/75 bg-[#173149]/92 text-[#FFF1D4]'
                      : 'border-[#E6B85C]/75 bg-[#2A170D]/92 text-[#F8DF96]'
              }`}
            >
              {recentBanner.text}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Janela de Reação (Desafio / Bloqueio / Passar) */}
        <AnimatePresence mode="wait">
          {publicState.reactionWindow ? (
            <motion.div
              key={`rw_${publicState.reactionWindow.kind}_${publicState.stateVersion}`}
              initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97 }}
              transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
              className="w-full"
            >
              <ReactionBar
                gameState={publicState}
                selfId={selfId}
                hand={handCards}
                busy={busy}
                onChallenge={() => void handleChallenge()}
                onBlock={(bt, ch) => void handleBlock(bt, ch)}
                onPass={() => void handlePass()}
              />
            </motion.div>
          ) : selfPlayer && (isMyActionTurn || pendingActionType) ? (
            <motion.div
              key="action-bar-active"
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: 6 }}
              transition={{ duration: reducedMotion ? 0 : 0.18, ease: 'easeOut' }}
              className="w-full"
            >
              <ActionBar
                gameState={publicState}
                selfPlayer={selfPlayer}
                hand={handCards}
                busy={busy}
                pendingActionType={pendingActionType}
                onStartSelectTarget={(type) => setPendingActionType(type)}
                onCancelSelectTarget={() => setPendingActionType(null)}
                onExecuteAction={(type, target) => void executeAction(type, target)}
              />
            </motion.div>
          ) : (
            <motion.div
              key={`turn-idle-${publicState.turnPlayer}-${selfPlayer?.eliminated ? 'elim' : 'alive'}`}
              initial={reducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
              className="flex flex-col items-center text-center"
            >
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FFF5DC] tavern-title-shadow">
                {selfPlayer?.eliminated
                  ? 'Assistindo à mesa'
                  : `Turno de ${turnPlayerName}`}
              </h2>
              <TavernDivider className="my-2" />
              <p className="font-display text-sm sm:text-base text-[#F6E4BE]/90 tavern-title-shadow">
                {isSpectator
                  ? 'Assistindo ao vivo como espectador...'
                  : selfPlayer?.eliminated
                    ? 'Você foi eliminado e acompanha o desfecho da partida.'
                    : 'Aguardando a próxima jogada...'}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Parte Inferior: Jogador Local (Esquerda), 3 Cartas em Leque (Centro), Chat/Histórico (Direita) */}
      <footer className="relative z-20 flex w-full shrink-0 flex-col items-center justify-between gap-3 px-3 pb-3 pt-1 sm:flex-row sm:items-end sm:px-4 lg:px-5 lg:pb-3.5">
        {/* Canto Inferior Esquerdo: Retrato com moldura dourada + Placa Nome/Moedas/Sorte/Suspeita */}
        {selfPlayer ? (
          <div className="relative flex items-end gap-0 self-start sm:self-end">
            <SpeechBubbleOverlay
              bubble={selfBubble}
              reducedMotion={reducedMotion}
              placement="self"
            />
            <div
              className={`tavern-portrait-frame relative z-10 h-16 w-16 sm:h-[78px] sm:w-[78px] shrink-0 overflow-hidden rounded-xl bg-[#25150D] ${
                isMyActionTurn ? 'ring-2 ring-[#F8DF96] shadow-[0_0_22px_rgba(244,211,130,0.75)]' : ''
              }`}
            >
              {!selfAvatarFailed ? (
                <img
                  src={`/assets/avatars/${selfPlayer.avatar}.png`}
                  alt={selfPlayer.nickname}
                  onError={() => setSelfAvatarFailed(true)}
                  className="h-full w-full object-cover object-top"
                  draggable={false}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-[#F4D382]">
                  {selfPlayer.nickname.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>

            <div className="tavern-nameplate -ml-1.5 flex min-w-[144px] sm:min-w-[168px] flex-col rounded-r-xl rounded-tl-md px-3 py-1.5 pl-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-[#C6923D]/40 pb-1">
                <span className="truncate font-display text-sm sm:text-base font-bold text-[#FFF3D8]">
                  {selfPlayer.nickname}
                </span>
                {selfPlayer.protectedFromAssassin && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded bg-[#1D4B3B] px-1.5 py-0.5 font-ui text-[9px] font-semibold text-[#C6F2DB]"
                    title="Protegido contra Assassina"
                  >
                    <ShieldIcon size={10} />
                  </span>
                )}
              </div>

              <div className="mt-1 flex items-center justify-between gap-3 font-ui text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-bold text-[#F6D884]">
                  <img
                    src="/assets/props/coin.png"
                    alt=""
                    className="pixel-art h-4 w-4 sm:h-5 sm:w-5 object-contain"
                    draggable={false}
                  />
                  <AnimatedStatValue
                    value={selfPlayer.coins}
                    toneMode="coins"
                    reducedMotion={reducedMotion}
                  />
                </span>

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#F3E2BC]/85">
                  <span
                    className="inline-flex items-center gap-1"
                    title={
                      selfPlayer.luckToken
                        ? 'Ficha de sorte disponível (use em Apostar a sorte)'
                        : 'Ficha de sorte já utilizada'
                    }
                  >
                    <img
                      src="/assets/props/luck-token.png"
                      alt=""
                      className={`pixel-art h-3.5 w-3.5 object-contain ${
                        selfPlayer.luckToken ? '' : 'opacity-30 grayscale'
                      }`}
                      draggable={false}
                    />
                    <span>Sorte: {selfPlayer.luckToken ? '1' : '0'}</span>
                  </span>

                  {selfPlayer.suspicion > 0 && (
                    <span
                      className="rounded border border-[#D48A44]/65 bg-[#3B1B10]/95 px-1.5 py-0.5 text-[10px] font-semibold text-[#F8C97E]"
                      title={`Nível de suspeita: ${selfPlayer.suspicion}/100`}
                    >
                      <AnimatedStatValue
                        value={selfPlayer.suspicion}
                        prefix="Suspeita "
                        toneMode="suspicion"
                        reducedMotion={reducedMotion}
                      />
                    </span>
                  )}
                </div>
              </div>

              {privateState && privateState.knowledge.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    useGameStore.setState({
                      latestKnowledge: privateState.knowledge.slice(-2),
                    })
                  }
                  className="mt-1 inline-flex items-center gap-1 self-start font-ui text-[10px] font-semibold text-[#8BB5DC] underline hover:text-[#F4D382]"
                >
                  <EyeIcon size={11} /> Ver segredos ({privateState.knowledge.length})
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="w-12" />
        )}

        {/* Centro Inferior: 3 Cartas Secretas em Leque ou Faixa de Modo Espectador */}
        {isSpectator ? (
          <div
            data-testid="spectator-banner"
            role="status"
            className="relative flex max-w-xl items-center gap-2.5 rounded-2xl border border-[#517BA3]/75 bg-[#152230]/92 px-4 py-3 text-left font-ui text-xs sm:text-sm text-[#DCEBFA] shadow-[0_10px_24px_rgba(0,0,0,0.65)]"
          >
            <SpeechBubbleOverlay
              bubble={selfBubble}
              reducedMotion={reducedMotion}
              placement="spectator"
            />
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#7AB0DF]/55 bg-[#1E354D] text-[#A8D1F5]">
              <EyeIcon size={17} />
            </span>
            <p className="leading-snug">
              <strong className="font-semibold text-[#F4D382]">Modo Espectador</strong> — assistindo
              ao vivo. Você entrará automaticamente na próxima partida!
            </p>
          </div>
        ) : (
          <div
            data-seat-anchor={selfPlayer?.id ?? 'self'}
            aria-label="Mão de cartas secretas"
            className="flex items-end justify-center gap-1 sm:gap-2 pb-0.5"
          >
            {handCards.map((card, idx) => {
              const fanAngles = handCards.length === 3 ? [-5, 0, 5] : handCards.length === 2 ? [-4, 4] : [0];
              const angle = fanAngles[idx] ?? 0;
              const liftY = handCards.length === 3 && idx === 1 ? -6 : 0;

              return (
                <motion.div
                  key={card.id}
                  initial={
                    reducedMotion
                      ? false
                      : { opacity: 0, y: 28, rotate: 0, scale: 0.9 }
                  }
                  animate={{
                    opacity: 1,
                    y: liftY,
                    rotate: angle,
                    scale: 1,
                  }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.34,
                    delay: reducedMotion ? 0 : idx * 0.08,
                    ease: 'easeOut',
                  }}
                  whileHover={reducedMotion || card.revealed ? undefined : { scale: 1.04, zIndex: 30 }}
                  className="relative"
                >
                  <CharacterCard
                    character={card.character}
                    revealed={card.revealed}
                    handMode
                    playable={Boolean(
                      isMyActionTurn &&
                        !mustHireMercenary &&
                        !card.revealed &&
                        card.character &&
                        selfPlayer &&
                        selfPlayer.coins >=
                          getClientActionCost(
                            CHARACTERS[card.character].actionType,
                            publicState.activeEvent,
                          ),
                    )}
                    onClick={() => {
                      if (card.character) {
                        setInspectCard({ character: card.character, revealed: card.revealed });
                      }
                    }}
                  />
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Canto Inferior Direito: Mini-feed das últimas 3 jogadas + Chat e Histórico */}
        <div className="flex w-full sm:w-auto flex-col items-stretch sm:items-end gap-2 self-end">
          <button
            type="button"
            onClick={() => openDrawer('historico')}
            aria-label="Últimas jogadas — clique para abrir histórico completo"
            title="Abrir histórico completo de jogadas"
            className="w-full sm:w-60 lg:w-64 rounded-xl border border-[#C6923D]/45 bg-[#160B07]/76 px-2.5 py-1.5 text-left font-ui shadow-[0_6px_16px_rgba(0,0,0,0.55)] backdrop-blur-[2px] transition-colors hover:border-[#F4D382]/80 hover:bg-[#1E100A]/88"
          >
            <div className="mb-1 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#F4D382]/90">
              <span className="inline-flex items-center gap-1">
                <HistoryIcon size={11} />
                Últimas jogadas
              </span>
              <span className="text-[9px] font-normal normal-case text-[#EAD7AD]/65">
                Ver tudo
              </span>
            </div>
            {recentHistory.length === 0 ? (
              <p className="truncate text-[11px] text-[#EAD7AD]/65">
                Aguardando a primeira jogada...
              </p>
            ) : (
              <ul className="space-y-0.5">
                {recentHistory.map((entry) => (
                  <li
                    key={entry.seq}
                    className="truncate text-[11px] leading-snug text-[#F3E2BC]/88"
                  >
                    <span className="mr-1 font-mono text-[9px] text-[#E8B85C]/70 tabular-nums">
                      #{entry.seq}
                    </span>
                    {entry.text}
                  </li>
                ))}
              </ul>
            )}
          </button>

          <div ref={reactionsRef} className="relative flex items-center justify-end gap-2.5">
            <AnimatePresence>
              {reactionsOpen && (
                <motion.div
                  role="menu"
                  aria-label="Provocações rápidas"
                  initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: reducedMotion ? 0 : 0.16, ease: 'easeOut' }}
                  className="tavern-panel absolute bottom-full right-0 z-40 mb-2 w-64 rounded-2xl p-2.5 font-ui"
                >
                  <div className="mb-2 flex items-center justify-between border-b border-[#C6923D]/35 pb-1.5 text-[11px] font-semibold text-[#F4D382]">
                    <span>Reações rápidas</span>
                    <span className="text-[10px] font-normal text-[#EAD7AD]/65">1 clique</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUICK_REACTIONS.map((reaction) => (
                      <button
                        key={reaction.text}
                        type="button"
                        role="menuitem"
                        onClick={() => void handleQuickReaction(reaction.text, reaction.sfx)}
                        className="min-h-[40px] rounded-xl border border-[#C6923D]/55 bg-[#24140D]/92 px-2.5 py-1.5 text-center text-xs font-semibold text-[#FFF2D4] transition-colors hover:border-[#F8DF96] hover:bg-[#3A2115] hover:text-[#F8DF96]"
                      >
                        {reaction.text}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="button"
              disabled={!chatEnabled}
              onClick={() => {
                setDrawerTab(null);
                setReactionsOpen((open) => !open);
              }}
              aria-label="Reações rápidas"
              aria-expanded={reactionsOpen}
              aria-haspopup="menu"
              title={chatEnabled ? 'Reações rápidas' : 'Chat desativado nesta sala'}
              className={`tavern-icon-btn flex h-12 w-12 items-center justify-center rounded-xl disabled:opacity-45 ${
                reactionsOpen ? 'ring-2 ring-[#F8DF96]' : ''
              }`}
            >
              <MegaphoneIcon size={21} />
            </button>

            <button
              type="button"
              onClick={() => openDrawer('chat')}
              aria-label="Abrir chat da mesa"
              title="Chat da mesa"
              className={`tavern-icon-btn relative flex h-12 w-12 items-center justify-center rounded-xl ${
                drawerTab === 'chat' ? 'ring-2 ring-[#F8DF96]' : ''
              }`}
            >
              <ChatIcon size={21} />
              {unreadCount > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border border-[#F8DF96] bg-[#8E1F27] px-1 font-ui text-[10px] font-bold text-[#FFF4DC] tabular-nums shadow">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => openDrawer('historico')}
              aria-label="Abrir histórico de jogadas"
              title="Histórico de jogadas"
              className={`tavern-icon-btn flex h-12 w-12 items-center justify-center rounded-xl ${
                drawerTab === 'historico' ? 'ring-2 ring-[#F8DF96]' : ''
              }`}
            >
              <HistoryIcon size={21} />
            </button>
          </div>
        </div>
      </footer>

      {/* Drawer flutuante de Chat / Histórico (aberto apenas quando clicado) */}
      <AnimatePresence>
        {drawerTab && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, x: 24 }}
            transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
            className="fixed bottom-16 right-3 top-16 z-40 w-[calc(100vw-24px)] max-w-sm sm:bottom-20 sm:right-4"
          >
            <GameSidePanel
              history={publicState.history}
              messages={messages}
              chatEnabled={room?.settings.chatEnabled ?? true}
              initialTab={drawerTab}
              onSendChat={handleSendChat}
              onClose={() => setDrawerTab(null)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal rápido de Configurações durante a partida */}
      <TavernModal
        open={quickSettingsOpen}
        onClose={() => setQuickSettingsOpen(false)}
        title="Configurações rápidas"
        subtitle="Ajuste áudio e animações sem sair da mesa."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4 font-ui text-sm">
          {[
            {
              id: 'quick-music',
              label: 'Música da taverna',
              value: musicVolume,
              muted: musicMuted,
              onChange: setMusicVolume,
              onMute: () => setMusicMuted(!musicMuted),
            },
            {
              id: 'quick-sfx',
              label: 'Efeitos sonoros',
              value: sfxVolume,
              muted: sfxMuted,
              onChange: setSfxVolume,
              onMute: () => setSfxMuted(!sfxMuted),
            },
            {
              id: 'quick-ambient',
              label: 'Ambiente da taverna',
              value: ambientVolume,
              muted: ambientMuted,
              onChange: setAmbientVolume,
              onMute: () => setAmbientMuted(!ambientMuted),
            },
          ].map((ctrl) => (
            <div key={ctrl.id} className="rounded-xl border border-[#C6923D]/35 bg-[#140B07]/60 p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor={ctrl.id} className="font-medium text-[#F3E2BC]">
                  {ctrl.label}
                </label>
                <button
                  type="button"
                  onClick={ctrl.onMute}
                  className="rounded border border-[#C6923D]/55 px-2 py-0.5 text-[11px] font-semibold text-[#F4D382]"
                >
                  {ctrl.muted ? 'Mudo' : `${Math.round(ctrl.value * 100)}%`}
                </button>
              </div>
              <input
                id={ctrl.id}
                type="range"
                min={0}
                max={100}
                value={ctrl.muted ? 0 : Math.round(ctrl.value * 100)}
                onChange={(e) => ctrl.onChange(Number(e.target.value) / 100)}
                className="mt-2 w-full accent-[#E8B85C]"
              />
            </div>
          ))}

          <label className="flex items-center justify-between rounded-xl border border-[#C6923D]/35 bg-[#140B07]/60 px-3.5 py-3 text-xs">
            <span>Reduzir movimentos e animações</span>
            <input
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              className="h-4 w-4 accent-[#E8B85C]"
            />
          </label>

          <div className="flex justify-end">
            <TavernButton variant="primary" size="sm" onClick={() => setQuickSettingsOpen(false)}>
              Fechar
            </TavernButton>
          </div>
        </div>
      </TavernModal>

      {/* Modais interativos da partida */}
      <ChoiceModal
        privateState={privateState}
        busy={busy}
        onConfirm={(ids) => void handleChooseCards(ids)}
      />

      <CardDetailModal
        character={inspectCard?.character ?? null}
        canPlayNow={inspectPlayInfo?.canPlayNow}
        playDisabledReason={inspectPlayInfo?.playDisabledReason}
        busy={busy}
        onPlayAbility={
          inspectPlayInfo
            ? () => {
                const rule = CLIENT_ACTION_RULES[inspectPlayInfo.actionType];
                setInspectCard(null);
                if (rule.requiresTarget) {
                  setPendingActionType(inspectPlayInfo.actionType);
                } else {
                  void executeAction(inspectPlayInfo.actionType);
                }
              }
            : undefined
        }
        onClose={() => setInspectCard(null)}
      />

      <KnowledgeModal
        items={latestKnowledge}
        gameState={publicState}
        onClose={dismissKnowledge}
      />

      <EventBannerModal eventBanner={eventBanner} onClose={() => setEventBanner(null)} />

      <OnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        inGame
      />

      {finishedSummary && (
        <MatchSummaryOverlay
          summary={finishedSummary}
          gameState={publicState}
          isHost={isHost}
          busy={busy}
          onRematch={() => void handleRematch()}
          onReturnLobby={() => void handleReturnLobby()}
        />
      )}
    </div>
  );
}
