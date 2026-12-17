import { useState } from 'react';
import type { CharacterId } from '@taverna/shared';
import { CHARACTERS } from '@taverna/game-content';
import {
  BotIcon,
  CoinIcon,
  CrownIcon,
  EyeIcon,
  FlameIcon,
  ShieldIcon,
  SparkleIcon,
  SwordIcon,
} from './Icons.js';

export const AVATAR_META: Record<string, { label: string; bg: string; accent: string; initials: string }> = {
  aventureiro: { label: 'Aventureiro', bg: '#4B3123', accent: '#E8B85C', initials: 'AV' },
  taberneira: { label: 'Taberneira', bg: '#6C3238', accent: '#EAD7AD', initials: 'TB' },
  cavaleiro: { label: 'Cavaleiro', bg: '#3E5238', accent: '#E8B85C', initials: 'CV' },
  maga: { label: 'Maga', bg: '#355472', accent: '#EAD7AD', initials: 'MG' },
  ladrao: { label: 'Ladrão', bg: '#2B2220', accent: '#E8B85C', initials: 'LD' },
  bardo: { label: 'Bardo', bg: '#734729', accent: '#E8B85C', initials: 'BD' },
  anao: { label: 'Anão', bg: '#5C3825', accent: '#EAD7AD', initials: 'AN' },
  elfa: { label: 'Elfa', bg: '#425E44', accent: '#EAD7AD', initials: 'EL' },
  monge: { label: 'Monge', bg: '#634A2D', accent: '#EAD7AD', initials: 'MN' },
  pirata: { label: 'Pirata', bg: '#5A292E', accent: '#E8B85C', initials: 'PR' },
  'bot-baltazar': { label: 'Baltazar', bg: '#2F465E', accent: '#E8B85C', initials: 'BZ' },
  'bot-gregor': { label: 'Gregor', bg: '#6B3036', accent: '#E8B85C', initials: 'GR' },
  'bot-morgana': { label: 'Morgana', bg: '#4E2D52', accent: '#EAD7AD', initials: 'MR' },
  'bot-boris': { label: 'Boris', bg: '#6E4528', accent: '#E8B85C', initials: 'BR' },
  'bot-isolde': { label: 'Isolde', bg: '#38545E', accent: '#EAD7AD', initials: 'IS' },
  'bot-pip': { label: 'Pip', bg: '#475E3E', accent: '#EAD7AD', initials: 'PP' },
  'bot-hilda': { label: 'Hilda', bg: '#6A382C', accent: '#EAD7AD', initials: 'HL' },
  'bot-otto': { label: 'Otto', bg: '#5B4930', accent: '#EAD7AD', initials: 'OT' },
  'bot-lia': { label: 'Lia', bg: '#3D4D66', accent: '#E8B85C', initials: 'LI' },
};

export const CHARACTER_SHORT_LABEL: Record<CharacterId, string> = {
  mercador: 'Mercador',
  ladina: 'Ladina',
  guardiao: 'Guardião',
  assassina: 'Assassina',
  alquimista: 'Alquimista',
  oraculo: 'Oráculo',
  barbaro: 'Bárbaro',
  ilusionista: 'Ilusionista',
};

export const CHARACTER_SHORT_POWER: Record<CharacterId, string> = {
  mercador: '+3 moedas',
  ladina: 'Rouba 2',
  guardiao: 'Bloqueia / Protege',
  assassina: 'Elimina (-3)',
  alquimista: 'Troca 2',
  oraculo: 'Espia 2',
  barbaro: 'Destrói 3 (-2)',
  ilusionista: 'Troca 1',
};

export function AvatarBadge({
  avatar,
  name,
  isBot = false,
  size = 'md',
  highlight = false,
}: {
  avatar: string;
  name?: string;
  isBot?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  highlight?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const meta = AVATAR_META[avatar] ?? {
    label: name ?? 'Viajante',
    bg: '#4B3123',
    accent: '#E8B85C',
    initials: (name ?? 'AV').slice(0, 2).toUpperCase(),
  };

  const dims =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'xl'
        ? 'h-20 w-20 text-lg'
        : size === 'lg'
          ? 'h-14 w-14 text-base'
          : 'h-10 w-10 text-sm';

  const hasAsset = Boolean(AVATAR_META[avatar]) && !imgFailed;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center overflow-visible rounded-xl font-display font-bold select-none border-2 ${dims} ${
        highlight
          ? 'border-[#F4D382] shadow-[0_0_16px_rgba(244,211,130,0.65)]'
          : 'border-[#C6923D]'
      }`}
      style={{ backgroundColor: meta.bg, color: meta.accent }}
      title={meta.label}
    >
      {hasAsset ? (
        <img
          src={`/assets/avatars/${avatar}.png`}
          alt={`Avatar ${meta.label}`}
          onError={() => setImgFailed(true)}
          className="h-full w-full rounded-[9px] object-cover"
          draggable={false}
        />
      ) : (
        <span>{meta.initials}</span>
      )}
      {isBot && (
        <span
          className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#140B07] bg-[#1E3E5C] text-[#F4D382]"
          title="Bot"
        >
          <BotIcon size={10} />
        </span>
      )}
    </div>
  );
}

export function CharacterEmblem({ character, size = 20 }: { character: CharacterId; size?: number }) {
  switch (character) {
    case 'mercador':
      return <CoinIcon size={size} />;
    case 'ladina':
      return <SparkleIcon size={size} />;
    case 'guardiao':
      return <ShieldIcon size={size} />;
    case 'assassina':
      return <SwordIcon size={size} />;
    case 'alquimista':
      return <FlameIcon size={size} />;
    case 'oraculo':
      return <EyeIcon size={size} />;
    case 'barbaro':
      return <CrownIcon size={size} />;
    case 'ilusionista':
      return <SparkleIcon size={size} />;
  }
}

interface CharacterCardProps {
  character?: CharacterId;
  revealed?: boolean;
  selected?: boolean;
  compact?: boolean;
  handMode?: boolean;
  playable?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}

export function CharacterCard({
  character,
  revealed = false,
  selected = false,
  compact = false,
  handMode = false,
  playable = false,
  disabled = false,
  onClick,
  className = '',
}: CharacterCardProps) {
  const def = character ? CHARACTERS[character] : null;
  const shortLabel = character ? CHARACTER_SHORT_LABEL[character] : '';
  const shortPower = character ? CHARACTER_SHORT_POWER[character] : '';

  if (handMode && def) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={playable && !revealed ? `${def.title} — clique para ver detalhes ou usar agora` : `${def.title} — ${shortPower}`}
        aria-label={`${def.name}, ${def.title}${revealed ? ' (revelada)' : ''}`}
        className={`group relative flex w-[96px] sm:w-[126px] lg:w-[140px] flex-col overflow-hidden rounded-[10px] border-[2.5px] border-[#E7C06D] bg-[#24140C] shadow-[0_10px_24px_rgba(0,0,0,0.78),0_0_0_2px_#140A06] transition-[transform,box-shadow,filter] duration-200 ease-out ${
          revealed
            ? 'tavern-card-revealed-flip opacity-65 grayscale-[65%] border-[#9B3B42]'
            : playable
              ? 'tavern-card-sheen border-[#FCE09A] shadow-[0_10px_24px_rgba(0,0,0,0.78),0_0_16px_rgba(244,211,130,0.38)] hover:-translate-y-4 hover:z-30 hover:border-[#FFF4C4] hover:shadow-[0_20px_36px_rgba(0,0,0,0.88),0_0_24px_rgba(244,211,130,0.62)] active:scale-[0.98]'
              : 'tavern-card-sheen hover:-translate-y-4 hover:z-30 hover:border-[#FFF0B8] hover:shadow-[0_20px_36px_rgba(0,0,0,0.88),0_0_24px_rgba(244,211,130,0.52)] active:scale-[0.98]'
        } ${selected ? 'ring-2 ring-[#F8DF96] -translate-y-3' : ''} ${className}`}
      >
        <div className="relative aspect-[3/3.45] w-full overflow-hidden bg-[#170D09]">
          <img
            src={`/assets/cards/${def.id}.png`}
            alt={`Ilustração de ${def.name}, ${def.title}`}
            className="h-full w-full object-cover object-top"
            draggable={false}
          />
          {def.cost > 0 && (
            <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md border border-[#E8B85C]/80 bg-[#160B07]/90 px-1.5 py-0.5 font-ui text-[10px] font-bold text-[#F4D382] tabular-nums shadow">
              <CoinIcon size={10} />
              {def.cost}
            </span>
          )}
          {playable && !revealed && (
            <span className="absolute left-1.5 top-1.5 rounded border border-[#6ED4A0]/80 bg-[#143D2C]/92 px-1.5 py-0.5 font-ui text-[9px] font-bold uppercase tracking-wide text-[#D4F9E3] shadow">
              Usar
            </span>
          )}
          {revealed && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#2A0B0D]/60">
              <span className="rounded border border-[#E3B45A]/70 bg-[#5C171C]/95 px-2 py-0.5 font-ui text-[10px] font-bold uppercase tracking-wider text-[#FFF1D4]">
                Revelada
              </span>
            </div>
          )}
        </div>

        {/* Faixa de pergaminho na base com nome + resumo curto do poder */}
        <div className="relative flex flex-col items-center justify-center border-t-2 border-[#B38137] bg-gradient-to-b from-[#F4DFB0] via-[#E8CC93] to-[#D6B16F] px-1 py-1 sm:py-1.5 text-center shadow-[inset_0_1px_0_rgba(255,252,240,0.7)]">
          <span className="font-display text-xs sm:text-[14px] lg:text-[15px] font-bold leading-tight tracking-wide text-[#221209]">
            {shortLabel}
          </span>
          <span className="mt-0.5 font-ui text-[9px] sm:text-[10px] font-semibold leading-tight text-[#4D2A10]">
            {shortPower}
          </span>
        </div>
      </button>
    );
  }

  const baseClass = compact
    ? 'w-24 sm:w-28 rounded-xl p-1'
    : 'w-40 sm:w-44 rounded-xl p-1.5';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={def ? `${def.name}, ${def.title}${revealed ? ' (revelada)' : ''}` : 'Carta oculta'}
      className={`group relative flex flex-col justify-between overflow-hidden text-left transition-transform duration-150 border-2 bg-[#1D110B] ${baseClass} ${
        revealed ? 'opacity-65 grayscale-[55%]' : 'hover:-translate-y-1'
      } ${
        selected
          ? 'border-[#F8DF96] ring-2 ring-[#E8B85C] shadow-[0_0_22px_rgba(232,184,92,0.5)] -translate-y-1'
          : 'border-[#C8943E] shadow-[0_10px_24px_rgba(0,0,0,0.6)]'
      } ${disabled ? 'cursor-default hover:translate-y-0' : ''} ${className}`}
    >
      {def ? (
        <>
          <div className="relative overflow-hidden rounded-lg border border-[#E8B85C]/45 bg-[#140B07]">
            <img
              src={`/assets/cards/${def.id}.png`}
              alt={`Ilustração de ${def.name}, ${def.title}`}
              className={`w-full object-cover object-top ${compact ? 'h-24 sm:h-28' : 'h-40 sm:h-44'}`}
              draggable={false}
            />
            {def.cost > 0 && (
              <span className="absolute right-1 top-1 inline-flex items-center gap-0.5 rounded-md border border-[#E8B85C]/70 bg-[#140B07]/90 px-1.5 py-0.5 font-ui text-[10px] font-bold text-[#F4D382] tabular-nums">
                <CoinIcon size={10} />
                {def.cost}
              </span>
            )}
          </div>

          <div className="mt-1.5 rounded-md border border-[#A6752B]/70 bg-gradient-to-b from-[#F4DFB0] to-[#DEC084] px-2 py-1 text-center">
            <div className="font-display text-xs sm:text-sm font-bold leading-tight text-[#23130B]">
              {shortLabel}
            </div>
            <div className="font-ui text-[10px] font-semibold text-[#5A3516]">
              {def.name}
            </div>
          </div>

          {!compact && (
            <p className="mt-1.5 line-clamp-3 px-1 pb-1 font-ui text-[11px] leading-snug text-[#F3E2BC]/85">
              {def.ability}
            </p>
          )}

          {revealed && (
            <div className="mt-1 rounded bg-[#6E1E24] px-1.5 py-0.5 text-center font-ui text-[10px] font-semibold uppercase tracking-wider text-[#FFF4DC]">
              Revelada
            </div>
          )}
        </>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[#E8B85C]/45 bg-[#140B07]">
          <img
            src="/assets/cards/card-back.png"
            alt="Verso da carta de A Taverna"
            className={`w-full object-cover ${compact ? 'h-28' : 'h-48'}`}
            draggable={false}
          />
        </div>
      )}
    </button>
  );
}
