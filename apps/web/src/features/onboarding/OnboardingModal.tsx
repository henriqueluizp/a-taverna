import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'motion/react';
import { CHARACTERS } from '@taverna/game-content';
import { GAME_CONFIG } from '@taverna/config';
import type { CharacterId } from '@taverna/shared';
import { TavernModal } from '../../components/TavernModal.js';
import { TavernButton, TavernDivider } from '../../components/TavernButton.js';
import { CHARACTER_SHORT_LABEL, CharacterCard } from '../../components/AvatarAndCard.js';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BotIcon,
  CoinIcon,
  CrossedSwordsIcon,
  EyeIcon,
  QrIcon,
  ShieldIcon,
  SparkleIcon,
  SwordIcon,
} from '../../components/Icons.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';

export interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
  /** Acionado no passo final quando o jogador escolhe iniciar direto contra bots. */
  onPlayBots?: () => void;
  /** Quando aberto durante uma partida, adapta o CTA final para voltar à mesa. */
  inGame?: boolean;
  /** Indica estado de carregamento ao iniciar partida rápida contra bots. */
  playBotsLoading?: boolean;
}

interface StepMeta {
  title: string;
  subtitle: string;
}

const STEPS: StepMeta[] = [
  {
    title: 'Bem-vindo à Taverna',
    subtitle: 'Blefe, dedução social e ouro em jogo',
  },
  {
    title: 'Cartas = Suas Vidas',
    subtitle: 'Proteja sua influência para sobreviver à mesa',
  },
  {
    title: 'No Seu Turno — Ações Básicas',
    subtitle: 'Jogadas disponíveis para qualquer aventureiro',
  },
  {
    title: 'Blefe, Desafio e Bloqueio',
    subtitle: 'O coração de A Taverna',
  },
  {
    title: 'Os 8 Personagens da Taverna',
    subtitle: 'Declare qualquer um — tendo a carta ou blefando',
  },
  {
    title: 'Jogue Agora',
    subtitle: 'Solo contra bots ou com amigos na rede local',
  },
];

const CHARACTER_GUIDE: Array<{
  id: CharacterId;
  summary: string;
  blocks?: string;
}> = [
  {
    id: 'mercador',
    summary: `Recebe +${GAME_CONFIG.rewards.mercador} moedas do tesouro.`,
    blocks: 'Bloqueia roubos',
  },
  {
    id: 'ladina',
    summary: `Rouba até ${GAME_CONFIG.rewards.ladinaSteal} moedas de um rival.`,
    blocks: 'Bloqueia roubos',
  },
  {
    id: 'guardiao',
    summary: `+${GAME_CONFIG.rewards.guardiao} moeda e protege aliado da Assassina.`,
    blocks: 'Bloqueia Explorar e Assassina',
  },
  {
    id: 'assassina',
    summary: `Gasta ${GAME_CONFIG.costs.assassina} moedas para tirar 1 influência.`,
  },
  {
    id: 'alquimista',
    summary: `Compra ${GAME_CONFIG.alchemistDraw} cartas e devolve 2 ao baralho.`,
  },
  {
    id: 'oraculo',
    summary: `Espia até ${GAME_CONFIG.oracleCards} cartas secretas de um rival.`,
  },
  {
    id: 'barbaro',
    summary: `Gasta ${GAME_CONFIG.costs.barbaro} moedas e destrói até ${GAME_CONFIG.rewards.barbaroDestroy} moedas.`,
  },
  {
    id: 'ilusionista',
    summary: 'Troca 1 carta sua por 1 aleatória de um rival.',
  },
];

const BASIC_ACTION_CARDS = [
  {
    id: 'trabalhar',
    name: 'Trabalhar',
    badge: `+${GAME_CONFIG.rewards.trabalhar} moeda`,
    tone: 'gold' as const,
    detail: 'Renda garantida. Ninguém pode bloquear nem desafiar.',
  },
  {
    id: 'explorar',
    name: 'Explorar',
    badge: `+${GAME_CONFIG.rewards.explorar} moedas`,
    tone: 'gold' as const,
    detail: 'Rende o dobro, mas pode ser bloqueado pelo Guardião.',
  },
  {
    id: 'mercenario',
    name: 'Contratar mercenário',
    badge: `-${GAME_CONFIG.costs.mercenario} moedas`,
    tone: 'danger' as const,
    detail: `Tira 1 influência de um rival (imbloqueável). Obrigatório com ${GAME_CONFIG.mercenaryMandatoryCoins}+ moedas.`,
  },
  {
    id: 'informacao',
    name: 'Comprar informação',
    badge: `-${GAME_CONFIG.costs.comprarInformacao} moedas`,
    tone: 'arcane' as const,
    detail: 'Espia privadamente 1 carta secreta de um adversário.',
  },
  {
    id: 'sorte',
    name: 'Apostar a sorte',
    badge: '1 ficha de sorte',
    tone: 'success' as const,
    detail: 'Arrisca sua ficha para tentar +2/+3 moedas (ou perder 1–2).',
  },
];

export function OnboardingModal({
  open,
  onClose,
  onPlayBots,
  inGame = false,
  playBotsLoading = false,
}: OnboardingModalProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const setOnboardingCompleted = useSettingsStore((s) => s.setOnboardingCompleted);

  const totalSteps = STEPS.length;
  const isFirst = step === 0;
  const isLast = step === totalSteps - 1;
  const currentMeta = STEPS[step]!;

  // Reinicia no passo 1 toda vez que o modal for reaberto
  useEffect(() => {
    if (open) {
      setStep(0);
    }
  }, [open]);

  const completeAndClose = useCallback(() => {
    setOnboardingCompleted(true);
    onClose();
  }, [onClose, setOnboardingCompleted]);

  const handleStartPlayableTutorial = useCallback(() => {
    onClose();
    void navigate('/tutorial-jogavel');
  }, [navigate, onClose]);

  const handlePlayBots = useCallback(() => {
    setOnboardingCompleted(true);
    onClose();
    onPlayBots?.();
  }, [onClose, onPlayBots, setOnboardingCompleted]);

  const goPrev = useCallback(() => {
    setStep((s) => Math.max(0, s - 1));
  }, []);

  const goNext = useCallback(() => {
    setStep((s) => Math.min(totalSteps - 1, s + 1));
  }, [totalSteps]);

  // Navegação por teclado (ArrowLeft / ArrowRight) — Escape já é tratado pelo TavernModal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        if (!isLast) {
          e.preventDefault();
          goNext();
        }
      } else if (e.key === 'ArrowLeft') {
        if (!isFirst) {
          e.preventDefault();
          goPrev();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isFirst, isLast, goNext, goPrev]);

  const progressPct = ((step + 1) / totalSteps) * 100;

  return (
    <TavernModal
      open={open}
      onClose={completeAndClose}
      title={currentMeta.title}
      subtitle={currentMeta.subtitle}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4 font-ui">
        {/* Barra de progresso + contador */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wider text-[#F4D382] tabular-nums">
              Passo {step + 1} de {totalSteps}
            </span>

            <div className="flex items-center gap-1.5" role="tablist" aria-label="Etapas do guia">
              {STEPS.map((s, idx) => {
                const active = idx === step;
                const passed = idx < step;
                return (
                  <button
                    key={s.title}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-current={active ? 'step' : undefined}
                    aria-label={`Ir para o passo ${idx + 1}: ${s.title}`}
                    onClick={() => setStep(idx)}
                    className={`h-2.5 rounded-full transition-all ${
                      active
                        ? 'w-7 bg-[#F4D382] shadow-[0_0_8px_rgba(244,211,130,0.65)]'
                        : passed
                          ? 'w-2.5 bg-[#C6923D] hover:bg-[#E8B85C]'
                          : 'w-2.5 bg-[#5B3823] hover:bg-[#8E5E24]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#140B07] ring-1 ring-[#C6923D]/30">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#A6752B] via-[#E8B85C] to-[#F4D382] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Conteúdo da etapa atual */}
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={reducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: reducedMotion ? 0 : 0.18, ease: 'easeOut' }}
            className="min-h-[280px] sm:min-h-[300px]"
          >
            {step === 0 && (
              <div className="space-y-4">
                <div className="flex flex-col items-center rounded-xl border border-[#C6923D]/40 bg-[#140B07]/70 px-4 py-4 text-center">
                  <img
                    src="/assets/logo-taverna.png"
                    alt="Brasão de A Taverna"
                    className="h-20 sm:h-24 w-auto drop-shadow-[0_6px_16px_rgba(0,0,0,0.85)]"
                    draggable={false}
                  />
                  <TavernDivider className="my-2.5" />
                  <p className="font-display text-base sm:text-lg font-bold text-[#FFF4DC]">
                    O último aventureiro com cartas ativas vence a partida.
                  </p>
                  <p className="mt-1 max-w-md text-xs sm:text-sm leading-relaxed text-[#F3E2BC]/85">
                    Na mesa de A Taverna, informação vale ouro e um bom blefe vale a vida. Você
                    começa cada rodada com o mesmo kit inicial:
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                  <div className="flex flex-col items-center rounded-xl border border-[#C6923D]/40 bg-[#1B100A]/90 p-3 text-center">
                    <img
                      src="/assets/cards/card-back.png"
                      alt="Carta secreta"
                      className="h-12 w-9 rounded border border-[#E6B85C] object-cover shadow"
                      draggable={false}
                    />
                    <div className="mt-2 font-display text-lg font-bold text-[#F4D382] tabular-nums">
                      {GAME_CONFIG.start.cards} cartas
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#F3E2BC]/80">
                      Secretas na sua mão
                    </p>
                  </div>

                  <div className="flex flex-col items-center rounded-xl border border-[#C6923D]/40 bg-[#1B100A]/90 p-3 text-center">
                    <img
                      src="/assets/props/coin.png"
                      alt="Moeda de ouro"
                      className="pixel-art h-12 w-12 object-contain"
                      draggable={false}
                    />
                    <div className="mt-2 font-display text-lg font-bold text-[#F4D382] tabular-nums">
                      {GAME_CONFIG.start.coins} moedas
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#F3E2BC]/80">
                      Ouro inicial na bolsa
                    </p>
                  </div>

                  <div className="flex flex-col items-center rounded-xl border border-[#C6923D]/40 bg-[#1B100A]/90 p-3 text-center">
                    <img
                      src="/assets/props/luck-token.png"
                      alt="Ficha de sorte"
                      className="pixel-art h-12 w-12 object-contain"
                      draggable={false}
                    />
                    <div className="mt-2 font-display text-lg font-bold text-[#F4D382] tabular-nums">
                      {GAME_CONFIG.start.luckTokens} ficha
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#F3E2BC]/80">
                      Ficha de sorte única
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-between gap-2.5 rounded-xl border border-[#F4D382]/65 bg-gradient-to-r from-[#361E11]/95 via-[#28150C]/95 to-[#361E11]/95 px-4 py-3 sm:flex-row">
                  <div className="text-center sm:text-left">
                    <div className="font-display text-sm font-bold text-[#FFF4DC]">
                      Prefere aprender na prática?
                    </div>
                    <p className="text-xs text-[#F3E2BC]/85">
                      Jogue uma partida guiada contra Boris e Morgana com dicas passo a passo.
                    </p>
                  </div>
                  <TavernButton
                    variant="primary"
                    size="sm"
                    icon={<SparkleIcon size={15} />}
                    onClick={handleStartPlayableTutorial}
                    className="shrink-0"
                  >
                    Aprender jogando (Partida guiada)
                  </TavernButton>
                </div>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <div className="flex items-end justify-center gap-2 sm:gap-4 rounded-xl border border-[#C6923D]/35 bg-[#140B07]/70 px-3 py-4">
                  <div className="-rotate-3">
                    <CharacterCard character="ladina" handMode disabled />
                  </div>
                  <div className="-translate-y-1.5">
                    <CharacterCard character="guardiao" handMode disabled />
                  </div>
                  <div className="rotate-3">
                    <CharacterCard character="oraculo" handMode revealed disabled />
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
                  <div className="rounded-xl border border-[#C6923D]/35 bg-[#1C110B]/85 p-3">
                    <div className="font-display text-sm font-bold text-[#F4D382]">
                      1 carta = 1 influência
                    </div>
                    <p className="mt-1 leading-relaxed text-[#F3E2BC]/85">
                      Suas cartas ficam ocultas dos rivais. Enquanto estiverem ativas, você segue
                      vivo na mesa.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#8E353C]/55 bg-[#261113]/80 p-3">
                    <div className="font-display text-sm font-bold text-[#F3A8AE]">
                      Carta revelada
                    </div>
                    <p className="mt-1 leading-relaxed text-[#F3E2BC]/85">
                      Ao perder influência, você escolhe uma carta para virar para cima
                      permanentemente.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#C6923D]/35 bg-[#1C110B]/85 p-3">
                    <div className="font-display text-sm font-bold text-[#F4D382]">
                      Eliminação
                    </div>
                    <p className="mt-1 leading-relaxed text-[#F3E2BC]/85">
                      Quando todas as 3 cartas são reveladas, você deixa a disputa e assiste ao
                      desfecho.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-2.5">
                <p className="text-xs sm:text-sm text-[#F3E2BC]/85">
                  No seu turno, escolha uma <strong className="text-[#F4D382]">ação básica</strong>{' '}
                  ou declare a habilidade de qualquer personagem:
                </p>

                <div className="grid gap-2 sm:grid-cols-2">
                  {BASIC_ACTION_CARDS.map((act, idx) => {
                    const badgeClass =
                      act.tone === 'danger'
                        ? 'border-[#DF7B82]/55 bg-[#5A171C]/90 text-[#FFF1D4]'
                        : act.tone === 'arcane'
                          ? 'border-[#7AB0DF]/55 bg-[#19354F]/90 text-[#E5F2FF]'
                          : act.tone === 'success'
                            ? 'border-[#73BE97]/55 bg-[#183E2F]/90 text-[#DCFAEA]'
                            : 'border-[#E8B85C]/60 bg-[#352011]/95 text-[#F4D382]';

                    return (
                      <div
                        key={act.id}
                        className={`rounded-xl border border-[#C6923D]/35 bg-[#170E09]/90 p-3 ${
                          idx === BASIC_ACTION_CARDS.length - 1 ? 'sm:col-span-2' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#FFF4DC]">
                            {act.id === 'mercenario' ? (
                              <SwordIcon size={15} className="text-[#F3A8AE]" />
                            ) : act.id === 'informacao' ? (
                              <EyeIcon size={15} className="text-[#8BB5DC]" />
                            ) : act.id === 'sorte' ? (
                              <SparkleIcon size={15} className="text-[#8AD3AE]" />
                            ) : (
                              <CoinIcon size={15} className="text-[#F4D382]" />
                            )}
                            {act.name}
                          </span>
                          <span
                            className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums ${badgeClass}`}
                          >
                            {act.badge}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#F3E2BC]/85">
                          {act.detail}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                {/* Mini-cena estilo mesa */}
                <div className="rounded-xl border border-[#C6923D]/45 bg-[#140B07]/85 p-3.5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 border-[#F4D382] bg-[#25150D] shadow-[0_0_16px_rgba(244,211,130,0.35)]">
                        <img
                          src="/assets/avatars/bot-morgana.png"
                          alt="Morgana declarando blefe"
                          className="h-full w-full object-cover object-top"
                          draggable={false}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-display text-sm font-bold text-[#FFF4DC]">
                            Morgana
                          </span>
                          <span className="rounded border border-[#E8B85C]/55 bg-[#361E11] px-1.5 py-0.5 text-[10px] font-semibold text-[#F4D382]">
                            Declarou O Mercador (+3)
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-snug text-[#F3E2BC]/90">
                          &ldquo;Você pode declarar{' '}
                          <strong className="text-[#F4D382]">qualquer personagem</strong>, mesmo sem
                          ter a carta!&rdquo;
                        </p>
                      </div>
                    </div>

                    {/* Botões de reação da mesa */}
                    <div
                      className="flex shrink-0 flex-wrap items-center gap-1.5"
                      aria-label="Opções de reação na mesa"
                    >
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[#E3B45A] bg-gradient-to-b from-[#81232A] to-[#4A1116] px-2.5 py-1.5 text-xs font-semibold text-[#FFF4DC]">
                        <CrossedSwordsIcon size={13} />
                        Desafiar
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[#E3B45A] bg-gradient-to-b from-[#295378] to-[#13293F] px-2.5 py-1.5 text-xs font-semibold text-[#FFF4DC]">
                        <ShieldIcon size={13} />
                        Bloquear
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-lg border border-[#C6923D] bg-gradient-to-b from-[#45281A] to-[#26140C] px-2.5 py-1.5 text-xs font-semibold text-[#F3E2BC]">
                        Passar
                      </span>
                    </div>
                  </div>
                </div>

                {/* Consequências do desafio */}
                <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl border border-[#8E353C]/60 bg-[#2A1214]/80 p-3">
                    <div className="font-display text-sm font-bold text-[#F3A8AE]">
                      Se estava mentindo
                    </div>
                    <p className="mt-1 leading-relaxed text-[#F3E2BC]/90">
                      O blefador perde <strong>1 influência</strong>, a ação é cancelada e quem
                      desafiou ganha{' '}
                      <strong className="text-[#F4D382]">
                        +{GAME_CONFIG.rewards.desafioVencido} moeda
                      </strong>
                      .
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#4E8A6A]/55 bg-[#152B20]/80 p-3">
                    <div className="font-display text-sm font-bold text-[#9BE0BC]">
                      Se tinha a carta
                    </div>
                    <p className="mt-1 leading-relaxed text-[#F3E2BC]/90">
                      Quem desafiou perde <strong>1 influência</strong>. A carta provada volta ao
                      baralho e é trocada por uma nova.
                    </p>
                  </div>
                </div>

                {/* Suspeita + Eventos */}
                <div className="flex flex-col gap-2 rounded-xl border border-[#C6923D]/30 bg-[#1A0F0A]/80 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2 text-[#F3E2BC]/85">
                    <span className="rounded border border-[#D48A44]/60 bg-[#2C160C] px-1.5 py-0.5 font-semibold text-[#F4C27A] tabular-nums">
                      Suspeita 0–100
                    </span>
                    <span>Sobe ao ser pego blefando e alerta a mesa.</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[#F4D382]">
                    <SparkleIcon size={13} className="shrink-0" />
                    <span>
                      <strong>Eventos da Taverna</strong> a cada {GAME_CONFIG.events.everyRounds}{' '}
                      rodadas.
                    </span>
                  </div>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {CHARACTER_GUIDE.map((entry) => {
                  const def = CHARACTERS[entry.id];
                  const shortTitle = CHARACTER_SHORT_LABEL[entry.id];
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center gap-2.5 rounded-xl border border-[#C6923D]/35 bg-[#160D09]/90 p-2"
                    >
                      <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-lg border border-[#E6B85C]/80 bg-[#120A07]">
                        <img
                          src={`/assets/cards/${def.id}.png`}
                          alt={`${shortTitle} — ${def.name}`}
                          className="h-full w-full object-cover object-top"
                          draggable={false}
                        />
                        {def.cost > 0 && (
                          <span className="absolute bottom-0.5 right-0.5 rounded bg-[#140B07]/90 px-1 text-[9px] font-bold text-[#F4D382] tabular-nums">
                            {def.cost}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-1.5">
                          <span className="font-display text-xs sm:text-sm font-bold text-[#F4D382]">
                            {shortTitle}
                          </span>
                          <span className="text-[11px] text-[#CBB386]">{def.name}</span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-[#F3E2BC]/85">
                          {entry.summary}
                        </p>
                        {entry.blocks && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded border border-[#517BA3]/50 bg-[#172B3F]/85 px-1.5 py-0.5 text-[10px] font-semibold text-[#A8CFF0]">
                            <ShieldIcon size={10} />
                            {entry.blocks}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col justify-between rounded-xl border border-[#E3B45A]/50 bg-[#1B100A]/90 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-display text-base font-bold text-[#F4D382]">
                          <BotIcon size={18} />
                          Solo contra Bots
                        </span>
                        <div className="flex -space-x-2">
                          {['bot-baltazar', 'bot-morgana', 'bot-gregor'].map((av) => (
                            <img
                              key={av}
                              src={`/assets/avatars/${av}.png`}
                              alt=""
                              className="h-7 w-7 rounded-full border border-[#E8B85C] object-cover object-top"
                              draggable={false}
                            />
                          ))}
                        </div>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[#F3E2BC]/85">
                        Enfrente bots com <strong>6 personalidades</strong> e{' '}
                        <strong>4 níveis de dificuldade</strong> (do Fácil ao Mestre) para treinar
                        blefes e leitura de mesa.
                      </p>
                    </div>
                    <div className="mt-3 text-[11px] font-semibold text-[#CBB386]">
                      Partida imediata · Sem espera
                    </div>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-[#C6923D]/40 bg-[#1B100A]/90 p-4">
                    <div>
                      <div className="flex items-center gap-2 font-display text-base font-bold text-[#F4D382]">
                        <QrIcon size={18} />
                        Amigos na Rede Local
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[#F3E2BC]/85">
                        Crie uma sala para 2 a 10 pessoas e compartilhe o{' '}
                        <strong>código de 6 letras</strong> ou <strong>QR Code</strong> no mesmo
                        Wi-Fi — todos entram pelo navegador, sem instalar nada.
                      </p>
                    </div>
                    <div className="mt-3 text-[11px] font-semibold text-[#CBB386]">
                      Computador e celular juntos na mesma mesa
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[#C6923D]/30 bg-[#140B07]/75 px-4 py-3 text-center text-xs text-[#F3E2BC]/85">
                  Você pode reabrir este guia a qualquer momento pelo botão{' '}
                  <strong className="text-[#F4D382]">Guia rápido</strong> no menu ou pelo ícone{' '}
                  <strong className="text-[#F4D382]">?</strong> durante a partida.
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Rodapé de navegação */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#805031]/40 pt-3">
          <div className="flex items-center gap-2">
            {!isLast && (
              <TavernButton variant="ghost" size="sm" onClick={completeAndClose}>
                Pular tutorial
              </TavernButton>
            )}
            {isLast && !isFirst && (
              <TavernButton
                variant="ghost"
                size="sm"
                icon={<ArrowLeftIcon size={15} />}
                onClick={goPrev}
              >
                Anterior
              </TavernButton>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {!isLast ? (
              <>
                <TavernButton
                  variant="secondary"
                  size="sm"
                  icon={<ArrowLeftIcon size={15} />}
                  disabled={isFirst}
                  onClick={goPrev}
                >
                  Anterior
                </TavernButton>
                <TavernButton variant="primary" size="sm" onClick={goNext}>
                  Próximo
                  <ArrowRightIcon size={15} />
                </TavernButton>
              </>
            ) : inGame ? (
              <TavernButton variant="primary" size="md" onClick={completeAndClose}>
                Voltar à partida
              </TavernButton>
            ) : (
              <>
                <TavernButton variant="secondary" size="md" onClick={completeAndClose}>
                  Começar no Menu
                </TavernButton>
                {onPlayBots && (
                  <TavernButton
                    variant="primary"
                    size="md"
                    icon={<BotIcon size={17} />}
                    loading={playBotsLoading}
                    onClick={handlePlayBots}
                  >
                    Jogar contra bots
                  </TavernButton>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </TavernModal>
  );
}
