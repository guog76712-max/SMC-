import React, { useMemo, useState } from 'react';
import {
  Candle,
  ColorConvention,
  LevelOverlay,
  TradePlan,
  UserAction,
  ZoneOverlay,
} from '../types/smc';

interface CandlestickChartProps {
  candles: Candle[];
  visibleCount: number;
  priceDecimals: number;
  colorConvention: ColorConvention;
  zones: ZoneOverlay[];
  levels: LevelOverlay[];
  tradePlan: TradePlan;
  showFullOverlays: boolean;
  showHints: boolean;
  windowStart?: number;
  windowEnd?: number;
  decisionIndex?: number | null;
  userAction?: UserAction | null;
  isTrap?: boolean;
  height?: number;
  compact?: boolean;
  interval?: string;
  isRealMarket?: boolean;
}

const formatPrice = (val: number, decimals: number) => val.toFixed(decimals);

const formatShortTime = (ts: number | undefined, interval?: string) => {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (interval?.toLowerCase() === '1d') {
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:00`;
};

const formatFullTime = (ts: number | undefined, interval?: string) => {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (interval?.toLowerCase() === '1d') return datePart;
  return `${datePart} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  candles,
  visibleCount,
  priceDecimals,
  colorConvention,
  zones,
  levels,
  tradePlan,
  showFullOverlays,
  showHints,
  windowStart,
  windowEnd,
  decisionIndex = null,
  userAction = null,
  isTrap = false,
  height = 460,
  compact = false,
  interval,
  isRealMarket = false,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const svgWidth = 920;
  const svgHeight = height;
  const padLeft = 24;
  const padRight = showFullOverlays ? 168 : 88;
  const padTop = 34;
  const padBottom = 38;

  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const clampedVisible = Math.max(1, Math.min(visibleCount, candles.length));
  const displayedCandles = candles.slice(0, clampedVisible);

  // Reserve a small breathing space on the right so upcoming candles don't jump awkwardly
  const totalSlots = showFullOverlays ? candles.length : Math.max(candles.length, 20);
  const stepX = plotWidth / Math.max(totalSlots, 1);
  const bodyWidth = Math.max(6, Math.min(18, stepX * 0.62));

  const bullColor = colorConvention === 'cn' ? '#DC2626' : '#059669';
  const bearColor = colorConvention === 'cn' ? '#16A34A' : '#DC2626';

  const { minPrice, maxPrice, gridTicks } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;

    // Include visible candles
    for (const c of displayedCandles) {
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
    }

    // Include full plan levels once revealed so labels never clip
    if (showFullOverlays) {
      min = Math.min(min, tradePlan.stopLoss, tradePlan.tp1, tradePlan.tp2);
      max = Math.max(max, tradePlan.stopLoss, tradePlan.tp1, tradePlan.tp2);
      for (const z of zones) {
        min = Math.min(min, z.bottom);
        max = Math.max(max, z.top);
      }
      for (const l of levels) {
        min = Math.min(min, l.price);
        max = Math.max(max, l.price);
      }
    }

    if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) {
      min = 0;
      max = 100;
    }

    const span = max - min;
    const paddedMin = min - span * 0.1;
    const paddedMax = max + span * 0.1;
    const ticks: number[] = [];
    const tickCount = 5;
    for (let i = 0; i <= tickCount; i++) {
      ticks.push(paddedMin + ((paddedMax - paddedMin) * i) / tickCount);
    }

    return { minPrice: paddedMin, maxPrice: paddedMax, gridTicks: ticks };
  }, [displayedCandles, showFullOverlays, tradePlan, zones, levels]);

  const toX = (idx: number) => padLeft + idx * stepX + stepX / 2;
  const toY = (price: number) => {
    const ratio = (price - minPrice) / Math.max(maxPrice - minPrice, 1e-6);
    return padTop + plotHeight * (1 - ratio);
  };

  const activeZones = zones.filter((z) => {
    if (showFullOverlays) return true;
    if (showHints && z.hintVisible && z.fromIndex < clampedVisible) return true;
    return false;
  });

  const activeLevels = levels.filter((l) => {
    if (showFullOverlays) return true;
    if (showHints && l.hintVisible && l.fromIndex < clampedVisible) return true;
    return false;
  });

  const hoveredCandle =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < displayedCandles.length
      ? displayedCandles[hoverIdx]
      : displayedCandles[displayedCandles.length - 1];
  const hoveredDisplayIdx =
    hoverIdx !== null && hoverIdx < displayedCandles.length
      ? hoverIdx + 1
      : displayedCandles.length;

  const isHoveredBull = hoveredCandle ? hoveredCandle.close >= hoveredCandle.open : true;

  return (
    <div className="relative w-full select-none">
      {/* Compact OHLC Readout Strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-[#ECEEF2] px-4 py-2 text-[12px] text-[#6B7280]">
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
          <span className="font-sans text-[#374151] font-medium">
            第 {hoveredDisplayIdx} / {candles.length} 根
          </span>
          {isRealMarket && hoveredCandle?.time && (
            <span className="font-sans text-[#6B7280]">
              {showFullOverlays ? formatFullTime(hoveredCandle.time, interval) : '日期隐藏（盲练）'}
            </span>
          )}
          {hoveredCandle && (
            <>
              <span>开 {formatPrice(hoveredCandle.open, priceDecimals)}</span>
              <span>高 {formatPrice(hoveredCandle.high, priceDecimals)}</span>
              <span>低 {formatPrice(hoveredCandle.low, priceDecimals)}</span>
              <span style={{ color: isHoveredBull ? bullColor : bearColor }} className="font-medium">
                收 {formatPrice(hoveredCandle.close, priceDecimals)}
              </span>
            </>
          )}
        </div>

        {/* Clean unboxed legend */}
        <div className="flex items-center gap-3 text-[11px] text-[#6B7280]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[2px]"
              style={{ backgroundColor: bullColor }}
            />
            阳线
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[2px]"
              style={{ backgroundColor: bearColor }}
            />
            阴线
          </span>
          {(showFullOverlays || showHints) && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-3 rounded-[2px] border border-dashed border-[#60A5FA] bg-[#3B82F6]/15" />
              POI / 区间
            </span>
          )}
          {(showFullOverlays || showHints) && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0 w-3 border-t-2 border-dashed border-[#D97706]" />
              流动性 / 结构
            </span>
          )}
        </div>
      </div>

      {/* SVG Canvas */}
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="block w-full h-auto bg-white"
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * svgWidth;
          const idx = Math.floor((relX - padLeft) / stepX);
          if (idx >= 0 && idx < displayedCandles.length) {
            setHoverIdx(idx);
          } else {
            setHoverIdx(null);
          }
        }}
        role="img"
        aria-label="SMC K线回放训练图表"
      >
        {/* Horizontal Gridlines & Right Price Axis */}
        {gridTicks.map((tick, i) => {
          const y = toY(tick);
          return (
            <g key={i}>
              <line
                x1={padLeft}
                y1={y}
                x2={svgWidth - padRight}
                y2={y}
                stroke="#F1F3F6"
                strokeWidth={1}
              />
              <text
                x={svgWidth - padRight + 8}
                y={y + 4}
                fill="#9CA3AF"
                fontSize={11}
                fontFamily="IBM Plex Mono, monospace"
              >
                {formatPrice(tick, priceDecimals)}
              </text>
            </g>
          );
        })}

        {/* Optimal Decision Window highlight (post-decision only) */}
        {showFullOverlays &&
          windowStart !== undefined &&
          windowEnd !== undefined &&
          !isTrap && (
            <g>
              <rect
                x={toX(windowStart) - stepX * 0.48}
                y={padTop}
                width={(windowEnd - windowStart + 1) * stepX}
                height={plotHeight}
                fill="#10B981"
                fillOpacity={0.05}
              />
              <text
                x={toX((windowStart + windowEnd) / 2)}
                y={padTop - 10}
                textAnchor="middle"
                fill="#059669"
                fontSize={10.5}
                fontWeight={600}
              >
                最佳入场窗口
              </text>
            </g>
          )}

        {/* POI / FVG / OB / Flag / Breaker Zone Rectangles */}
        {activeZones.map((zone) => {
          const endIdx = showFullOverlays
            ? zone.toIndex
            : Math.min(zone.toIndex, clampedVisible - 1);
          if (endIdx < zone.fromIndex) return null;
          const x1 = toX(zone.fromIndex) - stepX * 0.4;
          const x2 = toX(endIdx) + stepX * 0.42;
          const yTop = toY(zone.top);
          const yBot = toY(zone.bottom);
          const rectH = Math.max(8, yBot - yTop);
          const isBreaker = zone.style === 'breaker';
          const isFlag = zone.style === 'flag';
          const fill = isBreaker ? '#FEF2F2' : '#EFF6FF';
          const stroke = isBreaker ? '#F87171' : '#60A5FA';
          const textColor = isBreaker ? '#B91C1C' : '#2563EB';
          return (
            <g key={zone.id}>
              <rect
                x={x1}
                y={yTop}
                width={Math.max(stepX, x2 - x1)}
                height={rectH}
                fill={fill}
                fillOpacity={0.82}
                stroke={stroke}
                strokeWidth={1.25}
                strokeDasharray="4 3"
                rx={2}
              />
              <text
                x={isFlag ? (x1 + x2) / 2 : x1 + 4}
                y={zone.style === 'poi' && rectH < 24 ? yBot + 14 : yTop - 6}
                textAnchor={isFlag ? 'middle' : 'start'}
                fill={textColor}
                fontSize={compact ? 10 : 11}
                fontWeight={600}
              >
                {zone.label}
              </text>
            </g>
          );
        })}

        {/* Liquidity / Structure Dashed Levels (SSL / BSL / BOS / CHoCH / IDM) */}
        {activeLevels.map((lvl) => {
          const endIdx = showFullOverlays
            ? lvl.toIndex
            : Math.min(lvl.toIndex, clampedVisible - 1);
          if (endIdx < lvl.fromIndex) return null;
          const x1 = toX(lvl.fromIndex) - stepX * 0.35;
          const x2 = toX(endIdx) + stepX * 0.35;
          const y = toY(lvl.price);
          const isRight = lvl.labelSide === 'right';
          return (
            <g key={lvl.id}>
              <line
                x1={x1}
                y1={y}
                x2={x2}
                y2={y}
                stroke="#D97706"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              <text
                x={isRight ? x2 + 6 : x1 - 4}
                y={y + 4}
                textAnchor={isRight ? 'start' : 'start'}
                fill="#B45309"
                fontSize={compact ? 10 : 11}
                fontWeight={600}
              >
                {isRight ? lvl.label : ''}
              </text>
              {!isRight && (
                <text
                  x={x1}
                  y={y - 6}
                  textAnchor="start"
                  fill="#B45309"
                  fontSize={compact ? 10 : 11}
                  fontWeight={600}
                >
                  {lvl.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Trade Plan Lines: Entry / SL / TP1 / TP2 (post-decision only) */}
        {showFullOverlays && !isTrap && (
          <g>
            {/* Entry */}
            <line
              x1={toX(tradePlan.fromIndex)}
              y1={toY(tradePlan.entry)}
              x2={svgWidth - padRight}
              y2={toY(tradePlan.entry)}
              stroke="#1F2937"
              strokeWidth={1.3}
            />
            <text
              x={svgWidth - padRight + 8}
              y={toY(tradePlan.entry) + 4}
              fill="#111827"
              fontSize={11}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
            >
              入场 {formatPrice(tradePlan.entry, priceDecimals)}
            </text>

            {/* Stop Loss */}
            <line
              x1={toX(Math.max(0, tradePlan.fromIndex - 2))}
              y1={toY(tradePlan.stopLoss)}
              x2={svgWidth - padRight}
              y2={toY(tradePlan.stopLoss)}
              stroke="#64748B"
              strokeWidth={1.2}
              strokeDasharray="6 4"
            />
            <text
              x={svgWidth - padRight + 8}
              y={toY(tradePlan.stopLoss) + 4}
              fill="#475569"
              fontSize={11}
              fontFamily="IBM Plex Mono, monospace"
            >
              止损 {formatPrice(tradePlan.stopLoss, priceDecimals)}
            </text>

            {/* TP1 */}
            <line
              x1={toX(Math.min(candles.length - 2, tradePlan.fromIndex + 2))}
              y1={toY(tradePlan.tp1)}
              x2={svgWidth - padRight}
              y2={toY(tradePlan.tp1)}
              stroke="#475569"
              strokeWidth={1.1}
              strokeDasharray="3 3"
            />
            <text
              x={svgWidth - padRight + 8}
              y={toY(tradePlan.tp1) + 4}
              fill="#374151"
              fontSize={10.5}
              fontFamily="IBM Plex Mono, monospace"
            >
              TP1 {formatPrice(tradePlan.tp1, priceDecimals)} · {tradePlan.tp1R}
            </text>

            {/* TP2 */}
            <line
              x1={toX(Math.min(candles.length - 1, tradePlan.fromIndex + 4))}
              y1={toY(tradePlan.tp2)}
              x2={svgWidth - padRight}
              y2={toY(tradePlan.tp2)}
              stroke="#111827"
              strokeWidth={1.1}
              strokeDasharray="3 3"
            />
            <text
              x={svgWidth - padRight + 8}
              y={toY(tradePlan.tp2) + 4}
              fill="#111827"
              fontSize={10.5}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
            >
              TP2 {formatPrice(tradePlan.tp2, priceDecimals)} · {tradePlan.tp2R}
            </text>
          </g>
        )}

        {/* Trap watermark callout banner inside top-right post-reveal */}
        {showFullOverlays && isTrap && (
          <g>
            <rect
              x={padLeft + 8}
              y={padTop + 6}
              width={168}
              height={24}
              rx={4}
              fill="#FFFBEB"
              stroke="#FCD34D"
              strokeWidth={1}
            />
            <text
              x={padLeft + 92}
              y={padTop + 22}
              textAnchor="middle"
              fill="#B45309"
              fontSize={11}
              fontWeight={600}
            >
              失效陷阱 · 应保持观望
            </text>
          </g>
        )}

        {/* Candles */}
        {displayedCandles.map((candle, idx) => {
          const cx = toX(idx);
          const isBull = candle.close >= candle.open;
          const color = isBull ? bullColor : bearColor;
          const yHigh = toY(candle.high);
          const yLow = toY(candle.low);
          const yOpen = toY(candle.open);
          const yClose = toY(candle.close);
          const rectY = Math.min(yOpen, yClose);
          const rectH = Math.max(2, Math.abs(yClose - yOpen));
          const isLatest = idx === displayedCandles.length - 1 && !showFullOverlays;

          return (
            <g key={idx}>
              {/* Subtle highlight on current live replay bar */}
              {isLatest && (
                <rect
                  x={cx - stepX * 0.45}
                  y={padTop}
                  width={stepX * 0.9}
                  height={plotHeight}
                  fill="#2563EB"
                  fillOpacity={0.04}
                />
              )}
              <line
                x1={cx}
                y1={yHigh}
                x2={cx}
                y2={yLow}
                stroke={color}
                strokeWidth={1.6}
                strokeLinecap="round"
              />
              <rect
                x={cx - bodyWidth / 2}
                y={rectY}
                width={bodyWidth}
                height={rectH}
                fill={color}
                rx={1}
              />
            </g>
          );
        })}

        {/* User Decision Marker */}
        {decisionIndex !== null &&
          decisionIndex >= 0 &&
          decisionIndex < displayedCandles.length &&
          userAction && (
            <g>
              {(() => {
                const c = displayedCandles[decisionIndex];
                const x = toX(decisionIndex);
                const isBuy = userAction === 'long';
                const isSell = userAction === 'short';
                const y = isBuy ? toY(c.low) + 18 : toY(c.high) - 18;
                const badgeColor = isBuy
                  ? '#1D4ED8'
                  : isSell
                    ? '#BE123C'
                    : '#4B5563';
                const text = isBuy ? '你的多单' : isSell ? '你的空单' : '你的观望';
                return (
                  <g>
                    <circle cx={x} cy={isBuy ? toY(c.low) + 6 : toY(c.high) - 6} r={4} fill={badgeColor} />
                    <rect
                      x={x - 28}
                      y={y - 9}
                      width={56}
                      height={18}
                      rx={3}
                      fill={badgeColor}
                    />
                    <text
                      x={x}
                      y={y + 4}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize={10}
                      fontWeight={600}
                    >
                      {text}
                    </text>
                  </g>
                );
              })()}
            </g>
          )}

        {/* Current replay boundary vertical guide */}
        {!showFullOverlays && displayedCandles.length > 0 && (
          <line
            x1={toX(displayedCandles.length - 1) + stepX * 0.45}
            y1={padTop}
            x2={toX(displayedCandles.length - 1) + stepX * 0.45}
            y2={svgHeight - padBottom}
            stroke="#CBD5E1"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}

        {/* Hover Crosshair */}
        {hoverIdx !== null && hoverIdx < displayedCandles.length && (
          <g pointerEvents="none">
            <line
              x1={toX(hoverIdx)}
              y1={padTop}
              x2={toX(hoverIdx)}
              y2={svgHeight - padBottom}
              stroke="#94A3B8"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <line
              x1={padLeft}
              y1={toY(displayedCandles[hoverIdx].close)}
              x2={svgWidth - padRight}
              y2={toY(displayedCandles[hoverIdx].close)}
              stroke="#94A3B8"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          </g>
        )}

        {/* X-Axis Bar Indices or Real Timestamps (post-reveal) */}
        {displayedCandles.map((candle, idx) => {
          const stride = Math.max(3, Math.floor(displayedCandles.length / 7));
          if (idx % stride !== 0 && idx !== displayedCandles.length - 1) return null;
          const label =
            showFullOverlays && isRealMarket && candle.time
              ? formatShortTime(candle.time, interval)
              : String(idx + 1);
          return (
            <text
              key={idx}
              x={toX(idx)}
              y={svgHeight - 14}
              textAnchor="middle"
              fill="#9CA3AF"
              fontSize={10}
              fontFamily="IBM Plex Mono, monospace"
            >
              {label}
            </text>
          );
        })}
      </svg>
    </div>
  );
};
