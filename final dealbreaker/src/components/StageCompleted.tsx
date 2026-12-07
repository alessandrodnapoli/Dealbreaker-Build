import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Minus,
  PlusCircle,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  AssessmentResult,
  CompletedSubmissionEntry,
  DimensionStatus,
  PublicCaseData,
  SubmittedRecommendation,
} from '../types/dealbreaker';
import { formatCompanyAge } from '../utils/formatters';
import { AssessmentRadarChart } from './AssessmentRadarChart';

interface StageCompletedProps {
  caseData: PublicCaseData;
  submissionHistory: CompletedSubmissionEntry[];
  originalSubmission: SubmittedRecommendation;
  originalAssessment: AssessmentResult;
  revisedSubmission: SubmittedRecommendation | null;
  revisedAssessment: AssessmentResult | null;
  onDownloadReport: () => void;
  onStartNewCase: () => void;
  onBackToAssessment: () => void;
}

function DimensionStatusBadge({ status }: { status: DimensionStatus }) {
  const colorClass =
    status === 'Excellent' || status === 'Strong'
      ? 'text-emerald-700'
      : status === 'Adequate'
      ? 'text-[#1E3A5F]'
      : status === 'Limited'
      ? 'text-amber-700'
      : 'text-red-700';

  return <span className={`text-xs font-semibold ${colorClass}`}>{status}</span>;
}

export function StageCompleted({
  caseData,
  submissionHistory,
  originalSubmission,
  originalAssessment,
  revisedSubmission,
  revisedAssessment,
  onDownloadReport,
  onStartNewCase,
  onBackToAssessment,
}: StageCompletedProps) {
  const hasRevision =
    Array.isArray(submissionHistory) &&
    submissionHistory.length >= 2 &&
    Boolean(revisedSubmission && revisedAssessment) &&
    revisedAssessment !== originalAssessment &&
    revisedSubmission?.submissionId !== originalSubmission.submissionId;
  const finalSubmission =
    hasRevision && revisedSubmission ? revisedSubmission : originalSubmission;
  const finalAssessment =
    hasRevision && revisedAssessment ? revisedAssessment : originalAssessment;

  const dimensionsList = Array.isArray(finalAssessment.dimensions)
    ? finalAssessment.dimensions
    : [];
  const totalScore = finalAssessment.scoring?.totalScore ?? 0;
  const maxScore = finalAssessment.scoring?.maxScore ?? 25;
  const percentage =
    finalAssessment.scoring?.percentage ?? Math.round((totalScore / maxScore) * 100);
  const difficultyLabel =
    caseData.difficulty.charAt(0).toUpperCase() + caseData.difficulty.slice(1);

  const comp = revisedAssessment?.revisionComparison;
  const origScore = comp?.originalTotalScore ?? originalAssessment.scoring?.totalScore ?? 0;
  const origPct =
    comp?.originalPercentage ??
    originalAssessment.scoring?.percentage ??
    Math.round((origScore / maxScore) * 100);
  const deltaPts = comp?.scoreDelta ?? totalScore - origScore;
  const deltaPct = comp?.percentageDelta ?? percentage - origPct;

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      {/* Completion Banner */}
      <section className="rounded-xl border border-[#BFDBFE] bg-white p-6 sm:p-8 space-y-6 animate-dealbreaker-fade">
        <div className="flex flex-col gap-5 border-b border-[#E2E8F0] pb-6 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#2563EB]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Simulation Completed</span>
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#102A43] [text-wrap:balance]">
              {caseData.companyName}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#64748B]">
              <span>{caseData.industry}</span>
              <span aria-hidden="true">·</span>
              <span>{formatCompanyAge(caseData.operatingHistory)}</span>
              <span aria-hidden="true">·</span>
              <span>{difficultyLabel} Difficulty</span>
            </div>
            <p className="max-w-2xl pt-1 text-sm leading-relaxed text-[#172B4D]">
              You have completed this commercial credit analysis simulation. Download your PDF case
              report to retain your full financial review, interview transcript, notes, and feedback,
              or start a new case to practice another borrower profile.
            </p>
          </div>

          {/* Two Primary Actions */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onDownloadReport}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2563EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#2563EB] transition-colors hover:bg-[#DBEAFE]/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Case Report</span>
            </button>
            <button
              type="button"
              onClick={onStartNewCase}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E3A5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>Start New Case</span>
            </button>
          </div>
        </div>

        {/* Final Score & Recommendation Summary */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
          <div className="md:col-span-5 rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-5 space-y-3">
            <p className="text-xs font-semibold text-[#64748B]">
              Final Educational Practice Score ({difficultyLabel})
            </p>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-4xl font-bold tracking-tight text-[#102A43] tabular-nums">
                {percentage}%
              </span>
              <span className="font-mono text-sm font-semibold text-[#1E3A5F] tabular-nums">
                {totalScore} / {maxScore} pts
              </span>
            </div>
            <div
              className="h-2.5 w-full overflow-hidden rounded-full bg-[#DBEAFE]"
              role="progressbar"
              aria-label="Final educational practice score"
              aria-valuenow={percentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-[#2563EB]"
                style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
              />
            </div>
          </div>

          <div className="md:col-span-7 rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-5 flex flex-col justify-between gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-[#64748B]">Final Lending Recommendation</p>
                <p className="mt-1 font-display text-lg font-bold text-[#102A43]">
                  {finalSubmission.decision}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#64748B]">Reference Stance</p>
                <p className="mt-1 font-display text-base font-semibold text-[#1E3A5F]">
                  {finalAssessment.referenceAnalysis.recommendedDecision}
                </p>
              </div>
            </div>

            {hasRevision && (
              <div className="border-t border-[#E2E8F0] pt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#64748B]">
                  <span>Original: </span>
                  <strong className="font-mono text-[#102A43] tabular-nums">
                    {origPct}% ({origScore}/25)
                  </strong>
                  <span className="mx-2" aria-hidden="true">
                    →
                  </span>
                  <span>Revised: </span>
                  <strong className="font-mono text-[#2563EB] tabular-nums">
                    {percentage}% ({totalScore}/25)
                  </strong>
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 font-mono text-xs font-bold tabular-nums ${
                    deltaPts > 0
                      ? 'text-emerald-700'
                      : deltaPts < 0
                      ? 'text-red-700'
                      : 'text-[#64748B]'
                  }`}
                >
                  {deltaPts > 0 ? (
                    <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : deltaPts < 0 ? (
                    <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {deltaPct > 0 ? `+${deltaPct}` : deltaPct} percentage points (
                    {deltaPts > 0 ? `+${deltaPts}` : deltaPts} pts)
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Performance Across the Five Assessment Dimensions */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden animate-dealbreaker-fade">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F5F7FA] px-6 py-4">
          <h2 className="font-display text-base font-semibold text-[#102A43]">
            Credit Analysis Performance
          </h2>
          <span className="font-mono text-xs font-semibold text-[#1E3A5F] tabular-nums">
            Total: {totalScore} / {maxScore} ({percentage}%)
          </span>
        </div>

        <div className="grid grid-cols-1 items-center gap-6 p-4 sm:p-6 lg:grid-cols-12">
          <div className="lg:col-span-8 flex items-center justify-center">
            <AssessmentRadarChart
              dimensions={finalAssessment.dimensions}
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
              const origDimScore =
                origDim && typeof origDim.score === 'number'
                  ? Math.min(5, Math.max(0, origDim.score))
                  : null;
              const showRevisionDiff =
                hasRevision && origDimScore !== null && origDimScore !== dimScore;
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
                      <DimensionStatusBadge status={dim.status} />
                      {showRevisionDiff && (
                        <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                          ({origDimScore}→{dimScore})
                        </span>
                      )}
                      <span className="font-mono text-xs font-bold text-[#102A43] tabular-nums">
                        {dimScore} / 5
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DBEAFE]">
                    <div
                      className="h-full rounded-full bg-[#2563EB]"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Secondary Navigation & Disclaimer */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] px-4 py-3 text-xs text-[#64748B]">
        <p>
          <strong className="font-semibold text-[#102A43]">Educational Practice Notice:</strong>{' '}
          Scores evaluate commercial credit reasoning for educational practice on a fictional borrower
          and are not official grades, credit ratings, or lending advice.
        </p>
        <button
          type="button"
          onClick={onBackToAssessment}
          className="inline-flex items-center gap-1.5 font-semibold text-[#2563EB] hover:underline whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Review Full Assessment</span>
        </button>
      </div>
    </div>
  );
}
