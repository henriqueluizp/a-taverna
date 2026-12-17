import { motion } from 'motion/react';
import type { CharacterId, MatchStats, PlayerId, PublicGameState } from '@taverna/shared';
import { CHARACTERS } from '@taverna/game-content';
import { TavernModal } from '../../components/TavernModal.js';
import { TavernButton } from '../../components/TavernButton.js';
import { AvatarBadge, CharacterCard, CharacterEmblem } from '../../components/AvatarAndCard.js';
import { CrownIcon, EyeIcon, SparkleIcon, SwordIcon, TrophyIcon } from '../../components/Icons.js';
import { CHARACTER_SIGNATURE_META } from '../../animations/tableAnimations.js';
import type { ActiveEventBanner, FinishedMatchSummary } from '../../stores/useGameStore.js';
import { useSettingsStore } from '../../stores/useSettingsStore.js';

export function CardDetailModal({
  character,
  canPlayNow = false,
  playDisabledReason,
  busy = false,
  onPlayAbility,
  onClose,
}: {
  character: CharacterId | null;
  canPlayNow?: boolean;
  playDisabledReason?: string;
  busy?: boolean;
  onPlayAbility?: () => void;
  onClose: () => void;
}) {
  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  if (!character) return null;
  const def = CHARACTERS[character];
  const sig = CHARACTER_SIGNATURE_META[character];
  return (
    <TavernModal
      open
      onClose={onClose}
      title={`${def.name} — ${def.title}`}
      subtitle={def.personality}
      maxWidthClass="max-w-md"
    >
      <div className="flex flex-col items-center gap-4 font-ui text-sm">
        <div className="relative flex items-center justify-center p-2">
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-1.5 rounded-2xl blur-md ${
              reducedMotion ? 'opacity-50' : 'tavern-signature-aura'
            }`}
            style={{
              background: `radial-gradient(circle at 50% 45%, ${sig.primary}70 0%, ${sig.secondary}38 55%, transparent 78%)`,
            }}
          />
          <div
            className="relative rounded-2xl p-1"
            style={{
              boxShadow: `0 0 0 1.5px ${sig.primary}99, 0 10px 26px rgba(0, 0, 0, 0.72)`,
              background: `linear-gradient(155deg, ${sig.primary}30 0%, rgba(20, 11, 7, 0.92) 60%, ${sig.secondary}28 100%)`,
            }}
          >
            <CharacterCard character={character} disabled />
          </div>
        </div>

        <p className="text-center text-[#EAD7AD]/85">{def.description}</p>

        <div className="w-full rounded-xl border border-[#805031]/45 bg-[#17110F]/65 p-3.5 text-xs">
          <div className="font-semibold text-[#E8B85C]">Habilidade</div>
          <p className="mt-1 leading-relaxed text-[#EAD7AD]/90">{def.ability}</p>
        </div>

        <div
          className="w-full rounded-xl border p-3 text-xs"
          style={{
            borderColor: `${sig.primary}75`,
            backgroundColor: sig.badgeBg,
          }}
        >
          <div className="flex items-center gap-1.5 font-semibold" style={{ color: sig.text }}>
            <span style={{ color: sig.primary }}>
              <CharacterEmblem character={character} size={14} />
            </span>
            <span>Assinatura Visual: {sig.title}</span>
          </div>
          <p className="mt-1 leading-relaxed text-[#F3E2BC]/90">{sig.description}</p>
        </div>

        {onPlayAbility ? (
          <div className="flex w-full flex-col gap-2">
            <TavernButton
              variant="primary"
              loading={busy}
              disabled={!canPlayNow || busy}
              title={playDisabledReason}
              icon={<SwordIcon size={16} />}
              onClick={onPlayAbility}
              className="w-full"
            >
              {canPlayNow ? 'Usar habilidade agora' : playDisabledReason ?? 'Usar habilidade agora'}
            </TavernButton>
            <TavernButton variant="secondary" onClick={onClose} className="w-full">
              Entendi
            </TavernButton>
          </div>
        ) : (
          <TavernButton variant="primary" onClick={onClose} className="w-full">
            Entendi
          </TavernButton>
        )}
      </div>
    </TavernModal>
  );
}

export function KnowledgeModal({
  items,
  gameState,
  onClose,
}: {
  items: { about: PlayerId; character: CharacterId; at: number }[] | null;
  gameState: PublicGameState;
  onClose: () => void;
}) {
  if (!items || items.length === 0) return null;
  const aboutPlayer = gameState.players.find((p) => p.id === items[0]?.about);

  return (
    <TavernModal
      open
      onClose={onClose}
      title="Informação secreta obtida"
      subtitle={`Apenas você vê ${items.length > 1 ? 'estas cartas' : 'esta carta'} de ${aboutPlayer?.nickname ?? 'seu adversário'}.`}
      maxWidthClass="max-w-lg"
    >
      <div className="flex flex-wrap justify-center gap-4 py-2">
        {items.map((item, idx) => (
          <CharacterCard key={`${item.about}_${item.character}_${idx}`} character={item.character} disabled />
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-2 font-ui text-xs text-[#EAD7AD]/75">
        <span className="inline-flex items-center gap-1.5">
          <EyeIcon size={15} className="text-[#517BA3]" />
          Guarde esse segredo com cuidado!
        </span>
        <TavernButton variant="primary" onClick={onClose}>
          Fechar
        </TavernButton>
      </div>
    </TavernModal>
  );
}

export function EventBannerModal({
  eventBanner,
  onClose,
}: {
  eventBanner: ActiveEventBanner | null;
  onClose: () => void;
}) {
  if (!eventBanner) return null;
  return (
    <TavernModal
      open
      onClose={onClose}
      title={`Evento da Taverna: ${eventBanner.name}`}
      subtitle="A taverna inteira sente a reviravolta!"
      maxWidthClass="max-w-md"
    >
      <div className="flex flex-col items-center text-center font-ui">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E8B85C]/60 bg-[#38251B] text-[#E8B85C]">
          <SparkleIcon size={28} />
        </div>
        <p className="mt-4 text-sm leading-relaxed text-[#EAD7AD]">{eventBanner.description}</p>
        <TavernButton variant="primary" onClick={onClose} className="mt-5 w-full">
          Continuar partida
        </TavernButton>
      </div>
    </TavernModal>
  );
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

export function MatchSummaryOverlay({
  summary,
  gameState,
  isHost,
  busy,
  onRematch,
  onReturnLobby,
}: {
  summary: FinishedMatchSummary;
  gameState: PublicGameState;
  isHost: boolean;
  busy: boolean;
  onRematch: () => void;
  onReturnLobby: () => void;
}) {
  const winnerPlayer = gameState.players.find((p) => p.id === summary.winner);

  // Ordena classificação: vencedor primeiro, depois por influência restante, depois ouro acumulado
  const ranked = [...gameState.players].sort((a, b) => {
    if (a.id === summary.winner) return -1;
    if (b.id === summary.winner) return 1;
    if (a.influence !== b.influence) return b.influence - a.influence;
    const statA = summary.stats[a.id];
    const statB = summary.stats[b.id];
    return (statB?.goldEarned ?? 0) - (statA?.goldEarned ?? 0);
  });

  const reducedMotion = useSettingsStore((s) => s.reducedMotion);
  const podium = ranked.slice(0, 3);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Vitória de ${winnerPlayer?.nickname ?? 'Campeão'}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: reducedMotion ? 0 : 0.26, ease: 'easeOut' }}
        className="tavern-panel max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-5 sm:p-6 font-ui"
      >
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-[#E8B85C] bg-[#38251B] text-[#E8B85C] shadow-[0_0_24px_rgba(232,184,92,0.35)]">
            <TrophyIcon size={30} />
          </div>
          <h2 className="mt-3 font-display text-3xl font-bold text-[#E8B85C]">
            Vitória de {winnerPlayer?.nickname ?? 'Campeão'}!
          </h2>
          <p className="mt-1 text-xs text-[#EAD7AD]/75 tabular-nums">
            Duração da partida: {formatDuration(summary.durationSeconds)} • {gameState.round}{' '}
            rodadas
          </p>
        </div>

        {/* Pódio */}
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {podium.map((p, idx) => (
            <div
              key={p.id}
              className={`flex flex-col items-center rounded-xl border p-4 text-center ${
                idx === 0
                  ? 'border-[#E8B85C] bg-[#3B281B]'
                  : 'border-[#805031]/50 bg-[#211610]'
              }`}
            >
              <span className="inline-flex items-center gap-1 font-display text-sm font-bold text-[#E8B85C]">
                {idx === 0 && <CrownIcon size={15} />} {idx + 1}º Lugar
              </span>
              <div className="mt-2">
                <AvatarBadge
                  avatar={p.avatar}
                  name={p.nickname}
                  isBot={p.isBot}
                  size="lg"
                  highlight={idx === 0}
                />
              </div>
              <div className="mt-2 font-semibold text-[#EAD7AD]">{p.nickname}</div>
              <div className="mt-0.5 text-xs text-[#EAD7AD]/70 tabular-nums">
                {p.coins} moedas finais • {p.influence} influência{p.influence === 1 ? '' : 's'}
              </div>
            </div>
          ))}
        </div>

        {/* Tabela Completa de Estatísticas */}
        <div className="mt-6 overflow-x-auto rounded-xl border border-[#805031]/45 bg-[#17110F]/70 p-3">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-[#805031]/40 text-[11px] uppercase text-[#EAD7AD]/65">
              <tr>
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3">Jogador</th>
                <th className="py-2 pr-3">Blefe (ok/total)</th>
                <th className="py-2 pr-3">Desafios (ok/err)</th>
                <th className="py-2 pr-3">Ouro ganho</th>
                <th className="py-2">Eliminações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#805031]/25">
              {ranked.map((player, idx) => {
                const st: MatchStats = summary.stats[player.id] ?? {
                  bluffs: 0,
                  bluffsSucceeded: 0,
                  challengesCorrect: 0,
                  challengesWrong: 0,
                  goldEarned: 0,
                  eliminations: 0,
                };
                return (
                  <tr key={player.id}>
                    <td className="py-2.5 pr-3 font-display font-bold text-[#E8B85C] tabular-nums">
                      {idx + 1}º
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-[#EAD7AD]">{player.nickname}</td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {st.bluffsSucceeded}/{st.bluffs}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {st.challengesCorrect}/{st.challengesWrong}
                    </td>
                    <td className="py-2.5 pr-3 text-[#E8B85C] tabular-nums">{st.goldEarned}</td>
                    <td className="py-2.5 tabular-nums">{st.eliminations}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Botões finais */}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          <TavernButton variant="secondary" onClick={onReturnLobby}>
            Retornar ao lobby
          </TavernButton>
          {isHost ? (
            <TavernButton variant="primary" loading={busy} onClick={onRematch}>
              Revanche
            </TavernButton>
          ) : (
            <span className="text-xs text-[#EAD7AD]/70">
              Aguardando o anfitrião iniciar revanche...
            </span>
          )}
        </div>
      </motion.div>
    </div>
  );
}
