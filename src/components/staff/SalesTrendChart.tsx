import { useEffect, useId, useRef, useState } from "react";

export interface SalesTrendPoint {
  label: string;
  value: number;
}

const TOTAL_HEIGHT = 224;
const PAD_TOP = 20;
const PLOT_BOTTOM = 194;
const PLOT_HEIGHT = PLOT_BOTTOM - PAD_TOP;
const LABEL_Y = 215;

export function SalesTrendChart({
  points,
  formatValue,
}: {
  points: SalesTrendPoint[];
  formatValue: (value: number) => string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const gradientId = useId();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) {
        setMeasuredWidth((prev) => (prev === next ? prev : next));
      }
    };

    updateWidth();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateWidth);
      return () => window.removeEventListener("resize", updateWidth);
    }

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const width = measuredWidth > 0 ? measuredWidth : 560;
  const maxLabelLen = Math.max(0, ...points.map((p) => p.label.length));
  const padX = maxLabelLen > 4 ? 24 : 16;
  const plotWidth = Math.max(1, width - padX * 2);

  const maxValue = Math.max(0, ...points.map((p) => p.value));
  const scaleMax = maxValue > 0 ? maxValue : 1;

  const plotPoints = points.map((point, index) => {
    const x = points.length <= 1 ? width / 2 : padX + (index / (points.length - 1)) * plotWidth;
    const y = maxValue > 0 ? PLOT_BOTTOM - (point.value / scaleMax) * PLOT_HEIGHT : PLOT_BOTTOM;
    return {
      ...point,
      index,
      x,
      y,
    };
  });

  const linePath = plotPoints
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
    .join(" ");

  const firstPoint = plotPoints[0];
  const lastPoint = plotPoints[plotPoints.length - 1];
  const areaPath =
    firstPoint && lastPoint
      ? `${linePath} L ${lastPoint.x.toFixed(2)} ${PLOT_BOTTOM} L ${firstPoint.x.toFixed(2)} ${PLOT_BOTTOM} Z`
      : "";

  const peakIndex = maxValue > 0 ? plotPoints.findIndex((pt) => pt.value === maxValue) : -1;

  const minLabelSpacing = maxLabelLen > 4 ? 54 : 34;
  const labelStep =
    plotPoints.length > 1
      ? Math.max(1, Math.ceil((minLabelSpacing * (plotPoints.length - 1)) / plotWidth))
      : 1;

  const gridLines = [0, 1 / 3, 2 / 3, 1].map((ratio) => ({
    y: Math.round(PAD_TOP + PLOT_HEIGHT * ratio) + 0.5,
    isBaseline: ratio === 1,
  }));

  const activePoint =
    activeLabel !== null ? (plotPoints.find((pt) => pt.label === activeLabel) ?? null) : null;

  return (
    <div
      ref={containerRef}
      className="relative w-full select-none"
      onMouseLeave={() => setActiveLabel(null)}
    >
      {activePoint ? (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg bg-[#0B1B3B] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white shadow-sm tabular-nums"
          style={{
            left: `${Math.min(Math.max(activePoint.x, 48), Math.max(48, width - 48))}px`,
          }}
        >
          <span className="text-white/75">{activePoint.label}</span>
          <span className="mx-1.5 text-white/40">·</span>
          <span className="font-mono text-[#FFD400]">{formatValue(activePoint.value)}</span>
        </div>
      ) : null}

      <svg
        viewBox={`0 0 ${width} ${TOTAL_HEIGHT}`}
        width={measuredWidth > 0 ? width : "100%"}
        height={TOTAL_HEIGHT}
        className="block w-full overflow-visible"
        role="img"
        aria-label="Sales trend chart"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0057FF" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#0057FF" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Crisp horizontal gridlines */}
        {gridLines.map((line) => (
          <line
            key={line.y}
            x1={padX}
            y1={line.y}
            x2={width - padX}
            y2={line.y}
            stroke="#E2E8F0"
            strokeWidth={1}
            strokeDasharray={line.isBaseline ? undefined : "3 3"}
          />
        ))}

        {/* Area gradient fill */}
        {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} /> : null}

        {/* Uniform crisp trend line */}
        {linePath ? (
          <path
            d={linePath}
            fill="none"
            stroke="#0057FF"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {/* Perfectly round data points */}
        {plotPoints.map((pt) => {
          const isHovered = activeLabel === pt.label;
          const isPeak = pt.index === peakIndex;
          return (
            <g
              key={pt.label}
              className="cursor-pointer"
              onMouseEnter={() => setActiveLabel(pt.label)}
              onClick={() => setActiveLabel((cur) => (cur === pt.label ? null : pt.label))}
            >
              {isHovered || isPeak ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 10 : 8.5}
                  fill="#0057FF"
                  fillOpacity={isHovered ? 0.16 : 0.1}
                />
              ) : null}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 5.5 : 4.5}
                fill="#FFFFFF"
                stroke="#0057FF"
                strokeWidth={2.5}
              />
              {/* Expanded invisible hit target for easy hover/tap */}
              <circle cx={pt.x} cy={pt.y} r={16} fill="transparent">
                <title>
                  {pt.label}: {formatValue(pt.value)}
                </title>
              </circle>
            </g>
          );
        })}

        {/* Aligned X-axis labels */}
        {plotPoints.map((pt) => {
          const lastIdx = plotPoints.length - 1;
          const isLast = pt.index === lastIdx;
          const tooCloseToLast = !isLast && labelStep > 1 && lastIdx - pt.index < labelStep;
          const shouldShow =
            labelStep === 1 || isLast || (pt.index % labelStep === 0 && !tooCloseToLast);
          if (!shouldShow) return null;
          return (
            <text
              key={`lbl-${pt.label}`}
              x={pt.x}
              y={LABEL_Y}
              textAnchor="middle"
              fill={activeLabel === pt.label ? "#0B1B3B" : "#64748B"}
              fontSize="11"
              fontWeight={activeLabel === pt.label ? "600" : "500"}
              className="tabular-nums"
            >
              {pt.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
