import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ACHIEVEMENTS } from '@taverna/game-content';
import { TopNavBar } from '../../components/TopNavBar.js';
import { AvatarBadge } from '../../components/AvatarAndCard.js';
import {
  ArrowLeftIcon,
  BotIcon,
  CheckIcon,
  ClockIcon,
  CoinIcon,
  CrownIcon,
  FlameIcon,
  LockIcon,
  RefreshIcon,
  ScrollIcon,
  SwordIcon,
  TrophyIcon,
  UsersIcon,
} from '../../components/Icons.js';
import {
  fetchMyProfile,
  fetchRanking,
  fetchRecentMatches,
  type MatchHistorySummary,
  type PlayerCategoryStats,
  type PlayerProfileResponse,
  type RankingEntryDetail,
  type RankingScope,
} from '../../services/api.js';
import { useSessionStore } from '../../stores/useSessionStore.js';

type RankingTab = 'global' | 'weekly' | 'bots' | 'historico' | 'conquistas';

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return m > 0 ? `${m}m ${s.toString().padStart(2, '0')}s` : `${s}s`;
}

function formatDateTime(timestampMs: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return '';
  }
}

function CategorySummaryCard({
  title,
  subtitle,
  stats,
  icon,
}: {
  title: string;
  subtitle: string;
  stats: PlayerCategoryStats;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[#805031]/45 bg-[#17110F]/65 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[#E8B85C]">{icon}</span>
          <div>
            <h3 className="font-display text-sm font-bold text-[#E8B85C]">{title}</h3>
            <p className="text-[11px] text-[#EAD7AD]/70">{subtitle}</p>
          </div>
        </div>
        <span className="rounded-full bg-[#38251B] px-2.5 py-0.5 font-ui text-xs font-semibold text-[#EAD7AD] tabular-nums">
          {Math.round(stats.winRate * 100)}% vitórias
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <div className="rounded-lg bg-[#261A13]/85 px-2.5 py-2">
          <dt className="text-[#EAD7AD]/65">Vitórias</dt>
          <dd className="mt-0.5 font-display text-base font-bold text-[#EAD7AD] tabular-nums">
            {stats.wins}/{stats.matchesPlayed}
          </dd>
        </div>
        <div className="rounded-lg bg-[#261A13]/85 px-2.5 py-2">
          <dt className="text-[#EAD7AD]/65">Blefe</dt>
          <dd className="mt-0.5 font-display text-base font-bold text-[#EAD7AD] tabular-nums">
            {Math.round(stats.bluffSuccessRate * 100)}%
          </dd>
        </div>
        <div className="rounded-lg bg-[#261A13]/85 px-2.5 py-2">
          <dt className="text-[#EAD7AD]/65">Desafios</dt>
          <dd className="mt-0.5 font-display text-base font-bold text-[#EAD7AD] tabular-nums">
            {Math.round(stats.challengeSuccessRate * 100)}%
          </dd>
        </div>
        <div className="rounded-lg bg-[#261A13]/85 px-2.5 py-2">
          <dt className="text-[#EAD7AD]/65">Sequência</dt>
          <dd className="mt-0.5 font-display text-base font-bold text-[#E8B85C] tabular-nums">
            {stats.currentStreak} <span className="text-[11px] text-[#EAD7AD]/65">(max {stats.bestStreak})</span>
          </dd>
        </div>
      </dl>

      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] text-[#EAD7AD]/75 tabular-nums">
        <span className="inline-flex items-center gap-1">
          <CoinIcon size={13} className="text-[#E8B85C]" /> {stats.goldEarned} ouro acumulado
        </span>
        <span className="inline-flex items-center gap-1">
          <SwordIcon size={13} className="text-[#873C42]" /> {stats.eliminations} eliminações
        </span>
      </div>
    </div>
  );
}

export function RankingPage() {
  const deviceToken = useSessionStore((s) => s.deviceToken);
  const [tab, setTab] = useState<RankingTab>('global');
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState<RankingEntryDetail[]>([]);
  const [matches, setMatches] = useState<MatchHistorySummary[]>([]);
  const [profile, setProfile] = useState<PlayerProfileResponse | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const handleRefresh = useCallback(() => {
    setRefreshTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    setProfileLoading(true);
    void fetchMyProfile(deviceToken).then((res) => {
      if (!active) return;
      setProfile(res.profile);
      setProfileLoading(false);
    });
    return () => {
      active = false;
    };
  }, [deviceToken, refreshTick]);

  useEffect(() => {
    if (tab === 'conquistas') {
      setStatusMessage(null);
      return;
    }

    let active = true;
    setLoading(true);
    setStatusMessage(null);

    if (tab === 'historico') {
      void fetchRecentMatches(30).then((res) => {
        if (!active) return;
        setMatches(res.matches);
        setStatusMessage(res.available ? null : (res.message ?? null));
        setLoading(false);
      });
    } else {
      const scope: RankingScope = tab;
      void fetchRanking(scope, deviceToken).then((res) => {
        if (!active) return;
        setEntries(res.entries);
        setStatusMessage(res.available ? null : (res.message ?? null));
        setLoading(false);
      });
    }

    return () => {
      active = false;
    };
  }, [tab, deviceToken, refreshTick]);

  const unlockedMap = new Map(
    (profile?.achievements ?? []).map((a) => [a.achievementId, a.unlockedAt]),
  );

  const tabs: { id: RankingTab; label: string; icon: React.ReactNode }[] = [
    { id: 'global', label: 'Geral (Humanos)', icon: <TrophyIcon size={15} /> },
    { id: 'weekly', label: 'Semanal', icon: <FlameIcon size={15} /> },
    { id: 'bots', label: 'vs. Bots', icon: <BotIcon size={15} /> },
    { id: 'historico', label: 'Histórico', icon: <ScrollIcon size={15} /> },
    { id: 'conquistas', label: 'Conquistas', icon: <CrownIcon size={15} /> },
  ];

  return (
    <div className="tavern-wood-bg min-h-screen">
      <TopNavBar />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 font-display text-3xl font-bold text-[#FFF4DC] tavern-title-shadow">
              <TrophyIcon size={28} className="text-[#F4D382]" /> Mural da Taverna
            </h1>
            <p className="mt-1 font-ui text-sm text-[#EAD7AD]/80">
              Classificação persistente, histórico de partidas e conquistas dos frequentadores.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefresh}
              aria-label="Atualizar mural"
              className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[#805031]/60 bg-[#2C1D15] px-3.5 py-2 font-ui text-sm text-[#EAD7AD] transition-colors hover:border-[#E8B85C] focus-visible:outline-2 focus-visible:outline-[#E8B85C]"
            >
              <RefreshIcon size={16} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#805031]/60 bg-[#2C1D15] px-4 py-2 font-ui text-sm text-[#EAD7AD] transition-colors hover:border-[#E8B85C] focus-visible:outline-2 focus-visible:outline-[#E8B85C]"
            >
              <ArrowLeftIcon size={16} />
              Voltar
            </Link>
          </div>
        </div>

        {/* Resumo do jogador local */}
        <section
          aria-label="Seu perfil na taverna"
          className="tavern-panel mb-6 rounded-2xl p-5 font-ui"
        >
          {profileLoading ? (
            <div className="h-28 animate-pulse rounded-xl bg-[#38251B]/50" />
          ) : profile ? (
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AvatarBadge
                    avatar={profile.player.avatar}
                    name={profile.player.nickname}
                    size="md"
                  />
                  <div>
                    <p className="text-xs uppercase tracking-wide text-[#EAD7AD]/65">Seu Perfil</p>
                    <h2 className="font-display text-xl font-bold text-[#E8B85C]">
                      {profile.player.nickname}
                    </h2>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-[#805031]/50 bg-[#261A13] px-3.5 py-2 text-xs text-[#EAD7AD] tabular-nums">
                  <CrownIcon size={16} className="text-[#E8B85C]" />
                  <span>
                    <strong className="text-[#E8B85C]">{profile.achievements.length}</strong> /{' '}
                    {ACHIEVEMENTS.length} conquistas
                  </span>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <CategorySummaryCard
                  title="Competitivo (Humanos)"
                  subtitle="Partidas com 2 ou mais humanos"
                  stats={profile.competitive}
                  icon={<UsersIcon size={17} />}
                />
                <CategorySummaryCard
                  title="Treino contra Bots"
                  subtitle="Partidas solo contra a IA da taverna"
                  stats={profile.bots}
                  icon={<BotIcon size={17} />}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#EAD7AD]/80">
              <div>
                <h2 className="font-display text-base font-bold text-[#E8B85C]">
                  Seu perfil ainda está em branco
                </h2>
                <p className="mt-0.5 text-xs text-[#EAD7AD]/75">
                  Entre em uma sala ou conclua sua primeira partida para salvar estatísticas e
                  desbloquear conquistas neste dispositivo.
                </p>
              </div>
              <Link
                to="/"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-[#E8B85C] px-4 py-2 font-ui text-sm font-semibold text-[#17110F] transition-colors hover:bg-[#f0c774]"
              >
                Jogar agora
              </Link>
            </div>
          )}
        </section>

        {/* Abas */}
        <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Seções do mural">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-4 py-2 font-ui text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#E8B85C] ${
                tab === t.id
                  ? 'bg-[#E8B85C] font-semibold text-[#17110F]'
                  : 'border border-[#805031]/55 bg-[#261A13] text-[#EAD7AD] hover:border-[#E8B85C]'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Conteúdo da aba */}
        {tab === 'conquistas' ? (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ACHIEVEMENTS.map((ach) => {
              const unlockedAt = unlockedMap.get(ach.id);
              const isUnlocked = unlockedAt !== undefined;
              return (
                <article
                  key={ach.id}
                  className={`tavern-card-surface rounded-2xl p-4 font-ui ${
                    isUnlocked ? 'border-[#E8B85C]' : 'opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        isUnlocked
                          ? 'bg-[#E8B85C]/20 text-[#E8B85C]'
                          : 'bg-[#38251B] text-[#EAD7AD]/50'
                      }`}
                    >
                      {isUnlocked ? <CrownIcon size={20} /> : <LockIcon size={18} />}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isUnlocked
                          ? 'bg-[#526A49] text-[#EAD7AD]'
                          : 'bg-[#17110F] text-[#EAD7AD]/60'
                      }`}
                    >
                      {isUnlocked ? (
                        <>
                          <CheckIcon size={12} /> Desbloqueada
                        </>
                      ) : (
                        'Bloqueada'
                      )}
                    </span>
                  </div>
                  <h2 className="mt-3 font-display text-lg font-bold text-[#E8B85C]">{ach.name}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#EAD7AD]/80">
                    {ach.description}
                  </p>
                  {isUnlocked && unlockedAt > 0 && (
                    <p className="mt-2.5 text-[11px] text-[#E8B85C]/80 tabular-nums">
                      Conquistada em {formatDateTime(unlockedAt)}
                    </p>
                  )}
                </article>
              );
            })}
          </section>
        ) : tab === 'historico' ? (
          <section className="tavern-panel rounded-2xl p-5 font-ui">
            {loading ? (
              <div className="space-y-2 py-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-20 animate-pulse rounded-xl bg-[#38251B]/50" />
                ))}
              </div>
            ) : matches.length === 0 ? (
              <div className="rounded-xl border border-[#805031]/40 bg-[#17110F]/60 p-8 text-center">
                <ScrollIcon size={34} className="mx-auto text-[#E8B85C]/70" />
                <h2 className="mt-3 font-display text-lg font-bold text-[#E8B85C]">
                  Nenhuma partida registrada ainda
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#EAD7AD]/75">
                  {statusMessage ??
                    'Assim que uma partida terminar, ela aparecerá aqui com vencedor, duração e estatísticas.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {matches.map((m) => (
                  <article
                    key={m.id}
                    className="rounded-xl border border-[#805031]/45 bg-[#17110F]/65 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#38251B] px-2 py-0.5 font-mono text-xs font-semibold text-[#E8B85C]">
                          {m.roomCode}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            m.isCompetitive
                              ? 'bg-[#526A49]/80 text-[#EAD7AD]'
                              : 'bg-[#517BA3]/35 text-[#EAD7AD]'
                          }`}
                        >
                          {m.isCompetitive ? 'Competitivo' : 'vs. Bots'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs text-[#EAD7AD]/75 tabular-nums">
                          <ClockIcon size={13} /> {formatDuration(m.durationSeconds)}
                        </span>
                        <span className="text-xs text-[#EAD7AD]/65 tabular-nums">
                          {m.totalRounds} {m.totalRounds === 1 ? 'rodada' : 'rodadas'}
                        </span>
                      </div>
                      <span className="text-xs text-[#EAD7AD]/65 tabular-nums">
                        {formatDateTime(m.finishedAt)}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
                      <CrownIcon size={16} className="text-[#E8B85C]" />
                      <span className="text-[#EAD7AD]/75">Vencedor:</span>
                      <strong className="text-[#E8B85C]">{m.winnerNickname}</strong>
                      {m.winnerIsBot && (
                        <span className="rounded bg-[#38251B] px-1.5 py-0.5 text-[10px] uppercase text-[#EAD7AD]/75">
                          Bot
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      {m.players.map((p) => (
                        <span
                          key={`${m.id}-${p.playerId}`}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                            p.won
                              ? 'border-[#E8B85C]/70 bg-[#38251B]/80 text-[#E8B85C]'
                              : 'border-[#805031]/35 bg-[#261A13]/70 text-[#EAD7AD]/80'
                          }`}
                        >
                          <span className="font-semibold tabular-nums">{p.placement}º</span>
                          <span>{p.nickname}</span>
                          {p.isBot && <BotIcon size={12} className="opacity-70" />}
                        </span>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="tavern-panel rounded-2xl p-5">
            {loading ? (
              <div className="space-y-2 py-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-xl bg-[#38251B]/50" />
                ))}
              </div>
            ) : entries.length === 0 ? (
              <div className="rounded-xl border border-[#805031]/40 bg-[#17110F]/60 p-8 text-center font-ui">
                <TrophyIcon size={34} className="mx-auto text-[#E8B85C]/70" />
                <h2 className="mt-3 font-display text-lg font-bold text-[#E8B85C]">
                  Ainda sem registros neste mural
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#EAD7AD]/75">
                  {statusMessage ??
                    (tab === 'bots'
                      ? 'Conclua partidas contra os bots da taverna para aparecer neste ranking.'
                      : 'Complete partidas com 2 ou mais jogadores humanos para disputar o ranking competitivo.')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left font-ui text-sm">
                  <thead className="border-b border-[#805031]/50 text-xs uppercase text-[#EAD7AD]/70">
                    <tr>
                      <th className="py-3 pr-3">#</th>
                      <th className="py-3 pr-3">Jogador</th>
                      <th className="py-3 pr-3">Vitórias</th>
                      <th className="py-3 pr-3">Taxa</th>
                      <th className="py-3 pr-3">Blefe</th>
                      <th className="py-3 pr-3">Desafios</th>
                      <th className="py-3">Sequência</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#805031]/25">
                    {entries.map((entry, idx) => {
                      const isMe = profile?.player.id === entry.playerId;
                      return (
                        <tr
                          key={entry.playerId}
                          className={
                            isMe ? 'bg-[#E8B85C]/10 hover:bg-[#E8B85C]/15' : 'hover:bg-[#38251B]/35'
                          }
                        >
                          <td className="py-3 pr-3 font-display font-bold text-[#E8B85C] tabular-nums">
                            {idx + 1}º
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2.5">
                              <AvatarBadge avatar={entry.avatar} name={entry.nickname} size="sm" />
                              <span className="font-medium text-[#EAD7AD]">
                                {entry.nickname}
                                {isMe && (
                                  <span className="ml-2 rounded bg-[#E8B85C]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#E8B85C]">
                                    Você
                                  </span>
                                )}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pr-3 tabular-nums">
                            {entry.wins}/{entry.matchesPlayed}
                          </td>
                          <td className="py-3 pr-3 tabular-nums">
                            {Math.round(entry.winRate * 100)}%
                          </td>
                          <td className="py-3 pr-3 tabular-nums">
                            {Math.round(entry.bluffSuccessRate * 100)}%
                          </td>
                          <td className="py-3 pr-3 tabular-nums">
                            {Math.round(entry.challengeSuccessRate * 100)}%
                          </td>
                          <td className="py-3 tabular-nums">
                            {entry.winStreak}
                            {typeof entry.bestStreak === 'number' && entry.bestStreak > entry.winStreak && (
                              <span className="ml-1 text-xs text-[#EAD7AD]/60">
                                (max {entry.bestStreak})
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
