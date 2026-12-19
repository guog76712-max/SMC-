import { SMC_MODEL_MAP } from '../data/smcModels';
import {
  Candle,
  Direction,
  LevelOverlay,
  ModelId,
  RealInterval,
  RealSliceMode,
  RealSymbol,
  TradePlan,
  TrainingScenario,
  ZoneOverlay,
} from '../types/smc';

export interface MarketHistoryResponse {
  symbol: RealSymbol;
  displayName: string;
  category: string;
  interval: RealInterval;
  decimals: number;
  sourceLabel: string;
  candles: Candle[];
}

function roundTo(val: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(val * f) / f;
}

export function formatTimestamp(ts: number | undefined, interval: string): string {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = d.getFullYear();
  const m = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  if (interval === '1d') {
    return `${y}-${m}-${day}`;
  }
  return `${y}-${m}-${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatRangeLabel(candles: Candle[], interval: string): string {
  const first = candles[0]?.time;
  const last = candles[candles.length - 1]?.time;
  if (!first || !last) return '历史行情';
  return `${formatTimestamp(first, interval)} 至 ${formatTimestamp(last, interval)}`;
}

function computeAvgRange(candles: Candle[], from: number, to: number): number {
  let sum = 0;
  let count = 0;
  for (let i = Math.max(0, from); i <= Math.min(candles.length - 1, to); i++) {
    sum += candles[i].high - candles[i].low;
    count++;
  }
  return count > 0 ? sum / count : 1;
}

function findSwingLows(candles: Candle[], wing = 2): number[] {
  const res: number[] = [];
  for (let i = wing; i < candles.length - wing; i++) {
    let ok = true;
    for (let j = i - wing; j <= i + wing; j++) {
      if (j !== i && candles[j].low <= candles[i].low) {
        ok = false;
        break;
      }
    }
    if (ok) res.push(i);
  }
  return res;
}

function findSwingHighs(candles: Candle[], wing = 2): number[] {
  const res: number[] = [];
  for (let i = wing; i < candles.length - wing; i++) {
    let ok = true;
    for (let j = i - wing; j <= i + wing; j++) {
      if (j !== i && candles[j].high >= candles[i].high) {
        ok = false;
        break;
      }
    }
    if (ok) res.push(i);
  }
  return res;
}

function simulateRealOutcome(
  candles: Candle[],
  direction: Direction,
  entryIdx: number,
  entryPrice: number,
  stopLoss: number,
  tp1: number,
  tp2: number
): { status: 'tp2' | 'tp1' | 'sl' | 'open'; note: string } {
  let hitTp1 = false;
  for (let i = entryIdx + 1; i < candles.length; i++) {
    const bar = candles[i];
    if (direction === 'long') {
      if (bar.low <= stopLoss) {
        return {
          status: hitTp1 ? 'tp1' : 'sl',
          note: hitTp1
            ? `真实走势先触及 TP1（1R），随后回落扫到止损`
            : `真实走势在第 ${i + 1} 根触发止损（-1R）`,
        };
      }
      if (bar.high >= tp2) {
        return {
          status: 'tp2',
          note: `真实走势在第 ${i + 1} 根顺利抵达 TP2 目标位（+2R）`,
        };
      }
      if (bar.high >= tp1) hitTp1 = true;
    } else {
      if (bar.high >= stopLoss) {
        return {
          status: hitTp1 ? 'tp1' : 'sl',
          note: hitTp1
            ? `真实走势先触及 TP1（1R），随后反弹扫到止损`
            : `真实走势在第 ${i + 1} 根触发止损（-1R）`,
        };
      }
      if (bar.low <= tp2) {
        return {
          status: 'tp2',
          note: `真实走势在第 ${i + 1} 根顺利抵达 TP2 目标位（+2R）`,
        };
      }
      if (bar.low <= tp1) hitTp1 = true;
    }
  }
  if (hitTp1) {
    return { status: 'tp1', note: '真实走势已触及 TP1（1R），后续震荡未达 TP2' };
  }
  const last = candles[candles.length - 1];
  const favorable =
    direction === 'long' ? last.close > entryPrice : last.close < entryPrice;
  return {
    status: 'open',
    note: favorable
      ? '片段结束时尚未打到 TP1/止损，当前处于浮盈方向'
      : '片段结束时尚未打到 TP1/止损，当前处于浮亏震荡',
  };
}

interface DetectedCandidate {
  modelId: ModelId;
  direction: Direction;
  sliceStart: number;
  sliceEnd: number;
  startIndex: number; // relative to slice
  windowStart: number; // relative to slice
  windowEnd: number; // relative to slice
  zones: ZoneOverlay[];
  levels: LevelOverlay[];
  tradePlan: TradePlan;
  outcomeNote: string;
  quality: number;
}

function scanCandidates(data: MarketHistoryResponse): DetectedCandidate[] {
  const { candles, decimals } = data;
  const candidates: DetectedCandidate[] = [];
  if (candles.length < 55) return candidates;

  const swingLows = findSwingLows(candles, 2);
  const swingHighs = findSwingHighs(candles, 2);
  const SLICE_LEN = 36;

  // 1) Bullish Liquidity Sweep -> CHoCH -> FVG/OB (m1)
  for (let i = 14; i < candles.length - 16; i++) {
    const prevLowIdx = [...swingLows].reverse().find((idx) => idx < i - 1 && idx >= i - 14);
    const prevHighIdx = [...swingHighs].reverse().find((idx) => idx < i && idx >= i - 12);
    if (prevLowIdx === undefined || prevHighIdx === undefined) continue;

    const sslPrice = candles[prevLowIdx].low;
    const sweepBar = candles[i];
    // Must wick below SSL and close back near/above it
    const swept = sweepBar.low < sslPrice && sweepBar.close >= sslPrice * 0.998;
    if (!swept) continue;

    // Look for displacement breaking prevHigh within next 1-5 bars
    const breakLevel = candles[prevHighIdx].high;
    let breakIdx = -1;
    for (let k = i + 1; k <= Math.min(i + 5, candles.length - 12); k++) {
      if (candles[k].close > breakLevel) {
        breakIdx = k;
        break;
      }
    }
    if (breakIdx === -1) continue;

    const sliceStart = Math.max(0, prevLowIdx - 6);
    const sliceEnd = Math.min(candles.length - 1, sliceStart + SLICE_LEN - 1);
    if (sliceEnd - sliceStart < 26 || breakIdx >= sliceEnd - 6) continue;

    // Pullback candle after break
    const fvgLow = Math.min(candles[breakIdx].open, candles[Math.max(i, breakIdx - 1)].high);
    const fvgHigh = Math.max(breakLevel, fvgLow + (candles[breakIdx].high - sweepBar.low) * 0.25);
    let retestIdx = -1;
    for (let r = breakIdx + 1; r <= Math.min(breakIdx + 6, sliceEnd - 4); r++) {
      if (candles[r].low <= fvgHigh) {
        retestIdx = r;
        break;
      }
    }
    if (retestIdx === -1) continue;

    const entry = roundTo(Math.min(candles[retestIdx].high, Math.max(candles[retestIdx].low, (fvgLow + fvgHigh) / 2)), decimals);
    const stopLoss = roundTo(sweepBar.low - computeAvgRange(candles, sliceStart, breakIdx) * 0.15, decimals);
    const risk = entry - stopLoss;
    if (risk <= 0) continue;
    const tp1 = roundTo(entry + risk * 1.0, decimals);
    const tp2 = roundTo(entry + risk * 2.0, decimals);

    const slice = candles.slice(sliceStart, sliceEnd + 1);
    const outcome = simulateRealOutcome(slice, 'long', retestIdx - sliceStart, entry, stopLoss, tp1, tp2);

    candidates.push({
      modelId: 'm1',
      direction: 'long',
      sliceStart,
      sliceEnd,
      startIndex: Math.max(8, i - sliceStart),
      windowStart: retestIdx - sliceStart,
      windowEnd: Math.min(slice.length - 2, retestIdx - sliceStart + 1),
      zones: [
        {
          id: `real-m1-fvg-${i}`,
          label: 'FVG / OB 回踩区',
          fromIndex: Math.max(0, breakIdx - 1 - sliceStart),
          toIndex: Math.min(slice.length - 2, retestIdx + 2 - sliceStart),
          top: roundTo(fvgHigh, decimals),
          bottom: roundTo(fvgLow, decimals),
          style: 'poi',
          hintVisible: true,
        },
      ],
      levels: [
        {
          id: `real-m1-ssl-${i}`,
          label: `SSL ${roundTo(sslPrice, decimals)}`,
          price: roundTo(sslPrice, decimals),
          fromIndex: prevLowIdx - sliceStart,
          toIndex: i + 1 - sliceStart,
          kind: 'liquidity',
          labelSide: 'left',
          hintVisible: true,
        },
        {
          id: `real-m1-choch-${i}`,
          label: `CHoCH ${roundTo(breakLevel, decimals)}`,
          price: roundTo(breakLevel, decimals),
          fromIndex: prevHighIdx - sliceStart,
          toIndex: breakIdx - sliceStart,
          kind: 'structure',
          labelSide: 'left',
          hintVisible: false,
        },
      ],
      tradePlan: {
        entry,
        stopLoss,
        tp1,
        tp2,
        tp1R: '1R',
        tp2R: '2R',
        fromIndex: retestIdx - sliceStart,
      },
      outcomeNote: outcome.note,
      quality: outcome.status === 'tp2' ? 95 : outcome.status === 'tp1' ? 82 : 68,
    });
  }

  // 2) Bearish Equal Highs Sweep / Turtle Soup (m6)
  for (let i = 14; i < candles.length - 16; i++) {
    const prevHighIdx = [...swingHighs].reverse().find((idx) => idx < i - 1 && idx >= i - 14);
    const prevLowIdx = [...swingLows].reverse().find((idx) => idx < i && idx >= i - 12);
    if (prevHighIdx === undefined || prevLowIdx === undefined) continue;

    const bslPrice = candles[prevHighIdx].high;
    const sweepBar = candles[i];
    const swept = sweepBar.high > bslPrice && sweepBar.close <= bslPrice * 1.002;
    if (!swept) continue;

    const breakLevel = candles[prevLowIdx].low;
    let breakIdx = -1;
    for (let k = i + 1; k <= Math.min(i + 5, candles.length - 12); k++) {
      if (candles[k].close < breakLevel) {
        breakIdx = k;
        break;
      }
    }
    if (breakIdx === -1) continue;

    const sliceStart = Math.max(0, prevHighIdx - 6);
    const sliceEnd = Math.min(candles.length - 1, sliceStart + SLICE_LEN - 1);
    if (sliceEnd - sliceStart < 26 || breakIdx >= sliceEnd - 6) continue;

    const fvgHigh = Math.max(candles[breakIdx].open, candles[Math.max(i, breakIdx - 1)].low);
    const fvgLow = Math.min(breakLevel, fvgHigh - (sweepBar.high - candles[breakIdx].low) * 0.25);
    let retestIdx = -1;
    for (let r = breakIdx + 1; r <= Math.min(breakIdx + 6, sliceEnd - 4); r++) {
      if (candles[r].high >= fvgLow) {
        retestIdx = r;
        break;
      }
    }
    if (retestIdx === -1) continue;

    const entry = roundTo(Math.max(candles[retestIdx].low, Math.min(candles[retestIdx].high, (fvgLow + fvgHigh) / 2)), decimals);
    const stopLoss = roundTo(sweepBar.high + computeAvgRange(candles, sliceStart, breakIdx) * 0.15, decimals);
    const risk = stopLoss - entry;
    if (risk <= 0) continue;
    const tp1 = roundTo(entry - risk * 1.0, decimals);
    const tp2 = roundTo(entry - risk * 2.0, decimals);

    const slice = candles.slice(sliceStart, sliceEnd + 1);
    const outcome = simulateRealOutcome(slice, 'short', retestIdx - sliceStart, entry, stopLoss, tp1, tp2);

    candidates.push({
      modelId: 'm6',
      direction: 'short',
      sliceStart,
      sliceEnd,
      startIndex: Math.max(8, i - sliceStart),
      windowStart: retestIdx - sliceStart,
      windowEnd: Math.min(slice.length - 2, retestIdx - sliceStart + 1),
      zones: [
        {
          id: `real-m6-fvg-${i}`,
          label: '看跌 FVG 回踩区',
          fromIndex: Math.max(0, breakIdx - 1 - sliceStart),
          toIndex: Math.min(slice.length - 2, retestIdx + 2 - sliceStart),
          top: roundTo(fvgHigh, decimals),
          bottom: roundTo(fvgLow, decimals),
          style: 'breaker',
          hintVisible: true,
        },
      ],
      levels: [
        {
          id: `real-m6-bsl-${i}`,
          label: `BSL ${roundTo(bslPrice, decimals)}`,
          price: roundTo(bslPrice, decimals),
          fromIndex: prevHighIdx - sliceStart,
          toIndex: i + 1 - sliceStart,
          kind: 'liquidity',
          labelSide: 'right',
          hintVisible: true,
        },
        {
          id: `real-m6-choch-${i}`,
          label: `CHoCH ${roundTo(breakLevel, decimals)}`,
          price: roundTo(breakLevel, decimals),
          fromIndex: prevLowIdx - sliceStart,
          toIndex: breakIdx - sliceStart,
          kind: 'structure',
          labelSide: 'left',
          hintVisible: false,
        },
      ],
      tradePlan: {
        entry,
        stopLoss,
        tp1,
        tp2,
        tp1R: '1R',
        tp2R: '2R',
        fromIndex: retestIdx - sliceStart,
      },
      outcomeNote: outcome.note,
      quality: outcome.status === 'tp2' ? 95 : outcome.status === 'tp1' ? 82 : 68,
    });
  }

  // 3) Bullish FVG after displacement (m2)
  for (let i = 10; i < candles.length - 16; i++) {
    const c0 = candles[i - 1];
    const c1 = candles[i];
    const c2 = candles[i + 1];
    const avgRange = computeAvgRange(candles, i - 10, i - 1);
    const hasBullFvg = c2.low > c0.high && c1.close - c1.open > avgRange * 0.9;
    if (!hasBullFvg) continue;

    // Look for retest into FVG within next 1-7 bars
    let retestIdx = -1;
    for (let r = i + 2; r <= Math.min(i + 8, candles.length - 10); r++) {
      if (candles[r].low <= c2.low && candles[r].close >= c0.high) {
        retestIdx = r;
        break;
      }
    }
    if (retestIdx === -1) continue;

    const sliceStart = Math.max(0, i - 12);
    const sliceEnd = Math.min(candles.length - 1, sliceStart + SLICE_LEN - 1);
    if (retestIdx >= sliceEnd - 5) continue;

    const entry = roundTo((c2.low + c0.high) / 2, decimals);
    const stopLoss = roundTo(Math.min(c0.low, c1.low) - avgRange * 0.2, decimals);
    const risk = entry - stopLoss;
    if (risk <= 0) continue;
    const tp1 = roundTo(entry + risk * 1.0, decimals);
    const tp2 = roundTo(entry + risk * 2.0, decimals);

    const slice = candles.slice(sliceStart, sliceEnd + 1);
    const outcome = simulateRealOutcome(slice, 'long', retestIdx - sliceStart, entry, stopLoss, tp1, tp2);

    candidates.push({
      modelId: 'm2',
      direction: 'long',
      sliceStart,
      sliceEnd,
      startIndex: Math.max(8, i + 1 - sliceStart),
      windowStart: retestIdx - sliceStart,
      windowEnd: Math.min(slice.length - 2, retestIdx - sliceStart + 1),
      zones: [
        {
          id: `real-m2-fvg-${i}`,
          label: `FVG ${roundTo(c0.high, decimals)}–${roundTo(c2.low, decimals)}`,
          fromIndex: i - sliceStart,
          toIndex: Math.min(slice.length - 2, retestIdx + 2 - sliceStart),
          top: roundTo(c2.low, decimals),
          bottom: roundTo(c0.high, decimals),
          style: 'poi',
          hintVisible: true,
        },
      ],
      levels: [
        {
          id: `real-m2-bos-${i}`,
          label: `BOS ${roundTo(c0.high, decimals)}`,
          price: roundTo(c0.high, decimals),
          fromIndex: Math.max(0, i - 5 - sliceStart),
          toIndex: i + 2 - sliceStart,
          kind: 'structure',
          labelSide: 'right',
          hintVisible: true,
        },
      ],
      tradePlan: {
        entry,
        stopLoss,
        tp1,
        tp2,
        tp1R: '1R',
        tp2R: '2R',
        fromIndex: retestIdx - sliceStart,
      },
      outcomeNote: outcome.note,
      quality: outcome.status === 'tp2' ? 92 : outcome.status === 'tp1' ? 78 : 62,
    });
  }

  // 4) Bullish Order Block Retest (m4)
  for (let i = 10; i < candles.length - 16; i++) {
    const ob = candles[i];
    const isBear = ob.close < ob.open;
    if (!isBear) continue;
    const avgRange = computeAvgRange(candles, i - 8, i - 1);

    // Next 2-3 bars rally strongly above recent high
    const priorHigh = Math.max(...candles.slice(Math.max(0, i - 6), i).map((c) => c.high));
    let breakIdx = -1;
    for (let k = i + 1; k <= Math.min(i + 4, candles.length - 14); k++) {
      if (candles[k].close > priorHigh) {
        breakIdx = k;
        break;
      }
    }
    if (breakIdx === -1) continue;

    // Retest OB top within next 2-9 bars
    let retestIdx = -1;
    for (let r = breakIdx + 1; r <= Math.min(breakIdx + 9, candles.length - 10); r++) {
      if (candles[r].low <= ob.high && candles[r].close >= ob.low) {
        retestIdx = r;
        break;
      }
    }
    if (retestIdx === -1) continue;

    const sliceStart = Math.max(0, i - 9);
    const sliceEnd = Math.min(candles.length - 1, sliceStart + SLICE_LEN - 1);
    if (retestIdx >= sliceEnd - 5) continue;

    const entry = roundTo(ob.high, decimals);
    const stopLoss = roundTo(ob.low - avgRange * 0.2, decimals);
    const risk = entry - stopLoss;
    if (risk <= 0) continue;
    const tp1 = roundTo(entry + risk * 1.0, decimals);
    const tp2 = roundTo(entry + risk * 2.0, decimals);

    const slice = candles.slice(sliceStart, sliceEnd + 1);
    const outcome = simulateRealOutcome(slice, 'long', retestIdx - sliceStart, entry, stopLoss, tp1, tp2);

    candidates.push({
      modelId: 'm4',
      direction: 'long',
      sliceStart,
      sliceEnd,
      startIndex: Math.max(8, breakIdx + 1 - sliceStart),
      windowStart: retestIdx - sliceStart,
      windowEnd: Math.min(slice.length - 2, retestIdx - sliceStart + 1),
      zones: [
        {
          id: `real-m4-ob-${i}`,
          label: '需求 OB 订单块',
          fromIndex: i - sliceStart,
          toIndex: Math.min(slice.length - 2, retestIdx + 2 - sliceStart),
          top: roundTo(ob.high, decimals),
          bottom: roundTo(ob.low, decimals),
          style: 'poi',
          hintVisible: true,
        },
      ],
      levels: [
        {
          id: `real-m4-bos-${i}`,
          label: `BOS ${roundTo(priorHigh, decimals)}`,
          price: roundTo(priorHigh, decimals),
          fromIndex: Math.max(0, i - 6 - sliceStart),
          toIndex: breakIdx - sliceStart,
          kind: 'structure',
          labelSide: 'right',
          hintVisible: true,
        },
      ],
      tradePlan: {
        entry,
        stopLoss,
        tp1,
        tp2,
        tp1R: '1R',
        tp2R: '2R',
        fromIndex: retestIdx - sliceStart,
      },
      outcomeNote: outcome.note,
      quality: outcome.status === 'tp2' ? 90 : outcome.status === 'tp1' ? 76 : 60,
    });
  }

  // 5) Bearish Breaker Block Retest (m5)
  for (let i = 10; i < candles.length - 16; i++) {
    const ob = candles[i];
    if (ob.close >= ob.open) continue;
    const avgRange = computeAvgRange(candles, i - 8, i - 1);

    // Price briefly pushes higher then breaks decisively BELOW ob.low
    let brokeDownIdx = -1;
    let madeHigh = false;
    for (let k = i + 1; k <= Math.min(i + 7, candles.length - 12); k++) {
      if (candles[k].high > ob.high + avgRange * 0.8) madeHigh = true;
      if (madeHigh && candles[k].close < ob.low) {
        brokeDownIdx = k;
        break;
      }
    }
    if (brokeDownIdx === -1) continue;

    let retestIdx = -1;
    for (let r = brokeDownIdx + 1; r <= Math.min(brokeDownIdx + 7, candles.length - 9); r++) {
      if (candles[r].high >= ob.low && candles[r].close <= ob.high) {
        retestIdx = r;
        break;
      }
    }
    if (retestIdx === -1) continue;

    const sliceStart = Math.max(0, i - 8);
    const sliceEnd = Math.min(candles.length - 1, sliceStart + SLICE_LEN - 1);
    if (retestIdx >= sliceEnd - 5) continue;

    const entry = roundTo((ob.high + ob.low) / 2, decimals);
    const stopLoss = roundTo(ob.high + avgRange * 0.3, decimals);
    const risk = stopLoss - entry;
    if (risk <= 0) continue;
    const tp1 = roundTo(entry - risk * 1.0, decimals);
    const tp2 = roundTo(entry - risk * 2.0, decimals);

    const slice = candles.slice(sliceStart, sliceEnd + 1);
    const outcome = simulateRealOutcome(slice, 'short', retestIdx - sliceStart, entry, stopLoss, tp1, tp2);

    candidates.push({
      modelId: 'm5',
      direction: 'short',
      sliceStart,
      sliceEnd,
      startIndex: Math.max(8, brokeDownIdx - sliceStart),
      windowStart: retestIdx - sliceStart,
      windowEnd: Math.min(slice.length - 2, retestIdx - sliceStart + 1),
      zones: [
        {
          id: `real-m5-br-${i}`,
          label: 'OB 失效 → 突破块',
          fromIndex: i - sliceStart,
          toIndex: Math.min(slice.length - 2, retestIdx + 2 - sliceStart),
          top: roundTo(ob.high, decimals),
          bottom: roundTo(ob.low, decimals),
          style: 'breaker',
          hintVisible: true,
        },
      ],
      levels: [
        {
          id: `real-m5-lvl-${i}`,
          label: `破位 ${roundTo(ob.low, decimals)}`,
          price: roundTo(ob.low, decimals),
          fromIndex: i - sliceStart,
          toIndex: brokeDownIdx + 1 - sliceStart,
          kind: 'structure',
          labelSide: 'right',
          hintVisible: false,
        },
      ],
      tradePlan: {
        entry,
        stopLoss,
        tp1,
        tp2,
        tp1R: '1R',
        tp2R: '2R',
        fromIndex: retestIdx - sliceStart,
      },
      outcomeNote: outcome.note,
      quality: outcome.status === 'tp2' ? 91 : outcome.status === 'tp1' ? 76 : 60,
    });
  }

  // Sort highest quality first, deduplicate nearby indices
  candidates.sort((a, b) => b.quality - a.quality);
  const picked: DetectedCandidate[] = [];
  for (const cand of candidates) {
    const tooClose = picked.some(
      (p) => Math.abs(p.sliceStart - cand.sliceStart) < 8 && p.modelId === cand.modelId
    );
    if (!tooClose) picked.push(cand);
  }
  return picked;
}

export function buildRealMarketScenario(options: {
  data: MarketHistoryResponse;
  sliceMode: RealSliceMode;
  modelFilter: 'all' | 'traps' | ModelId;
  usedScenarioIds: Set<string>;
}): TrainingScenario {
  const { data, sliceMode, modelFilter, usedScenarioIds } = options;
  const { candles, decimals, symbol, displayName, interval, sourceLabel } = data;

  if (sliceMode === 'smc_scan') {
    const allCandidates = scanCandidates(data);
    let pool =
      modelFilter !== 'all' && modelFilter !== 'traps'
        ? allCandidates.filter((c) => c.modelId === modelFilter)
        : allCandidates;

    if (pool.length === 0) pool = allCandidates;

    // Prefer candidates we haven't shown recently
    const fresh = pool.filter(
      (c) => !usedScenarioIds.has(`real-${symbol}-${interval}-${c.sliceStart}-${c.modelId}`)
    );
    const chosenPool = fresh.length > 0 ? fresh : pool;

    if (chosenPool.length > 0) {
      const topSlice = chosenPool.slice(0, Math.min(12, chosenPool.length));
      const picked = topSlice[Math.floor(Math.random() * topSlice.length)];
      const m = SMC_MODEL_MAP[picked.modelId];
      const slice = candles.slice(picked.sliceStart, picked.sliceEnd + 1);
      const timeRangeLabel = formatRangeLabel(slice, interval);

      return {
        id: `real-${symbol}-${interval}-${picked.sliceStart}-${picked.modelId}`,
        modelId: m.id,
        modelTitle: `${displayName} · 实盘 ${m.shortName}`,
        symbol: displayName,
        timeframe: interval.toUpperCase(),
        isCanonical: false,
        isTrap: false,
        isRealMarket: true,
        sourceLabel,
        timeRangeLabel,
        realOutcomeNote: picked.outcomeNote,
        realSliceMode: 'smc_scan',
        expectedAction: picked.direction,
        candles: slice,
        priceDecimals: decimals,
        startIndex: Math.min(picked.startIndex, slice.length - 6),
        windowStart: picked.windowStart,
        windowEnd: picked.windowEnd,
        zones: picked.zones,
        levels: picked.levels,
        tradePlan: picked.tradePlan,
        explanation: `来自 ${sourceLabel}（${timeRangeLabel}）的真实历史结构。${picked.outcomeNote}`,
        rules: [
          ...m.rules.slice(0, 3),
          `④ 历史实盘验证：${picked.outcomeNote}`,
        ],
        keySignals: [...m.keySignals],
        referenceImage: m.imagePath,
      };
    }
  }

  // Fallback or explicit Random Real Bar Replay mode
  const SLICE_LEN = 38;
  const maxStart = Math.max(0, candles.length - SLICE_LEN);
  const sliceStart = Math.floor(Math.random() * (maxStart + 1));
  const slice = candles.slice(sliceStart, sliceStart + SLICE_LEN);
  const startIndex = 16;
  const windowStart = 18;
  const windowEnd = 22;
  const refBar = slice[windowStart] ?? slice[Math.floor(slice.length / 2)];
  const futureClose = slice[slice.length - 1].close;
  const dir: Direction = futureClose >= refBar.close ? 'long' : 'short';
  const swingLow = Math.min(...slice.slice(8, windowStart + 1).map((c) => c.low));
  const swingHigh = Math.max(...slice.slice(8, windowStart + 1).map((c) => c.high));
  const avgRange = computeAvgRange(slice, 6, windowStart);

  const entry = roundTo(refBar.close, decimals);
  const stopLoss =
    dir === 'long'
      ? roundTo(Math.min(swingLow, entry - avgRange * 1.4), decimals)
      : roundTo(Math.max(swingHigh, entry + avgRange * 1.4), decimals);
  const risk = Math.max(avgRange * 0.8, Math.abs(entry - stopLoss));
  const tp1 = roundTo(dir === 'long' ? entry + risk : entry - risk, decimals);
  const tp2 = roundTo(dir === 'long' ? entry + risk * 2 : entry - risk * 2, decimals);

  const outcome = simulateRealOutcome(slice, dir, windowStart, entry, stopLoss, tp1, tp2);
  const timeRangeLabel = formatRangeLabel(slice, interval);
  const modelId: ModelId = dir === 'long' ? 'm2' : 'm5';
  const m = SMC_MODEL_MAP[modelId];

  return {
    id: `real-rnd-${symbol}-${interval}-${sliceStart}-${Date.now()}`,
    modelId,
    modelTitle: `${displayName} · 实盘随机盲盘`,
    symbol: displayName,
    timeframe: interval.toUpperCase(),
    isCanonical: false,
    isTrap: false,
    isRealMarket: true,
    sourceLabel,
    timeRangeLabel,
    realOutcomeNote: outcome.note,
    realSliceMode: 'random_replay',
    expectedAction: dir,
    candles: slice,
    priceDecimals: decimals,
    startIndex,
    windowStart,
    windowEnd,
    zones: [],
    levels: [
      {
        id: `rnd-high-${sliceStart}`,
        label: `前高 ${roundTo(swingHigh, decimals)}`,
        price: roundTo(swingHigh, decimals),
        fromIndex: 8,
        toIndex: slice.length - 2,
        kind: 'liquidity',
        labelSide: 'right',
        hintVisible: true,
      },
      {
        id: `rnd-low-${sliceStart}`,
        label: `前低 ${roundTo(swingLow, decimals)}`,
        price: roundTo(swingLow, decimals),
        fromIndex: 8,
        toIndex: slice.length - 2,
        kind: 'liquidity',
        labelSide: 'right',
        hintVisible: true,
      },
    ],
    tradePlan: {
      entry,
      stopLoss,
      tp1,
      tp2,
      tp1R: '1R',
      tp2R: '2R',
      fromIndex: windowStart,
    },
    explanation: `真实历史盲盘（${timeRangeLabel}）：后市从 ${entry} 运行至 ${roundTo(futureClose, decimals)}。${outcome.note}`,
    rules: [
      '① 盲盘模式下日期已隐藏，专注读取当前高低点流动性与 K 线收盘动能',
      `② 参考前期高点 ${roundTo(swingHigh, decimals)} 与低点 ${roundTo(swingLow, decimals)} 判断多空博弈`,
      `③ 真实行情验证：${outcome.note}`,
    ],
    keySignals: ['实盘盲盘', '流动性高低点', '结构动能'],
    referenceImage: m.imagePath,
  };
}
