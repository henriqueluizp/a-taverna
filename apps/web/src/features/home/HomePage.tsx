import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { AVATARS, DIFFICULTY_DESCRIPTIONS } from '@taverna/game-content';
import { DIFFICULTY_IDS } from '@taverna/config';
import type { BotDifficulty, RoomSummary } from '@taverna/shared';
import { TopNavBar } from '../../components/TopNavBar.js';
import { TavernButton, TavernDivider } from '../../components/TavernButton.js';
import { TavernModal } from '../../components/TavernModal.js';
import { AvatarBadge } from '../../components/AvatarAndCard.js';
import {
  BookIcon,
  BotIcon,
  HelpIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  SettingsIcon,
  SparkleIcon,
  TrophyIcon,
  UsersIcon,
} from '../../components/Icons.js';
import { OnboardingModal } from '../onboarding/OnboardingModal.js';
import { emitWithAck } from '../../services/socket.js';
import { fetchPublicRooms } from '../../services/api.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';
import { useSessionStore } from '../../stores/useSessionStore.js';
import { useToastStore } from '../../stores/useToastStore.js';

export function HomePage() {
  const navigate = useNavigate();
  const { code: inviteCode } = useParams<{ code?: string }>();

  const nickname = useSettingsStore((s) => s.nickname);
  const avatar = useSettingsStore((s) => s.avatar);
  const setNickname = useSettingsStore((s) => s.setNickname);
  const setAvatar = useSettingsStore((s) => s.setAvatar);
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const onboardingCompleted = useSettingsStore((s) => s.onboardingCompleted);
  const deviceToken = useSessionStore((s) => s.deviceToken);
  const pushToast = useToastStore((s) => s.pushToast);

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(Boolean(inviteCode));
  const [browseOpen, setBrowseOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(() => !onboardingCompleted && !inviteCode);

  // Create form
  const [isPrivate, setIsPrivate] = useState(false);
  const [password, setPassword] = useState('');
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [botCount, setBotCount] = useState(2);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('normal');

  // Join form
  const [roomCodeInput, setRoomCodeInput] = useState(inviteCode?.toUpperCase() ?? '');
  const [joinPassword, setJoinPassword] = useState('');

  // Public rooms
  const [publicRooms, setPublicRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (inviteCode) {
      setRoomCodeInput(inviteCode.toUpperCase());
      setJoinOpen(true);
    }
  }, [inviteCode]);

  const validateProfile = (): string | null => {
    const clean = nickname.trim();
    if (clean.length < 2) {
      pushToast('warning', 'Escolha um apelido com pelo menos 2 caracteres.');
      return null;
    }
    return clean;
  };

  const handleQuickBots = async () => {
    const clean = validateProfile();
    if (!clean) return;
    setBusyAction('quick-bots');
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
    setBusyAction(null);
    if (!ack.ok) {
      pushToast('error', ack.message);
    }
  };

  const handleCreateRoom = async () => {
    const clean = validateProfile();
    if (!clean) return;
    setBusyAction('create');
    const ack = await emitWithAck('room:create', {
      nickname: clean,
      avatar,
      deviceToken,
      settings: {
        isPrivate,
        maxPlayers,
        botCount: Math.min(botCount, maxPlayers - 1),
        botDifficulty,
        password: password.trim() ? password.trim() : null,
      },
    });
    setBusyAction(null);
    if (!ack.ok) {
      pushToast('error', ack.message);
      return;
    }
    setCreateOpen(false);
  };

  const handleJoinRoom = async (codeOverride?: string, passOverride?: string) => {
    const clean = validateProfile();
    if (!clean) return;
    const targetCode = (codeOverride ?? roomCodeInput).trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(targetCode)) {
      pushToast('warning', 'Informe um código de sala válido com 6 caracteres.');
      return;
    }
    setBusyAction('join');
    const ack = await emitWithAck('room:join', {
      code: targetCode,
      nickname: clean,
      avatar,
      deviceToken,
      ...(passOverride || joinPassword.trim()
        ? { password: passOverride ?? joinPassword.trim() }
        : {}),
    });
    setBusyAction(null);
    if (!ack.ok) {
      pushToast('error', ack.message);
      return;
    }
    setJoinOpen(false);
    setBrowseOpen(false);
  };

  const loadPublicRooms = async () => {
    setLoadingRooms(true);
    try {
      const rooms = await fetchPublicRooms();
      setPublicRooms(rooms);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Erro ao buscar salas.');
    } finally {
      setLoadingRooms(false);
    }
  };

  const openBrowseModal = () => {
    setBrowseOpen(true);
    void loadPublicRooms();
  };

  return (
    <div className="tavern-wood-bg relative flex min-h-screen flex-col overflow-x-hidden">
      <TopNavBar />

      {/* Brasas sutis sobre o cenário da taverna */}
      {!reducedMotion && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          {[14, 29, 48, 66, 82].map((leftPct, i) => (
            <span
              key={leftPct}
              className="animate-ember absolute bottom-10 h-1.5 w-1.5 rounded-full bg-[#F4D382]/75"
              style={{
                left: `${leftPct}%`,
                animationDelay: `${i * 1.1}s`,
              }}
            />
          ))}
        </div>
      )}

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-8 sm:py-10">
        <div className="grid items-center gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Coluna Esquerda: Identidade e Ações Principais */}
          <section>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#E3B45A]/55 bg-[#1D100A]/85 px-3.5 py-1.5 font-ui text-xs font-medium text-[#F4D382] shadow">
              <SparkleIcon size={14} />
              <span>Blefe, dedução social e estratégia na rede local</span>
            </div>

            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
              <img
                src="/assets/logo-taverna.png"
                alt="Brasão de A Taverna"
                className="h-24 sm:h-28 w-auto shrink-0 drop-shadow-[0_8px_22px_rgba(0,0,0,0.85)]"
                draggable={false}
              />
              <div>
                <h1 className="font-display text-4xl font-bold tracking-wide text-[#FFF4DC] tavern-title-shadow sm:text-5xl">
                  A Taverna
                </h1>
                <TavernDivider className="my-2 justify-start" />
                <p className="font-display text-sm text-[#F3E2BC]/95 tavern-title-shadow sm:text-base">
                  Minta sem tremer, desmascare impostores e conquiste o ouro da mesa.
                </p>
              </div>
            </div>

            <p className="mt-4 max-w-xl rounded-xl border border-[#C6923D]/30 bg-[#160C08]/65 px-4 py-3 font-ui text-sm leading-relaxed text-[#F3E2BC]/90 backdrop-blur-[2px]">
              Reúna de 2 a 10 jogadores no navegador pela rede local ou enfrente bots com
              personalidades e estratégias próprias — sem cadastro e sem depender de internet.
            </p>

            {/* Botões de Ação Principais */}
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <TavernButton
                variant="primary"
                size="lg"
                icon={<BotIcon size={20} />}
                loading={busyAction === 'quick-bots'}
                onClick={handleQuickBots}
                className="w-full font-display tracking-wide"
              >
                Jogar contra bots
              </TavernButton>

              <TavernButton
                variant="secondary"
                size="lg"
                icon={<PlusIcon size={20} />}
                onClick={() => setCreateOpen(true)}
                className="w-full font-display tracking-wide"
              >
                Criar sala
              </TavernButton>

              <TavernButton
                variant="secondary"
                size="lg"
                icon={<UsersIcon size={20} />}
                onClick={() => setJoinOpen(true)}
                className="w-full font-display tracking-wide"
              >
                Entrar em sala
              </TavernButton>

              <TavernButton
                variant="secondary"
                size="lg"
                icon={<RefreshIcon size={18} />}
                onClick={openBrowseModal}
                className="w-full font-display tracking-wide"
              >
                Encontrar salas
              </TavernButton>
            </div>

            {/* Atalhos Secundários */}
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                to="/tutorial-jogavel"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#F4D382]/85 bg-gradient-to-b from-[#4B2915] to-[#2B150B] px-4 py-2 font-ui text-sm font-semibold text-[#FFF4DC] shadow transition-colors hover:border-[#FFF0B8] hover:brightness-110"
              >
                <SparkleIcon size={16} className="text-[#F4D382]" />
                Partida guiada
              </Link>
              <button
                type="button"
                onClick={() => setOnboardingOpen(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#E3B45A]/70 bg-[#2C180E]/92 px-4 py-2 font-ui text-sm font-medium text-[#F4D382] shadow transition-colors hover:border-[#F8DF96] hover:bg-[#3A2013]"
              >
                <HelpIcon size={16} />
                Guia rápido
              </button>
              <Link
                to="/como-jogar"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#C6923D]/55 bg-[#1D100A]/88 px-4 py-2 font-ui text-sm text-[#F3E2BC] shadow transition-colors hover:border-[#F4D382] hover:text-[#F4D382]"
              >
                <BookIcon size={16} />
                Como jogar
              </Link>
              <Link
                to="/ranking"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#C6923D]/55 bg-[#1D100A]/88 px-4 py-2 font-ui text-sm text-[#F3E2BC] shadow transition-colors hover:border-[#F4D382] hover:text-[#F4D382]"
              >
                <TrophyIcon size={16} />
                Ranking
              </Link>
              <Link
                to="/configuracoes"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#C6923D]/55 bg-[#1D100A]/88 px-4 py-2 font-ui text-sm text-[#F3E2BC] shadow transition-colors hover:border-[#F4D382] hover:text-[#F4D382]"
              >
                <SettingsIcon size={16} />
                Configurações
              </Link>
            </div>
          </section>

          {/* Coluna Direita: Cartão de Identidade do Jogador */}
          <aside className="tavern-panel rounded-2xl p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-[#C6923D]/40 pb-3">
              <h2 className="font-display text-lg font-bold text-[#F4D382]">Seu assento na mesa</h2>
              <AvatarBadge avatar={avatar} name={nickname} size="lg" highlight />
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="home-nickname"
                  className="block font-ui text-xs font-semibold uppercase tracking-wider text-[#F3E2BC]/80"
                >
                  Apelido
                </label>
                <input
                  id="home-nickname"
                  type="text"
                  maxLength={20}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Seu nome na taverna"
                  className="tavern-input mt-1.5 w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <span className="block font-ui text-xs font-semibold uppercase tracking-wider text-[#F3E2BC]/80">
                  Avatar
                </span>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {AVATARS.map((av) => (
                    <button
                      key={av}
                      type="button"
                      onClick={() => setAvatar(av)}
                      aria-label={`Selecionar avatar ${av}`}
                      className={`flex items-center justify-center rounded-xl p-1 transition-transform ${
                        avatar === av
                          ? 'bg-[#E8B85C]/25 ring-2 ring-[#F4D382] scale-105'
                          : 'bg-[#140B07]/60 hover:bg-[#382115]/80'
                      }`}
                    >
                      <AvatarBadge avatar={av} size="sm" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Modal: Criar Sala */}
      <TavernModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Criar nova sala"
        subtitle="Configure a mesa e convide amigos na rede local ou complete com bots."
      >
        <div className="space-y-4 font-ui text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="create-max" className="block text-xs text-[#EAD7AD]/75">
                Máximo de jogadores
              </label>
              <select
                id="create-max"
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="tavern-input mt-1 w-full rounded-lg px-3 py-2.5"
              >
                {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} jogadores
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="create-bots" className="block text-xs text-[#EAD7AD]/75">
                Bots iniciais
              </label>
              <select
                id="create-bots"
                value={Math.min(botCount, maxPlayers - 1)}
                onChange={(e) => setBotCount(Number(e.target.value))}
                className="tavern-input mt-1 w-full rounded-lg px-3 py-2.5"
              >
                {Array.from({ length: maxPlayers }, (_, i) => i).map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? 'Sem bots' : `${n} bot${n > 1 ? 's' : ''}`}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="create-diff" className="block text-xs text-[#EAD7AD]/75">
              Dificuldade padrão dos bots
            </label>
            <select
              id="create-diff"
              value={botDifficulty}
              onChange={(e) => setBotDifficulty(e.target.value as BotDifficulty)}
              className="tavern-input mt-1 w-full rounded-lg px-3 py-2.5"
            >
              {DIFFICULTY_IDS.map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_DESCRIPTIONS[d].name} — {DIFFICULTY_DESCRIPTIONS[d].description}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#805031]/45 bg-[#17110F]/60 px-3.5 py-3">
            <div>
              <div className="font-medium text-[#EAD7AD]">Sala privada</div>
              <div className="text-xs text-[#EAD7AD]/65">
                Não aparece na lista pública; entrada apenas por código ou QR Code.
              </div>
            </div>
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              aria-label="Sala privada"
              className="h-5 w-5 accent-[#E8B85C]"
            />
          </div>

          <div>
            <label htmlFor="create-pass" className="block text-xs text-[#EAD7AD]/75">
              Senha opcional
            </label>
            <input
              id="create-pass"
              type="password"
              maxLength={64}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Deixe vazio para sala sem senha"
              className="tavern-input mt-1 w-full rounded-lg px-3 py-2.5"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <TavernButton variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancelar
            </TavernButton>
            <TavernButton
              variant="primary"
              loading={busyAction === 'create'}
              onClick={handleCreateRoom}
            >
              Criar sala
            </TavernButton>
          </div>
        </div>
      </TavernModal>

      {/* Modal: Entrar em Sala */}
      <TavernModal
        open={joinOpen}
        onClose={() => {
          setJoinOpen(false);
          if (inviteCode) void navigate('/', { replace: true });
        }}
        title="Entrar em sala"
        subtitle="Digite o código de 6 caracteres fornecido pelo anfitrião."
      >
        <div className="space-y-4 font-ui text-sm">
          <div>
            <label htmlFor="join-code" className="block text-xs text-[#EAD7AD]/75">
              Código da sala
            </label>
            <input
              id="join-code"
              type="text"
              maxLength={6}
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              placeholder="Ex.: K7M9P2"
              className="tavern-input mt-1 w-full rounded-lg px-3.5 py-3 text-center font-mono text-xl tracking-[0.28em] uppercase"
            />
          </div>

          <div>
            <label htmlFor="join-pass" className="block text-xs text-[#EAD7AD]/75">
              Senha (se a sala exigir)
            </label>
            <input
              id="join-pass"
              type="password"
              maxLength={64}
              value={joinPassword}
              onChange={(e) => setJoinPassword(e.target.value)}
              placeholder="Opcional"
              className="tavern-input mt-1 w-full rounded-lg px-3.5 py-2.5"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <TavernButton
              variant="ghost"
              onClick={() => {
                setJoinOpen(false);
                if (inviteCode) void navigate('/', { replace: true });
              }}
            >
              Cancelar
            </TavernButton>
            <TavernButton
              variant="primary"
              loading={busyAction === 'join'}
              onClick={() => void handleJoinRoom()}
            >
              Entrar na mesa
            </TavernButton>
          </div>
        </div>
      </TavernModal>

      {/* Modal: Encontrar Salas Públicas */}
      <TavernModal
        open={browseOpen}
        onClose={() => setBrowseOpen(false)}
        title="Salas públicas na rede"
        subtitle="Escolha uma mesa aberta para entrar imediatamente."
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3 font-ui text-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[#EAD7AD]/70">
              {publicRooms.length} sala{publicRooms.length === 1 ? '' : 's'} encontrada
              {publicRooms.length === 1 ? '' : 's'}
            </span>
            <TavernButton
              size="sm"
              variant="ghost"
              icon={<RefreshIcon size={14} />}
              loading={loadingRooms}
              onClick={() => void loadPublicRooms()}
            >
              Atualizar
            </TavernButton>
          </div>

          {loadingRooms ? (
            <div className="space-y-2 py-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 animate-pulse rounded-xl bg-[#38251B]/50" />
              ))}
            </div>
          ) : publicRooms.length === 0 ? (
            <div className="rounded-xl border border-[#805031]/40 bg-[#17110F]/55 p-6 text-center">
              <p className="text-[#EAD7AD]/80">Nenhuma sala pública aberta neste momento.</p>
              <TavernButton
                variant="primary"
                size="sm"
                className="mt-4"
                onClick={() => {
                  setBrowseOpen(false);
                  setCreateOpen(true);
                }}
              >
                Criar a primeira sala
              </TavernButton>
            </div>
          ) : (
            <div className="space-y-2">
              {publicRooms.map((r) => (
                <div
                  key={r.code}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#805031]/55 bg-[#231711] px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-bold tracking-wider text-[#E8B85C]">
                        {r.code}
                      </span>
                      {r.hasPassword && (
                        <span className="inline-flex items-center gap-1 rounded bg-[#873C42]/50 px-1.5 py-0.5 text-[11px] text-[#EAD7AD]">
                          <LockIcon size={11} /> Senha
                        </span>
                      )}
                      <span className="rounded bg-[#38251B] px-2 py-0.5 text-[11px] text-[#EAD7AD]/80">
                        {r.status === 'lobby' ? 'No lobby' : 'Em partida'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#EAD7AD]/70">
                      Anfitrião: <strong className="text-[#EAD7AD]">{r.hostNickname}</strong> •{' '}
                      <span className="tabular-nums">
                        {r.members}/{r.maxPlayers}
                      </span>{' '}
                      jogadores
                    </p>
                  </div>

                  <TavernButton
                    size="sm"
                    variant={r.status === 'in_game' ? 'secondary' : 'primary'}
                    disabled={r.status === 'lobby' && r.members >= r.maxPlayers}
                    onClick={() => {
                      if (r.hasPassword) {
                        setRoomCodeInput(r.code);
                        setBrowseOpen(false);
                        setJoinOpen(true);
                      } else {
                        void handleJoinRoom(r.code);
                      }
                    }}
                  >
                    {r.status === 'in_game' ? 'Assistir' : 'Entrar'}
                  </TavernButton>
                </div>
              ))}
            </div>
          )}
        </div>
      </TavernModal>

      {/* Modal: Onboarding interativo (primeira visita ou reaberto via Guia rápido) */}
      <OnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
        onPlayBots={() => void handleQuickBots()}
        playBotsLoading={busyAction === 'quick-bots'}
      />
    </div>
  );
}
