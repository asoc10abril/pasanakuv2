import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidthClass?: string;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxWidthClass = 'max-w-lg',
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B1210]/50 backdrop-blur-[2px] sm:items-center sm:p-4 no-print"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div
        className={`flex max-h-[90vh] w-full ${maxWidthClass} flex-col rounded-t-3xl border border-[#E2E8E5] bg-white shadow-2xl dark:border-[#243630] dark:bg-[#13201C] sm:rounded-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#D0DAD5] dark:bg-[#2E423B] sm:hidden" />
        <div className="flex items-start justify-between gap-4 border-b border-[#E8EEEC] px-5 py-4 dark:border-[#21312B]">
          <div className="min-w-0">
            <h2
              id="modal-title"
              className="truncate text-lg font-bold tracking-tight text-[#11211C] dark:text-[#ECF2F0]"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-sm text-[#546660] dark:text-[#98ADA6]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#546660] transition-colors hover:bg-[#F0F4F2] hover:text-[#11211C] dark:text-[#98ADA6] dark:hover:bg-[#1B2C26] dark:hover:text-white"
            aria-label="Cerrar ventana"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E8EEEC] px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] dark:border-[#21312B] sm:pb-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
