import { useToastStore } from '../stores/useToastStore.js';
import { AlertIcon, CheckIcon, CloseIcon } from './Icons.js';

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const removeToast = useToastStore((s) => s.removeToast);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const toneStyles =
          toast.tone === 'error'
            ? 'border-[#C4666D] bg-[#461E22]/95 text-[#EAD7AD]'
            : toast.tone === 'success'
              ? 'border-[#7CA06E] bg-[#283624]/95 text-[#EAD7AD]'
              : toast.tone === 'warning'
                ? 'border-[#E8B85C] bg-[#443118]/95 text-[#EAD7AD]'
                : 'border-[#805031] bg-[#2B1D15]/95 text-[#EAD7AD]';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-xl font-ui text-sm ${toneStyles}`}
          >
            <span className="mt-0.5 shrink-0">
              {toast.tone === 'success' ? (
                <CheckIcon size={16} className="text-[#8FC07E]" />
              ) : (
                <AlertIcon
                  size={16}
                  className={toast.tone === 'error' ? 'text-[#E3848B]' : 'text-[#E8B85C]'}
                />
              )}
            </span>
            <p className="flex-1 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              aria-label="Fechar aviso"
              className="shrink-0 opacity-70 hover:opacity-100"
            >
              <CloseIcon size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
