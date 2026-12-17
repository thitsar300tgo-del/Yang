import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastItem } from '../types/store';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-24px)] max-w-[406px] md:max-w-md flex flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => {
        const toneClasses =
          toast.tone === 'success'
            ? 'bg-[#292012] text-[#fef3c7] border-[#d97706]'
            : toast.tone === 'error'
              ? 'bg-red-950 text-red-50 border-red-500'
              : toast.tone === 'warn'
                ? 'bg-[#fffbeb] text-[#92400e] border-[#f59e0b]'
                : 'bg-[#292012] text-[#fdf8ee] border-[#e8cfa0]/40';

        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'error' || toast.tone === 'warn'
              ? AlertCircle
              : Info;

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-lg text-xs font-medium transition-all duration-150 ${toneClasses}`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <Icon className="w-4 h-4 shrink-0 text-[#fbbf24] mt-0.5" />
              <span className="leading-relaxed break-words min-w-0 flex-1">
                {toast.message}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Close notification"
              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg opacity-80 hover:opacity-100 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
