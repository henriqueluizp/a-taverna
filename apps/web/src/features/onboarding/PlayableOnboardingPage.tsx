import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { BASIC_ACTIONS, CHARACTERS } from '@taverna/game-content';
import type { ActionType, CharacterId } from '@taverna/shared';
import {
  AVATAR_META,
  CharacterCard,
  CharacterEmblem,
} from '../../components/AvatarAndCard.js';
import { AnimatedStatValue } from '../../components/AnimatedStatValue.js';
import { TavernTableCanvas, type SeatRefItem } from '../../rendering/TavernTableCanvas.js';
import { useTableFxStore } from '../../animations/tableAnimations.js';
import { useTableShake } from '../../animations/useTableShake.js';
import { TavernButton, TavernDivider } from '../../components/TavernButton.js';
import { TavernModal } from '../../components/TavernModal.js';
import {
  ArrowLeftIcon,
  BotIcon,
  CheckIcon,
  CoinIcon,
  CrossedSwordsIcon,
  CrownIcon,
  EyeIcon,
  HistoryIcon,
  ShieldIcon,
  SparkleIcon,
  SwordIcon,
  VolumeIcon,
  VolumeMuteIcon,
} from '../../components/Icons.js';
import { CardDetailModal } from '../game/GameModals.js';
import { CLIENT_ACTION_RULES, getClientActionCost } from '../game/actionRules.js';
import { soundManager } from '../../audio/soundManager.js';
import { emitWithAck } from '../../services/socket.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { useSessionStore } from '../../stores/useSessionStore.js';
import { useToastStore } from '../../stores/useToastStore.js';
import {
  INITIAL_PLAYER_HAND,
  LEARNED_MECHANICS_SUMMARY,
  MORGANA_SECRET_CARDS,
  TOTAL_TUTORIAL_STEPS,
  TUTORIAL_STEPS,
  type TutorialOpponentId,
  type TutorialOpponentState,
  type TutorialStepNumber,
} from './playableOnboardingScript.js';

const TUTORIAL_SELF_ID = 'tutorial_self';
const TUTORIAL_SEATS: SeatRefItem[] = [
  { id: TUTORIAL_SELF_ID, seat: 0 },
  { id: 'bot_boris', seat: 1 },
  { id: 'bot_morgana', seat: 2 },
];

function TutorialOpponentSeat({
  opponent,
  selectable,
  highlighted,
  reducedMotion,
  onSelect,
}: {
  opponent: TutorialOpponentState;
  selectable: boolean;
  highlighted: boolean;
  reducedMotion: boolean;
  onSelect?: () => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = AVATAR_META[opponent.avatar] ?? {
    label: opponent.nickname,
    bg: '#4B3123',
    accent: '#E8B85C',
    initials: opponent.nickname.slice(0, 2).toUpperCase(),
  };

  const content = (
    <div
      data-seat-anchor={opponent.id}
      className={`group relative flex flex-col items-center transition-transform duration-200 ${
        opponent.eliminated ? 'opacity-50 grayscale-[70%]' : ''
      } ${selectable ? 'cursor-pointer hover:-translate-y-1' : ''}`}
    >
      {/* Retrato atrás da borda superior da mesa */}
      <div className="relative flex items-end justify-center">
        {opponent.isTurn && !opponent.eliminated && (
          <div
            className="pointer-events-none absolute -inset-2 rounded-2xl bg-[#F4D382]/30 blur-md"
            aria-hidden="true"
          />
        )}

        <div
          className={`relative h-18 w-18 sm:h-22 sm:w-22 overflow-hidden rounded-2xl border-2 bg-[#23140D] transition-all ${
            highlighted
              ? 'tavern-spotlight border-[#FFF0B8]'
              : opponent.isTurn && !opponent.eliminated
                ? 'border-[#F6D884] shadow-[0_0_24px_rgba(244,211,130,0.75)]'
                : 'border-[#B98637]/80 shadow-[0_8px_18px_rgba(0,0,0,0.72)]'
          }`}
        >
          {!imgFailed ? (
            <img
              src={`/assets/avatars/${opponent.avatar}.png`}
              alt={opponent.nickname}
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

          {opponent.eliminated && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60">
              <span className="rounded bg-[#6E1E24]/95 px-2 py-0.5 font-ui text-[10px] font-bold uppercase tracking-wider text-[#FFF4DC]">
                Fora
              </span>
            </div>
          )}
        </div>

        {highlighted && !opponent.eliminated && (
          <span className="absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#FFF0B8] bg-[#6E1E24] px-2 py-0.5 font-ui text-[10px] font-bold uppercase tracking-wider text-[#FFF4DC] shadow-md">
            Clique aqui
          </span>
        )}
      </div>

      {/* Placa medieval escura com borda dourada */}
      <div
        className={`tavern-nameplate relative z-10 -mt-2 flex min-w-[116px] sm:min-w-[144px] items-center justify-between gap-2 rounded-lg px-2.5 py-1 ${
          opponent.isTurn && !opponent.eliminated ? 'tavern-nameplate-active' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
              opponent.eliminated ? 'bg-[#A1262F]' : 'bg-[#3C8D63]'
            }`}
          />
          <span className="truncate font-display text-xs sm:text-sm font-bold text-[#FFF2D4]">
            {opponent.nickname}
          </span>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1 font-ui text-xs sm:text-sm font-bold text-[#F6D884] tabular-nums">
          <img
            src="/assets/props/coin.png"
            alt=""
            className="pixel-art h-3.5 w-3.5 sm:h-4 sm:w-4 object-contain"
            draggable={false}
          />
          <AnimatedStatValue value={opponent.coins} toneMode="coins" reducedMotion={reducedMotion} />
        </span>
      </div>

      {/* Suspeita */}
      {!opponent.eliminated && (
        <div className="mt-0.5 flex items-center gap-1 font-ui text-[10px]">
          <span
            className={`rounded border px-1.5 py-0.2 tabular-nums ${
              opponent.suspicion >= 60
                ? 'border-[#DF7B82]/75 bg-[#53151A]/92 font-semibold text-[#FFD7DA]'
                : 'border-[#C6923D]/45 bg-[#1B0F0A]/90 text-[#F3E2BC]/80'
            }`}
          >
            <AnimatedStatValue
              value={opponent.suspicion}
              prefix="Suspeita: "
              toneMode="suspicion"
              reducedMotion={reducedMotion}
            />
          </span>
        </div>
      )}

      {/* Cartas apoiadas na mesa */}
      <div className="mt-1 flex items-center justify-center gap-1">
        {Array.from({ length: opponent.activeCards }).map((_, idx) => (
          <div
            key={`active-${idx}`}
            className={`h-9 w-6 sm:h-11 sm:w-8 overflow-hidden rounded-[4px] border border-[#E6B85C] bg-[#3B1016] shadow-[0_4px_10px_rgba(0,0,0,0.75)] ${
              opponent.isTurn && !opponent.eliminated
                ? 'shadow-[0_0_12px_rgba(244,211,130,0.55)]'
                : ''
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
        {opponent.revealedCards.map((charId, idx) => (
          <div
            key={`rev-${charId}-${idx}`}
            className="tavern-card-revealed-flip relative h-9 w-6 sm:h-11 sm:w-8 overflow-hidden rounded-[4px] border border-[#8E353C] bg-[#1A0C0B] opacity-80 grayscale-[45%]"
            title={`Carta revelada: ${CHARACTERS[charId].title}`}
          >
            <img
              src={`/assets/cards/${charId}.png`}
              alt={`Carta revelada ${CHARACTERS[charId].title}`}
              className="h-full w-full object-cover object-top"
              draggable={false}
            />
            <div className="absolute inset-0 bg-[#5C1217]/38" />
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
        aria-label={`Selecionar ${opponent.nickname} como alvo`}
        className="rounded-2xl focus-visible:outline-2 focus-visible:outline-[#F8DF96]"
      >
        {content}
      </button>
    );
  }

  return content;
}

export function PlayableOnboardingPage() {
  const navigate = useNavigate();

  const nickname = useSettingsStore((s) => s.nickname) || 'Aventureiro';
  const avatar = useSettingsStore((s) => s.avatar) || 'aventureiro';
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const tableShakeClass = useTableShake(reducedMotion);
  const musicMuted = useSettingsStore((s) => s.musicMuted);
  const sfxMuted = useSettingsStore((s) => s.sfxMuted);
  const ambientMuted = useSettingsStore((s) => s.ambientMuted);
  const setMusicMuted = useSettingsStore((s) => s.setMusicMuted);
  const setSfxMuted = useSettingsStore((s) => s.setSfxMuted);
  const setAmbientMuted = useSettingsStore((s) => s.setAmbientMuted);
  const setOnboardingCompleted = useSettingsStore((s) => s.setOnboardingCompleted);

  const deviceToken = useSessionStore((s) => s.deviceToken);
  const pushToast = useToastStore((s) => s.pushToast);

  const [step, setStep] = useState<TutorialStepNumber>(1);
  const [actionTab, setActionTab] = useState<'basicas' | 'habilidades'>('basicas');
  const [selectingTargetFor, setSelectingTargetFor] = useState<ActionType | null>(null);
  const [inspectCard, setInspectCard] = useState<CharacterId | null>(null);
  const [hasInspectedCard, setHasInspectedCard] = useState(false);
  const [oracleModalOpen, setOracleModalOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [startingBots, setStartingBots] = useState(false);
  const [selfAvatarFailed, setSelfAvatarFailed] = useState(false);
  const [logs, setLogs] = useState<string[]>([
    TUTORIAL_STEPS[1].logOnEnter ?? 'Partida guiada iniciada!',
  ]);

  const current = TUTORIAL_STEPS[step];
  const opponents: TutorialOpponentState[] = [current.boris, current.morgana];
  const allMuted = musicMuted && sfxMuted && ambientMuted;

  const toggleAllAudio = () => {
    const next = !allMuted;
    setMusicMuted(next);
    setSfxMuted(next);
    setAmbientMuted(next);
  };

  // Distribuição inicial de cartas ao entrar no treino + limpeza total ao sair
  useEffect(() => {
    const fx = useTableFxStore.getState();
    fx.clearFx();
    const timer = window.setTimeout(() => {
      useTableFxStore.getState().enqueueFx({ kind: 'deal' });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      useTableFxStore.getState().clearFx();
    };
  }, []);

  // Assinaturas visuais das jogadas dos bots e celebração da etapa 8
  useEffect(() => {
    if (step === 4) {
      const timer = window.setTimeout(() => {
        useTableFxStore.getState().enqueueFx({
          kind: 'character_signature',
          characterId: 'ladina',
          actorId: 'bot_morgana',
          targetId: TUTORIAL_SELF_ID,
        });
      }, 420);
      return () => window.clearTimeout(timer);
    }

    if (step === 5) {
      const timer = window.setTimeout(() => {
        useTableFxStore.getState().enqueueFx({
          kind: 'character_signature',
          characterId: 'mercador',
          actorId: 'bot_boris',
        });
      }, 420);
      return () => window.clearTimeout(timer);
    }

    if (step === 8) {
      setOnboardingCompleted(true);
      useTableFxStore.getState().enqueueFx({ kind: 'victory', winner: TUTORIAL_SELF_ID });
      soundManager.playSfx('victory-fanfare');
    }
    return undefined;
  }, [step, setOnboardingCompleted]);

  const goToStep = (nextStep: TutorialStepNumber) => {
    const nextDef = TUTORIAL_STEPS[nextStep];
    setStep(nextStep);
    setSelectingTargetFor(null);
    if (nextDef.defaultActionTab) {
      setActionTab(nextDef.defaultActionTab);
    }
    if (nextDef.logOnEnter) {
      const entry = nextDef.logOnEnter;
      setLogs((prev) => (prev[prev.length - 1] === entry ? prev : [...prev, entry]));
    }
  };

  const handleActionClick = (actionType: ActionType) => {
    if (current.expectedAction !== actionType) return;
    const fx = useTableFxStore.getState();

    if (actionType === 'trabalhar' && step === 2) {
      fx.enqueueFx({ kind: 'coin_transfer', from: 'treasury', to: TUTORIAL_SELF_ID, amount: 1 });
      soundManager.playSfx('coin-drop');
      goToStep(3);
      return;
    }

    if (actionType === 'habilidade_mercador' && step === 3) {
      fx.enqueueFx({
        kind: 'character_signature',
        characterId: 'mercador',
        actorId: TUTORIAL_SELF_ID,
      });
      fx.enqueueFx({ kind: 'coin_transfer', from: 'treasury', to: TUTORIAL_SELF_ID, amount: 3 });
      soundManager.playSfx('coin-drop');
      goToStep(4);
      return;
    }

    const rule = CLIENT_ACTION_RULES[actionType];
    if (rule.requiresTarget) {
      soundManager.playSfx('wood-knock');
      setSelectingTargetFor(actionType);
    }
  };

  const handleSelectTarget = (targetId: TutorialOpponentId) => {
    if (!selectingTargetFor || current.expectedTarget !== targetId) return;
    const fx = useTableFxStore.getState();

    if (step === 6 && selectingTargetFor === 'habilidade_oraculo' && targetId === 'bot_morgana') {
      fx.enqueueFx({
        kind: 'character_signature',
        characterId: 'oraculo',
        actorId: TUTORIAL_SELF_ID,
        targetId: 'bot_morgana',
      });
      soundManager.playSfx('card-slide');
      setSelectingTargetFor(null);
      setOracleModalOpen(true);
      return;
    }

    if (step === 7 && selectingTargetFor === 'contratar_mercenario' && targetId === 'bot_boris') {
      fx.enqueueFx({ kind: 'coin_transfer', from: TUTORIAL_SELF_ID, to: 'treasury', amount: 7 });
      fx.enqueueFx({
        kind: 'attack',
        actor: TUTORIAL_SELF_ID,
        target: 'bot_boris',
        label: 'Contratar mercenário',
      });
      fx.enqueueFx({ kind: 'elimination', playerId: 'bot_boris' });
      soundManager.playSfx('attack-strike');
      soundManager.playSfx('elimination');
      setSelectingTargetFor(null);
      goToStep(8);
    }
  };

  const handleCloseOracleModal = () => {
    setOracleModalOpen(false);
    if (step === 6) {
      goToStep(7);
    }
  };

  const handleReaction = (kind: 'challenge' | 'block' | 'pass') => {
    if (!current.reaction || current.reaction.expectedReaction !== kind) return;
    const fx = useTableFxStore.getState();

    if (step === 4 && kind === 'block') {
      fx.enqueueFx({
        kind: 'character_signature',
        characterId: 'ladina',
        actorId: TUTORIAL_SELF_ID,
        targetId: 'bot_morgana',
      });
      fx.enqueueFx({ kind: 'block', blocker: TUTORIAL_SELF_ID, succeeded: true });
      soundManager.playSfx('block-shield');
      goToStep(5);
      return;
    }

    if (step === 5 && kind === 'challenge') {
      fx.enqueueFx({
        kind: 'challenge',
        challenger: TUTORIAL_SELF_ID,
        challenged: 'bot_boris',
        truthful: false,
      });
      fx.enqueueFx({ kind: 'card_reveal', playerId: 'bot_boris', character: 'alquimista' });
      fx.enqueueFx({ kind: 'coin_transfer', from: 'treasury', to: TUTORIAL_SELF_ID, amount: 1 });
      soundManager.playSfx('challenge-tension');
      goToStep(6);
    }
  };

  const handleStartRealBotsMatch = async () => {
    setOnboardingCompleted(true);
    setStartingBots(true);
    const cleanName = nickname.trim().length >= 2 ? nickname.trim() : 'Aventureiro';
    const createAck = await emitWithAck('room:create', {
      nickname: cleanName,
      avatar,
      deviceToken,
      settings: {
        isPrivate: true,
        maxPlayers: 4,
        botCount: 3,
        botDifficulty: 'normal',
      },
    });

    if (!createAck.ok) {
      setStartingBots(false);
      pushToast('error', createAck.message);
      return;
    }

    // Inicia imediatamente a partida real contra os bots criados
    const startAck = await emitWithAck('game:start', {});
    setStartingBots(false);
    if (!startAck.ok) {
      pushToast('warning', startAck.message);
    }
  };

  const progressPct = (step / TOTAL_TUTORIAL_STEPS) * 100;

  // Texto dinâmico de "Sua jogada agora" conforme sub-etapa (troca de aba ou escolha de alvo)
  const activeMoveInstruction = selectingTargetFor
    ? (current.targetMovePrompt ?? current.yourMove)
    : step === 3 && actionTab === 'habilidades'
      ? 'Agora clique em "O Mercador" (Aldren, +3 moedas) para executar seu primeiro blefe!'
      : step === 1 && hasInspectedCard
        ? 'Ótimo! Você viu os detalhes da carta. Agora clique em "Entendi, começar!" para jogar.'
        : current.yourMove;

  const needSwitchToHabilidades =
    current.centerMode === 'actions' &&
    !selectingTargetFor &&
    (current.expectedAction === 'habilidade_mercador' ||
      current.expectedAction === 'habilidade_oraculo') &&
    actionTab !== 'habilidades';

  const needSwitchToBasicas =
    current.centerMode === 'actions' &&
    !selectingTargetFor &&
    (current.expectedAction === 'trabalhar' || current.expectedAction === 'contratar_mercenario') &&
    actionTab !== 'basicas';

  return (
    <div
      className={`tavern-scene-bg relative flex min-h-screen flex-col justify-between overflow-x-hidden lg:h-screen lg:max-h-screen lg:overflow-hidden ${tableShakeClass}`}
    >
      {/* Vinheta quente igual à GamePage */}
      <div
        className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_center,transparent_42%,rgba(12,6,4,0.56)_100%)]"
        aria-hidden="true"
      />

      {/* Camada PixiJS transparente para brasas e efeitos táteis no treino */}
      <TavernTableCanvas
        seats={TUTORIAL_SEATS}
        selfId={TUTORIAL_SELF_ID}
        reducedMotion={reducedMotion}
      />

      {/* Região acessível para leitores de tela */}
      <div role="status" aria-live="polite" className="sr-only">
        Etapa {step} de {TOTAL_TUTORIAL_STEPS}: {current.title}. {activeMoveInstruction}
      </div>

      {/* Barra Superior Discreta: Brasão + Sair do treino + Som (absoluta em desktop como GamePage) */}
      <header className="relative z-30 flex w-full shrink-0 items-center justify-between gap-2 px-3 pt-2.5 sm:px-4 sm:pt-3 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0">
        <div className="flex items-center gap-2 lg:pointer-events-auto">
          <img
            src="/assets/logo-taverna.png"
            alt="A Taverna"
            className="h-10 sm:h-12 w-auto drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]"
            draggable={false}
          />
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#E3B45A]/65 bg-[#1B0E09]/90 px-2.5 py-1 font-ui text-xs font-semibold text-[#F4D382] shadow">
            <SparkleIcon size={13} />
            Partida Guiada
          </span>
        </div>

        <div className="flex items-center gap-2 lg:pointer-events-auto">
          <button
            type="button"
            onClick={() => void navigate('/')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#C6923D]/70 bg-[#1A0E09]/92 px-3 py-1.5 font-ui text-xs sm:text-sm font-medium text-[#F3E2BC] shadow transition-colors hover:border-[#F4D382] hover:text-[#F4D382]"
          >
            <ArrowLeftIcon size={14} />
            <span>Sair do treino</span>
          </button>

          <button
            type="button"
            onClick={toggleAllAudio}
            aria-label={allMuted ? 'Ativar áudio' : 'Silenciar áudio'}
            title={allMuted ? 'Ativar áudio' : 'Silenciar áudio'}
            className="tavern-icon-btn flex h-10 w-10 items-center justify-center rounded-xl"
          >
            {allMuted ? <VolumeMuteIcon size={18} /> : <VolumeIcon size={18} />}
          </button>
        </div>
      </header>

      {/* Faixa Superior: Boris e Morgana sentados atrás da mesa */}
      <section
        aria-label="Adversários na mesa de treino"
        className="relative z-20 mx-auto flex w-full max-w-4xl shrink-0 items-start justify-center gap-8 sm:gap-16 px-3 pt-1 lg:pt-3"
      >
        {opponents.map((opp) => {
          const isTargetable = Boolean(selectingTargetFor) && current.expectedTarget === opp.id;
          return (
            <TutorialOpponentSeat
              key={opp.id}
              opponent={opp}
              selectable={isTargetable}
              highlighted={isTargetable}
              reducedMotion={reducedMotion}
              onSelect={() => handleSelectTarget(opp.id)}
            />
          );
        })}
      </section>

      {/* Painel do Guia (Taverneiro) — integrado ao fluxo, nunca cobre os botões clicáveis */}
      {step < 8 && (
        <section
          aria-label="Guia do Taverneiro"
          className="relative z-20 mx-auto mt-1.5 w-full max-w-3xl shrink-0 px-3"
        >
          <div className="tavern-panel rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 font-ui">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#E8B85C]/70 bg-[#3B2112] text-[#F4D382]">
                  <SparkleIcon size={13} />
                </span>
                <h1 className="truncate font-display text-sm sm:text-base font-bold text-[#FFF4DC]">
                  {current.title}
                </h1>
              </div>

              <span className="shrink-0 rounded-full border border-[#E3B45A]/60 bg-[#2C180E] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#F4D382] tabular-nums">
                Etapa {step} de {TOTAL_TUTORIAL_STEPS}
              </span>
            </div>

            {/* Barra dourada de progresso */}
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#120A07] ring-1 ring-[#C6923D]/30">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#A6752B] via-[#E8B85C] to-[#F8DF96] transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Duas caixas claras: O que está acontecendo | Sua jogada agora */}
            <div className="mt-2 grid gap-2 sm:grid-cols-[1.15fr_0.85fr]">
              <div className="rounded-xl border border-[#C6923D]/30 bg-[#140B07]/70 px-3 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#CBB386]">
                  O que está acontecendo
                </div>
                <p className="mt-0.5 text-xs leading-snug text-[#F3E2BC]/92">
                  {current.whatsHappening}
                </p>
              </div>

              <div className="rounded-xl border border-[#F4D382]/65 bg-[#361E10]/90 px-3 py-2 shadow-[inset_0_1px_0_rgba(255,240,190,0.2)]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#F8DF96]">
                  Sua jogada agora
                </div>
                <p className="mt-0.5 text-xs font-semibold leading-snug text-[#FFF6DE]">
                  {activeMoveInstruction}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Centro da Mesa: Banner de Feedback + Controles Reais */}
      <main
        data-seat-anchor="center"
        className="relative z-20 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-3 py-1.5"
      >
        <AnimatePresence mode="wait">
          {current.entryBanner && step < 8 && (
            <motion.div
              key={current.entryBanner.id}
              initial={reducedMotion ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
              className={`mb-2 max-w-2xl rounded-full border px-4 py-1 text-center font-ui text-xs font-semibold shadow-lg ${
                current.entryBanner.tone === 'danger'
                  ? 'border-[#DF7B82]/75 bg-[#53151A]/94 text-[#FFF1D4]'
                  : current.entryBanner.tone === 'success'
                    ? 'border-[#73BE97]/75 bg-[#173B2C]/94 text-[#FFF1D4]'
                    : current.entryBanner.tone === 'arcane'
                      ? 'border-[#7AB0DF]/75 bg-[#173149]/94 text-[#FFF1D4]'
                      : 'border-[#E6B85C]/80 bg-[#2A170D]/94 text-[#F8DF96]'
              }`}
            >
              {current.entryBanner.text}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          <motion.div
            key={`tut_center_${current.centerMode}_${selectingTargetFor ?? 'none'}_${step}`}
            initial={reducedMotion ? false : { opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: reducedMotion ? 0 : 0.18, ease: 'easeOut' }}
            className="w-full"
          >
        {/* MODO 1: Introdução (Passo 1) */}
        {current.centerMode === 'intro' && (
          <div className="flex flex-col items-center text-center">
            <p className="max-w-md font-display text-sm sm:text-base text-[#FFF4DC] tavern-title-shadow">
              Suas 3 cartas secretas estão na base da tela. Clique em uma delas para conhecer sua
              habilidade ou comece agora!
            </p>
            <TavernDivider className="my-2.5" />
            <TavernButton
              variant="primary"
              size="lg"
              onClick={() => {
                soundManager.playSfx('wood-knock');
                goToStep(2);
              }}
              className="tavern-spotlight font-display tracking-wide"
            >
              Entendi, começar!
            </TavernButton>
          </div>
        )}

        {/* MODO 2: Seleção de Alvo (Passos 6 e 7) */}
        {current.centerMode === 'actions' && selectingTargetFor && (
          <div className="mx-auto w-full max-w-2xl text-center">
            <h2 className="font-display text-lg sm:text-2xl font-bold text-[#FFF5DC] tavern-title-shadow">
              Escolha o alvo da jogada
            </h2>
            <TavernDivider className="my-1.5" />
            <div className="rounded-2xl border-2 border-[#E0AE52]/80 bg-[#1B0E09]/90 p-3 shadow-[0_12px_28px_rgba(0,0,0,0.72)] font-ui">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#F4D382]">
                  <SwordIcon size={16} />
                  <span>Clique no adversário destacado na mesa ou abaixo:</span>
                </div>
                <TavernButton
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectingTargetFor(null)}
                >
                  Cancelar
                </TavernButton>
              </div>

              <div className="mt-3 flex flex-wrap justify-center gap-2.5">
                {opponents.map((opp) => {
                  const isExpected = current.expectedTarget === opp.id;
                  return (
                    <TavernButton
                      key={opp.id}
                      size="md"
                      variant={isExpected ? 'danger' : 'secondary'}
                      disabled={!isExpected || opp.eliminated}
                      onClick={() => handleSelectTarget(opp.id)}
                      className={isExpected ? 'tavern-spotlight' : 'opacity-40'}
                    >
                      {opp.nickname} ({opp.coins} moedas • {opp.activeCards} carta
                      {opp.activeCards === 1 ? '' : 's'})
                    </TavernButton>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* MODO 3: Barra de Ações (Passos 2, 3, 6 e 7) */}
        {current.centerMode === 'actions' && !selectingTargetFor && (
          <div className="mx-auto w-full max-w-3xl">
            <div className="rounded-2xl border border-[#D49E44]/65 bg-[#1A0E09]/88 p-2.5 sm:p-3 shadow-[0_12px_30px_rgba(0,0,0,0.7)] backdrop-blur-[2px] font-ui">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playSfx('wood-knock');
                      setActionTab('basicas');
                    }}
                    className={`min-h-[38px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                      actionTab === 'basicas'
                        ? 'border-[#FCE09A] bg-gradient-to-b from-[#F0C56B] to-[#C28A2E] text-[#1A0E08]'
                        : 'border-[#8C5A1E]/60 bg-[#23130C]/90 text-[#F3E2BC]/85 hover:border-[#E3B45A] hover:text-[#F4D382]'
                    } ${needSwitchToBasicas ? 'tavern-spotlight' : ''}`}
                  >
                    Ações básicas (5)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playSfx('wood-knock');
                      setActionTab('habilidades');
                    }}
                    className={`min-h-[38px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                      actionTab === 'habilidades'
                        ? 'border-[#FCE09A] bg-gradient-to-b from-[#F0C56B] to-[#C28A2E] text-[#1A0E08]'
                        : 'border-[#8C5A1E]/60 bg-[#23130C]/90 text-[#F3E2BC]/85 hover:border-[#E3B45A] hover:text-[#F4D382]'
                    } ${needSwitchToHabilidades ? 'tavern-spotlight' : ''}`}
                  >
                    Habilidades / Blefar (8)
                  </button>
                </div>

                <span className="text-[11px] font-semibold text-[#F4D382] tabular-nums">
                  Suas moedas: {current.playerCoins}
                </span>
              </div>

              {actionTab === 'basicas' ? (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
                  {Object.values(BASIC_ACTIONS).map((act) => {
                    const isExpected = current.expectedAction === act.id;
                    const cost = getClientActionCost(act.id, null);
                    return (
                      <button
                        key={act.id}
                        type="button"
                        disabled={!isExpected}
                        onClick={() => handleActionClick(act.id)}
                        className={`flex min-h-[52px] flex-col justify-between rounded-xl border p-2 text-left transition-[transform,border-color,background-color] duration-150 ${
                          isExpected
                            ? 'tavern-spotlight bg-gradient-to-b from-[#492917] to-[#26130B] text-[#FFF6DE]'
                            : 'border-[#B98637]/45 bg-gradient-to-b from-[#2A170F]/85 to-[#1B0F0A]/90 text-[#F3E2BC]'
                        } disabled:cursor-not-allowed disabled:opacity-35`}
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
                        <span className="mt-1 line-clamp-2 text-[10px] leading-tight text-[#EAD7AD]/80">
                          {act.description}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {Object.values(CHARACTERS).map((ch) => {
                    const isExpected = current.expectedAction === ch.actionType;
                    const cost = getClientActionCost(ch.actionType, null);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        disabled={!isExpected}
                        onClick={() => handleActionClick(ch.actionType)}
                        className={`flex min-h-[52px] flex-col justify-between rounded-xl border p-2 text-left transition-[transform,border-color,filter] duration-150 ${
                          isExpected
                            ? 'tavern-spotlight bg-gradient-to-b from-[#492917] to-[#26130B] text-[#FFF6DE]'
                            : 'border-[#B98637]/45 bg-gradient-to-b from-[#2A170F]/85 to-[#1B0F0A]/90 text-[#F3E2BC]'
                        } disabled:cursor-not-allowed disabled:opacity-35`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 font-display text-xs font-bold leading-tight text-[#FFF2D4]">
                            <span style={{ color: ch.palette[0] }}>
                              <CharacterEmblem character={ch.id} size={13} />
                            </span>
                            {ch.name} — {ch.title.replace(/^[OA]\s+/, '')}
                          </span>
                          {cost > 0 && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#140B07]/90 px-1.5 py-0.5 font-ui text-[10px] font-bold text-[#F4D382] tabular-nums">
                              <CoinIcon size={10} />
                              {cost}
                            </span>
                          )}
                        </div>
                        <span className="mt-1 line-clamp-2 text-[10px] leading-tight text-[#EAD7AD]/80">
                          {ch.ability}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* MODO 4: Janela de Reação Real (Passos 4 e 5) */}
        {current.centerMode === 'reaction' && current.reaction && (
          <div
            role="region"
            aria-label="Janela de reação do treino"
            className="mx-auto flex w-full max-w-2xl flex-col items-center px-2 text-center"
          >
            <h2 className="font-display text-xl sm:text-3xl font-bold leading-tight text-[#FFF5DC] tavern-title-shadow">
              {current.reaction.headline}
            </h2>

            <TavernDivider className="my-1.5 sm:my-2" />

            <p className="font-display text-sm sm:text-base font-medium text-[#F6E4BE] tavern-title-shadow">
              {current.reaction.subtitle}
            </p>

            <div className="mt-3 sm:mt-4 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5">
              {current.reaction.showChallenge && (
                <TavernButton
                  variant="danger"
                  size="lg"
                  disabled={current.reaction.expectedReaction !== 'challenge'}
                  icon={<CrossedSwordsIcon size={19} />}
                  onClick={() => handleReaction('challenge')}
                  className={`min-w-[144px] sm:min-w-[172px] font-display text-base tracking-wide ${
                    current.reaction.expectedReaction === 'challenge' ? 'tavern-spotlight' : ''
                  }`}
                >
                  Desafiar
                </TavernButton>
              )}

              {current.reaction.showBlock && (
                <TavernButton
                  variant="arcane"
                  size="lg"
                  disabled={current.reaction.expectedReaction !== 'block'}
                  icon={<ShieldIcon size={19} />}
                  onClick={() => handleReaction('block')}
                  className={`min-w-[144px] sm:min-w-[172px] font-display text-base tracking-wide ${
                    current.reaction.expectedReaction === 'block' ? 'tavern-spotlight' : ''
                  }`}
                >
                  Bloquear
                </TavernButton>
              )}

              {current.reaction.showPass && (
                <TavernButton
                  variant="success"
                  size="lg"
                  disabled
                  icon={<CheckIcon size={19} />}
                  onClick={() => handleReaction('pass')}
                  className="min-w-[144px] sm:min-w-[172px] font-display text-base tracking-wide"
                >
                  Passar
                </TavernButton>
              )}
            </div>
          </div>
        )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Parte Inferior: Jogador Local (Esquerda), 3 Cartas em Leque (Centro), Log (Direita) */}
      <footer className="relative z-20 flex w-full shrink-0 flex-col items-center justify-between gap-2.5 px-3 pb-3 pt-1 sm:flex-row sm:items-end sm:px-4 lg:px-5 lg:pb-3">
        {/* Retrato + Placa do Jogador */}
        <div className="flex items-end gap-0 self-start sm:self-end">
          <div
            className={`tavern-portrait-frame relative z-10 h-14 w-14 sm:h-[72px] sm:w-[72px] shrink-0 overflow-hidden rounded-xl bg-[#25150D] ${
              current.playerTurn ? 'ring-2 ring-[#F8DF96] shadow-[0_0_20px_rgba(244,211,130,0.7)]' : ''
            }`}
          >
            {!selfAvatarFailed ? (
              <img
                src={`/assets/avatars/${avatar}.png`}
                alt={nickname}
                onError={() => setSelfAvatarFailed(true)}
                className="h-full w-full object-cover object-top"
                draggable={false}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-[#F4D382]">
                {nickname.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          <div className="tavern-nameplate -ml-1.5 flex min-w-[142px] sm:min-w-[164px] flex-col rounded-r-xl rounded-tl-md px-3 py-1.5 pl-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-[#C6923D]/40 pb-0.5">
              <span className="truncate font-display text-sm font-bold text-[#FFF3D8]">
                {nickname}
              </span>
              <span className="rounded bg-[#361E11] px-1.5 py-0.2 font-ui text-[9px] font-semibold text-[#F4D382]">
                Você
              </span>
            </div>

            <div className="mt-1 flex items-center justify-between gap-3 font-ui text-xs tabular-nums">
              <span
                data-testid="tutorial-player-coins"
                className="inline-flex items-center gap-1.5 text-sm sm:text-base font-bold text-[#F6D884]"
              >
                <img
                  src="/assets/props/coin.png"
                  alt=""
                  className="pixel-art h-4 w-4 object-contain"
                  draggable={false}
                />
                <AnimatedStatValue
                  value={current.playerCoins}
                  toneMode="coins"
                  reducedMotion={reducedMotion}
                />
              </span>

              <div className="flex items-center gap-2 text-[11px] text-[#F3E2BC]/80">
                <span className="inline-flex items-center gap-0.5" title="Ficha de sorte disponível">
                  <img
                    src="/assets/props/luck-token.png"
                    alt=""
                    className="pixel-art h-3.5 w-3.5 object-contain"
                    draggable={false}
                  />
                  1
                </span>
                <span title={`Suspeita: ${current.playerSuspicion}/100`}>
                  <AnimatedStatValue
                    value={current.playerSuspicion}
                    prefix="S:"
                    toneMode="suspicion"
                    reducedMotion={reducedMotion}
                  />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 3 Cartas Secretas em Leque (Ladina, Guardião, Oráculo) */}
        <div
          data-seat-anchor={TUTORIAL_SELF_ID}
          aria-label="Mão de cartas secretas"
          className="flex items-end justify-center gap-1.5 sm:gap-2 pb-0.5"
        >
          {INITIAL_PLAYER_HAND.map((card, idx) => {
            const fanAngles = [-5, 0, 5];
            const angle = fanAngles[idx] ?? 0;
            const liftY = idx === 1 ? -5 : 0;
            const highlightCard = step === 1 && !hasInspectedCard;

            return (
              <motion.div
                key={card.id}
                initial={
                  reducedMotion
                    ? false
                    : { opacity: 0, y: 26, rotate: 0, scale: 0.9 }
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
                  className={highlightCard ? 'tavern-spotlight' : ''}
                  onClick={() => {
                    soundManager.playSfx('card-slide');
                    setInspectCard(card.character);
                    setHasInspectedCard(true);
                  }}
                />
              </motion.div>
            );
          })}
        </div>

        {/* Botão de Log explicativo do treino */}
        <div className="flex items-center gap-2 self-end">
          <button
            type="button"
            onClick={() => setLogOpen((o) => !o)}
            aria-label="Abrir histórico do treino"
            title="Histórico do treino"
            className={`tavern-icon-btn relative flex h-11 w-11 items-center justify-center rounded-xl ${
              logOpen ? 'ring-2 ring-[#F8DF96]' : ''
            }`}
          >
            <HistoryIcon size={20} />
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border border-[#F8DF96] bg-[#3B2112] px-1 font-ui text-[10px] font-bold text-[#F4D382] tabular-nums shadow">
              {logs.length}
            </span>
          </button>
        </div>
      </footer>

      {/* Drawer de Log Explicativo */}
      <AnimatePresence>
        {logOpen && (
          <motion.aside
            initial={reducedMotion ? false : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, x: 24 }}
            transition={{ duration: reducedMotion ? 0 : 0.2, ease: 'easeOut' }}
            aria-label="Histórico do treino"
            className="tavern-panel fixed bottom-16 right-3 top-16 z-40 flex w-[calc(100vw-24px)] max-w-sm flex-col rounded-2xl p-4 font-ui sm:bottom-20 sm:right-4"
          >
            <div className="flex items-center justify-between border-b border-[#C6923D]/40 pb-2.5">
              <h2 className="font-display text-base font-bold text-[#F4D382]">
                Diário da Partida Guiada
              </h2>
              <button
                type="button"
                onClick={() => setLogOpen(false)}
                className="rounded-lg border border-[#C6923D]/50 px-2.5 py-1 text-xs text-[#F3E2BC] hover:border-[#F4D382]"
              >
                Fechar
              </button>
            </div>
            <ul className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
              {logs.map((entry, idx) => (
                <li
                  key={`${idx}-${entry.slice(0, 16)}`}
                  className="rounded-xl border border-[#C6923D]/30 bg-[#140B07]/75 px-3 py-2 leading-relaxed text-[#F3E2BC]/90"
                >
                  <span className="mr-1.5 font-bold text-[#F4D382] tabular-nums">#{idx + 1}</span>
                  {entry}
                </li>
              ))}
            </ul>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Modal de Detalhes da Carta (ao clicar na mão) */}
      <CardDetailModal character={inspectCard} onClose={() => setInspectCard(null)} />

      {/* Modal de Visão Secreta do Oráculo (Passo 6) */}
      <TavernModal
        open={oracleModalOpen}
        onClose={handleCloseOracleModal}
        title="Visão Secreta do Oráculo"
        subtitle="Apenas você vê estas 2 cartas secretas da mão de Morgana."
        maxWidthClass="max-w-lg"
      >
        <div className="flex flex-wrap justify-center gap-4 py-2">
          {MORGANA_SECRET_CARDS.map((item, idx) => (
            <CharacterCard
              key={`${item.about}_${item.character}_${idx}`}
              character={item.character}
              disabled
            />
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 font-ui text-xs text-[#EAD7AD]/85">
          <span className="inline-flex items-center gap-1.5">
            <EyeIcon size={15} className="text-[#7AB0DF]" />
            Informação privilegiada: Morgana realmente tinha a Ladina e esconde uma Assassina!
          </span>
          <TavernButton variant="primary" onClick={handleCloseOracleModal}>
            Fechar e continuar
          </TavernButton>
        </div>
      </TavernModal>

      {/* Overlay de Celebração — Passo 8: Vitória no Treino! */}
      <AnimatePresence>
        {step === 8 && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Vitória no Treino"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: reducedMotion ? 0 : 0.25, ease: 'easeOut' }}
              className="tavern-panel max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 sm:p-6 font-ui"
            >
              <div className="text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#F4D382] bg-[#382012] text-[#F4D382] shadow-[0_0_24px_rgba(244,211,130,0.45)]">
                  <CrownIcon size={30} />
                </div>
                <span className="mt-2 inline-block rounded-full border border-[#E3B45A]/60 bg-[#2C180E] px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#F4D382]">
                  Etapa 8 de 8 · Treino Concluído
                </span>
                <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#FFF4DC] tavern-title-shadow">
                  Vitória no Treino!
                </h2>
                <p className="mt-1.5 text-xs sm:text-sm text-[#F3E2BC]/88">
                  Boris foi eliminado com seu Mercenário e você dominou todas as jogadas essenciais
                  de <strong className="text-[#F4D382]">A Taverna</strong>:
                </p>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {LEARNED_MECHANICS_SUMMARY.map((item) => (
                  <div
                    key={item.title}
                    className="rounded-xl border border-[#C6923D]/40 bg-[#160D09]/90 p-3"
                  >
                    <div className="flex items-center gap-1.5 font-display text-sm font-bold text-[#F4D382]">
                      <CheckIcon size={14} className="text-[#73BE97]" />
                      {item.title}
                    </div>
                    <p className="mt-1 text-xs leading-snug text-[#F3E2BC]/85">{item.detail}</p>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-center">
                <TavernButton
                  variant="secondary"
                  size="lg"
                  onClick={() => void navigate('/')}
                  className="w-full sm:w-auto"
                >
                  Voltar ao Menu
                </TavernButton>
                <TavernButton
                  variant="primary"
                  size="lg"
                  icon={<BotIcon size={19} />}
                  loading={startingBots}
                  onClick={() => void handleStartRealBotsMatch()}
                  className="w-full sm:w-auto font-display tracking-wide"
                >
                  Jogar partida real contra bots
                </TavernButton>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
