import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Edit3,
  Flag,
  Minus,
  PlusCircle,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  AssessmentResult,
  CompletedSubmissionEntry,
  DimensionStatus,
  InterviewMessage,
  PublicCaseData,
  SubmittedRecommendation,
} from '../types/dealbreaker';
import { AssessmentRadarChart } from './AssessmentRadarChart';
import { FinancialOverviewPanel } from './FinancialOverviewPanel';
import { GlossaryText } from './GlossaryText';
import { SmoothCollapse } from './SmoothCollapse';

interface StageAssessmentProps {
  caseData: PublicCaseData;
  messages: InterviewMessage[];
  submissionHistory: CompletedSubmissionEntry[];
  originalSubmission: SubmittedRecommendation;
  originalAssessment: AssessmentResult;
  revisedSubmission: SubmittedRecommendation | null;
  revisedAssessment: AssessmentResult | null;
  isCompleted: boolean;
  onDownloadReport: () => void;
  onReviseRecommendation: () => void;
  onStartNewCase: () => void;
  onFinishSession: () => void;
}

function StatusLabel({ status }: { status: DimensionStatus }) {
  if (status === 'Excellent' || status === 'Strong') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>{status}</span>
      </span>
    );
  }
  if (status === 'Adequate') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1E3A5F]">
        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2563EB]" />
        <span>Adequate</span>
      </span>
    );
  }
  if (status === 'Limited') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <Clock className="h-4 w-4 shrink-0" />
        <span>Limited</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
      <AlertCircle className="h-4 w-4 shrink-0" />
      <span>Needs Attention</span>
    </span>
  );
}

export function StageAssessment({
  caseData,
  messages,
  submissionHistory,
  originalSubmission,
  originalAssessment,
  revisedSubmission,
  revisedAssessment,
  isCompleted,
  onDownloadReport,
  onReviseRecommendation,
  onStartNewCase,
  onFinishSession,
}: StageAssessmentProps) {
  // Determine revision status strictly from completed submission history, never AI fields
  const completedCount = Array.isArray(submissionHistory) ? submissionHistory.length : 0;
  const hasRevision =
    completedCount >= 2 &&
    Boolean(revisedSubmission && revisedAssessment) &&
    revisedAssessment !== originalAssessment &&
    revisedSubmission?.submissionId !== originalSubmission.submissionId;

  const [viewMode, setViewMode] = useState<'revised' | 'original'>(
    hasRevision ? 'revised' : 'original'
  );

  useEffect(() => {
    setViewMode(hasRevision ? 'revised' : 'original');
  }, [hasRevision, revisedSubmission?.submissionId]);

  const effectiveViewMode: 'revised' | 'original' = hasRevision ? viewMode : 'original';

  // Collapsible lengthy sections
  const [showStrengthsRisks, setShowStrengthsRisks] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showAudit, setShowAudit] = useState(true);
  const [showReference, setShowReference] = useState(true);
  const [showCaseReference, setShowCaseReference] = useState(false);

  const safeMessages = Array.isArray(messages) ? messages : [];
  const activeAssessment =
    hasRevision && effectiveViewMode === 'revised' && revisedAssessment
      ? revisedAssessment
      : originalAssessment;
  const activeSubmission =
    hasRevision && effectiveViewMode === 'revised' && revisedSubmission
      ? revisedSubmission
      : originalSubmission;

  const strengthsList = Array.isArray(activeAssessment.strengths) ? activeAssessment.strengths : [];
  const overlookedList = Array.isArray(activeAssessment.overlookedRisksAndGaps)
    ? activeAssessment.overlookedRisksAndGaps
    : [];
  const dimensionsList = Array.isArray(activeAssessment.dimensions) ? activeAssessment.dimensions : [];
  const suggestionsList = Array.isArray(activeAssessment.suggestionsForImprovement)
    ? activeAssessment.suggestionsForImprovement
    : [];
  const breakdown = activeAssessment.discoveryBreakdown ?? {
    initiallyVisibleUsed: [],
    discoveredInInterview: [],
    missedOrUndisclosed: [],
    attemptedButUnavailable: [],
    unresolvableGaps: [],
  };
  const attemptedUnavailable = Array.isArray(breakdown.attemptedButUnavailable)
    ? breakdown.attemptedButUnavailable
    : [];
  const computedTotal = dimensionsList.reduce(
    (sum, d) => sum + (typeof d.score === 'number' ? d.score : 0),
    0
  );
  const totalScore = activeAssessment.scoring?.totalScore ?? computedTotal;
  const maxScore = activeAssessment.scoring?.maxScore ?? 25;
  const percentage = activeAssessment.scoring?.percentage ?? Math.round((totalScore / maxScore) * 100);
  const difficultyLabel =
    (activeAssessment.scoring?.difficultyCalibrated ?? caseData.difficulty).charAt(0).toUpperCase() +
    (activeAssessment.scoring?.difficultyCalibrated ?? caseData.difficulty).slice(1);

  // Synchronized score counter + bar animation from 0 to actual value
  const [animatedPct, setAnimatedPct] = useState(0);
  const [animatedPts, setAnimatedPts] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setAnimatedPct(percentage);
      setAnimatedPts(totalScore);
      return;
    }

    setAnimatedPct(0);
    setAnimatedPts(0);

    const durationMs = 750;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedPct(Math.round(percentage * eased));
      setAnimatedPts(Math.round(totalScore * eased));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setAnimatedPct(percentage);
        setAnimatedPts(totalScore);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [percentage, totalScore, effectiveViewMode, hasRevision]);

  const refAnalysis = activeAssessment.referenceAnalysis;
  const defensibleAlternatives = Array.isArray(refAnalysis?.defensibleAlternatives)
    ? refAnalysis.defensibleAlternatives
    : [];
  const keyDrivers = Array.isArray(refAnalysis?.keyDrivers) ? refAnalysis.keyDrivers : [];
  const refNextSteps = Array.isArray(refAnalysis?.recommendedConditionsOrNextSteps)
    ? refAnalysis.recommendedConditionsOrNextSteps
    : [];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col gap-4 border-b border-[#E2E8F0] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#64748B]">
            <span>{caseData.companyName}</span>
            <span aria-hidden="true">·</span>
            <span>{caseData.industry}</span>
            <span aria-hidden="true">·</span>
            <span>{difficultyLabel} Difficulty</span>
            <span aria-hidden="true">·</span>
            <span>{isCompleted ? 'Session Completed' : 'Credit Analyst Assessment'}</span>
          </div>
          <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#102A43] [text-wrap:balance]">
            {isCompleted ? 'Case Summary & Final Assessment' : 'Commercial Credit Assessment'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onDownloadReport}
            className="inline-flex items-center gap-2 rounded-lg border border-[#2563EB] bg-white px-4 py-2 text-sm font-semibold text-[#2563EB] transition-colors hover:bg-[#DBEAFE]/40 focus-visible:outline-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download Case Report</span>
          </button>
          {!isCompleted && (
            <button
              type="button"
              onClick={onReviseRecommendation}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-semibold text-[#102A43] transition-colors hover:bg-[#F5F7FA] hover:border-[#CBD5E1] focus-visible:outline-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
            >
              <Edit3 className="h-4 w-4" />
              <span>Revise Recommendation</span>
            </button>
          )}
          <button
            type="button"
            onClick={onStartNewCase}
            className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A5F] focus-visible:outline-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Start New Case</span>
          </button>
          {!isCompleted && (
            <button
              type="button"
              onClick={onFinishSession}
              className="inline-flex items-center gap-2 rounded-lg bg-[#102A43] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A5F] focus-visible:outline-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
            >
              <Flag className="h-4 w-4" />
              <span>Finish Session</span>
            </button>
          )}
        </div>
      </div>

      {/* Simulation Notice */}
      <div className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] px-4 py-3 text-xs text-[#64748B]">
        <strong className="font-semibold text-[#102A43]">Educational Practice Notice:</strong> All
        scores and feedback evaluate commercial credit reasoning calibrated to {difficultyLabel}{' '}
        difficulty on a fictional borrower. Scores are for educational practice only and are not
        validated credit ratings, official academic grades, or professional lending advice.
      </div>

      {/* 1. Prominent Educational Practice Score & Overall Assessment */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6 space-y-6 animate-dealbreaker-fade">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center border-b border-[#E2E8F0] pb-6">
          <div className="lg:col-span-4 space-y-3">
            <p className="text-xs font-semibold text-[#64748B]">
              Educational Practice Score ({difficultyLabel})
            </p>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-4xl font-bold tracking-tight text-[#102A43] tabular-nums">
                {animatedPct}%
              </span>
              <span className="font-mono text-sm font-semibold text-[#1E3A5F] tabular-nums">
                {animatedPts} / {maxScore} pts
              </span>
            </div>
            <div
              className="h-2.5 w-full overflow-hidden rounded-full bg-[#DBEAFE]"
              role="progressbar"
              aria-label="Overall educational practice score"
              aria-valuenow={percentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full w-full origin-left rounded-full bg-[#2563EB]"
                style={{
                  transform: `scaleX(${Math.min(1, Math.max(0, animatedPct / 100))})`,
                }}
              />
            </div>
            <p className="text-[11px] text-[#64748B]">
              Practice benchmark across 5 dimensions (0–5 each) · Not an official grade or credit rating.
            </p>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 gap-4 sm:grid-cols-3 lg:border-l lg:border-[#E2E8F0] lg:pl-6">
            <div>
              <p className="text-xs font-medium text-[#64748B]">Your Lending Decision</p>
              <p className="mt-1 font-display text-base font-bold text-[#102A43]">
                {activeSubmission.decision}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-[#64748B]">Reference Decision</p>
              <p className="mt-1 font-display text-base font-semibold text-[#1E3A5F]">
                {activeAssessment.referenceAnalysis.recommendedDecision}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-[#64748B]">Defensible Alternatives</p>
              <p className="mt-1 text-xs leading-relaxed text-[#172B4D]">
                {defensibleAlternatives.length > 0
                  ? defensibleAlternatives.join(' · ')
                  : 'Primary reference stance is most strongly supported.'}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="font-display text-base font-semibold text-[#102A43]">
            Overall Analyst Assessment
          </h2>
          <p className="text-sm leading-relaxed text-[#172B4D]">
            <GlossaryText text={activeAssessment.overallAssessment} />
          </p>
          <div className="rounded-lg bg-[#F5F7FA] p-3.5 text-xs leading-relaxed text-[#64748B]">
            <strong className="font-semibold text-[#102A43]">Submission Summary: </strong>
            <GlossaryText text={activeAssessment.submissionSummary} />
          </div>
        </div>
      </section>

      {/* 2. Credit Analysis Performance (Dedicated Radar Overview Section) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden animate-dealbreaker-fade">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F5F7FA] px-6 py-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#102A43]">
              Credit Analysis Performance
            </h2>
            <p className="text-xs text-[#64748B]">
              Five-dimension score profile on a 0–5 scale · Hover points for details
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-[#1E3A5F] tabular-nums">
            Total: {totalScore} / {maxScore} ({percentage}%)
          </span>
        </div>

        <div className="grid grid-cols-1 items-center gap-6 p-4 sm:p-6 lg:grid-cols-12">
          <div className="lg:col-span-8 flex items-center justify-center">
            <AssessmentRadarChart
              dimensions={
                hasRevision && revisedAssessment
                  ? revisedAssessment.dimensions
                  : activeAssessment.dimensions
              }
              originalDimensions={hasRevision ? originalAssessment.dimensions : null}
              hasRevision={hasRevision}
            />
          </div>

          <div className="lg:col-span-4 space-y-2.5">
            {dimensionsList.map((dim, idx) => {
              const dimScore =
                typeof dim.score === 'number' ? Math.min(5, Math.max(0, dim.score)) : 0;
              const origDim = hasRevision
                ? originalAssessment.dimensions.find((od) => od.dimension === dim.dimension)
                : null;
              const origScore =
                origDim && typeof origDim.score === 'number'
                  ? Math.min(5, Math.max(0, origDim.score))
                  : null;
              const showRevisionDiff =
                hasRevision &&
                effectiveViewMode === 'revised' &&
                origScore !== null &&
                origScore !== dimScore;
              const barPct = (dimScore / 5) * 100;

              return (
                <div
                  key={dim.dimension}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA]/60 px-3.5 py-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#102A43]">
                      <span className="mr-1.5 font-mono text-[11px] text-[#2563EB] tabular-nums">
                        0{idx + 1}.
                      </span>
                      {dim.dimension}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {showRevisionDiff && (
                        <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                          was {origScore}/5
                        </span>
                      )}
                      <span className="font-mono text-xs font-bold text-[#102A43] tabular-nums">
                        {dimScore} / 5
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DBEAFE]">
                    <div
                      className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Revision Comparison Panel */}
      {hasRevision && revisedAssessment && revisedSubmission && (() => {
        const comp = revisedAssessment.revisionComparison;
        const origScore = comp?.originalTotalScore ?? originalAssessment.scoring?.totalScore ?? 0;
        const revScore = comp?.revisedTotalScore ?? revisedAssessment.scoring?.totalScore ?? 0;
        const deltaPts = comp?.scoreDelta ?? revScore - origScore;
        const origPct =
          comp?.originalPercentage ??
          originalAssessment.scoring?.percentage ??
          Math.round((origScore / 25) * 100);
        const revPct =
          comp?.revisedPercentage ??
          revisedAssessment.scoring?.percentage ??
          Math.round((revScore / 25) * 100);
        const deltaPct = comp?.percentageDelta ?? revPct - origPct;
        const deltas =
          comp?.dimensionDeltas && comp.dimensionDeltas.length > 0
            ? comp.dimensionDeltas
            : revisedAssessment.dimensions.map((dim) => {
                const origDim = originalAssessment.dimensions.find(
                  (od) => od.dimension === dim.dimension
                );
                const prevScore = origDim?.score ?? 0;
                return {
                  dimension: dim.dimension,
                  originalScore: prevScore,
                  revisedScore: dim.score,
                  delta: dim.score - prevScore,
                };
              });
        const improvementsList = comp?.improvementsMade ?? [];
        const remainingWeaknessesList = comp?.remainingWeaknesses ?? [];
        const revisionLabel =
          completedCount > 2 ? ` (Revision #${completedCount - 1})` : '';

        return (
          <section className="rounded-xl border border-[#BFDBFE] bg-[#DBEAFE]/25 p-6 space-y-5 animate-dealbreaker-fade">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#102A43]">
                  Revision Comparison: Original vs. Revised Submission{revisionLabel}
                </h2>
                <p className="mt-1 text-sm text-[#172B4D]">
                  <GlossaryText
                    text={
                      comp?.summary ??
                      'Comparison of your revised submission against your original submission and practice score.'
                    }
                  />
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg bg-white p-1 border border-[#E2E8F0] shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('revised')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    effectiveViewMode === 'revised'
                      ? 'bg-[#102A43] text-white'
                      : 'text-[#64748B] hover:text-[#102A43]'
                  }`}
                >
                  Revised Assessment
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('original')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    effectiveViewMode === 'original'
                      ? 'bg-[#102A43] text-white'
                      : 'text-[#64748B] hover:text-[#102A43]'
                  }`}
                >
                  Original Assessment
                </button>
              </div>
            </div>

            {/* Emphasized Numerical Score Progression */}
            <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#E2E8F0] bg-white p-4 sm:grid-cols-3">
              <div className="rounded-md bg-[#F5F7FA] p-3">
                <p className="text-xs font-medium text-[#64748B]">Original Practice Score</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#64748B] tabular-nums">
                  {origPct}%{' '}
                  <span className="text-xs font-normal">({origScore}/25)</span>
                </p>
              </div>
              <div className="rounded-md border border-[#BFDBFE] bg-[#DBEAFE]/20 p-3">
                <p className="text-xs font-semibold text-[#1E3A5F]">Revised Practice Score</p>
                <p className="mt-1 font-mono text-xl font-bold text-[#2563EB] tabular-nums">
                  {revPct}%{' '}
                  <span className="text-xs font-semibold text-[#102A43]">({revScore}/25)</span>
                </p>
              </div>
              <div
                className={`rounded-md border p-3 ${
                  deltaPts > 0
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : deltaPts < 0
                    ? 'border-red-200 bg-red-50/70'
                    : 'border-[#E2E8F0] bg-[#F5F7FA]'
                }`}
              >
                <p className="text-xs font-semibold text-[#102A43]">Score Difference</p>
                <div
                  className={`mt-1 flex items-center gap-1.5 font-mono text-base font-bold tabular-nums ${
                    deltaPts > 0
                      ? 'text-emerald-700'
                      : deltaPts < 0
                      ? 'text-red-700'
                      : 'text-[#64748B]'
                  }`}
                >
                  {deltaPts > 0 ? (
                    <TrendingUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : deltaPts < 0 ? (
                    <TrendingDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Minus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {deltaPct > 0 ? `+${deltaPct}` : deltaPct} percentage points (
                    {deltaPts > 0 ? `+${deltaPts}` : deltaPts} pts)
                  </span>
                </div>
              </div>
            </div>

            {deltas.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-[#E2E8F0] bg-white">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F5F7FA] text-[#64748B]">
                      <th className="py-2.5 pl-4 pr-3 font-semibold">Assessment Dimension</th>
                      <th className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                        Original
                      </th>
                      <th className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                        Revised
                      </th>
                      <th className="py-2.5 pl-3 pr-4 text-right font-mono font-semibold tabular-nums">
                        Change
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {deltas.map((item) => (
                      <tr key={item.dimension} className="hover:bg-[#F5F7FA]/60 transition-colors">
                        <td className="py-2 pl-4 pr-3 font-medium text-[#172B4D]">
                          {item.dimension}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-[#64748B] tabular-nums">
                          {item.originalScore} / 5
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-[#102A43] tabular-nums">
                          {item.revisedScore} / 5
                        </td>
                        <td
                          className={`py-2 pl-3 pr-4 text-right font-mono font-semibold tabular-nums ${
                            item.delta > 0
                              ? 'text-emerald-700'
                              : item.delta < 0
                              ? 'text-red-700'
                              : 'text-[#64748B]'
                          }`}
                        >
                          {item.delta > 0 ? `+${item.delta}` : item.delta}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-2">
                <p className="text-xs font-semibold text-emerald-700">Improvements Made</p>
                {improvementsList.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-sm text-[#172B4D]">
                    {improvementsList.map((item, idx) => (
                      <li key={idx}>
                        <GlossaryText text={item} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[#64748B]">
                    No measurable improvements identified compared with the original submission.
                  </p>
                )}
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-4 space-y-2">
                <p className="text-xs font-semibold text-amber-700">Remaining Weaknesses</p>
                {remainingWeaknessesList.length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-sm text-[#172B4D]">
                    {remainingWeaknessesList.map((item, idx) => (
                      <li key={idx}>
                        <GlossaryText text={item} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[#64748B]">No remaining weaknesses noted.</p>
                )}
              </div>
            </div>
          </section>
        );
      })()}

      {/* 2. Strengths vs. Overlooked Risks (Collapsible) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
        <button
          type="button"
          aria-expanded={showStrengthsRisks}
          onClick={() => setShowStrengthsRisks((p) => !p)}
          className="flex w-full items-center justify-between border-b border-[#E2E8F0] bg-[#F5F7FA] px-6 py-4 text-left hover:bg-[#EEF2F6] transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#2563EB]"
        >
          <span className="font-display text-base font-semibold text-[#102A43]">
            Key Strengths & Overlooked Risks ({strengthsList.length} strengths · {overlookedList.length} gaps)
          </span>
          {showStrengthsRisks ? (
            <ChevronUp className="h-4 w-4 text-[#64748B] shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#64748B] shrink-0" />
          )}
        </button>

        <SmoothCollapse isOpen={showStrengthsRisks}>
          <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] md:grid-cols-2 md:divide-x md:divide-y-0">
            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                <h2 className="font-display text-sm font-semibold text-[#102A43]">
                  Strengths of Your Submission
                </h2>
              </div>
              {strengthsList.length > 0 ? (
                <ul className="space-y-2 text-sm leading-relaxed text-[#172B4D]">
                  {strengthsList.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600"
                        aria-hidden="true"
                      />
                      <span>
                        <GlossaryText text={item} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[#64748B]">No specific strengths noted.</p>
              )}
            </div>

            <div className="p-6 space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                <h2 className="font-display text-sm font-semibold text-[#102A43]">
                  Overlooked Risks & Information Gaps
                </h2>
              </div>
              {overlookedList.length > 0 ? (
                <ul className="space-y-2 text-sm leading-relaxed text-[#172B4D]">
                  {overlookedList.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-600"
                        aria-hidden="true"
                      />
                      <span>
                        <GlossaryText text={item} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[#64748B]">
                  No additional material risks identified.
                </p>
              )}
            </div>
          </div>
        </SmoothCollapse>
      </section>

      {/* 3. Detailed Five-Dimension Credit Evaluation (Collapsible) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
        <button
          type="button"
          aria-expanded={showDimensions}
          onClick={() => setShowDimensions((p) => !p)}
          className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F5F7FA] px-6 py-4 text-left hover:bg-[#EEF2F6] transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#2563EB]"
        >
          <span className="font-display text-base font-semibold text-[#102A43]">
            Evaluation Across the Five Credit Dimensions
          </span>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs font-semibold text-[#1E3A5F] tabular-nums">
              Total: {totalScore} / {maxScore} ({percentage}%)
            </span>
            {showDimensions ? (
              <ChevronUp className="h-4 w-4 text-[#64748B]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#64748B]" />
            )}
          </div>
        </button>

        <SmoothCollapse isOpen={showDimensions}>
          <div className="divide-y divide-[#E2E8F0]">
            {dimensionsList.map((dim, idx) => {
              const dimScore =
                typeof dim.score === 'number' ? Math.min(5, Math.max(0, dim.score)) : 0;
              const barPct = (dimScore / 5) * 100;
              return (
                <div key={dim.dimension} className="p-6 space-y-3 hover:bg-[#F5F7FA]/40 transition-colors">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-display text-sm font-semibold text-[#102A43]">
                      <span className="mr-2 font-mono text-xs text-[#2563EB] tabular-nums">
                        0{idx + 1}.
                      </span>
                      {dim.dimension}
                    </h3>
                    <div className="flex items-center gap-4">
                      <span className="font-mono text-sm font-bold text-[#102A43] tabular-nums">
                        {dimScore} / 5
                      </span>
                      <StatusLabel status={dim.status} />
                    </div>
                  </div>
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-[#DBEAFE]"
                    role="progressbar"
                    aria-label={`${dim.dimension} practice score`}
                    aria-valuenow={dimScore}
                    aria-valuemin={0}
                    aria-valuemax={5}
                  >
                    <div
                      className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                  <p className="text-sm leading-relaxed text-[#172B4D]">
                    <GlossaryText text={dim.evaluation} />
                  </p>
                  <p className="text-xs font-medium text-[#64748B]">
                    Key takeaway: <GlossaryText text={dim.keyTakeaway} />
                  </p>
                </div>
              );
            })}
          </div>
        </SmoothCollapse>
      </section>

      {/* 4. Evidence & Due Diligence Audit (Collapsible) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
        <button
          type="button"
          aria-expanded={showAudit}
          onClick={() => setShowAudit((p) => !p)}
          className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F5F7FA] px-6 py-4 text-left hover:bg-[#EEF2F6] transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#2563EB]"
        >
          <span className="font-display text-base font-semibold text-[#102A43]">
            Due Diligence & Information Audit
          </span>
          {showAudit ? (
            <ChevronUp className="h-4 w-4 text-[#64748B]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#64748B]" />
          )}
        </button>

        <SmoothCollapse isOpen={showAudit}>
          <div className="p-6 space-y-4">
            <p className="text-[11px] text-[#64748B]">
              Double-click underlined financial terms for definitions, or use the Glossary button above.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[#102A43]">
                  Initially Visible Facts Referenced
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-[#172B4D]">
                  {(breakdown.initiallyVisibleUsed ?? []).length > 0 ? (
                    (breakdown.initiallyVisibleUsed ?? []).map((x, i) => (
                      <li key={i}>
                        <GlossaryText text={x} />
                      </li>
                    ))
                  ) : (
                    <li className="text-[#64748B]">None explicitly cited.</li>
                  )}
                </ul>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[#102A43]">
                  Discovered via Management Interview
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-[#172B4D]">
                  {(breakdown.discoveredInInterview ?? []).length > 0 ? (
                    (breakdown.discoveredInInterview ?? []).map((x, i) => (
                      <li key={i}>
                        <GlossaryText text={x} />
                      </li>
                    ))
                  ) : (
                    <li className="text-[#64748B]">No hidden management facts were uncovered.</li>
                  )}
                </ul>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[#102A43]">Remained Undisclosed / Missed</h3>
                <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-[#172B4D]">
                  {(breakdown.missedOrUndisclosed ?? []).length > 0 ? (
                    (breakdown.missedOrUndisclosed ?? []).map((x, i) => (
                      <li key={i}>
                        <GlossaryText text={x} />
                      </li>
                    ))
                  ) : (
                    <li className="text-[#64748B]">No undisclosed management facts remain.</li>
                  )}
                </ul>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-4 space-y-2">
                <h3 className="text-xs font-semibold text-[#102A43]">
                  Unresolvable Case Information Gaps
                </h3>
                {attemptedUnavailable.length > 0 && (
                  <div className="space-y-1 pb-2 border-b border-[#E2E8F0]">
                    <p className="text-[11px] font-semibold text-[#1E3A5F]">
                      Asked by Analyst (Unavailable in Case — Credited):
                    </p>
                    <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-[#172B4D]">
                      {attemptedUnavailable.map((x, i) => (
                        <li key={i}>
                          <GlossaryText text={x} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {(breakdown.unresolvableGaps ?? []).length > 0 ? (
                  <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-[#172B4D]">
                    {(breakdown.unresolvableGaps ?? []).map((x, i) => (
                      <li key={i}>
                        <GlossaryText text={x} />
                      </li>
                    ))}
                  </ul>
                ) : attemptedUnavailable.length > 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No additional unresolvable gaps beyond the items investigated above.
                  </p>
                ) : (
                  <p className="text-xs text-[#64748B]">No unresolvable gaps identified.</p>
                )}
              </div>
            </div>
          </div>
        </SmoothCollapse>
      </section>

      {/* 5. Reference Credit Analysis & Suggestions (Collapsible) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
        <button
          type="button"
          aria-expanded={showReference}
          onClick={() => setShowReference((p) => !p)}
          className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F5F7FA] px-6 py-4 text-left hover:bg-[#EEF2F6] transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#2563EB]"
        >
          <span className="font-display text-base font-semibold text-[#102A43]">
            Reference Credit Analysis & Suggestions
          </span>
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-[#1E3A5F]">
              Underlying Credit Profile: {refAnalysis.creditProfileReveal}
            </span>
            {showReference ? (
              <ChevronUp className="h-4 w-4 text-[#64748B]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#64748B]" />
            )}
          </div>
        </button>

        <SmoothCollapse isOpen={showReference}>
          <div className="grid grid-cols-1 divide-y divide-[#E2E8F0] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            <div className="lg:col-span-7 bg-[#F5F7FA]/45 p-6 space-y-4">
              <p className="text-sm leading-relaxed text-[#172B4D]">
                <GlossaryText text={refAnalysis.analysisNarrative} />
              </p>

              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#102A43]">Core Credit Drivers</h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-[#172B4D]">
                    {keyDrivers.map((d, i) => (
                      <li key={i}>
                        <GlossaryText text={d} />
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#102A43]">
                    Recommended Safeguards / Next Steps
                  </h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs leading-relaxed text-[#172B4D]">
                    {refNextSteps.map((c, i) => (
                      <li key={i}>
                        <GlossaryText text={c} />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-[#102A43]">
                Specific Suggestions for Improvement
              </h2>
              {suggestionsList.length > 0 ? (
                <ul className="space-y-3 text-sm leading-relaxed text-[#172B4D]">
                  {suggestionsList.map((sug, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="font-mono text-xs font-semibold text-[#2563EB] mt-0.5 tabular-nums">
                        0{i + 1}.
                      </span>
                      <span>
                        <GlossaryText text={sug} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-[#64748B]">No additional suggestions at this time.</p>
              )}
            </div>
          </div>
        </SmoothCollapse>
      </section>

      {/* 6. Collapsible Case Financials & Transcript Review */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
        <button
          type="button"
          aria-expanded={showCaseReference}
          onClick={() => setShowCaseReference((prev) => !prev)}
          className="flex w-full items-center justify-between px-6 py-4 text-left text-sm font-semibold text-[#102A43] hover:bg-[#F5F7FA] transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#2563EB]"
        >
          <span>Review Case Financials & Management Interview Transcript</span>
          {showCaseReference ? (
            <ChevronUp className="h-4 w-4 text-[#64748B]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#64748B]" />
          )}
        </button>

        <SmoothCollapse isOpen={showCaseReference}>
          <div className="border-t border-[#E2E8F0] p-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <FinancialOverviewPanel caseData={caseData} compact />
            </div>
            <div className="lg:col-span-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-[#102A43]">
                Management Interview Transcript
              </h3>
              {safeMessages.length === 0 ? (
                <p className="text-sm text-[#64748B]">No interview questions were asked.</p>
              ) : (
                <div className="max-h-[520px] overflow-y-auto space-y-3 pr-1">
                  {safeMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-3 text-xs leading-relaxed text-[#172B4D]"
                    >
                      <div className="mb-1 font-semibold text-[#102A43]">
                        {msg.role === 'user' ? 'Analyst (You)' : 'Management / Guidance'}
                      </div>
                      <p className="whitespace-pre-wrap">
                        {msg.role === 'user' ? msg.content : <GlossaryText text={msg.content} />}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SmoothCollapse>
      </section>
    </div>
  );
}
