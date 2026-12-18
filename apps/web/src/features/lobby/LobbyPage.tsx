import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { DIFFICULTY_DESCRIPTIONS, GAME_MODE_DESCRIPTIONS, PERSONALITY_DESCRIPTIONS } from '@taverna/game-content';
import { DIFFICULTY_IDS, GAME_MODE_IDS, PERSONALITY_IDS } from '@taverna/config';
import type { BotDifficulty, BotPersonality, GameMode } from '@taverna/shared';
import { TopNavBar } from '../../components/TopNavBar.js';
import { TavernButton } from '../../components/TavernButton.js';
import { TavernModal } from '../../components/TavernModal.js';
import { AvatarBadge } from '../../components/AvatarAndCard.js';
import {
  ArrowLeftIcon,
  BoltIcon,
  BotIcon,
  ChatIcon,
  CheckIcon,
  CopyIcon,
  CrownIcon,
  EyeIcon,
  FlameIcon,
  PlusIcon,
  QrIcon,
  SettingsIcon,
  ShieldIcon,
  TrashIcon,
} from '../../components/Icons.js';
import { emitWithAck } from '../../services/socket.js';
import { fetchNetworkSummary, fetchQrCode, type NetworkSummary } from '../../services/api.js';
import { useRoomStore } from '../../stores/useRoomStore.js';
import { useSessionStore } from '../../stores/useSessionStore.js';
import { useChatStore } from '../../stores/useChatStore.js';
import { useToastStore } from '../../stores/useToastStore.js';
import { useGameStore } from '../../stores/useGameStore.js';

export function LobbyPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();

  const room = useRoomStore((s) => s.room);
  const playerId = useSessionStore((s) => s.playerId);
  const messages = useChatStore((s) => s.messages);
  const pushToast = useToastStore((s) => s.pushToast);

  const [chatInput, setChatInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [network, setNetwork] = useState<NetworkSummary | null>(null);
  const [selectedOrigin, setSelectedOrigin] = useState<string>(window.location.origin);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [newBotDiff, setNewBotDiff] = useState<BotDifficulty>('normal');
  const [newBotPers, setNewBotPers] = useState<BotPersonality>('estrategista');

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    void fetchNetworkSummary()
      .then((summary) => {
        setNetwork(summary);
        if (summary.primaryLanUrl) {
          setSelectedOrigin(summary.primaryLanUrl);
        }
      })
      .catch(() => {
        // Fallback silencioso para window.location.origin
      });
  }, []);

  const inviteUrl = useMemo(() => {
    const roomCode = room?.code ?? code ?? '';
    return `${selectedOrigin.replace(/\/$/, '')}/entrar/${roomCode}`;
  }, [selectedOrigin, room?.code, code]);

  useEffect(() => {
    if (!qrOpen || !room?.code) return;
    let active = true;
    setQrLoading(true);
    void fetchQrCode(inviteUrl)
      .then((res) => {
        if (!active) return;
        setQrDataUrl(res.dataUrl);
      })
      .catch(() => {
        if (!active) return;
        setQrDataUrl(null);
      })
      .finally(() => {
        if (active) setQrLoading(false);
      });
    return () => {
      active = false;
    };
  }, [qrOpen, inviteUrl, room?.code]);

  useEffect(() => {
    if (room?.settings.mode === 'caos') {
      setNewBotPers((current) =>
        current === 'mentiroso' || current === 'caotico' || current === 'agressivo'
          ? current
          : 'caotico',
      );
    }
  }, [room?.settings.mode]);

  const selfMember = room?.members.find((m) => m.id === playerId) ?? null;
  const isHost = Boolean(selfMember?.isHost);

  const allHumansReady = useMemo(() => {
    if (!room) return false;
    return room.members.filter((m) => !m.isBot).every((m) => m.ready);
  }, [room]);

  const canStart = Boolean(room && isHost && room.members.length >= 2 && allHumansReady);

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      pushToast('success', 'Link de convite copiado para a área de transferência!');
    } catch {
      pushToast('info', `Compartilhe o código ${room?.code ?? code} ou o link ${inviteUrl}`);
    }
  };

  const handleLeave = async () => {
    setBusy('leave');
    await emitWithAck('room:leave', {});
    setBusy(null);
    useRoomStore.getState().setRoom(null);
    useGameStore.getState().resetGame();
    useChatStore.getState().clearMessages();
    useSessionStore.getState().clearRoom();
    void navigate('/', { replace: true });
  };

  const handleToggleReady = async () => {
    if (!selfMember) return;
    setBusy('ready');
    const ack = await emitWithAck('room:ready', { ready: !selfMember.ready });
    setBusy(null);
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleAddBot = async () => {
    setBusy('bot-add');
    const ack = await emitWithAck('bot:add', {
      difficulty: newBotDiff,
      personality: newBotPers,
    });
    setBusy(null);
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleRemoveBot = async (botId: string) => {
    const ack = await emitWithAck('bot:remove', { botId });
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleUpdateBot = async (
    botId: string,
    patch: { difficulty?: BotDifficulty; personality?: BotPersonality },
  ) => {
    const ack = await emitWithAck('bot:update', { botId, ...patch });
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleKick = async (targetId: string) => {
    const ack = await emitWithAck('room:kick', { playerId: targetId });
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleTransferHost = async (targetId: string) => {
    const ack = await emitWithAck('room:transfer-host', { playerId: targetId });
    if (!ack.ok) pushToast('error', ack.message);
    else pushToast('info', 'Função de anfitrião transferida.');
  };

  const handleUpdateSettings = async (patch: Record<string, unknown>) => {
    const ack = await emitWithAck('room:update-settings', { settings: patch });
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleStartGame = async () => {
    setBusy('start');
    const ack = await emitWithAck('game:start', {});
    setBusy(null);
    if (!ack.ok) pushToast('error', ack.message);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setChatInput('');
    const ack = await emitWithAck('chat:send', { text });
    if (!ack.ok) {
      pushToast('warning', ack.message);
      setChatInput(text);
    }
  };

  if (!room) {
    return (
      <div className="tavern-wood-bg min-h-screen">
        <TopNavBar />
        <main className="mx-auto flex max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
          <div className="tavern-panel w-full rounded-2xl p-6 font-ui">
            <h1 className="font-display text-2xl font-bold text-[#E8B85C]">
              Carregando sala {code}...
            </h1>
            <p className="mt-2 text-sm text-[#EAD7AD]/75">
              Se você acabou de abrir este link, entre pela tela inicial ou aguarde a sincronização.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <TavernButton variant="secondary" onClick={() => void navigate('/')}>
                Ir para o menu inicial
              </TavernButton>
              {code && (
                <TavernButton variant="primary" onClick={() => void navigate(`/entrar/${code}`)}>
                  Entrar nesta sala
                </TavernButton>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  const originOptions = [
    ...(network?.interfaces.map((i) => ({ label: `${i.address} (${i.name})`, url: i.url })) ?? []),
    { label: `Endereço atual (${window.location.host})`, url: window.location.origin },
  ];

  return (
    <div className="tavern-wood-bg min-h-screen pb-10">
      <TopNavBar />
      <main className="mx-auto max-w-6xl px-4 py-6">
        {/* Cabeçalho do Lobby */}
        <div className="tavern-panel mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <TavernButton
              variant="ghost"
              size="sm"
              icon={<ArrowLeftIcon size={16} />}
              loading={busy === 'leave'}
              onClick={handleLeave}
            >
              Sair
            </TavernButton>
            <div>
              <div className="font-ui text-xs uppercase tracking-wider text-[#EAD7AD]/70">
                Código da sala
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-2xl font-bold tracking-[0.22em] text-[#E8B85C]">
                  {room.code}
                </span>
                <span className="rounded-md bg-[#38251B] px-2 py-0.5 font-ui text-xs text-[#EAD7AD]/85 tabular-nums">
                  {room.members.length}/{room.settings.maxPlayers}
                </span>
                {room.spectators > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#517BA3]/55 bg-[#1B2C3D] px-2 py-0.5 font-ui text-xs text-[#C7DDF2] tabular-nums">
                    <EyeIcon size={12} /> {room.spectators}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TavernButton
              variant="secondary"
              size="sm"
              icon={<CopyIcon size={15} />}
              onClick={() => void handleCopyInvite()}
            >
              Copiar link
            </TavernButton>
            <TavernButton
              variant="secondary"
              size="sm"
              icon={<QrIcon size={15} />}
              onClick={() => setQrOpen(true)}
            >
              QR Code LAN
            </TavernButton>
            {isHost ? (
              <TavernButton
                variant="primary"
                size="md"
                loading={busy === 'start'}
                disabled={!canStart}
                onClick={handleStartGame}
                title={
                  room.members.length < 2
                    ? 'Adicione pelo menos 2 participantes para iniciar.'
                    : !allHumansReady
                      ? 'Aguarde todos os jogadores humanos ficarem prontos.'
                      : 'Iniciar partida agora'
                }
              >
                Iniciar partida
              </TavernButton>
            ) : (
              <TavernButton
                variant={selfMember?.ready ? 'success' : 'primary'}
                size="md"
                icon={<CheckIcon size={16} />}
                loading={busy === 'ready'}
                onClick={handleToggleReady}
              >
                {selfMember?.ready ? 'Pronto!' : 'Marcar pronto'}
              </TavernButton>
            )}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
          {/* Coluna Esquerda: Mesa de Participantes + Gestão de Bots */}
          <div className="space-y-6">
            <section className="tavern-panel rounded-2xl p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-[#E8B85C]">
                  Participantes à mesa
                </h2>
                {!allHumansReady && (
                  <span className="font-ui text-xs text-[#E8B85C]/85">
                    Aguardando todos ficarem prontos...
                  </span>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {room.members.map((member) => {
                  const isSelf = member.id === playerId;
                  return (
                    <div
                      key={member.id}
                      className={`rounded-xl border p-3.5 font-ui ${
                        isSelf
                          ? 'border-[#E8B85C]/65 bg-[#332218]'
                          : 'border-[#805031]/45 bg-[#201610]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarBadge
                            avatar={member.avatar}
                            name={member.nickname}
                            isBot={member.isBot}
                            size="md"
                            highlight={member.isHost}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-semibold text-[#EAD7AD]">
                                {member.nickname}
                              </span>
                              {member.isHost && (
                                <span
                                  className="inline-flex items-center gap-0.5 rounded bg-[#E8B85C]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#E8B85C]"
                                  title="Anfitrião"
                                >
                                  <CrownIcon size={11} /> Host
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#EAD7AD]/70">
                              <span
                                className={`inline-block h-2 w-2 rounded-full ${
                                  member.connected ? 'bg-[#526A49]' : 'bg-[#873C42]'
                                }`}
                              />
                              <span>{member.connected ? 'Online' : 'Desconectado'}</span>
                              <span>•</span>
                              <span
                                className={
                                  member.ready ? 'text-[#8EC07C] font-medium' : 'text-[#EAD7AD]/60'
                                }
                              >
                                {member.ready ? 'Pronto' : 'Aguardando'}
                              </span>
                            </div>
                          </div>
                        </div>

                        {isHost && !isSelf && (
                          <div className="flex items-center gap-1">
                            {!member.isBot && member.connected && (
                              <button
                                type="button"
                                onClick={() => void handleTransferHost(member.id)}
                                title="Transferir anfitrião"
                                aria-label={`Transferir anfitrião para ${member.nickname}`}
                                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#805031]/50 bg-[#17110F]/60 text-[#E8B85C] hover:border-[#E8B85C]"
                              >
                                <CrownIcon size={14} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                member.isBot
                                  ? void handleRemoveBot(member.id)
                                  : void handleKick(member.id)
                              }
                              title={member.isBot ? 'Remover bot' : 'Expulsar jogador'}
                              aria-label={
                                member.isBot
                                  ? `Remover bot ${member.nickname}`
                                  : `Expulsar ${member.nickname}`
                              }
                              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#873C42]/60 bg-[#2C1517] text-[#E3848B] hover:border-[#E3848B]"
                            >
                              <TrashIcon size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Controles individuais do Bot */}
                      {member.isBot && (
                        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#805031]/30 pt-2.5">
                          <select
                            aria-label={`Dificuldade de ${member.nickname}`}
                            disabled={!isHost}
                            value={member.botDifficulty ?? 'normal'}
                            onChange={(e) =>
                              void handleUpdateBot(member.id, {
                                difficulty: e.target.value as BotDifficulty,
                              })
                            }
                            className="tavern-input rounded-lg px-2 py-1.5 text-xs disabled:opacity-60"
                          >
                            {DIFFICULTY_IDS.map((d) => (
                              <option key={d} value={d}>
                                {DIFFICULTY_DESCRIPTIONS[d].name}
                              </option>
                            ))}
                          </select>
                          <select
                            aria-label={`Personalidade de ${member.nickname}`}
                            disabled={!isHost}
                            value={member.botPersonality ?? 'estrategista'}
                            onChange={(e) =>
                              void handleUpdateBot(member.id, {
                                personality: e.target.value as BotPersonality,
                              })
                            }
                            className="tavern-input rounded-lg px-2 py-1.5 text-xs disabled:opacity-60"
                          >
                            {PERSONALITY_IDS.map((p) => (
                              <option key={p} value={p}>
                                {PERSONALITY_DESCRIPTIONS[p].name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Barra de adicionar Bot (Host) */}
              {isHost && room.members.length < room.settings.maxPlayers && (
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#805031]/40 bg-[#17110F]/65 p-3 font-ui">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E8B85C]">
                    <BotIcon size={16} /> Adicionar bot:
                  </span>
                  <select
                    aria-label="Dificuldade do novo bot"
                    value={newBotDiff}
                    onChange={(e) => setNewBotDiff(e.target.value as BotDifficulty)}
                    className="tavern-input rounded-lg px-2.5 py-2 text-xs"
                  >
                    {DIFFICULTY_IDS.map((d) => (
                      <option key={d} value={d}>
                        {DIFFICULTY_DESCRIPTIONS[d].name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Personalidade do novo bot"
                    value={newBotPers}
                    onChange={(e) => setNewBotPers(e.target.value as BotPersonality)}
                    className="tavern-input rounded-lg px-2.5 py-2 text-xs"
                  >
                    {PERSONALITY_IDS.map((p) => (
                      <option key={p} value={p}>
                        {PERSONALITY_DESCRIPTIONS[p].name}
                      </option>
                    ))}
                  </select>
                  <TavernButton
                    size="sm"
                    variant="secondary"
                    icon={<PlusIcon size={14} />}
                    loading={busy === 'bot-add'}
                    onClick={handleAddBot}
                  >
                    Adicionar
                  </TavernButton>
                </div>
              )}
            </section>

            {/* Configurações da Partida */}
            <section className="tavern-panel rounded-2xl p-5 font-ui">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-xl font-bold text-[#E8B85C]">
                  <SettingsIcon size={19} /> Configurações da partida
                </h2>
                {!isHost && (
                  <span className="text-xs text-[#EAD7AD]/60">Somente o anfitrião pode editar</span>
                )}
              </div>

              {/* Seletor de Modo de Jogo */}
              <div className="mb-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#EAD7AD]/80">
                    Modo de jogo
                  </span>
                  <span className="text-xs text-[#E8B85C]">
                    Ativo: <strong>{GAME_MODE_DESCRIPTIONS[room.settings.mode].name}</strong>
                  </span>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Modo de jogo"
                  className="grid gap-2.5 sm:grid-cols-3"
                >
                  {GAME_MODE_IDS.map((modeId: GameMode) => {
                    const desc = GAME_MODE_DESCRIPTIONS[modeId];
                    const active = room.settings.mode === modeId;
                    const ModeIcon =
                      modeId === 'relampago'
                        ? BoltIcon
                        : modeId === 'caos'
                          ? FlameIcon
                          : ShieldIcon;
                    return (
                      <button
                        key={modeId}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={!isHost}
                        onClick={() => void handleUpdateSettings({ mode: modeId })}
                        className={`flex min-h-[44px] flex-col items-start rounded-xl border p-3 text-left transition-colors disabled:cursor-default ${
                          active
                            ? modeId === 'caos'
                              ? 'border-[#E06A72] bg-[#3A171C]/90 text-[#FFF2D4] ring-1 ring-[#E06A72]/70'
                              : modeId === 'relampago'
                                ? 'border-[#F6D884] bg-[#3B2611]/90 text-[#FFF2D4] ring-1 ring-[#F6D884]/70'
                                : 'border-[#E8B85C] bg-[#332218] text-[#FFF2D4] ring-1 ring-[#E8B85C]/65'
                            : 'border-[#805031]/45 bg-[#17110F]/65 text-[#EAD7AD]/80 hover:border-[#C6923D]/70 hover:bg-[#241711]/85'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#F4D382]">
                            <ModeIcon size={15} />
                            {desc.name}
                          </span>
                          {active && (
                            <span className="rounded bg-[#E8B85C]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#F8DF96]">
                              Ativo
                            </span>
                          )}
                        </div>
                        <span className="mt-1 text-[11px] font-medium text-[#EAD7AD]/90">
                          {desc.tagline}
                        </span>
                        <ul className="mt-1.5 space-y-0.5 text-[10px] text-[#EAD7AD]/70">
                          {desc.highlights.map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      </button>
                    );
                  })}
                </div>

                <p className="mt-2.5 rounded-xl border border-[#805031]/35 bg-[#17110F]/55 px-3 py-2 text-xs text-[#EAD7AD]/85">
                  <strong className="text-[#E8B85C]">
                    {GAME_MODE_DESCRIPTIONS[room.settings.mode].name}:
                  </strong>{' '}
                  {GAME_MODE_DESCRIPTIONS[room.settings.mode].description}
                </p>
              </div>

              <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="cfg-max" className="block text-xs text-[#EAD7AD]/75">
                    Máx. jogadores
                  </label>
                  <select
                    id="cfg-max"
                    disabled={!isHost}
                    value={room.settings.maxPlayers}
                    onChange={(e) =>
                      void handleUpdateSettings({ maxPlayers: Number(e.target.value) })
                    }
                    className="tavern-input mt-1 w-full rounded-lg px-3 py-2 text-xs disabled:opacity-60"
                  >
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n} disabled={n < room.members.length}>
                        {n} jogadores
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cfg-turn" className="block text-xs text-[#EAD7AD]/75">
                    Tempo de turno (s)
                  </label>
                  <select
                    id="cfg-turn"
                    disabled={!isHost}
                    value={room.settings.turnSeconds}
                    onChange={(e) =>
                      void handleUpdateSettings({ turnSeconds: Number(e.target.value) })
                    }
                    className="tavern-input mt-1 w-full rounded-lg px-3 py-2 text-xs disabled:opacity-60"
                  >
                    {[15, 20, 30, 45, 60, 90].map((s) => (
                      <option key={s} value={s}>
                        {s} segundos
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cfg-react" className="block text-xs text-[#EAD7AD]/75">
                    Tempo de reação (s)
                  </label>
                  <select
                    id="cfg-react"
                    disabled={!isHost}
                    value={room.settings.reactionSeconds}
                    onChange={(e) =>
                      void handleUpdateSettings({ reactionSeconds: Number(e.target.value) })
                    }
                    className="tavern-input mt-1 w-full rounded-lg px-3 py-2 text-xs disabled:opacity-60"
                  >
                    {[5, 7, 8, 10, 15, 20, 30].map((s) => (
                      <option key={s} value={s}>
                        {s} segundos
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cfg-dur" className="block text-xs text-[#EAD7AD]/75">
                    Duração máxima (min)
                  </label>
                  <select
                    id="cfg-dur"
                    disabled={!isHost}
                    value={room.settings.maxDurationMinutes}
                    onChange={(e) =>
                      void handleUpdateSettings({ maxDurationMinutes: Number(e.target.value) })
                    }
                    className="tavern-input mt-1 w-full rounded-lg px-3 py-2 text-xs disabled:opacity-60"
                  >
                    {[5, 10, 15, 20, 30, 45].map((m) => (
                      <option key={m} value={m}>
                        {m} minutos
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center justify-between rounded-xl border border-[#805031]/40 bg-[#17110F]/55 px-3 py-2.5 text-xs">
                  <span>
                    Eventos aleatórios
                    {room.settings.mode === 'caos' && (
                      <span className="ml-1 text-[10px] text-[#E8B85C]">(Caos)</span>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    disabled={!isHost || room.settings.mode === 'caos'}
                    checked={room.settings.mode === 'caos' ? true : room.settings.randomEvents}
                    onChange={(e) =>
                      void handleUpdateSettings({ randomEvents: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#E8B85C]"
                  />
                </label>

                <label className="flex items-center justify-between rounded-xl border border-[#805031]/40 bg-[#17110F]/55 px-3 py-2.5 text-xs">
                  <span>Chat habilitado</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={room.settings.chatEnabled}
                    onChange={(e) =>
                      void handleUpdateSettings({ chatEnabled: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#E8B85C]"
                  />
                </label>
              </div>
            </section>
          </div>

          {/* Coluna Direita: Chat em Tempo Real */}
          <aside className="tavern-panel flex h-[480px] flex-col rounded-2xl p-4 lg:h-auto lg:min-h-[540px]">
            <div className="mb-3 flex items-center gap-2 border-b border-[#805031]/40 pb-2.5">
              <ChatIcon size={18} className="text-[#E8B85C]" />
              <h2 className="font-display text-lg font-bold text-[#E8B85C]">Chat da taverna</h2>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto pr-1 font-ui text-xs">
              {messages.length === 0 ? (
                <p className="py-8 text-center text-[#EAD7AD]/55">
                  Nenhuma conversa ainda. Combine a partida ou provoque os adversários!
                </p>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className="rounded-xl border border-[#805031]/30 bg-[#17110F]/65 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#E8B85C]">
                        {msg.nickname}
                        {msg.isBot && (
                          <span className="ml-1 rounded bg-[#517BA3]/35 px-1 py-0.5 text-[9px] text-[#EAD7AD]">
                            BOT
                          </span>
                        )}
                      </span>
                      <span className="text-[10px] text-[#EAD7AD]/45 tabular-nums">
                        {new Date(msg.at).toLocaleTimeString('pt-BR', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-[#EAD7AD]/90">{msg.text}</p>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={handleSendChat} className="mt-3 flex gap-2">
              <input
                type="text"
                maxLength={200}
                disabled={!room.settings.chatEnabled}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  room.settings.chatEnabled ? 'Escreva uma mensagem...' : 'Chat desativado'
                }
                className="tavern-input flex-1 rounded-lg px-3 py-2 text-xs disabled:opacity-50"
              />
              <TavernButton
                type="submit"
                size="sm"
                variant="primary"
                disabled={!room.settings.chatEnabled || !chatInput.trim()}
              >
                Enviar
              </TavernButton>
            </form>
          </aside>
        </div>
      </main>

      {/* Modal QR Code LAN */}
      <TavernModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title="Convidar pela rede local (LAN)"
        subtitle="Aponte a câmera do celular na mesma rede Wi-Fi para entrar direto na sala."
      >
        <div className="space-y-4 font-ui text-sm">
          <div>
            <label htmlFor="lan-origin" className="block text-xs text-[#EAD7AD]/75">
              Endereço de rede do servidor
            </label>
            <select
              id="lan-origin"
              value={selectedOrigin}
              onChange={(e) => setSelectedOrigin(e.target.value)}
              className="tavern-input mt-1 w-full rounded-lg px-3 py-2 text-xs"
            >
              {originOptions.map((opt) => (
                <option key={opt.url} value={opt.url}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col items-center rounded-2xl border border-[#805031]/55 bg-[#EAD7AD] p-5 text-[#17110F]">
            {qrLoading ? (
              <div className="h-52 w-52 animate-pulse rounded-xl bg-[#38251B]/20" />
            ) : qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code para entrar na sala ${room.code}`}
                className="h-52 w-52 rounded-lg"
              />
            ) : (
              <p className="py-16 text-xs text-[#873C42]">Não foi possível gerar o QR Code.</p>
            )}
            <div className="mt-3 font-mono text-xs break-all text-center font-semibold">
              {inviteUrl}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <TavernButton variant="secondary" icon={<CopyIcon size={15} />} onClick={handleCopyInvite}>
              Copiar link
            </TavernButton>
            <TavernButton variant="primary" onClick={() => setQrOpen(false)}>
              Fechar
            </TavernButton>
          </div>
        </div>
      </TavernModal>
    </div>
  );
}
