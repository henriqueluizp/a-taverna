import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { soundManager } from '../audio/soundManager.js';

export type TavernButtonVariant = 'primary' | 'secondary' | 'danger' | 'success' | 'arcane' | 'ghost';
export type TavernButtonSize = 'sm' | 'md' | 'lg';

interface TavernButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: TavernButtonVariant;
  size?: TavernButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<TavernButtonVariant, string> = {
  primary:
    'bg-gradient-to-b from-[#E8B85C] to-[#B98632] text-[#17110F] font-semibold border border-[#F5D692]/70 shadow-[0_4px_14px_rgba(232,184,92,0.22)] hover:brightness-105 active:scale-[0.97]',
  secondary:
    'bg-gradient-to-b from-[#4B3123] to-[#312016] text-[#EAD7AD] font-medium border border-[#805031]/80 hover:border-[#E8B85C]/60 hover:bg-[#573828] active:scale-[0.97]',
  danger:
    'bg-gradient-to-b from-[#9E454C] to-[#742F35] text-[#EAD7AD] font-semibold border border-[#C4666D]/50 hover:brightness-110 active:scale-[0.97]',
  success:
    'bg-gradient-to-b from-[#617D56] to-[#465B3E] text-[#EAD7AD] font-semibold border border-[#84A676]/50 hover:brightness-110 active:scale-[0.97]',
  arcane:
    'bg-gradient-to-b from-[#5E8BB6] to-[#416588] text-[#EAD7AD] font-semibold border border-[#8BB5DC]/50 hover:brightness-110 active:scale-[0.97]',
  ghost:
    'bg-transparent text-[#EAD7AD]/85 hover:text-[#E8B85C] hover:bg-[#38251B]/60 border border-transparent hover:border-[#805031]/50 active:scale-[0.97]',
};

const SIZE_CLASSES: Record<TavernButtonSize, string> = {
  sm: 'min-h-[38px] px-3 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'min-h-[44px] px-4 py-2 text-sm rounded-lg gap-2',
  lg: 'min-h-[48px] px-5 py-2.5 text-base rounded-xl gap-2.5',
};

export function TavernButton({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  disabled,
  className = '',
  children,
  type = 'button',
  onClick,
  ...props
}: TavernButtonProps) {
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (!disabled && !loading) {
      soundManager.playSfx('wood-knock');
    }
    onClick?.(e);
  };

  return (
    <button
      type={type}
      disabled={disabled || loading}
      onClick={handleClick}
      className={`inline-flex items-center justify-center transition-[transform,filter,background-color,border-color] duration-150 disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 select-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {loading ? (
        <span
          className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      ) : (
        icon
      )}
      {children}
    </button>
  );
}
