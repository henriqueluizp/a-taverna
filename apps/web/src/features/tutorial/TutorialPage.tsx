import { useState } from 'react';
import { Link } from 'react-router';
import { BASIC_ACTIONS, CHARACTERS, TAVERN_EVENTS } from '@taverna/game-content';
import { GAME_CONFIG } from '@taverna/config';
import { TopNavBar } from '../../components/TopNavBar.js';
import { CharacterCard } from '../../components/AvatarAndCard.js';
import { TavernButton } from '../../components/TavernButton.js';
import {
  ArrowLeftIcon,
  CoinIcon,
  HelpIcon,
  ShieldIcon,
  SparkleIcon,
  SwordIcon,
} from '../../components/Icons.js';
import { emitWithAck } from '../../services/socket.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { useSessionStore } from '../../stores/useSessionStore.js';
import { useToastStore } from '../../stores/useToastStore.js';
import { OnboardingModal } from '../onboarding/OnboardingModal.js';

export function TutorialPage() {
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [startingBots, setStartingBots] = useState(false);
  const nickname = useSettingsStore((s) => s.nickname);
  const avatar = useSettingsStore((s) => s.avatar);
  const deviceToken = useSessionStore((s) => s.deviceToken);
  const pushToast = useToastStore((s) => s.pushToast);

  const characters = Object.values(CHARACTERS);
  const basicActions = Object.values(BASIC_ACTIONS);
  const events = Object.values(TAVERN_EVENTS);

  const handleQuickBots = async () => {
    const clean = nickname.trim();
    if (clean.length < 2) {
      pushToast('warning', 'Escolha um apelido com pelo menos 2 caracteres no menu.');
      return;
    }
    setStartingBots(true);
    const ack = await emitWithAck('room:create', {
      nickname: clean,
      avatar,
      deviceToken,
      settings: {
        isPrivate: true,
        maxPlayers: 6,
        botCount: 3,
        botDifficulty: 'normal',
      },
    });
    setStartingBots(false);
    if (!ack.ok) {
      pushToast('error', ack.message);
    }
  };

  return (
    <div className="tavern-wood-bg min-h-screen">
      <TopNavBar />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold text-[#FFF4DC] tavern-title-shadow">
              Como jogar A Taverna
            </h1>
            <p className="mt-1 font-ui text-sm text-[#EAD7AD]/80">
              Tudo o que você precisa para blefar, desafiar e sobreviver à mesa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/tutorial-jogavel"
              className="tavern-ornate-btn inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-b from-[#6B3B18] via-[#4A2610] to-[#2C1509] px-4 py-2 font-ui text-sm font-semibold text-[#FFF4DC] hover:brightness-110"
            >
              <SparkleIcon size={16} className="text-[#F4D382]" />
              Iniciar partida guiada
            </Link>
            <TavernButton
              variant="secondary"
              size="md"
              icon={<HelpIcon size={16} />}
              onClick={() => setOnboardingOpen(true)}
            >
              Guia rápido
            </TavernButton>
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#805031]/60 bg-[#2C1D15] px-4 py-2 font-ui text-sm text-[#EAD7AD] hover:border-[#E8B85C]"
            >
              <ArrowLeftIcon size={16} />
              Voltar
            </Link>
          </div>
        </div>

        {/* Objetivo e Recursos Iniciais */}
        <section className="tavern-panel rounded-2xl p-5 sm:p-6">
          <h2 className="font-display text-xl font-bold text-[#E8B85C]">Objetivo e início da partida</h2>
          <div className="mt-3 grid gap-4 font-ui text-sm sm:grid-cols-4">
            <div className="rounded-xl border border-[#805031]/40 bg-[#17110F]/60 p-3.5">
              <div className="text-xs uppercase tracking-wider text-[#E8B85C]">Cartas secretas</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                {GAME_CONFIG.start.cards}
              </div>
              <p className="mt-1 text-xs text-[#EAD7AD]/75">
                Cada carta ativa é 1 ponto de influência. Perder todas elimina você.
              </p>
            </div>
            <div className="rounded-xl border border-[#805031]/40 bg-[#17110F]/60 p-3.5">
              <div className="text-xs uppercase tracking-wider text-[#E8B85C]">Moedas iniciais</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                {GAME_CONFIG.start.coins}
              </div>
              <p className="mt-1 text-xs text-[#EAD7AD]/75">
                Com {GAME_CONFIG.mercenaryMandatoryCoins}+ moedas, Contratar mercenário é obrigatório.
              </p>
            </div>
            <div className="rounded-xl border border-[#805031]/40 bg-[#17110F]/60 p-3.5">
              <div className="text-xs uppercase tracking-wider text-[#E8B85C]">Ficha de sorte</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                {GAME_CONFIG.start.luckTokens}
              </div>
              <p className="mt-1 text-xs text-[#EAD7AD]/75">
                Use em Apostar a sorte para tentar +3 ou +2 moedas (com risco de perder até 2).
              </p>
            </div>
            <div className="rounded-xl border border-[#805031]/40 bg-[#17110F]/60 p-3.5">
              <div className="text-xs uppercase tracking-wider text-[#E8B85C]">Suspeita</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums">0–100</div>
              <p className="mt-1 text-xs text-[#EAD7AD]/75">
                Sobe ao ser pego blefando (+25) ou errar desafio (+10); cai ao provar carta (-15).
              </p>
            </div>
          </div>
        </section>

        {/* Ações Básicas */}
        <section className="mt-6 tavern-panel rounded-2xl p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#E8B85C]">
            <CoinIcon size={20} /> Ações básicas
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {basicActions.map((act) => (
              <div
                key={act.id}
                className="rounded-xl border border-[#805031]/45 bg-[#1C130E]/85 p-4 font-ui"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-[#EAD7AD]">{act.name}</h3>
                  {act.cost > 0 && (
                    <span className="rounded bg-[#38251B] px-2 py-0.5 text-xs font-semibold text-[#E8B85C] tabular-nums">
                      {act.cost} moedas
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#EAD7AD]/75">{act.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Os 8 Personagens */}
        <section className="mt-6 tavern-panel rounded-2xl p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#E8B85C]">
            <SwordIcon size={20} /> Os 8 personagens da taverna
          </h2>
          <p className="mt-1 font-ui text-xs text-[#EAD7AD]/75">
            Você pode declarar a habilidade de qualquer personagem — mesmo sem ter a carta na mão!
          </p>
          <div className="mt-4 grid justify-items-center gap-4 sm:grid-cols-2 md:grid-cols-4">
            {characters.map((ch) => (
              <CharacterCard key={ch.id} character={ch.id} disabled />
            ))}
          </div>
        </section>

        {/* Blefe, Desafio e Bloqueio */}
        <section className="mt-6 tavern-panel rounded-2xl p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#E8B85C]">
            <ShieldIcon size={20} /> Blefe, desafio e bloqueio
          </h2>
          <div className="mt-3 grid gap-4 font-ui text-sm sm:grid-cols-2">
            <div className="rounded-xl border border-[#873C42]/50 bg-[#2A1516]/60 p-4">
              <h3 className="font-semibold text-[#E8B85C]">Se o desafio pegar uma mentira</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#EAD7AD]/85">
                Quem mentiu perde imediatamente 1 influência, a ação é cancelada (custos pagos não
                retornam) e o desafiante ganha +{GAME_CONFIG.rewards.desafioVencido} moeda de recompensa.
              </p>
            </div>
            <div className="rounded-xl border border-[#526A49]/50 bg-[#1B2619]/60 p-4">
              <h3 className="font-semibold text-[#E8B85C]">Se a carta declarada for verdadeira</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#EAD7AD]/85">
                O jogador demonstra a carta, devolve-a ao baralho e compra uma nova substituta. Quem
                desafiou sem razão perde 1 influência e a ação original continua.
              </p>
            </div>
          </div>
        </section>

        {/* Eventos da Taverna */}
        <section className="mt-6 tavern-panel rounded-2xl p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#E8B85C]">
            <SparkleIcon size={20} /> Eventos aleatórios (a cada {GAME_CONFIG.events.everyRounds} rodadas)
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border border-[#805031]/40 bg-[#1A120E]/85 p-3.5 font-ui"
              >
                <div className="font-semibold text-[#E8B85C]">{ev.name}</div>
                <p className="mt-1 text-xs text-[#EAD7AD]/80">{ev.description}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <OnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onPlayBots={() => void handleQuickBots()}
        playBotsLoading={startingBots}
      />
    </div>
  );
}
