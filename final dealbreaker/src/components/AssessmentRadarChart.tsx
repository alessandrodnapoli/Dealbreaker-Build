import { useState } from 'react';
import type { DimensionEvaluation } from '../types/dealbreaker';

interface AssessmentRadarChartProps {
  dimensions: DimensionEvaluation[];
  originalDimensions?: DimensionEvaluation[] | null;
  hasRevision?: boolean;
}

const AXIS_LABEL_LINES: Record<DimensionEvaluation['dimension'], string[]> = {
  'Risk identification': ['Risk Identification'],
  'Evidence and reasoning': ['Evidence &', 'Reasoning'],
  'Due diligence': ['Due Diligence'],
  'Risk mitigation': ['Risk Mitigation'],
  'Lending recommendation': ['Lending', 'Decision'],
};

const MAX_SCORE = 5;
const RINGS = [1, 2, 3, 4, 5];

function polarPoint(
  cx: number,
  cy: number,
  radius: number,
  index: number,
  total: number
): { x: number; y: number } {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total;
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
}

export function AssessmentRadarChart({
  dimensions,
  originalDimensions = null,
  hasRevision = false,
}: AssessmentRadarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!Array.isArray(dimensions) || dimensions.length === 0) return null;

  // Tight viewBox with large maxR (176 / 560) so the plotted pentagon occupies ~90-100% more area
  const width = 560;
  const height = 436;
  const cx = 280;
  const cy = 236;
  const maxR = 176;
  const count = dimensions.length;

  const buildPolygonPoints = (dims: DimensionEvaluation[]) =>
    dims
      .map((d, i) => {
        const s = typeof d.score === 'number' ? Math.max(0, Math.min(MAX_SCORE, d.score)) : 0;
        const pt = polarPoint(cx, cy, (s / MAX_SCORE) * maxR, i, count);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');

  const primaryPoints = buildPolygonPoints(dimensions);
  const originalPoints =
    hasRevision && originalDimensions && originalDimensions.length === count
      ? buildPolygonPoints(originalDimensions)
      : null;

  const hoveredDim = hoveredIdx !== null ? dimensions[hoveredIdx] : null;
  const hoveredOrig =
    hoveredIdx !== null && hasRevision && originalDimensions
      ? originalDimensions[hoveredIdx]
      : null;
  const hoveredPt =
    hoveredIdx !== null
      ? polarPoint(
          cx,
          cy,
          ((typeof hoveredDim?.score === 'number' ? hoveredDim.score : 0) / MAX_SCORE) * maxR,
          hoveredIdx,
          count
        )
      : null;

  const getLabelLayout = (i: number, lineCount: number) => {
    const outer = polarPoint(cx, cy, maxR, i, count);
    if (i === 0) {
      // Top axis: centered above vertex
      return {
        x: outer.x,
        y: outer.y - 38,
        textAnchor: 'middle' as const,
      };
    }
    if (i === 1) {
      // Upper-right axis
      return {
        x: outer.x + 14,
        y: outer.y - (lineCount > 1 ? 10 : 0),
        textAnchor: 'start' as const,
      };
    }
    if (i === 2) {
      // Lower-right axis
      return {
        x: outer.x + 13,
        y: outer.y + 16,
        textAnchor: 'start' as const,
      };
    }
    if (i === 3) {
      // Lower-left axis
      return {
        x: outer.x - 13,
        y: outer.y + 16,
        textAnchor: 'end' as const,
      };
    }
    // Upper-left axis (i === 4)
    return {
      x: outer.x - 14,
      y: outer.y - (lineCount > 1 ? 10 : 0),
      textAnchor: 'end' as const,
    };
  };

  return (
    <div className="flex w-full flex-col items-center space-y-2.5">
      <div className="relative w-full max-w-[640px]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label="Credit Analysis Performance radar chart across five dimensions on a 0 to 5 scale"
        >
          {/* Concentric 1-5 Pentagon Rings */}
          {RINGS.map((ring) => {
            const r = (ring / MAX_SCORE) * maxR;
            const ringPoints = dimensions
              .map((_, i) => {
                const pt = polarPoint(cx, cy, r, i, count);
                return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polygon
                key={ring}
                points={ringPoints}
                fill={ring % 2 === 1 ? '#F8FAFC' : 'none'}
                fillOpacity={ring % 2 === 1 ? 0.65 : 0}
                stroke="#E2E8F0"
                strokeWidth={ring === 5 ? 1.4 : 1}
              />
            );
          })}

          {/* Radial Axis Spokes & Readable Labels with Individual Numerical Scores */}
          {dimensions.map((dim, i) => {
            const outer = polarPoint(cx, cy, maxR, i, count);
            const lines = AXIS_LABEL_LINES[dim.dimension] ?? [dim.dimension];
            const layout = getLabelLayout(i, lines.length);
            const dimScore =
              typeof dim.score === 'number' ? Math.max(0, Math.min(MAX_SCORE, dim.score)) : 0;
            const origScore =
              hasRevision && originalDimensions?.[i] && typeof originalDimensions[i].score === 'number'
                ? Math.max(0, Math.min(MAX_SCORE, originalDimensions[i].score))
                : null;
            const showDiff = origScore !== null && origScore !== dimScore;
            const isHovered = hoveredIdx === i;
            const scoreY = layout.y + (lines.length - 1) * 16 + 19;

            return (
              <g key={dim.dimension}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={outer.x}
                  y2={outer.y}
                  stroke={isHovered ? '#93C5FD' : '#CBD5E1'}
                  strokeWidth={isHovered ? 1.75 : 1.1}
                />
                <text
                  x={layout.x}
                  y={layout.y}
                  textAnchor={layout.textAnchor}
                  style={{ fontSize: '14px' }}
                  className={`font-semibold transition-colors ${
                    isHovered ? 'fill-[#2563EB]' : 'fill-[#102A43]'
                  }`}
                >
                  {lines.map((line, lineIdx) => (
                    <tspan key={lineIdx} x={layout.x} dy={lineIdx === 0 ? 0 : 16}>
                      {line}
                    </tspan>
                  ))}
                </text>
                <text
                  x={layout.x}
                  y={scoreY}
                  textAnchor={layout.textAnchor}
                  style={{ fontSize: '13.5px' }}
                  className="font-mono font-bold tabular-nums fill-[#2563EB]"
                >
                  {showDiff ? (
                    <>
                      <tspan className="fill-[#64748B] font-semibold">{origScore}</tspan>
                      <tspan className="fill-[#64748B] font-normal"> → </tspan>
                      <tspan className="fill-[#2563EB] font-bold">{dimScore} / 5</tspan>
                    </>
                  ) : (
                    `${dimScore} / 5`
                  )}
                </text>
              </g>
            );
          })}

          {/* Scale Numbers (0 to 5) along top axis */}
          <text
            x={cx + 7}
            y={cy + 4}
            style={{ fontSize: '10.5px' }}
            className="fill-[#64748B] font-mono font-medium tabular-nums"
          >
            0
          </text>
          {RINGS.map((ring) => {
            const y = cy - (ring / MAX_SCORE) * maxR;
            return (
              <text
                key={ring}
                x={cx + 7}
                y={y + 4}
                style={{ fontSize: '11px' }}
                className="fill-[#64748B] font-mono font-medium tabular-nums"
              >
                {ring}
              </text>
            );
          })}

          {/* Original Assessment Polygon (Overlay in Grey during Revisions) */}
          {originalPoints && (
            <polygon
              points={originalPoints}
              fill="#64748B"
              fillOpacity={0.14}
              stroke="#64748B"
              strokeWidth={2}
              strokeDasharray="5 3"
            />
          )}

          {/* Primary / Revised Assessment Polygon (Blue) */}
          <polygon
            points={primaryPoints}
            fill="#2563EB"
            fillOpacity={0.18}
            stroke="#2563EB"
            strokeWidth={2.6}
          />

          {/* Original Vertex Dots when overlaid */}
          {hasRevision &&
            originalDimensions &&
            originalDimensions.map((orig, i) => {
              const s =
                typeof orig.score === 'number' ? Math.max(0, Math.min(MAX_SCORE, orig.score)) : 0;
              const pt = polarPoint(cx, cy, (s / MAX_SCORE) * maxR, i, count);
              return (
                <circle
                  key={`orig-${orig.dimension}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={4}
                  fill="#FFFFFF"
                  stroke="#64748B"
                  strokeWidth={2}
                />
              );
            })}

          {/* Primary / Revised Interactive Vertex Points */}
          {dimensions.map((dim, i) => {
            const s =
              typeof dim.score === 'number' ? Math.max(0, Math.min(MAX_SCORE, dim.score)) : 0;
            const pt = polarPoint(cx, cy, (s / MAX_SCORE) * maxR, i, count);
            const isHovered = hoveredIdx === i;
            return (
              <g
                key={dim.dimension}
                tabIndex={0}
                role="button"
                aria-label={`${dim.dimension}: ${s} out of 5 (${dim.status})`}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(i)}
                onBlur={() => setHoveredIdx(null)}
              >
                <circle cx={pt.x} cy={pt.y} r={18} fill="transparent" />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 7 : 5.2}
                  fill="#2563EB"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                  className="transition-all duration-150"
                />
              </g>
            );
          })}
        </svg>

        {/* Interactive Point Tooltip */}
        {hoveredDim && hoveredPt && (
          <div
            role="tooltip"
            style={{
              left: `${(hoveredPt.x / width) * 100}%`,
              top: `${Math.max(10, (hoveredPt.y / height) * 100)}%`,
            }}
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-[118%] rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 shadow-md whitespace-nowrap"
          >
            <div className="text-[11px] font-semibold text-[#102A43]">{hoveredDim.dimension}</div>
            {hasRevision && hoveredOrig && hoveredOrig.score !== hoveredDim.score ? (
              <div className="mt-1 space-y-0.5 font-mono text-[11px] tabular-nums">
                <div className="text-[#64748B]">
                  Original: {hoveredOrig.score} / 5 ({hoveredOrig.status})
                </div>
                <div className="font-semibold text-[#2563EB]">
                  Revised: {hoveredDim.score} / 5 ({hoveredDim.status})
                </div>
              </div>
            ) : (
              <div className="mt-0.5 font-mono text-xs font-bold text-[#2563EB] tabular-nums">
                {hoveredDim.score} / 5 · {hoveredDim.status}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Clear Legend */}
      <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[#64748B]">
        {hasRevision && originalPoints ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border border-dashed border-[#64748B] bg-[#64748B]/20"
                aria-hidden="true"
              />
              <span>Original Score (0–5)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-[#102A43]">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border border-[#2563EB] bg-[#2563EB]/25"
                aria-hidden="true"
              />
              <span>Revised Score (0–5)</span>
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-medium text-[#102A43]">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full border border-[#2563EB] bg-[#2563EB]/25"
              aria-hidden="true"
            />
            <span>Dimension Score (0–5 scale · hover or focus points for details)</span>
          </span>
        )}
      </div>
    </div>
  );
}
