import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp } from 'lucide-react';
import type { ComputedFinancialRow, ComputedFinancialSummary, FinancialMetricInput } from '../types/dealbreaker';
import { SmoothCollapse } from './SmoothCollapse';

interface FinancialPerformanceChartProps {
  financials: ComputedFinancialSummary;
  defaultCollapsed?: boolean;
}

const CHART_METRIC_KEYS: FinancialMetricInput['key'][] = [
  'revenue',
  'ebitda',
  'operatingCashFlow',
  'accountsReceivable',
  'existingDebt',
  'cash',
];

const SHORT_TAB_LABELS: Record<FinancialMetricInput['key'], string> = {
  revenue: 'Revenue',
  ebitda: 'EBITDA',
  operatingCashFlow: 'Operating Cash Flow',
  accountsReceivable: 'Accounts Receivable',
  inventory: 'Inventory',
  existingDebt: 'Existing Debt',
  cash: 'Cash Balance',
};

function formatCompactTick(val: number): string {
  const abs = Math.abs(val);
  let text: string;
  if (abs >= 1_000_000) {
    text = `${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  } else if (abs >= 1_000) {
    text = `${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  } else {
    text = abs.toLocaleString('en-US', { maximumFractionDigits: 1 });
  }
  return val < 0 ? `-${text}` : text;
}

function formatExactMetric(value: number): string {
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `(${formatted})` : formatted;
}

export function FinancialPerformanceChart({
  financials,
  defaultCollapsed = false,
}: FinancialPerformanceChartProps) {
  const rows = Array.isArray(financials?.rows) ? financials.rows : [];
  const availableMetricRows = useMemo(() => {
    const byKey = new Map<FinancialMetricInput['key'], ComputedFinancialRow>();
    for (const r of rows) {
      byKey.set(r.key, r);
    }
    return CHART_METRIC_KEYS.map((k) => byKey.get(k)).filter(
      (r): r is ComputedFinancialRow => Boolean(r)
    );
  }, [rows]);

  const [selectedKey, setSelectedKey] = useState<FinancialMetricInput['key']>('revenue');
  const [isOpen, setIsOpen] = useState(!defaultCollapsed);
  const [hoveredPeriod, setHoveredPeriod] = useState<'prior' | 'current' | null>(null);

  const activeRow =
    availableMetricRows.find((r) => r.key === selectedKey) ?? availableMetricRows[0];

  if (!activeRow) return null;

  const hasValidNumbers =
    activeRow.applicable &&
    typeof activeRow.prior === 'number' &&
    Number.isFinite(activeRow.prior) &&
    typeof activeRow.current === 'number' &&
    Number.isFinite(activeRow.current);

  const priorVal = hasValidNumbers ? (activeRow.prior as number) : 0;
  const currentVal = hasValidNumbers ? (activeRow.current as number) : 0;

  // Compute chart domain supporting both positive and negative values cleanly
  const rawMin = Math.min(0, priorVal, currentVal);
  const rawMax = Math.max(0, priorVal, currentVal);
  const span = rawMax - rawMin || 1;
  const domainMax = rawMax > 0 ? rawMax + span * 0.14 : 0;
  const domainMin = rawMin < 0 ? rawMin - span * 0.14 : 0;
  const domainSpan = domainMax - domainMin || 1;

  // SVG layout coordinates
  const svgW = 480;
  const svgH = 190;
  const padLeft = 56;
  const padRight = 24;
  const padTop = 18;
  const padBottom = 32;
  const plotW = svgW - padLeft - padRight;
  const plotH = svgH - padTop - padBottom;

  const yForValue = (val: number) =>
    padTop + ((domainMax - val) / domainSpan) * plotH;

  const zeroY = yForValue(0);

  const ticks = useMemo(() => {
    if (domainMin < 0 && domainMax > 0) {
      return [domainMax, 0, domainMin];
    }
    if (domainMax === 0 && domainMin < 0) {
      return [0, domainMin * 0.5, domainMin];
    }
    return [domainMax, domainMax * 0.5, 0];
  }, [domainMax, domainMin]);

  const barWidth = 76;
  const priorX = padLeft + plotW * 0.28 - barWidth / 2;
  const currentX = padLeft + plotW * 0.72 - barWidth / 2;

  const priorYVal = yForValue(priorVal);
  const priorBarY = priorVal >= 0 ? priorYVal : zeroY;
  const priorBarH = Math.max(2, Math.abs(zeroY - priorYVal));

  const currentYVal = yForValue(currentVal);
  const currentBarY = currentVal >= 0 ? currentYVal : zeroY;
  const currentBarH = Math.max(2, Math.abs(zeroY - currentYVal));

  const tooltipData =
    hoveredPeriod === 'prior'
      ? {
          period: financials.periodPriorLabel,
          value: priorVal,
          xCenter: priorX + barWidth / 2,
          barTopY: priorBarY,
        }
      : hoveredPeriod === 'current'
      ? {
          period: financials.periodCurrentLabel,
          value: currentVal,
          xCenter: currentX + barWidth / 2,
          barTopY: currentBarY,
        }
      : null;

  return (
    <div className="border-b border-[#E2E8F0] bg-white">
      <div className="flex items-center justify-between px-6 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#102A43]">
          <BarChart3 className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
          <span>Period Comparison Chart</span>
        </div>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls="financial-performance-chart-body"
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-[#2563EB] hover:bg-[#F5F7FA] transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          <span>{isOpen ? 'Collapse Chart' : 'Expand Chart'}</span>
          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      <SmoothCollapse isOpen={isOpen} id="financial-performance-chart-body">
        <div className="px-6 pb-5 pt-1 space-y-3">
          {/* Metric Selector */}
          <div
            className="flex flex-wrap items-center gap-1 rounded-lg bg-[#F5F7FA] p-1 border border-[#E2E8F0]"
            role="tablist"
            aria-label="Select financial metric to chart"
          >
            {availableMetricRows.map((row) => {
              const active = row.key === activeRow.key;
              return (
                <button
                  key={row.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedKey(row.key);
                    setHoveredPeriod(null);
                  }}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                    active
                      ? 'bg-white text-[#102A43] shadow-xs ring-1 ring-[#E2E8F0]'
                      : 'text-[#64748B] hover:text-[#102A43]'
                  }`}
                >
                  {SHORT_TAB_LABELS[row.key] ?? row.label}
                </button>
              );
            })}
          </div>

          {!hasValidNumbers ? (
            <div className="flex min-h-[160px] flex-col items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F5F7FA]/60 px-4 py-6 text-center">
              <p className="text-xs font-semibold text-[#102A43]">
                {activeRow.label}: {!activeRow.applicable ? 'Not Applicable' : 'Unavailable'}
              </p>
              {activeRow.note && (
                <p className="mt-1 max-w-md text-xs text-[#64748B]">{activeRow.note}</p>
              )}
            </div>
          ) : (
            <div className="relative rounded-lg border border-[#E2E8F0] bg-[#F5F7FA]/40 px-3 pt-3 pb-2">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-medium text-[#64748B]">
                  {activeRow.label} ({financials.currency}, {financials.unitLabel})
                </span>
                <div className="flex items-center gap-4 text-[11px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-xs bg-[#60A5FA]"
                      aria-hidden="true"
                    />
                    <span className="font-mono tabular-nums">{financials.periodPriorLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-xs bg-[#1E3A5F]"
                      aria-hidden="true"
                    />
                    <span className="font-mono tabular-nums">{financials.periodCurrentLabel}</span>
                  </span>
                </div>
              </div>

              <div className="relative">
                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-auto max-h-[210px] overflow-visible select-none"
                  role="img"
                  aria-label={`${activeRow.label} comparison chart for ${financials.periodPriorLabel} and ${financials.periodCurrentLabel}`}
                >
                  {/* Gridlines and Y-axis ticks */}
                  {ticks.map((tickVal, idx) => {
                    const y = yForValue(tickVal);
                    const isZero = Math.abs(tickVal) < 1e-6;
                    return (
                      <g key={idx}>
                        <line
                          x1={padLeft}
                          y1={y}
                          x2={svgW - padRight}
                          y2={y}
                          stroke={isZero ? '#94A3B8' : '#E2E8F0'}
                          strokeWidth={isZero ? 1.25 : 1}
                          strokeDasharray={isZero && domainMin < 0 ? '3 3' : undefined}
                        />
                        <text
                          x={padLeft - 8}
                          y={y + 3.5}
                          textAnchor="end"
                          className="fill-[#64748B] font-mono text-[10px] tabular-nums"
                        >
                          {formatCompactTick(tickVal)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Prior Period Bar */}
                  <g
                    tabIndex={0}
                    role="button"
                    aria-label={`${financials.periodPriorLabel}: ${formatExactMetric(priorVal)} ${financials.unitLabel}`}
                    className="cursor-pointer outline-none"
                    onMouseEnter={() => setHoveredPeriod('prior')}
                    onMouseLeave={() => setHoveredPeriod(null)}
                    onFocus={() => setHoveredPeriod('prior')}
                    onBlur={() => setHoveredPeriod(null)}
                  >
                    <rect
                      x={priorX - 10}
                      y={padTop}
                      width={barWidth + 20}
                      height={plotH}
                      fill="transparent"
                    />
                    <rect
                      x={priorX}
                      y={priorBarY}
                      width={barWidth}
                      height={priorBarH}
                      rx={priorVal >= 0 ? 4 : 4}
                      fill={hoveredPeriod === 'prior' ? '#3B82F6' : '#60A5FA'}
                      className="transition-colors duration-150"
                    />
                    <text
                      x={priorX + barWidth / 2}
                      y={svgH - 10}
                      textAnchor="middle"
                      className="fill-[#172B4D] font-mono text-[11px] font-medium tabular-nums"
                    >
                      {financials.periodPriorLabel}
                    </text>
                  </g>

                  {/* Current Period Bar */}
                  <g
                    tabIndex={0}
                    role="button"
                    aria-label={`${financials.periodCurrentLabel}: ${formatExactMetric(currentVal)} ${financials.unitLabel}`}
                    className="cursor-pointer outline-none"
                    onMouseEnter={() => setHoveredPeriod('current')}
                    onMouseLeave={() => setHoveredPeriod(null)}
                    onFocus={() => setHoveredPeriod('current')}
                    onBlur={() => setHoveredPeriod(null)}
                  >
                    <rect
                      x={currentX - 10}
                      y={padTop}
                      width={barWidth + 20}
                      height={plotH}
                      fill="transparent"
                    />
                    <rect
                      x={currentX}
                      y={currentBarY}
                      width={barWidth}
                      height={currentBarH}
                      rx={4}
                      fill={hoveredPeriod === 'current' ? '#2563EB' : '#1E3A5F'}
                      className="transition-colors duration-150"
                    />
                    <text
                      x={currentX + barWidth / 2}
                      y={svgH - 10}
                      textAnchor="middle"
                      className="fill-[#102A43] font-mono text-[11px] font-semibold tabular-nums"
                    >
                      {financials.periodCurrentLabel}
                    </text>
                  </g>
                </svg>

                {/* Interactive Tooltip */}
                {tooltipData && (
                  <div
                    role="tooltip"
                    style={{
                      left: `${(tooltipData.xCenter / svgW) * 100}%`,
                      top: `${Math.max(4, (tooltipData.barTopY / svgH) * 100 - 4)}%`,
                    }}
                    className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 shadow-md whitespace-nowrap"
                  >
                    <div className="text-[10px] font-semibold text-[#64748B]">
                      {tooltipData.period} · {activeRow.label}
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold text-[#102A43] tabular-nums">
                      {formatExactMetric(tooltipData.value)} ({financials.unitLabel})
                    </div>
                    {hoveredPeriod === 'current' && (
                      <div className="mt-0.5 font-mono text-[10px] text-[#64748B] tabular-nums">
                        Period change: {activeRow.changeDisplay}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </SmoothCollapse>
    </div>
  );
}
