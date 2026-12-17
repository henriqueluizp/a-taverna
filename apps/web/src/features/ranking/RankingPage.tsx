import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ACHIEVEMENTS } from '@taverna/game-content';
import type { PlayerRankingEntry } from '@taverna/shared';
import { TopNavBar } from '../../components/TopNavBar.js';
import { AvatarBadge } from '../../components/AvatarAndCard.js';
import { ArrowLeftIcon, CrownIcon, TrophyIcon } from '../../components/Icons.js';
import { fetchRanking } from '../../services/api.js';

type RankingTab = 'geral' | 'semanal' | 'bots' | 'conquistas';

export function RankingPage() {
  const [tab, setTab] = useState<RankingTab>('geral');
  const [loading, setLoading] = useState(false);
  const [entries, setEntries] = useState<PlayerRankingEntry[]>([]);
  const [unlocked, setUnlocked] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (tab === 'conquistas') return;
    let active = true;
    setLoading(true);
    void fetchRanking(tab).then((res) => {
      if (!active) return;
      setEntries(res.entries);
      setUnlocked(res.unlockedAchievements ?? []);
      setStatusMessage(res.available ? null : (res.message ?? null));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [tab]);

  const tabs: { id: RankingTab; label: string }[] = [
    { id: 'geral', label: 'Geral' },
    { id: 'semanal', label: 'Semanal' },
    { id: 'bots', label: 'vs. Bots' },
    { id: 'conquistas', label: 'Conquistas' },
  ];

  return (
    <div className="tavern-wood-bg min-h-screen">
      <TopNavBar />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 font-display text-3xl font-bold text-[#E8B85C]">
              <TrophyIcon size={28} /> Mural da Taverna
            </h1>
            <p className="mt-1 font-ui text-sm text-[#EAD7AD]/80">
              Classificação dos maiores estrategistas e conquistadores de ouro.
            </p>
          </div>
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#805031]/60 bg-[#2C1D15] px-4 py-2 font-ui text-sm text-[#EAD7AD] hover:border-[#E8B85C]"
          >
            <ArrowLeftIcon size={16} />
            Voltar
          </Link>
        </div>

        {/* Abas */}
        <div className="mb-5 flex flex-wrap gap-2" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] rounded-xl px-4 py-2 font-ui text-sm font-medium transition-colors ${
                tab === t.id
                  ? 'bg-[#E8B85C] text-[#17110F] font-semibold'
                  : 'border border-[#805031]/55 bg-[#261A13] text-[#EAD7AD] hover:border-[#E8B85C]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'conquistas' ? (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ACHIEVEMENTS.map((ach) => {
              const isUnlocked = unlocked.includes(ach.id);
              return (
                <div
                  key={ach.id}
                  className={`tavern-card-surface rounded-2xl p-4 font-ui ${
                    isUnlocked ? 'border-[#E8B85C]' : 'opacity-80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#38251B] text-[#E8B85C]">
                      <CrownIcon size={20} />
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isUnlocked
                          ? 'bg-[#526A49] text-[#EAD7AD]'
                          : 'bg-[#17110F] text-[#EAD7AD]/60'
                      }`}
                    >
                      {isUnlocked ? 'Desbloqueada' : 'Bloqueada'}
                    </span>
                  </div>
                  <h2 className="mt-3 font-display text-lg font-bold text-[#E8B85C]">{ach.name}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#EAD7AD]/80">
                    {ach.description}
                  </p>
                </div>
              );
            })}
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
                    'Complete partidas para aparecer no ranking da taverna e acompanhar sua taxa de blefes e desafios.'}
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
                      <th className="py-3">Sequência</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#805031]/25">
                    {entries.map((entry, idx) => (
                      <tr key={entry.playerId} className="hover:bg-[#38251B]/35">
                        <td className="py-3 pr-3 font-display font-bold text-[#E8B85C] tabular-nums">
                          {idx + 1}º
                        </td>
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2.5">
                            <AvatarBadge avatar={entry.avatar} name={entry.nickname} size="sm" />
                            <span className="font-medium text-[#EAD7AD]">{entry.nickname}</span>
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
                        <td className="py-3 tabular-nums">{entry.winStreak}</td>
                      </tr>
                    ))}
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
