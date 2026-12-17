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
    'tavern-ornate-btn bg-gradient-to-b from-[#F2C96E] via-[#D89F3F] to-[#AE7622] text-[#1A0E08] font-bold border-[#FCE09A] hover:brightness-105',
  secondary:
    'tavern-ornate-btn bg-gradient-to-b from-[#45281A] to-[#26140C] text-[#F3E2BC] font-semibold border-[#C6923D]',
  danger:
    'tavern-ornate-btn bg-gradient-to-b from-[#81232A] via-[#6E1E24] to-[#4A1116] text-[#FFF4DC] font-semibold border-[#E3B45A]',
  success:
    'tavern-ornate-btn bg-gradient-to-b from-[#265D49] via-[#1D4B3B] to-[#123328] text-[#FFF4DC] font-semibold border-[#E3B45A]',
  arcane:
    'tavern-ornate-btn bg-gradient-to-b from-[#295378] via-[#1E3E5C] to-[#13293F] text-[#FFF4DC] font-semibold border-[#E3B45A]',
  ghost:
    'bg-transparent text-[#F3E2BC]/85 hover:text-[#F4D382] hover:bg-[#382115]/70 border border-transparent hover:border-[#C6923D]/45 active:scale-[0.97]',
};

const SIZE_CLASSES: Record<TavernButtonSize, string> = {
  sm: 'min-h-[38px] px-3 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'min-h-[44px] px-4 py-2 text-sm rounded-lg gap-2',
  lg: 'min-h-[50px] px-6 py-2.5 text-base rounded-xl gap-2.5',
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

/** Divisor horizontal dourado com losango central, inspirado na mesa da taverna */
export function TavernDivider({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-2 ${className}`} aria-hidden="true">
      <span className="h-[1.5px] w-16 sm:w-28 bg-gradient-to-r from-transparent via-[#E0AE52]/85 to-[#F4D382]" />
      <span className="h-2.5 w-2.5 rotate-45 border border-[#F8DF96] bg-[#C89135] shadow-[0_0_8px_rgba(244,211,130,0.75)]" />
      <span className="h-[1.5px] w-16 sm:w-28 bg-gradient-to-l from-transparent via-[#E0AE52]/85 to-[#F4D382]" />
    </div>
  );
}
