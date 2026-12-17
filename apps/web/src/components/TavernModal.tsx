import { useEffect, type ReactNode } from 'react';
import { CloseIcon } from './Icons.js';

interface TavernModalProps {
  open: boolean;
  onClose?: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  dismissible?: boolean;
  children: ReactNode;
}

export function TavernModal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  dismissible = true,
  children,
}: TavernModalProps) {
  useEffect(() => {
    if (!open || !dismissible || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, dismissible, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tavern-modal-title"
      onClick={(e) => {
        if (dismissible && onClose && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`tavern-panel relative w-full ${maxWidthClass} max-h-[90vh] overflow-y-auto rounded-2xl p-5 sm:p-6 text-[#EAD7AD]`}
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-[#805031]/40 pb-3">
          <div>
            <h2 id="tavern-modal-title" className="font-display text-xl font-bold text-[#E8B85C]">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 font-ui text-xs text-[#EAD7AD]/75">{subtitle}</p>}
          </div>
          {dismissible && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar janela"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#805031]/50 bg-[#17110F]/60 text-[#EAD7AD]/80 hover:border-[#E8B85C] hover:text-[#E8B85C]"
            >
              <CloseIcon size={18} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
