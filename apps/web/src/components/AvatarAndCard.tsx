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
  size?: 'sm' | 'md' | 'lg';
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
      : size === 'lg'
        ? 'h-14 w-14 text-base'
        : 'h-10 w-10 text-sm';

  const hasAsset = Boolean(AVATAR_META[avatar]) && !imgFailed;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center overflow-visible rounded-xl font-display font-bold select-none border-2 ${dims} ${
        highlight ? 'border-[#E8B85C] shadow-[0_0_12px_rgba(232,184,92,0.45)]' : 'border-[#805031]'
      }`}
      style={{ backgroundColor: meta.bg, color: meta.accent }}
      title={meta.label}
    >
      {hasAsset ? (
        <img
          src={`/assets/avatars/${avatar}.png`}
          alt={`Avatar ${meta.label}`}
          onError={() => setImgFailed(true)}
          className="pixel-art h-full w-full rounded-[9px] object-cover"
          draggable={false}
        />
      ) : (
        <span>{meta.initials}</span>
      )}
      {isBot && (
        <span
          className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#17110F] bg-[#517BA3] text-[#EAD7AD]"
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
  disabled?: boolean;
  onClick?: () => void;
}

export function CharacterCard({
  character,
  revealed = false,
  selected = false,
  compact = false,
  disabled = false,
  onClick,
}: CharacterCardProps) {
  const def = character ? CHARACTERS[character] : null;
  const primaryColor = def?.palette[0] ?? '#805031';
  const secondaryColor = def?.palette[1] ?? '#38251B';

  const baseClass = compact
    ? 'w-24 sm:w-28 rounded-xl p-1.5'
    : 'w-36 sm:w-44 rounded-xl p-2.5';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={def ? `${def.name}, ${def.title}${revealed ? ' (revelada)' : ''}` : 'Carta oculta'}
      className={`group relative flex flex-col justify-between text-left transition-transform duration-150 ${baseClass} ${
        revealed ? 'opacity-65 grayscale-[55%]' : 'hover:-translate-y-1'
      } ${
        selected
          ? 'ring-2 ring-[#E8B85C] shadow-[0_0_20px_rgba(232,184,92,0.45)] -translate-y-1'
          : 'border border-[#E8B85C]/35 shadow-[0_8px_20px_rgba(0,0,0,0.5)]'
      } ${disabled ? 'cursor-default hover:translate-y-0' : ''}`}
      style={{
        background: def
          ? `linear-gradient(165deg, ${primaryColor}35 0%, #241812 48%, ${secondaryColor}66 100%)`
          : 'linear-gradient(160deg, #38251B 0%, #1C130E 100%)',
      }}
    >
      {def ? (
        <>
          <div className="relative overflow-hidden rounded-lg border border-[#E8B85C]/30 bg-[#17110F]">
            <img
              src={`/assets/cards/${def.id}.png`}
              alt={`Ilustração de ${def.name}, ${def.title}`}
              className={`pixel-art w-full object-cover ${compact ? 'h-20 sm:h-24' : 'h-32 sm:h-36'}`}
              draggable={false}
            />
            {def.cost > 0 && (
              <span className="absolute right-1 top-1 inline-flex items-center gap-0.5 rounded-md border border-[#E8B85C]/50 bg-[#17110F]/90 px-1.5 py-0.5 font-ui text-[10px] font-bold text-[#E8B85C] tabular-nums">
                <CoinIcon size={10} />
                {def.cost}
              </span>
            )}
          </div>

          <div className="mt-1.5 px-0.5">
            <div className="font-display text-xs sm:text-sm font-bold leading-tight text-[#EAD7AD]">
              {def.name}
            </div>
            <div className="font-ui text-[10px] sm:text-[11px] font-medium text-[#E8B85C]/90">
              {def.title}
            </div>
          </div>

          {!compact && (
            <p className="mt-1.5 line-clamp-3 px-0.5 font-ui text-[11px] leading-snug text-[#EAD7AD]/80">
              {def.ability}
            </p>
          )}

          {revealed && (
            <div className="mt-1.5 rounded bg-[#873C42]/85 px-1.5 py-0.5 text-center font-ui text-[10px] font-semibold uppercase tracking-wider text-[#EAD7AD]">
              Revelada
            </div>
          )}
        </>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[#E8B85C]/30 bg-[#17110F]">
          <img
            src="/assets/cards/card-back.png"
            alt="Verso da carta de A Taverna"
            className={`pixel-art w-full object-cover ${compact ? 'h-28' : 'h-44'}`}
            draggable={false}
          />
        </div>
      )}
    </button>
  );
}
