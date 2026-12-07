import { useEffect, useRef } from 'react';
import {
  BarChart3,
  BookOpen,
  Download,
  FileText,
  HelpCircle,
  MessageSquare,
  Send,
  X,
} from 'lucide-react';

interface HelpGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const GUIDE_ITEMS = [
  {
    icon: BarChart3,
    title: 'Review Financials & Interactive Charts',
    detail:
      'Inspect two reporting periods of financial statements, verified credit ratios, and expandable period comparison charts.',
  },
  {
    icon: MessageSquare,
    title: 'Interview Company Management',
    detail:
      'Ask management direct due diligence questions about operations, customers, working capital, collateral, or debt terms. Press Enter to send or Shift + Enter for a new line.',
  },
  {
    icon: FileText,
    title: 'Record Analyst Notes',
    detail:
      'Organize observations, strengths, risks, and open gaps in the Analyst Notes tab. Your notes automatically save and remain visible during recommendation drafting.',
  },
  {
    icon: BookOpen,
    title: 'Look Up Financial Terminology',
    detail:
      'Double-click (or tap / press Enter on) any underlined financial term for a neutral definition and formula, or open the searchable Glossary in the top bar.',
  },
  {
    icon: Send,
    title: 'Submit & Revise Recommendations',
    detail:
      'Select a lending stance with supporting financial reasoning and safeguards, review your structured five-dimension assessment, and optionally revise to compare scores.',
  },
  {
    icon: Download,
    title: 'Download Completed Case Reports',
    detail:
      'Once an assessment is complete, export a formatted PDF report containing the borrower financials, interview transcript, notes, feedback, and reference analysis.',
  },
];

export function HelpGuideModal({ isOpen, onClose }: HelpGuideModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const timer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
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
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#102A43]/40 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-guide-title"
        className="animate-dealbreaker-fade flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F5F7FA] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="h-4 w-4 text-[#2563EB] shrink-0" aria-hidden="true" />
            <div>
              <h2 id="help-guide-title" className="font-display text-base font-semibold text-[#102A43]">
                How to Use Dealbreaker
              </h2>
              <p className="text-[11px] text-[#64748B]">
                Quick platform overview · Access anytime from the help button in the header
              </p>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close platform guide"
            className="rounded-lg p-1.5 text-[#64748B] transition-colors hover:bg-[#E2E8F0]/60 hover:text-[#102A43] focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {GUIDE_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-3 rounded-lg border border-[#E2E8F0] bg-[#F5F7FA]/60 p-3.5"
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#BFDBFE] bg-white text-[#2563EB]">
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-xs font-semibold text-[#102A43]">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#64748B]">{item.detail}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F5F7FA] px-5 py-3">
          <span className="text-[11px] text-[#64748B]">Press Esc to close</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
