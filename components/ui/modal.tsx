import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ModalOverlay } from "@/components/ui/modal-overlay";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}

const modalScrollCls =
  "overflow-y-auto flex-1 min-h-0 scroll-smooth overscroll-contain " +
  "[scrollbar-gutter:stable] " +
  "[&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent " +
  "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-neutral-300 " +
  "dark:[&::-webkit-scrollbar-thumb]:bg-neutral-600";

export function Modal({ open, onClose, title, subtitle, children, footer, size = "md" }: ModalProps) {
  return (
    <ModalOverlay
      open={open}
      onClose={onClose}
      panelClassName={cn(
        size === "sm" && "sm:max-w-sm",
        size === "md" && "sm:max-w-md",
        size === "lg" && "sm:max-w-lg",
        size === "xl" && "sm:max-w-4xl",
      )}
    >
      <div className={cn(
        "glass-strong rounded-2xl shadow-2xl w-full flex flex-col max-h-full min-h-0",
        "border border-white/60 dark:border-white/10",
      )}>
        <div className="flex items-center justify-between px-4 sm:px-5 py-4 border-b border-white/50 dark:border-white/10 shrink-0">
          <div className="min-w-0 pr-3">
            <h2 className="font-bold text-[15px] text-neutral-900 dark:text-neutral-100">{title}</h2>
            {subtitle && <p className="text-[12px] text-neutral-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-white/60 dark:hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className={cn("p-4 sm:p-5 space-y-4", modalScrollCls)}>
          {children}
        </div>

        <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-white/50 dark:border-white/10 shrink-0 flex flex-col-reverse sm:flex-row gap-2 glass-panel rounded-b-2xl">
          {footer}
        </div>
      </div>
    </ModalOverlay>
  );
}

interface ConfirmDeleteModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  loading?: boolean;
  title: string;
  description: React.ReactNode;
  /** O'chirishga ruxsat yo'q (masalan guruhga pul bog'langan). */
  confirmDisabled?: boolean;
  /** Tugma matni — bloklanganda sababni aytish uchun. */
  confirmLabel?: string;
  /**
   * Tavsif ostidagi qo'shimcha joy — masalan majburiy "sabab" maydoni.
   *
   * Ixtiyoriy: mavjud chaqiruvchilar o'zgarmasin.
   */
  children?: React.ReactNode;
}

export function ConfirmDeleteModal({
  open, onClose, onConfirm, loading, title, description,
  confirmDisabled, confirmLabel, children,
}: ConfirmDeleteModalProps) {
  return (
    <ModalOverlay open={open} onClose={onClose} panelClassName="sm:max-w-sm">
      <div className="glass-strong rounded-2xl shadow-2xl w-full border border-white/60 dark:border-white/10 p-5 sm:p-6 space-y-5">
        <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 rounded-2xl flex items-center justify-center mx-auto">
          <svg className="w-5 h-5 text-red-600 dark:text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </div>
        <div className="text-center">
          <h3 className="font-bold text-[15px] text-neutral-900 dark:text-neutral-100 mb-1">{title}</h3>
          <p className="text-[13px] text-neutral-500 dark:text-neutral-400">{description}</p>
        </div>
        {children && <div className="text-left">{children}</div>}
        <div className="flex flex-col-reverse sm:flex-row gap-2">
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading || confirmDisabled}
            className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[13px] font-semibold transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {loading && <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
            {loading ? "O'chirilmoqda..." : (confirmLabel ?? "O'chirish")}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-10 rounded-xl border border-white/60 dark:border-white/10 text-[13px] font-semibold text-neutral-600 dark:text-neutral-400 hover:bg-white/60 dark:hover:bg-white/10 transition-colors"
          >
            Bekor
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
