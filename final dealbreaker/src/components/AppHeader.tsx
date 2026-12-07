import { BookOpen, HelpCircle } from 'lucide-react';
import type { AppStage } from '../types/dealbreaker';
import { useGlossary } from './GlossaryProvider';

interface AppHeaderProps {
  stage: AppStage;
  hasActiveCase: boolean;
  hasAssessment: boolean;
  isBusy: boolean;
  onNavigateStage: (target: AppStage) => void;
  onStartNewCaseClick: () => void;
  onOpenHelpGuide: () => void;
}

const STAGES: { id: Exclude<AppStage, 'completed'>; label: string; stepNum: number }[] = [
  { id: 'setup', label: 'Case Setup', stepNum: 1 },
  { id: 'investigation', label: 'Investigation', stepNum: 2 },
  { id: 'recommendation', label: 'Recommendation', stepNum: 3 },
  { id: 'assessment', label: 'Assessment', stepNum: 4 },
];

export function AppHeader({
  stage,
  hasActiveCase,
  hasAssessment,
  isBusy,
  onNavigateStage,
  onStartNewCaseClick,
  onOpenHelpGuide,
}: AppHeaderProps) {
  const { openSearchModal } = useGlossary();
  const effectiveStage = stage === 'completed' ? 'assessment' : stage;

  const canNavigateTo = (target: Exclude<AppStage, 'completed'>): boolean => {
    if (isBusy) return false;
    if (target === 'setup') return false; // Use primary action to reset/start new case
    if (!hasActiveCase) return false;
    if (target === 'investigation' || target === 'recommendation') return true;
    if (target === 'assessment') return hasAssessment;
    return false;
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={onStartNewCaseClick}
          disabled={isBusy}
          className="font-display text-xl font-bold tracking-tight text-[#102A43] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB] disabled:opacity-60"
        >
          Dealbreaker
        </button>

        {/* Zone 2: Stage Progress Links */}
        <nav aria-label="Simulation workflow stages" className="hidden md:flex items-center gap-6">
          {STAGES.map((item) => {
            const isActive = effectiveStage === item.id;
            const clickable = canNavigateTo(item.id);
            const activeIdx = STAGES.findIndex((s) => s.id === effectiveStage);
            const itemIdx = STAGES.findIndex((s) => s.id === item.id);
            const isPast = hasActiveCase && itemIdx < activeIdx;

            return (
              <button
                key={item.id}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onNavigateStage(item.id)}
                className={`relative py-5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                  isActive
                    ? 'text-[#102A43]'
                    : clickable
                    ? 'text-[#64748B] hover:text-[#102A43] cursor-pointer'
                    : isPast
                    ? 'text-[#64748B] cursor-default'
                    : 'text-[#64748B]/60 cursor-default'
                }`}
              >
                <span className="tabular-nums mr-1.5 text-xs font-mono">0{item.stepNum}</span>
                <span>{item.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#2563EB]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Help, Glossary & Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenHelpGuide}
            aria-label="How to use Dealbreaker"
            title="Platform guide"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] text-[#64748B] transition-colors hover:bg-[#DBEAFE]/50 hover:border-[#BFDBFE] hover:text-[#102A43] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] shrink-0"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={openSearchModal}
            aria-label="Open searchable financial glossary"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] px-3 py-2 text-xs font-semibold text-[#1E3A5F] transition-colors hover:bg-[#DBEAFE]/50 hover:border-[#BFDBFE] hover:text-[#102A43] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap shrink-0"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
            <span>Glossary</span>
          </button>
          <button
            type="button"
            onClick={onStartNewCaseClick}
            disabled={isBusy}
            className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#102A43] transition-colors hover:bg-[#F5F7FA] hover:border-[#CBD5E1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {hasActiveCase ? 'Start New Case' : 'Case Setup'}
          </button>
        </div>
      </div>

      {/* Compact mobile stage indicator */}
      {hasActiveCase && (
        <div className="flex md:hidden items-center justify-between border-t border-[#E2E8F0] bg-[#F5F7FA] px-4 py-2 text-xs text-[#64748B]">
          <span>
            Stage {STAGES.find((s) => s.id === effectiveStage)?.stepNum ?? 1} of 4:{' '}
            <strong className="font-semibold text-[#102A43]">
              {STAGES.find((s) => s.id === effectiveStage)?.label}
            </strong>
          </span>
          <div className="flex items-center gap-3">
            {canNavigateTo('investigation') && effectiveStage !== 'investigation' && (
              <button
                type="button"
                onClick={() => onNavigateStage('investigation')}
                className="font-medium text-[#2563EB] whitespace-nowrap"
              >
                Investigation
              </button>
            )}
            {canNavigateTo('recommendation') && effectiveStage !== 'recommendation' && (
              <button
                type="button"
                onClick={() => onNavigateStage('recommendation')}
                className="font-medium text-[#2563EB] whitespace-nowrap"
              >
                Recommendation
              </button>
            )}
            {canNavigateTo('assessment') && effectiveStage !== 'assessment' && (
              <button
                type="button"
                onClick={() => onNavigateStage('assessment')}
                className="font-medium text-[#2563EB] whitespace-nowrap"
              >
                Assessment
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
