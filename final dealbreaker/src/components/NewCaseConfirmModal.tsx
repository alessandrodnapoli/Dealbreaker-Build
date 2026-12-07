import { useEffect, useRef } from 'react';
import { AlertTriangle, Download, X } from 'lucide-react';

interface NewCaseConfirmModalProps {
  isOpen: boolean;
  companyName: string;
  hasAssessment: boolean;
  onDownloadReport: () => void;
  onContinueCurrent: () => void;
  onConfirmNewCase: () => void;
}

export function NewCaseConfirmModal({
  isOpen,
  companyName,
  hasAssessment,
  onDownloadReport,
  onContinueCurrent,
  onConfirmNewCase,
}: NewCaseConfirmModalProps) {
  const continueBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const timer = window.setTimeout(() => {
      continueBtnRef.current?.focus();
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onContinueCurrent();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown, true);
      if (previousFocusRef.current && document.contains(previousFocusRef.current)) {
        const target = previousFocusRef.current;
        window.requestAnimationFrame(() => target.focus({ preventScroll: true }));
      }
    };
  }, [isOpen, onContinueCurrent]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#102A43]/40 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onContinueCurrent();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-case-confirm-title"
        aria-describedby="new-case-confirm-desc"
        className="animate-dealbreaker-fade w-full max-w-md overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-[#F5F7FA] px-5 py-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <h2
                id="new-case-confirm-title"
                className="font-display text-base font-semibold text-[#102A43]"
              >
                Start a New Case?
              </h2>
              <p className="text-[11px] text-[#64748B]">Active case: {companyName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onContinueCurrent}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-1 text-[#64748B] transition-colors hover:bg-[#E2E8F0]/60 hover:text-[#102A43] focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p id="new-case-confirm-desc" className="text-sm leading-relaxed text-[#172B4D]">
            Starting a new case will clear your current simulation for{' '}
            <strong className="font-semibold text-[#102A43]">{companyName}</strong>, including the
            borrower file, management interview history, and analyst notes.
          </p>

          {hasAssessment && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#BFDBFE] bg-[#DBEAFE]/30 px-4 py-3">
              <p className="text-xs text-[#1E3A5F]">
                Save a copy of your completed simulation before clearing it.
              </p>
              <button
                type="button"
                onClick={onDownloadReport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2563EB] bg-white px-3 py-1.5 text-xs font-semibold text-[#2563EB] transition-colors hover:bg-[#DBEAFE]/40 focus-visible:outline-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download Case Report</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E2E8F0] bg-[#F5F7FA] px-5 py-3.5">
          <button
            ref={continueBtnRef}
            type="button"
            onClick={onContinueCurrent}
            className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#102A43] transition-colors hover:bg-[#EEF2F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
          >
            Continue Current Case
          </button>
          <button
            type="button"
            onClick={onConfirmNewCase}
            className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
          >
            Start New Case
          </button>
        </div>
      </div>
    </div>
  );
}
