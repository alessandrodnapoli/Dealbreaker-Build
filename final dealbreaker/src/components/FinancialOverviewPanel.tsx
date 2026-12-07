import { useState } from 'react';
import { ChevronDown, ChevronUp, Info } from 'lucide-react';
import type { PublicCaseData } from '../types/dealbreaker';
import { formatCompanyAge, formatFullFinancingAmount } from '../utils/formatters';
import { FinancialPerformanceChart } from './FinancialPerformanceChart';
import { GlossaryText } from './GlossaryText';
import { SmoothCollapse } from './SmoothCollapse';

interface FinancialOverviewPanelProps {
  caseData: PublicCaseData;
  compact?: boolean;
}

function formatMetricNumber(value: number | null, applicable: boolean): string {
  if (!applicable) return 'N/A';
  if (value === null) return 'Unavailable';
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `(${formatted})` : formatted;
}

export function FinancialOverviewPanel({ caseData, compact = false }: FinancialOverviewPanelProps) {
  const [showRatios, setShowRatios] = useState(!compact);
  const { financials, financingRequest } = caseData;
  const initialNotes = Array.isArray(caseData.initialCaseNotes) ? caseData.initialCaseNotes : [];
  const financialRows = Array.isArray(financials?.rows) ? financials.rows : [];
  const financialRatios = Array.isArray(financials?.ratios) ? financials.ratios : [];
  const limitations = Array.isArray(financials?.analyticalLimitations) ? financials.analyticalLimitations : [];

  const difficultyLabel =
    caseData.difficulty.charAt(0).toUpperCase() + caseData.difficulty.slice(1);

  return (
    <div className="space-y-6">
      {/* Borrower Header & Background */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="space-y-4">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#64748B]">
              <span>{caseData.industry}</span>
              <span aria-hidden="true">·</span>
              <span>{formatCompanyAge(caseData.operatingHistory)}</span>
              <span aria-hidden="true">·</span>
              <span>{difficultyLabel} Case</span>
            </div>
            <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#102A43]">
              {caseData.companyName}
            </h1>
          </div>

          <p className="text-sm leading-relaxed text-[#172B4D]">
            <GlossaryText text={caseData.businessBackground} />
          </p>

          {/* Financing Request Block */}
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-[#64748B]">Requested Facility</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#102A43] tabular-nums">
                  {formatFullFinancingAmount(
                    financingRequest.amount,
                    financingRequest.currency,
                    financingRequest.unitLabel
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#64748B]">Stated Purpose</p>
                <p className="mt-0.5 text-sm font-semibold text-[#102A43]">
                  <GlossaryText text={financingRequest.purpose} />
                </p>
              </div>
            </div>
            <p className="mt-3 border-t border-[#E2E8F0] pt-3 text-sm leading-relaxed text-[#172B4D]">
              <GlossaryText text={financingRequest.summary} />
            </p>
          </div>

          {/* Initial Intake Notes */}
          {initialNotes.length > 0 && (
            <div className="space-y-2 pt-1">
              <h2 className="font-display text-xs font-semibold tracking-wide text-[#64748B]">
                Initial File Context
              </h2>
              <ul className="space-y-1.5 text-sm text-[#172B4D]">
                {initialNotes.map((note, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#3B82F6]" aria-hidden="true" />
                    <span>
                      <GlossaryText text={note} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Two-Period Historical Financial Summary */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
        <div className="border-b border-[#E2E8F0] bg-[#F5F7FA] px-6 py-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#102A43]">
              Financial Overview
            </h2>
            <p className="text-xs text-[#64748B]">
              {financials.basisLabel} · {financials.currency} ({financials.unitLabel})
            </p>
          </div>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Double-click underlined financial terms (or tap on touch / press Enter) for definitions.
          </p>
        </div>

        {/* Interactive Two-Period Financial Chart */}
        <FinancialPerformanceChart financials={financials} defaultCollapsed={compact} />

        {/* Two-Period Financial Table with Sticky Header */}
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_0_#E2E8F0]">
              <tr className="text-xs font-semibold text-[#64748B]">
                <th className="bg-[#F5F7FA]/95 py-3 pl-6 pr-3 backdrop-blur-xs">Metric</th>
                <th className="bg-[#F5F7FA]/95 px-3 py-3 text-right font-mono tabular-nums backdrop-blur-xs">
                  {financials.periodPriorLabel}
                </th>
                <th className="bg-[#F5F7FA]/95 px-3 py-3 text-right font-mono tabular-nums backdrop-blur-xs">
                  {financials.periodCurrentLabel}
                </th>
                <th className="bg-[#F5F7FA]/95 py-3 pl-3 pr-6 text-right font-mono tabular-nums backdrop-blur-xs">
                  Change
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {financialRows.map((row) => {
                const isNegativeChange =
                  row.changePct !== null &&
                  ((row.key === 'existingDebt' && row.changePct > 0) ||
                    (row.key !== 'existingDebt' && row.key !== 'accountsReceivable' && row.key !== 'inventory' && row.changePct < 0));

                const isPositiveChange =
                  row.changePct !== null &&
                  ((row.key === 'existingDebt' && row.changePct < 0) ||
                    ((row.key === 'revenue' || row.key === 'ebitda' || row.key === 'operatingCashFlow' || row.key === 'cash') &&
                      row.changePct > 0));

                return (
                  <tr key={row.key} className="hover:bg-[#F5F7FA]/60 transition-colors">
                    <td className="py-3 pl-6 pr-3">
                      <div className="font-medium text-[#172B4D]">
                        <GlossaryText text={row.label} />
                      </div>
                      {row.note && (
                        <div className="mt-0.5 text-xs text-[#64748B]">
                          <GlossaryText text={row.note} />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-[#172B4D] tabular-nums whitespace-nowrap">
                      {formatMetricNumber(row.prior, row.applicable)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-medium text-[#102A43] tabular-nums whitespace-nowrap">
                      {formatMetricNumber(row.current, row.applicable)}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-right font-mono tabular-nums whitespace-nowrap">
                      {row.changeDisplay === 'N/A' || row.changeDisplay === 'Unavailable' ? (
                        <span className="text-xs text-[#64748B]">{row.changeDisplay}</span>
                      ) : row.changeDisplay === 'N/M' ? (
                        <span className="text-xs font-medium text-amber-700" title={row.note}>
                          N/M ({row.changeAbs !== null ? (row.changeAbs > 0 ? `+${row.changeAbs}` : row.changeAbs) : '—'})
                        </span>
                      ) : (
                        <span
                          className={`text-xs font-medium ${
                            isPositiveChange
                              ? 'text-emerald-700'
                              : isNegativeChange
                              ? 'text-red-700'
                              : 'text-[#172B4D]'
                          }`}
                        >
                          {row.changeDisplay}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Deterministic Verified Ratios Accordion */}
        <div className="border-t border-[#E2E8F0]">
          <button
            type="button"
            aria-expanded={showRatios}
            onClick={() => setShowRatios((prev) => !prev)}
            className="flex w-full items-center justify-between px-6 py-3.5 text-left text-xs font-semibold text-[#102A43] hover:bg-[#F5F7FA] transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#2563EB]"
          >
            <span>Verified Credit Metrics & Analytical Boundaries</span>
            {showRatios ? (
              <ChevronUp className="h-4 w-4 text-[#64748B]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#64748B]" />
            )}
          </button>

          <SmoothCollapse isOpen={showRatios}>
            <div className="border-t border-[#E2E8F0] bg-[#F5F7FA]/50 px-6 py-4 space-y-4">
              <div className="max-h-[340px] overflow-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 bg-[#F5F7FA] shadow-[0_1px_0_0_#E2E8F0]">
                    <tr className="text-[#64748B]">
                      <th className="py-2 pr-3 font-semibold">Ratio / Metric</th>
                      <th className="px-2 py-2 font-semibold">Formula</th>
                      <th className="px-2 py-2 text-right font-mono font-semibold tabular-nums">
                        {financials.periodPriorLabel}
                      </th>
                      <th className="py-2 pl-2 text-right font-mono font-semibold tabular-nums">
                        {financials.periodCurrentLabel}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {financialRatios.map((ratio) => (
                      <tr key={ratio.id} className="hover:bg-white/70 transition-colors">
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-[#172B4D]">
                            <GlossaryText text={ratio.label} />
                          </div>
                          {ratio.caveat && (
                            <div className="mt-0.5 text-[11px] text-[#64748B]">
                              <GlossaryText text={ratio.caveat} />
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-[11px] text-[#64748B]">
                          {ratio.formula}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono text-[#172B4D] tabular-nums whitespace-nowrap">
                          {ratio.priorValue}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono font-medium text-[#102A43] tabular-nums whitespace-nowrap">
                          {ratio.currentValue}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Analytical Limitations */}
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-3.5">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]" />
                  <div className="space-y-1 text-xs text-[#64748B]">
                    <p className="font-semibold text-[#102A43]">Scope & Calculation Limitations</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {limitations.map((lim, i) => (
                        <li key={i}>
                          <GlossaryText text={lim} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </SmoothCollapse>
        </div>
      </section>
    </div>
  );
}
