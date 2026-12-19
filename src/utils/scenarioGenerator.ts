import { SMC_MODELS, SMC_MODEL_MAP } from '../data/smcModels';
import { Candle, ModelId, ScenarioSource, TrainingScenario } from '../types/smc';

interface InstrumentPreset {
  symbol: string;
  targetPrice: number;
  decimals: number;
}

const INSTRUMENTS: InstrumentPreset[] = [
  { symbol: 'XAUUSD', targetPrice: 2340, decimals: 1 },
  { symbol: 'EURUSD', targetPrice: 1.085, decimals: 4 },
  { symbol: 'GBPUSD', targetPrice: 1.268, decimals: 4 },
  { symbol: 'NQ100', targetPrice: 18420, decimals: 0 },
  { symbol: 'BTCUSDT', targetPrice: 64200, decimals: 0 },
  { symbol: 'ETHUSDT', targetPrice: 3180, decimals: 1 },
];

const TIMEFRAMES = ['M5', 'M15', 'H1', 'H4'];

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function transformPrice(
  price: number,
  origin: number,
  targetOrigin: number,
  scale: number,
  decimals: number
): number {
  return roundTo(targetOrigin + (price - origin) * scale, decimals);
}

function buildCanonicalScenario(modelId: ModelId): TrainingScenario {
  const m = SMC_MODEL_MAP[modelId];
  return {
    id: `canon-${modelId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    modelId: m.id,
    modelTitle: m.title,
    symbol: '教学标准盘',
    timeframe: '示意周期',
    isCanonical: true,
    isTrap: false,
    expectedAction: m.direction,
    candles: m.canonicalCandles.map((c) => ({ ...c })),
    priceDecimals: 1,
    startIndex: m.canonicalStartIndex,
    windowStart: m.canonicalWindowStart,
    windowEnd: m.canonicalWindowEnd,
    zones: m.canonicalZones.map((z) => ({ ...z })),
    levels: m.canonicalLevels.map((l) => ({ ...l })),
    tradePlan: { ...m.canonicalPlan },
    explanation: m.subtitle,
    rules: [...m.rules],
    keySignals: [...m.keySignals],
    referenceImage: m.imagePath,
  };
}

function buildRandomizedScenario(modelId: ModelId, forceTrap: boolean): TrainingScenario {
  const m = SMC_MODEL_MAP[modelId];
  const preset = INSTRUMENTS[Math.floor(Math.random() * INSTRUMENTS.length)];
  const timeframe = TIMEFRAMES[Math.floor(Math.random() * TIMEFRAMES.length)];
  const origin = m.canonicalPlan.entry;
  const priceSpread = Math.abs(m.canonicalPlan.tp2 - m.canonicalPlan.stopLoss);

  // Choose realistic scale so target price spread is ~1.2% to 2.8% of instrument price
  const desiredSpread = preset.targetPrice * randomBetween(0.014, 0.032);
  const scale = desiredSpread / Math.max(priceSpread, 1);
  const targetOrigin = preset.targetPrice * randomBetween(0.96, 1.04);

  const mapP = (p: number) => transformPrice(p, origin, targetOrigin, scale, preset.decimals);

  // Slightly jitter candle wicks while preserving structural levels & entry window logic
  const candles: Candle[] = m.canonicalCandles.map((candle, idx) => {
    const isCritical =
      idx === m.canonicalWindowStart ||
      idx === m.canonicalWindowEnd ||
      idx === m.canonicalStartIndex;
    const bodyJitter = isCritical ? 0 : randomBetween(-0.18, 0.18);
    const wickBoost = isCritical ? randomBetween(0, 0.12) : randomBetween(-0.08, 0.25);

    const open = mapP(candle.open + bodyJitter);
    const close = mapP(candle.close + bodyJitter);
    const high = mapP(Math.max(candle.high + wickBoost, candle.open + bodyJitter, candle.close + bodyJitter));
    const low = mapP(Math.min(candle.low - wickBoost, candle.open + bodyJitter, candle.close + bodyJitter));

    return {
      open,
      close,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
    };
  });

  // Optional Fakeout / No-Trade Trap variant: price slices right through the POI with no confirmation!
  if (forceTrap) {
    const isBullModel = m.direction === 'long';
    const trapPivot = m.canonicalWindowStart;
    const trapRisk = Math.abs(m.canonicalPlan.entry - m.canonicalPlan.stopLoss) * scale;
    const entryMapped = mapP(m.canonicalPlan.entry);

    // Replace candles from windowStart onward with a clean invalidation breakdown / breakout
    for (let i = trapPivot; i < candles.length; i++) {
      const step = i - trapPivot;
      const drift = isBullModel ? -1 : 1;
      const prevClose = i > 0 ? candles[i - 1].close : entryMapped;
      const move = trapRisk * randomBetween(0.28, 0.55) * (step < 3 ? 1.15 : 0.7);
      const open = prevClose;
      const close = roundTo(prevClose + drift * move, preset.decimals);
      const wickExtra = trapRisk * randomBetween(0.08, 0.22);
      candles[i] = {
        open,
        close,
        high: roundTo(Math.max(open, close) + wickExtra, preset.decimals),
        low: roundTo(Math.min(open, close) - wickExtra, preset.decimals),
      };
    }

    return {
      id: `trap-${modelId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      modelId: m.id,
      modelTitle: `${m.shortName} · 失效陷阱`,
      symbol: preset.symbol,
      timeframe,
      isCanonical: false,
      isTrap: true,
      trapReason: isBullModel
        ? '回踩 POI 时直接出现实体大阴线贯穿失效，未出现止跌企稳与买盘承接，属于典型假信号。'
        : '反抽阻力区时被连续实体阳线直接突破失效，空头结构被破坏，不应逆势摸顶。',
      expectedAction: 'wait',
      candles,
      priceDecimals: preset.decimals,
      startIndex: m.canonicalStartIndex,
      windowStart: m.canonicalWindowStart,
      windowEnd: m.canonicalWindowEnd,
      zones: m.canonicalZones.map((z) => ({
        ...z,
        label: z.label.replace(/\d+(\.\d+)?/g, (num) => {
          const parsed = parseFloat(num);
          if (parsed >= 40 && parsed <= 130) return String(mapP(parsed));
          return num;
        }),
        top: mapP(z.top),
        bottom: mapP(z.bottom),
      })),
      levels: m.canonicalLevels.map((l) => ({
        ...l,
        label: l.label.replace(/\d+(\.\d+)?/g, (num) => {
          const parsed = parseFloat(num);
          if (parsed >= 40 && parsed <= 130) return String(mapP(parsed));
          return num;
        }),
        price: mapP(l.price),
      })),
      tradePlan: {
        entry: mapP(m.canonicalPlan.entry),
        stopLoss: mapP(m.canonicalPlan.stopLoss),
        tp1: mapP(m.canonicalPlan.tp1),
        tp2: mapP(m.canonicalPlan.tp2),
        tp1R: m.canonicalPlan.tp1R,
        tp2R: m.canonicalPlan.tp2R,
        fromIndex: m.canonicalPlan.fromIndex,
      },
      explanation: isBullModel
        ? '该题为【观望陷阱题】：虽然前期形态酷似多头模型，但回踩关键区时直接收出实体阴线击穿支撑，结构失效，最佳操作是保持观望/跳过。'
        : '该题为【观望陷阱题】：虽然前期形态酷似空头模型，但反抽时价格直接强势实体突破阻力区，结构失效，最佳操作是保持观望/跳过。',
      rules: [
        '① 先识别关键 POI 区域是否真的产生价格反应',
        '② 若大实体反向 K 线直接穿透 FVG / OB / 突破块，说明机构订单失效',
        '③ 纪律大于预测：信号失效时宁可空仓跳过，也不要硬扛逆势单',
      ],
      keySignals: ['结构失效', '实体贯穿', '拒绝止跌', '观望避险'],
      referenceImage: m.imagePath,
    };
  }

  return {
    id: `rnd-${modelId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    modelId: m.id,
    modelTitle: m.title,
    symbol: preset.symbol,
    timeframe,
    isCanonical: false,
    isTrap: false,
    expectedAction: m.direction,
    candles,
    priceDecimals: preset.decimals,
    startIndex: m.canonicalStartIndex,
    windowStart: m.canonicalWindowStart,
    windowEnd: m.canonicalWindowEnd,
    zones: m.canonicalZones.map((z) => ({
      ...z,
      label: z.label.replace(/\d+(\.\d+)?/g, (num) => {
        const parsed = parseFloat(num);
        if (parsed >= 40 && parsed <= 130) return String(mapP(parsed));
        return num;
      }),
      top: mapP(z.top),
      bottom: mapP(z.bottom),
    })),
    levels: m.canonicalLevels.map((l) => ({
      ...l,
      label: l.label.replace(/\d+(\.\d+)?/g, (num) => {
        const parsed = parseFloat(num);
        if (parsed >= 40 && parsed <= 130) return String(mapP(parsed));
        return num;
      }),
      price: mapP(l.price),
    })),
    tradePlan: {
      entry: mapP(m.canonicalPlan.entry),
      stopLoss: mapP(m.canonicalPlan.stopLoss),
      tp1: mapP(m.canonicalPlan.tp1),
      tp2: mapP(m.canonicalPlan.tp2),
      tp1R: m.canonicalPlan.tp1R,
      tp2R: m.canonicalPlan.tp2R,
      fromIndex: m.canonicalPlan.fromIndex,
    },
    explanation: m.subtitle,
    rules: m.rules.map((r) =>
      r.replace(/\d+(\.\d+)?/g, (num) => {
        const parsed = parseFloat(num);
        if (parsed >= 50 && parsed <= 120) return String(mapP(parsed));
        return num;
      })
    ),
    keySignals: [...m.keySignals],
    referenceImage: m.imagePath,
  };
}

export function generateNextScenario(options: {
  modelFilter: 'all' | 'traps' | ModelId;
  scenarioSource: ScenarioSource;
  includeTraps: boolean;
  excludeModelId?: ModelId;
}): TrainingScenario {
  const { modelFilter, scenarioSource, includeTraps, excludeModelId } = options;

  let chosenModelId: ModelId;
  if (modelFilter !== 'all' && modelFilter !== 'traps') {
    chosenModelId = modelFilter;
  } else {
    const pool =
      excludeModelId && SMC_MODELS.length > 1
        ? SMC_MODELS.filter((m) => m.id !== excludeModelId)
        : SMC_MODELS;
    chosenModelId = pool[Math.floor(Math.random() * pool.length)].id;
  }

  if (modelFilter === 'traps') {
    return buildRandomizedScenario(chosenModelId, true);
  }

  if (scenarioSource === 'canonical') {
    return buildCanonicalScenario(chosenModelId);
  }

  const shouldTrap = includeTraps && Math.random() < 0.2;

  if (shouldTrap) {
    return buildRandomizedScenario(chosenModelId, true);
  }

  if (scenarioSource === 'mixed' && Math.random() < 0.35) {
    return buildCanonicalScenario(chosenModelId);
  }

  return buildRandomizedScenario(chosenModelId, false);
}
