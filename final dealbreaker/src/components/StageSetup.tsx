import { useState } from 'react';
import { AlertCircle, ArrowRight, Info, Loader2, RefreshCw, X } from 'lucide-react';
import type {
  DifficultyLevel,
  IndustryOption,
  ProgressStageEvent,
} from '../types/dealbreaker';
import { SmoothProgressBar } from './SmoothProgressBar';

interface StageSetupProps {
  selectedIndustry: IndustryOption;
  selectedDifficulty: DifficultyLevel;
  isGenerating: boolean;
  generationRunId: number;
  generationStage: ProgressStageEvent | null;
  isGenerationCompleting: boolean;
  onGenerationCompleteVisualized: () => void;
  error: string | null;
  sessionNotice?: string | null;
  onDismissSessionNotice?: () => void;
  onSelectIndustry: (industry: IndustryOption) => void;
  onSelectDifficulty: (difficulty: DifficultyLevel) => void;
  onStartCase: () => void;
}

const INDUSTRIES: { value: IndustryOption; label: string }[] = [
  { value: 'Random', label: 'Random Industry (Default)' },
  { value: 'Manufacturing', label: 'Manufacturing' },
  { value: 'Transportation', label: 'Transportation' },
  { value: 'Hospitality', label: 'Hospitality' },
  { value: 'Construction', label: 'Construction' },
  { value: 'Healthcare', label: 'Healthcare' },
  { value: 'Wholesale distribution', label: 'Wholesale distribution' },
  { value: 'Technology', label: 'Technology' },
  { value: 'Professional services', label: 'Professional services' },
];

const DIFFICULTIES: { value: DifficultyLevel; label: string; summary: string }[] = [
  {
    value: 'beginner',
    label: 'Beginner',
    summary: 'Clear financial trajectory and direct due diligence risk drivers.',
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    summary: 'Balanced credit trade-offs between cash flow, leverage, and operations.',
  },
  {
    value: 'advanced',
    label: 'Advanced',
    summary: 'Nuanced earnings quality, working capital strain, and competing alternatives.',
  },
];

const WORKFLOW_STEPS = [
  {
    num: '01.',
    title: 'Review Borrower Financials',
    detail: 'Analyze two reporting periods of revenue, EBITDA, operating cash flow, working capital items, debt, and liquidity.',
  },
  {
    num: '02.',
    title: 'Interview Management',
    detail: 'Conduct independent due diligence with company leadership to uncover concentration, terms, and operational facts.',
  },
  {
    num: '03.',
    title: 'Formulate Recommendation',
    detail: 'Select an underwriting decision and specify supporting financial evidence, safeguards, or information conditions.',
  },
  {
    num: '04.',
    title: 'Receive Analyst Feedback',
    detail: 'Review structured feedback across five commercial credit dimensions alongside a complete reference analysis.',
  },
];

export function StageSetup({
  selectedIndustry,
  selectedDifficulty,
  isGenerating,
  generationRunId,
  generationStage,
  isGenerationCompleting,
  onGenerationCompleteVisualized,
  error,
  sessionNotice,
  onDismissSessionNotice,
  onSelectIndustry,
  onSelectDifficulty,
  onStartCase,
}: StageSetupProps) {
  const [showAllIndustries, setShowAllIndustries] = useState(false);

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8 lg:py-16 space-y-8">
      {sessionNotice && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#DBEAFE]/35 px-4 py-3 text-sm text-[#102A43]"
        >
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
            <span>{sessionNotice}</span>
          </div>
          {onDismissSessionNotice && (
            <button
              type="button"
              onClick={onDismissSessionNotice}
              aria-label="Dismiss session notice"
              className="rounded-md p-1 text-[#64748B] hover:bg-white hover:text-[#102A43] focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start">
        {/* Left: Editorial Hero & Purpose */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-4">
            <p className="text-sm font-medium text-[#2563EB]">
              Commercial Credit Analysis Simulator
            </p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-[#102A43] sm:text-5xl [text-wrap:balance]">
              Think like a lender.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-[#64748B]">
              Step into the seat of a commercial banking analyst. Evaluate a fictional borrower’s
              financing request, question management to uncover material risks, and defend your
              lending decision with structured financial reasoning.
            </p>
          </div>

          <div className="border-t border-[#E2E8F0] pt-8">
            <h2 className="font-display text-sm font-semibold text-[#102A43] mb-5">
              How the simulation works
            </h2>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {WORKFLOW_STEPS.map((step) => (
                <div key={step.num} className="space-y-1.5">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-xs font-medium text-[#2563EB] tabular-nums">
                      {step.num}
                    </span>
                    <h3 className="font-display text-sm font-semibold text-[#102A43]">
                      {step.title}
                    </h3>
                  </div>
                  <p className="text-sm leading-relaxed text-[#64748B]">{step.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Focused Case Configuration Panel */}
        <div className="lg:col-span-6">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F5F7FA] p-6 sm:p-8">
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#102A43]">
                  Configure Practice Case
                </h2>
                <p className="mt-1 text-sm text-[#64748B]">
                  Start immediately with default settings or tailor the borrower profile below.
                </p>
              </div>

              {/* Difficulty Selection */}
              <div className="space-y-2.5">
                <label className="block text-sm font-medium text-[#102A43]">
                  Case Complexity
                </label>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Case complexity">
                  {DIFFICULTIES.map((diff) => {
                    const active = selectedDifficulty === diff.value;
                    return (
                      <button
                        key={diff.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={isGenerating}
                        onClick={() => onSelectDifficulty(diff.value)}
                        className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] ${
                          active
                            ? 'border-[#2563EB] bg-white text-[#102A43] shadow-xs ring-1 ring-[#2563EB]'
                            : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#102A43] hover:border-[#CBD5E1]'
                        }`}
                      >
                        {diff.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-[#64748B]">
                  {DIFFICULTIES.find((d) => d.value === selectedDifficulty)?.summary}
                </p>
              </div>

              {/* Industry Selection */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="industry-select" className="block text-sm font-medium text-[#102A43]">
                    Industry Sector
                  </label>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setShowAllIndustries((prev) => !prev)}
                    className="text-xs font-medium text-[#2563EB] hover:underline focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                  >
                    {showAllIndustries ? 'Compact selector' : 'Browse all sectors'}
                  </button>
                </div>

                {!showAllIndustries ? (
                  <select
                    id="industry-select"
                    value={selectedIndustry}
                    disabled={isGenerating}
                    onChange={(e) => onSelectIndustry(e.target.value as IndustryOption)}
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm font-medium text-[#172B4D] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#DBEAFE]"
                  >
                    {INDUSTRIES.map((ind) => (
                      <option key={ind.value} value={ind.value}>
                        {ind.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {INDUSTRIES.map((ind) => {
                      const active = selectedIndustry === ind.value;
                      return (
                        <button
                          key={ind.value}
                          type="button"
                          disabled={isGenerating}
                          onClick={() => onSelectIndustry(ind.value)}
                          className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors truncate focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                            active
                              ? 'border-[#2563EB] bg-[#DBEAFE]/50 text-[#102A43] ring-1 ring-[#2563EB]'
                              : 'border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#102A43]'
                          }`}
                        >
                          {ind.value === 'Random' ? 'Random' : ind.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <div className="flex-1 space-y-2">
                    <p>{error}</p>
                    <button
                      type="button"
                      onClick={onStartCase}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-900 underline hover:no-underline"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry generation
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onStartCase}
                  disabled={isGenerating}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Generating Credit Case...</span>
                    </>
                  ) : (
                    <>
                      <span>Start New Case</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>

              {isGenerating && (
                <div className="animate-dealbreaker-fade">
                  <SmoothProgressBar
                    runId={generationRunId}
                    serverStage={generationStage}
                    isCompleting={isGenerationCompleting}
                    onCompleteVisualized={onGenerationCompleteVisualized}
                    label="Generating credit case"
                    initialMessage="Generating borrower profile..."
                    waitingMessages={[
                      'Preparing financial information...',
                      'Structuring borrower financials and risks...',
                      'Validating case information...',
                    ]}
                    completionMessage="Credit case ready."
                    estimatedTauMs={9500}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
